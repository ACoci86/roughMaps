import type { Drawable, Op, OpSet, Options } from 'roughjs/bin/core';
import { resolveOptions, type PathLine } from './roughpath';

export type ShapeJob = { lines: PathLine[]; options: Options };
export type Request = { coords: Float64Array; jobs: { lines: number[]; options: Options }[] };
export type Reply = { data: Float64Array };

const SET_TYPES: OpSet['type'][] = ['path', 'fillPath', 'fillSketch'];
const OPERATION_TYPES: Op['op'][] = ['move', 'bcurveTo', 'lineTo'];
const MISSING = -1;

export function packJobs(jobs: ShapeJob[]): Request {
  let total = 0;
  for (const { lines } of jobs) {
    for (const { points } of lines) total += points.length * 2;
  }
  const coordinates = new Float64Array(total);
  let at = 0;
  const packed = jobs.map(({ lines, options }) => {
    const sizes: number[] = [];
    for (const { points, closed } of lines) {
      sizes.push(points.length, closed ? 1 : 0);
      for (const [pointX, pointY] of points) {
        coordinates[at++] = pointX;
        coordinates[at++] = pointY;
      }
    }
    return { lines: sizes, options };
  });
  return { coords: coordinates, jobs: packed };
}

export function unpackJobs({ coords: coordinates, jobs }: Request): ShapeJob[] {
  let at = 0;
  return jobs.map(({ lines, options }) => {
    const shape: PathLine[] = [];
    for (let entry = 0; entry < lines.length; entry += 2) {
      const points: [number, number][] = [];
      for (let point = 0; point < lines[entry]; point++, at += 2) points.push([coordinates[at], coordinates[at + 1]]);
      shape.push({ points, closed: lines[entry + 1] === 1 });
    }
    return { lines: shape, options };
  });
}

export function packDrawables(drawables: (Drawable | null)[]): Float64Array {
  let total = 0;
  for (const drawable of drawables) {
    total++;
    if (!drawable) continue;
    for (const { ops } of drawable.sets) {
      total += 2;
      for (const { data } of ops) total += 1 + data.length;
    }
  }
  const packed = new Float64Array(total);
  let at = 0;
  for (const drawable of drawables) {
    if (!drawable) {
      packed[at++] = MISSING;
      continue;
    }
    packed[at++] = drawable.sets.length;
    for (const { type, ops } of drawable.sets) {
      packed[at++] = SET_TYPES.indexOf(type);
      packed[at++] = ops.length;
      for (const { op, data } of ops) {
        packed[at++] = OPERATION_TYPES.indexOf(op);
        for (const value of data) packed[at++] = value;
      }
    }
  }
  return packed;
}

export function unpackDrawables(packed: Float64Array, jobs: ShapeJob[]): (Drawable | null)[] {
  let at = 0;
  return jobs.map(({ options }) => {
    const setCount = packed[at++];
    if (setCount === MISSING) return null;
    const sets: OpSet[] = [];
    for (let setIndex = 0; setIndex < setCount; setIndex++) {
      const type = SET_TYPES[packed[at++]];
      const operationCount = packed[at++];
      const operations: Op[] = new Array(operationCount);
      for (let operationIndex = 0; operationIndex < operationCount; operationIndex++) {
        const operation = OPERATION_TYPES[packed[at++]];
        if (operation === 'bcurveTo') {
          operations[operationIndex] = { op: operation, data: [packed[at], packed[at + 1], packed[at + 2], packed[at + 3], packed[at + 4], packed[at + 5]] };
          at += 6;
        } else {
          operations[operationIndex] = { op: operation, data: [packed[at], packed[at + 1]] };
          at += 2;
        }
      }
      sets.push({ type, ops: operations });
    }
    return { shape: 'path', sets, options: resolveOptions(options) };
  });
}
