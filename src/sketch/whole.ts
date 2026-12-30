import { union, type Geom } from 'polyclip-ts';
import type { Polygon, Position } from 'geojson';
import { boundsOf, innerPoints, insideShape, ringArea } from '../shapes';
import type { Line, Point } from './scene';

export type House = { polygon: Polygon; height: number };

const TILE = 4096;
const OVERHANG = TILE / 64;
const SLACK = 2;
const PROBES = 24;
const SAME_SHARE = 0.7;
const SMALLEST_HOLE = 60;
const SEAM_SLACK = 6;

type Piece = { index: number; shape: Line[]; box: [number, number, number, number]; cut: boolean; probes: Point[] };

function toTile([longitude, latitude]: Position, tiles: number): Point {
  const radians = (latitude * Math.PI) / 180;
  return [(longitude / 360 + 0.5) * tiles * TILE, ((1 - Math.asinh(Math.tan(radians)) / Math.PI) / 2) * tiles * TILE];
}

const offLine = (value: number) => value - Math.round(value / TILE) * TILE;
const nearLine = (low: number, high: number) => Math.ceil((low - OVERHANG - SLACK) / TILE) <= Math.floor((high + OVERHANG + SLACK) / TILE);
const isCut = (low: number, high: number) => Math.abs(offLine(low) + OVERHANG) < SLACK || Math.abs(offLine(high) - OVERHANG) < SLACK;
const isShared = ([x, y]: Point) => Math.abs(offLine(x)) <= OVERHANG || Math.abs(offLine(y)) <= OVERHANG;

function sameHouse(first: Piece, second: Piece): boolean {
  const within = ([x, y]: Point, { box, shape }: Piece) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3] && insideShape([x, y], shape);
  const matches = (one: Piece, other: Piece) => {
    let misses = one.probes.length ? (1 - SAME_SHARE) * one.probes.length : -1;
    for (const point of one.probes) if (misses >= 0 && !within(point, other)) misses--;
    return misses >= 0;
  };
  return matches(first, second) && matches(second, first);
}

type Thread = { points: Position[]; from: number; to: number; next?: Thread; used?: boolean };

function threadsOf(shape: Line[], rings: Position[][], axis: 0 | 1, seam: number, before: boolean): { threads: Thread[]; whole: Position[][] } {
  const threads: Thread[] = [];
  const whole: Position[][] = [];
  shape.forEach(({ points }, ringIndex) => {
    const ring = rings[ringIndex];
    const count = points.length - 1;
    const own = points.map((point) => point[axis] < seam === before);
    if (own.every(Boolean)) {
      whole.push(ring);
      return;
    }
    const first = own.findIndex((mine, at) => at < count && !mine && own[(at + 1) % count]);
    if (first < 0) return;
    const crossing = (from: number, to: number) => {
      const share = (seam - points[from][axis]) / (points[to][axis] - points[from][axis]);
      return points[from][1 - axis] + (points[to][1 - axis] - points[from][1 - axis]) * share;
    };
    for (let step = 0; step < count; step++) {
      const [from, to] = [(first + step) % count, (first + step + 1) % count];
      if (own[to]) {
        if (!own[from]) threads.push({ points: [], from: crossing(from, to), to: 0 });
        threads[threads.length - 1].points.push(ring[to]);
      } else if (own[from]) threads[threads.length - 1].to = crossing(from, to);
    }
  });
  return { threads, whole };
}

