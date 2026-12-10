import type { AreaPaint } from '../styles';
import { fillOffset, onlyFill, onlyLines } from '../ink';
import { hatchAngle, mainAngle, ringArea, simplifyShape, splitPieces } from '../shapes';
import { drawSmallBlock, lowestY, turning, wallShapes, type Raise } from './blocks';
import type { Drawing } from './context';
import type { Point, Scene, Shape } from './scene';
import { fade, forcedFill, layerDensity, mix, patternFill } from './settings';

type Prepared = { shape: Shape; angle: number | undefined; small: boolean; size: number };
type SmallBatch = { fill: string; pen: number; rings: Point[][] };
type AreaExtras = { parts?: Shape[]; turn?: (i: number) => number; raise?: Raise };
export type Areas = (layer: string, list: Shape[], look: (i: number) => AreaPaint, extras?: AreaExtras) => void;

const simplifiedCache = new WeakMap<Scene, Map<string, (Prepared | null)[]>>();
const MIN_BUILDING_AREA = 1;
const SMALL_BUILDING_AREA = 45;
const SMALL_BATCH = 1500;
const TINY_BUILDING_AREA = 22;
const MIN_HOLE_AREA = 80;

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
      if (buildings && size < MIN_BUILDING_AREA) return null;
      if (buildings && size < SMALL_BUILDING_AREA) return { shape: [shape[0]], angle: undefined, small: true, size };
      if (!inked) return { shape, angle: undefined, small: false, size };
      const kept = buildings ? shape.filter((ring, k) => k === 0 || ringArea(ring.points) >= MIN_HOLE_AREA) : shape;
      const simple = simplifyShape(kept, buildings ? 1.9 : 0.8);
      return { shape: simple, angle: mainAngle(simple), small: false, size };
    });
    byLayer.set(key, cached);
  }
  return cached.map((c) => c ?? { shape: [] as Shape, angle: undefined, small: false, size: 0 });
}

function flowAngle(flows: Point[][], part: Shape, width: number, height: number): number | undefined {
  const inside = part.flatMap((l) => l.points).filter(([x, y]) => x >= 0 && y >= 0 && x <= width && y <= height);
  if (!inside.length || !flows.length) return undefined;
  const cx = inside.reduce((a, p) => a + p[0], 0) / inside.length;
  const cy = inside.reduce((a, p) => a + p[1], 0) / inside.length;
  let best = Infinity;
  let angle: number | undefined;
  for (const points of flows) {
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1];
      const [bx, by] = points[i];
      const d = Math.hypot((ax + bx) / 2 - cx, (ay + by) / 2 - cy);
      if (d < best) {
        best = d;
        angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
      }
    }
  }
  return best < Math.max(width, height) * 0.35 ? angle : undefined;
}

function smallTone({ settings, style }: Drawing, p: AreaPaint): string {
  const forced = forcedFill(settings, 'buildings');
  const patterned = forced !== 'solid' && settings.fillWeight > 0 && (forced || (p.pattern && p.patternColor));
  if (!patterned) return p.color;
  const fill = patternFill(p, forced, settings.fillWeight, layerDensity(settings, 'buildings'));
  const strokes = fill.fillStyle === 'cross-hatch' ? 2 : fill.fillStyle === 'dots' ? 0.5 : 1;
  const cover = Math.min(0.6, Math.max(0.15, (strokes * 1.4 * (fill.fillWeight ?? 1)) / (fill.hachureGap ?? 4)));
  return mix(p.color, p.patternColor ?? mix(p.color, style.ink, 0.45), cover);
}

