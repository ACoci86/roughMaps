import { hash } from '../ink';
import type { Placer } from '../labels';
import { ringArea } from '../shapes';
import type { Areas } from './areas';
import type { Drawing } from './context';
import { sceneGraves, sceneReeds, siteSize } from './layers';
import type { Point, Shape } from './scene';
import { colorGap, fade, lineInk, mix } from './settings';

type Mark = { path: Point[] } | { circle: Point; reach: number };

const RUNWAY_METRES: Record<string, number> = { runway: 45, taxiway: 16 };
const RUNWAY_MINIMUM: Record<string, number> = { runway: 2.6, taxiway: 1 };
const HELIPAD_REACH = 7.5;
const SMALLEST_MARKED = 7;
const SMALLEST_DETAILED = 13;

const both = (path: Point[]): Mark[] => [{ path }, { path: path.map(([along, across]): Point => [-along, across]) }];
const HALFWAY: Mark = { path: [[0, -0.5], [0, 0.5]] };
const SIDELINES: Mark[] = [{ path: [[-0.5, -0.37], [0.5, -0.37]] }, { path: [[-0.5, 0.37], [0.5, 0.37]] }];

const FIELD_MARKS: Record<string, Mark[]> = {
  football: [HALFWAY, { circle: [0, 0], reach: 0.14 }, ...both([[0.5, -0.29], [0.35, -0.29], [0.35, 0.29], [0.5, 0.29]])],
  rugby: [HALFWAY, ...both([[0.28, -0.5], [0.28, 0.5]]), ...both([[0.44, -0.5], [0.44, 0.5]])],
  hockey: [HALFWAY, ...both([[0.5, -0.27], [0.4, -0.23], [0.35, -0.1], [0.35, 0.1], [0.4, 0.23], [0.5, 0.27]])],
  basketball: [HALFWAY, { circle: [0, 0], reach: 0.12 }, ...both([[0.5, -0.42], [0.36, -0.36], [0.26, -0.18], [0.24, 0], [0.26, 0.18], [0.36, 0.36], [0.5, 0.42]])],
  tennis: [HALFWAY, ...SIDELINES, ...both([[0.27, -0.37], [0.27, 0.37]]), { path: [[-0.27, 0], [0.27, 0]] }],
  volleyball: [HALFWAY, ...both([[0.17, -0.5], [0.17, 0.5]])],
  plain: [HALFWAY],
  empty: [],
};

const SPORT_MARKS: Record<string, string> = {
  soccer: 'football',
  futsal: 'football',
  kickabout: 'football',
  rugby: 'rugby',
  rugby_union: 'rugby',
  rugby_league: 'rugby',
  american_football: 'rugby',
  gaelic_games: 'rugby',
  field_hockey: 'hockey',
  hockey: 'hockey',
  handball: 'hockey',
  basketball: 'basketball',
  netball: 'basketball',
  tennis: 'tennis',
  padel: 'tennis',
  badminton: 'tennis',
  pickleball: 'tennis',
  volleyball: 'volleyball',
  beachvolleyball: 'volleyball',
  multi: 'plain',
};

function marksFor(sport: string): Mark[] {
  if (!sport) return FIELD_MARKS.plain;
  const known = sport.split(';').map((name) => SPORT_MARKS[name.trim()]).find(Boolean);
  return FIELD_MARKS[known ?? 'empty'];
}

function fourCorners(points: Point[]): Point[] | null {
  const kept = points.filter(([x, y], index) => {
    const [beforeX, beforeY] = points[(index + points.length - 1) % points.length];
    return Math.hypot(x - beforeX, y - beforeY) > 0.01;
  });
  while (kept.length > 4) {
    let least = Infinity;
    let flattest = 0;
    kept.forEach((point, index) => {
      const size = ringArea([kept[(index + kept.length - 1) % kept.length], point, kept[(index + 1) % kept.length]]);
      if (size < least) [least, flattest] = [size, index];
    });
    if (least > ringArea(kept) * 0.03) return null;
    kept.splice(flattest, 1);
  }
  return kept.length === 4 ? kept : null;
}

