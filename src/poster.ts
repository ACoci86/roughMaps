import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Options } from 'roughjs/bin/core';
import { chosenFamily } from './labels';
import { HERSHEY_FONTS, HERSHEY_NOTES } from './hershey';

export type PosterColors = { paper: string; ink: string };
export type TitleLayout = 'bottom' | 'top' | 'corner' | 'corner_right';
export type Rect = { left: number; top: number; right: number; bottom: number };
type Box = [number, number, number, number];

export const TITLE_FONTS = ['Gaegu', 'Kalam', 'Patrick Hand', 'Pangolin', 'Itim', 'Arima', 'Arimo', 'Tinos', 'Montserrat', 'Roboto', 'Open Sans', 'Lato', 'Playfair Display', 'Merriweather', 'Stardos Stencil', ...HERSHEY_FONTS];
export const TITLE_FONT_NOTES: Record<string, string> = {
  Gaegu: 'Soft, friendly handwriting',
  Kalam: 'Quick pen handwriting',
  'Patrick Hand': 'Neat, upright print',
  Pangolin: 'Round, playful letters',
  Itim: 'Clean, rounded letters',
  Arima: 'Classic serif, like old maps',
  Arimo: 'Plain and clear, like Arial',
  Tinos: 'Book serif, like Times New Roman',
  Montserrat: 'Modern geometric sans',
  Roboto: 'Neat, everyday sans',
  'Open Sans': 'Friendly, open sans',
  Lato: 'Warm, rounded sans',
  'Playfair Display': 'Elegant, high-contrast serif',
  Merriweather: 'Sturdy book serif',
  'Stardos Stencil': 'Army stencil lettering',
  ...HERSHEY_NOTES,
};

export const TITLE_LAYOUTS: { id: TitleLayout; label: string; note: string }[] = [
  { id: 'bottom', label: 'Bottom strip', note: 'A band under the map' },
  { id: 'top', label: 'Top strip', note: 'A band above the map' },
  { id: 'corner_right', label: 'Right corner label', note: 'A small box in the bottom-right corner' },
  { id: 'corner', label: 'Corner label', note: 'A small box in the top-left corner' },
];

export function layoutIcon(layout: TitleLayout): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 28 20');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('layout-icon');
  const rectangle = (left: number, top: number, width: number, height: number, kind: string) => {
    const element = document.createElementNS(namespace, 'rect');
    for (const [key, value] of Object.entries({ x: left, y: top, width, height, rx: 1 })) element.setAttribute(key, String(value));
    element.classList.add(kind);
    svg.append(element);
  };
  rectangle(0.75, 0.75, 26.5, 18.5, 'sheet');
  if (layout === 'bottom') rectangle(2.5, 13.5, 23, 4, 'band');
  else if (layout === 'top') rectangle(2.5, 2.5, 23, 4, 'band');
  else if (layout === 'corner_right') rectangle(12, 13.5, 23, 4, 'band');
  else rectangle(2.5, 2.5, 11, 4.5, 'band');
  return svg;
}

export type PosterOptions = {
  title: string;
  layout: TitleLayout;
  font: string;
  border: boolean;
  coordsFont?: string;
};

export type PosterLayout = {
  inner: Rect;
  map: Rect;
  title: Rect | null;
  band: Rect | null;
  reserved: Box[];
};

export function formatCoordinates([longitude, latitude]: [number, number]): string {
  const northSouth = latitude >= 0 ? 'N' : 'S';
  const eastWest = longitude >= 0 ? 'E' : 'W';
  return `${Math.abs(latitude).toFixed(4)}° ${northSouth}   ${Math.abs(longitude).toFixed(4)}° ${eastWest}`;
}

function bandHeight(height: number): number {
  return Math.round(Math.min(220, Math.max(Math.min(80, height * 0.28), height * 0.15)));
}

export function borderWidth(width: number, height: number): number {
  return Math.round(Math.max(14, Math.min(width, height) * 0.035));
}

export function posterLayout(width: number, height: number, border: boolean, title: PosterOptions | null): PosterLayout {
  const margin = border ? borderWidth(width, height) : 0;
  const inner: Rect = { left: margin, top: margin, right: width - margin, bottom: height - margin };
  const reserved: Box[] = margin
    ? [
        [0, 0, width, margin],
        [0, height - margin, width, height],
        [0, 0, margin, height],
        [width - margin, 0, width, height],
      ]
    : [];
  const map = { ...inner };
  if (!title) return { inner, map, title: null, band: null, reserved };

  const innerHeight = inner.bottom - inner.top;
  const innerWidth = inner.right - inner.left;
  const band = bandHeight(innerHeight);
  const inset = Math.max(10, band * 0.12);
  let box: Rect;
  let paper: Rect | null = null;

  if (title.layout === 'top') {
    box = { left: inner.left + inset, top: inner.top + inset, right: inner.right - inset, bottom: inner.top + band };
    paper = { left: inner.left, top: inner.top, right: inner.right, bottom: inner.top + band + inset * 0.5 };
    map.top = inner.top + band;
  } else if (title.layout === 'corner') {
    const boxWidth = Math.min(innerWidth * 0.55, Math.max(220, innerWidth * 0.36));
    const boxHeight = band * 0.85;
    const left = inner.left + inset * 1.5;
    const top = inner.top + inset * 1.5;
    box = { left, top, right: left + boxWidth, bottom: top + boxHeight };
  } else if (title.layout === 'corner_right') {
    const boxWidth = Math.min(innerWidth * 0.55, Math.max(220, innerWidth * 0.36));
    const boxHeight = band * 0.85;
    const left = inner.right - boxWidth - inset * 1.5;
    const top = inner.bottom - boxHeight - inset * 1.5;
    box = { left, top, right: left + boxWidth, bottom: top + boxHeight };
  } else {
    box = { left: inner.left + inset, top: inner.bottom - band, right: inner.right - inset, bottom: inner.bottom - inset };
    paper = { left: inner.left, top: inner.bottom - band - inset * 0.5, right: inner.right, bottom: inner.bottom };
    map.bottom = inner.bottom - band;
  }
  const keep = paper ?? box;
  reserved.push([keep.left - 4, keep.top - 4, keep.right + 4, keep.bottom + 4]);
  return { inner, map, title: box, band: paper, reserved };
}

