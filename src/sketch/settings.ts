import type { Options } from 'roughjs/bin/core';
import { mix, type AreaPaint, type StyleSpec } from '../styles';
import type { TitleLayout } from '../poster';
import type { TerrainMode } from '../terrain';

export { mix };

export type AreaFill = 'waterFill' | 'parkFill' | 'woodFill' | 'sandFill' | 'buildingFill';

const LAYER_FILLS: Record<string, AreaFill> = {
  water: 'waterFill',
  lakes: 'waterFill',
  green: 'parkFill',
  forest: 'woodFill',
  sand: 'sandFill',
  buildings: 'buildingFill',
};

export type AreaDensity = 'waterDensity' | 'parkDensity' | 'woodDensity' | 'sandDensity' | 'buildingDensity';

const LAYER_DENSITY: Record<AreaFill, AreaDensity> = {
  waterFill: 'waterDensity',
  parkFill: 'parkDensity',
  woodFill: 'woodDensity',
  sandFill: 'sandDensity',
  buildingFill: 'buildingDensity',
};

export type SketchSettings = {
  roughness: number;
  fillStyle: string;
  waterFill: string;
  parkFill: string;
  woodFill: string;
  sandFill: string;
  buildingFill: string;
  strokeWidth: number;
  innerStrokeWidth: number;
  fillWeight: number;
  waterDensity: number;
  parkDensity: number;
  woodDensity: number;
  sandDensity: number;
  buildingDensity: number;
  labels: boolean;
  doodles: boolean;
  mountains: boolean;
  regions: boolean;
  poster: boolean;
  compass: boolean;
  border: boolean;
  coords: boolean;
  labelScale: number;
  pinScale: number;
  labelFont: string;
  labelLanguage: string;
  inked: boolean;
  wobblyLabels: boolean;
  titleFont: string;
  titleLayout: TitleLayout;
  coordsFont: string;
  terrain: TerrainMode;
  profile: boolean;
  kilometres: boolean;
  ripples: boolean;
  fields: boolean;
  blocks: boolean;
  tilt: number;
  locator: boolean;
  credit: boolean;
  cleanExtras: boolean;
};

export const DEFAULT_SETTINGS: SketchSettings = {
  roughness: 1,
  fillStyle: 'default',
  waterFill: 'same',
  parkFill: 'same',
  woodFill: 'same',
  sandFill: 'same',
  buildingFill: 'same',
  strokeWidth: 1,
  innerStrokeWidth: 1,
  fillWeight: 1,
  waterDensity: 1,
  parkDensity: 1,
  woodDensity: 1,
  sandDensity: 1,
  buildingDensity: 1,
  labels: true,
  doodles: true,
  mountains: true,
  regions: false,
  poster: true,
  compass: true,
  border: false,
  coords: true,
  labelScale: 1,
  pinScale: 1,
  labelFont: 'Gaegu',
  labelLanguage: 'local',
  inked: true,
  wobblyLabels: true,
  titleFont: 'Gaegu',
  titleLayout: 'bottom',
  coordsFont: 'Gaegu',
  terrain: 'none',
  profile: true,
  kilometres: false,
  ripples: false,
  fields: false,
  blocks: false,
  tilt: 45,
  locator: false,
  credit: true,
  cleanExtras: false,
};

export function layerDensity(settings: SketchSettings, layer: string): number {
  const key = LAYER_FILLS[layer];
  return key ? settings[LAYER_DENSITY[key]] : 1;
}

export function forcedFill(settings: SketchSettings, layer: string): string | null {
  const own = LAYER_FILLS[layer] ? settings[LAYER_FILLS[layer]] : 'same';
  const chosen = own === 'same' ? settings.fillStyle : own;
  return chosen === 'default' ? null : chosen;
}

const FOCUS_COLORS = ['#f2b134', '#e4572e', '#5fae6e', '#4a7fd4', '#c75fb0'];
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function rgb(hex: string): number[] {
  return HEX_COLOR.test(hex) ? [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16)) : [128, 128, 128];
}

export function colorGap(first: string, second: string): number {
  const other = rgb(second);
  return Math.hypot(...rgb(first).map((value, channel) => value - other[channel]));
}

export function vividness(hex: string): number {
  const channels = rgb(hex);
  return Math.max(...channels) - Math.min(...channels);
}

export function lineInk(style: StyleSpec): string {
  return colorGap(style.ink, style.paper) > 100 ? style.ink : mix(style.road.path, style.text ?? style.road.path, 0.5);
}

export function focusColor(style: StyleSpec): string {
  const avoid = [style.ink, style.text ?? style.ink, style.paper, style.water.color, style.water.patternColor ?? style.water.color].map(rgb);
  const score = (hex: string) => Math.min(...avoid.map((color) => Math.hypot(...rgb(hex).map((value, channel) => value - color[channel]))));
  return FOCUS_COLORS.reduce((best, color) => (score(color) > score(best) + 20 ? color : best));
}

export function fade(hex: string, alpha: number): string {
  if (!HEX_COLOR.test(hex)) return hex;
  const [red, green, blue] = rgb(hex);
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

export function isDark(hex: string): boolean {
  const [red, green, blue] = rgb(hex);
  return red * 0.3 + green * 0.59 + blue * 0.11 < 110;
}

export function terrainInk(style: StyleSpec): string {
  if (style.relief) return style.relief;
  const ink = style.text ?? style.ink;
  if (isDark(style.paper) || !HEX_COLOR.test(ink)) return mix(ink, style.paper, 0.35);
  return mix(mix(ink, '#9a5b26', 0.6), style.paper, 0.2);
}

export function patternFill(paint: AreaPaint, forced: string | null, weightScale: number, density = 1): Options {
  const gap = (paint.gap ?? 5) / density;
  const weight = (paint.weight ?? 0.8) * weightScale;
  if (forced) {
    return { fillStyle: forced, hachureGap: gap, fillWeight: weight, zigzagOffset: gap / 2, dashGap: gap / 2, dashOffset: gap / 2 };
  }
  switch (paint.pattern) {
    case 'cross':
      return { fillStyle: 'cross-hatch', hachureGap: gap, fillWeight: weight };
    case 'lines':
      return { fillStyle: 'hachure', hachureGap: gap, fillWeight: weight, hachureAngle: 0 };
    case 'dots':
      return { fillStyle: 'dots', hachureGap: gap, fillWeight: weight };
    case 'waves':
      return { fillStyle: 'zigzag-line', hachureGap: gap, fillWeight: weight, zigzagOffset: gap / 2 };
    case 'scribble':
      return { fillStyle: 'zigzag', hachureGap: gap, fillWeight: weight };
    case 'stitch':
      return { fillStyle: 'dashed', hachureGap: gap, fillWeight: weight, dashOffset: gap * 0.9, dashGap: gap * 0.7 };
    default:
      return { fillStyle: 'hachure', hachureGap: gap, fillWeight: weight };
  }
}
