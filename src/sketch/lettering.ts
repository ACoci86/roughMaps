import { allLabels, labelBoxes, layoutLabels, type PlacedLabel, layoutNumbers, drawLabel, type Placer } from '../labels';
import { icon, ICON_RADIUS } from '../doodles';
import { hash } from '../ink';
import { gridNumber } from '../kmgrid';
import type { Rect } from '../poster';
import type { Drawing } from './context';
import { bareName, isHidden, type Box } from '../signs';
import { drawSwings } from './gardens';
import { drawExits, drawRoadSigns } from './signs';
import { drawHelipads } from './sites';
import { drawWaymarks } from './waymarks';
import { doodleDrawer } from './doodling';
import { beyondOutline, paleInk } from './outline';
import { sceneBoats, sceneContours, scenePeaks, sceneRanges, sceneSeas } from './layers';
import type { Label, Point } from './scene';
import { colorGap, mix } from './settings';

const MAXIMUM_ICONS = 40;
const ICON_SPACING = 34;
const MAXIMUM_BOATS = 6;
const BOAT_SPACING = 170;
const CLEAR_NAME = 170;
const CLEAR_WIDE_NAME = 210;
const VIEW_RAYS = [-3.02, -2.44, -1.86, -1.28, -0.7, -0.12];
const PLANE: Point[] = [[0, -8], [1.5, -5.6], [1.6, -2.4], [8, 1.8], [8, 3.6], [1.6, 1.7], [1.2, 5], [3.4, 6.7], [3.4, 8], [0, 7], [-3.4, 8], [-3.4, 6.7], [-1.2, 5], [-1.6, 1.7], [-8, 3.6], [-8, 1.8], [-1.6, -2.4], [-1.5, -5.6]];

export function drawGridNumbers(drawing: Drawing, placer: Placer, area: Rect): void {
  const { style, settings, context, kmGrid, steps } = drawing;
  const gridInk = style.kmGrid;
  if (!kmGrid || !gridInk) return;
  const gridFont = `700 11px "${settings.labelFont}", "Gaegu", sans-serif`;
  context.save();
  context.font = gridFont;
  for (const { from, to, value, axis } of kmGrid.lines) {
    const east = axis === 'east';
    const span = east ? to[1] - from[1] : to[0] - from[0];
    if (!span) continue;
    const fixedAt = east ? area.top + 13 : area.left + 14;
    const fraction = (fixedAt - (east ? from[1] : from[0])) / span;
    const at: Point = east ? [from[0] + fraction * (to[0] - from[0]), fixedAt] : [fixedAt, from[1] + fraction * (to[1] - from[1])];
    if (at[0] < area.left + 8 || at[0] > area.right - 8 || at[1] < area.top + 6 || at[1] > area.bottom - 8) continue;
    const label = gridNumber(value);
    const half = context.measureText(label).width / 2 + 2;
    if (!placer.tryAdd([[at[0] - half, at[1] - 7, at[0] + half, at[1] + 7]])) continue;
    steps.push(() => {
      context.save();
      context.font = gridFont;
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.lineJoin = 'round';
      context.lineWidth = 3;
      context.strokeStyle = style.paper;
      context.fillStyle = gridInk;
      context.strokeText(label, at[0], at[1]);
      context.fillText(label, at[0], at[1]);
      context.restore();
    });
  }
  context.restore();
}

