import type { Label, Peak, Point, Scene } from './sketch';
import { ICON_RADIUS } from './doodles';
import type { Poi, Shape } from './sketch/scene';
import { accentHidesLetter, borrowedLetters, canDrawAccents, drawAccent, hasAccent, withoutAccents } from './accents';
import { HERSHEY_FONTS } from './hershey';
import { inLatin, inLocal, withoutUpright } from './latin';
import type { Room } from './regions';
import { boundsOf, finder, insideRing, insideShape, lineDistance, lineLength, spaced, splitPieces } from './shapes';

export const LABEL_LANGUAGES = [
  { id: 'local', label: 'Local', note: 'Names as the map gives them' },
  { id: 'latin', label: 'Latin letters', note: 'Only the A to Z version' },
  { id: 'nonlatin', label: 'Local script', note: 'Only the local writing' },
  { id: 'en', label: 'English', note: 'Latin letters where missing' },
  { id: 'it', label: 'Italian', note: 'Latin letters where missing' },
  { id: 'fr', label: 'French', note: 'Latin letters where missing' },
  { id: 'de', label: 'German', note: 'Latin letters where missing' },
  { id: 'es', label: 'Spanish', note: 'Latin letters where missing' },
  { id: 'pt', label: 'Portuguese', note: 'Latin letters where missing' },
];

export function labelName(properties: Record<string, unknown>, language: string): string {
  const get = (key: string) => withoutUpright(String(properties[key] ?? '')).trim().normalize('NFC').replace(/[\u2018\u2019\u02bc]/g, "'");
  const local = get('name');
  if (language === 'local') return local;
  if (language === 'nonlatin') return inLocal(local, get('name:nonlatin'));
  if (language === 'latin') return get('name:latin') || inLatin(local);
  return get(`name:${language}`) || get('name:latin') || inLatin(local);
}

const LATIN_FONT = 'Gaegu';
const ACCENT_FONT = 'Patrick Hand';
const FALLBACK = `"${LATIN_FONT}", "Patrick Hand", "LXGW WenKai TC", sans-serif`;

const SCRIPTS: [RegExp, string][] = [
  [/[\u3040-\u30ff\u31f0-\u31ff]/, 'Yomogi'],
  [/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/, LATIN_FONT],
  [/[\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb50-\ufdff\ufe70-\ufeff]/, 'Aref Ruqaa'],
  [/[\u0590-\u05ff\ufb1d-\ufb4f]/, 'Gveret Levin'],
  [/[\u0400-\u052f\u1c80-\u1c8f\ua640-\ua69f]/, 'Pangolin'],
  [/[\u0370-\u03ff\u1f00-\u1fff]/, 'Arima'],
  [/[\u0b80-\u0bff\u0d00-\u0d7f]/, 'Arima'],
  [/[\u0980-\u09ff]/, 'Galada'],
  [/[\u0e00-\u0e7f]/, 'Itim'],
  [/[\u0900-\u097f]/, 'Kalam'],
  [/[\u00c0-\u024f\u1e00-\u1eff]/, ACCENT_FONT],
];
const JOINED = /[\u0590-\u08ff\u0900-\u0dff\u0e00-\u0fff\u1000-\u109f\u1780-\u17ff\ufb1d-\ufeff]/;
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

type Area = [number, number, number, number];
const TRADITIONAL: Area[] = [
  [119, 21.5, 122.5, 25.6],
  [113.4, 22.1, 114.5, 22.6],
];
const JAPAN: Area[] = [[122.5, 24, 154, 46]];

function within([longitude, latitude]: [number, number], areas: Area[]): boolean {
  return areas.some(([west, south, east, north]) => longitude >= west && longitude <= east && latitude >= south && latitude <= north);
}

export function fontFamily(text: string, center: [number, number]): string {
  for (const [pattern, family] of SCRIPTS) if (pattern.test(text)) return family;
  if (HAN.test(text)) {
    if (within(center, TRADITIONAL)) return 'LXGW WenKai TC';
    if (within(center, JAPAN)) return 'Yomogi';
    return 'ZCOOL KuaiLe';
  }
  return LATIN_FONT;
}

const CYRILLIC = /[\u0400-\u052f\u1c80-\u1c8f\ua640-\ua69f]/;
const GREEK = /[\u0370-\u03ff\u1f00-\u1fff]/;
const HEBREW = /[\u0590-\u05ff\ufb1d-\ufb4f]/;
const COVERS: Record<string, RegExp[]> = {
  Arimo: [CYRILLIC, GREEK, HEBREW],
  Tinos: [CYRILLIC, GREEK, HEBREW],
  Montserrat: [CYRILLIC],
  Roboto: [CYRILLIC, GREEK],
  'Open Sans': [CYRILLIC, GREEK, HEBREW],
  'Playfair Display': [CYRILLIC],
  Merriweather: [CYRILLIC],
  ...Object.fromEntries(HERSHEY_FONTS.map((family) => [family, [CYRILLIC, GREEK]])),
};

export function chosenFamily(text: string, center: [number, number], chosen: string): string {
  if (COVERS[chosen]?.some((script) => script.test(text))) return chosen;
  const script = fontFamily(text, center);
  if (script === LATIN_FONT) return chosen;
  if (script === 'Patrick Hand' && chosen !== LATIN_FONT) return chosen;
  return script;
}

export async function loadMapFont(family: string): Promise<void> {
  await Promise.all([400, 700].map((weight) => document.fonts.load(`${weight} 16px "${family}"`, 'Aa0123456789 km').catch(() => [])));
}

function labelFamily(text: string, center: [number, number], chosen: string): string {
  const family = chosenFamily(text, center, chosen);
  return family === ACCENT_FONT && chosen === LATIN_FONT && canDrawAccents(text) ? LATIN_FONT : family;
}

function measured(text: string, family: string): string {
  return family === LATIN_FONT ? withoutAccents(text) : text;
}

function landmarksOf(scene: Scene): Poi[] {
  if (scene.zoom < LANDMARK_ZOOM) return [];
  const worth = ({ icon, fame = 0 }: Poi) => fame * (SIGHTS.includes(icon) ? SIGHT_SHARE : 1);
  return scene.pois.filter(({ name, fame = 0 }) => fame >= LEAST_FAME && name.length <= LONGEST_LANDMARK).sort((first, second) => worth(second) - worth(first));
}

export function allLabels(scene: Scene): string[] {
  return [...scene.places, ...scene.waterNames, ...scene.streetNames, ...scene.peaks, ...(scene.stations ?? []), ...(scene.parkNames ?? []), ...(scene.airports ?? []), ...(scene.ridgeNames ?? []), ...(scene.liftNames ?? []), ...(scene.ferryNames ?? []), ...(scene.viewpoints ?? []), ...(scene.houseNumbers ?? []), ...(scene.seas ?? []), ...(scene.ranges ?? []), ...(scene.deserts ?? []), ...(scene.glaciers ?? []), ...(scene.regionNames ?? []), ...landmarksOf(scene)].map((label) => label.name).concat((scene.borderNames ?? []).flatMap(({ left, right }) => [left, right]));
}

