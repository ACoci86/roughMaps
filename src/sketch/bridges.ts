import { hash } from '../ink';
import { boundsOf, cutter, insideShape, lineLength } from '../shapes';
import type { Drawing } from './context';
import type { Line, Point, Shape } from './scene';
import { lineInk } from './settings';

type Bridge = { points: Point[]; half: number; foot: boolean; round: boolean };
export type RoadWidth = (kind: string, ramp?: boolean) => number;
export type Bridges = { under: Point[][]; over: Point[][]; rails: Point[][] };

const LOWEST_ZOOM = 13;
const LOWEST_FOOT_ZOOM = 14;
const SHORTEST_BRIDGE = 3;
const SHORTEST_RAIL = 4;
const RAIL_STEP = 14;
const EDGE_ROOM = 40;
const ROUNDABOUT_RADIUS = 40;
const ROUNDABOUT_TURN = 0.6;

const gap = ([firstX, firstY]: Point, [secondX, secondY]: Point) => Math.hypot(firstX - secondX, firstY - secondY);

function roundabout(points: Point[], radius: number): boolean {
  let turned = 0;
  for (let index = 2; index < points.length; index++) {
    const [first, middlePoint, last] = [points[index - 2], points[index - 1], points[index]];
    const turn = Math.atan2(last[1] - middlePoint[1], last[0] - middlePoint[0]) - Math.atan2(middlePoint[1] - first[1], middlePoint[0] - first[0]);
    turned += Math.atan2(Math.sin(turn), Math.cos(turn));
  }
  return Math.abs(turned) > ROUNDABOUT_TURN && lineLength(points) / Math.abs(turned) < radius;
}

export function beside(points: Point[], distance: number): Point[] {
  return points.map(([x, y], index): Point => {
    const [fromX, fromY] = points[Math.max(0, index - 1)];
    const [toX, toY] = points[Math.min(points.length - 1, index + 1)];
    const span = Math.hypot(toX - fromX, toY - fromY) || 1;
    return [x - ((toY - fromY) / span) * distance, y + ((toX - fromX) / span) * distance];
  });
}

function beyond([x, y]: Point, [innerX, innerY]: Point, reach: number): Point {
  const span = Math.hypot(x - innerX, y - innerY) || 1;
  return [x + ((x - innerX) / span) * reach, y + ((y - innerY) / span) * reach];
}

function band(points: Point[], half: number): Point[] {
  return [...beside(points, half), ...beside(points, -half).reverse()];
}

function middle(points: Point[]): Point {
  let left = lineLength(points) / 2;
  for (let index = 1; index < points.length; index++) {
    const span = gap(points[index - 1], points[index]);
    if (span >= left && span > 0) {
      const [fromX, fromY] = points[index - 1];
      const [toX, toY] = points[index];
      return [fromX + ((toX - fromX) * left) / span, fromY + ((toY - fromY) * left) / span];
    }
    left -= span;
  }
  return points[0];
}

const closed = (points: Point[]): Shape => [{ points, closed: true }];
const open = (points: Point[]): Line => ({ points, closed: false });

function findBridges({ scene }: Drawing, roadWidth: RoadWidth): Bridge[] {
  const scale = 2 ** (scene.zoom - 16);
  if (scene.zoom < LOWEST_ZOOM) return [];
  const visible = (points: Point[]): boolean => {
    const [left, top, right, bottom] = boundsOf(points);
    return left <= scene.width + EDGE_ROOM && right >= -EDGE_ROOM && top <= scene.height + EDGE_ROOM && bottom >= -EDGE_ROOM;
  };
  const made = (shape: Shape, half: number, foot: boolean): Bridge[] =>
    shape
      .filter(({ points }) => points.length > 1 && lineLength(points) >= SHORTEST_BRIDGE && visible(points))
      .map(({ points }) => ({ points, half, foot, round: !foot && roundabout(points, ROUNDABOUT_RADIUS * scale) }));
  const roads = scene.roads.flatMap(({ shape, kind, bridge, ramp }) => {
    if (!bridge) return [];
    const foot = kind === 'path' || kind === 'stairs';
    if (foot && scene.zoom < LOWEST_FOOT_ZOOM) return [];
    return made(shape, foot ? Math.max(2.2, 3.2 * scale) : roadWidth(kind, ramp) / 2 + Math.max(1.2, 1.4 * scale), foot);
  });
  return [...roads, ...(scene.railBridges ?? []).flatMap((shape) => made(shape, Math.max(2.4, 3 * scale), false))];
}

function segments(points: Point[]): [Point, Point][] {
  return points.slice(1).map((point, index) => [points[index], point]);
}

