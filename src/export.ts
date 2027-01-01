import { parseHidden, type Hidden } from './signs';
import { parseOutline, type Outline } from './outline';
import { drawSketch, DEFAULT_SETTINGS, type Scene, type SketchSettings } from './sketch';
import type { StyleSpec } from './styles';
import { PIN_COLOR, PIN_ICONS, type Pin } from './pins';
import { TITLE_LAYOUTS } from './poster';
import { isFontName } from './fonts';
import { laserInk, svgCanvas } from './svg';
import { imagePdf } from './pdf';
import { ROUTE_COLOR, type Route } from './routes';
import { PATTERNS } from './patterns';
import { TERRAIN_MODES } from './terrain';
import { LABEL_LANGUAGES } from './labels';

export const CUSTOM_SIZE = 'custom';

export type OutputSize = {
  id: string;
  label: string;
  width: number;
  height: number;
  unit: 'mm' | 'in' | 'px';
  group: string;
};

export const SIZES: OutputSize[] = [
  { id: 'a5', label: 'A5', width: 148, height: 210, unit: 'mm', group: 'Print' },
  { id: 'a4', label: 'A4', width: 210, height: 297, unit: 'mm', group: 'Print' },
  { id: 'a3', label: 'A3', width: 297, height: 420, unit: 'mm', group: 'Print' },
  { id: 'a2', label: 'A2', width: 420, height: 594, unit: 'mm', group: 'Print' },
  { id: 'postcard', label: 'Postcard', width: 105, height: 148, unit: 'mm', group: 'Print' },
  { id: 'square', label: 'Square 30 cm', width: 300, height: 300, unit: 'mm', group: 'Print' },
  { id: 'letter', label: 'US Letter', width: 8.5, height: 11, unit: 'in', group: 'Print (US)' },
  { id: 'tabloid', label: 'Tabloid', width: 11, height: 17, unit: 'in', group: 'Print (US)' },
  { id: 'postcard-us', label: 'Postcard 4 × 6', width: 4, height: 6, unit: 'in', group: 'Print (US)' },
  { id: 'frame-13x18', label: 'Frame 13 × 18 cm', width: 130, height: 180, unit: 'mm', group: 'Frames' },
  { id: 'frame-20x30', label: 'Frame 20 × 30 cm', width: 200, height: 300, unit: 'mm', group: 'Frames' },
  { id: 'frame-30x40', label: 'Frame 30 × 40 cm', width: 300, height: 400, unit: 'mm', group: 'Frames' },
  { id: 'frame-40x50', label: 'Frame 40 × 50 cm', width: 400, height: 500, unit: 'mm', group: 'Frames' },
  { id: 'frame-50x70', label: 'Frame 50 × 70 cm', width: 500, height: 700, unit: 'mm', group: 'Frames' },
  { id: 'frame-70x100', label: 'Frame 70 × 100 cm', width: 700, height: 1000, unit: 'mm', group: 'Frames' },
  { id: 'frame-8x10', label: 'Frame 8 × 10 in', width: 8, height: 10, unit: 'in', group: 'Frames' },
  { id: 'frame-11x14', label: 'Frame 11 × 14 in', width: 11, height: 14, unit: 'in', group: 'Frames' },
  { id: 'frame-16x20', label: 'Frame 16 × 20 in', width: 16, height: 20, unit: 'in', group: 'Frames' },
  { id: 'frame-18x24', label: 'Frame 18 × 24 in', width: 18, height: 24, unit: 'in', group: 'Frames' },
  { id: 'frame-24x36', label: 'Frame 24 × 36 in', width: 24, height: 36, unit: 'in', group: 'Frames' },
  { id: CUSTOM_SIZE, label: 'Custom size', width: 200, height: 280, unit: 'mm', group: 'Custom' },
  { id: 'insta-post', label: 'Instagram post', width: 1080, height: 1350, unit: 'px', group: 'Social' },
  { id: 'insta-story', label: 'Instagram story', width: 1080, height: 1920, unit: 'px', group: 'Social' },
  { id: 'insta-square', label: 'Square post', width: 1080, height: 1080, unit: 'px', group: 'Social' },
  { id: 'iphone-pro-max', label: 'iPhone 16 Pro Max', width: 1320, height: 2868, unit: 'px', group: 'iPhone' },
  { id: 'iphone-pro', label: 'iPhone 16 Pro', width: 1206, height: 2622, unit: 'px', group: 'iPhone' },
  { id: 'phone', label: 'iPhone 15 Pro Max', width: 1290, height: 2796, unit: 'px', group: 'iPhone' },
  { id: 'iphone', label: 'iPhone 15 and 16', width: 1179, height: 2556, unit: 'px', group: 'iPhone' },
  { id: 'iphone-se', label: 'iPhone SE', width: 750, height: 1334, unit: 'px', group: 'iPhone' },
  { id: 'galaxy-ultra', label: 'Galaxy S24 Ultra', width: 1440, height: 3120, unit: 'px', group: 'Android' },
  { id: 'galaxy', label: 'Galaxy S24', width: 1080, height: 2340, unit: 'px', group: 'Android' },
  { id: 'pixel-xl', label: 'Pixel 9 Pro XL', width: 1344, height: 2992, unit: 'px', group: 'Android' },
  { id: 'pixel', label: 'Pixel 9', width: 1080, height: 2424, unit: 'px', group: 'Android' },
  { id: 'android', label: 'Most Android phones', width: 1080, height: 2400, unit: 'px', group: 'Android' },
  { id: 'ipad', label: 'iPad', width: 2048, height: 2732, unit: 'px', group: 'Screen' },
  { id: 'desktop-1080', label: 'Desktop 1080p', width: 1920, height: 1080, unit: 'px', group: 'Screen' },
  { id: 'desktop-1440', label: 'Desktop 1440p', width: 2560, height: 1440, unit: 'px', group: 'Screen' },
  { id: 'desktop', label: 'Desktop 4K', width: 3840, height: 2160, unit: 'px', group: 'Screen' },
];