export async function loadLabelFonts(scene: Scene, chosen: string): Promise<void> {
  const byFamily = new Map<string, Set<string>>();
  const borrowed: string[] = [];
  for (const text of allLabels(scene)) {
    const family = labelFamily(text, scene.center, chosen);
    if (!byFamily.has(family)) byFamily.set(family, new Set());
    for (const character of measured(text, family)) byFamily.get(family)!.add(character);
    if (family === LATIN_FONT) borrowed.push(...borrowedLetters(text));
  }
  if (borrowed.length) byFamily.set(ACCENT_FONT, new Set([...(byFamily.get(ACCENT_FONT) ?? []), ...borrowed]));
  byFamily.set(chosen, new Set([...(byFamily.get(chosen) ?? []), ...'Aa0123456789,m ']));
  await Promise.all(
    [...byFamily].flatMap(([family, characters]) => {
      const sample = [...characters].join('');
      return [400, 700].map((weight) => document.fonts.load(`${weight} 16px "${family}"`, sample).catch(() => []));
    }),
  );
}

type Box = [number, number, number, number];
type Glyph = { text: string; centerX: number; centerY: number; angle: number; width: number };

type MarkKind = Peak['kind'] | 'station' | 'stop' | 'plane' | 'landmark' | 'view';

export type PlacedLabel = {
  glyphs: Glyph[];
  size: number;
  bold: boolean;
  role: 'place' | 'street' | 'water' | 'peak' | 'terrain' | 'station' | 'park' | 'region';
  family: string;
  mark?: { kind: MarkKind; point: Point };
};

const PLACE_SIZES: Record<string, number> = {
  'nation-focus': 38,
  nation: 24,
  capital: 20,
  region: 15,
  'world-nation': 13.5,
  'city-dot': 16,
  city: 30,
  town: 26,
  village: 22,
  suburb: 22,
  borough: 22,
  quarter: 19,
  neighbourhood: 18,
  island: 24,
  isle: 20,
  islet: 16,
  hamlet: 16,
  isolated_dwelling: 14,
};

const STREET_SIZES: Record<string, number> = {
  motorway: 15,
  trunk: 15,
  primary: 15,
  secondary: 15,
  pedestrian: 14,
  tertiary: 14,
  minor: 13,
  service: 12,
  raceway: 12,
};

const SAME_NAME_GAP = 260;
const MAXIMUM_PEAKS = 40;
const PEAK_NAME_SIZE = 15;
const PEAK_HEIGHT_SIZE = 12;
const MAXIMUM_STATIONS = 24;
const MAXIMUM_STOPS = 8;
const STOP_ZOOM = 14.5;
const STOP_GAP = 150;
const PARK_NAME_GAP = 260;
const BIG_PARK_SIZES: Record<string, number> = { national_park: 21, reserve: 18 };
const SMALLEST_NAMED_WATER = 0.3;
const NARROWEST_NAMED_WATER = 4.5;
const WATER_BODIES = ['lake', 'bay', 'strait', 'sea', 'ocean'];
const WATER_BODY_SIZES = [23, 19, 15];
const RIDGE_NAME_SIZE = 15;
const RIDGE_SHIFTS = [20, -20, 30, -30];
const SMALLEST_NAMED_ISLE = 0.22;
const SMALL_ISLANDS = ['isle', 'islet'];
const MAXIMUM_AIRPORTS = 6;
const LANDMARK_ZOOM = 13;
const LEAST_FAME = 8;
const SIGHTS = ['star', 'theatre', 'cinema', 'stadium', 'zoo', 'wheel', 'slide', 'townhall'];
const SIGHT_SHARE = 0.9;
const LONGEST_LANDMARK = 48;
const LONGEST_LINE = 28;
const LINE_HEIGHT = 1.05;
const BREAK_BONUS = 12;
const SAME_STATION_GAP = 110;
const STATION_SIGHT_GAP = 36;
const OTHER_SIDE = /\b(north|south|east|west|nord|sud|est|ovest|ouest|ost)\b/;
const STATION_WORD = /station|terminal|terminus|\bgare\b|stazione|bahnhof|estaci|central/i;
const SAME_PLACE_GAP = 170;
const NAME_GAP = 0.3;
const BIG_PLACES = ['city', 'town', 'village'];
const NUDGE_STEP = 6;
const TOWN_PARTS = ['suburb', 'borough', 'quarter', 'neighbourhood'];
const CALM_PARTS = 24;
const WIDEST_PART_GAP = 125;
const PART_GAP_GROWTH = 4;
const MAXIMUM_LANDMARKS = 10;
const LANDMARK_GAP = 60;
const OPEN_SEA = 90;
const OPEN_LAKE = 9;
const FARM_GAP = 80;
const BESIDE_SIZE = 12;
const BESIDE_SHIFT = 10;
const STRETCH_STEP = 8;
const STRETCH_ROOM = 1.45;
const STRAIGHTEST = 0.92;
const MOST_STRETCHES = 10;
const MOST_BESIDE = 16;
const LONGEST_ROUTE = 42;
const FERRY_GAP = 140;
const MOST_VIEWS = 12;
const VIEW_GAP = 90;
const VIEW_REACH = 7;
const SEA_SIZES = [31, 26, 21, 17, 14];
const RANGE_SIZES = [21, 18, 15, 13];
const SPREAD = 0.14;
const ARCH = 0.14;
const ARCH_ROOM = 1.25;
const OWN_SHARE = 0.8;
const STEEPEST = 1.4;
const LEVEL_LATER = 1.5;
const MAIN_PLACES = ['nation-focus', 'nation', 'world-nation', 'capital', 'region', 'city-dot', 'city'];
const BORDER_NAME_SIZES = [19, 16, 14];
const BORDER_SPREAD = 0.22;
const BORDER_SHIFTS = [17, 23, 30];
const BORDER_ROOM = 0.95;
const BORDER_GAP = 420;
const BORDER_STEP = 45;
const MOST_BORDER_NAMES = 2;
const NUMBER_SIZE = 10.5;
const MOST_NUMBERS = 500;

export function formatHeight(metres: number): string {
  return `${metres.toLocaleString('en-US')} m`;
}
const MAXIMUM_BEND = 0.6;

export class Placer {
  private boxes: Box[] = [];

  constructor(private width: number, private height: number) {}

  copy(): Placer {
    const twin = new Placer(this.width, this.height);
    twin.add(this.boxes);
    return twin;
  }

  fits(boxes: Box[]): boolean {
    return boxes.every(
      ([left, top, right, bottom]) =>
        left >= 4 &&
        top >= 4 &&
        right <= this.width - 4 &&
        bottom <= this.height - 4 &&
        !this.boxes.some(([placedLeft, placedTop, placedRight, placedBottom]) => left < placedRight && right > placedLeft && top < placedBottom && bottom > placedTop),
    );
  }

