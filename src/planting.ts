import { hash } from './ink';

type Point = [number, number];
type Line = { points: Point[]; closed: boolean; key?: number };
export type Plant = { x: number; y: number; seed: number };

const EDGE = 0.4;

export function rowAngle(shape: Line[]): number {
  let longest = 0;
  let angle = 0;
  const points = shape[0]?.points ?? [];
  points.forEach(([startX, startY], index) => {
    const [endX, endY] = points[(index + 1) % points.length];
    const span = Math.hypot(endX - startX, endY - startY);
    if (span > longest) {
      longest = span;
      angle = Math.atan2(endY - startY, endX - startX);
    }
  });
  return angle;
}

export function plantRows(shape: Line[], angle: number, gap: number, step: number, width: number, height: number): Plant[] {
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const turned = shape.map(({ points }) => points.map(([x, y]): Point => [x * cosine + y * sine, y * cosine - x * sine]));
  const corners = [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => [x * cosine + y * sine, y * cosine - x * sine]);
  const alongs = corners.map((corner) => corner[0]);
  const acrosses = corners.map((corner) => corner[1]);
  const edges = turned.flat().map((point) => point[1]);
  if (!edges.length) return [];
  const top = Math.max(Math.min(...acrosses), edges.reduce((least, value) => Math.min(least, value), Infinity));
  const bottom = Math.min(Math.max(...acrosses), edges.reduce((most, value) => Math.max(most, value), -Infinity));
  const [firstAlong, lastAlong] = [Math.min(...alongs), Math.max(...alongs)];
  const [originAlong, originAcross] = turned[0][0];
  const key = shape[0].key ?? 0;
  const plants: Plant[] = [];
  for (let row = Math.ceil((top - originAcross) / gap - 0.5); originAcross + (row + 0.5) * gap < bottom; row++) {
    const across = originAcross + (row + 0.5) * gap;
    const crossings: number[] = [];
    for (const ring of turned) {
      for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
        const [alongHere, acrossHere] = ring[index];
        const [alongBefore, acrossBefore] = ring[previous];
        if (acrossHere > across === acrossBefore > across) continue;
        crossings.push(alongHere + ((alongBefore - alongHere) * (across - acrossHere)) / (acrossBefore - acrossHere));
      }
    }
    crossings.sort((first, second) => first - second);
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      const from = Math.max(crossings[index] + step * EDGE, firstAlong);
      const to = Math.min(crossings[index + 1] - step * EDGE, lastAlong);
      for (let place = Math.ceil((from - originAlong) / step); originAlong + place * step <= to; place++) {
        const seed = (key % 1000) + row * 31.7 + place * 7.3;
        const along = originAlong + (place + (hash(seed) - 0.5) * 0.3) * step;
        const off = across + (hash(seed + 0.4) - 0.5) * gap * 0.22;
        plants.push({ x: along * cosine - off * sine, y: along * sine + off * cosine, seed });
      }
    }
  }
  return plants;
}
