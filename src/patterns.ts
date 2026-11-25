import type { Op, OpSet, ResolvedOptions } from 'roughjs/bin/core';

type Pt = [number, number];
type Box = [number, number, number, number];
type Draw = (box: Box, gap: number, random: () => number, dot: number) => Pt[][];
type Layer = { turn: number; fixed?: boolean; whole?: boolean; draw: Draw };

function span(from: number, to: number, step: number, shift = 0): number[] {
  const list: number[] = [];
  const size = Math.max(step, 0.5);
  if ((to - from) / size > 4000) return list;
  for (let v = Math.floor((from - shift) / size) * size + shift; v <= to + size; v += size) list.push(v);
  return list;
}

function loop(x: number, y: number, r: number, sides: number): Pt[] {
  const points: Pt[] = [];
  for (let k = 0; k <= sides; k++) {
    const a = (k / sides) * Math.PI * 2;
    points.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
  }
  return points;
}

const stripes = (scale: number): Draw => ([x0, y0, x1, y1], gap) =>
  span(y0, y1, gap * scale).map((y): Pt[] => [[x0, y], [x1, y]]);

const waves: Draw = ([x0, y0, x1, y1], gap) => {
  const length = gap * 3;
  const height = gap * 0.35;
  const xs = span(x0 - length, x1 + length, length / 8);
  return span(y0 - gap, y1, gap * 1.4).map((y) => xs.map((x): Pt => [x, y + height * Math.sin((x / length) * Math.PI * 2)]));
};

const herringbone: Draw = ([x0, y0, x1, y1], gap) => {
  const width = gap * 1.5;
  const list: Pt[][] = [];
  for (const x of span(x0 - width, x1, width)) {
    const lean = Math.round(x / width) % 2 === 0 ? 0.6 : -0.6;
    for (const y of span(y0 - width, y1, gap)) list.push([[x, y], [x + width, y + lean * width]]);
  }
  return list;
};

const bricks: Draw = ([x0, y0, x1, y1], gap) => {
  const height = gap * 1.4;
  const length = height * 2;
  const list: Pt[][] = [];
  for (const y of span(y0 - height, y1, height)) {
    list.push([[x0, y], [x1, y]]);
    const shift = Math.round(y / height) % 2 === 0 ? 0 : length / 2;
    for (const x of span(x0, x1, length, shift)) list.push([[x, y], [x, y + height]]);
  }
  return list;
};

