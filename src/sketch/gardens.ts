import { hash } from '../ink';
import type { Placer } from '../labels';
import { plantRows, rowAngle } from '../planting';
import { boundsOf, insideShape, lineLength, ringArea } from '../shapes';
import type { Drawing } from './context';
import { sceneShallows, sceneSpeckles, siteSize } from './layers';
import type { Point, Shape } from './scene';
import { colorGap, fade, lineInk, mix, vividness } from './settings';

const PLOT_LONG = 30;
const PLOT_WIDE = 19;
const PLOT_PATH = 1.7;
const SMALLEST_SWING = 9;
const SWING_GAP = 120;
const SWING_ZOOM = 14;
const LANE_ROOM = 2.6;
const MOST_LANES = 3;

function trace(context: CanvasRenderingContext2D, points: Point[]): void {
  points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
}

function addBox(context: CanvasRenderingContext2D, left: number, top: number, wide: number, tall: number): void {
  trace(context, [[left, top], [left + wide, top], [left + wide, top + tall], [left, top + tall]]);
  context.closePath();
}

export function drawSpeckles({ scene, style, context, steps }: Drawing): void {
  if (!style.sand.color.startsWith('#') || style.sand.pattern) return;
  const speckles = sceneSpeckles(scene);
  if (!speckles.length) return;
  const size = siteSize(scene);
  steps.push(() => {
    context.save();
    context.fillStyle = mix(style.sand.color, lineInk(style), 0.38);
    context.beginPath();
    for (const { x, y, seed } of speckles) {
      const reach = (0.35 + 0.45 * hash(seed + 0.2)) * size;
      addBox(context, x - reach, y - reach * 0.8, reach * 2, reach * 1.6);
    }
    context.fill();
    context.restore();
  });
}

export function drawShallows({ scene, style, context, steps }: Drawing): void {
  const { rows, dots, size } = sceneShallows(scene);
  if (!rows.length && !dots.length) return;
  const sand = style.sand.color.startsWith('#') ? style.sand.color : style.paper;
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.strokeStyle = fade(sand, 0.92);
    context.lineWidth = 4.3 * size;
    context.beginPath();
    for (const { x, y, seed } of rows) {
      const reach = (4 + 3.6 * hash(seed + 0.6)) * size;
      const tilt = (hash(seed + 0.4) - 0.5) * 1.6 * size;
      context.moveTo(x - reach, y - tilt);
      context.lineTo(x + reach, y + tilt);
    }
    context.stroke();
    context.fillStyle = mix(sand, lineInk(style), 0.45);
    context.beginPath();
    for (const { x, y, seed } of dots) {
      if (hash(seed + 0.3) > 0.7) continue;
      const reach = (0.4 + 0.45 * hash(seed + 0.2)) * size;
      addBox(context, x - reach, y - reach * 0.8, reach * 2, reach * 1.6);
    }
    context.fill();
    context.restore();
  });
}

