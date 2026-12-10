import { fillOffset, onlyFill, onlyLines } from '../ink';
import { hatchAngle, mainAngle } from '../shapes';
import type { Drawing } from './context';
import { buildingAt, highlightShapes } from './scene';
import { focusColor, mix } from './settings';

export function drawHighlights(drawing: Drawing): void {
  const { scene, style, context, roughness, wobble, outlineWidth, inked, sketched, shaped, paint } = drawing;
  const targets = highlightShapes(scene);
  const target = scene.land.length ? 'land' : 'building';
  const highlight = (index: number, color: string, order: number) => {
    const shape = targets[index];
    sketched(() => {
      const body = shaped(`highlight|${target}|${roughness}`, index, shape, {
        ...wobble,
        roughness: 0.8 * roughness,
        seed: index + 1,
        stroke: '#000',
        disableMultiStroke: true,
        fill: '#000',
        fillStyle: 'solid',
      });
      const [offsetX, offsetY] = inked ? fillOffset(index + 977, roughness) : [0, 0];
      context.save();
      context.translate(offsetX, offsetY);
      paint(onlyFill(body), { stroke: 'none', fill: color });
      const hatch = shaped(`highlight-hatch|${target}|${roughness}`, index, shape, {
        ...wobble,
        seed: index + 5,
        stroke: 'none',
        fill: '#000',
        fillStyle: 'hachure',
        hachureGap: 3.2,
        hachureAngle: inked ? hatchAngle(mainAngle(shape) + 30) : -41,
      });
      paint(hatch, { fill: mix(color, style.ink, 0.35), fillWeight: 0.9 });
      context.restore();
      const pen = scene.land.length ? Math.max(1.8, outlineWidth * 2.2) : Math.max(2.2, outlineWidth * 2.6);
      if (inked) drawing.ink(body, pen, index + order + 7);
      else paint(onlyLines(body), { stroke: style.ink, strokeWidth: pen * 0.8 });
    });
  };
  if (scene.focus >= 0) highlight(scene.focus, focusColor(style), 0);
  scene.highlights.forEach(({ point, color }, order) => {
    const index = buildingAt(scene, point);
    if (index >= 0) highlight(index, color, order + 1);
  });
}
