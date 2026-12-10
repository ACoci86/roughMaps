import type { Point } from './sketch';
import { smoothLine, trace } from './terrain';
import { lineLength } from './shapes';

export type Ripple = { points: Point[]; closed: boolean; ring: number };

const CELL = 2;
const RINGS = [4, 9, 15];
const MINIMUM_LENGTH = 30;
const UNREACHED_DISTANCE = 1e12;

function rasterise(shapes: Point[][][], columns: number, rows: number): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.scale(1 / CELL, 1 / CELL);
  context.fillStyle = '#fff';
  for (const rings of shapes) {
    context.beginPath();
    for (const ring of rings) {
      if (ring.length < 3) continue;
      context.moveTo(ring[0][0], ring[0][1]);
      for (let pointIndex = 1; pointIndex < ring.length; pointIndex++) context.lineTo(ring[pointIndex][0], ring[pointIndex][1]);
      context.closePath();
    }
    context.fill('evenodd');
  }
  const { data: rgba } = context.getImageData(0, 0, columns, rows);
  const inside = new Uint8Array(columns * rows);
  for (let cell = 0; cell < inside.length; cell++) inside[cell] = rgba[cell * 4 + 3] > 127 ? 1 : 0;
  return inside;
}

function spread(values: Float64Array, count: number, output: Float64Array, parabolas: Int32Array, bounds: Float64Array): void {
  let top = 0;
  parabolas[0] = 0;
  bounds[0] = -Infinity;
  bounds[1] = Infinity;
  for (let position = 1; position < count; position++) {
    let meet = (values[position] + position * position - (values[parabolas[top]] + parabolas[top] * parabolas[top])) / (2 * position - 2 * parabolas[top]);
    while (meet <= bounds[top]) {
      top--;
      meet = (values[position] + position * position - (values[parabolas[top]] + parabolas[top] * parabolas[top])) / (2 * position - 2 * parabolas[top]);
    }
    top++;
    parabolas[top] = position;
    bounds[top] = meet;
    bounds[top + 1] = Infinity;
  }
  top = 0;
  for (let position = 0; position < count; position++) {
    while (bounds[top + 1] < position) top++;
    output[position] = (position - parabolas[top]) * (position - parabolas[top]) + values[parabolas[top]];
  }
}

function distances(inside: Uint8Array, columns: number, rows: number): Float32Array {
  const grid = new Float64Array(columns * rows);
  for (let cell = 0; cell < grid.length; cell++) grid[cell] = inside[cell] ? UNREACHED_DISTANCE : 0;
  const size = Math.max(columns, rows);
  const lineIn = new Float64Array(size);
  const lineOut = new Float64Array(size);
  const parabolas = new Int32Array(size);
  const bounds = new Float64Array(size + 1);
  for (let column = 0; column < columns; column++) {
    for (let row = 0; row < rows; row++) lineIn[row] = grid[row * columns + column];
    spread(lineIn, rows, lineOut, parabolas, bounds);
    for (let row = 0; row < rows; row++) grid[row * columns + column] = lineOut[row];
  }
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) lineIn[column] = grid[row * columns + column];
    spread(lineIn, columns, lineOut, parabolas, bounds);
    for (let column = 0; column < columns; column++) grid[row * columns + column] = lineOut[column];
  }
  const result = new Float32Array(grid.length);
  for (let cell = 0; cell < grid.length; cell++) result[cell] = Math.sqrt(grid[cell]) * CELL;
  return result;
}

function ringIndex(distance: number): number {
  if (distance <= 0) return 0;
  let from = 0;
  for (let ring = 0; ring < RINGS.length; ring++) {
    if (distance <= RINGS[ring]) return ring + (distance - from) / (RINGS[ring] - from);
    from = RINGS[ring];
  }
  return RINGS.length + 0.5;
}

export function rippleLines(shapes: Point[][][], width: number, height: number, sea = false): Ripple[] {
  const columns = Math.ceil(width / CELL) + 1;
  const rows = Math.ceil(height / CELL) + 1;
  const inside = rasterise(shapes, columns, rows);
  if (sea) for (let cell = 0; cell < inside.length; cell++) inside[cell] = inside[cell] ? 0 : 1;
  let anyOutside = false;
  for (let cell = 0; cell < inside.length && !anyOutside; cell++) anyOutside = inside[cell] === 0;
  if (!anyOutside) return [];
  const field = distances(inside, columns, rows).map(ringIndex);
  return trace(field, columns, rows, CELL, 0, 1, 1).flatMap(({ level, points, closed }): Ripple[] => {
    if (lineLength(points) < MINIMUM_LENGTH) return [];
    const smoothed = smoothLine(points, closed);
    return smoothed && smoothed.length > 1 ? [{ points: smoothed, closed, ring: level }] : [];
  });
}
