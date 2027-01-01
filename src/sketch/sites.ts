import { hash } from '../ink';
import type { Placer } from '../labels';
import { insideShape, mainAngle } from '../shapes';
import type { Areas } from './areas';
import type { Drawing } from './context';
import { metreSize, sceneGraves, sceneReeds, siteSize } from './layers';
import type { Point, Shape } from './scene';
import { colorGap, fade, lineInk, mix } from './settings';

const RUNWAY_METRES: Record<string, number> = { runway: 45, taxiway: 16 };
const RUNWAY_MINIMUM: Record<string, number> = { runway: 2.6, taxiway: 1 };
const HELIPAD_REACH = 7.5;
const DAM_GAP = 6;

export function damStrokes(shape: Shape, size: number, loose: number): { from: Point; to: Point }[] {
  const turn = (mainAngle(shape) * Math.PI) / 180;
  const [alongX, alongY] = [Math.cos(turn), Math.sin(turn)];
  const { points, key = 0 } = shape[0];
  const places = points.map(([x, y]) => [x * alongX + y * alongY, y * alongX - x * alongY]);
  const [start, end] = [Math.min(...places.map(([along]) => along)), Math.max(...places.map(([along]) => along))];
  const [low, high] = [Math.min(...places.map(([, across]) => across)), Math.max(...places.map(([, across]) => across))];
  const at = (along: number, across: number): Point => [along * alongX - across * alongY, along * alongY + across * alongX];
  const strokes: { from: Point; to: Point }[] = [];
  for (let along = start + DAM_GAP * size * 0.6, index = 0; along < end; along += DAM_GAP * size * (0.8 + 0.4 * hash(key + index)), index++) {
    let first = NaN;
    let last = NaN;
    for (let across = low; across <= high; across += 1) {
      if (!insideShape(at(along, across), shape)) continue;
      if (Number.isNaN(first)) first = across;
      last = across;
    }
    if (!(last - first > 2)) continue;
    const reach = (last - first) * (0.4 + 0.35 * hash(key + index + 0.3));
    strokes.push({ from: at(along, first), to: at(along + (hash(key + index + 0.6) - 0.5) * 2 * loose, first + reach) });
  }
  return strokes;
}

export function drawGraves(drawing: Drawing, areas: Areas): void {
  const { scene, style, context, steps } = drawing;
  const graves = scene.graves ?? [];
  if (!graves.length) return;
  const size = siteSize(scene);
  areas('graves', graves, () => ({ color: fade(style.park.color, 0.5) }));
  steps.push(() => {
    context.save();
    context.strokeStyle = mix(lineInk(style), style.paper, 0.3);
    context.fillStyle = style.paper;
    context.lineWidth = 0.75 * size;
    context.beginPath();
    for (const { x, y, seed } of sceneGraves(scene)) {
      const half = (1.4 + 0.6 * hash(seed + 0.2)) * size;
      const tall = (3.2 + 1.5 * hash(seed + 0.5)) * size;
      const lean = (hash(seed + 0.7) - 0.5) * size;
      const [foot, shoulder, crown] = [y + tall / 2, y - tall * 0.15, y - tall * 0.75];
      context.moveTo(x - half, foot);
      context.lineTo(x - half + lean, shoulder);
      context.bezierCurveTo(x - half + lean, crown, x + half + lean, crown, x + half + lean, shoulder);
      context.lineTo(x + half, foot);
      context.lineTo(x - half, foot);
    }
    context.fill();
    context.stroke();
    context.restore();
  });
}

export function drawDams(drawing: Drawing): void {
  const { scene, style, context, roughness, sketched, paint, line, steps } = drawing;
  const dams = scene.dams ?? [];
  if (!dams.length) return;
  const size = siteSize(scene);
  const ink = lineInk(style);
  steps.push(() => {
    context.save();
    context.fillStyle = mix(style.paper, ink, 0.2);
    context.beginPath();
    for (const { points } of dams.flat()) {
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
    }
    context.fill('evenodd');
    context.strokeStyle = mix(ink, style.paper, 0.35);
    context.lineWidth = 0.8 * size;
    context.lineCap = 'round';
    context.beginPath();
    for (const { from, to } of dams.flatMap((shape) => damStrokes(shape, size, Math.min(1.4, roughness)))) {
      context.moveTo(...from);
      context.lineTo(...to);
    }
    context.stroke();
    context.restore();
  });
  dams.forEach((shape, index) => sketched(() => paint(line('dam', shape, index), { stroke: ink, strokeWidth: 1.2 * size })));
}