function drawSmall(ctx: CanvasRenderingContext2D, ink: string, batch: SmallBatch): void {
  ctx.save();
  ctx.beginPath();
  for (const points of batch.rings) {
    const n = points.length;
    if (turning(points) < 0) {
      ctx.moveTo(points[n - 1][0], points[n - 1][1]);
      for (let k = n - 2; k >= 0; k--) ctx.lineTo(points[k][0], points[k][1]);
    } else {
      ctx.moveTo(points[0][0], points[0][1]);
      for (let k = 1; k < n; k++) ctx.lineTo(points[k][0], points[k][1]);
    }
    ctx.closePath();
  }
  ctx.fillStyle = batch.fill;
  ctx.fill();
  if (batch.pen > 0) {
    ctx.strokeStyle = ink;
    ctx.lineWidth = batch.pen;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function drawWalls(d: Drawing, layer: string, mode: string, i: number, id: number, shape: Shape, lift: Point, color: string): void {
  const { style, roughness, wobble, hasOutline, outlineWidth, inked, shaped, paint } = d;
  const [front, side] = wallShapes(shape[0], lift, id);
  for (const [walls, tag, shade] of [
    [side, 'side', 0.3],
    [front, 'front', 0.15],
  ] as const) {
    if (!walls.length) continue;
    const body = shaped(`${layer}|${tag}|${hasOutline}|${roughness}|${mode}`, i, walls, {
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
      const hatch = shaped(`${layer}|side-hatch|${roughness}`, i, walls, {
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
    if (inked) d.ink(body, Math.max(0.7, outlineWidth * 1.1), id + 5);
    else paint(onlyLines(body), { stroke: style.ink, strokeWidth: outlineWidth });
  }
}

export function areaPainter(d: Drawing): Areas {
  const { scene, style, settings, ctx, width, height, roughness, wobble, hasOutline, outlineWidth, inked, steps, sketched, shaped, paint } = d;
  const flows = scene.waterNames.filter((l) => l.points.length > 1).map((l) => l.points);
  const smallBatches = new Map<string, SmallBatch>();
  const smallFills = new Map<string, string>();
  const tinyFills = new Map<string, string>();
  const smallFill = (p: AreaPaint): string => {
    let made = smallFills.get(p.color);
    if (!made) smallFills.set(p.color, (made = smallTone(d, p)));
    return made;
  };
  const tinyFill = (fill: string): string => {
    let made = tinyFills.get(fill);
    if (!made) tinyFills.set(fill, (made = hasOutline ? mix(fill, style.ink, 0.25) : fill));
    return made;
  };
  const addSmall = (points: Point[], size: number, p: AreaPaint) => {
    const tiny = size < TINY_BUILDING_AREA;
    const fill = tiny ? tinyFill(smallFill(p)) : smallFill(p);
    const pen = hasOutline && !tiny ? Math.round(Math.max(0.8, outlineWidth * 1.3) * 75) / 100 : 0;
    const key = `${fill}|${pen}`;
    let batch = smallBatches.get(key);
    if (!batch || batch.rings.length >= SMALL_BATCH) {
      const made: SmallBatch = { fill, pen, rings: [] };
      smallBatches.set(key, made);
      steps.push(() => drawSmall(ctx, style.ink, made));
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
    const order = shapes.map((_, i) => i);
    if (raise) order.sort((a, b) => lowestY(shapes[a].shape) - lowestY(shapes[b].shape));
    order.forEach((i) => {
      const { shape, angle, small, size } = shapes[i];
      if (!shape.length) return;
      const id = shape[0].key ?? i;
      const lift = raise?.(i, shape);
      if (small && lift) {
        const p = look(id);
        steps.push(() => drawSmallBlock(ctx, style.ink, shape[0].points, lift, smallFill(p), hasOutline ? Math.max(0.8, outlineWidth * 1.3) * 0.75 : 0));
        return;
      }
      if (small) {
        addSmall(shape[0].points, size, look(id));
        return;
      }
      const roof = (p: AreaPaint) => {
        const base = shaped(baseKey, i, shape, {
          ...wobble,
          roughness: 0.8 * roughness,
          seed: id + 1,
          stroke: hasOutline ? '#000' : 'none',
          disableMultiStroke: true,
          fill: '#000',
          fillStyle: 'solid',
        });
        const tilt = angle === undefined ? undefined : angle + ((id * 37) % 17) - 8 + (turn?.(id) ?? 0);
        const [dx, dy] = inked ? fillOffset(id + layer.length * 101, roughness) : [0, 0];
        ctx.save();
        ctx.translate(dx, dy);
        if (marker) {
          const gap = layer === 'buildings' ? 2.6 : 3.4;
          const strokes = shaped(`${layer}|marker|${roughness}`, i, shape, {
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
          paint(onlyFill(base), { stroke: 'none', fill: fade(p.color, 0.45) });
          paint(strokes, { fill: fade(p.color, 0.6), fillWeight: gap * 1.45 });
        } else {
          paint(onlyFill(base), { stroke: 'none', fill: p.color });
        }
        const patterned = !split && forced !== 'solid' && settings.fillWeight > 0 && (forced || (p.pattern && p.patternColor));
        if (patterned) {
          const fill = patternFill(p, forced, settings.fillWeight, layerDensity(settings, layer));
          if (tilt !== undefined && fill.fillStyle !== 'dots') fill.hachureAngle = hatchAngle(tilt);
          const dotSize = fill.fillStyle === 'dots' ? fill.fillWeight : 0;
          const patternKey = `${layer}|${fill.fillStyle}|${tilt === undefined ? fill.hachureAngle : 'along'}|${fill.hachureGap}|${dotSize}|${roughness}`;
          const overlay = shaped(patternKey, i, shape, { ...wobble, ...fill, seed: id + 1, stroke: 'none', fill: '#000' });
          paint(overlay, { fill: p.patternColor ?? mix(p.color, style.ink, 0.45), fillWeight: fill.fillWeight });
        }
        ctx.restore();
        if (!hasOutline) return;
        const pen = layer === 'buildings' ? Math.max(0.8, outlineWidth * 1.3) : Math.max(1.1, outlineWidth * 1.9);
        if (inked) d.ink(base, pen, id + 7);
        else paint(onlyLines(base), { stroke: style.ink, strokeWidth: outlineWidth });
      };
      sketched(() => {
        const p = look(id);
        if (lift) {
          drawWalls(d, layer, mode, i, id, shape, lift, p.color);
          ctx.save();
          ctx.translate(lift[0], lift[1]);
        }
        roof(p);
        if (lift) ctx.restore();
      });
    });
    if (!split) return;
    const p = look(0);
    if (forced === 'solid' || settings.fillWeight <= 0 || (!forced && (!p.pattern || !p.patternColor))) return;
    const [dx, dy] = fillOffset(layer.length * 101, roughness);
    parts.forEach((part, k) => {
      sketched(() => {
        const fill = patternFill(p, forced, settings.fillWeight, layerDensity(settings, layer));
        if (fill.fillStyle !== 'dots') fill.hachureAngle = hatchAngle((flowAngle(flows, part, width, height) ?? mainAngle(part)) + ((k * 37) % 11) - 5);
        const overlay = shaped(`${layer}|parts|${fill.fillStyle}|${fill.hachureGap}|${roughness}`, k, part, { ...wobble, ...fill, seed: k + 1, stroke: 'none', fill: '#000' });
        ctx.save();
        ctx.translate(dx, dy);
        paint(overlay, { fill: p.patternColor ?? mix(p.color, style.ink, 0.45), fillWeight: fill.fillWeight });
        ctx.restore();
      });
    });
  };
}
