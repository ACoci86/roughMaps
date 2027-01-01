import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Options } from 'roughjs/bin/core';
import { textFont } from './labels';
import type { KilometreMark } from './kilometres';
import type { Point } from './sketch';

export type Route = { points: [number, number][]; color: string; ele?: number[] };
export type PlacedRoute = { points: Point[]; color: string; marks?: KilometreMark[] };

export const ROUTE_COLOR = '#2a6fdb';

type Colors = { paper: string; ink: string };

export function drawRoute(
  roughCanvas: RoughCanvas,
  route: PlacedRoute,
  index: number,
  colors: Colors,
  wobble: Options,
): void {
  const { points, color } = route;
  if (!points.length) return;
  const seed = 301 + index * 5;
  const calm = { ...wobble, roughness: Number(wobble.roughness ?? 1) * 0.6, bowing: 0 };

  if (points.length > 1) {
    const draw = (options: Options) =>
      points.length === 2
        ? roughCanvas.line(points[0][0], points[0][1], points[1][0], points[1][1], options)
        : roughCanvas.curve(points, options);
    draw({ ...calm, seed, stroke: colors.paper, strokeWidth: 7, disableMultiStroke: true });
    draw({ ...calm, seed, stroke: color, strokeWidth: 3.2, strokeLineDash: [10, 7], disableMultiStroke: true });
  }

  const [startX, startY] = points[0];
  roughCanvas.circle(startX, startY, 11, { ...calm, seed: seed + 1, stroke: colors.ink, strokeWidth: 1.4, fill: color, fillStyle: 'solid' });
  if (points.length > 1) {
    const [endX, endY] = points[points.length - 1];
    roughCanvas.circle(endX, endY, 11, { ...calm, seed: seed + 2, stroke: color, strokeWidth: 2.4, fill: colors.paper, fillStyle: 'solid' });
  }
}

export const MARK_REACH = 9.5;

export function drawKilometre(context: CanvasRenderingContext2D, roughCanvas: RoughCanvas, { point: [x, y], label }: KilometreMark, color: string, index: number, colors: Colors, wobble: Options, font: string): void {
  const calm = { ...wobble, roughness: Number(wobble.roughness ?? 1) * 0.6, bowing: 0 };
  roughCanvas.circle(x, y, MARK_REACH * 2 - 1, { ...calm, seed: 701 + index, stroke: color, strokeWidth: 1.5, fill: colors.paper, fillStyle: 'solid' });
  context.save();
  context.font = textFont(label.length > 2 ? 11 : 14, true, font);
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillStyle = colors.ink;
  context.fillText(label, x, y + 0.5);
  context.restore();
}