export type Orientation = 'portrait' | 'landscape';
export type CustomSize = { width: number; height: number; unit: 'mm' | 'in' };

export const CUSTOM_LIMITS: Record<CustomSize['unit'], [number, number]> = { mm: [25, 1000], in: [1, 40] };

export function naturalOrientation(size: OutputSize): Orientation {
  return size.width > size.height ? 'landscape' : 'portrait';
}

export function oriented(size: OutputSize, orientation: Orientation): OutputSize {
  if (size.width === size.height || naturalOrientation(size) === orientation) return size;
  return { ...size, id: `${size.id}-${orientation}`, label: `${size.label} ${orientation}`, width: size.height, height: size.width };
}

export function customSize(custom: CustomSize): OutputSize {
  const [minimum, maximum] = CUSTOM_LIMITS[custom.unit];
  const fit = (value: number) => Math.min(maximum, Math.max(minimum, Number.isFinite(value) ? value : minimum));
  const width = fit(custom.width);
  const height = fit(custom.height);
  return { id: `${CUSTOM_SIZE}-${width}x${height}${custom.unit}`, label: `${width} × ${height} ${custom.unit}`, width, height, unit: custom.unit, group: 'Custom' };
}

export const BLEED_MM = 3;

export function withBleed(size: OutputSize): OutputSize {
  if (size.unit === 'px') return size;
  const extra = size.unit === 'in' ? (BLEED_MM * 2) / 25.4 : BLEED_MM * 2;
  const round = (value: number) => Math.round(value * 1000) / 1000;
  return { ...size, id: `${size.id}-bleed`, label: `${size.label} + bleed`, width: round(size.width + extra), height: round(size.height + extra) };
}

export function bleedShare(size: OutputSize): number {
  if (size.unit === 'px') return 0;
  return (size.unit === 'in' ? BLEED_MM / 25.4 : BLEED_MM) / size.width;
}

