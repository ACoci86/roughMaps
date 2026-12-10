import rough from 'roughjs';
import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Options } from 'roughjs/bin/core';
import { chosenFamily, textFont } from './labels';
import type { Point } from './sketch';

export type PinIcon = 'pin' | 'heart' | 'star' | 'house' | 'cross';
export type Pin = { lngLat: [number, number]; note: string; color: string; icon: PinIcon };
export type PlacedPin = { point: Point; note: string; color: string; icon: PinIcon };

export const PIN_COLOR = '#e4572e';
export const PIN_ICONS: { id: PinIcon; label: string }[] = [
  { id: 'pin', label: 'Pin' },
  { id: 'heart', label: 'Heart' },
  { id: 'star', label: 'Star' },
  { id: 'house', label: 'House' },
  { id: 'cross', label: 'Cross' },
];

type Box = [number, number, number, number];
type Colors = { paper: string; ink: string };

const HEAD = 9;
const RISE = 24;
const SIZE = 11;
const NOTE_SIZE = 18;
const GAP = 6;

function font(note: string, center: [number, number], chosen: string, scale: number): string {
  return textFont(NOTE_SIZE * scale, true, chosenFamily(note, center, chosen));
}

function headMiddle(pin: PlacedPin, scale: number): number {
  const tipY = pin.point[1];
  if (pin.icon === 'pin') return tipY - RISE * scale;
  if (pin.icon === 'cross') return tipY;
  return tipY - SIZE * scale;
}

export async function loadPinFonts(pins: PlacedPin[], center: [number, number], chosen: string, scale: number): Promise<void> {
  await Promise.all(
    pins
      .filter((pin) => pin.note)
      .map((pin) => document.fonts.load(font(pin.note, center, chosen, scale), pin.note).catch(() => [])),
  );
}

function noteSide(context: CanvasRenderingContext2D, pin: PlacedPin, center: [number, number], width: number, chosen: string, scale: number) {
  context.font = font(pin.note, center, chosen, scale);
  const noteWidth = context.measureText(pin.note).width;
  const [tipX] = pin.point;
  const right = tipX + (SIZE + GAP) * scale + noteWidth < width - 8;
  return { noteWidth, right };
}

export function pinBoxes(
  context: CanvasRenderingContext2D,
  pins: PlacedPin[],
  center: [number, number],
  width: number,
  chosen: string,
  scale: number,
): Box[] {
  return pins.flatMap((pin) => {
    const [tipX, tipY] = pin.point;
    const headY = headMiddle(pin, scale);
    const size = SIZE * scale;
    const boxes: Box[] = [[tipX - size - 3, headY - size - 3, tipX + size + 3, Math.max(tipY, headY + size) + 3]];
    if (pin.note) {
      const { noteWidth, right } = noteSide(context, pin, center, width, chosen, scale);
      const noteLeft = right ? tipX + size + GAP * scale : tipX - size - GAP * scale - noteWidth;
      boxes.push([noteLeft - 2, headY - NOTE_SIZE * scale * 0.6, noteLeft + noteWidth + 2, headY + NOTE_SIZE * scale * 0.6]);
    }
    return boxes;
  });
}

function star(tipX: number, headY: number, size: number): [number, number][] {
  return Array.from({ length: 10 }, (_, corner) => {
    const radius = corner % 2 ? size * 0.5 : size * 1.15;
    const angle = (corner * Math.PI) / 5 - Math.PI / 2;
    return [tipX + Math.cos(angle) * radius, headY + (size / SIZE) + Math.sin(angle) * radius];
  });
}

