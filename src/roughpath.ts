import rough from 'roughjs';
import type { Drawable, Op, OpSet, Options, ResolvedOptions } from 'roughjs/bin/core';
import { isPattern, patternSketch } from './patterns';

type Point = [number, number];
export type PathLine = { points: Point[]; closed: boolean };

const generator = rough.generator();

class Dice {
  private seed: number;
  private idle = 0;

  constructor(seed: number) {
    this.seed = seed;
  }

  next(): number {
    if (this.idle > 0) {
      this.idle--;
      return 0.5;
    }
    return this.seed ? ((2 ** 31 - 1) & (this.seed = Math.imul(48271, this.seed))) / 2 ** 31 : Math.random();
  }

  skip(count: number): void {
    if (!this.seed) return;
    for (let step = 0; step < count; step++) this.seed = Math.imul(48271, this.seed);
  }

  rest(count: number): void {
    this.idle = count;
  }
}

type Diced = Options & { randomizer: { next(): number } };

const edgeDraws = new Map<string, number>();

function drawsPerEdge(options: ResolvedOptions): number {
  const { disableMultiStroke, preserveVertices } = options;
  const key = `${disableMultiStroke}|${preserveVertices}`;
  let draws = edgeDraws.get(key);
  if (draws === undefined) {
    let calls = 0;
    const counter = {
      next: () => {
        calls++;
        return 0.5;
      },
    };
    generator.polygon(
      [
        [0, 0],
        [10, 0],
        [0, 10],
      ],
      { disableMultiStroke, preserveVertices, stroke: '#000', randomizer: counter } as Diced,
    );
    draws = calls / 3;
    edgeDraws.set(key, draws);
  }
  return draws;
}

export function toPath(lines: PathLine[]): string {
  return lines
    .map(({ points, closed }) => {
      const coordinates = points.map(([pointX, pointY]) => `${pointX.toFixed(1)} ${pointY.toFixed(1)}`).join('L');
      return 'M' + coordinates + (closed ? 'Z' : '');
    })
    .join('');
}

function rounded(points: Point[]): Point[] {
  return points.map(([pointX, pointY]) => [+pointX.toFixed(1), +pointY.toFixed(1)]);
}

function squared(from: Point, to: Point): number {
  return Math.pow(from[0] - to[0], 2) + Math.pow(from[1] - to[1], 2);
}

function offLine(point: Point, start: Point, end: Point): number {
  const span = squared(start, end);
  if (span === 0) return squared(point, start);
  const along = Math.max(0, Math.min(1, ((point[0] - start[0]) * (end[0] - start[0]) + (point[1] - start[1]) * (end[1] - start[1])) / span));
  return squared(point, [start[0] + (end[0] - start[0]) * along, start[1] + (end[1] - start[1]) * along]);
}

function simplified(points: Point[], tolerance: number, from = 0, to = points.length, kept: Point[] = []): Point[] {
  const first = points[from];
  const last = points[to - 1];
  let far = 0;
  let split = 1;
  for (let index = from + 1; index < to - 1; index++) {
    const distance = offLine(points[index], first, last);
    if (distance > far) {
      far = distance;
      split = index;
    }
  }
  if (Math.sqrt(far) > tolerance) {
    simplified(points, tolerance, from, split + 1, kept);
    simplified(points, tolerance, split, to, kept);
  } else {
    if (!kept.length) kept.push(first);
    kept.push(last);
  }
  return kept;
}

function fits(lines: PathLine[], filled: boolean): boolean {
  if (filled) return lines.length === 1 && lines[0].closed && lines[0].points.length >= 3;
  return lines.length > 0 && lines.every(({ points, closed }) => points.length >= (closed ? 3 : 1));
}

function edgeOperations(points: Point[], closed: boolean, options: Options): Op[] {
  return (closed ? generator.polygon(points, options) : generator.linearPath(points, options)).sets[0].ops;
}

export function resolveOptions(options: Options): ResolvedOptions {
  return { ...generator.defaultOptions, ...options };
}

export function roughPath(lines: PathLine[], options: Options): Drawable {
  const resolved = resolveOptions(options);
  const filled = !!resolved.fill && resolved.fill !== 'transparent' && resolved.fill !== 'none';
  const stroked = resolved.stroke !== 'none';
  if (filled && isPattern(resolved.fillStyle)) {
    const rings = lines.filter(({ points }) => points.length >= 3).map(({ points }) => points);
    const outline = stroked ? roughPath(lines, { ...options, fill: undefined }).sets : [];
    return { shape: 'path', sets: [patternSketch(rings, resolved), ...outline], options: resolved };
  }
  if (!fits(lines, filled)) return generator.path(toPath(lines), options);

  const dice = new Dice(resolved.seed || 0);
  const shared: Diced = { ...options, randomizer: dice };
  const pen: Diced = { ...shared, fill: undefined, stroke: '#000' };
  const rings = lines.map(({ points, closed }) => ({ points: rounded(points), closed }));
  const sets: OpSet[] = [];
  const outline: Op[] = [];

  if (stroked) {
    for (const { points, closed } of rings) {
      for (const operation of edgeOperations(points, closed, pen)) outline.push(operation);
    }
  } else {
    const edges = rings.reduce((sum, { points, closed }) => sum + (closed ? points.length : points.length - 1), 0);
    dice.skip(edges * drawsPerEdge(resolved));
  }

  if (filled) {
    const ring = rings[0].points;
    if (resolved.fillStyle === 'solid') {
      const operations = edgeOperations(ring, true, {
        ...pen,
        disableMultiStroke: true,
        roughness: resolved.roughness ? resolved.roughness + resolved.fillShapeRoughnessGain : 0,
      });
      sets.push({ type: 'fillPath', ops: operations.filter((operation, index) => index === 0 || operation.op !== 'move') });
    } else {
      const closing: Point = [ring[0][0], ring[0][1]];
      const loop = simplified([...ring.map(([pointX, pointY]): Point => [pointX, pointY]), closing], (1 + resolved.roughness) / 2);
      const edges = loop.length > 2 ? loop.length : loop.length === 2 ? 1 : 0;
      dice.rest(edges * drawsPerEdge(resolved));
      sets.push(generator.polygon(loop, { ...shared, stroke: 'none' }).sets[0]);
    }
  }

  if (stroked) sets.push({ type: 'path', ops: outline });
  return { shape: 'path', sets, options: resolved };
}