  add(boxes: Box[]): void {
    this.boxes.push(...boxes);
  }

  tryAdd(boxes: Box[]): boolean {
    if (!this.fits(boxes)) return false;
    this.add(boxes);
    return true;
  }
}

const FONT_SCALE: Record<string, number> = { 'Aref Ruqaa': 1.25 };

export function textFont(size: number, bold: boolean, family: string): string {
  return `${bold ? 700 : 400} ${size * (FONT_SCALE[family] ?? 1)}px "${family}", ${FALLBACK}`;
}

function glyphBoxes(glyphs: Glyph[], size: number): Box[] {
  const half = size * 0.45;
  return glyphs.flatMap(({ centerX, centerY, angle, width }) => {
    const steps = Math.max(1, Math.ceil(width / (half * 2)));
    return Array.from({ length: steps }, (_, step): Box => {
      const offset = steps === 1 ? 0 : (step / (steps - 1) - 0.5) * (width - half * 2);
      const middleX = centerX + Math.cos(angle) * offset;
      const middleY = centerY + Math.sin(angle) * offset;
      return [middleX - half, middleY - half, middleX + half, middleY + half];
    });
  });
}

function nameBoxes(glyphs: Glyph[], size: number): Box[] {
  const half = size * 0.45;
  return [...glyphBoxes(glyphs, size), ...glyphs.map(({ centerX, centerY, width }): Box => [centerX - width / 2 - size * NAME_GAP, centerY - half, centerX + width / 2 + size * NAME_GAP, centerY + half])];
}

export function labelBoxes(label: PlacedLabel): Box[] {
  return glyphBoxes(label.glyphs, label.size);
}

function flipped(points: Point[], from: number, to: number): boolean {
  let travelled = 0;
  let start: Point | null = null;
  let end = points[0];
  for (let index = 1; index < points.length && travelled < to; index++) {
    travelled += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
    if (travelled >= from && !start) start = points[index - 1];
    end = points[index];
  }
  return start !== null && end[0] < start[0];
}

function gentle(points: Point[]): Point[] {
  const total = lineLength(points);
  const at = (fraction: number): Point => {
    let left = total * fraction;
    for (let index = 1; index < points.length; index++) {
      const [[fromX, fromY], [toX, toY]] = [points[index - 1], points[index]];
      const span = Math.hypot(toX - fromX, toY - fromY);
      if (left <= span) return [fromX + ((toX - fromX) * left) / (span || 1), fromY + ((toY - fromY) * left) / (span || 1)];
      left -= span;
    }
    return points[points.length - 1];
  };
  const [start, middle, end] = [at(0.06), at(0.5), at(0.94)];
  const pull: Point = [middle[0] * 2 - (start[0] + end[0]) / 2, middle[1] * 2 - (start[1] + end[1]) / 2];
  return Array.from({ length: 25 }, (_, step): Point => {
    const place = step / 24;
    const [first, second, third] = [(1 - place) ** 2, 2 * place * (1 - place), place ** 2];
    return [first * start[0] + second * pull[0] + third * end[0], first * start[1] + second * pull[1] + third * end[1]];
  });
}

function shifted(points: Point[], distance: number): Point[] {
  return points.map(([x, y], index): Point => {
    const [before, after] = [points[Math.max(0, index - 1)], points[Math.min(points.length - 1, index + 1)]];
    const span = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
    return [x - ((after[1] - before[1]) / span) * distance, y + ((after[0] - before[0]) / span) * distance];
  });
}

function calmStretches(points: Point[], wide: number, { width, height }: Scene): Point[][] {
  const outside = ([x, y]: Point) => x < 0 || y < 0 || x > width || y > height;
  const steps = spaced(points, STRETCH_STEP).map(({ x, y }): Point => [x, y]);
  const count = Math.ceil((wide * STRETCH_ROOM) / STRETCH_STEP);
  const found: { stretch: Point[]; calm: number; off: number }[] = [];
  for (let start = 0; start + count < steps.length; start += 2) {
    const stretch = steps.slice(start, start + count + 1);
    const [first, last] = [stretch[0], stretch[count]];
    if (outside(first) || outside(last)) continue;
    const calm = Math.hypot(last[0] - first[0], last[1] - first[1]) / (count * STRETCH_STEP);
    if (calm >= STRAIGHTEST) found.push({ stretch, calm: Math.round(calm * 50), off: Math.abs(start + count / 2 - steps.length / 2) });
  }
  return found
    .sort((one, other) => other.calm - one.calm || one.off - other.off)
    .slice(0, MOST_STRETCHES)
    .map(({ stretch }) => stretch);
}

function straight(context: CanvasRenderingContext2D, text: string, [centerX, centerY]: Point, family: string): Glyph[] {
  return [{ text, centerX, centerY, angle: 0, width: context.measureText(measured(text, family)).width }];
}

function twoLines(name: string): string[] {
  if (name.length <= LONGEST_LINE || JOINED.test(name)) return [name];
  const breaks = [...name.matchAll(/ [-–] | (?!\/)|(?<=\/)(?! )/g)].map((found) => {
    const lines = [name.slice(0, found.index), name.slice(found.index + found[0].length)];
    return { lines, cost: Math.max(...lines.map((line) => line.length)) - (found[0] !== ' ' || name[found.index - 1] === '/' || name[found.index + 1] === '(' ? BREAK_BONUS : 0) };
  });
  return breaks.sort((first, second) => first.cost - second.cost)[0]?.lines ?? [name];
}

function stacked(context: CanvasRenderingContext2D, lines: string[], [centerX, centerY]: Point, size: number, family: string): Glyph[] {
  return lines.flatMap((line, index) => straight(context, line, [centerX, centerY + (index - (lines.length - 1) / 2) * size * LINE_HEIGHT], family));
}

