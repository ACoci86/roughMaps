import type { Line, Point, Scene, Shape } from './scene';
import { mix } from './settings';

const DEFAULT_BLOCK_HEIGHT = 8;
const MINIMUM_BLOCK_HEIGHT = 3;
const BLOCK_TILT = 0.65;
const BLOCK_KNEE = 30;
const BLOCK_SQUEEZE = 0.45;
const BLOCK_LEAN = 0.35;
const BLOCK_MAXIMUM_LIFT = 110;

export type Raise = (index: number, shape: Shape) => Point;

export function buildingHeight(properties: { [key: string]: unknown } | null | undefined): number {
  const top = Number(properties?.render_height);
  const bottom = Number(properties?.render_min_height);
  const height = (Number.isFinite(top) && top > 0 ? top : DEFAULT_BLOCK_HEIGHT) - (Number.isFinite(bottom) && bottom > 0 ? bottom : 0);
  return Math.max(MINIMUM_BLOCK_HEIGHT, height);
}

export function blockLift(scene: Scene): Raise {
  const { width, height } = scene;
  const heights = scene.buildingHeights;
  const metres = (40075016.686 * Math.cos((scene.center[1] * Math.PI) / 180)) / (512 * 2 ** scene.zoom);
  const tilt = ((scene.pitch ?? 0) * Math.PI) / 180;
  const focal = height / 2 / Math.tan(((scene.fov ?? 36.87) * Math.PI) / 360);
  const nadir: Point = [width / 2, height / 2 + focal * Math.tan(tilt)];
  const camera = focal * Math.cos(tilt) * metres;
  return (index, shape) => {
    const real = heights?.[index] ?? 0;
    const shown = real <= BLOCK_KNEE ? real : BLOCK_KNEE + (real - BLOCK_KNEE) * BLOCK_SQUEEZE;
    if (tilt < 0.01) {
      const rise = Math.min(BLOCK_MAXIMUM_LIFT, (shown / metres) * BLOCK_TILT);
      return [rise * BLOCK_LEAN, -rise];
    }
    const points = shape[0]?.points ?? [];
    const [centerX, centerY] = points.reduce<Point>((sum, [pointX, pointY]) => [sum[0] + pointX / points.length, sum[1] + pointY / points.length], [0, 0]);
    const grow = camera / (camera - Math.min(shown, camera * 0.6)) - 1;
    const lift: Point = [(centerX - nadir[0]) * grow, (centerY - nadir[1]) * grow];
    const size = Math.hypot(lift[0], lift[1]);
    return size > BLOCK_MAXIMUM_LIFT ? [(lift[0] * BLOCK_MAXIMUM_LIFT) / size, (lift[1] * BLOCK_MAXIMUM_LIFT) / size] : lift;
  };
}

export function lowestY(shape: Shape): number {
  let lowest = -Infinity;
  for (const [, pointY] of shape[0]?.points ?? []) if (pointY > lowest) lowest = pointY;
  return lowest;
}

export function turning(points: Point[]): number {
  const count = points.length;
  let turn = 0;
  for (let index = 0; index < count; index++) {
    const [pointX, pointY] = points[index];
    const [nextX, nextY] = points[index + 1 === count ? 0 : index + 1];
    turn += pointX * nextY - nextX * pointY;
  }
  return turn;
}

function wallQuads(points: Point[], [liftX, liftY]: Point): { front: Point[][]; side: Point[][] } {
  const front: Point[][] = [];
  const side: Point[][] = [];
  const count = points.length;
  const sign = turning(points) > 0 ? 1 : -1;
  for (let index = 0; index < count; index++) {
    const start = points[index];
    const end = points[(index + 1) % count];
    const deltaX = end[0] - start[0];
    const deltaY = end[1] - start[1];
    const length = Math.hypot(deltaX, deltaY);
    if (length < 0.01) continue;
    const normalX = (sign * deltaY) / length;
    const normalY = (-sign * deltaX) / length;
    if (normalX * liftX + normalY * liftY >= 0) continue;
    const quad: Point[] = [start, end, [end[0] + liftX, end[1] + liftY], [start[0] + liftX, start[1] + liftY]];
    (normalY > 0.7 ? front : side).push(quad);
  }
  return { front, side };
}

export function wallShapes(ring: Line, lift: Point, key: number): [Shape, Shape] {
  const { front, side } = wallQuads(ring.points, lift);
  const lines = (quads: Point[][]): Shape => quads.map((points) => ({ points, closed: true, key }));
  return [lines(front), lines(side)];
}

export function drawSmallBlock(context: CanvasRenderingContext2D, ink: string, points: Point[], lift: Point, fill: string, pen: number): void {
  const ring = (corners: Point[]) => {
    context.moveTo(corners[0][0], corners[0][1]);
    for (let cornerIndex = 1; cornerIndex < corners.length; cornerIndex++) context.lineTo(corners[cornerIndex][0], corners[cornerIndex][1]);
    context.closePath();
  };
  const { front, side } = wallQuads(points, lift);
  context.save();
  context.lineJoin = 'round';
  context.strokeStyle = ink;
  context.lineWidth = pen;
  for (const [walls, shade] of [
    [side, 0.42],
    [front, 0.22],
  ] as const) {
    if (!walls.length) continue;
    context.beginPath();
    walls.forEach(ring);
    context.fillStyle = mix(fill, ink, shade);
    context.fill();
    if (pen > 0) context.stroke();
  }
  context.beginPath();
  ring(points.map(([pointX, pointY]): Point => [pointX + lift[0], pointY + lift[1]]));
  context.fillStyle = fill;
  context.fill();
  if (pen > 0) context.stroke();
  context.restore();
}