const stipple: Draw = ([x0, y0, x1, y1], gap, random, dot) => {
  const size = gap * 1.2;
  const list: Pt[][] = [];
  for (const y of span(y0 - size, y1, size)) {
    for (const x of span(x0 - size, x1, size)) list.push(loop(x + random() * size, y + random() * size, dot, 5));
  }
  return list;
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

function area(rings: Pt[][]) {
  const ax: number[] = [];
  const ay: number[] = [];
  const bx: number[] = [];
  const by: number[] = [];
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      left = Math.min(left, a[0]);
      right = Math.max(right, a[0]);
      top = Math.min(top, a[1]);
      bottom = Math.max(bottom, a[1]);
      if (a[0] === b[0] && a[1] === b[1]) continue;
      ax.push(a[0]);
      ay.push(a[1]);
      bx.push(b[0]);
      by.push(b[1]);
    }
  }
  const count = ax.length;
  if (count < 3) return null;
  const size = Math.max(1, Math.min(512, Math.ceil(count / 4)));
  const height = (bottom - top) / size || 1;
  const band = (y: number) => Math.max(0, Math.min(size - 1, Math.floor((y - top) / height)));
  const bands: number[][] = Array.from({ length: size }, () => []);
  for (let e = 0; e < count; e++) {
    const last = band(Math.max(ay[e], by[e]));
    for (let k = band(Math.min(ay[e], by[e])); k <= last; k++) bands[k].push(e);
  }
  const seen = new Int32Array(count);
  let tick = 0;

  const inside = (x: number, y: number): boolean => {
    if (x < left || x > right || y < top || y > bottom) return false;
    let odd = false;
    for (const e of bands[band(y)]) {
      if (ay[e] > y !== by[e] > y && x < ax[e] + ((y - ay[e]) * (bx[e] - ax[e])) / (by[e] - ay[e])) odd = !odd;
    }
    return odd;
  };

  const crossings = (px: number, py: number, qx: number, qy: number): number[] => {
    const list: number[] = [];
    if (Math.max(px, qx) < left || Math.min(px, qx) > right || Math.max(py, qy) < top || Math.min(py, qy) > bottom) return list;
    tick++;
    const dx = qx - px;
    const dy = qy - py;
    const last = band(Math.max(py, qy));
    for (let k = band(Math.min(py, qy)); k <= last; k++) {
      for (const e of bands[k]) {
        if (seen[e] === tick) continue;
        seen[e] = tick;
        const ex = bx[e] - ax[e];
        const ey = by[e] - ay[e];
        const cross = dx * ey - dy * ex;
        if (cross === 0) continue;
        const wx = ax[e] - px;
        const wy = ay[e] - py;
        const t = (wx * ey - wy * ex) / cross;
        const u = (wx * dy - wy * dx) / cross;
        if (t > 0 && t < 1 && u >= 0 && u < 1) list.push(t);
      }
    }
    return list.sort((m, n) => m - n);
  };

  const clip = (points: Pt[]): Pt[][] => {
    const pieces: Pt[][] = [];
    let current: Pt[] | null = null;
    let state: boolean | null = null;
    for (let i = 1; i < points.length; i++) {
      const [px, py] = points[i - 1];
      const [qx, qy] = points[i];
      const cuts = crossings(px, py, qx, qy);
      const marks = [0, ...cuts, 1];
      for (let k = 1; k < marks.length; k++) {
        const s = marks[k - 1];
        const t = marks[k];
        if (cuts.length || state === null) {
          const m = (s + t) / 2;
          state = inside(px + (qx - px) * m, py + (qy - py) * m);
        }
        if (state) {
          if (!current) current = [[px + (qx - px) * s, py + (qy - py) * s]];
          current.push([px + (qx - px) * t, py + (qy - py) * t]);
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

function roughen(points: Pt[], amount: number, wiggle: number, random: () => number): Pt[] {
  if (amount <= 0) return points;
  const shake = (): number => (random() - 0.5) * 2 * wiggle;
  const out: Pt[] = [];
  points.forEach(([x, y], i) => {
    if (i > 0) {
      const [px, py] = points[i - 1];
      const length = Math.hypot(x - px, y - py);
      if (length > 16) {
        const steps = Math.min(40, Math.ceil(length / 12));
        const bow = (random() - 0.5) * Math.min(length * 0.015, 2.5) * amount;
        const nx = -(y - py) / length;
        const ny = (x - px) / length;
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          const b = bow * 4 * t * (1 - t);
          out.push([px + (x - px) * t + nx * b + shake(), py + (y - py) * t + ny * b + shake()]);
        }
      }
    }
    out.push([x + shake(), y + shake()]);
  });
  return out;
}

export function patternSketch(rings: Pt[][], o: ResolvedOptions): OpSet {
  const layers = PATTERNS[o.fillStyle] ?? [];
  const gap = Math.max(1.5, o.hachureGap > 0 ? o.hachureGap : o.strokeWidth * 4);
  const weight = o.fillWeight > 0 ? o.fillWeight : o.strokeWidth / 2;
  const dot = Math.max(0.3, weight * 0.5);
  const base = -o.hachureAngle - 90;
  const random = dice(o.seed || 1);
  const wiggle = Math.min(0.5, gap * 0.06) * o.roughness;
  const ops: Op[] = [];
  for (const layer of layers) {
    const angle = (((layer.fixed ? 0 : base) + layer.turn) * Math.PI) / 180;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const shape = area(rings.map((ring) => ring.map(([x, y]): Pt => [x * c + y * s, -x * s + y * c])));
    if (!shape) continue;
    for (const motif of layer.draw(shape.box, gap, random, dot)) {
      let pieces: Pt[][];
      if (layer.whole) {
        const mx = motif.reduce((sum, p) => sum + p[0], 0) / motif.length;
        const my = motif.reduce((sum, p) => sum + p[1], 0) / motif.length;
        pieces = shape.inside(mx, my) ? [motif] : [];
      } else {
        pieces = shape.clip(motif);
      }
      for (const piece of pieces) {
        const world = piece.map(([x, y]): Pt => [x * c - y * s, x * s + y * c]);
        const drawn = layer.whole ? world : roughen(world, o.roughness, wiggle, random);
        drawn.forEach(([x, y], k) => ops.push({ op: k === 0 ? 'move' : 'lineTo', data: [x, y] }));
      }
    }
  }
  return { type: 'fillSketch', ops };
}
