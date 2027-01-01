import { CELL, gridCells, roomySpots } from '../regions';
import { finder } from '../shapes';
import type { Label, Point, Shape } from './scene';

type Park = { name: string; kind: string; shape: Shape };

const SMALLEST_SEEN = 17000;
const MOST_PARKS = 10;

export function parkLabels(parks: Park[], width: number, height: number): Label[] {
  const known = new Map<string, { kind: string; shapes: Shape[] }>();
  for (const { name, kind, shape } of parks) {
    const park = known.get(name);
    if (park) park.shapes.push(shape);
    else known.set(name, { kind, shapes: [shape] });
  }
  const cells = gridCells(width, height);

  return [...known]
    .flatMap(([name, { kind, shapes }]) => {
      const within = finder(shapes, height);
      const inside: Point[] = [];
      const outside: Point[] = [];
      for (const cell of cells) (within(cell) ? inside : outside).push(cell);
      if (inside.length * CELL * CELL < SMALLEST_SEEN) return [];
      const spots = roomySpots(inside, outside, width, height);
      return [{ label: { name, kind, points: [spots[0]], spots: spots.slice(1) }, size: inside.length }];
    })
    .sort((first, second) => Number(second.label.kind === 'national_park') - Number(first.label.kind === 'national_park') || second.size - first.size)
    .slice(0, MOST_PARKS)
    .map(({ label }) => label);
}
