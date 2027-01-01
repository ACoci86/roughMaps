import { hash } from '../ink';
import type { Placer } from '../labels';
import type { Drawing } from './context';
import type { Point } from './scene';
import { colorGap } from './settings';

export type Waymark = { kind: 'post' | 'water'; point: Point };

const MOST: Record<Waymark['kind'], number> = { water: 8, post: 10 };
const GAP: Record<Waymark['kind'], number> = { water: 90, post: 110 };
const BOXES: Record<Waymark['kind'], [number, number, number, number]> = { water: [6, 8, 6, 7], post: [10, 11, 10, 9] };
const EDGE = 12;
const CLEAR_DROP = 70;

function chosenMarks({ scene }: Drawing, placer: Placer): Waymark[] {
  const kept: Waymark[] = [];
  for (const kind of ['water', 'post'] as const) {
    const [left, top, right, bottom] = BOXES[kind];
    let count = 0;
    for (const mark of scene.waymarks ?? []) {
      if (count >= MOST[kind]) break;
      const [x, y] = mark.point;
      if (mark.kind !== kind || x < EDGE || y < EDGE || x > scene.width - EDGE || y > scene.height - EDGE) continue;
      if (kept.some((other) => Math.hypot(other.point[0] - x, other.point[1] - y) < (other.kind === kind ? GAP[kind] : GAP.water / 2))) continue;
      if (!placer.tryAdd([[x - left, y - top, x + right, y + bottom]])) continue;
      kept.push(mark);
      count++;
    }
  }
  return kept;
}

export function drawWaymarks(drawing: Drawing, placer: Placer): void {
  const { style, context, text, roughness, steps } = drawing;
  if (!style.road.trail) return;
  const marks = chosenMarks(drawing, placer).filter(({ kind, point: [x, y] }) => drawing.shows(kind === 'water' ? 'Drinking water' : 'Signpost', [x, y], [x - 9, y - 10, x + 9, y + 8]));
  if (!marks.length) return;
  const loose = Math.min(1.3, roughness);
  const wet = [style.water.patternColor, style.water.color].find((color) => color && color !== 'transparent' && colorGap(color, style.paper) >= CLEAR_DROP) ?? text;
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const { kind, point: [x, y] } of marks) {
      const seed = Math.abs(Math.round(x * 3.1 + y * 1.7)) % 1000;
      const shake = (place: number, reach = 1) => (hash(seed + place) - 0.5) * reach * loose;
      const stroked = (fill: string) => {
        context.strokeStyle = style.paper;
        context.lineWidth = 4.2;
        context.stroke();
        context.fillStyle = fill;
        context.fill();
        context.strokeStyle = text;
        context.lineWidth = 1.15;
        context.stroke();
      };
      context.beginPath();
      if (kind === 'water') {
        const [topX, topY] = [x + shake(1, 1.4), y - 7 + shake(2)];
        const [wide, low] = [4.3 + shake(3), y + 5.2 + shake(4)];
        context.moveTo(topX, topY);
        context.bezierCurveTo(x + 1.6, y - 3.6, x + wide, y - 0.8 + shake(5), x + wide, y + 1.8);
        context.bezierCurveTo(x + wide, y + 4.4, x + 2.2, low, x + shake(6, 0.6), low);
        context.bezierCurveTo(x - 2.2, low, x - wide, y + 4.4, x - wide, y + 1.8);
        context.bezierCurveTo(x - wide, y - 0.8 + shake(7), x - 1.6, y - 3.6, topX, topY);
        context.closePath();
        stroked(wet);
        continue;
      }
      const post = (): void => {
        context.moveTo(x + shake(1, 0.8), y - 10);
        context.lineTo(x + shake(2, 0.8), y + 8);
      };
      const first = hash(seed + 0.4) < 0.5 ? 1 : -1;
      const planks = (): void =>
        [[first, -8.4], [-first, -2.8]].forEach(([side, top], plank) => {
          const reach = 8.6 + shake(plank + 3, 1.8);
          const lean = shake(plank + 5, 1.3);
          context.moveTo(x - side * 2.4, y + top - lean * 0.3);
          context.lineTo(x + side * (reach - 2.3), y + top + lean);
          context.lineTo(x + side * reach, y + top + 1.9 + lean);
          context.lineTo(x + side * (reach - 2.3), y + top + 3.8 + lean);
          context.lineTo(x - side * 2.4, y + top + 3.8 - lean * 0.3);
          context.closePath();
        });
      post();
      planks();
      context.strokeStyle = style.paper;
      context.lineWidth = 4.4;
      context.stroke();
      context.beginPath();
      post();
      context.strokeStyle = text;
      context.lineWidth = 1.5;
      context.stroke();
      context.beginPath();
      planks();
      context.fillStyle = text;
      context.fill();
      context.lineWidth = 0.5;
      context.stroke();
    }
    context.restore();
  });
}
