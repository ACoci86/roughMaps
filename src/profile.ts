import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Options } from 'roughjs/bin/core';
import type { Rect } from './poster';
import { formatHeight } from './labels';

export type Profile = { at: number[]; ele: number[]; color: string };
type Box = [number, number, number, number];
type Colors = { paper: string; ink: string };

const EARTH_RADIUS = 6371008.8;
const MAXIMUM_SAMPLES = 600;
const CLIMB_STEP = 8;

function metres([startLongitude, startLatitude]: [number, number], [endLongitude, endLatitude]: [number, number]): number {
  const toRadians = Math.PI / 180;
  const latitudeChange = (endLatitude - startLatitude) * toRadians;
  const longitudeChange = (endLongitude - startLongitude) * toRadians;
  const haversine = Math.sin(latitudeChange / 2) ** 2 + Math.cos(startLatitude * toRadians) * Math.cos(endLatitude * toRadians) * Math.sin(longitudeChange / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(haversine)));
}

export function distances(points: [number, number][]): number[] {
  const along = [0];
  for (let index = 1; index < points.length; index++) along.push(along[index - 1] + metres(points[index - 1], points[index]));
  return along;
}

export function densify(points: [number, number][]): [number, number][] {
  const along = distances(points);
  const total = along[along.length - 1];
  if (!total) return points;
  const step = Math.max(100, total / MAXIMUM_SAMPLES);
  const output: [number, number][] = [points[0]];
  for (let index = 1; index < points.length; index++) {
    const span = along[index] - along[index - 1];
    const pieces = Math.max(1, Math.ceil(span / step));
    const [fromLongitude, fromLatitude] = points[index - 1];
    const [toLongitude, toLatitude] = points[index];
    for (let piece = 1; piece <= pieces; piece++) output.push([fromLongitude + ((toLongitude - fromLongitude) * piece) / pieces, fromLatitude + ((toLatitude - fromLatitude) * piece) / pieces]);
  }
  return output;
}

function climb(elevations: number[]): number {
  let gain = 0;
  let base = elevations[0];
  for (const height of elevations) {
    if (height - base > CLIMB_STEP) {
      gain += height - base;
      base = height;
    } else if (base - height > CLIMB_STEP) {
      base = height;
    }
  }
  return Math.round(gain);
}

function distanceText(distance: number): string {
  const kilometres = distance / 1000;
  return kilometres < 10 ? `${kilometres.toFixed(1)} km` : `${Math.round(kilometres).toLocaleString('en-US')} km`;
}

export function profileBox(area: Rect, compass: boolean): Box {
  const width = Math.min(340, Math.max(170, (area.right - area.left) * 0.3));
  const height = Math.min(110, Math.max(66, width * 0.34));
  const left = area.left + 14;
  const bottom = area.bottom - (compass ? 56 : 14);
  return [left, bottom - height, left + width, bottom];
}

export function drawProfile(
  context: CanvasRenderingContext2D,
  roughCanvas: RoughCanvas,
  profile: Profile,
  [boxLeft, boxTop, boxRight, boxBottom]: Box,
  colors: Colors,
  wobble: Options,
  family: string,
): void {
  const { at: along, ele: elevations, color } = profile;
  const total = along[along.length - 1];
  if (!total || elevations.length < 2) return;
  roughCanvas.rectangle(boxLeft, boxTop, boxRight - boxLeft, boxBottom - boxTop, { ...wobble, seed: 61, stroke: colors.ink, strokeWidth: 1.2, fill: colors.paper, fillStyle: 'solid' });

  const padding = 8;
  const summit = Math.max(...elevations);
  const lowest = Math.min(...elevations);
  const note = `${distanceText(total)}  ·  +${formatHeight(climb(elevations))}  ·  top ${formatHeight(summit)}`;
  context.save();
  let size = 11;
  context.font = `${size}px "${family}", "Gaegu", sans-serif`;
  const room = boxRight - boxLeft - padding * 2;
  const textWidth = context.measureText(note).width;
  if (textWidth > room) {
    size = Math.max(8, (size * room) / textWidth);
    context.font = `${size}px "${family}", "Gaegu", sans-serif`;
  }
  context.fillStyle = colors.ink;
  context.textAlign = 'left';
  context.textBaseline = 'middle';
  context.fillText(note, boxLeft + padding, boxTop + padding + size * 0.5);
  context.restore();

  const chartLeft = boxLeft + padding;
  const chartRight = boxRight - padding;
  const chartTop = boxTop + padding + size + 8;
  const chartBottom = boxBottom - padding;
  const span = Math.max(summit - lowest, 40);
  const floor = lowest - span * 0.12;
  const ceiling = summit + span * 0.06;
  const stride = Math.max(1, Math.ceil(elevations.length / 140));
  const points: [number, number][] = [];
  let peak: [number, number] = [chartLeft, chartBottom];
  for (let index = 0; index < elevations.length; index += stride) {
    const pointX = chartLeft + ((chartRight - chartLeft) * along[index]) / total;
    const pointY = chartBottom - ((chartBottom - chartTop) * (elevations[index] - floor)) / (ceiling - floor);
    points.push([pointX, pointY]);
  }
  const last = elevations.length - 1;
  if ((last % stride) !== 0) points.push([chartRight, chartBottom - ((chartBottom - chartTop) * (elevations[last] - floor)) / (ceiling - floor)]);
  const summitIndex = elevations.indexOf(summit);
  peak = [chartLeft + ((chartRight - chartLeft) * along[summitIndex]) / total, chartBottom - ((chartBottom - chartTop) * (summit - floor)) / (ceiling - floor)];

  roughCanvas.polygon([...points, [chartRight, chartBottom], [chartLeft, chartBottom]], {
    ...wobble,
    seed: 62,
    stroke: 'none',
    fill: color,
    fillStyle: 'hachure',
    hachureGap: 3,
    fillWeight: 0.7,
    hachureAngle: -41,
  });
  roughCanvas.linearPath(points, { ...wobble, seed: 63, stroke: color, strokeWidth: 1.8 });
  roughCanvas.line(chartLeft, chartBottom, chartRight, chartBottom, { ...wobble, seed: 64, stroke: colors.ink, strokeWidth: 1 });
  const [peakX, peakY] = peak;
  roughCanvas.polygon(
    [
      [peakX, peakY - 9],
      [peakX + 4.5, peakY - 2],
      [peakX - 4.5, peakY - 2],
    ],
    { ...wobble, seed: 65, stroke: colors.ink, strokeWidth: 1, fill: colors.ink, fillStyle: 'solid' },
  );
}
