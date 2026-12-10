import { onlyFill, onlyLines } from '../ink';
import type { Areas } from './areas';
import type { Drawing } from './context';
import { drawRipples } from './ground';
import { drawHighlights } from './highlights';
import { focusColor, mix } from './settings';

export function drawCountry(d: Drawing, areas: Areas): void {
  const { scene, style, settings, rc, roughness, wobble, decor, text, outlineWidth, hasOutline, inked, steps, sketched, shaped, paint, line } = d;
  scene.land.forEach((shape, i) => {
    sketched(() => {
      const base = shaped(`land|${roughness}`, i, shape, {
        ...wobble,
        roughness: 0.8 * roughness,
        seed: i + 1,
        stroke: '#000',
        disableMultiStroke: true,
        fill: '#000',
        fillStyle: 'solid',
      });
      paint(onlyFill(base), { stroke: 'none', fill: style.paper });
      if (!hasOutline) return;
      const pen = Math.max(1, outlineWidth * 1.5);
      if (inked) d.ink(base, pen, i + 7);
      else paint(onlyLines(base), { stroke: style.ink, strokeWidth: outlineWidth });
    });
  });
  drawRipples(d);
  drawHighlights(d);
  const ring = focusColor(style);
  scene.islets.forEach(([x, y], i) => {
    steps.push(() => {
      rc.circle(x, y, 15, { ...decor, seed: i + 301, stroke: style.ink, strokeWidth: 1.2 });
      rc.circle(x, y, 5, { ...decor, seed: i + 401, stroke: style.ink, strokeWidth: 0.8, fill: ring, fillStyle: 'solid' });
    });
  });
  areas('lakes', scene.lakes, () => style.water);
  const riverInk = style.water.patternColor ?? mix(style.water.color, style.ink, 0.45);
  scene.rivers.forEach(({ shape, rank }, i) => {
    const width = Math.max(0.7, 2.4 - rank * 0.22) * Math.max(0.4, settings.innerStrokeWidth);
    sketched(() => paint(line('river', shape, i), { stroke: riverInk, strokeWidth: width }));
  });
  scene.towns.forEach(({ point: [x, y], capital }, i) => {
    steps.push(() => {
      const dot = { ...decor, seed: i + 41, stroke: text, strokeWidth: 1.3 };
      if (capital) {
        rc.circle(x, y, 13, { ...dot, fill: style.paper, fillStyle: 'solid' });
        rc.circle(x, y, 5, { ...dot, fill: text, fillStyle: 'solid' });
      } else {
        rc.circle(x, y, 7, { ...dot, fill: text, fillStyle: 'solid' });
      }
    });
  });
}