export function drawAllotments({ scene, style, context, width, height, steps }: Drawing): void {
  const allotments = scene.allotments ?? [];
  if (!allotments.length) return;
  const size = siteSize(scene);
  const leaf = mix(style.wood.patternColor ?? style.wood.color, style.ink, 0.35);
  const ink = lineInk(style);
  const roof = style.buildings.find((color) => vividness(color) > 40) ?? style.buildings[0];
  for (const shape of allotments) {
    const built = scene.buildings.some((building) => building.length > 0 && insideShape(building[0].points[0], shape));
    const angle = rowAngle(shape);
    const [cosine, sine] = [Math.cos(angle), Math.sin(angle)];
    const [startX, startY] = shape[0].points[0];
    const [long, wide] = [PLOT_LONG * size, PLOT_WIDE * size];
    steps.push(() => {
      const crops: Point[][] = [];
      const heads: { x: number; y: number; reach: number }[] = [];
      const sheds = new Map<string, { x: number; y: number; seed: number }>();
      for (const { x, y, seed } of plantRows(shape, angle, 3.7 * size, 3.5 * size, width, height)) {
        const along = (x - startX) * cosine + (y - startY) * sine;
        const across = (y - startY) * cosine - (x - startX) * sine;
        const row = Math.floor(across / wide);
        const shift = hash(row * 3.1 + 0.4) * long;
        const column = Math.floor((along + shift) / long);
        const plot = row * 57.3 + column * 11.9 + (shape[0].key ?? 0) % 100;
        const [inX, inY] = [along + shift - column * long, across - row * wide];
        if (Math.min(inX, long - inX) < PLOT_PATH * size || Math.min(inY, wide - inY) < PLOT_PATH * size) continue;
        const kind = hash(plot);
        if (kind < 0.24) {
          if (!built && Math.abs(inX - long * 0.3) < 4 * size && Math.abs(inY - wide * 0.5) < 3 * size && !sheds.has(`${row}|${column}`)) sheds.set(`${row}|${column}`, { x, y, seed: plot });
          continue;
        }
        if (kind > 0.88 || hash(seed + 0.3) < 0.08) continue;
        if (kind < 0.62) {
          const reach = (1.1 + 0.6 * hash(seed + 0.2)) * size;
          const turn = angle + (kind < 0.43 ? 0 : Math.PI / 2) + (hash(seed + 0.6) - 0.5) * 0.5;
          crops.push([[x - Math.cos(turn) * reach, y - Math.sin(turn) * reach], [x + Math.cos(turn) * reach, y + Math.sin(turn) * reach]]);
        } else heads.push({ x, y, reach: (0.7 + 0.55 * hash(seed + 0.2)) * size });
      }
      context.save();
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.strokeStyle = leaf;
      context.lineWidth = 0.9 * size;
      context.beginPath();
      for (const crop of crops) trace(context, crop);
      context.stroke();
      context.fillStyle = leaf;
      context.beginPath();
      for (const { x, y, reach } of heads) addBox(context, x - reach, y - reach, reach * 2, reach * 1.8);
      context.fill();
      context.strokeStyle = ink;
      context.fillStyle = roof;
      context.lineWidth = 0.9 * size;
      for (const { x, y, seed } of sheds.values()) {
        const [half, deep] = [(2.9 + hash(seed + 0.2)) * size, (2.2 + 0.6 * hash(seed + 0.5)) * size];
        const corner = (alongX: number, down: number): Point => [
          x + alongX * cosine - down * sine + (hash(seed + alongX) - 0.5) * 0.7,
          y + alongX * sine + down * cosine + (hash(seed + down + 0.3) - 0.5) * 0.7,
        ];
        context.beginPath();
        trace(context, [corner(-half, -deep), corner(half, -deep), corner(half, deep), corner(-half, deep)]);
        context.closePath();
        context.fill();
        context.stroke();
        context.beginPath();
        trace(context, [corner(-half, 0), corner(half, 0)]);
        context.stroke();
      }
      context.restore();
    });
  }
}

export function drawFlowers({ scene, style, context, width, height, steps }: Drawing): void {
  const flowers = scene.flowers ?? [];
  if (!flowers.length) return;
  const size = siteSize(scene);
  const bright = [...style.buildings, style.road.colors?.primary].filter((color): color is string => !!color && color.startsWith('#') && vividness(color) >= 40 && colorGap(color, style.park.color) > 60);
  const colors = bright.length ? bright : [lineInk(style)];
  const petals: Map<string, { x: number; y: number; reach: number }[]> = new Map(colors.map((color) => [color, []]));
  flowers.forEach((shape, index) => {
    const key = shape[0].key ?? index;
    const [left, top, right, bottom] = boundsOf(shape[0].points);
    const plants = plantRows(shape, rowAngle(shape), 4.3 * size, 4.3 * size, width, height);
    const spots = plants.length ? plants : [{ x: (left + right) / 2, y: (top + bottom) / 2, seed: key % 1000 }];
    for (const { x, y, seed } of spots) {
      const color = colors[Math.floor(hash((key % 97) + Math.floor(hash(seed + 0.7) * 1.6)) * colors.length)];
      petals.get(color)!.push({ x: x + (hash(seed + 0.1) - 0.5) * size, y: y + (hash(seed + 0.5) - 0.5) * size, reach: (1 + 0.55 * hash(seed + 0.2)) * size });
    }
  });
  steps.push(() => {
    context.save();
    context.strokeStyle = fade(lineInk(style), 0.55);
    context.lineWidth = 0.45 * size;
    for (const [color, list] of petals) {
      context.fillStyle = color;
      context.beginPath();
      for (const { x, y, reach } of list) {
        context.moveTo(x - reach, y);
        context.bezierCurveTo(x - reach, y - reach * 1.3, x + reach, y - reach * 1.3, x + reach, y);
        context.bezierCurveTo(x + reach, y + reach * 1.3, x - reach, y + reach * 1.3, x - reach, y);
        context.closePath();
      }
      context.fill();
      context.stroke();
    }
    context.restore();
  });
}

function inward(points: Point[], shape: Shape, distance: number): Point[] {
  const ring = points.slice(0, -1);
  const side = [1, -1].find((way) => {
    const [[fromX, fromY], [toX, toY]] = [ring[0], ring[1]];
    const span = Math.hypot(toX - fromX, toY - fromY) || 1;
    return insideShape([(fromX + toX) / 2 - ((toY - fromY) / span) * way, (fromY + toY) / 2 + ((toX - fromX) / span) * way], shape);
  }) ?? 1;
  return points.map((_, index): Point => {
    const place = index % ring.length;
    const [x, y] = ring[place];
    const [before, after] = [ring[(place + ring.length - 1) % ring.length], ring[(place + 1) % ring.length]];
    const span = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    return [x - ((after[1] - before[1]) / span) * distance * side, y + ((after[0] - before[0]) / span) * distance * side];
  });
}

