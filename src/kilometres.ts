import type { Point } from './sketch';
import { distances } from './profile';

export type KilometreMark = { point: Point; label: string };

const STEPS = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
const LEAST_GAP = 62;
const MOST_MARKS = 60;

function onCurve(points: Point[], index: number, share: number): Point {
  const [start, end] = [points[index], points[index + 1]];
  if (points.length === 2) return [start[0] + (end[0] - start[0]) * share, start[1] + (end[1] - start[1]) * share];
  const before = points[index - 1] ?? start;
  const after = points[index + 2] ?? end;
  const rest = 1 - share;
  return [0, 1].map((axis) => {
    const leaving = start[axis] + (end[axis] - before[axis]) / 6;
    const arriving = end[axis] + (start[axis] - after[axis]) / 6;
    return rest ** 3 * start[axis] + 3 * rest * rest * share * leaving + 3 * rest * share * share * arriving + share ** 3 * end[axis];
  }) as Point;
}

export function kilometreMarks(route: [number, number][], points: Point[]): KilometreMark[] {
  if (points.length < 2) return [];
  const along = distances(route);
  const total = along[along.length - 1] / 1000;
  let drawn = 0;
  for (let index = 1; index < points.length; index++) drawn += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  if (!total || !drawn) return [];
  const step = STEPS.find((candidate) => (candidate * drawn) / total >= LEAST_GAP && total / candidate <= MOST_MARKS);
  if (!step) return [];
  const marks: KilometreMark[] = [];
  let index = 0;
  for (let kilometre = step; kilometre < total; kilometre += step) {
    while (index < along.length - 2 && along[index + 1] < kilometre * 1000) index++;
    const span = along[index + 1] - along[index];
    marks.push({ point: onCurve(points, index, span ? (kilometre * 1000 - along[index]) / span : 0), label: String(kilometre) });
  }
  return marks;
}
