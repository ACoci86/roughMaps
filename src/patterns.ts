import type { Op, OpSet, ResolvedOptions } from 'roughjs/bin/core';

type Point = [number, number];
type Box = [number, number, number, number];
type Draw = (box: Box, gap: number, random: () => number, dot: number) => Point[][];
type Layer = { turn: number; fixed?: boolean; whole?: boolean; draw: Draw };

function span(from: number, to: number, step: number, shift = 0): number[] {
  const values: number[] = [];
  const size = Math.max(step, 0.5);
  if ((to - from) / size > 4000) return values;
  for (let value = Math.floor((from - shift) / size) * size + shift; value <= to + size; value += size) values.push(value);
  return values;
}

function loop(centerX: number, centerY: number, radius: number, sides: number): Point[] {
  const points: Point[] = [];
  for (let side = 0; side <= sides; side++) {
    const angle = (side / sides) * Math.PI * 2;
    points.push([centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius]);
  }
  return points;
}

const stripes = (scale: number): Draw => ([left, top, right, bottom], gap) =>
  span(top, bottom, gap * scale).map((lineY): Point[] => [[left, lineY], [right, lineY]]);

const waves: Draw = ([left, top, right, bottom], gap) => {
  const length = gap * 3;
  const height = gap * 0.35;
  const positions = span(left - length, right + length, length / 8);
  return span(top - gap, bottom, gap * 1.4).map((lineY) => positions.map((pointX): Point => [pointX, lineY + height * Math.sin((pointX / length) * Math.PI * 2)]));
};

const herringbone: Draw = ([left, top, right, bottom], gap) => {
  const width = gap * 1.5;
  const lines: Point[][] = [];
  for (const columnX of span(left - width, right, width)) {
    const lean = Math.round(columnX / width) % 2 === 0 ? 0.6 : -0.6;
    for (const rowY of span(top - width, bottom, gap)) lines.push([[columnX, rowY], [columnX + width, rowY + lean * width]]);
  }
  return lines;
};

const bricks: Draw = ([left, top, right, bottom], gap) => {
  const height = gap * 1.4;
  const length = height * 2;
  const lines: Point[][] = [];
  for (const rowY of span(top - height, bottom, height)) {
    lines.push([[left, rowY], [right, rowY]]);
    const shift = Math.round(rowY / height) % 2 === 0 ? 0 : length / 2;
    for (const jointX of span(left, right, length, shift)) lines.push([[jointX, rowY], [jointX, rowY + height]]);
  }
  return lines;
};

const stipple: Draw = ([left, top, right, bottom], gap, random, dot) => {
  const size = gap * 1.2;
  const dots: Point[][] = [];
  for (const rowY of span(top - size, bottom, size)) {
    for (const columnX of span(left - size, right, size)) dots.push(loop(columnX + random() * size, rowY + random() * size, dot, 5));
  }
  return dots;
};

export const PATTERNS: Record<string, Layer[]> = {
  'hatch-down': [{ turn: 90, draw: stripes(1) }],
  herringbone: [{ turn: 0, fixed: true, draw: herringbone }],
  waves: [{ turn: 0, fixed: true, draw: waves }],
  bricks: [{ turn: 0, fixed: true, draw: bricks }],
  stipple: [{ turn: 0, fixed: true, whole: true, draw: stipple }],
};

export function isPattern(fillStyle: string): boolean {
  return fillStyle in PATTERNS;
}

function dice(seed: number): () => number {
  let state = Math.abs(Math.floor(seed)) % 2147483646 || 1;
  return () => (state = Math.imul(48271, state) & 2147483647) / 2147483648;
}

