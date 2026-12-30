import { hash } from '../ink';
import { boundsOf, insideShape, spaced } from '../shapes';
import type { Drawing } from './context';
import { siteSize } from './layers';
import type { Point, Scene, Shape } from './scene';
import { fade, lineInk, mix } from './settings';

type Tick = { from: Point; to: Point };
type Quarry = { steps: Point[][]; ticks: Tick[] };

const STEP_DEPTH = 7;
const TICK_GAP = 3.6;
const MOST_STEPS = 3;
const EDGE = 12;

const pits = new WeakMap<Scene, Quarry[]>();

function dig(shape: Shape, size: number, { width, height }: Scene): Quarry {
  const quarry: Quarry = { steps: [], ticks: [] };
  const gap = TICK_GAP * size;
  const rims = shape.map(({ points }) =>
    spaced([...points, points[0]], gap).filter(({ x, y }) => x > -EDGE * 3 && y > -EDGE * 3 && x < width + EDGE * 3 && y < height + EDGE * 3),
  );
  const wall = rims.flat();
  const cell = STEP_DEPTH * size;
  const near = new Map<string, Point[]>();
  for (const { x, y } of wall) {
    const key = `${Math.floor(x / cell)}|${Math.floor(y / cell)}`;
    const list = near.get(key);
    if (list) list.push([x, y]);
    else near.set(key, [[x, y]]);
  }
  const clear = ([x, y]: Point, room: number): boolean => {
    const reach = Math.ceil(room / cell);
    const [column, row] = [Math.floor(x / cell), Math.floor(y / cell)];
    for (let nextColumn = column - reach; nextColumn <= column + reach; nextColumn++) {
      for (let nextRow = row - reach; nextRow <= row + reach; nextRow++) {
        if (near.get(`${nextColumn}|${nextRow}`)?.some(([wallX, wallY]) => Math.hypot(wallX - x, wallY - y) < room)) return false;
      }
    }
    return true;
  };
  const seedBase = (shape[0].key ?? 0) % 1000;
  for (const rim of rims) {
    const probe = rim.find(({ x, y, alongX, alongY }) => insideShape([x - alongY * 0.6, y + alongX * 0.6], shape) !== insideShape([x + alongY * 0.6, y - alongX * 0.6], shape));
    if (!probe) continue;
    const side = insideShape([probe.x - probe.alongY * 0.6, probe.y + probe.alongX * 0.6], shape) ? 1 : -1;
    for (let level = 0; level <= MOST_STEPS; level++) {
      const depth = level * STEP_DEPTH * size;
      let step: Point[] = [];
      let last = -9;
      rim.forEach(({ x, y, alongX, alongY }, index) => {
        const [inX, inY] = [-alongY * side, alongX * side];
        const wave = depth * (1 + 0.16 * hash(seedBase + Math.floor(index / 6) + level * 7));
        const at: Point = [x + inX * wave, y + inY * wave];
        if (level && (!insideShape(at, shape) || !clear(at, depth * 0.93))) return;
        const seed = seedBase + index * 1.7 + level * 13;
        const before = step[step.length - 1];
        if (level) {
          if (before && index - last < 5 && Math.hypot(at[0] - before[0], at[1] - before[1]) < gap * 2.6 && hash(seed) > 0.05 * level) step.push(at);
          else quarry.steps.push((step = [at]));
        }
        last = index;
        const long = (2 + 2 * hash(seed + 0.2)) * size;
        const lean = (hash(seed + 0.8) - 0.5) * 1.4 * size;
        const to: Point = [at[0] + inX * long + alongX * lean, at[1] + inY * long + alongY * lean];
        if (hash(seed + 0.5) > 0.25 + level * 0.12 && insideShape(to, shape)) quarry.ticks.push({ from: at, to });
      });
    }
  }
  quarry.steps = quarry.steps.filter((step) => step.length > 3);
  return quarry;
}

function sceneQuarries(scene: Scene): Quarry[] {
  let quarries = pits.get(scene);
  if (!quarries) {
    const size = siteSize(scene);
    pits.set(scene, (quarries = (scene.quarries ?? []).map((shape) => dig(shape, size, scene))));
  }
  return quarries;
}

export function drawQuarries(drawing: Drawing): void {
  const { scene, style, context, roughness, wobble, steps, sketched, shaped, paint } = drawing;
  const list = scene.quarries ?? [];
  if (!list.length) return;
  const size = siteSize(scene);
  const ink = mix(lineInk(style), style.paper, 0.2);
  const dust = style.sand.color.startsWith('#') ? fade(style.sand.color, 0.75) : fade(ink, 0.08);
  list.forEach((shape, index) => {
    const [left, top, right, bottom] = boundsOf(shape[0].points);
    if (right < 0 || bottom < 0 || left > scene.width || top > scene.height) return;
    sketched(() => {
      const pit = shaped(`quarry|${roughness}`, index, shape, { ...wobble, seed: (shape[0].key ?? index) + 1, fill: '#000', fillStyle: 'solid' });
      paint(pit, { stroke: ink, strokeWidth: 1.2 * size, fill: dust });
    });
    steps.push(() => {
      const { steps: ledges, ticks } = sceneQuarries(scene)[index];
      context.save();
      context.strokeStyle = ink;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.lineWidth = 0.8 * size;
      context.beginPath();
      for (const ledge of ledges) ledge.forEach(([x, y], point) => (point ? context.lineTo(x, y) : context.moveTo(x, y)));
      for (const { from, to } of ticks) {
        context.moveTo(from[0], from[1]);
        context.lineTo(to[0], to[1]);
      }
      context.stroke();
      context.restore();
    });
  });
}
