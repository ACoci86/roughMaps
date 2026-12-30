import { hash } from '../ink';
import { boundsOf, insideShape, ringArea, simplifyShape } from '../shapes';
import type { Drawing } from './context';
import { metreSize } from './layers';
import type { Point, Scene, Shape } from './scene';
import { fade, lineInk, mix } from './settings';

type Mark = { path: Point[] } | { circle: Point; reach: number };

const SMALLEST_MARKED = 7;
const SMALLEST_DETAILED = 13;
const SMALLEST_CROWDED = 28;
const FEW_MARKS = 7;

const CRICKET_STRIP = [20.1, 3.05];
const CRICKET_RING = 0.46;
const SMALLEST_OVAL = 34;
const BASE_SHARE = 0.29;
const BASE_METRES = [18, 27.4];
const SMALLEST_DIAMOND = 5;
const PLAINLY_LONGER = 1.15;
const EVEN_ENOUGH = 0.8;
const SQUARE_ENOUGH = 0.9;
const CUT_CORNER = 0.7;
const MOUND = 0.475;
const GRASS_LINE = 1.056;

const both = (path: Point[]): Mark[] => [{ path }, { path: path.map(([along, across]): Point => [-along, across]) }];
const HALFWAY: Mark = { path: [[0, -0.5], [0, 0.5]] };
const SIDELINES: Mark[] = [{ path: [[-0.5, -0.37], [0.5, -0.37]] }, { path: [[-0.5, 0.37], [0.5, 0.37]] }];