function drawIcons(drawing: Drawing, placer: Placer, named: Point[]): void {
  const { scene, style, roughness, wobble, text, steps } = drawing;
  const beyond = beyondOutline(scene);
  const pale = paleInk(text, style.paper);
  const drawDoodle = doodleDrawer(drawing);
  const radius = ICON_RADIUS + 1;
  const kept: Point[] = [];
  const shown = scene.pois
    .map((poi, index) => ({ poi, index }))
    .sort((first, second) => Number(named.includes(second.poi.point)) - Number(named.includes(first.poi.point)))
    .filter(({ poi: { point } }) => {
      const [iconX, iconY] = point;
      if (named.includes(point)) {
        kept.push(point);
        return true;
      }
      if (kept.length >= MAXIMUM_ICONS) return false;
      if (kept.some(([keptX, keptY]) => Math.hypot(keptX - iconX, keptY - iconY) < ICON_SPACING * 2)) return false;
      if (!placer.tryAdd([[iconX - radius, iconY - radius, iconX + radius, iconY + radius]])) return false;
      kept.push([iconX, iconY]);
      return true;
    });
  for (const { poi, index } of shown) {
    const [x, y] = poi.point;
    const name = poi.name ? `${poi.name} (icon)` : 'Icon';
    if (isHidden(scene, name, poi.point)) continue;
    scene.signs?.push({ name, at: poi.point, boxes: [[x - radius, y - radius, x + radius, y + radius]] });
    const ink = beyond(poi.point) ? pale : text;
    steps.push(() => drawDoodle(`icon|${roughness}`, index, () => icon(poi.icon, poi.point, index + 1, wobble), ink, ink));
  }
}

function drawBoats({ scene, style, context, text, steps }: Drawing, placer: Placer): void {
  const boats: { point: Point; seed: number }[] = [];
  for (const { spots, seed } of sceneBoats(scene)) {
    if (boats.length >= MAXIMUM_BOATS) break;
    const point = spots.find(
      ([x, y]) => boats.every((boat) => Math.hypot(boat.point[0] - x, boat.point[1] - y) >= BOAT_SPACING) && placer.tryAdd([[x - 15, y - 14, x + 15, y + 6]]),
    );
    if (point) boats.push({ point, seed });
  }
  if (!boats.length) return;
  steps.push(() => {
    context.save();
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.strokeStyle = text;
    context.fillStyle = style.paper;
    context.lineWidth = 1.2;
    for (const { point: [x, y], seed } of boats) {
      const side = hash(seed) < 0.5 ? 1 : -1;
      const loose = (value: number, place: number) => value + (hash(seed + place * 0.37) - 0.5) * 1.3;
      const outline = (corners: Point[], from: number) => {
        context.beginPath();
        corners.forEach(([alongX, up], index) => {
          const [cornerX, cornerY] = [x + side * loose(alongX, from + index), y + loose(up, from + index + 0.5)];
          if (index) context.lineTo(cornerX, cornerY);
          else context.moveTo(cornerX, cornerY);
        });
        context.closePath();
        context.fill();
        context.stroke();
      };
      outline([[1, -7], [1.3, -12.4], [4.8, -12.6], [5, -7]], 1);
      outline([[-7.5, -2], [-7, -7.4], [7, -7.6], [7.6, -2]], 6);
      outline([[-12.5, -2], [14, -2.8], [9.5, 4.6], [-10, 4.8]], 11);
    }
    context.restore();
  });
}

const wordsIn = (label: PlacedLabel) => label.glyphs.map(({ text }) => text).join('');

const MARK_NAMES: Record<string, string> = { view: 'Viewpoint', plane: 'Airport', station: 'Station', stop: 'Stop', saddle: 'Mountain pass', volcano: 'Volcano', peak: 'Hilltop' };

function middleOf({ glyphs, mark }: PlacedLabel): Point {
  const middle = glyphs[Math.floor(glyphs.length / 2)];
  return middle ? [middle.centerX, middle.centerY] : (mark?.point ?? [0, 0]);
}

function keepShown(drawing: Drawing, labels: PlacedLabel[]): PlacedLabel[] {
  const { scene } = drawing;
  const full = new Map(allLabels(scene).map((name) => [bareName(name), name]));
  let owner = '';
  return labels.filter((label) => {
    if (!label.glyphs.length && label.mark) {
      const [x, y] = label.mark.point;
      return drawing.shows(MARK_NAMES[label.mark.kind] ?? 'Mark', label.mark.point, [x - 8, y - 8, x + 8, y + 8]);
    }
    const under = label.role === 'peak' && !label.mark;
    if (!under || !owner) owner = full.get(bareName(wordsIn(label))) ?? wordsIn(label);
    if (isHidden(scene, owner, null)) return false;
    const mark = label.mark && label.mark.kind !== 'landmark' ? label.mark.point : null;
    const boxes: Box[] = mark ? [...labelBoxes(label), [mark[0] - 7, mark[1] - 7, mark[0] + 7, mark[1] + 7]] : labelBoxes(label);
    scene.signs?.push({ name: owner, at: null, boxes });
    return true;
  });
}

