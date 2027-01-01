import { hash } from '../ink';
import { spaced } from '../shapes';
import type { StyleSpec } from '../styles';
import type { Areas } from './areas';
import { blockLift } from './blocks';
import { beside, drawDecks, drawRails, planBridges, type RoadWidth } from './bridges';
import type { Drawing } from './context';
import { sceneTrails } from './layers';
import type { Road, Scene, Shape } from './scene';
import { drawHighlights } from './highlights';
import { drawTracks } from './rails';
import { colorGap, fade, isDark, lineInk, mix } from './settings';
import { drawBorders, drawCounties, drawDashes } from './wild';

const UNFINISHED_GAP = 110;
const ROAD_WIDTHS: Record<string, number> = {
  motorway: 8,
  trunk: 8,
  primary: 7,
  secondary: 6,
  tertiary: 5,
  minor: 4,
  service: 2.5,
  path: 1.2,
};

const FAR_WIDTHS: Record<string, number> = { motorway: 2.6, trunk: 2.2, primary: 1.7, secondary: 1.2, tertiary: 0.8 };
const FAR_EDGE = 0.75;
const LANE_EDGE = 0.55;
const QUIET_LENGTH = 6;
const NEAR_ZOOM = 15;
const WIDE_TUNNEL = 3;
const TRAIL_GAP = 125;
const WOOD_TRAIL = 1.1;
const RAMP_SHARE = 0.55;
const CYCLE_WIDER = 1.35;
const ROUGH_EDGE = [6, 4];
const ROUGH_ROAD = [9, 3];

function drawStairs(drawing: Drawing, inner: number): void {
  const { scene, style, context, roughness, steps } = drawing;
  const scale = 2 ** (scene.zoom - 16) * inner;
  const reach = Math.max(1.7, 3 * scale);
  const gap = Math.max(2.5, 2.8 * scale);
  const loose = Math.min(1, roughness);
  const ink = lineInk(style);
  for (const { shape, kind } of scene.roads) {
    if (kind !== 'stairs') continue;
    steps.push(() => {
      context.save();
      for (const { points, key = 0 } of shape) {
        context.lineCap = 'butt';
        context.strokeStyle = fade(style.paper, 0.4);
        context.lineWidth = reach * 2;
        context.beginPath();
        points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
        context.stroke();
        context.lineCap = 'round';
        context.strokeStyle = ink;
        context.lineWidth = 0.75 + 0.35 * hash(key);
        context.beginPath();
        spaced(points, gap).forEach(({ x, y, alongX, alongY }, index) => {
          const seed = (key % 1000) + index * 3.1;
          const wide = reach * (1 + (hash(seed) - 0.5) * 0.35 * loose);
          const slant = (hash(seed + 0.3) - 0.5) * 0.3 * loose;
          const slip = (hash(seed + 0.7) - 0.5) * 0.3 * gap * loose;
          const [middleX, middleY] = [x + alongX * slip, y + alongY * slip];
          const [sideX, sideY] = [(alongX * slant - alongY) * wide, (alongY * slant + alongX) * wide];
          context.moveTo(middleX - sideX, middleY - sideY);
          context.lineTo(middleX + sideX, middleY + sideY);
        });
        context.stroke();
      }
      context.restore();
    });
  }
}

function roadWidths({ scene, style }: Drawing, inner: number): RoadWidth {
  const scale = 2 ** (scene.zoom - 16);
  const { trail, scale: share = 1 } = style.road;
  return (kind, ramp = false) => {
    if (kind === 'path' && trail) return Math.max(trail, ROAD_WIDTHS.path * scale) * inner;
    return Math.max(FAR_WIDTHS[kind] ?? 0.6, (ROAD_WIDTHS[kind] ?? 1) * scale) * inner * share * (ramp ? RAMP_SHARE : 1);
  };
}

function byWidth(roads: Road[], roadWidth: RoadWidth): { kind: string; width: number; shapes: Shape[] }[] {
  const groups = new Map<string, { kind: string; width: number; shapes: Shape[] }>();
  for (const { shape, kind, ramp } of roads) {
    const width = roadWidth(kind, ramp);
    const name = `${kind}|${width}`;
    const group = groups.get(name);
    if (group) group.shapes.push(shape);
    else groups.set(name, { kind, width, shapes: [shape] });
  }
  return [...groups.values()];
}

export function quietness(scene: Scene): number {
  const most = (scene.width + scene.height) * QUIET_LENGTH;
  let length = 0;
  for (const { shape, kind } of scene.roads) {
    if (kind !== 'minor') continue;
    for (const { points } of shape) {
      for (let index = 1; index < points.length; index++) {
        const [[fromX, fromY], [toX, toY]] = [points[index - 1], points[index]];
        const [x, y] = [(fromX + toX) / 2, (fromY + toY) / 2];
        if (x > 0 && y > 0 && x < scene.width && y < scene.height) length += Math.hypot(toX - fromX, toY - fromY);
      }
    }
    if (length > most * 2) return 0;
  }
  return Math.min(1, 2 - length / most);
}

