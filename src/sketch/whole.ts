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
  const share = (one: Piece, other: Piece) => (one.probes.length ? one.probes.filter((point) => insideShape(point, other.shape)).length / one.probes.length : 0);
  return share(first, second) >= SAME_SHARE && share(second, first) >= SAME_SHARE;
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
    const [first, ...others] = group.map((piece) => houses[piece.index].polygon.coordinates as Geom);
    const holeSize = (ring: Position[]) => ringArea(ring.map((position) => toTile(position, tiles)));
    joined.set(
      kept.index,
      union(first, ...others).map(([outer, ...holes]) => ({ polygon: { type: 'Polygon', coordinates: [outer, ...holes.filter((hole) => holeSize(hole) > SMALLEST_HOLE)] }, height })),
    );
  }
  return houses.flatMap((house, index) => joined.get(index) ?? [house]);
}