export function drawRunningTracks({ scene, style, context, steps }: Drawing): void {
  const tracks = scene.tracks ?? [];
  if (!tracks.length) return;
  const ink = lineInk(style);
  const warm = style.buildings
    .filter((color) => color.startsWith('#') && parseInt(color.slice(1, 3), 16) > parseInt(color.slice(5, 7), 16) + 40)
    .sort((first, second) => vividness(second) - vividness(first))[0];
  const ground = warm ? mix(warm, style.paper, 0.25) : mix(style.paper, ink, 0.22);
  steps.push(() => {
    context.save();
    context.lineJoin = 'round';
    for (const shape of tracks) {
      context.fillStyle = ground;
      context.strokeStyle = ink;
      context.lineWidth = 0.9;
      context.beginPath();
      for (const { points } of shape) {
        trace(context, points);
        context.closePath();
      }
      context.fill('evenodd');
      context.stroke();
      if (shape.length < 2) continue;
      const [outer, inner] = [shape[0].points, shape[1].points];
      const across = (ringArea(outer) - ringArea(inner)) / ((lineLength(outer) + lineLength(inner)) / 2);
      const lanes = Math.min(MOST_LANES, Math.floor(across / LANE_ROOM) - 1);
      context.strokeStyle = style.paper;
      context.lineWidth = Math.min(0.9, across * 0.12);
      for (let lane = 1; lane <= lanes; lane++) {
        context.beginPath();
        trace(context, inward(outer, shape, (across * lane) / (lanes + 1)));
        context.stroke();
      }
    }
    context.restore();
  });
}

export function drawPlaygrounds({ scene, style, context, steps }: Drawing): void {
  const playgrounds = scene.playgrounds ?? [];
  if (!playgrounds.length) return;
  steps.push(() => {
    context.save();
    context.fillStyle = style.sand.color;
    context.beginPath();
    for (const shape of playgrounds) {
      trace(context, shape[0].points);
      context.closePath();
    }
    context.fill();
    context.restore();
  });
}

export function drawSwings(drawing: Drawing, placer: Placer): void {
  const { scene, style, context, text, steps } = drawing;
  if (scene.zoom < SWING_ZOOM) return;
  const size = siteSize(scene) * 1.05;
  const swings: { x: number; y: number; seed: number }[] = [];
  (scene.playgrounds ?? []).forEach((shape, index) => {
    const [left, top, right, bottom] = boundsOf(shape[0].points);
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    if (Math.max(right - left, bottom - top) < SMALLEST_SWING || swings.some((swing) => Math.hypot(swing.x - x, swing.y - y) < SWING_GAP)) return;
    if (!placer.tryAdd([[x - 8 * size, y - 7 * size, x + 8 * size, y + 6 * size]])) return;
    if (!drawing.shows('Playground', [x, y], [x - 8 * size, y - 7 * size, x + 8 * size, y + 6 * size])) return;
    swings.push({ x, y, seed: (shape[0].key ?? index) % 1000 });
  });
  if (!swings.length) return;
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const { x, y, seed } of swings) {
      const loose = (value: number, place: number) => value * size + (hash(seed + place) - 0.5) * 0.8;
      const lean = (hash(seed + 0.9) - 0.5) * 2.6;
      context.beginPath();
      trace(context, [[x + loose(-6.6, 1), y + loose(4.6, 2)], [x + loose(-4.6, 3), y + loose(-5, 4)], [x + loose(-3, 5), y + loose(4.4, 6)]]);
      trace(context, [[x + loose(3, 7), y + loose(4.6, 8)], [x + loose(4.6, 9), y + loose(-5, 10)], [x + loose(6.6, 11), y + loose(4.4, 12)]]);
      trace(context, [[x + loose(-4.6, 3), y + loose(-5, 4)], [x + loose(4.6, 9), y + loose(-5, 10)]]);
      trace(context, [[x - 1.5 * size, y - 5 * size], [x + (lean - 1.5) * size, y + 1.6 * size], [x + (lean + 1.5) * size, y + 1.6 * size], [x + 1.5 * size, y - 5 * size]]);
      context.strokeStyle = style.paper;
      context.lineWidth = 3.4 * size;
      context.stroke();
      context.strokeStyle = text;
      context.lineWidth = 1.05 * size;
      context.stroke();
    }
    context.restore();
  });
}
