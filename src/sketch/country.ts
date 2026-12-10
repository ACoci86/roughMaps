import { onlyFill, onlyLines } from '../ink';
import type { Areas } from './areas';
import type { Drawing } from './context';
import { drawRipples } from './ground';
import { drawHighlights } from './highlights';
import { focusColor, mix } from './settings';

export function drawCountry(drawing: Drawing, areas: Areas): void {
  const { scene, style, settings, roughCanvas, roughness, wobble, decor, text, outlineWidth, hasOutline, inked, steps, sketched, shaped, paint, line } = drawing;
  scene.land.forEach((shape, index) => {
    sketched(() => {
      const base = shaped(`land|${roughness}`, index, shape, {
        ...wobble,
        roughness: 0.8 * roughness,
        seed: index + 1,
        stroke: '#000',
        disableMultiStroke: true,
        fill: '#000',
        fillStyle: 'solid',
      });
      paint(onlyFill(base), { stroke: 'none', fill: style.paper });
      if (!hasOutline) return;
      const pen = Math.max(1, outlineWidth * 1.5);
      if (inked) drawing.ink(base, pen, index + 7);
      else paint(onlyLines(base), { stroke: style.ink, strokeWidth: outlineWidth });
    });
  });
  drawRipples(drawing);
  drawHighlights(drawing);
  const isletColor = focusColor(style);
  scene.islets.forEach(([isletX, isletY], index) => {
    steps.push(() => {
      roughCanvas.circle(isletX, isletY, 15, { ...decor, seed: index + 301, stroke: style.ink, strokeWidth: 1.2 });
      roughCanvas.circle(isletX, isletY, 5, { ...decor, seed: index + 401, stroke: style.ink, strokeWidth: 0.8, fill: isletColor, fillStyle: 'solid' });
    });
  });
  areas('lakes', scene.lakes, () => style.water);
  const riverInk = style.water.patternColor ?? mix(style.water.color, style.ink, 0.45);
  scene.rivers.forEach(({ shape, rank }, index) => {
    const width = Math.max(0.7, 2.4 - rank * 0.22) * Math.max(0.4, settings.innerStrokeWidth);
    sketched(() => paint(line('river', shape, index), { stroke: riverInk, strokeWidth: width }));
  });
  scene.towns.forEach(({ point: [townX, townY], capital }, index) => {
    steps.push(() => {
      const dot = { ...decor, seed: index + 41, stroke: text, strokeWidth: 1.3 };
      if (capital) {
        roughCanvas.circle(townX, townY, 13, { ...dot, fill: style.paper, fillStyle: 'solid' });
        roughCanvas.circle(townX, townY, 5, { ...dot, fill: text, fillStyle: 'solid' });
      } else {
        roughCanvas.circle(townX, townY, 7, { ...dot, fill: text, fillStyle: 'solid' });
      }
    });
  });
}