const wordsOf = (name: string) => ` ${name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;

function nudges([x, y]: Point, wide: number, size: number): Point[] {
  const spots: Point[] = [];
  for (let shiftX = 0; shiftX <= wide / 2 + size * 0.8; shiftX += NUDGE_STEP) {
    for (let shiftY = 0; shiftY <= size * 1.4; shiftY += NUDGE_STEP) {
      for (const [sideX, sideY] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) spots.push([x + shiftX * sideX, y + shiftY * sideY]);
    }
  }
  return spots.sort((first, second) => Math.hypot(first[0] - x, (first[1] - y) * 2) - Math.hypot(second[0] - x, (second[1] - y) * 2));
}

function sameStation(first: string, second: string): boolean {
  const [long, short] = [wordsOf(first), wordsOf(second)].sort((one, other) => other.length - one.length);
  return long.includes(short) && !OTHER_SIDE.test(long.replace(short, ' '));
}

function sideOf([x, y]: Point, points: Point[]): 1 | -1 {
  let [least, side]: [number, 1 | -1] = [Infinity, 1];
  for (let index = 1; index < points.length; index++) {
    const [fromX, fromY] = points[index - 1];
    const [alongX, alongY] = [points[index][0] - fromX, points[index][1] - fromY];
    const place = Math.min(1, Math.max(0, ((x - fromX) * alongX + (y - fromY) * alongY) / (alongX ** 2 + alongY ** 2 || 1)));
    const distance = Math.hypot(x - fromX - alongX * place, y - fromY - alongY * place);
    if (distance >= least) continue;
    least = distance;
    side = alongX * (y - fromY) - alongY * (x - fromX) >= 0 ? 1 : -1;
  }
  return side;
}

function partOf(points: Point[], middle: number, share: number): Point[] {
  const total = lineLength(points);
  const [from, to] = [total * Math.max(0, middle - share / 2), total * Math.min(1, middle + share / 2)];
  const steps = spaced(points, STRETCH_STEP).map(({ x, y }, index) => ({ point: [x, y] as Point, at: (index + 0.5) * STRETCH_STEP }));
  return steps.filter(({ at }) => at >= from && at <= to).map(({ point }) => point);
}

function arched([x, y]: Point, wide: number, seed: number): Point[] {
  const rise = (seed - 0.5) * ARCH * wide;
  return Array.from({ length: 17 }, (_, step): Point => {
    const place = step / 8 - 1;
    return [x + (place * wide) / 2, y + rise * (place ** 2 - 0.3)];
  });
}

function along(context: CanvasRenderingContext2D, text: string, points: Point[], size: number, family: string, spread = 0): Glyph[] | null {
  const length = lineLength(points);
  const widths = [...text].map((character) => context.measureText(measured(character, family)).width + spread);
  const total = JOINED.test(text) ? context.measureText(text).width : widths.reduce((sum, width) => sum + width, 0);
  if (total > length * 0.85) return null;
  const ordered = flipped(points, (length - total) / 2, (length + total) / 2) ? [...points].reverse() : points;
  const cumulative = [0];
  for (let index = 1; index < ordered.length; index++) {
    cumulative.push(cumulative[index - 1] + Math.hypot(ordered[index][0] - ordered[index - 1][0], ordered[index][1] - ordered[index - 1][1]));
  }

  const at = (distance: number) => {
    let index = 1;
    while (index < ordered.length - 1 && cumulative[index] < distance) index++;
    const [fromX, fromY] = ordered[index - 1];
    const [toX, toY] = ordered[index];
    const span = cumulative[index] - cumulative[index - 1] || 1;
    const fraction = (distance - cumulative[index - 1]) / span;
    return { pointX: fromX + (toX - fromX) * fraction, pointY: fromY + (toY - fromY) * fraction, angle: Math.atan2(toY - fromY, toX - fromX) };
  };

  if (JOINED.test(text)) {
    const start = at((length - total) / 2);
    const end = at((length + total) / 2);
    const angle = Math.atan2(end.pointY - start.pointY, end.pointX - start.pointX);
    for (let step = 1; step < 8; step++) {
      const point = at((length - total) / 2 + (total * step) / 8);
      const offLine = Math.abs((point.pointX - start.pointX) * Math.sin(angle) - (point.pointY - start.pointY) * Math.cos(angle));
      if (offLine > size * 0.4) return null;
    }
    return [{ text, centerX: (start.pointX + end.pointX) / 2, centerY: (start.pointY + end.pointY) / 2, angle, width: total }];
  }

  const glyphs: Glyph[] = [];
  let cursor = (length - total) / 2;
  for (const [index, character] of [...text].entries()) {
    const { pointX, pointY, angle } = at(cursor + widths[index] / 2);
    const previous = glyphs[glyphs.length - 1];
    if (previous) {
      const bend = Math.abs(Math.atan2(Math.sin(angle - previous.angle), Math.cos(angle - previous.angle)));
      if (bend > MAXIMUM_BEND) return null;
    }
    glyphs.push({ text: character, centerX: pointX, centerY: pointY, angle, width: widths[index] });
    cursor += widths[index];
  }
  return glyphs;
}

export function layoutLabels(
  context: CanvasRenderingContext2D,
  scene: Scene,
  placer: Placer,
  scale: number,
  chosen: string,
  contours: Label[] = [],
  icons = true,
  rooms: { seas: Room[]; ranges: Room[] } = { seas: [], ranges: [] },
): PlacedLabel[] {
  const placed: PlacedLabel[] = [];
  const furniture = placer.copy();
  const shown: { name: string; at: Point }[] = [];
  const shownNear = (name: string, [x, y]: Point) => shown.some((other) => Math.hypot(other.at[0] - x, other.at[1] - y) < SAME_PLACE_GAP && wordsOf(other.name) === wordsOf(name));

  const placePoint = (label: Label, base: number, bold: boolean, role: PlacedLabel['role']) => {
    const size = Math.round(base * scale * 10) / 10;
    const family = labelFamily(label.name, scene.center, chosen);
    context.font = textFont(size, bold, family);
    const lines = twoLines(label.name);
    const pushed = role === 'place' && BIG_PLACES.includes(label.kind) && !furniture.fits(nameBoxes(stacked(context, lines, label.points[0], size, family), size));
    const wide = Math.max(...lines.map((line) => context.measureText(measured(line, family)).width));
    for (const spot of [label.points[0], ...(label.spots ?? []), ...(pushed ? nudges(label.points[0], wide, size) : [])]) {
      const glyphs = stacked(context, lines, spot, size, family);
      if (placer.tryAdd(nameBoxes(glyphs, size))) {
        placed.push({ glyphs, size, bold, role, family });
        if (role === 'place') shown.push({ name: label.name, at: label.points[0] });
        return;
      }
    }
  };

  const openWater = [
    { shapes: [...(scene.sea ?? []), ...(scene.openLakes ?? [])], reach: OPEN_SEA },
    { shapes: scene.openLakes ?? [], reach: OPEN_LAKE },
  ]
    .filter(({ shapes }) => shapes.length > 0)
    .map(({ shapes, reach }) => ({ reach, inside: finder(shapes, scene.height) }));
  const atSea = ({ centerX, centerY, angle }: Glyph) =>
    openWater.some(({ reach, inside }) =>
      [-1, -0.5, 0, 0.5, 1].every((part) => {
        const [x, y] = [centerX - Math.sin(angle) * reach * part, centerY + Math.cos(angle) * reach * part];
        return x < 0 || y < 0 || x > scene.width || y > scene.height || inside([x, y]);
      }),
    );
  const waterShown: { name: string; at: Point }[] = [];
  const waterNear = (name: string, [x, y]: Point) => waterShown.some((other) => wordsOf(other.name) === wordsOf(name) && Math.hypot(other.at[0] - x, other.at[1] - y) < SAME_NAME_GAP);
  const middleOf = (glyphs: Glyph[]): Point => {
    const { centerX, centerY } = glyphs[Math.floor(glyphs.length / 2)];
    return [centerX, centerY];
  };

  const placeLines = (labels: Label[], size: (label: Label) => number, role: PlacedLabel['role']) => {
    const centres = new Map<string, Point[]>();
    for (const label of labels) {
      const textSize = Math.round(size(label) * scale * 10) / 10;
      const family = labelFamily(label.name, scene.center, chosen);
      context.font = textFont(textSize, false, family);
      const glyphs = along(context, label.name, label.points, textSize, family);
      if (!glyphs) continue;
      const middle = glyphs[Math.floor(glyphs.length / 2)];
      if (role === 'water' && (atSea(middle) || waterNear(label.name, [middle.centerX, middle.centerY]))) continue;
      const same = centres.get(label.name) ?? [];
      if (same.some(([centreX, centreY]) => Math.hypot(centreX - middle.centerX, centreY - middle.centerY) < SAME_NAME_GAP)) continue;
      if (!placer.tryAdd(glyphBoxes(glyphs, textSize))) continue;
      centres.set(label.name, [...same, [middle.centerX, middle.centerY]]);
      placed.push({ glyphs, size: textSize, bold: false, role, family });
    }
  };

  const beyondBorder = (scene.borderNames ?? []).map(({ points }) => points);
  const borderSpots = new Map<string, Point[]>();
  const nearestBorder = ([x, y]: Point) => beyondBorder.reduce((least, points) => Math.min(least, lineDistance([x, y], points)), Infinity);
  const placeBorderName = (name: string, points: Point[], side: 1 | -1) => {
    const spots = borderSpots.get(name) ?? [];
    if (!name || spots.length >= MOST_BORDER_NAMES) return;
    const family = labelFamily(name, scene.center, chosen);
    const put = (glyphs: Glyph[], size: number) => {
      const boxes = glyphBoxes(glyphs, size);
      const middle = middleOf(glyphs);
      if (spots.some((spot) => Math.hypot(spot[0] - middle[0], spot[1] - middle[1]) < BORDER_GAP)) return false;
      const clear = boxes.every(([left, top, right, bottom]) => {
        const centre: Point = [(left + right) / 2, (top + bottom) / 2];
        return sideOf(centre, points) === side && nearestBorder(centre) >= size * BORDER_ROOM;
      });
      if (!clear || !placer.tryAdd(boxes)) return false;
      borderSpots.set(name, [...spots, middle]);
      placed.push({ glyphs, size, bold: true, role: 'place', family });
      return true;
    };
    for (const base of BORDER_NAME_SIZES) {
      const size = Math.round(base * scale * 10) / 10;
      context.font = textFont(size, true, family);
      const wide = context.measureText(measured(name, family)).width + [...name].length * size * BORDER_SPREAD;
      for (const arc of calmStretches(points, wide, scene).map(gentle)) {
        for (const shift of BORDER_SHIFTS) {
          const glyphs = along(context, name, shifted(arc, shift * side), size, family, size * BORDER_SPREAD)?.filter(({ text }) => text !== ' ');
          if (glyphs?.length && put(glyphs, size)) return;
        }
      }
    }
    const size = Math.round(BORDER_NAME_SIZES[BORDER_NAME_SIZES.length - 1] * scale * 10) / 10;
    context.font = textFont(size, true, family);
    const wide = context.measureText(measured(name, family)).width + [...name].length * size * BORDER_SPREAD;
    for (const { x, y, alongX, alongY } of spaced(points, BORDER_STEP)) {
      const reach = (Math.abs(alongY) * wide) / 2 + Math.abs(alongX) * size * 0.5 + size * 1.2;
      const [middleX, middleY] = [x - alongY * reach * side, y + alongX * reach * side];
      const glyphs = along(context, name, [[middleX - wide, middleY], [middleX + wide, middleY]], size, family, size * BORDER_SPREAD)?.filter(({ text }) => text !== ' ');
      if (glyphs?.length && put(glyphs, size)) return;
    }
  };
  const placeBorderNames = () => {
    const byLength = [...(scene.borderNames ?? [])].sort((first, second) => lineLength(second.points) - lineLength(first.points));
    for (const { left, right, points } of byLength) {
      placeBorderName(left, points, -1);
      placeBorderName(right, points, 1);
    }
  };

  const isSmallIsland = (label: Label) => SMALL_ISLANDS.includes(label.kind);
  const isPart = (label: Label) => TOWN_PARTS.includes(label.kind);
  const partGap = Math.min(WIDEST_PART_GAP, Math.max(0, scene.places.filter(isPart).length - CALM_PARTS) * PART_GAP_GROWTH);
  const parts: Point[] = [];
  const farms: Point[] = [];
  const inOrder = scene.places.filter((label) => !isSmallIsland(label)).sort((first, second) => (PLACE_SIZES[second.kind] ?? 18) - (PLACE_SIZES[first.kind] ?? 18));
  const isBig = (label: Label) => MAIN_PLACES.includes(label.kind);
  const placeSettlements = (labels: Label[]) =>
    labels.forEach((label) => {
      const [x, y] = label.points[0];
      if (isPart(label) && parts.some((part) => Math.hypot(part[0] - x, part[1] - y) < partGap)) return;
      const isFarm = label.kind === 'isolated_dwelling';
      if (isFarm && farms.some((farm) => Math.hypot(farm[0] - x, farm[1] - y) < FARM_GAP)) return;
      const before = placed.length;
      const isRegion = label.kind === 'region';
      placePoint(label, PLACE_SIZES[label.kind] ?? 18, !isRegion, isRegion ? 'region' : 'place');
      if (isPart(label) && placed.length > before) parts.push([x, y]);
      if (isFarm && placed.length > before) farms.push([x, y]);
    });
  placeSettlements(inOrder.filter(isBig));
  placeBorderNames();
  placeSettlements(inOrder.filter((label) => !isBig(label)));

  const placePeak = (peak: Peak) => {
    const [peakX, peakY] = peak.point;
    const nameSize = Math.round(PEAK_NAME_SIZE * scale * 10) / 10;
    const heightSize = Math.round(PEAK_HEIGHT_SIZE * scale * 10) / 10;
    const family = labelFamily(peak.name, scene.center, chosen);
    const markBox: Box = [peakX - 7, peakY - 7, peakX + 7, peakY + 6];
    const lines: { text: string; size: number; bold: boolean; family: string }[] = [];
    if (peak.name) lines.push({ text: peak.name, size: nameSize, bold: true, family });
    if (peak.ele !== null) lines.push({ text: formatHeight(peak.ele), size: heightSize, bold: false, family: chosen });
    const tall = lines.reduce((sum, line) => sum + line.size * 1.1, 0);
    for (const top of [peakY + 8, peakY - 9 - tall]) {
      let cursor = top;
      const made = lines.map((line) => {
        context.font = textFont(line.size, line.bold, line.family);
        const glyphs = straight(context, line.text, [peakX, cursor + line.size * 0.55], line.family);
        cursor += line.size * 1.1;
        return { glyphs, size: line.size, bold: line.bold, role: 'peak' as const, family: line.family };
      });
      if (!placer.tryAdd([markBox, ...made.flatMap((label) => nameBoxes(label.glyphs, label.size))])) continue;
      if (peak.name) shown.push({ name: peak.name, at: peak.point });
      placed.push(...made.map((label, index) => (index === 0 ? { ...label, mark: { kind: peak.kind, point: peak.point } } : label)));
      return;
    }
  };
  const onLand = finder(scene.land, scene.height);
  const placeWide = ({ name, spots, axis, within, seed }: Room, sizes: number[], role: 'water' | 'terrain') => {
    const family = labelFamily(name, scene.center, chosen);
    const place = (line: Point[], size: number) => {
      const glyphs = along(context, name, line, size, family, size * SPREAD)?.filter(({ text }) => text !== ' ');
      if (!glyphs || glyphs.filter(({ centerX, centerY }) => within([centerX, centerY])).length < glyphs.length * OWN_SHARE) return false;
      const boxes = glyphBoxes(glyphs, size);
      if (role === 'water' && boxes.some(([left, top, right, bottom]) => [[left, top], [right, top], [left, bottom], [right, bottom]].some(([x, y]) => onLand([x, y])))) return false;
      if (!placer.tryAdd(boxes)) return false;
      placed.push({ glyphs, size, bold: false, role, family });
      return true;
    };
    const made = sizes.map((base) => {
      const size = Math.round(base * scale * 10) / 10;
      context.font = textFont(size, false, family);
      const wide = (context.measureText(measured(name, family)).width + name.length * size * SPREAD) * ARCH_ROOM;
      const long = axis ? lineLength(axis) : 0;
      const parts = axis && long >= wide ? [0, -1, 1].map((side) => partOf(axis, 0.5 + (side * (long - wide)) / long / 4, wide / long)) : [];
      return { size, level: spots.map((spot) => arched(spot, wide, seed)), slanted: parts.map(gentle) };
    });
    const steep = axis !== null && Math.abs(axis[axis.length - 1][1] - axis[0][1]) > Math.abs(axis[axis.length - 1][0] - axis[0][0]) * STEEPEST;
    const tries = made
      .flatMap(({ size, level, slanted }, index) => [
        ...level.map((line) => ({ line, size, turn: role === 'water' ? index : index + LEVEL_LATER })),
        ...slanted.map((line) => ({ line, size, turn: role === 'water' && steep ? index + made.length : index + 0.1 })),
      ])
      .sort((first, second) => first.turn - second.turn);
    for (const { line, size } of tries) {
      context.font = textFont(size, false, family);
      if (place(line, size)) return;
    }
  };
  rooms.seas.forEach((sea) => placeWide(sea, SEA_SIZES, 'water'));
  [...scene.peaks]
    .sort((first, second) => Number(first.kind === 'saddle') - Number(second.kind === 'saddle') || (second.ele ?? 0) - (first.ele ?? 0) || second.name.length - first.name.length)
    .slice(0, MAXIMUM_PEAKS)
    .forEach(placePeak);
  rooms.ranges.forEach((range) => placeWide(range, RANGE_SIZES, 'terrain'));

  const placeMarked = (label: Label, base: number, bold: boolean, reach: number, kind: MarkKind): boolean => {
    const [x, y] = label.points[0];
    const size = Math.round(base * scale * 10) / 10;
    const family = labelFamily(label.name, scene.center, chosen);
    context.font = textFont(size, bold, family);
    const lines = twoLines(label.name);
    const wide = Math.max(...lines.map((line) => context.measureText(measured(line, family)).width)) / 2;
    const rise = reach + size * (0.6 + ((lines.length - 1) * LINE_HEIGHT) / 2);
    const spots: Point[] = [[x, y + rise], [x + reach + 3 + wide, y], [x - reach - 3 - wide, y], [x, y - rise]];
    for (const spot of spots) {
      const glyphs = stacked(context, lines, spot, size, family);
      if (!placer.tryAdd([[x - reach, y - reach, x + reach, y + reach], ...nameBoxes(glyphs, size)])) continue;
      placed.push({ glyphs, size, bold, role: 'station', family, mark: { kind, point: label.points[0] } });
      return true;
    }
    return false;
  };

  const placeMark = (point: Point, reach: number, kind: MarkKind): boolean => {
    const [x, y] = point;
    if (!placer.tryAdd([[x - reach, y - reach, x + reach, y + reach]])) return false;
    placed.push({ glyphs: [], size: 0, bold: false, role: 'station', family: chosen, mark: { kind, point } });
    return true;
  };

  (scene.airports ?? []).slice(0, MAXIMUM_AIRPORTS).forEach((airport) => placeMarked(airport, 16, true, 10, 'plane'));

  const stops: Point[] = [];
  const stationsShown: { name: string; at: Point }[] = [];
  let stationCount = 0;
  for (const station of scene.stations ?? []) {
    const [x, y] = station.points[0];
    const small = station.kind === 'tram_stop';
    if (small && (scene.zoom < STOP_ZOOM || stops.length >= MAXIMUM_STOPS || stops.some((stop) => Math.hypot(stop[0] - x, stop[1] - y) < STOP_GAP))) continue;
    if (stationCount >= MAXIMUM_STATIONS) break;
    if (stationsShown.some(({ name, at }) => Math.hypot(at[0] - x, at[1] - y) < SAME_STATION_GAP && sameStation(name, station.name))) continue;
    const [reach, mark]: [number, MarkKind] = small ? [4.5, 'stop'] : [8, 'station'];
    if (!(shownNear(station.name, [x, y]) ? placeMark([x, y], reach, mark) : placeMarked(station, small ? 12 : 15, !small, reach, mark))) continue;
    stationCount++;
    stationsShown.push({ name: station.name, at: [x, y] });
    if (small) stops.push([x, y]);
  }

  const known = new Set([...scene.places, ...(scene.airports ?? [])].map((label) => label.name));
  const atStation = (name: string, point: Point) => stationsShown.some((station) => sameStation(station.name, name) && Math.hypot(station.at[0] - point[0], station.at[1] - point[1]) < (STATION_WORD.test(name) || wordsOf(name) === wordsOf(station.name) ? SAME_STATION_GAP : STATION_SIGHT_GAP));
  const landmarks = new Map<string, Point>();
  for (const { name, point } of landmarksOf(scene)) {
    if (landmarks.size >= MAXIMUM_LANDMARKS) break;
    if (known.has(name) || landmarks.has(name) || atStation(name, point) || [...landmarks.values()].some((other) => Math.hypot(other[0] - point[0], other[1] - point[1]) < LANDMARK_GAP)) continue;
    const before = placed.length;
    const label = { name, kind: 'landmark', points: [point] };
    if (icons) placeMarked(label, 14, true, ICON_RADIUS + 1, 'landmark');
    else placePoint(label, 14, true, 'station');
    if (placed.length > before) landmarks.set(name, point);
  }

  const views: Point[] = [];
  const viewNames = new Set<string>();
  for (const { name, points: [point] } of scene.viewpoints ?? []) {
    if (views.length >= MOST_VIEWS) break;
    if (views.some((view) => Math.hypot(view[0] - point[0], view[1] - point[1]) < VIEW_GAP)) continue;
    const bare = !name || name.length > LONGEST_LANDMARK || viewNames.has(name) || known.has(name) || landmarks.has(name) || shownNear(name, point);
    if (bare ? placeMark(point, VIEW_REACH, 'view') : placeMarked({ name, kind: 'viewpoint', points: [point] }, BESIDE_SIZE, false, VIEW_REACH, 'view')) {
      views.push(point);
      viewNames.add(name);
    }
  }

  const nameWidth = (label: Label, base: number, bold: boolean) => {
    const family = labelFamily(label.name, scene.center, chosen);
    context.font = textFont(base * scale, bold, family);
    return context.measureText(measured(label.name, family)).width;
  };
  const roomAt = ([x, y]: Point, shapes: Shape[]) =>
    shapes.reduce((most, shape) => {
      if (!shape.length) return most;
      const [left, top, right, bottom] = boundsOf(shape[0].points);
      if (x < left || x > right || y < top || y > bottom || !insideShape([x, y], shape)) return most;
      return Math.max(most, Math.min(scene.width, right) - Math.max(0, left));
    }, 0);

  const parks = [...scene.green, ...scene.forest, ...(scene.graves ?? []), ...(scene.golf ?? [])].flatMap(splitPieces);
  const groundsOf = (kind: string) => (kind === 'cemetery' ? (scene.graves ?? []) : parks);
  const parkSpots: Point[] = [];
  for (const label of scene.parkNames ?? []) {
    const [x, y] = label.points[0];
    if (landmarks.has(label.name) || shownNear(label.name, [x, y])) continue;
    if (parkSpots.some((spot) => Math.hypot(spot[0] - x, spot[1] - y) < PARK_NAME_GAP)) continue;
    const wide = nameWidth(label, 16, true);
    const big = BIG_PARK_SIZES[label.kind];
    const room = big ? Infinity : roomAt([x, y], groundsOf(label.kind));
    if (room < wide * 0.8) continue;
    const size = big ?? (label.kind === 'garden' ? 16 : room > wide * 3.5 ? 21 : room > wide * 2 ? 18 : 16);
    const free = (label.spots ?? []).filter((spot) => parkSpots.every((other) => Math.hypot(other[0] - spot[0], other[1] - spot[1]) >= PARK_NAME_GAP));
    const known = placed.length;
    placePoint({ ...label, spots: [...[20, -20, 42, -42, 66, -66].map((shift): Point => [x, y + shift]), ...free] }, size, true, 'park');
    if (placed.length > known) parkSpots.push(middleOf(placed[known].glyphs));
  }

  const seen = (points: Point[]) => points.filter(([x, y]) => x >= 0 && y >= 0 && x <= scene.width && y <= scene.height);
  const isWaterBody = (label: Label) => label.points.length > 1 && WATER_BODIES.includes(label.kind);
  const lakes = [...scene.water, ...(scene.dryLakes ?? [])].flatMap(splitPieces);
  const wet = finder(lakes, scene.height);
  const lakeNames = new Set<string>();
  scene.waterNames
    .filter(isWaterBody)
    .map((label) => ({ ...label, points: seen(label.points) }))
    .filter((label) => label.points.length > 1)
    .sort((first, second) => lineLength(second.points) - lineLength(first.points))
    .forEach((label) => {
      if (lakeNames.has(label.name)) return;
      const family = labelFamily(label.name, scene.center, chosen);
      const arc = gentle(label.points);
      const inWater = (glyphs: Glyph[]) => glyphs.every((glyph) => wet([glyph.centerX, glyph.centerY]));
      for (const base of WATER_BODY_SIZES) {
        const size = Math.round(base * scale * 10) / 10;
        context.font = textFont(size, false, family);
        const glyphs = lineLength(arc) >= nameWidth(label, base, false) * 1.5 ? along(context, label.name, arc, size, family) : null;
        if (!glyphs || !inWater(glyphs) || !placer.tryAdd(glyphBoxes(glyphs, size))) continue;
        placed.push({ glyphs, size, bold: false, role: 'water', family });
        lakeNames.add(label.name);
        waterShown.push({ name: label.name, at: middleOf(glyphs) });
        return;
      }
      const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8].map((part) => label.points[Math.floor((label.points.length - 1) * part)]);
      const known = placed.length;
      placePoint({ ...label, points: [spots[0]], spots: spots.slice(1) }, 15, false, 'water');
      if (placed.length === known) return;
      lakeNames.add(label.name);
      waterShown.push({ name: label.name, at: middleOf(placed[known].glyphs) });
    });

  const shoreGap = ([x, y]: Point) =>
    lakes.reduce((least, shape) => {
      if (!shape.length) return least;
      const [left, top, right, bottom] = boundsOf(shape[0].points);
      if (x < left || x > right || y < top || y > bottom || !insideShape([x, y], shape)) return least;
      return Math.min(least, ...shape.map((line) => lineDistance([x, y], line.points)));
    }, Infinity);
  const famous = new Set(scene.pois.filter((poi) => SIGHTS.includes(poi.icon) && (poi.fame ?? 0) >= LEAST_FAME).map((poi) => poi.name));
  scene.waterNames
    .filter((label) => label.points.length === 1 && !landmarks.has(label.name))
    .filter((label) => label.kind !== 'lake' || famous.has(label.name) || (roomAt(label.points[0], lakes) >= nameWidth(label, 15, false) * SMALLEST_NAMED_WATER && shoreGap(label.points[0]) >= NARROWEST_NAMED_WATER))
    .forEach((label) => {
      if (waterNear(label.name, label.points[0])) return;
      const known = placed.length;
      placePoint(label, 15, false, 'water');
      if (placed.length > known) waterShown.push({ name: label.name, at: label.points[0] });
    });

  const holes = scene.water.flatMap((shape) => shape.filter((line) => line.key === undefined).map((line) => ({ points: line.points, box: boundsOf(line.points) })));
  const islandRoom = ([x, y]: Point) =>
    holes.reduce((least, { points, box: [left, top, right, bottom] }) => {
      const size = Math.max(right - left, bottom - top);
      return size < least && x >= left && x <= right && y >= top && y <= bottom && insideRing([x, y], points) ? size : least;
    }, Infinity);
  scene.places.filter(isSmallIsland).forEach((label) => {
    if (shown.some(({ name, at }) => Math.hypot(at[0] - label.points[0][0], at[1] - label.points[0][1]) < SAME_STATION_GAP && sameStation(name, label.name))) return;
    const room = islandRoom(label.points[0]);
    const base = PLACE_SIZES[label.kind];
    if (room === Infinity ? label.kind === 'isle' : room >= nameWidth(label, base, true) * SMALLEST_NAMED_ISLE) placePoint(label, base, true, 'place');
  });

  const ridges = new Set<string>();
  (scene.ridgeNames ?? [])
    .map((label) => ({ ...label, points: seen(label.points) }))
    .filter((label) => label.points.length > 1)
    .sort((first, second) => lineLength(second.points) - lineLength(first.points))
    .forEach((label) => {
      if (ridges.has(label.name)) return;
      const size = Math.round(RIDGE_NAME_SIZE * scale * 10) / 10;
      const family = labelFamily(label.name, scene.center, chosen);
      const arc = gentle(label.points);
      context.font = textFont(size, false, family);
      for (const shift of RIDGE_SHIFTS) {
        const glyphs = along(context, label.name, shifted(arc, shift), size, family);
        if (!glyphs || !placer.tryAdd(glyphBoxes(glyphs, size))) continue;
        placed.push({ glyphs, size, bold: false, role: 'peak', family });
        ridges.add(label.name);
        return;
      }
    });
  placeLines(
    scene.waterNames.filter((label) => label.points.length > 1 && !isWaterBody(label)).sort((first, second) => lineLength(second.points) - lineLength(first.points)),
    () => 17,
    'water',
  );

  const placeBeside = (labels: Label[], role: PlacedLabel['role'], room = 0) => {
    const centres = new Map<string, Point[]>();
    const spots: Point[] = [];
    const size = Math.round(BESIDE_SIZE * scale * 10) / 10;
    const shift = BESIDE_SHIFT + (size - BESIDE_SIZE) / 2;
    let count = 0;
    for (const label of [...labels].sort((first, second) => lineLength(second.points) - lineLength(first.points))) {
      if (count >= MOST_BESIDE) return;
      const same = centres.get(label.name) ?? [];
      const family = labelFamily(label.name, scene.center, chosen);
      const wide = nameWidth(label, BESIDE_SIZE, false);
      const placeOn = (points: Point[]) => {
        const glyphs = along(context, label.name, points, size, family);
        if (!glyphs) return false;
        const [x, y] = middleOf(glyphs);
        if (spots.some((spot) => Math.hypot(spot[0] - x, spot[1] - y) < room)) return false;
        if (same.some(([sameX, sameY]) => Math.hypot(sameX - x, sameY - y) < SAME_NAME_GAP) || !placer.tryAdd(glyphBoxes(glyphs, size))) return false;
        centres.set(label.name, [...same, [x, y]]);
        spots.push([x, y]);
        placed.push({ glyphs, size, bold: false, role, family });
        return true;
      };
      const arcs = calmStretches(label.points, wide, scene).map(gentle);
      if (arcs.some((arc) => placeOn(shifted(arc, -shift)) || placeOn(shifted(arc, shift)))) count++;
    }
  };

  placeBeside(scene.liftNames ?? [], 'street');

  const streetRank = (kind: string) => STREET_SIZES[kind] ?? 0;
  placeLines(
    scene.streetNames
      .filter((label) => streetRank(label.kind) > 0 && !landmarks.has(label.name))
      .sort((first, second) => streetRank(second.kind) - streetRank(first.kind) || lineLength(second.points) - lineLength(first.points)),
    (label) => streetRank(label.kind),
    'street',
  );
  placeBeside(scene.streetNames.filter((label) => label.kind === 'trail' && !landmarks.has(label.name)), 'street');
  placeBeside((scene.ferryNames ?? []).filter((label) => label.name.length <= LONGEST_ROUTE), 'water', FERRY_GAP);

  placeLines(contours, () => 11, 'terrain');

  return placed;
}

export function layoutNumbers(context: CanvasRenderingContext2D, scene: Scene, placer: Placer, scale: number, chosen: string): PlacedLabel[] {
  const placed: PlacedLabel[] = [];
  const size = Math.round(NUMBER_SIZE * scale * 10) / 10;
  for (const { name, points } of scene.houseNumbers ?? []) {
    if (placed.length >= MOST_NUMBERS) break;
    const family = labelFamily(name, scene.center, chosen);
    context.font = textFont(size, false, family);
    const glyphs = straight(context, name, points[0], family);
    if (placer.tryAdd(glyphBoxes(glyphs, size))) placed.push({ glyphs, size, bold: false, role: 'street', family });
  }
  return placed;
}

function wiggle(seed: number): number {
  const value = Math.sin(seed * 91.7 + 17.3) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
}

function letters(context: CanvasRenderingContext2D, glyphs: Glyph[], family: string): Glyph[] {
  return glyphs.flatMap((glyph) => {
    const characters = [...glyph.text];
    if (characters.length < 2 || JOINED.test(glyph.text)) return [glyph];
    const widths = characters.map((character) => context.measureText(measured(character, family)).width);
    const total = widths.reduce((sum, width) => sum + width, 0);
    let cursor = -total / 2;
    return characters.map((character, index) => {
      const middle = cursor + widths[index] / 2;
      cursor += widths[index];
      return { text: character, centerX: glyph.centerX + Math.cos(glyph.angle) * middle, centerY: glyph.centerY + Math.sin(glyph.angle) * middle, angle: glyph.angle, width: widths[index] };
    });
  });
}

export function drawLabel(
  context: CanvasRenderingContext2D,
  label: PlacedLabel,
  ink: string,
  halo: string,
  jitter = 0,
): void {
  context.save();
  context.font = textFont(label.size, label.bold, label.family);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = Math.max(2.5, label.size * 0.22);
  context.strokeStyle = halo;
  context.fillStyle = ink;
  const accented = label.family === LATIN_FONT && label.glyphs.some((glyph) => hasAccent(glyph.text));
  const glyphs = jitter > 0 || accented ? letters(context, label.glyphs, label.family) : label.glyphs;
  for (const pass of ['halo', 'ink'] as const) {
    glyphs.forEach(({ text: written, centerX, centerY, angle }, index) => {
      const accent = accented && hasAccent(written);
      const text = accent ? withoutAccents(written) : written;
      const seed = Math.round(centerX * 7 + centerY * 13) + index * 31;
      context.save();
      context.translate(centerX, centerY + wiggle(seed) * label.size * 0.08 * jitter);
      context.rotate(angle + wiggle(seed + 1) * 0.12 * jitter);
      const scale = 1 + wiggle(seed + 2) * 0.08 * jitter;
      context.scale(scale, scale);
      if (accent) {
        context.save();
        context.strokeStyle = pass === 'ink' ? ink : halo;
        drawAccent(context, written, label.size, label.bold, pass === 'ink' ? 0 : context.lineWidth);
        context.restore();
      }
      if (accent && accentHidesLetter(written)) {
        context.restore();
        return;
      }
      if (pass === 'ink') context.fillText(text, 0, 0);
      else if (text !== ' ') context.strokeText(text, 0, 0);
      else {
        const spaceWidth = context.measureText(' ').width + context.lineWidth;
        context.fillStyle = halo;
        context.fillRect(-spaceWidth / 2, -label.size * 0.25, spaceWidth, label.size * 0.5);
        context.fillStyle = ink;
      }
      context.restore();
    });
  }
  context.restore();
}