const FIELD_MARKS: Record<string, Mark[]> = {
  football: [HALFWAY, { circle: [0, 0], reach: 0.14 }, ...both([[0.5, -0.29], [0.35, -0.29], [0.35, 0.29], [0.5, 0.29]])],
  rugby: [HALFWAY, ...both([[0.28, -0.5], [0.28, 0.5]]), ...both([[0.44, -0.5], [0.44, 0.5]])],
  gaelic: [
    { path: [[0, -0.06], [0, 0.06]] },
    ...[0.19, 0.052, 0.41, 0.362].flatMap((along) => both([[along, -0.5], [along, 0.5]])),
    ...both([[0.5, -0.108], [0.41, -0.108]]),
    ...both([[0.5, 0.108], [0.41, 0.108]]),
    ...both([[0.362, -0.148], [0.32, -0.128], [0.285, -0.074], [0.272, 0], [0.285, 0.074], [0.32, 0.128], [0.362, 0.148]]),
  ],
  american: [HALFWAY, ...[0.4167, 0.1667, 0.3333, 0.0833, 0.25].flatMap((along) => both([[along, -0.5], [along, 0.5]]))],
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
  american_football: 'american',
  canadian_football: 'american',
  gaelic_games: 'gaelic',
  gaelic_football: 'gaelic',
  hurling: 'gaelic',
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

function has(sport: string, wanted: string[]): boolean {
  return sport.split(';').some((name) => wanted.includes(name.trim()));
}

function cricketLines(shape: Shape, metre: number, bearing: number): Point[][] {
  const [left, top, right, bottom] = boundsOf(shape[0].points);
  const middle: Point = [(left + right) / 2, (top + bottom) / 2];
  if (Math.min(right - left, bottom - top) < Math.max(SMALLEST_OVAL, CRICKET_STRIP[0] * metre * 2.4)) return [];
  const turn = (-bearing * Math.PI) / 180;
  const [long, wide] = [Math.max(9, CRICKET_STRIP[0] * metre) / 2, Math.max(2.6, CRICKET_STRIP[1] * metre) / 2];
  const at = (across: number, along: number): Point => [middle[0] + across * Math.cos(turn) - along * Math.sin(turn), middle[1] + across * Math.sin(turn) + along * Math.cos(turn)];
  const corner = [at(-wide, -long), at(wide, -long), at(wide, long), at(-wide, long), at(-wide, -long)];
  const creases = [-0.86, 0.86].map((part) => [at(-wide * 1.25, long * part), at(wide * 1.25, long * part)]);
  const ring = shape[0].points.map(([x, y]): Point => [middle[0] + (x - middle[0]) * CRICKET_RING, middle[1] + (y - middle[1]) * CRICKET_RING]);
  return [corner, ...creases, [...ring, ring[0]]];
}

type Side = { start: Point; end: Point; long: number };
type Corner = { home: Point; first: Point; third: Point; reaches: [number, number] };

function cornerOf(one: Side, other: Side): Corner | null {
  const [oneX, oneY] = [(one.end[0] - one.start[0]) / one.long, (one.end[1] - one.start[1]) / one.long];
  const [otherX, otherY] = [(other.end[0] - other.start[0]) / other.long, (other.end[1] - other.start[1]) / other.long];
  const cross = oneX * otherY - oneY * otherX;
  if (Math.abs(cross) < SQUARE_ENOUGH) return null;
  const away = ((other.start[0] - one.start[0]) * otherY - (other.start[1] - one.start[1]) * otherX) / cross;
  const home: Point = [one.start[0] + oneX * away, one.start[1] + oneY * away];
  const ends = ({ start, end }: Side) =>
    [start, end].map((point) => ({ point, reach: Math.hypot(point[0] - home[0], point[1] - home[1]) })).sort((near, far) => near.reach - far.reach);
  const [[oneNear, oneFar], [otherNear, otherFar]] = [ends(one), ends(other)];
  if (oneNear.reach > one.long * CUT_CORNER || otherNear.reach > other.long * CUT_CORNER) return null;
  if (Math.min(oneFar.reach, otherFar.reach) < Math.max(oneFar.reach, otherFar.reach) * EVEN_ENOUGH) return null;
  return { home, first: oneFar.point, third: otherFar.point, reaches: [oneFar.reach, otherFar.reach] };
}

function homeCorner(shape: Shape): Corner | null {
  const [{ points }] = simplifyShape([shape[0]], Math.sqrt(ringArea(shape[0].points)) * 0.04);
  const sides = points
    .map((end, index): Side => {
      const start = points[(index + points.length - 1) % points.length];
      return { start, end, long: Math.hypot(end[0] - start[0], end[1] - start[1]) };
    })
    .sort((one, other) => other.long - one.long);
  const [one, other, next] = sides;
  return other && next && other.long >= next.long * PLAINLY_LONGER ? cornerOf(one, other) : null;
}

function baseballLines(shape: Shape, metre: number): Point[][] {
  const corner = homeCorner(shape);
  if (!corner) return [];
  const { home, first, third, reaches } = corner;
  const base = Math.min(BASE_METRES[1] * metre, Math.max(BASE_METRES[0] * metre, Math.min(...reaches) * BASE_SHARE));
  if (base < SMALLEST_DIAMOND) return [];
  const at = (along: number, across: number): Point => [
    home[0] + (((first[0] - home[0]) / reaches[0]) * along + ((third[0] - home[0]) / reaches[1]) * across) * base,
    home[1] + (((first[1] - home[1]) / reaches[0]) * along + ((third[1] - home[1]) / reaches[1]) * across) * base,
  ];
  if (!insideShape(at(1, 1), shape)) return [];
  const edge = Math.asin(MOUND / GRASS_LINE);
  const grass = Array.from({ length: 13 }, (_, step) => {
    const turn = -edge + (step / 12) * (Math.PI / 2 + edge * 2);
    return at(MOUND + Math.cos(turn) * GRASS_LINE, MOUND + Math.sin(turn) * GRASS_LINE);
  });
  const mound = Array.from({ length: 9 }, (_, step) => at(MOUND + Math.cos((step / 8) * Math.PI * 2) * 0.1, MOUND + Math.sin((step / 8) * Math.PI * 2) * 0.1));
  return [[at(0, 0), at(1, 0), at(1, 1), at(0, 1), at(0, 0)], grass, mound];
}

export function fieldLines({ sport, shape }: { sport: string; shape: Shape }, scene: Scene): Point[][] {
  const metre = metreSize(scene);
  if (has(sport, ['cricket'])) return cricketLines(shape, metre, scene.bearing);
  if (has(sport, ['baseball', 'softball'])) return baseballLines(shape, metre);
  return [];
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
  pitches.forEach((pitch, pitchIndex) => {
    const { shape, sport } = pitch;
    const { points, key = pitchIndex } = shape[0];
    const drawn = fieldLines(pitch, scene);
    if (drawn.length) {
      steps.push(() => {
        context.save();
        context.strokeStyle = chalk;
        context.lineJoin = 'round';
        context.lineWidth = 0.9 + 0.2 * hash(key);
        context.beginPath();
        drawn.forEach((path, pathIndex) =>
          path.forEach(([x, y], index) => {
            const seed = key + pathIndex * 13 + index;
            const spot: Point = [x + (hash(seed) - 0.5) * loose, y + (hash(seed + 0.5) - 0.5) * loose];
            if (index) context.lineTo(...spot);
            else context.moveTo(...spot);
          }),
        );
        context.stroke();
        context.restore();
      });
      return;
    }
    const frame = pitchFrame(points);
    if (!frame || frame.short < SMALLEST_MARKED) return;
    const { long, short, at } = frame;
    const marks = marksFor(sport);
    if (!marks.length) return;
    const shown = short < SMALLEST_DETAILED ? FIELD_MARKS.plain : marks.slice(0, short < SMALLEST_CROWDED ? FEW_MARKS : marks.length);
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