function spanRails(span: Shape, carried: Bridge[]): Point[][] {
  const longest = Math.max(...carried.map(({ points }) => lineLength(points)));
  const ways = carried.filter(({ points }) => lineLength(points) >= longest * 0.5).flatMap(({ points }) => segments(points));
  const alongside = ([from, to]: [Point, Point]): boolean => {
    const centre: Point = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
    let nearest = Infinity;
    let across = 1;
    for (const [start, end] of ways) {
      const [spanX, spanY] = [end[0] - start[0], end[1] - start[1]];
      const size = spanX * spanX + spanY * spanY;
      if (!size) continue;
      const share = Math.min(1, Math.max(0, ((centre[0] - start[0]) * spanX + (centre[1] - start[1]) * spanY) / size));
      const distance = gap(centre, [start[0] + spanX * share, start[1] + spanY * share]);
      if (distance >= nearest) continue;
      nearest = distance;
      across = Math.abs(spanX * (to[1] - from[1]) - spanY * (to[0] - from[0])) / (Math.sqrt(size) * (gap(from, to) || 1));
    }
    return across < 0.6;
  };
  return span.flatMap(({ points }) => {
    const rails: Point[][] = [];
    let rail: Point[] = [];
    for (const [from, to] of segments([...points, points[0]])) {
      if (alongside([from, to])) {
        if (rail.length) rail.push(to);
        else rails.push((rail = [from, to]));
      } else if (gap(from, to) > 2) rail = [];
      else if (rail.length) rail.push(to);
    }
    return rails;
  });
}

export function planBridges(drawing: Drawing, roadWidth: RoadWidth): Bridges {
  const bridges = findBridges(drawing, roadWidth);
  if (!bridges.length) return { under: [], over: [], rails: [] };
  const spans = drawing.scene.spans ?? [];
  const mapped = new Set<Bridge>();
  const carrying = new Map<Shape, Bridge[]>();
  for (const bridge of bridges) {
    const span = spans.find((shape) => insideShape(middle(bridge.points), shape));
    if (!span) continue;
    mapped.add(bridge);
    carrying.set(span, [...(carrying.get(span) ?? []), bridge]);
  }
  const loose = bridges.filter((bridge) => !mapped.has(bridge));
  const wide = loose.filter((bridge) => !bridge.foot);
  const nextToRoad = ({ points, half }: Bridge) => wide.some((road) => insideShape(middle(points), closed(band(road.points, road.half + half * 2))));
  const [under, over]: Point[][][] = [[], []];
  for (const bridge of loose) (bridge.foot && !nextToRoad(bridge) ? over : under).push(band(bridge.points, bridge.half));

  const ends = bridges.flatMap(({ points }) => [points[0], points[points.length - 1]]);
  const joined = (end: Point) => ends.filter((other) => gap(end, other) < 2.5).length > 1;
  const outsideDecks = cutter([...loose.map(({ points, half }) => closed(band(points, half - 0.4))), ...carrying.keys()], 0);
  const rails = loose.flatMap(({ points, half, foot, round }) =>
    (round ? [] : [half, -half]).flatMap((distance) => {
      const rail = beside(points, distance);
      const [first, last] = [rail[0], rail[rail.length - 1]];
      const out = foot ? 2.2 : 2.8;
      const flare = (end: Point, inner: Point, centre: Point): Point => {
        const [alongX, alongY] = beyond(end, inner, out * 0.7);
        const span = gap(end, centre) || 1;
        return [alongX + ((end[0] - centre[0]) / span) * out * 0.8, alongY + ((end[1] - centre[1]) / span) * out * 0.8];
      };
      return outsideDecks(open(rail)).map(({ points: kept }) => {
        const line = [...kept];
        if (gap(kept[0], first) < 0.5 && !joined(points[0])) line.unshift(flare(first, rail[1], points[0]));
        if (gap(kept[kept.length - 1], last) < 0.5 && !joined(points[points.length - 1])) line.push(flare(last, rail[rail.length - 2], points[points.length - 1]));
        return line;
      });
    }),
  );
  const edges = [...carrying].flatMap(([span, carried]) => spanRails(span, carried));
  return { under, over, rails: [...rails, ...edges].filter((points) => lineLength(points) >= SHORTEST_RAIL) };
}

export function drawDecks({ context, style, steps }: Drawing, decks: Point[][]): void {
  if (!decks.length) return;
  steps.push(() => {
    context.save();
    context.fillStyle = style.paper;
    for (const points of decks) {
      context.beginPath();
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
      context.fill();
    }
    context.restore();
  });
}

function handDrawn(points: Point[], seed: number, loose: number): Point[] {
  const made: Point[] = [points[0]];
  for (let index = 1; index < points.length; index++) {
    const [[fromX, fromY], [toX, toY]] = [points[index - 1], points[index]];
    const span = gap(points[index - 1], points[index]);
    const parts = Math.max(1, Math.round(span / RAIL_STEP));
    for (let part = 1; part <= parts; part++) {
      const shake = (hash(seed + index * 3.7 + part * 1.9) - 0.5) * 0.9 * loose;
      made.push([fromX + ((toX - fromX) * part) / parts - ((toY - fromY) / (span || 1)) * shake, fromY + ((toY - fromY) * part) / parts + ((toX - fromX) / (span || 1)) * shake]);
    }
  }
  return made;
}

export function drawRails({ scene, style, context, roughness, steps }: Drawing, rails: Point[][]): void {
  if (!rails.length) return;
  const pen = Math.max(0.95, Math.min(1.7, 1.25 * 2 ** (scene.zoom - 16)));
  steps.push(() => {
    context.save();
    context.strokeStyle = lineInk(style);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    rails.forEach((points, index) => {
      const seed = Math.abs(Math.round(points[0][0] * 3 + points[0][1] * 7)) % 1000;
      context.lineWidth = pen * (0.88 + 0.28 * hash(seed + index));
      context.beginPath();
      handDrawn(points, seed, Math.min(1.4, roughness)).forEach(([x, y], pointIndex) => (pointIndex ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
    });
    context.restore();
  });
}