export const DPI_OPTIONS = [150, 200, 300];
export const DEFAULT_SIZE = 'desktop';
export const DEFAULT_DPI = 300;
export const PHONE_SIZE = 'a3';
export const PHONE_DPI = 200;

export function pixelSize(size: OutputSize, dpi: number): { width: number; height: number } {
  if (size.unit === 'px') return { width: size.width, height: size.height };
  const perUnit = size.unit === 'in' ? dpi : dpi / 25.4;
  return { width: Math.round(size.width * perUnit), height: Math.round(size.height * perUnit) };
}

const LARGE_SHEET = 20_000_000;

async function drawSheet(
  scene: Scene,
  style: StyleSpec,
  settings: SketchSettings,
  output: { width: number; height: number },
): Promise<HTMLCanvasElement> {
  const draw = async (inMemory: boolean) => {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: inMemory });
    await drawSketch(canvas, scene, style, settings, output);
    return context?.getImageData(0, 0, 1, 1).data[3] ? canvas : null;
  };
  const large = output.width * output.height > LARGE_SHEET;
  const sheet = (large ? null : await draw(false)) ?? (await draw(true));
  if (!sheet) throw new Error('this size is too big for your browser. Pick a lower resolution.');
  return sheet;
}

export async function renderPng(
  scene: Scene,
  style: StyleSpec,
  settings: SketchSettings,
  output: { width: number; height: number },
): Promise<Blob> {
  const canvas = await drawSheet(scene, style, settings, output);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not create the image'))), 'image/png'),
  );
}

export async function renderSvg(
  scene: Scene,
  style: StyleSpec,
  settings: SketchSettings,
  size: OutputSize,
  compressed = false,
  laser = false,
): Promise<Blob> {
  const drawn = laser ? { ...style, ink: laserInk(style) } : style;
  const target = svgCanvas(laser ? { paper: style.paper, ink: drawn.ink, trim: scene.trim ?? 0 } : null);
  await drawSketch(target.canvas, scene, drawn, settings, { width: scene.width, height: scene.height });
  const unit = size.unit === 'px' ? '' : size.unit;
  const svg = await target.toSvg({ width: `${size.width}${unit}`, height: `${size.height}${unit}` });
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  if (!compressed) return blob;
  const packed = await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob();
  return new Blob([packed], { type: 'image/svg+xml' });
}

export async function renderPdf(
  scene: Scene,
  style: StyleSpec,
  settings: SketchSettings,
  size: OutputSize,
  output: { width: number; height: number },
  title: string,
  bleed = 0,
): Promise<Blob> {
  const canvas = await drawSheet(scene, style, settings, output);
  const toPoints = size.unit === 'mm' ? 72 / 25.4 : size.unit === 'in' ? 72 : 0.75;
  const width = size.width * toPoints;
  return imagePdf(canvas, { width, height: size.height * toPoints }, title, bleed * width);
}

export function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slug(text: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'map'
  );
}

export type Config = {
  app: 'roughMaps';
  version: 1;
  place: string;
  title: string;
  pins: Pin[];
  routes: Route[];
  highlights: { lngLat: [number, number]; color: string; name?: string }[];
  hidden?: Hidden[];
  outline?: Outline;
  center: [number, number];
  zoom: number;
  bearing: number;
  style: string;
  tint?: string;
  settings: SketchSettings;
  size: string;
  dpi: number;
  orientation?: Orientation;
  custom?: CustomSize;
  bleed?: boolean;
  country?: string;
  region?: string;
};

const FILL_STYLES = ['default', 'hachure', 'solid', 'cross-hatch', 'dashed', 'zigzag', 'zigzag-line', 'dots', ...Object.keys(PATTERNS)];