function pitchFrame(points: Point[]) {
  const corners = fourCorners(points);
  if (!corners) return null;
  const side = (index: number) => Math.hypot(corners[(index + 1) % 4][0] - corners[index][0], corners[(index + 1) % 4][1] - corners[index][1]);
  const [first, second] = [(side(0) + side(2)) / 2, (side(1) + side(3)) / 2];
  const [start, startEnd, endEnd, end] = first >= second ? corners : [corners[1], corners[2], corners[3], corners[0]];
  const at = ([along, across]: Point): Point => {
    const [u, v] = [along + 0.5, across + 0.5];
    return [0, 1].map((axis) => (1 - v) * ((1 - u) * start[axis] + u * startEnd[axis]) + v * ((1 - u) * end[axis] + u * endEnd[axis])) as Point;
  };
  return { long: Math.max(first, second), short: Math.min(first, second), at };
}

export function drawPitches(drawing: Drawing): void {
  const { scene, style, context, roughness, wobble, steps, hasOutline, outlineWidth, inked, sketched, shaped, paint, ink } = drawing;
  const pitches = scene.pitches ?? [];
  if (!pitches.length) return;
  const loose = Math.min(1.4, roughness);
  const chalk = mix(lineInk(style), style.paper, 0.2);
  steps.push(() => {
    context.save();
    context.fillStyle = fade(style.wood.color, 0.55);
    for (const { shape } of pitches) {
      context.beginPath();
      shape[0].points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
      context.fill();
      if (hasOutline) continue;
      context.strokeStyle = chalk;
      context.lineWidth = 0.9;
      context.stroke();
    }
    context.restore();
  });
  if (hasOutline) {
    pitches.forEach(({ shape }, index) => {
      const seed = (shape[0].key ?? index) + 1;
      sketched(() => {
        const edge = shaped(`pitches|edge|${roughness}`, index, shape, { ...wobble, roughness: 0.8 * roughness, seed, stroke: '#000', disableMultiStroke: true });
        if (inked) ink(edge, Math.max(1.1, outlineWidth * 1.9), seed + 6);
        else paint(edge, { stroke: style.ink, strokeWidth: outlineWidth });
      });
    });
  }
  pitches.forEach(({ shape, sport }, pitchIndex) => {
    const { points, key = pitchIndex } = shape[0];
    const frame = pitchFrame(points);
    if (!frame || frame.short < SMALLEST_MARKED) return;
    const { long, short, at } = frame;
    const marks = marksFor(sport);
    const shown = short < SMALLEST_DETAILED ? marks.slice(0, 1) : marks;
    if (!shown.length) return;
    steps.push(() => {
      const shaky = ([x, y]: Point, seed: number): Point => [x + (hash(key + seed) - 0.5) * loose, y + (hash(key + seed + 0.5) - 0.5) * loose];
      context.save();
      context.strokeStyle = chalk;
      context.lineWidth = Math.min(1.1, 0.6 + short * 0.008) * (0.9 + 0.2 * hash(key));
      context.beginPath();
      shown.forEach((mark, markIndex) => {
        if ('path' in mark) {
          mark.path.forEach((spot, index) => {
            const [x, y] = shaky(at(spot), markIndex * 13 + index);
            if (index) context.lineTo(x, y);
            else context.moveTo(x, y);
          });
          return;
        }
        const [middleAlong, middleAcross] = mark.circle;
        for (let step = 0; step <= 14; step++) {
          const turn = (step / 14) * Math.PI * 2 + key;
          const reach = mark.reach * (1 + (hash(key + step) - 0.5) * 0.12 * loose);
          const [x, y] = at([middleAlong + (Math.cos(turn) * reach * short) / long, middleAcross + Math.sin(turn) * reach]);
          if (step) context.lineTo(x, y);
          else context.moveTo(x, y);
        }
      });
      context.stroke();
      context.restore();
    });
  });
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
  const metre = (512 * 2 ** scene.zoom) / (40075016.686 * Math.cos((scene.center[1] * Math.PI) / 180));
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

export function drawHelipads({ scene, style, context, text, steps }: Drawing, placer: Placer): void {
  const size = siteSize(scene);
  const reach = HELIPAD_REACH * size;
  const pads = (scene.helipads ?? []).filter(([x, y]) => placer.tryAdd([[x - reach, y - reach, x + reach, y + reach]]));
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
