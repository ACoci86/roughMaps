import { insideShape } from '../shapes';
import type { Drawing } from './context';
import type { Point, Scene } from './scene';
import { fade, focusColor, mix } from './settings';

const WASHES = 2;
const WASH = 0.42;
const PALE = 0.5;

export function beyondOutline(scene: Scene): (point: Point) => boolean {
  const { outline } = scene;
  return outline?.length ? (point) => !insideShape(point, outline) : () => false;
}

export const paleInk = (ink: string, paper: string) => mix(ink, paper, PALE);

export function drawOutline(drawing: Drawing): void {
  const { scene, style, context, width, height, outlineWidth, inked, steps, paint, line } = drawing;
  const { outline } = scene;
  if (!outline?.length) return;
  steps.push(() => {
    context.save();
    context.fillStyle = fade(style.paper, WASH);
    for (let wash = 0; wash < WASHES; wash++) {
      context.beginPath();
      context.rect(0, 0, width, height);
      for (const { points } of outline) {
        points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
        context.closePath();
      }
      context.fill('evenodd');
    }
    context.restore();
  });
  const pen = Math.max(2.4, outlineWidth * 2.2);
  steps.push(() => {
    const border = line('outline', outline, 0);
    paint(border, { stroke: style.paper, strokeWidth: pen + 3.4 });
    if (inked) drawing.ink(border, pen * 1.15, 17, focusColor(style));
    else paint(border, { stroke: focusColor(style), strokeWidth: pen });
  });
}