function areaFill(value: unknown): string {
  return value === 'same' || FILL_STYLES.includes(String(value)) ? String(value) : 'same';
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function clamp(value: unknown, minimum: number, maximum: number, fallback: number): number {
  return isNumber(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;
}

function validColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function fontName(value: unknown, fallback: string): string {
  return typeof value === 'string' && value !== 'undefined' && isFontName(value) ? value : fallback;
}

function parseRoutes(value: unknown): Route[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((route): Route[] => {
    if (!Array.isArray(route?.points)) return [];
    const points = route.points.filter(
      (point: unknown): point is [number, number] =>
        Array.isArray(point) && isNumber(point[0]) && isNumber(point[1]) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 85,
    );
    if (points.length < 2) return [];
    const kept = points.slice(0, 500).map(([longitude, latitude]: [number, number]): [number, number] => [longitude, latitude]);
    const elevation =
      Array.isArray(route.ele) && route.ele.length === route.points.length && route.ele.every(isNumber) && points.length === route.points.length
        ? { ele: route.ele.slice(0, 500).map((height: number) => Math.round(height)) }
        : {};
    return [{ points: kept, color: validColor(route.color, ROUTE_COLOR), ...elevation }];
  });
}

function parseHighlights(value: unknown): Config['highlights'] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((highlight) => {
    const [longitude, latitude] = Array.isArray(highlight?.lngLat) ? highlight.lngLat : [];
    if (!isNumber(longitude) || !isNumber(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 85) return [];
    return [{ lngLat: [longitude, latitude] as [number, number], color: validColor(highlight.color, HIGHLIGHT_COLOR), ...(typeof highlight.name === 'string' ? { name: highlight.name.slice(0, 80) } : {}) }];
  });
}

export const HIGHLIGHT_COLOR = '#f2b134';

function parsePins(value: unknown): Pin[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((pin): Pin[] => {
    const [longitude, latitude] = Array.isArray(pin?.lngLat) ? pin.lngLat : [];
    if (!isNumber(longitude) || !isNumber(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 85) return [];
    const color = validColor(pin.color, PIN_COLOR);
    const icon = PIN_ICONS.find((option) => option.id === pin.icon)?.id ?? 'pin';
    return [{ lngLat: [longitude, latitude], note: typeof pin.note === 'string' ? pin.note.slice(0, 40) : '', color, icon }];
  });
}

export function parseConfig(text: string): Config {
  let config: Partial<Config> | null;
  try {
    config = JSON.parse(text);
  } catch {
    throw new Error('This file is not a config file');
  }
  if (config?.app !== 'roughMaps' || config.version !== 1) throw new Error('This is not a roughMaps config file');
  const [longitude, latitude] = Array.isArray(config.center) ? config.center : [];
  if (!isNumber(longitude) || !isNumber(latitude) || !isNumber(config.zoom) || Math.abs(longitude) > 180 || Math.abs(latitude) > 85) {
    throw new Error('This config file is incomplete');
  }
  const settings: Partial<SketchSettings> = config.settings ?? {};
  const hidden = parseHidden(config.hidden);
  const outline = parseOutline(config.outline);
  return {
    app: 'roughMaps',
    version: 1,
    place: typeof config.place === 'string' ? config.place : '',
    title: typeof config.title === 'string' ? config.title.slice(0, 80) : typeof config.place === 'string' ? config.place : '',
    pins: parsePins(config.pins),
    routes: parseRoutes(config.routes),
    highlights: parseHighlights(config.highlights),
    ...(hidden.length ? { hidden } : {}),
    ...(outline ? { outline } : {}),
    center: [longitude, latitude],
    zoom: config.zoom,
    bearing: isNumber(config.bearing) ? Math.max(-180, Math.min(180, config.bearing)) : 0,
    style: String(config.style ?? ''),
    ...(typeof config.tint === 'string' && /^#[0-9a-f]{6}$/i.test(config.tint) ? { tint: config.tint } : {}),
    settings: {
      roughness: clamp(settings.roughness, 0, 5, DEFAULT_SETTINGS.roughness),
      strokeWidth: clamp(settings.strokeWidth, 0, 5, DEFAULT_SETTINGS.strokeWidth),
      innerStrokeWidth: clamp(settings.innerStrokeWidth, 0, 3, DEFAULT_SETTINGS.innerStrokeWidth),
      fillWeight: clamp(settings.fillWeight, 0, 3, DEFAULT_SETTINGS.fillWeight),
      waterDensity: clamp(settings.waterDensity, 0.5, 2, DEFAULT_SETTINGS.waterDensity),
      parkDensity: clamp(settings.parkDensity, 0.5, 2, DEFAULT_SETTINGS.parkDensity),
      woodDensity: clamp(settings.woodDensity, 0.5, 2, DEFAULT_SETTINGS.woodDensity),
      sandDensity: clamp(settings.sandDensity, 0.5, 2, DEFAULT_SETTINGS.sandDensity),
      buildingDensity: clamp(settings.buildingDensity, 0.5, 2, DEFAULT_SETTINGS.buildingDensity),
      fillStyle: FILL_STYLES.includes(String(settings.fillStyle)) ? String(settings.fillStyle) : 'default',
      waterFill: areaFill(settings.waterFill),
      parkFill: areaFill(settings.parkFill),
      woodFill: areaFill(settings.woodFill),
      sandFill: areaFill(settings.sandFill),
      buildingFill: areaFill(settings.buildingFill),
      labels: settings.labels !== false,
      doodles: settings.doodles !== false,
      mountains: settings.mountains !== false,
      regions: settings.regions === true,
      poster: settings.poster !== false,
      compass: settings.compass !== false,
      coords: settings.coords !== false,
      border: settings.border === true,
      labelScale: clamp(settings.labelScale, 0.5, 2, DEFAULT_SETTINGS.labelScale),
      pinScale: clamp(settings.pinScale, 0.5, 3, DEFAULT_SETTINGS.pinScale),
      labelFont: fontName(settings.labelFont, DEFAULT_SETTINGS.labelFont),
      labelLanguage: LABEL_LANGUAGES.find((language) => language.id === settings.labelLanguage)?.id ?? DEFAULT_SETTINGS.labelLanguage,
      inked: settings.inked !== false,
      wobblyLabels: typeof settings.wobblyLabels === 'boolean' ? settings.wobblyLabels : settings.inked !== false,
      titleFont: fontName(settings.titleFont, DEFAULT_SETTINGS.titleFont),
      coordsFont: fontName(settings.coordsFont, DEFAULT_SETTINGS.coordsFont),
      titleLayout: TITLE_LAYOUTS.find((layout) => layout.id === settings.titleLayout)?.id ?? DEFAULT_SETTINGS.titleLayout,
      terrain: TERRAIN_MODES.find((mode) => mode.id === settings.terrain)?.id ?? DEFAULT_SETTINGS.terrain,
      profile: settings.profile !== false,
      kilometres: settings.kilometres === true,
      ripples: settings.ripples === true,
      fields: settings.fields === true,
      blocks: settings.blocks === true,
      tilt: clamp(settings.tilt, 0, 55, DEFAULT_SETTINGS.tilt),
      locator: settings.locator === true,
      credit: settings.credit !== false,
      cleanExtras: settings.cleanExtras === true,
    },
    size: String(config.size ?? ''),
    dpi: Number(config.dpi),
    ...(config.orientation === 'landscape' || config.orientation === 'portrait' ? { orientation: config.orientation } : {}),
    ...(config.bleed === true ? { bleed: true } : {}),
    ...(config.custom && isNumber(config.custom.width) && isNumber(config.custom.height) && (config.custom.unit === 'mm' || config.custom.unit === 'in')
      ? { custom: { width: config.custom.width, height: config.custom.height, unit: config.custom.unit } }
      : {}),
    ...(typeof config.country === 'string' ? { country: config.country.slice(0, 80) } : {}),
    ...(typeof config.country === 'string' && typeof config.region === 'string' ? { region: config.region.slice(0, 80) } : {}),
  };
}
