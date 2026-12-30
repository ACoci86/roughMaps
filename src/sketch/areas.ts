import type { AreaPaint } from '../styles';
import { fillOffset, onlyFill, onlyLines } from '../ink';
import { boundsOf, finder, hatchAngle, insideShape, lineLength, mainAngle, ringArea, simplifyShape, splitPieces } from '../shapes';
import { drawSmallBlock, lowestY, turning, wallShapes, type Raise } from './blocks';
import type { Drawing } from './context';
import type { Point, Scene, Shape } from './scene';
import { fade, forcedFill, layerDensity, mix, patternFill } from './settings';

type Prepared = { shape: Shape; angle: number | undefined; small: boolean; size: number };
type SmallBatch = { fill: string; pen: number; rings: Point[][] };
type AreaExtras = { parts?: Shape[]; turn?: (id: number) => number; raise?: Raise };
export type Areas = (layer: string, list: Shape[], look: (id: number) => AreaPaint, extras?: AreaExtras) => void;

const simplifiedCache = new WeakMap<Scene, Map<string, (Prepared | null)[]>>();
const MINIMUM_BUILDING_AREA = 1;
const SMALL_BUILDING_AREA = 45;
const SMALL_BATCH = 1500;
const TINY_BUILDING_AREA = 22;
const MINIMUM_HOLE_AREA = 80;
const CALM_ZOOM = 12;
const CALM_LAYERS = ['green', 'forest'];
const CALM_PEN = 0.55;
const FULL_PIER = 4.5;
const THINNEST_PIER = 0.3;
const OPEN_WATER_REACH = 32;
const OPEN_WATER_STEP = 24;
const OPEN_WATER_COVER = 0.12;
const OPEN_WATER_SHARE = 0.5;

function prepared(scene: Scene, inked: boolean, layer: string, list: Shape[]): Prepared[] {
  const buildings = layer === 'buildings';
  if (!inked && !buildings) return list.map((shape) => ({ shape, angle: undefined, small: false, size: 0 }));
  const key = `${layer}|simple|${inked}`;
  let byLayer = simplifiedCache.get(scene);
  if (!byLayer) simplifiedCache.set(scene, (byLayer = new Map()));
  let cached = byLayer.get(key);
  if (!cached) {
    const pieces = buildings || layer === 'bridges' || !inked ? list : list.flatMap(splitPieces);
    cached = pieces.map((shape): Prepared | null => {
      const size = buildings ? ringArea(shape[0]?.points ?? []) : 0;
      if (buildings && size < MINIMUM_BUILDING_AREA) return null;
      if (buildings && size < SMALL_BUILDING_AREA) return { shape: [shape[0]], angle: undefined, small: true, size };
      if (!inked) return { shape, angle: undefined, small: false, size };
      const kept = buildings ? shape.filter((ring, ringIndex) => ringIndex === 0 || ringArea(ring.points) >= MINIMUM_HOLE_AREA) : shape;
      const simple = simplifyShape(kept, buildings ? 1.9 : 0.8);
      return { shape: simple, angle: mainAngle(simple), small: false, size };
    });
    byLayer.set(key, cached);
  }
  return cached.map((entry) => entry ?? { shape: [] as Shape, angle: undefined, small: false, size: 0 });
}

export function pierPen(shape: Shape): number {
  const [{ points }] = shape;
  const around = lineLength([...points, points[0]]);
  return Math.max(THINNEST_PIER, Math.min(1, (2 * ringArea(points)) / Math.max(1, around) / FULL_PIER));
}

function flowAngle(flows: Point[][], part: Shape, width: number, height: number): number | undefined {
  const inside = part.flatMap((line) => line.points).filter(([pointX, pointY]) => pointX >= 0 && pointY >= 0 && pointX <= width && pointY <= height);
  if (!inside.length || !flows.length) return undefined;
  const centerX = inside.reduce((sum, point) => sum + point[0], 0) / inside.length;
  const centerY = inside.reduce((sum, point) => sum + point[1], 0) / inside.length;
  let best = Infinity;
  let angle: number | undefined;
  for (const points of flows) {
    for (let pointIndex = 1; pointIndex < points.length; pointIndex++) {
      const [startX, startY] = points[pointIndex - 1];
      const [endX, endY] = points[pointIndex];
      const distance = Math.hypot((startX + endX) / 2 - centerX, (startY + endY) / 2 - centerY);
      if (distance < best) {
        best = distance;
        angle = (Math.atan2(endY - startY, endX - startX) * 180) / Math.PI;
      }
    }
  }
  return best < Math.max(width, height) * 0.35 ? angle : undefined;
}

