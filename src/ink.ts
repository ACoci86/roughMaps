import type { Drawable } from 'roughjs/bin/core';

type Point = [number, number];

export function hash(value: number): number {
  const wave = Math.sin(value * 127.1 + 311.7) * 43758.5453;
  return wave - Math.floor(wave);
}

export function fillOffset(index: number, roughness: number): Point {
  const reach = Math.min(3, 0.5 + 0.55 * roughness);
  const angle = hash(index) * Math.PI * 2;
  const amount = reach * (0.5 + 0.5 * hash(index + 0.5));
  return [Math.cos(angle) * amount, Math.sin(angle) * amount];
}

export function onlyFill(drawable: Drawable): Drawable {
  return { ...drawable, sets: drawable.sets.filter((set) => set.type !== 'path') };
}

export function onlyLines(drawable: Drawable): Drawable {
  return { ...drawable, sets: drawable.sets.filter((set) => set.type === 'path') };
}

function strokes(drawable: Drawable): Point[][] {
  const lines: Point[][] = [];
  for (const set of drawable.sets) {
    if (set.type !== 'path') continue;
    let current: Point[] = [];
    for (const { op, data: coordinates } of set.ops) {
      if (op === 'move') {
        if (current.length > 1) lines.push(current);
        current = [[coordinates[0], coordinates[1]]];
      } else if (op === 'lineTo') {
        current.push([coordinates[0], coordinates[1]]);
      } else if (current.length) {
        const [startX, startY] = current[current.length - 1];
        for (let step = 1; step <= 5; step++) {
          const along = step / 5;
          const rest = 1 - along;
          current.push([
            rest * rest * rest * startX + 3 * rest * rest * along * coordinates[0] + 3 * rest * along * along * coordinates[2] + along * along * along * coordinates[4],
            rest * rest * rest * startY + 3 * rest * rest * along * coordinates[1] + 3 * rest * along * along * coordinates[3] + along * along * along * coordinates[5],
          ]);
        }
      }
    }
    if (current.length > 1) lines.push(current);
  }
  return lines;
}

export function inkLines(
  context: CanvasRenderingContext2D,
  drawable: Drawable,
  color: string,
  width: number,
  seed: number,
): void {
  context.save();
  context.fillStyle = color;
  context.beginPath();
  for (const points of strokes(drawable)) {
    const lengths = [0];
    for (let index = 1; index < points.length; index++) {
      lengths.push(lengths[index - 1] + Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]));
    }
    const total = lengths[lengths.length - 1];
    if (total < 0.5) continue;
    const phase = hash(seed) * Math.PI * 2;
    const halfWidthAt = (index: number) => {
      const along = lengths[index] / total;
      const taper = Math.min(1, 0.35 + 2.6 * Math.min(along, 1 - along));
      const nib = 0.8 + 0.45 * Math.sin(phase + lengths[index] / 11);
      return (width / 2) * taper * nib;
    };
    const left: Point[] = [];
    const right: Point[] = [];
    for (let index = 0; index < points.length; index++) {
      const [previousX, previousY] = points[Math.max(0, index - 1)];
      const [nextX, nextY] = points[Math.min(points.length - 1, index + 1)];
      const span = Math.hypot(nextX - previousX, nextY - previousY) || 1;
      const normalX = -(nextY - previousY) / span;
      const normalY = (nextX - previousX) / span;
      const halfWidth = halfWidthAt(index);
      left.push([points[index][0] + normalX * halfWidth, points[index][1] + normalY * halfWidth]);
      right.push([points[index][0] - normalX * halfWidth, points[index][1] - normalY * halfWidth]);
    }
    context.moveTo(left[0][0], left[0][1]);
    for (const [edgeX, edgeY] of left) context.lineTo(edgeX, edgeY);
    for (let index = right.length - 1; index >= 0; index--) context.lineTo(right[index][0], right[index][1]);
    context.closePath();
  }
  context.fill('nonzero');
  context.restore();
}
