import { hash, onlyFill, onlyLines } from '../ink';
import { finder } from '../shapes';
import type { Areas } from './areas';
import type { Drawing } from './context';
import type { Point } from './scene';
import { bareName } from '../signs';
import { drawRipples, icePaint } from './ground';
import { drawHighlights } from './highlights';
import { sceneDunes, sceneMounts } from './layers';
import { colorGap, focusColor, lineInk, mix } from './settings';

const CLEAR_RIVER = 90;
const FAR_RIVER = 0.5;
const CLEAR_SAND = 150;
const SAND_SHARES = [0.2, 0.35, 0.5, 0.65];


function drawMounts(drawing: Drawing): void {
  const { scene, style, context, roughness, steps } = drawing;
  const loose = Math.min(1.4, roughness);
  const atHome = finder(scene.focus >= 0 ? [scene.land[scene.focus]] : [], scene.height);
  const homeFill = mix(style.paper, focusColor(style), 0.28);
  steps.push(() => {
    const taken = [...drawing.names, ...drawing.furniture];
    const free = sceneMounts(scene).filter(({ x, y, half, tall }) => !taken.some(([left, top, right, bottom]) => x + half > left && x - half < right && y > top && y - tall < bottom));
    context.save();
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = drawing.reliefInk;
    for (const { x, y, half, tall, seed } of free) {
      const shake = (place: number, reach: number) => (hash(seed + place) - 0.5) * reach * loose;
      const [topX, topY] = [x + shake(1, half * 0.5), y - tall];
      const [leftX, rightX] = [x - half + shake(2, 2), x + half + shake(3, 2)];
      const [footLeft, footRight] = [y + shake(4, 2), y + shake(5, 2)];
      const [bendLeft, bendRight] = [0.5 + shake(6, 0.3), 0.5 + shake(7, 0.3)];
      const ridge: Point[] = [
        [leftX, footLeft],
        [leftX + (topX - leftX) * bendLeft + shake(8, 2.4), footLeft + (topY - footLeft) * bendLeft + shake(9, 2)],
        [topX, topY],
        [topX + (rightX - topX) * bendRight + shake(10, 2.4), topY + (footRight - topY) * bendRight + shake(11, 2)],
        [rightX, footRight],
      ];
      context.beginPath();
      ridge.forEach(([pointX, pointY], index) => (index ? context.lineTo(pointX, pointY) : context.moveTo(pointX, pointY)));
      context.fillStyle = atHome([x, y]) ? homeFill : style.paper;
      context.fill();
      context.lineWidth = 0.95 + 0.25 * hash(seed + 0.1);
      context.stroke();
      context.lineWidth = 0.65;
      context.beginPath();
      for (const [share, long] of [[0.16, 0.5], [0.42, 0.42], [0.68, 0.28]]) {
        const [startX, startY] = [topX + (rightX - topX) * share, topY + (footRight - topY) * share];
        context.moveTo(startX - 0.6, startY + 1.6);
        context.lineTo(startX - half * 0.16 + shake(share + 12, 1.6), startY + tall * long * (0.8 + 0.4 * hash(seed + share)));
      }
      context.stroke();
    }
    context.restore();
  });
}

function drawDunes({ scene, style, context, steps }: Drawing): void {
  const grains = sceneDunes(scene);
  if (!grains.length) return;
  const base = style.sand.color.startsWith('#') ? style.sand.color : style.paper;
  const sand = SAND_SHARES.map((share) => mix(base, lineInk(style), share)).find((tone) => colorGap(tone, style.paper) >= CLEAR_SAND) ?? lineInk(style);
  steps.push(() => {
    context.save();
    context.fillStyle = sand;
    context.beginPath();
    for (const { x, y, size } of grains) context.rect(x - size, y - size * 0.85, size * 2, size * 1.7);
    context.fill();
    context.restore();
  });
}

function drawRegionBorders({ scene, style, outlineWidth, sketched, paint, line }: Drawing): void {
  const ink = lineInk(style);
  const pen = Math.max(0.9, outlineWidth * 0.9);
  (scene.regionBorders ?? []).forEach((shape, index) => {
    sketched(() => {
      const border = line('region', shape, index);
      if (!scene.divided) paint(border, { stroke: style.paper, strokeWidth: pen + 1.6 });
      paint(border, { stroke: scene.divided ? mix(ink, style.paper, 0.35) : ink, strokeWidth: pen, strokeLineDash: [7, 4] });
    });
  });
}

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
  const iceFirst = scene.focus < 0;
  drawRipples(drawing);
  if (iceFirst) areas('ice', scene.ice, () => icePaint(style));
  drawHighlights(drawing);
  const isletColor = focusColor(style);
  scene.islets.forEach(([isletX, isletY], index) => {
    steps.push(() => {
      roughCanvas.circle(isletX, isletY, 15, { ...decor, seed: index + 301, stroke: style.ink, strokeWidth: 1.2 });
      roughCanvas.circle(isletX, isletY, 5, { ...decor, seed: index + 401, stroke: style.ink, strokeWidth: 0.8, fill: isletColor, fillStyle: 'solid' });
    });
  });
  if (!iceFirst) areas('ice', scene.ice, () => icePaint(style));
  if (settings.mountains) drawDunes(drawing);
  drawRegionBorders(drawing);
  areas('lakes', scene.lakes, () => style.water);
  const wave = style.water.patternColor;
  const riverInk = wave && colorGap(wave, style.paper) >= CLEAR_RIVER ? wave : mix(style.water.color, style.ink, colorGap(style.water.color, style.paper) >= CLEAR_RIVER ? 0.1 : 0.45);
  scene.rivers.forEach(({ shape, rank }, index) => {
    const width = Math.max(0.7, 2.4 - rank * 0.22) * Math.max(0.4, settings.innerStrokeWidth) * (scene.world ? FAR_RIVER : 1);
    sketched(() => paint(line('river', shape, index), { stroke: riverInk, strokeWidth: width }));
  });
  if (settings.mountains) drawMounts(drawing);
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
