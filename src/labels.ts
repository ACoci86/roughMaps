import type { Label, Peak, Point, Scene } from './sketch';
import type { Shape } from './sketch/scene';
import { HERSHEY_FONTS } from './hershey';
import { boundsOf, insideShape, lineLength } from './shapes';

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
  const get = (key: string) => String(properties[key] ?? '').trim();
  const local = get('name');
  if (language === 'local') return local;
  if (language === 'nonlatin') return get('name:nonlatin') || local;
  if (language === 'latin') return get('name:latin') || local;
  return get(`name:${language}`) || get('name:latin') || local;
}

const LATIN_FONT = 'Gaegu';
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
  [/[\u00c0-\u024f\u1e00-\u1eff]/, 'Patrick Hand'],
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

function allLabels(scene: Scene): string[] {
  return [...scene.places, ...scene.waterNames, ...scene.streetNames, ...scene.peaks, ...(scene.stations ?? []), ...(scene.parkNames ?? [])].map((label) => label.name);
}

export async function loadLabelFonts(scene: Scene, chosen: string): Promise<void> {
  const byFamily = new Map<string, Set<string>>();
  for (const text of allLabels(scene)) {
    const family = chosenFamily(text, scene.center, chosen);
    if (!byFamily.has(family)) byFamily.set(family, new Set());
    for (const character of text) byFamily.get(family)!.add(character);
  }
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

export type PlacedLabel = {
  glyphs: Glyph[];
  size: number;
  bold: boolean;
  role: 'place' | 'street' | 'water' | 'peak' | 'terrain' | 'station' | 'park';
  family: string;
  mark?: { kind: Peak['kind'] | 'station' | 'stop'; point: Point };
};

const PLACE_SIZES: Record<string, number> = {
  'nation-focus': 38,
  nation: 24,
  capital: 20,
  'city-dot': 16,
  city: 30,
  town: 26,
  village: 22,
  suburb: 22,
  quarter: 19,
  neighbourhood: 18,
  island: 24,
  isle: 20,
  islet: 16,
  hamlet: 16,
};

const STREET_SIZES: Record<string, number> = {
  motorway: 15,
  trunk: 15,
  primary: 15,
  secondary: 15,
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
const SMALLEST_NAMED_WATER = 0.3;

export function formatHeight(metres: number): string {
  return `${metres.toLocaleString('en-US')} m`;
}
const MAXIMUM_BEND = 0.6;

export class Placer {
  private boxes: Box[] = [];

  constructor(private width: number, private height: number) {}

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

function straight(context: CanvasRenderingContext2D, text: string, [centerX, centerY]: Point): Glyph[] {
  return [{ text, centerX, centerY, angle: 0, width: context.measureText(text).width }];
}

function along(context: CanvasRenderingContext2D, text: string, points: Point[], size: number): Glyph[] | null {
  const ordered = points[points.length - 1][0] < points[0][0] ? [...points].reverse() : points;
  const cumulative = [0];
  for (let index = 1; index < ordered.length; index++) {
    cumulative.push(cumulative[index - 1] + Math.hypot(ordered[index][0] - ordered[index - 1][0], ordered[index][1] - ordered[index - 1][1]));
  }
  const length = cumulative[cumulative.length - 1];
  const widths = [...text].map((character) => context.measureText(character).width);
  const total = JOINED.test(text) ? context.measureText(text).width : widths.reduce((sum, width) => sum + width, 0);
  if (total > length * 0.85) return null;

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
): PlacedLabel[] {
  const placed: PlacedLabel[] = [];

  const placePoint = (label: Label, base: number, bold: boolean, role: PlacedLabel['role']) => {
    const size = Math.round(base * scale * 10) / 10;
    const family = chosenFamily(label.name, scene.center, chosen);
    context.font = textFont(size, bold, family);
    for (const spot of [label.points[0], ...(label.spots ?? [])]) {
      const glyphs = straight(context, label.name, spot);
      if (placer.tryAdd(glyphBoxes(glyphs, size))) {
        placed.push({ glyphs, size, bold, role, family });
        return;
      }
    }
  };

  const placeLines = (labels: Label[], size: (label: Label) => number, role: PlacedLabel['role']) => {
    const centres = new Map<string, Point[]>();
    for (const label of labels) {
      const textSize = Math.round(size(label) * scale * 10) / 10;
      const family = chosenFamily(label.name, scene.center, chosen);
      context.font = textFont(textSize, false, family);
      const glyphs = along(context, label.name, label.points, textSize);
      if (!glyphs) continue;
      const middle = glyphs[Math.floor(glyphs.length / 2)];
      const same = centres.get(label.name) ?? [];
      if (same.some(([centreX, centreY]) => Math.hypot(centreX - middle.centerX, centreY - middle.centerY) < SAME_NAME_GAP)) continue;
      if (!placer.tryAdd(glyphBoxes(glyphs, textSize))) continue;
      centres.set(label.name, [...same, [middle.centerX, middle.centerY]]);
      placed.push({ glyphs, size: textSize, bold: false, role, family });
    }
  };

  [...scene.places]
    .sort((first, second) => (PLACE_SIZES[second.kind] ?? 18) - (PLACE_SIZES[first.kind] ?? 18))
    .forEach((label) => placePoint(label, PLACE_SIZES[label.kind] ?? 18, true, 'place'));

  const placePeak = (peak: Peak) => {
    const [peakX, peakY] = peak.point;
    const nameSize = Math.round(PEAK_NAME_SIZE * scale * 10) / 10;
    const heightSize = Math.round(PEAK_HEIGHT_SIZE * scale * 10) / 10;
    const family = chosenFamily(peak.name, scene.center, chosen);
    const markBox: Box = [peakX - 7, peakY - 7, peakX + 7, peakY + 6];
    const lines: { text: string; size: number; bold: boolean; family: string }[] = [];
    if (peak.name) lines.push({ text: peak.name, size: nameSize, bold: true, family });
    if (peak.ele !== null) lines.push({ text: formatHeight(peak.ele), size: heightSize, bold: false, family: chosen });
    const tall = lines.reduce((sum, line) => sum + line.size * 1.1, 0);
    for (const top of [peakY + 8, peakY - 9 - tall]) {
      let cursor = top;
      const made = lines.map((line) => {
        context.font = textFont(line.size, line.bold, line.family);
        const glyphs = straight(context, line.text, [peakX, cursor + line.size * 0.55]);
        cursor += line.size * 1.1;
        return { glyphs, size: line.size, bold: line.bold, role: 'peak' as const, family: line.family };
      });
      if (!placer.tryAdd([markBox, ...made.flatMap((label) => glyphBoxes(label.glyphs, label.size))])) continue;
      placed.push(...made.map((label, index) => (index === 0 ? { ...label, mark: { kind: peak.kind, point: peak.point } } : label)));
      return;
    }
  };
  [...scene.peaks]
    .sort((first, second) => Number(first.kind === 'saddle') - Number(second.kind === 'saddle') || (second.ele ?? 0) - (first.ele ?? 0) || second.name.length - first.name.length)
    .slice(0, MAXIMUM_PEAKS)
    .forEach(placePeak);

  const stops: Point[] = [];
  let stationCount = 0;
  for (const station of scene.stations ?? []) {
    const [x, y] = station.points[0];
    const small = station.kind === 'tram_stop';
    if (small && (scene.zoom < STOP_ZOOM || stops.length >= MAXIMUM_STOPS || stops.some((stop) => Math.hypot(stop[0] - x, stop[1] - y) < STOP_GAP))) continue;
    if (stationCount >= MAXIMUM_STATIONS) continue;
    const size = Math.round((small ? 12 : 15) * scale * 10) / 10;
    const family = chosenFamily(station.name, scene.center, chosen);
    context.font = textFont(size, !small, family);
    const wide = context.measureText(station.name).width / 2;
    const reach = small ? 4.5 : 8;
    const spots: Point[] = [[x, y + reach + size * 0.6], [x + reach + 3 + wide, y], [x - reach - 3 - wide, y], [x, y - reach - size * 0.6]];
    for (const spot of spots) {
      const glyphs = straight(context, station.name, spot);
      if (!placer.tryAdd([[x - reach, y - reach, x + reach, y + reach], ...glyphBoxes(glyphs, size)])) continue;
      placed.push({ glyphs, size, bold: !small, role: 'station', family, mark: { kind: small ? 'stop' : 'station', point: [x, y] } });
      stationCount++;
      if (small) stops.push([x, y]);
      break;
    }
  }

  const nameWidth = (label: Label, base: number, bold: boolean) => {
    context.font = textFont(base * scale, bold, chosenFamily(label.name, scene.center, chosen));
    return context.measureText(label.name).width;
  };
  const roomAt = ([x, y]: Point, shapes: Shape[], slack = 0) =>
    shapes.reduce((most, shape) => {
      if (!shape.length) return most;
      const [left, top, right, bottom] = boundsOf(shape[0].points);
      if (x < left - slack || x > right + slack || y < top - slack || y > bottom + slack || (!slack && !insideShape([x, y], shape))) return most;
      return Math.max(most, Math.min(scene.width, right) - Math.max(0, left));
    }, 0);

  const parks = [...scene.green, ...scene.forest, ...(scene.graves ?? []), ...(scene.golf ?? [])];
  const parkSpots: Point[] = [];
  for (const label of scene.parkNames ?? []) {
    const [x, y] = label.points[0];
    if (parkSpots.some((spot) => Math.hypot(spot[0] - x, spot[1] - y) < PARK_NAME_GAP)) continue;
    const wide = nameWidth(label, 16, true);
    const room = roomAt([x, y], parks);
    if (room < wide * 0.8) continue;
    const size = room > wide * 3.5 ? 21 : room > wide * 2 ? 18 : 16;
    const known = placed.length;
    placePoint({ ...label, spots: [20, -20, 42, -42, 66, -66].map((shift): Point => [x, y + shift]) }, size, true, 'park');
    if (placed.length > known) parkSpots.push([x, y]);
  }

  const famous = new Set(scene.pois.filter((poi) => poi.icon === 'star').map((poi) => poi.name));
  scene.waterNames
    .filter((label) => label.points.length === 1)
    .filter((label) => label.kind !== 'lake' || famous.has(label.name) || roomAt(label.points[0], scene.water, 2) >= nameWidth(label, 15, false) * SMALLEST_NAMED_WATER)
    .forEach((label) => placePoint(label, 15, false, 'water'));
  placeLines(
    scene.waterNames.filter((label) => label.points.length > 1).sort((first, second) => lineLength(second.points) - lineLength(first.points)),
    () => 17,
    'water',
  );

  const streetRank = (kind: string) => STREET_SIZES[kind] ?? 0;
  placeLines(
    scene.streetNames
      .filter((label) => streetRank(label.kind) > 0)
      .sort((first, second) => streetRank(second.kind) - streetRank(first.kind) || lineLength(second.points) - lineLength(first.points)),
    (label) => streetRank(label.kind),
    'street',
  );

  placeLines(contours, () => 11, 'terrain');

  return placed;
}

function wiggle(seed: number): number {
  const value = Math.sin(seed * 91.7 + 17.3) * 43758.5453;
  return (value - Math.floor(value)) * 2 - 1;
}

function letters(context: CanvasRenderingContext2D, glyphs: Glyph[]): Glyph[] {
  return glyphs.flatMap((glyph) => {
    const characters = [...glyph.text];
    if (characters.length < 2 || JOINED.test(glyph.text)) return [glyph];
    const widths = characters.map((character) => context.measureText(character).width);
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
  const glyphs = jitter > 0 ? letters(context, label.glyphs) : label.glyphs;
  for (const pass of ['halo', 'ink'] as const) {
    glyphs.forEach(({ text, centerX, centerY, angle }, index) => {
      const seed = Math.round(centerX * 7 + centerY * 13) + index * 31;
      context.save();
      context.translate(centerX, centerY + wiggle(seed) * label.size * 0.08 * jitter);
      context.rotate(angle + wiggle(seed + 1) * 0.12 * jitter);
      const scale = 1 + wiggle(seed + 2) * 0.08 * jitter;
      context.scale(scale, scale);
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