function trailSize(zoom: number): number {
  return Math.min(1, Math.max(0.5, 1 - (15.2 - zoom) * 0.4));
}

function woodTrailInk(style: StyleSpec): string {
  const { path } = style.road;
  const strong = style.text ?? lineInk(style);
  const ground = [style.wood.color, style.wood.patternColor].filter((color): color is string => !!color && color !== 'transparent');
  const clear = (color: string) => ground.every((other) => colorGap(color, other) > TRAIL_GAP);
  return [0, 0.25, 0.5, 0.75].map((share) => mix(path, strong, share)).find(clear) ?? mix(path, strong, 0.75);
}

function drawTrail(drawing: Drawing, wooded: Shape, width: number, dash: number[]): void {
  const { scene, style, context, steps } = drawing;
  const near = trailSize(scene.zoom);
  const [strength, room] = isDark(style.paper) ? [0.95, 4.4 * near] : [0.5, 2.6 * near];
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = fade(style.paper, strength);
    context.lineWidth = width + room;
    context.beginPath();
    for (const { points } of wooded) points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
    context.stroke();
    context.restore();
  });
  drawDashes(drawing, [wooded], woodTrailInk(style), width, dash);
}

function drawRoads(drawing: Drawing, inner: number): void {
  const { scene, style, sketched, paint, line } = drawing;
  const roadStyle = style.road;
  const blank = !scene.buildings.length && roadStyle.edgeRatio <= 0 && !roadStyle.colors && roadStyle.fill.toLowerCase() === style.paper.toLowerCase();
  const roadFill = blank ? mix(style.ink, style.paper, 0.3) : null;
  const roadWidth = roadWidths(drawing, inner);
  const farEdge = FAR_EDGE * inner * Math.min(1, Math.max(0, (NEAR_ZOOM - scene.zoom) / 2));
  const laneEdge = farEdge > 0 ? ((farEdge * LANE_EDGE) / FAR_EDGE) * quietness(scene) : 0;
  const trailDash = roadStyle.trail ? [roadStyle.trail * 3.5, roadStyle.trail * 2.2] : [4, 3];
  const roads = scene.roads
    .map((road, index) => ({ ...road, index, width: roadWidth(road.kind, road.ramp) }))
    .filter((road) => road.kind !== 'stairs' && (!road.unfinished || road.kind === 'path'))
    .sort((first, second) => first.width - second.width);

  const edged = roadStyle.edgeRatio > 0;
  const trails = sceneTrails(scene);
  for (const road of roads) {
    const roughEdge = road.rough ? ROUGH_EDGE : undefined;
    if (road.kind === 'path') {
      const wide = road.cycle ? road.width * CYCLE_WIDER : road.width;
      const dash = road.cycle ? [trailDash[0] * 2.4, trailDash[1] * 0.75] : trailDash;
      const trail = trails.get(road.index);
      if (trail) drawTrail(drawing, trail.wooded, Math.max(WOOD_TRAIL * inner * trailSize(scene.zoom), wide), dash);
      const shape = trail?.open ?? road.shape;
      if (!shape.length) continue;
      sketched(() =>
        paint(line('road', shape, road.index), { stroke: roadStyle.path, strokeWidth: wide, strokeLineDash: dash }),
      );
    } else if (edged) {
      sketched(() =>
        paint(line('road', road.shape, road.index), { stroke: roadStyle.edge, strokeWidth: road.width + 2 * Math.max(road.width * roadStyle.edgeRatio, FAR_WIDTHS[road.kind] ? farEdge : road.kind === 'minor' ? laneEdge : 0), strokeLineDash: roughEdge }),
      );
    }
  }
  for (const road of roads) {
    if (road.kind === 'path') continue;
    sketched(() =>
      paint(line('road', road.shape, road.index), {
        stroke: roadFill ?? roadStyle.colors?.[road.kind] ?? roadStyle.fill,
        strokeWidth: road.width,
        strokeLineDash: roadStyle.dash ?? (road.rough && !edged ? ROUGH_ROAD : undefined),
      }),
    );
  }
}

function drawUnfinished(drawing: Drawing, inner: number): void {
  const { scene, style } = drawing;
  const roadWidth = roadWidths(drawing, inner);
  const roads = scene.roads.filter(({ unfinished, kind }) => unfinished && kind !== 'path' && kind !== 'stairs');
  for (const { kind, width: whole, shapes } of byWidth(roads, roadWidth)) {
    const width = Math.max(1, whole * 0.7);
    const { colors, edge, fill } = style.road;
    const stroke = [colors?.[kind], edge, fill].find((color) => color && colorGap(color, style.paper) > UNFINISHED_GAP) ?? lineInk(style);
    drawDashes(drawing, shapes, stroke, width, [2.5 + width * 1.2, 2 + width]);
  }
}