function titleText(title: string): string {
  return /^[\p{Script=Latin}\s\p{P}\p{N}\p{S}]+$/u.test(title) ? title.toUpperCase() : title;
}

export async function loadTitleFont(options: PosterOptions, center: [number, number]): Promise<void> {
  const family = chosenFamily(options.title, center, options.font);
  const text = titleText(options.title);
  await Promise.all([
    document.fonts.load(`700 40px "${family}"`, text).catch(() => []),
    document.fonts.load(`400 40px "${family}"`, text).catch(() => []),
    document.fonts.load(`400 20px "${options.coordsFont ?? 'Gaegu'}"`, '0123456789.° NSEW').catch(() => []),
  ]);
}

function setTitleFont(context: CanvasRenderingContext2D, family: string, size: number): void {
  context.font = `700 ${size}px "${family}", "Gaegu", sans-serif`;
  if ('letterSpacing' in context) context.letterSpacing = `${Math.round(size * 0.08)}px`;
}

function fitFont(context: CanvasRenderingContext2D, text: string, family: string, start: number, maximumWidth: number): number {
  let size = Math.round(start);
  setTitleFont(context, family, size);
  while (size > 6 && context.measureText(text).width > maximumWidth) {
    size -= 2;
    setTitleFont(context, family, size);
  }
  return size;
}

export function drawBorder(
  context: CanvasRenderingContext2D,
  roughCanvas: RoughCanvas,
  width: number,
  height: number,
  layout: PosterLayout,
  colors: PosterColors,
  wobble: Options,
): void {
  const margin = layout.inner.left;
  if (!margin) return;
  context.save();
  context.fillStyle = colors.paper;
  context.fillRect(0, 0, width, margin);
  context.fillRect(0, height - margin, width, margin);
  context.fillRect(0, 0, margin, height);
  context.fillRect(width - margin, 0, margin, height);
  context.restore();
  roughCanvas.rectangle(margin, margin, width - margin * 2, height - margin * 2, { ...wobble, seed: 51, stroke: colors.ink, strokeWidth: 1.6 });
  roughCanvas.rectangle(margin * 0.45, margin * 0.45, width - margin * 0.9, height - margin * 0.9, {
    ...wobble,
    seed: 52,
    stroke: colors.ink,
    strokeWidth: 1,
  });
}

export function drawPosterTitle(
  context: CanvasRenderingContext2D,
  roughCanvas: RoughCanvas,
  options: PosterOptions,
  center: [number, number],
  layout: PosterLayout,
  colors: PosterColors,
  wobble: Options,
  showCoordinates = true,
): void {
  const box = layout.title;
  if (!box) return;
  const boxWidth = box.right - box.left;
  const boxHeight = box.bottom - box.top;

  if (layout.band) {
    const band = layout.band;
    context.save();
    context.fillStyle = colors.paper;
    context.fillRect(band.left, band.top, band.right - band.left, band.bottom - band.top);
    context.restore();
  }

  roughCanvas.rectangle(box.left, box.top, boxWidth, boxHeight, {
    ...wobble,
    seed: 7,
    stroke: colors.ink,
    strokeWidth: 2,
    fill: colors.paper,
    fillStyle: 'solid',
  });

  const family = chosenFamily(options.title, center, options.font);
  const name = titleText(options.title);
  const centerX = (box.left + box.right) / 2;
  const nameY = box.top + boxHeight * (showCoordinates ? 0.56 : 0.64);

  context.save();
  const nameSize = fitFont(context, name, family, boxHeight * 0.46, boxWidth * 0.86);
  context.fillStyle = colors.ink;
  context.textAlign = 'center';
  context.textBaseline = 'alphabetic';
  context.fillText(name, centerX, nameY);
  const nameWidth = Math.min(context.measureText(name).width, boxWidth * 0.86);
  if ('letterSpacing' in context) context.letterSpacing = '0px';

  const lineY = nameY + nameSize * 0.22;
  roughCanvas.line(centerX - nameWidth / 2, lineY, centerX + nameWidth / 2, lineY, {
    ...wobble,
    seed: 11,
    stroke: colors.ink,
    strokeWidth: 1.5,
  });

  if (!showCoordinates) {
    context.restore();
    return;
  }
  const coordinatesText = formatCoordinates(center);
  const coordinatesFamily = options.coordsFont ?? 'Gaegu';
  let coordinatesSize = Math.max(Math.min(11, boxHeight * 0.2), Math.round(boxHeight * 0.16));
  context.font = `400 ${coordinatesSize}px "${coordinatesFamily}", "Gaegu", sans-serif`;
  while (coordinatesSize > 5 && context.measureText(coordinatesText).width > boxWidth * 0.9) {
    coordinatesSize -= 1;
    context.font = `400 ${coordinatesSize}px "${coordinatesFamily}", "Gaegu", sans-serif`;
  }
  context.fillText(coordinatesText, centerX, Math.min(lineY + coordinatesSize * 1.25, box.bottom - 4));
  context.restore();
}
