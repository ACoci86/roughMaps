import { onlyFill, onlyLines } from '../ink';
import type { Areas } from './areas';
import type { Drawing } from './context';
import { drawRipples } from './ground';
import { drawHighlights } from './highlights';
import { colorGap, focusColor, lineInk, mix } from './settings';

const CLEAR_RIVER = 90;

export const bareName = (name: string) => name.replace(/[\s–-]/g, '');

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
      const border = index === scene.focus ? style.ink : lineInk(style);
      if (inked) drawing.ink(base, pen, index + 7, border);
      else paint(onlyLines(base), { stroke: border, strokeWidth: outlineWidth });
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
  const wave = style.water.patternColor;
  const riverInk = wave && colorGap(wave, style.paper) >= CLEAR_RIVER ? wave : mix(style.water.color, style.ink, colorGap(style.water.color, style.paper) >= CLEAR_RIVER ? 0.1 : 0.45);
  scene.rivers.forEach(({ shape, rank }, index) => {
    const width = Math.max(0.7, 2.4 - rank * 0.22) * Math.max(0.4, settings.innerStrokeWidth);
    sketched(() => paint(line('river', shape, index), { stroke: riverInk, strokeWidth: width }));
  });
  scene.towns.forEach(({ name, point: [townX, townY], capital }, index) => {
    steps.push(() => {
      if (drawing.coveredTowns.has(name) || (drawing.shownNames && !drawing.shownNames.has(bareName(name)))) return;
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