function drawRoadTunnels(drawing: Drawing, inner: number): void {
  const { scene, style } = drawing;
  const roadWidth = roadWidths(drawing, inner);
  const { colors, edge, fill } = style.road;
  for (const { kind, width, shapes } of byWidth(scene.roadTunnels ?? [], roadWidth)) {
    const stroke = [edge, colors?.[kind], fill].find((color) => color && colorGap(color, style.paper) > UNFINISHED_GAP) ?? lineInk(style);
    const wide = width >= WIDE_TUNNEL;
    const half = width / 2 + 0.4;
    const lines = wide ? shapes.map((shape) => shape.flatMap((line) => [half, -half].map((distance) => ({ ...line, points: beside(line.points, distance) })))) : shapes;
    drawDashes(drawing, lines, stroke, wide ? 1 : Math.max(0.9, width * 0.5), wide ? [5, 4] : [4, 3]);
  }
}

function drawPaperGrid(drawing: Drawing, grid: string): void {
  const { context, width, height } = drawing;
  drawing.steps.push(() => {
    const cell = Math.max(10, Math.round(Math.min(width, height) / 30));
    const rule = (every: number, alpha: number, weight: number) => {
      context.save();
      context.strokeStyle = fade(grid, alpha);
      context.lineWidth = weight;
      context.beginPath();
      for (let lineX = 0; lineX <= width; lineX += cell * every) {
        context.moveTo(lineX, 0);
        context.lineTo(lineX, height);
      }
      for (let lineY = 0; lineY <= height; lineY += cell * every) {
        context.moveTo(0, lineY);
        context.lineTo(width, lineY);
      }
      context.stroke();
      context.restore();
    };
    rule(1, 0.6, 0.7);
    rule(5, 0.9, 1.1);
  });
}

export function drawStreets(drawing: Drawing, areas: Areas): void {
  const { scene, style, settings, roughCanvas, decor, kmGrid, steps, sketched, paint, line } = drawing;
  const heights = scene.buildingHeights;
  const blocks = settings.blocks && !scene.land.length && heights !== undefined && heights.length === scene.buildings.length;
  const drawBuildings = () => {
    areas('buildings', scene.buildings, (id) => ({ ...style.buildingPattern, color: style.buildings[id % style.buildings.length] }), {
      raise: blocks ? blockLift(scene) : undefined,
    });
    if (!scene.land.length) drawHighlights(drawing);
  };
  areas('bridges', scene.bridges, () => ({ color: style.paper }));
  drawDecks(drawing, (scene.spans ?? []).flatMap((span) => span.slice(0, 1).map((line) => line.points)));
  if (!blocks) drawBuildings();

  const inner = settings.innerStrokeWidth;
  if (inner > 0) {
    const roadWidth = roadWidths(drawing, inner);
    const bridges = planBridges(drawing, (kind, ramp) => roadWidth(kind, ramp) * (1 + 2 * Math.max(0, style.road.edgeRatio)));
    drawDecks(drawing, bridges.under);
    drawTracks(drawing, inner);
    drawRoadTunnels(drawing, inner);
    drawRoads(drawing, inner);
    drawUnfinished(drawing, inner);
    drawDecks(drawing, bridges.over);
    drawStairs(drawing, inner);
    drawRails(drawing, bridges.rails);
  }

  if (blocks) drawBuildings();

  const gridInk = style.kmGrid;
  if (kmGrid && gridInk) {
    kmGrid.lines.forEach(({ from, to }, index) => {
      steps.push(() =>
        roughCanvas.line(from[0], from[1], to[0], to[1], {
          ...decor,
          roughness: 0.5 * Number(decor.roughness),
          bowing: 0.3 * Number(decor.bowing),
          seed: index + 701,
          stroke: gridInk,
          strokeWidth: 0.8,
          disableMultiStroke: true,
        }),
      );
    });
  }

  drawCounties(drawing);
  drawBorders(drawing);

  const liftInk = style.lift ?? style.ink;
  scene.lifts.forEach((shape, liftIndex) => {
    sketched(() => paint(line('lift', shape, liftIndex), { stroke: liftInk, strokeWidth: 1.2 }));
    steps.push(() => {
      shape.flatMap((cable) => spaced(cable.points, 26)).forEach(({ x, y }, pylonIndex) => {
        roughCanvas.circle(x, y, 4, { ...decor, seed: liftIndex * 31 + pylonIndex + 901, stroke: liftInk, strokeWidth: 0.8, fill: liftInk, fillStyle: 'solid' });
      });
    });
  });

  if (style.grid) drawPaperGrid(drawing, style.grid);
}
