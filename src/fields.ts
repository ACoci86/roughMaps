import type { Point } from './sketch';
import { outlines, smoothLine } from './terrain';
import { insideRing, ringArea } from './shapes';

type Line = { points: Point[]; closed: boolean; key?: number };
type Shape = Line[];

const CELL = 2;
const LARGE_FIELD_SHARE = 0.015;
const CUT_WIDTH = 3;
const MINIMUM_PIECE_AREA = 60;
const KEY_GRID = 40;

export type FieldView = { width: number; height: number; zoom: number; bearing: number; center: [number, number] };

function keyMaker({ width, height, zoom, bearing, center }: FieldView): (point: Point) => number {
  const world = 512 * 2 ** zoom;
  const latitudeRadians = (center[1] * Math.PI) / 180;
  const centerX = ((center[0] + 180) / 360) * world;
  const centerY = ((1 - Math.log(Math.tan(latitudeRadians) + 1 / Math.cos(latitudeRadians)) / Math.PI) / 2) * world;
  const turn = (bearing * Math.PI) / 180;
  const cosine = Math.cos(turn);
  const sine = Math.sin(turn);
  return ([pointX, pointY]) => {
    const offsetX = pointX - width / 2;
    const offsetY = pointY - height / 2;
    const cellX = Math.round((centerX + offsetX * cosine - offsetY * sine) / KEY_GRID);
    const cellY = Math.round((centerY + offsetX * sine + offsetY * cosine) / KEY_GRID);
    return ((Math.imul(cellX, 73856093) ^ Math.imul(cellY, 19349663)) >>> 0) % 1000003;
  };
}

export function splitFields(fields: Shape[], cuts: Point[][], view: FieldView): Shape[] {
  const { width, height } = view;
  const limit = width * height * LARGE_FIELD_SHARE;
  const big = fields.filter((shape) => ringArea(shape[0]?.points ?? []) > limit);
  if (!big.length) return fields;
  const kept = fields.filter((shape) => !big.includes(shape));

  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.scale(1 / CELL, 1 / CELL);
  context.fillStyle = '#000';
  for (const shape of big) {
    context.beginPath();
    for (const { points } of shape) {
      context.moveTo(points[0][0], points[0][1]);
      for (let pointIndex = 1; pointIndex < points.length; pointIndex++) context.lineTo(points[pointIndex][0], points[pointIndex][1]);
      context.closePath();
    }
    context.fill('evenodd');
  }
  context.globalCompositeOperation = 'destination-out';
  context.lineWidth = CUT_WIDTH;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  for (const line of cuts) {
    if (line.length < 2) continue;
    context.moveTo(line[0][0], line[0][1]);
    for (let pointIndex = 1; pointIndex < line.length; pointIndex++) context.lineTo(line[pointIndex][0], line[pointIndex][1]);
  }
  context.stroke();

  const alpha = context.getImageData(0, 0, columns, rows).data;
  const wide = columns + 2;
  const values = new Float32Array(wide * (rows + 2));
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) values[(row + 1) * wide + column + 1] = alpha[(row * columns + column) * 4 + 3] / 255;
  }
  const rings = outlines(values, wide, rows + 2, 0.5)
    .map((ring) => smoothLine(ring.map(([gridX, gridY]): Point => [gridX * CELL, gridY * CELL]), true))
    .filter((ring): ring is Point[] => ring !== null && ring.length >= 3)
    .map((points) => ({ points, area: ringArea(points) }))
    .filter((ring) => ring.area >= MINIMUM_PIECE_AREA)
    .sort((first, second) => second.area - first.area);

  const keyOf = keyMaker(view);
  const pieces: { outer: Point[]; holes: Point[][] }[] = [];
  for (const ring of rings) {
    const around = pieces.filter((piece) => insideRing(ring.points[0], piece.outer));
    const owner = around[around.length - 1];
    if (owner && around.length % 2 === 1) owner.holes.push(ring.points);
    else pieces.push({ outer: ring.points, holes: [] });
  }
  return [
    ...kept,
    ...pieces.map(({ outer, holes }): Shape => {
      const middle = outer.reduce((sum, [pointX, pointY]): Point => [sum[0] + pointX / outer.length, sum[1] + pointY / outer.length], [0, 0]);
      return [{ points: outer, closed: true, key: keyOf(middle) }, ...holes.map((points) => ({ points, closed: true }))];
    }),
  ];
}