function sewn(pieces: Piece[], houses: House[]): Position[][] | null {
  if (pieces.length !== 2) return null;
  for (const axis of [0, 1] as const) {
    const [first, second] = [...pieces].sort((one, other) => one.box[axis] - other.box[axis]);
    const seam = Math.round(second.box[axis] / TILE) * TILE;
    if (Math.abs(second.box[axis] - seam + OVERHANG) >= SLACK || Math.abs(first.box[axis + 2] - seam - OVERHANG) >= SLACK) continue;
    const [start, end] = [first, second].map((piece, side) => threadsOf(piece.shape, houses[piece.index].polygon.coordinates, axis, seam, !side));
    const join = (ending: Thread[], starting: Thread[]) => {
      const next = [...starting].sort((one, other) => one.from - other.from);
      return (
        ending.length === next.length &&
        [...ending].sort((one, other) => one.to - other.to).every((thread, index) => {
          thread.next = next[index];
          return Math.abs(thread.to - next[index].from) < SEAM_SLACK;
        })
      );
    };
    if (!start.threads.length || !join(start.threads, end.threads) || !join(end.threads, start.threads)) return null;
    const rings = [...start.whole, ...end.whole];
    for (const thread of start.threads) {
      if (thread.used) continue;
      const ring: Position[] = [];
      for (let part = thread; !part.used; part = part.next!) {
        part.used = true;
        ring.push(...part.points);
      }
      if (ring.length > 2) rings.push([...ring, ring[0]]);
    }
    return rings;
  }
  return null;
}

export function wholeHouses(houses: House[], detail: number): House[] {
  const tiles = 2 ** detail;
  const pieces = houses
    .flatMap(({ polygon }, index): Piece[] => {
      const [west, south, east, north] = boundsOf(polygon.coordinates[0] as Point[]);
      const [[left, top], [right, bottom]] = [toTile([west, north], tiles), toTile([east, south], tiles)];
      if (!nearLine(left, right) && !nearLine(top, bottom)) return [];
      const shape = polygon.coordinates.map((ring): Line => ({ points: ring.map((position) => toTile(position, tiles)), closed: true }));
      return [{ index, shape, box: [left, top, right, bottom], cut: isCut(left, right) || isCut(top, bottom), probes: innerPoints(shape, PROBES).filter(isShared) }];
    })
    .sort((first, second) => first.box[0] - second.box[0]);

  const leader = pieces.map((_, index) => index);
  const leaderOf = (index: number): number => (leader[index] === index ? index : (leader[index] = leaderOf(leader[index])));
  pieces.forEach((first, index) => {
    for (let next = index + 1; next < pieces.length && pieces[next].box[0] < first.box[2]; next++) {
      const second = pieces[next];
      if (second.box[1] >= first.box[3] || second.box[3] <= first.box[1] || houses[first.index].height !== houses[second.index].height) continue;
      if (leaderOf(index) !== leaderOf(next) && sameHouse(first, second)) leader[leaderOf(next)] = leaderOf(index);
    }
  });

  const groups = new Map<number, Piece[]>();
  pieces.forEach((piece, index) => groups.set(leaderOf(index), [...(groups.get(leaderOf(index)) ?? []), piece]));
  const joined = new Map<number, House[]>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const size = ({ shape }: Piece) => ringArea(shape[0].points);
    const [whole] = group.filter((piece) => !piece.cut).sort((first, second) => size(second) - size(first));
    const [kept, ...rest] = whole ? [whole, ...group.filter((piece) => piece !== whole)] : group;
    rest.forEach((piece) => joined.set(piece.index, []));
    if (whole) continue;
    const { height } = houses[kept.index];
    const holeSize = (ring: Position[]) => ringArea(ring.map((position) => toTile(position, tiles)));
    const rings = sewn(group, houses)
      ?.map((ring) => ({ ring, area: holeSize(ring) }))
      .sort((one, other) => other.area - one.area);
    if (rings?.length) {
      joined.set(kept.index, [{ polygon: { type: 'Polygon', coordinates: rings.filter(({ area }, index) => !index || area > SMALLEST_HOLE).map(({ ring }) => ring) }, height }]);
      continue;
    }
    const [first, ...others] = group.map((piece) => houses[piece.index].polygon.coordinates as Geom);
    joined.set(
      kept.index,
      union(first, ...others).map(([outer, ...holes]) => ({ polygon: { type: 'Polygon', coordinates: [outer, ...holes.filter((hole) => holeSize(hole) > SMALLEST_HOLE)] }, height })),
    );
  }
  return houses.flatMap((house, index) => joined.get(index) ?? [house]);
}