export function drawNames(drawing: Drawing, placer: Placer): void {
  const { scene, style, settings, context, roughCanvas, roughness, decor, text, relief, reliefInk, steps } = drawing;
  const beyond = beyondOutline(scene);
  const contourLabels =
    relief === 'contours' || relief === 'both'
      ? sceneContours(scene)
          .filter((contour) => contour.major)
          .map((contour): Label => ({ name: String(contour.height), kind: 'contour', points: contour.points }))
      : [];
  const noMountains = scene.land.length > 0 && !settings.mountains;
  const named = {
    ...scene,
    ...(drawing.relief === 'ridges' ? { peaks: scenePeaks(scene) } : {}),
    ...(noMountains ? { peaks: [] } : {}),
    places: [...scene.places, ...(scene.regionNames ?? [])].filter(({ name, kind }) => !((kind === 'city-dot' || kind === 'capital') && drawing.coveredTowns.has(name))),
  };
  const laid = settings.labels ? layoutLabels(context, named, placer, settings.labelScale, settings.labelFont, contourLabels, settings.doodles, { seas: sceneSeas(scene), ranges: noMountains ? [] : sceneRanges(scene) }) : [];

  const labels = keepShown(drawing, laid);
  drawing.names.push(...labels.flatMap(labelBoxes));
  if (settings.labels) drawing.shownNames = new Set(labels.filter(({ role }) => role === 'place').map(({ glyphs }) => bareName(glyphs.map((glyph) => glyph.text).join(''))));
  if (settings.labels) {
    drawRoadSigns(drawing, placer);
    drawExits(drawing, placer);
  }
  if (settings.doodles) {
    drawBoats(drawing, placer);
    drawIcons(drawing, placer, laid.flatMap(({ mark }) => (mark?.kind === 'landmark' ? [mark.point] : [])));
    drawSwings(drawing, placer);
    drawHelipads(drawing, placer);
    drawWaymarks(drawing, placer);
  }
  if (settings.labels) {
    const numbers = layoutNumbers(context, scene, placer, settings.labelScale, settings.labelFont).filter((label) => {
      const at = middleOf(label);
      const [left, top, right, bottom] = [at[0] - 8, at[1] - 7, at[0] + 8, at[1] + 7];
      return drawing.shows(wordsIn(label), at, [left, top, right, bottom]);
    });
    drawing.names.push(...numbers.flatMap(labelBoxes));
    labels.push(...numbers);
  }

  const wave = style.water.patternColor;
  const waterInk = (wave && [0.35, 0.55, 0.75].map((share) => mix(wave, text, share)).find((ink) => colorGap(ink, style.paper) >= CLEAR_NAME)) || text;
  labels.forEach((label, index) => {
    const mark = label.mark;
    if (!mark || mark.kind === 'landmark') return;
    steps.push(() => {
      const [markX, markY] = mark.point;
      const ink = beyond(mark.point) ? paleInk(text, style.paper) : text;
      const pen = { ...decor, seed: index + 501, stroke: ink, strokeWidth: 1.2 };
      if (mark.kind === 'station') {
        const plain = { ...pen, roughness: 0.5, bowing: 0.4, disableMultiStroke: true };
        roughCanvas.rectangle(markX - 5.6, markY - 6.6, 11.2, 10.4, { ...plain, fill: ink, fillStyle: 'solid' });
        roughCanvas.rectangle(markX - 3.7, markY - 4.6, 7.4, 4, { ...plain, stroke: 'none', fill: style.paper, fillStyle: 'solid' });
        roughCanvas.line(markX - 3.2, markY + 4, markX - 5.4, markY + 7.4, plain);
        roughCanvas.line(markX + 3.2, markY + 4, markX + 5.4, markY + 7.4, plain);
      } else if (mark.kind === 'plane') {
        const turn = 0.7;
        const plane = PLANE.map(([x, y]): Point => [markX + (x * Math.cos(turn) - y * Math.sin(turn)) * 1.2, markY + (x * Math.sin(turn) + y * Math.cos(turn)) * 1.2]);
        const plain = { ...pen, roughness: 0.3, bowing: 0.3, disableMultiStroke: true, fillStyle: 'solid' };
        roughCanvas.polygon(plane, { ...plain, stroke: style.paper, strokeWidth: 5, fill: style.paper });
        roughCanvas.polygon(plane, { ...plain, stroke: 'none', fill: ink });
      } else if (mark.kind === 'volcano') {
        const plain = { ...pen, roughness: 0.5, disableMultiStroke: true };
        roughCanvas.polygon([[markX - 2.2, markY - 3.6], [markX - 0.6, markY - 2.4], [markX + 0.8, markY - 3], [markX + 2.3, markY - 3.8], [markX + 8, markY + 4.5], [markX - 8, markY + 4.5]], { ...plain, fill: ink, fillStyle: 'solid' });
        roughCanvas.curve([[markX, markY - 5], [markX - 2, markY - 7], [markX + 1.4, markY - 8.8], [markX - 0.4, markY - 11.4]], plain);
      } else if (mark.kind === 'view') {
        const rays = VIEW_RAYS.map((turn): [Point, Point] => [[markX + Math.cos(turn) * 3.6, markY + 2 + Math.sin(turn) * 3.6], [markX + Math.cos(turn) * 8, markY + 2 + Math.sin(turn) * 8]]);
        const plain = { ...pen, roughness: 0.4, bowing: 0.3, disableMultiStroke: true };
        for (const [stroke, strokeWidth, across] of [[style.paper, 4, 6], [ink, 1.3, 3.4]] as const) {
          rays.forEach(([from, to]) => roughCanvas.line(...from, ...to, { ...plain, stroke, strokeWidth }));
          roughCanvas.circle(markX, markY + 2, across, { ...plain, stroke: 'none', fill: stroke, fillStyle: 'solid' });
        }
      } else if (mark.kind === 'stop') {
        roughCanvas.circle(markX, markY, 6.5, { ...pen, roughness: 0.6, fill: style.paper, fillStyle: 'solid' });
      } else if (mark.kind === 'saddle') {
        roughCanvas.arc(markX - 4.5, markY, 7, 13, -Math.PI / 2, Math.PI / 2, false, pen);
        roughCanvas.arc(markX + 4.5, markY, 7, 13, Math.PI / 2, (Math.PI * 3) / 2, false, pen);
      } else {
        roughCanvas.polygon([[markX, markY - 6], [markX + 6.5, markY + 4.5], [markX - 6.5, markY + 4.5]], { ...pen, fill: ink, fillStyle: 'solid' });
      }
    });
  });
  const parkInk = mix(style.wood.patternColor ?? style.wood.color, text, 0.7);
  const clearer = (ink: string) => (scene.land.length ? ([0, 0.2, 0.4, 0.6, 0.8].map((share) => mix(ink, text, share)).find((tone) => colorGap(tone, style.paper) >= CLEAR_WIDE_NAME) ?? text) : ink);
  const [wideWater, wideRelief] = [clearer(waterInk), clearer(reliefInk)];
  const regionInk = mix(text, style.paper, 0.1);
  const labelInk = (role: string) => (role === 'water' ? wideWater : role === 'park' ? parkInk : role === 'region' ? regionInk : role === 'terrain' ? wideRelief : text);
  for (const label of labels) {
    steps.push(() =>
      drawLabel(context, label, beyond(middleOf(label)) ? paleInk(labelInk(label.role), style.paper) : labelInk(label.role), style.paper, settings.wobblyLabels ? Math.min(1.8, 0.7 + roughness * 0.4) : 0),
    );
  }
}
