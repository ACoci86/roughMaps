import type { Line, Point, Scene, Shape } from './scene';
import { mix } from './settings';

const DEFAULT_BLOCK_HEIGHT = 8;
const MIN_BLOCK_HEIGHT = 3;
const BLOCK_TILT = 0.65;
const BLOCK_KNEE = 30;
const BLOCK_SQUEEZE = 0.45;
const BLOCK_LEAN = 0.35;
const BLOCK_MAX = 110;

export type Raise = (i: number, shape: Shape) => Point;

export function buildingHeight(properties: { [key: string]: unknown } | null | undefined): number {
  const top = Number(properties?.render_height);
  const bottom = Number(properties?.render_min_height);
  const height = (Number.isFinite(top) && top > 0 ? top : DEFAULT_BLOCK_HEIGHT) - (Number.isFinite(bottom) && bottom > 0 ? bottom : 0);
  return Math.max(MIN_BLOCK_HEIGHT, height);
}

export function blockLift(scene: Scene): Raise {
  const { width, height } = scene;
  const heights = scene.buildingHeights;
  const metres = (40075016.686 * Math.cos((scene.center[1] * Math.PI) / 180)) / (512 * 2 ** scene.zoom);
  const tilt = ((scene.pitch ?? 0) * Math.PI) / 180;
  const focal = height / 2 / Math.tan(((scene.fov ?? 36.87) * Math.PI) / 360);
  const nadir: Point = [width / 2, height / 2 + focal * Math.tan(tilt)];
  const camera = focal * Math.cos(tilt) * metres;
  return (i, shape) => {
    const real = heights?.[i] ?? 0;
    const shown = real <= BLOCK_KNEE ? real : BLOCK_KNEE + (real - BLOCK_KNEE) * BLOCK_SQUEEZE;
    if (tilt < 0.01) {
      const h = Math.min(BLOCK_MAX, (shown / metres) * BLOCK_TILT);
      return [h * BLOCK_LEAN, -h];
    }
    const points = shape[0]?.points ?? [];
    const [bx, by] = points.reduce<Point>((sum, [x, y]) => [sum[0] + x / points.length, sum[1] + y / points.length], [0, 0]);
    const grow = camera / (camera - Math.min(shown, camera * 0.6)) - 1;
    const lift: Point = [(bx - nadir[0]) * grow, (by - nadir[1]) * grow];
    const size = Math.hypot(lift[0], lift[1]);
    return size > BLOCK_MAX ? [(lift[0] * BLOCK_MAX) / size, (lift[1] * BLOCK_MAX) / size] : lift;
  };
}

export function lowestY(shape: Shape): number {
  let most = -Infinity;
  for (const [, y] of shape[0]?.points ?? []) if (y > most) most = y;
  return most;
}

export function turning(points: Point[]): number {
  const n = points.length;
  let turn = 0;
  for (let k = 0; k < n; k++) {
    const [ax, ay] = points[k];
    const [bx, by] = points[k + 1 === n ? 0 : k + 1];
    turn += ax * by - bx * ay;
  }
  return turn;
}

function wallQuads(points: Point[], [vx, vy]: Point): { front: Point[][]; side: Point[][] } {
  const front: Point[][] = [];
  const side: Point[][] = [];
  const n = points.length;
  const sign = turning(points) > 0 ? 1 : -1;
  for (let k = 0; k < n; k++) {
    const a = points[k];
    const b = points[(k + 1) % n];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    if (length < 0.01) continue;
    const nx = (sign * dy) / length;
    const ny = (-sign * dx) / length;
    if (nx * vx + ny * vy >= 0) continue;
    const quad: Point[] = [a, b, [b[0] + vx, b[1] + vy], [a[0] + vx, a[1] + vy]];
    (ny > 0.7 ? front : side).push(quad);
  }
  return { front, side };
}

export function wallShapes(ring: Line, lift: Point, key: number): [Shape, Shape] {
  const { front, side } = wallQuads(ring.points, lift);
  const lines = (quads: Point[][]): Shape => quads.map((points) => ({ points, closed: true, key }));
  return [lines(front), lines(side)];
}

export function drawSmallBlock(ctx: CanvasRenderingContext2D, ink: string, points: Point[], lift: Point, fill: string, pen: number): void {
  const ring = (list: Point[]) => {
    ctx.moveTo(list[0][0], list[0][1]);
    for (let k = 1; k < list.length; k++) ctx.lineTo(list[k][0], list[k][1]);
    ctx.closePath();
  };
  const { front, side } = wallQuads(points, lift);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = ink;
  ctx.lineWidth = pen;
  for (const [walls, shade] of [
    [side, 0.42],
    [front, 0.22],
  ] as const) {
    if (!walls.length) continue;
    ctx.beginPath();
    walls.forEach(ring);
    ctx.fillStyle = mix(fill, ink, shade);
    ctx.fill();
    if (pen > 0) ctx.stroke();
  }
  ctx.beginPath();
  ring(points.map(([x, y]): Point => [x + lift[0], y + lift[1]]));
  ctx.fillStyle = fill;
  ctx.fill();
  if (pen > 0) ctx.stroke();
  ctx.restore();
}