function area(rings: Point[][]) {
  const startX: number[] = [];
  const startY: number[] = [];
  const endX: number[] = [];
  const endY: number[] = [];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index++) {
      const start = ring[index];
      const end = ring[(index + 1) % ring.length];
      left = Math.min(left, start[0]);
      right = Math.max(right, start[0]);
      top = Math.min(top, start[1]);
      bottom = Math.max(bottom, start[1]);
      if (start[0] === end[0] && start[1] === end[1]) continue;
      startX.push(start[0]);
      startY.push(start[1]);
      endX.push(end[0]);
      endY.push(end[1]);
    }
  }
  const count = startX.length;
  if (count < 3) return null;
  const size = Math.max(1, Math.min(512, Math.ceil(count / 4)));
  const height = (bottom - top) / size || 1;
  const band = (pointY: number) => Math.max(0, Math.min(size - 1, Math.floor((pointY - top) / height)));
  const bands: number[][] = Array.from({ length: size }, () => []);
  for (let edge = 0; edge < count; edge++) {
    const last = band(Math.max(startY[edge], endY[edge]));
    for (let row = band(Math.min(startY[edge], endY[edge])); row <= last; row++) bands[row].push(edge);
  }
  const seen = new Int32Array(count);
  let tick = 0;

  const inside = (pointX: number, pointY: number): boolean => {
    if (pointX < left || pointX > right || pointY < top || pointY > bottom) return false;
    let odd = false;
    for (const edge of bands[band(pointY)]) {
      if (startY[edge] > pointY !== endY[edge] > pointY && pointX < startX[edge] + ((pointY - startY[edge]) * (endX[edge] - startX[edge])) / (endY[edge] - startY[edge])) odd = !odd;
    }
    return odd;
  };

  const crossings = (fromX: number, fromY: number, toX: number, toY: number): number[] => {
    const hits: number[] = [];
    if (Math.max(fromX, toX) < left || Math.min(fromX, toX) > right || Math.max(fromY, toY) < top || Math.min(fromY, toY) > bottom) return hits;
    tick++;
    const deltaX = toX - fromX;
    const deltaY = toY - fromY;
    const last = band(Math.max(fromY, toY));
    for (let row = band(Math.min(fromY, toY)); row <= last; row++) {
      for (const edge of bands[row]) {
        if (seen[edge] === tick) continue;
        seen[edge] = tick;
        const edgeX = endX[edge] - startX[edge];
        const edgeY = endY[edge] - startY[edge];
        const cross = deltaX * edgeY - deltaY * edgeX;
        if (cross === 0) continue;
        const offsetX = startX[edge] - fromX;
        const offsetY = startY[edge] - fromY;
        const along = (offsetX * edgeY - offsetY * edgeX) / cross;
        const alongEdge = (offsetX * deltaY - offsetY * deltaX) / cross;
        if (along > 0 && along < 1 && alongEdge >= 0 && alongEdge < 1) hits.push(along);
      }
    }
    return hits.sort((first, second) => first - second);
  };

  const clip = (points: Point[]): Point[][] => {
    const pieces: Point[][] = [];
    let current: Point[] | null = null;
    let within: boolean | null = null;
    for (let index = 1; index < points.length; index++) {
      const [fromX, fromY] = points[index - 1];
      const [toX, toY] = points[index];
      const cuts = crossings(fromX, fromY, toX, toY);
      const marks = [0, ...cuts, 1];
      for (let markIndex = 1; markIndex < marks.length; markIndex++) {
        const start = marks[markIndex - 1];
        const end = marks[markIndex];
        if (cuts.length || within === null) {
          const middle = (start + end) / 2;
          within = inside(fromX + (toX - fromX) * middle, fromY + (toY - fromY) * middle);
        }
        if (within) {
          if (!current) current = [[fromX + (toX - fromX) * start, fromY + (toY - fromY) * start]];
          current.push([fromX + (toX - fromX) * end, fromY + (toY - fromY) * end]);
        } else if (current) {
          pieces.push(current);
          current = null;
        }
      }
    }
    if (current) pieces.push(current);
    return pieces;
  };

  const box: Box = [left, top, right, bottom];
  return { box, inside, clip };
}

function roughen(points: Point[], amount: number, wiggle: number, random: () => number): Point[] {
  if (amount <= 0) return points;
  const shake = (): number => (random() - 0.5) * 2 * wiggle;
  const roughened: Point[] = [];
  points.forEach(([pointX, pointY], index) => {
    if (index > 0) {
      const [previousX, previousY] = points[index - 1];
      const length = Math.hypot(pointX - previousX, pointY - previousY);
      if (length > 16) {
        const steps = Math.min(40, Math.ceil(length / 12));
        const bow = (random() - 0.5) * Math.min(length * 0.015, 2.5) * amount;
        const normalX = -(pointY - previousY) / length;
        const normalY = (pointX - previousX) / length;
        for (let step = 1; step < steps; step++) {
          const along = step / steps;
          const offset = bow * 4 * along * (1 - along);
          roughened.push([previousX + (pointX - previousX) * along + normalX * offset + shake(), previousY + (pointY - previousY) * along + normalY * offset + shake()]);
        }
      }
    }
    roughened.push([pointX + shake(), pointY + shake()]);
  });
  return roughened;
}

export function patternSketch(rings: Point[][], options: ResolvedOptions): OpSet {
  const layers = PATTERNS[options.fillStyle] ?? [];
  const gap = Math.max(1.5, options.hachureGap > 0 ? options.hachureGap : options.strokeWidth * 4);
  const weight = options.fillWeight > 0 ? options.fillWeight : options.strokeWidth / 2;
  const dot = Math.max(0.3, weight * 0.5);
  const base = -options.hachureAngle - 90;
  const random = dice(options.seed || 1);
  const wiggle = Math.min(0.5, gap * 0.06) * options.roughness;
  const operations: Op[] = [];
  for (const layer of layers) {
    const angle = (((layer.fixed ? 0 : base) + layer.turn) * Math.PI) / 180;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    const shape = area(rings.map((ring) => ring.map(([pointX, pointY]): Point => [pointX * cosine + pointY * sine, -pointX * sine + pointY * cosine])));
    if (!shape) continue;
    for (const motif of layer.draw(shape.box, gap, random, dot)) {
      let pieces: Point[][];
      if (layer.whole) {
        const centerX = motif.reduce((sum, point) => sum + point[0], 0) / motif.length;
        const centerY = motif.reduce((sum, point) => sum + point[1], 0) / motif.length;
        pieces = shape.inside(centerX, centerY) ? [motif] : [];
      } else {
        pieces = shape.clip(motif);
      }
      for (const piece of pieces) {
        const world = piece.map(([pointX, pointY]): Point => [pointX * cosine - pointY * sine, pointX * sine + pointY * cosine]);
        const drawn = layer.whole ? world : roughen(world, options.roughness, wiggle, random);
        drawn.forEach(([pointX, pointY], index) => operations.push({ op: index === 0 ? 'move' : 'lineTo', data: [pointX, pointY] }));
      }
    }
  }
  return { type: 'fillSketch', ops: operations };
}
