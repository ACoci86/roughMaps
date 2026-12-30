import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Options } from 'roughjs/bin/core';
import type { Rect } from './poster';

export type Box = [number, number, number, number];
export type Colors = { paper: string; ink: string };

const EARTH_CIRCUMFERENCE = 40075016.686;
const MARGIN = 22;
const BOX_MARGIN = 14;
const BOX_GAP = 8;
const TOWN_REACH = 4;
const COVER_ROOM = 8;

export function groundScale(latitude: number, zoom: number): number {
  return (EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
}

export function compassRadius(width: number, height: number): number {
  const side = Math.min(width, height);
  return Math.round(Math.min(38, Math.max(Math.min(18, side * 0.07), side * 0.04)));
}

function compassCenter(area: Rect, radius: number, bearing = 0): [number, number] {
  const side = bearing ? 18 : 0;
  return [area.right - MARGIN - radius - side, area.top + MARGIN + radius + 16];
}

function scaleLength(zoom: number, latitude: number, maximumPixels: number): { pixels: number; label: string } {
  const metresPerPixel = groundScale(latitude, zoom);
  const target = metresPerPixel * maximumPixels;
  const power = 10 ** Math.floor(Math.log10(target));
  const step = [5, 2, 1].find((factor) => factor * power <= target) ?? 1;
  const metres = step * power;
  return { pixels: metres / metresPerPixel, label: metres >= 1000 ? `${metres / 1000} km` : `${metres} m` };
}

export function furnitureBoxes(width: number, height: number, area: Rect, bearing = 0): Box[] {
  const radius = compassRadius(width, height);
  const [centerX, centerY] = compassCenter(area, radius, bearing);
  const left = area.left + MARGIN;
  const reach = bearing ? radius + 22 : radius + 4;
  return [
    [centerX - reach, centerY - radius - 22, centerX + reach, centerY + reach],
    [left - 6, area.bottom - MARGIN - 34, left + (area.right - area.left) * 0.24, area.bottom - MARGIN + 8],
  ];
}

const overlaps = (first: Box, second: Box) => first[0] < second[2] && first[2] > second[0] && first[1] < second[3] && first[3] > second[1];

export function townsUnder(towns: { name: string; point: [number, number] }[], boxes: Box[]): Set<string> {
  const hidden = ([x, y]: [number, number]) => boxes.some(([left, top, right, bottom]) => x > left - TOWN_REACH && x < right + TOWN_REACH && y > top - TOWN_REACH && y < bottom + TOWN_REACH);
  return new Set(towns.filter(({ point }) => hidden(point)).map(({ name }) => name));
}

export function clearestBox(usual: Box, area: Rect, taken: Box[], busy: [number, number][]): Box {
  const [wide, tall] = [usual[2] - usual[0], usual[3] - usual[1]];
  const covered = ([left, top, right, bottom]: Box) => busy.filter(([x, y]) => x > left - COVER_ROOM && x < right + COVER_ROOM && y > top - COVER_ROOM && y < bottom + COVER_ROOM).length;
  const corners = [area.left + BOX_MARGIN, area.right - BOX_MARGIN - wide].flatMap((left) =>
    [1, -1].flatMap((step): Box[] => {
      let top = step > 0 ? area.top + BOX_MARGIN : area.bottom - BOX_MARGIN - tall;
      for (let tries = 0; tries <= taken.length; tries++) {
        const box: Box = [left, top, left + wide, top + tall];
        const blocker = taken.find((other) => overlaps(box, other));
        if (!blocker) return top >= area.top && top + tall <= area.bottom ? [box] : [];
        top = step > 0 ? blocker[3] + BOX_GAP : blocker[1] - BOX_GAP - tall;
      }
      return [];
    }),
  );
  return corners.reduce((best, box) => (covered(box) < covered(best) ? box : best), usual);
}

export function drawCompass(
  context: CanvasRenderingContext2D,
  roughCanvas: RoughCanvas,
  width: number,
  height: number,
  area: Rect,
  colors: Colors,
  wobble: Options,
  bearing: number,
  family: string,
): void {
  const radius = compassRadius(width, height);
  const [centerX, centerY] = compassCenter(area, radius, bearing);
  const turn = (-bearing * Math.PI) / 180;
  const [cosine, sine] = [Math.cos(turn), Math.sin(turn)];
  const at = (offsetX: number, offsetY: number): [number, number] => [centerX + offsetX * cosine - offsetY * sine, centerY + offsetX * sine + offsetY * cosine];
  const line = { ...wobble, stroke: colors.ink, strokeWidth: 1.4 };
  roughCanvas.circle(centerX, centerY, radius * 2, { ...line, seed: 21, fill: colors.paper, fillStyle: 'solid' });
  roughCanvas.circle(centerX, centerY, radius * 1.55, { ...line, seed: 22, strokeWidth: 0.8 });

  for (const angle of [0, 90, 180, 270]) {
    const radians = (angle * Math.PI) / 180;
    const [directionX, directionY] = [Math.sin(radians), -Math.cos(radians)];
    roughCanvas.line(...at(directionX * radius * 0.78, directionY * radius * 0.78), ...at(directionX * radius, directionY * radius), { ...line, seed: 23 + angle });
  }

  const tip = radius * 0.82;
  const side = radius * 0.24;
  const solid = { ...line, fill: colors.ink, fillStyle: 'solid' };
  roughCanvas.polygon([at(0, -tip), at(-side, 0), at(0, 0)], { ...solid, seed: 31 });
  roughCanvas.polygon([at(0, -tip), at(side, 0), at(0, 0)], { ...line, seed: 32 });
  roughCanvas.polygon([at(0, tip), at(side, 0), at(0, 0)], { ...solid, seed: 33 });
  roughCanvas.polygon([at(0, tip), at(-side, 0), at(0, 0)], { ...line, seed: 34 });

  context.save();
  context.font = `700 ${Math.round(radius * 0.6 + 6)}px "${family}", "Gaegu", sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.lineJoin = 'round';
  context.lineWidth = 7;
  context.strokeStyle = colors.paper;
  context.fillStyle = colors.ink;
  const [northX, northY] = at(0, -radius - Math.round(radius * 0.3 + 3) - 3);
  context.strokeText('N', northX, northY);
  context.fillText('N', northX, northY);
  context.restore();
}

export function drawScaleBar(
  context: CanvasRenderingContext2D,
  roughCanvas: RoughCanvas,
  area: Rect,
  zoom: number,
  latitude: number,
  colors: Colors,
  wobble: Options,
  family: string,
): void {
  const { pixels, label } = scaleLength(zoom, latitude, (area.right - area.left) * 0.22);
  const left = area.left + MARGIN;
  const top = area.bottom - MARGIN - 8;
  const barHeight = 7;
  const parts = 4;
  const piece = pixels / parts;
  const line = { ...wobble, roughness: Number(wobble.roughness ?? 1) * 0.6, stroke: colors.ink, strokeWidth: 1.2 };

  for (let pieceIndex = 0; pieceIndex < parts; pieceIndex++) {
    roughCanvas.rectangle(left + pieceIndex * piece, top, piece, barHeight, {
      ...line,
      seed: 41 + pieceIndex,
      fill: pieceIndex % 2 ? colors.paper : colors.ink,
      fillStyle: 'solid',
    });
  }

  context.save();
  context.font = `700 16px "${family}", "Gaegu", sans-serif`;
  context.textBaseline = 'bottom';
  context.lineJoin = 'round';
  context.lineWidth = 6;
  context.strokeStyle = colors.paper;
  context.fillStyle = colors.ink;
  for (const [text, at, align] of [
    ['0', left, 'center'],
    [label, left + pixels, 'center'],
  ] as const) {
    context.textAlign = align;
    context.strokeText(text, at, top - 3);
    const wide = context.measureText(text).width;
    context.save();
    context.fillStyle = colors.paper;
    context.fillRect(at - wide / 2, top - 18, wide, 10);
    context.restore();
    context.fillText(text, at, top - 3);
  }
  context.restore();
}