function openSpots(shape: Shape, width: number, height: number): Point[] {
  const inside = finder([shape], height);
  const [left, top, right, bottom] = boundsOf(shape[0].points);
  const [from, to] = [[Math.max(0, left), Math.max(0, top)], [Math.min(width, right), Math.min(height, bottom)]];
  if (to[0] - from[0] < OPEN_WATER_REACH || to[1] - from[1] < OPEN_WATER_REACH) return [];
  const around = Array.from({ length: 8 }, (_, step): Point => [Math.cos((step * Math.PI) / 4) * OPEN_WATER_REACH, Math.sin((step * Math.PI) / 4) * OPEN_WATER_REACH]);
  const spots: Point[] = [];
  let wet = 0;
  for (let y = from[1] + OPEN_WATER_STEP / 2; y < to[1]; y += OPEN_WATER_STEP) {
    for (let x = from[0] + OPEN_WATER_STEP / 2; x < to[0]; x += OPEN_WATER_STEP) {
      if (!inside([x, y])) continue;
      wet++;
      const clear = ([shiftX, shiftY]: Point) => {
        const at: Point = [x + shiftX, y + shiftY];
        return at[0] < 0 || at[1] < 0 || at[0] > width || at[1] > height || inside(at);
      };
      if (around.every(clear)) spots.push([x, y]);
    }
  }
  const cover = (wet * OPEN_WATER_STEP ** 2) / ((to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2);
  return cover >= OPEN_WATER_COVER || spots.length >= wet * OPEN_WATER_SHARE ? spots : [];
}

function touches(part: Shape, inOpen: (point: Point) => boolean, spots: Point[], width: number, height: number): boolean {
  if (spots.some((spot) => insideShape(spot, part))) return true;
  const { points } = part[0];
  let tried = 0;
  for (let index = 1; index < points.length && tried < 5; index++) {
    const [[fromX, fromY], [toX, toY]] = [points[index - 1], points[index]];
    const span = Math.hypot(toX - fromX, toY - fromY);
    const [middleX, middleY] = [(fromX + toX) / 2, (fromY + toY) / 2];
    if (span < 3 || middleX < 0 || middleY < 0 || middleX > width || middleY > height) continue;
    const probe = [1.5, -1.5].map((side): Point => [middleX - ((toY - fromY) / span) * side, middleY + ((toX - fromX) / span) * side]).find((point) => insideShape(point, part));
    if (!probe) continue;
    tried++;
    if (inOpen(probe)) return true;
  }
  return false;
}

function openWater(shapes: Shape[], parts: Shape[], width: number, height: number): { open: boolean[]; covered: Set<number> } {
  const spots = shapes.map((shape) => (shape.length ? openSpots(shape, width, height) : []));
  const open = spots.map((list) => list.length > 0);
  const centres = spots.flat();
  const covered = new Set<number>();
  let growing = open.some(Boolean);
  while (growing) {
    growing = false;
    const inOpen = finder(shapes.filter((_, index) => open[index]), height);
    parts.forEach((part, index) => {
      if (!covered.has(index) && touches(part, inOpen, centres, width, height)) covered.add(index);
    });
    const inCovered = finder(parts.filter((_, index) => covered.has(index)), height);
    shapes.forEach((shape, index) => {
      if (open[index] || !shape.length || !touches(shape, inCovered, [], width, height)) return;
      open[index] = true;
      growing = true;
    });
  }
  return { open, covered };
}

function smallTone({ settings, style }: Drawing, paint: AreaPaint): string {
  const forced = forcedFill(settings, 'buildings');
  const patterned = forced !== 'solid' && settings.fillWeight > 0 && (forced || (paint.pattern && paint.patternColor));
  if (!patterned) return paint.color;
  const fill = patternFill(paint, forced, settings.fillWeight, layerDensity(settings, 'buildings'));
  const strokes = fill.fillStyle === 'cross-hatch' ? 2 : fill.fillStyle === 'dots' ? 0.5 : 1;
  const cover = Math.min(0.6, Math.max(0.15, (strokes * 1.4 * (fill.fillWeight ?? 1)) / (fill.hachureGap ?? 4)));
  return mix(paint.color, paint.patternColor ?? mix(paint.color, style.ink, 0.45), cover);
}

function drawSmall(context: CanvasRenderingContext2D, ink: string, batch: SmallBatch): void {
  context.save();
  context.beginPath();
  for (const points of batch.rings) {
    const count = points.length;
    if (turning(points) < 0) {
      context.moveTo(points[count - 1][0], points[count - 1][1]);
      for (let pointIndex = count - 2; pointIndex >= 0; pointIndex--) context.lineTo(points[pointIndex][0], points[pointIndex][1]);
    } else {
      context.moveTo(points[0][0], points[0][1]);
      for (let pointIndex = 1; pointIndex < count; pointIndex++) context.lineTo(points[pointIndex][0], points[pointIndex][1]);
    }
    context.closePath();
  }
  context.fillStyle = batch.fill;
  context.fill();
  if (batch.pen > 0) {
    context.strokeStyle = ink;
    context.lineWidth = batch.pen;
    context.lineJoin = 'round';
    context.stroke();
  }
  context.restore();
}

function drawWalls(drawing: Drawing, layer: string, mode: string, index: number, id: number, shape: Shape, lift: Point, color: string): void {
  const { style, roughness, wobble, hasOutline, outlineWidth, inked, shaped, paint } = drawing;
  const [front, side] = wallShapes(shape[0], lift, id);
  for (const [walls, tag, shade] of [
    [side, 'side', 0.3],
    [front, 'front', 0.15],
  ] as const) {
    if (!walls.length) continue;
    const body = shaped(`${layer}|${tag}|${hasOutline}|${roughness}|${mode}`, index, walls, {
      ...wobble,
      roughness: 0.7 * roughness,
      seed: id + 3,
      stroke: hasOutline ? '#000' : 'none',
      disableMultiStroke: true,
      fill: '#000',
      fillStyle: 'solid',
    });
    paint(onlyFill(body), { stroke: 'none', fill: mix(color, style.ink, shade) });
    if (tag === 'side') {
      const hatch = shaped(`${layer}|side-hatch|${roughness}`, index, walls, {
        ...wobble,
        roughness: Math.min(1.2, 0.5 + 0.4 * roughness),
        seed: id + 9,
        stroke: 'none',
        fill: '#000',
        fillStyle: 'hachure',
        hachureAngle: 90,
        hachureGap: 3.2,
        fillWeight: 0.8,
      });
      paint(hatch, { fill: mix(color, style.ink, 0.7), fillWeight: 0.8 });
    }
    if (!hasOutline) continue;
    if (inked) drawing.ink(body, Math.max(0.7, outlineWidth * 1.1), id + 5);
    else paint(onlyLines(body), { stroke: style.ink, strokeWidth: outlineWidth });
  }
}

export function areaPainter(drawing: Drawing): Areas {
  const { scene, style, settings, context, width, height, roughness, wobble, hasOutline, outlineWidth, inked, steps, sketched, shaped, paint } = drawing;
  const flows = scene.waterNames.filter((label) => label.points.length > 1).map((label) => label.points);
  const smallBatches = new Map<string, SmallBatch>();
  const smallFills = new Map<string, string>();
  const tinyFills = new Map<string, string>();
  const smallFill = (areaPaint: AreaPaint): string => {
    let made = smallFills.get(areaPaint.color);
    if (!made) smallFills.set(areaPaint.color, (made = smallTone(drawing, areaPaint)));
    return made;
  };
  const tinyFill = (fill: string): string => {
    let made = tinyFills.get(fill);
    if (!made) tinyFills.set(fill, (made = hasOutline ? mix(fill, style.ink, 0.25) : fill));
    return made;
  };
  const addSmall = (points: Point[], size: number, areaPaint: AreaPaint) => {
    const tiny = size < TINY_BUILDING_AREA;
    const fill = tiny ? tinyFill(smallFill(areaPaint)) : smallFill(areaPaint);
    const pen = hasOutline && !tiny ? Math.round(Math.max(0.8, outlineWidth * 1.3) * 75) / 100 : 0;
    const key = `${fill}|${pen}`;
    let batch = smallBatches.get(key);
    if (!batch || batch.rings.length >= SMALL_BATCH) {
      const made: SmallBatch = { fill, pen, rings: [] };
      smallBatches.set(key, made);
      steps.push(() => drawSmall(context, style.ink, made));
      batch = made;
    }
    batch.rings.push(points);
  };

  return (layer, list, look, { parts, turn, raise } = {}) => {
    const split = inked && parts !== undefined && parts.length > 0;
    const forced = forcedFill(settings, layer);
    const marker = inked && forced !== 'solid' && !style.flat;
    const mode = inked ? 'inked' : 'plain';
    const baseKey = `${layer}|base|${hasOutline}|${roughness}|${mode}`;
    const shapes = prepared(scene, inked, layer, list);
    const { open, covered } = split ? openWater(shapes.map(({ shape }) => shape), parts, width, height) : { open: [], covered: new Set<number>() };
    const order = shapes.map((_, index) => index);
    if (raise) order.sort((first, second) => lowestY(shapes[first].shape) - lowestY(shapes[second].shape));
    order.forEach((index) => {
      const { shape, angle, small, size } = shapes[index];
      if (!shape.length) return;
      const id = shape[0].key ?? index;
      const lift = raise?.(index, shape);
      if (small && lift) {
        const areaPaint = look(id);
        steps.push(() => drawSmallBlock(context, style.ink, shape[0].points, lift, smallFill(areaPaint), hasOutline ? Math.max(0.8, outlineWidth * 1.3) * 0.75 : 0));
        return;
      }
      if (small) {
        addSmall(shape[0].points, size, look(id));
        return;
      }
      const roof = (areaPaint: AreaPaint) => {
        const base = shaped(baseKey, index, shape, {
          ...wobble,
          roughness: 0.8 * roughness,
          seed: id + 1,
          stroke: hasOutline ? '#000' : 'none',
          disableMultiStroke: true,
          fill: '#000',
          fillStyle: 'solid',
        });
        const tilt = angle === undefined ? undefined : angle + ((id * 37) % 17) - 8 + (turn?.(id) ?? 0);
        const [offsetX, offsetY] = inked ? fillOffset(id + layer.length * 101, roughness) : [0, 0];
        context.save();
        context.translate(offsetX, offsetY);
        if (marker) {
          const gap = layer === 'buildings' ? 2.6 : 3.4;
          const strokes = shaped(`${layer}|marker|${roughness}`, index, shape, {
            ...wobble,
            roughness: Math.min(1.6, 0.6 + 0.4 * roughness),
            seed: id + 11,
            stroke: 'none',
            fill: '#000',
            fillStyle: 'hachure',
            hachureGap: gap,
            fillWeight: gap * 1.45,
            hachureAngle: tilt === undefined ? -41 : hatchAngle(tilt + 30),
          });
          paint(onlyFill(base), { stroke: 'none', fill: fade(areaPaint.color, 0.45) });
          paint(strokes, { fill: fade(areaPaint.color, 0.6), fillWeight: gap * 1.45 });
        } else {
          paint(onlyFill(base), { stroke: 'none', fill: areaPaint.color });
        }
        const patterned = (!split || open[index]) && forced !== 'solid' && settings.fillWeight > 0 && (forced || (areaPaint.pattern && areaPaint.patternColor));
        if (patterned) {
          const fill = patternFill(areaPaint, forced, settings.fillWeight, layerDensity(settings, layer));
          if (tilt !== undefined && fill.fillStyle !== 'dots') fill.hachureAngle = hatchAngle(tilt);
          const dotSize = fill.fillStyle === 'dots' ? fill.fillWeight : 0;
          const patternKey = `${layer}|${fill.fillStyle}|${tilt === undefined ? fill.hachureAngle : 'along'}|${fill.hachureGap}|${dotSize}|${roughness}`;
          const overlay = shaped(patternKey, index, shape, { ...wobble, ...fill, seed: id + 1, stroke: 'none', fill: '#000' });
          paint(overlay, { fill: areaPaint.patternColor ?? mix(areaPaint.color, style.ink, 0.45), fillWeight: fill.fillWeight });
        }
        context.restore();
        if (!hasOutline) return;
        const calm = layer === 'bridges' ? pierPen(shape) : scene.zoom < CALM_ZOOM && CALM_LAYERS.includes(layer) ? CALM_PEN : 1;
        const pen = (layer === 'buildings' ? Math.max(0.8, outlineWidth * 1.3) : Math.max(1.1, outlineWidth * 1.9)) * calm;
        if (inked) drawing.ink(base, pen, id + 7);
        else paint(onlyLines(base), { stroke: style.ink, strokeWidth: outlineWidth * calm });
      };
      sketched(() => {
        const areaPaint = look(id);
        if (lift) {
          drawWalls(drawing, layer, mode, index, id, shape, lift, areaPaint.color);
          context.save();
          context.translate(lift[0], lift[1]);
        }
        roof(areaPaint);
        if (lift) context.restore();
      });
    });
    if (!split) return;
    const areaPaint = look(0);
    if (forced === 'solid' || settings.fillWeight <= 0 || (!forced && (!areaPaint.pattern || !areaPaint.patternColor))) return;
    const [offsetX, offsetY] = fillOffset(layer.length * 101, roughness);
    parts.forEach((part, partIndex) => {
      if (covered.has(partIndex)) return;
      sketched(() => {
        const fill = patternFill(areaPaint, forced, settings.fillWeight, layerDensity(settings, layer));
        if (fill.fillStyle !== 'dots') fill.hachureAngle = hatchAngle((flowAngle(flows, part, width, height) ?? mainAngle(part)) + ((partIndex * 37) % 11) - 5);
        const overlay = shaped(`${layer}|parts|${fill.fillStyle}|${fill.hachureGap}|${roughness}`, partIndex, part, { ...wobble, ...fill, seed: partIndex + 1, stroke: 'none', fill: '#000' });
        context.save();
        context.translate(offsetX, offsetY);
        paint(overlay, { fill: areaPaint.patternColor ?? mix(areaPaint.color, style.ink, 0.45), fillWeight: fill.fillWeight });
        context.restore();
      });
    });
  };
}
