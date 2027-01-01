import { hash } from './ink';
import { finder } from './shapes';

type Point = [number, number];
type Shape = { points: Point[]; closed: boolean; key?: number }[];

export type Region = { name: string; shapes: Shape[] };
export type Room = { name: string; size: number; spots: Point[]; axis: Point[] | null; within: (point: Point) => boolean; seed: number };

export const CELL = 26;
const EDGE = 24;
const TEXT_SHARE = 0.4;
const SPOT_GAP = 70;
const MOST_SPOTS = 8;
const LONG_SHAPE = 1.7;
const AXIS_STEP = 34;
const SHORTEST_AXIS = 4;

export function gridCells(width: number, height: number): Point[] {
  const cells: Point[] = [];
  for (let y = EDGE; y <= height - EDGE; y += CELL) for (let x = EDGE; x <= width - EDGE; x += CELL) cells.push([x, y]);
  return cells;
}

export function roomySpots(inside: Point[], outside: Point[], width: number, height: number): Point[] {
  const roomy = inside
    .map(([x, y]) => {
      const atEdge = Math.min(x * TEXT_SHARE, (width - x) * TEXT_SHARE, y, height - y);
      return { spot: [x, y] as Point, room: outside.reduce((least, [otherX, otherY]) => Math.min(least, Math.hypot((otherX - x) * TEXT_SHARE, otherY - y)), atEdge) };
    })
    .sort((first, second) => second.room - first.room);
  const spots: Point[] = [];
  for (const { spot } of roomy) {
    if (spots.length >= MOST_SPOTS) break;
    if (spots.every(([x, y]) => Math.hypot(x - spot[0], y - spot[1]) >= SPOT_GAP)) spots.push(spot);
  }
  return spots;
}

function longAxis(cells: Point[]): Point[] | null {
  const count = cells.length;
  const [meanX, meanY] = [0, 1].map((place) => cells.reduce((sum, cell) => sum + cell[place], 0) / count);
  let [spreadX, spreadY, spreadXY] = [0, 0, 0];
  for (const [x, y] of cells) {
    spreadX += (x - meanX) ** 2;
    spreadY += (y - meanY) ** 2;
    spreadXY += (x - meanX) * (y - meanY);
  }
  const turn = 0.5 * Math.atan2(2 * spreadXY, spreadX - spreadY);
  const [alongX, alongY] = [Math.cos(turn), Math.sin(turn)];
  const slices = new Map<number, { along: number; across: number; count: number }>();
  let [long, wide] = [0, 0];
  for (const [x, y] of cells) {
    const along = (x - meanX) * alongX + (y - meanY) * alongY;
    const across = (y - meanY) * alongX - (x - meanX) * alongY;
    long += along ** 2;
    wide += across ** 2;
    const place = Math.round(along / AXIS_STEP);
    const slice = slices.get(place) ?? { along: 0, across: 0, count: 0 };
    slices.set(place, { along: slice.along + along, across: slice.across + across, count: slice.count + 1 });
  }
  if (slices.size < SHORTEST_AXIS || Math.sqrt(long / (wide || 1)) < LONG_SHAPE) return null;
  return [...slices]
    .sort(([first], [second]) => first - second)
    .map(([, slice]): Point => {
      const [along, across] = [slice.along / slice.count, slice.across / slice.count];
      return [meanX + along * alongX - across * alongY, meanY + along * alongY + across * alongX];
    });
}

export function regionRooms(regions: Region[], allowed: (point: Point) => boolean, width: number, height: number): Room[] {
  const byName = new Map<string, Shape[]>();
  for (const { name, shapes } of regions) byName.set(name, [...(byName.get(name) ?? []), ...shapes]);
  const cells = gridCells(width, height).map((point) => ({ point, free: allowed(point) }));
  return [...byName]
    .flatMap(([name, shapes], index): Room[] => {
      const within = finder(shapes, height);
      const inside: Point[] = [];
      const outside: Point[] = [];
      for (const { point, free } of cells) (free && within(point) ? inside : outside).push(point);
      if (!inside.length) return [];
      return [{ name, size: inside.length, spots: roomySpots(inside, outside, width, height), axis: longAxis(inside), within, seed: hash(name.length * 7.3 + index) }];
    })
    .sort((first, second) => second.size - first.size);
}
