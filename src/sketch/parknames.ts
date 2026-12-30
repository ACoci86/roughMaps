import { finder } from '../shapes';
import type { Label, Point, Shape } from './scene';

type Park = { name: string; kind: string; shape: Shape };

const CELL = 26;
const EDGE = 24;
const TEXT_SHARE = 0.4;
const SMALLEST_SEEN = 17000;
const SPOT_GAP = 70;
const MOST_SPOTS = 8;
const MOST_PARKS = 10;

export function parkLabels(parks: Park[], width: number, height: number): Label[] {
  const known = new Map<string, { kind: string; shapes: Shape[] }>();
  for (const { name, kind, shape } of parks) {
    const park = known.get(name);
    if (park) park.shapes.push(shape);
    else known.set(name, { kind, shapes: [shape] });
  }
  const cells: Point[] = [];
  for (let y = EDGE; y <= height - EDGE; y += CELL) for (let x = EDGE; x <= width - EDGE; x += CELL) cells.push([x, y]);

  return [...known]
    .flatMap(([name, { kind, shapes }]) => {
      const within = finder(shapes, height);
      const inside: Point[] = [];
      const outside: Point[] = [];
      for (const cell of cells) (within(cell) ? inside : outside).push(cell);
      if (inside.length * CELL * CELL < SMALLEST_SEEN) return [];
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
      return [{ label: { name, kind, points: [spots[0]], spots: spots.slice(1) }, size: inside.length }];
    })
    .sort((first, second) => Number(second.label.kind === 'national_park') - Number(first.label.kind === 'national_park') || second.size - first.size)
    .slice(0, MOST_PARKS)
    .map(({ label }) => label);
}
