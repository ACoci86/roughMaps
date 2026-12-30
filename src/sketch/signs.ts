import { hash } from '../ink';
import { textFont, type Placer } from '../labels';
import { spaced } from '../shapes';
import type { Drawing } from './context';
import type { Point } from './scene';

const RANKS = ['motorway', 'trunk', 'primary', 'secondary'];
const CITY_ZOOM = 13.5;
const MOST_SIGNS = 22;
const SAME_ROAD_GAP = 300;
const SIGN_GAP = 80;
const EDGE = 30;
const PLACES = [0.5, 0.3, 0.7, 0.15, 0.85];

export function drawRoadSigns(drawing: Drawing, placer: Placer): void {
  const { scene, style, settings, context, text, steps } = drawing;
  const ranks = scene.zoom < CITY_ZOOM ? RANKS : RANKS.slice(0, 3);
  const roads = (scene.roadNumbers ?? []).filter(({ kind }) => ranks.includes(kind)).sort((first, second) => ranks.indexOf(first.kind) - ranks.indexOf(second.kind));
  if (!roads.length) return;
  const size = 11.5 * settings.labelScale;
  const font = textFont(size, true, settings.labelFont);
  const kept: { name: string; at: Point }[] = [];
  const high = size * 0.68;
  context.save();
  context.font = font;
  for (const { name, kind, points } of roads) {
    if (kept.length >= MOST_SIGNS) break;
    const half = context.measureText(name).width / 2 + size * 0.42;
    const spots = spaced(points, 16).filter(({ x, y }) => x > EDGE && y > EDGE && x < scene.width - EDGE && y < scene.height - EDGE);
    const spot = PLACES.map((share) => spots[Math.floor(spots.length * share)]).find(
      (place) =>
        place &&
        kept.every((other) => Math.hypot(other.at[0] - place.x, other.at[1] - place.y) >= (other.name === name ? SAME_ROAD_GAP : SIGN_GAP)) &&
        placer.tryAdd([[place.x - half - 2, place.y - high - 2, place.x + half + 2, place.y + high + 2]]),
    );
    if (!spot) continue;
    const at: Point = [spot.x, spot.y];
    kept.push({ name, at });
    const big = kind === 'motorway';
    steps.push(() => {
      const loose = (seed: number) => (hash(at[0] + seed) - 0.5) * 1.7;
      const write = (ink: string) => {
        context.fillStyle = ink;
        context.fillText(name, at[0], at[1] + size * 0.04);
      };
      context.save();
      context.beginPath();
      [[-half, -high], [half, -high], [half, high], [-half, high]].forEach(([x, y], corner) => {
        const [cornerX, cornerY] = [at[0] + x + loose(corner), at[1] + y + loose(corner + 0.5)];
        if (corner) context.lineTo(cornerX, cornerY);
        else context.moveTo(cornerX, cornerY);
      });
      context.closePath();
      context.fillStyle = big ? text : style.paper;
      context.fill();
      context.strokeStyle = text;
      context.lineWidth = 1.2;
      context.lineJoin = 'round';
      context.stroke();
      context.font = font;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      write(text);
      if (big) write(style.paper);
      context.restore();
    });
  }
  context.restore();
}