function drawIcon(roughCanvas: RoughCanvas, pin: PlacedPin, seed: number, colors: Colors, wobble: Options, scale = 1): void {
  const [tipX, tipY] = pin.point;
  const headY = headMiddle(pin, scale);
  const size = SIZE * scale;
  const head = HEAD * scale;
  const fill = pin.color || colors.ink;
  const look = { ...wobble, stroke: colors.ink, strokeWidth: 1.5 * scale, fill, fillStyle: 'solid' };

  if (pin.icon === 'cross') {
    for (const [slant, seedOffset] of [[1, 0], [-1, 1]] as const) {
      const line = [tipX - size * 0.8 * slant, headY - size * 0.8, tipX + size * 0.8 * slant, headY + size * 0.8] as const;
      roughCanvas.line(...line, { ...wobble, seed: seed + seedOffset, stroke: colors.ink, strokeWidth: 7 * scale, disableMultiStroke: true });
      roughCanvas.line(...line, { ...wobble, seed: seed + seedOffset, stroke: fill, strokeWidth: 4 * scale, disableMultiStroke: true });
    }
    return;
  }

  if (pin.icon !== 'heart') roughCanvas.ellipse(tipX, tipY, 12 * scale, 3.5 * scale, { ...wobble, seed, stroke: colors.ink, strokeWidth: scale });

  if (pin.icon === 'pin') {
    const shape =
      `M${tipX} ${tipY} C${tipX - 3 * scale} ${tipY - 8 * scale} ${tipX - head} ${headY + head * 0.9} ${tipX - head} ${headY} ` +
      `A${head} ${head} 0 1 1 ${tipX + head} ${headY} C${tipX + head} ${headY + head * 0.9} ${tipX + 3 * scale} ${tipY - 8 * scale} ${tipX} ${tipY} Z`;
    roughCanvas.path(shape, { ...look, seed: seed + 1 });
    roughCanvas.circle(tipX, headY, head * 0.8, { ...look, seed: seed + 2, strokeWidth: scale, fill: colors.paper });
  } else if (pin.icon === 'heart') {
    const shape =
      `M${tipX} ${headY + size} C${tipX - size * 1.5} ${headY + size * 0.05} ${tipX - size * 1.15} ${headY - size * 1.15} ${tipX} ${headY - size * 0.4} ` +
      `C${tipX + size * 1.15} ${headY - size * 1.15} ${tipX + size * 1.5} ${headY + size * 0.05} ${tipX} ${headY + size} Z`;
    roughCanvas.path(shape, { ...look, seed: seed + 1 });
  } else if (pin.icon === 'star') {
    roughCanvas.polygon(star(tipX, headY, size), { ...look, seed: seed + 1 });
  } else {
    roughCanvas.polygon(
      [
        [tipX - size * 0.85, headY + size],
        [tipX - size * 0.85, headY - size * 0.05],
        [tipX - size * 1.1, headY - size * 0.05],
        [tipX, headY - size],
        [tipX + size * 1.1, headY - size * 0.05],
        [tipX + size * 0.85, headY - size * 0.05],
        [tipX + size * 0.85, headY + size],
      ],
      { ...look, seed: seed + 1 },
    );
    roughCanvas.rectangle(tipX - size * 0.25, headY + size * 0.3, size * 0.5, size * 0.7, { ...look, seed: seed + 2, strokeWidth: scale, fill: colors.paper });
  }
}

export function drawPin(
  context: CanvasRenderingContext2D,
  roughCanvas: RoughCanvas,
  pin: PlacedPin,
  index: number,
  center: [number, number],
  width: number,
  colors: Colors,
  wobble: Options,
  chosen: string,
  scale: number,
): void {
  drawIcon(roughCanvas, pin, 101 + index * 3, colors, wobble, scale);
  if (!pin.note) return;
  const [tipX] = pin.point;
  const { right } = noteSide(context, pin, center, width, chosen, scale);
  context.save();
  context.font = font(pin.note, center, chosen, scale);
  context.textAlign = right ? 'left' : 'right';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = 4 * scale;
  context.strokeStyle = colors.paper;
  context.fillStyle = colors.ink;
  const textX = right ? tipX + (SIZE + GAP) * scale : tipX - (SIZE + GAP) * scale;
  const textY = headMiddle(pin, scale);
  context.strokeText(pin.note, textX, textY);
  context.fillText(pin.note, textX, textY);
  context.restore();
}

export function pinAt(pins: PlacedPin[], [pointX, pointY]: Point, scale: number): number {
  const size = SIZE * scale;
  for (let index = pins.length - 1; index >= 0; index--) {
    const [tipX, tipY] = pins[index].point;
    const headY = headMiddle(pins[index], scale);
    if (Math.abs(pointX - tipX) <= size + 4 && pointY >= headY - size - 4 && pointY <= Math.max(tipY, headY + size) + 4) return index;
  }
  return -1;
}

const ICON_VIEW: Record<PinIcon, string> = {
  pin: '-13 -35 26 39',
  heart: '-16 -24 32 32',
  star: '-15 -26 30 30',
  house: '-15 -24 30 30',
  cross: '-13 -13 26 26',
};

export function pinIconSvg(icon: PinIcon, color: string): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', ICON_VIEW[icon]);
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('pin-icon');
  const draw = rough.svg(svg);
  const keep = (node: SVGGElement) => {
    svg.append(node);
  };
  const roughCanvas = {
    line: (...inputs: Parameters<typeof draw.line>) => keep(draw.line(...inputs)),
    ellipse: (...inputs: Parameters<typeof draw.ellipse>) => keep(draw.ellipse(...inputs)),
    circle: (...inputs: Parameters<typeof draw.circle>) => keep(draw.circle(...inputs)),
    path: (...inputs: Parameters<typeof draw.path>) => keep(draw.path(...inputs)),
    polygon: (...inputs: Parameters<typeof draw.polygon>) => keep(draw.polygon(...inputs)),
    rectangle: (...inputs: Parameters<typeof draw.rectangle>) => keep(draw.rectangle(...inputs)),
  } as unknown as RoughCanvas;
  drawIcon(roughCanvas, { point: [0, 0], note: '', color, icon }, 7, { paper: '#ffffff', ink: '#1c1b19' }, { roughness: 0.9, bowing: 0.8 });
  return svg;
}
