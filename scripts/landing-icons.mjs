import rough from 'roughjs/bundled/rough.esm.js';
import { mkdirSync, writeFileSync } from 'node:fs';

const out = process.argv[2] ?? 'public/landing/icons';
const g = rough.generator();
const ink = '#1c1b19';
const blue = '#2b88d0';
const red = '#e4572e';
const paper = '#ffffff';
const line = { stroke: ink, strokeWidth: 1.8, roughness: 1.15, bowing: 1.2 };
const hatch = (fill) => ({ ...line, fill, fillStyle: 'hachure', hachureGap: 4.2, fillWeight: 1.3, hachureAngle: -41 });
const blank = { ...line, fill: paper, fillStyle: 'solid' };

const oval = (cx, cy, rx, ry) => Array.from({ length: 14 }, (_, i) => [cx + rx * Math.cos((i / 14) * Math.PI * 2), cy + ry * Math.sin((i / 14) * Math.PI * 2)]);
const tilt = (points, turn = 0.6, cx = 24, cy = 24) => points.map(([x, y]) => [cx + (x - cx) * Math.cos(turn) - (y - cy) * Math.sin(turn), cy + (x - cx) * Math.sin(turn) + (y - cy) * Math.cos(turn) - 2]);
const shift = (points, scale, dx, dy) => points.map(([x, y]) => [x * scale + dx, y * scale + dy]);
const tackParts = (scale, dx, dy) => [
  ['linearPath', shift(tilt([[24, 25], [24, 45]]), scale, dx, dy), { ...line, strokeWidth: 1.6, roughness: 0.6 }],
  ['polygon', shift(tilt(oval(24, 24, 12, 3.5)), scale, dx, dy), { ...line, fill: red, fillStyle: 'solid', roughness: 0.7 }],
  ['polygon', shift(tilt([[19.5, 9], [28.5, 9], [27, 23], [21, 23]]), scale, dx, dy), hatch(red)],
  ['polygon', shift(tilt(oval(24, 8, 10, 3.5)), scale, dx, dy), { ...line, fill: red, fillStyle: 'solid', roughness: 0.7 }],
];
const along = (t) => [8 + 30 * t - 6 * Math.sin(Math.PI * t), 40 - 28 * t - 8 * Math.sin(Math.PI * t)];
const dash = (from, to) => Array.from({ length: 4 }, (_, i) => along(from + ((to - from) * i) / 3));

const icons = {
  pin: [
    ['polygon', [[7, 18], [37, 14], [40, 44], [9, 46]], blank],
    ["line", 14, 30, 32, 28, line],
    ['line', 15, 35, 28, 34, line],
    ...tackParts(0.6, 13, 2),
  ],
  route: [
    ['curve', dash(0.12, 0.3), { ...line, roughness: 0.5 }],
    ['curve', dash(0.42, 0.6), { ...line, roughness: 0.5 }],
    ['curve', dash(0.72, 0.88), { ...line, roughness: 0.5 }],
    ['circle', 8, 40, 9, { ...line, fill: red, fillStyle: 'solid', roughness: 0.6 }],
    ['line', 38, 5, 38, 24, line],
    ['polygon', [[38, 5], [46, 9], [38, 13]], { ...line, fill: red, fillStyle: 'solid', roughness: 0.6 }],
  ],
  hills: [
    ['polygon', [[4, 40], [18, 12], [31, 40]], hatch(blue)],
    ['polygon', [[19, 40], [32, 19], [44, 40]], blank],
    ['line', 28, 26, 36, 26, line],
  ],
  patterns: [
    ['rectangle', 6, 7, 23, 23, { ...line, fill: blue, fillStyle: 'zigzag', hachureGap: 4.5, fillWeight: 1.2 }],
    ['rectangle', 19, 19, 23, 23, blank],
    ['rectangle', 19, 19, 23, 23, { ...line, fill: red, fillStyle: 'cross-hatch', hachureGap: 5, fillWeight: 1.1 }],
  ],
  lettering: [
    ['linearPath', [[9, 38], [18, 9], [27, 38]], { ...line, strokeWidth: 2.2 }],
    ['line', 12.5, 28, 23.5, 28, { ...line, strokeWidth: 2.2 }],
    ['circle', 35, 32, 11, line],
    ['line', 40.5, 25, 40.5, 38, line],
    ['curve', [[6, 44], [18, 41.5], [30, 44], [42, 42]], { ...line, stroke: red, strokeWidth: 2 }],
  ],
  globe: [
    ['circle', 24, 24, 36, hatch(blue)],
    ['ellipse', 24, 24, 14, 36, line],
    ['line', 7, 18, 41, 18, line],
    ['line', 7, 30, 41, 30, line],
  ],
  layers: [
    ['polygon', [[24, 30], [43, 36], [24, 43], [5, 36]], blank],
    ['polygon', [[24, 19], [43, 25.5], [24, 32], [5, 25.5]], blank],
    ['polygon', [[24, 6], [43, 13], [24, 20], [5, 13]], hatch(blue)],
  ],
  lock: [
    ['path', 'M15 21v-5.5a9 9 0 0 1 18 0V21', line],
    ['rectangle', 9, 21, 30, 22, hatch(blue)],
    ['circle', 24, 30.5, 5, blank],
    ['line', 24, 33, 24, 37, line],
  ],
  code: [
    ['linearPath', [[15, 13], [5, 24], [15, 35]], { ...line, strokeWidth: 2.2 }],
    ['linearPath', [[33, 13], [43, 24], [33, 35]], { ...line, strokeWidth: 2.2 }],
    ['line', 28, 9, 20, 39, { ...line, stroke: red, strokeWidth: 2.2 }],
  ],
  tack: tackParts(1, 0, 0),
  blocks: [
    ['polygon', [[28, 24], [36, 28], [36, 44], [28, 40]], blank],
    ['polygon', [[36, 28], [45, 24], [45, 40], [36, 44]], blank],
    ['polygon', [[36, 20], [45, 24], [36, 28], [28, 24]], blank],
    ['polygon', [[6, 13], [17, 18], [17, 44], [6, 38]], blank],
    ['polygon', [[17, 18], [28, 13], [28, 38], [17, 44]], hatch(blue)],
    ['polygon', [[17, 7], [28, 13], [17, 18], [6, 13]], { ...line, fill: red, fillStyle: 'solid', roughness: 0.7 }],
  ],
};

const weight = { pin: 1.3, route: 1.3, hills: 1.3, patterns: 1.3, lettering: 1.3, blocks: 1.3 };
const firstSeed = { pin: 22, route: 26, hills: 31, patterns: 34, lettering: 37, globe: 57, layers: 61, lock: 64, code: 68, tack: 74, blocks: 79 };

mkdirSync(out, { recursive: true });
for (const [name, parts] of Object.entries(icons)) {
  let seed = firstSeed[name];
  const paths = parts
    .flatMap(([kind, ...rest]) => {
      const options = { ...rest.pop(), seed: seed++ };
      return g.toPaths(g[kind](...rest, options));
    })
    .map((p) => `<path d="${p.d}" fill="${p.fill ?? 'none'}" stroke="${p.stroke}" stroke-width="${+(p.strokeWidth * (weight[name] ?? 1)).toFixed(2)}"/>`)
    .join('');
  writeFileSync(
    `${out}/${name}.svg`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>\n`,
  );
}
console.log(`${Object.keys(icons).length} icons written to ${out}`);