export function drawMarsh(drawing: Drawing): void {
  const { scene, style, context, steps } = drawing;
  if (!scene.marsh?.length) return;
  const size = siteSize(scene);
  const puddle = colorGap(style.water.color, style.paper) > 60 ? style.water.color : (style.water.patternColor ?? style.ink);
  const reed = mix(style.wood.patternColor ?? style.wood.color, style.ink, 0.35);
  steps.push(() => {
    const tufts = sceneReeds(scene);
    context.save();
    context.lineCap = 'round';
    context.lineWidth = 1.3 * size;
    context.strokeStyle = puddle;
    context.beginPath();
    for (const { x, y, seed } of tufts) {
      const reach = (3 + 3.2 * hash(seed + 0.6)) * size;
      const tilt = (hash(seed + 0.4) - 0.5) * size;
      context.moveTo(x - reach, y + 1.8 * size - tilt);
      context.lineTo(x + reach * (0.7 + 0.5 * hash(seed + 0.1)), y + 1.8 * size + tilt);
    }
    context.stroke();
    context.lineWidth = 0.85 * size;
    context.strokeStyle = reed;
    context.beginPath();
    for (const { x, y, seed } of tufts) {
      const tall = (3.4 + 2.4 * hash(seed + 0.2)) * size;
      for (const lean of [-2.4, 0.2, 2.5]) {
        const tip = (lean + (hash(seed + lean) - 0.5) * 1.4) * size;
        const rise = tall * (Math.abs(lean) < 1 ? 1.15 : 0.65 + 0.3 * hash(seed + lean + 0.3));
        context.moveTo(x + lean * 0.25 * size, y + 0.8 * size);
        context.lineTo(x + tip, y - rise);
      }
    }
    context.stroke();
    context.restore();
  });
}

export function drawRunways(drawing: Drawing, areas: Areas): void {
  const { scene, style, sketched, paint, line, context, steps } = drawing;
  const ink = lineInk(style);
  const aprons: Shape[] = scene.aprons ?? [];
  if (aprons.length) areas('aprons', aprons, () => ({ color: mix(style.paper, ink, 0.12) }));
  const ways = scene.runways ?? [];
  if (!ways.length) return;
  const metre = metreSize(scene);
  const strips = ways
    .map((way, index) => ({ ...way, index, wide: Math.max(RUNWAY_MINIMUM[way.kind], RUNWAY_METRES[way.kind] * metre) }))
    .sort((first, second) => first.wide - second.wide);
  for (const [extra, stroke] of [[1.7, ink], [0, mix(style.paper, ink, 0.32)]] as const) {
    for (const { shape, index, wide } of strips) {
      sketched(() => paint(line('runway', shape, index), { stroke, strokeWidth: wide + extra }));
    }
  }
  steps.push(() => {
    context.save();
    context.strokeStyle = style.paper;
    context.setLineDash([9, 7]);
    for (const { shape, kind, wide } of strips) {
      if (kind !== 'runway' || wide < 4) continue;
      context.lineWidth = Math.max(0.9, wide * 0.09);
      context.beginPath();
      for (const { points } of shape) points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
    }
    context.restore();
  });
}

export function drawHelipads(drawing: Drawing, placer: Placer): void {
  const { scene, style, context, text, steps } = drawing;
  const size = siteSize(scene);
  const reach = HELIPAD_REACH * size;
  const pads = (scene.helipads ?? []).filter(([x, y]) => {
    const box: [number, number, number, number] = [x - reach, y - reach, x + reach, y + reach];
    return placer.tryAdd([box]) && drawing.shows('Helipad', [x, y], box);
  });
  if (!pads.length) return;
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = text;
    context.fillStyle = style.paper;
    for (const [x, y] of pads) {
      const seed = Math.abs(Math.round(x * 3.7 + y * 1.9)) % 1000;
      const loose = (place: number) => (hash(seed + place) - 0.5) * 0.9 * size;
      context.lineWidth = 1.1 * size;
      context.beginPath();
      for (let step = 0; step <= 14; step++) {
        const turn = (step / 14) * Math.PI * 2;
        const far = reach * (1 + (hash(seed + (step % 14) * 1.3) - 0.5) * 0.12);
        const [edgeX, edgeY] = [x + Math.cos(turn) * far, y + Math.sin(turn) * far];
        if (step) context.lineTo(edgeX, edgeY);
        else context.moveTo(edgeX, edgeY);
      }
      context.fill();
      context.stroke();
      context.lineWidth = 1.5 * size;
      context.beginPath();
      context.moveTo(x - 2.4 * size + loose(1), y - 3.6 * size + loose(2));
      context.lineTo(x - 2.4 * size + loose(3), y + 3.6 * size + loose(4));
      context.moveTo(x + 2.4 * size + loose(5), y - 3.6 * size + loose(6));
      context.lineTo(x + 2.4 * size + loose(7), y + 3.6 * size + loose(8));
      context.moveTo(x - 2.4 * size, y + loose(9));
      context.lineTo(x + 2.4 * size, y + loose(10));
      context.stroke();
    }
    context.restore();
  });
}
