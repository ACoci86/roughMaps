import { Placer, loadLabelFonts, loadMapFont } from '../labels';
import { drawPosterTitle, drawBorder, loadTitleFont, posterLayout, type PosterLayout, type Rect } from '../poster';
import { clearestBox, drawCompass, drawScaleBar, furnitureBoxes, townsUnder, type Box } from '../furniture';
import { drawPin, loadPinFonts, pinBoxes } from '../pins';
import { drawKilometre, drawRoute, MARK_REACH } from '../routes';
import { drawProfile, profileBox } from '../profile';
import { gridNote } from '../kmgrid';
import { drawLocator, locatorBox } from '../locator';
import { spaced } from '../shapes';
import { TERRAIN_CREDIT } from '../terrain';
import type { Drawing, Step } from './context';
import { drawGridNumbers, drawNames } from './lettering';
import { drawOutline } from './outline';
import type { Point } from './scene';
import { fade, focusColor, mix } from './settings';

const CREDIT_WIDTH = 165;
const CREDIT_DROP = 7;
const CREDIT_LINE = 16;
const CREDIT_GAP = 9;
const PIN_WEIGHT = 6;

function trimPaper({ style, settings, context, width, height }: Drawing, sheet: PosterLayout, trim: number): Step {
  const sheetWidth = width - trim * 2;
  const sheetHeight = height - trim * 2;
  return () => {
    const map = sheet.map;
    context.save();
    context.fillStyle = style.paper;
    if (settings.border || map.top > 0) context.fillRect(0, 0, width, trim);
    if (settings.border || map.bottom < sheetHeight) context.fillRect(0, height - trim, width, trim);
    if (settings.border || map.left > 0) context.fillRect(0, 0, trim, height);
    if (settings.border || map.right < sheetWidth) context.fillRect(width - trim, 0, trim, height);
    if (sheet.band) {
      const top = sheet.band.top + trim;
      const tall = sheet.band.bottom - sheet.band.top;
      context.fillRect(0, top, trim, tall);
      context.fillRect(width - trim, top, trim, tall);
    }
    context.restore();
  };
}

function credit({ style, settings, context, text }: Drawing, lines: string[], [rightX, bottomY]: readonly [number, number]): Step {
  return () => {
    const family = `"${settings.labelFont}", "Gaegu", sans-serif`;
    context.save();
    context.font = `13px ${family}`;
    const size = Math.min(13, (13 * CREDIT_WIDTH) / context.measureText(lines[0]).width);
    context.font = `${Math.round(size * 10) / 10}px ${family}`;
    context.textAlign = 'right';
    context.textBaseline = 'bottom';
    context.lineJoin = 'round';
    context.lineWidth = 5;
    context.strokeStyle = style.paper;
    context.fillStyle = text;
    lines.forEach((line, lineIndex) => context.strokeText(line, rightX, bottomY - size * 1.25 * lineIndex));
    lines.forEach((line, lineIndex) => context.fillText(line, rightX, bottomY - size * 1.25 * lineIndex));
    context.restore();
  };
}

export async function drawExtras(drawing: Drawing, preview: boolean, cancelled: () => boolean): Promise<boolean> {
  const { scene, style, settings, part, context, roughCanvas, width, height, decor, text, relief, kmGrid, steps, fixed } = drawing;
  const title =
    settings.poster && scene.title.trim()
      ? { title: scene.title.trim(), layout: settings.titleLayout, font: settings.titleFont, border: settings.border, coordsFont: settings.coordsFont }
      : null;
  const trim = scene.trim ?? 0;
  const sheetWidth = width - trim * 2;
  const sheetHeight = height - trim * 2;
  const creditLines = [
    ...(settings.credit ? ['© OpenStreetMap contributors', ...(relief === 'none' ? [] : [TERRAIN_CREDIT])] : []),
    ...(kmGrid ? [gridNote(kmGrid)] : []),
  ];
  const sheet = posterLayout(sheetWidth, sheetHeight, settings.border, title, creditLines.length && CREDIT_DROP + CREDIT_LINE * creditLines.length + CREDIT_GAP);
  const area: Rect = { left: sheet.map.left + trim, top: sheet.map.top + trim, right: sheet.map.right + trim, bottom: sheet.map.bottom + trim };
  const onSheet = (draw: () => void) => () => {
    context.save();
    context.translate(trim, trim);
    draw();
    context.restore();
  };
  const colors = { paper: style.paper, ink: text };
  const pins = scene.pins.filter(({ point: [pinX, pinY] }) => pinX > area.left && pinY > area.top && pinX < area.right && pinY < area.bottom);
  const creditAt = [area.right - 10, area.bottom - CREDIT_DROP] as const;

  await loadPinFonts(pins, scene.center, settings.labelFont, settings.pinScale);
  if (cancelled()) return false;
  const placer = new Placer(width, height);
  placer.add(sheet.reserved.map(([left, top, right, bottom]): [number, number, number, number] => [left + trim, top + trim, right + trim, bottom + trim]));
  if (trim) {
    placer.add([
      [0, 0, width, trim + 4],
      [0, height - trim - 4, width, height],
      [0, 0, trim + 4, height],
      [width - trim - 4, 0, width, height],
    ]);
  }
  const creditBox: Box | null = creditLines.length ? [creditAt[0] - (creditLines.length > 1 ? 215 : 175), creditAt[1] - CREDIT_LINE * creditLines.length, creditAt[0], creditAt[1]] : null;
  if (creditBox) placer.add([creditBox]);
  const furniture = settings.compass ? furnitureBoxes(sheetWidth, sheetHeight, area, scene.bearing) : [];
  placer.add(furniture);
  const taken = [...furniture, ...sheet.reserved.map(([left, top, right, bottom]): Box => [left + trim, top + trim, right + trim, bottom + trim]), ...(creditBox ? [creditBox] : [])];
  drawing.furniture = taken;
  const busy = [...scene.routes.flatMap(({ points }) => spaced(points, 10).map(({ x, y }): Point => [x, y])), ...pins.flatMap(({ point }) => Array<Point>(PIN_WEIGHT).fill(point))];
  const locator = settings.locator && !scene.land.length ? scene.locator : null;
  const locatorArea = locator ? clearestBox(locatorBox(area, locator, title && sheet.title && settings.titleLayout === 'corner' ? sheet.title.bottom + trim : 0), area, taken, busy) : null;
  if (locatorArea) placer.add([[locatorArea[0] - 4, locatorArea[1] - 4, locatorArea[2] + 4, locatorArea[3] + 4]]);
  const profile = settings.profile && !scene.land.length ? scene.profile : null;
  const profileArea = profile ? clearestBox(profileBox(area, settings.compass), area, [...taken, ...(locatorArea ? [locatorArea] : [])], busy) : null;
  if (profileArea) placer.add([profileArea]);
  placer.add(pinBoxes(context, pins, scene.center, area.right, settings.labelFont, settings.pinScale));
  drawing.coveredTowns = townsUnder(scene.towns, taken);
  placer.add(scene.towns.map(({ point: [townX, townY] }) => [townX - 7, townY - 7, townX + 7, townY + 7] as [number, number, number, number]));

  if (part !== 'frame') drawGridNumbers(drawing, placer, area);

  if (part !== 'frame') drawOutline(drawing);
  scene.routes.forEach((route, index) => steps.push(() => drawRoute(roughCanvas, route, index, colors, decor)));
  if (settings.kilometres) {
    const marks = scene.routes.flatMap(({ points, color, marks: along = [] }) => {
      placer.add([points[0], points[points.length - 1]].map(([x, y]) => [x - 7, y - 7, x + 7, y + 7] as [number, number, number, number]));
      return along.filter(({ point: [x, y] }) => placer.tryAdd([[x - MARK_REACH, y - MARK_REACH, x + MARK_REACH, y + MARK_REACH]])).map((mark) => ({ mark, color }));
    });
    marks.forEach(({ mark, color }, index) => steps.push(() => drawKilometre(context, roughCanvas, mark, color, index, colors, decor, settings.labelFont)));
  }

  if (part !== 'frame' && (settings.labels || settings.doodles)) {
    if (settings.labels) {
      await loadLabelFonts(scene, settings.labelFont);
      if (cancelled()) return false;
    }
    drawNames(drawing, placer);
  }

  await loadMapFont(settings.labelFont);
  if (cancelled()) return false;
  if (settings.compass) {
    fixed(() => drawCompass(context, roughCanvas, sheetWidth, sheetHeight, area, colors, decor, scene.bearing, settings.labelFont));
    fixed(() => drawScaleBar(context, roughCanvas, area, scene.zoom, scene.center[1], colors, decor, settings.labelFont));
  }
  if (locator && locatorArea) {
    fixed(() => drawLocator(roughCanvas, locator, locatorArea, colors, decor, focusColor(style), mix(text, style.paper, 0.55), mix(text, style.paper, 0.35)));
  }
  if (profile && profileArea) fixed(() => drawProfile(context, roughCanvas, profile, profileArea, colors, decor, settings.labelFont));

  pins.forEach((pin, index) => steps.push(() => drawPin(context, roughCanvas, pin, index, scene.center, area.right, colors, decor, settings.labelFont, settings.pinScale)));

  if (trim) fixed(trimPaper(drawing, sheet, trim));
  fixed(onSheet(() => drawBorder(context, roughCanvas, sheetWidth, sheetHeight, sheet, colors, decor)));
  if (title) {
    await loadTitleFont(title, scene.center);
    if (cancelled()) return false;
    fixed(onSheet(() => drawPosterTitle(context, roughCanvas, title, scene.center, sheet, colors, decor, settings.coords && !scene.world)));
  }
  fixed(onSheet(() => roughCanvas.rectangle(2, 2, sheetWidth - 4, sheetHeight - 4, { ...decor, stroke: text, strokeWidth: 2, seed: 1 })));
  if (trim && preview) {
    fixed(() => {
      context.save();
      context.strokeStyle = fade(text, 0.55);
      context.lineWidth = 1;
      context.setLineDash([5, 4]);
      context.strokeRect(trim, trim, sheetWidth, sheetHeight);
      context.restore();
    });
  }
  if (creditLines.length) fixed(credit(drawing, creditLines, creditAt));
  return true;
}
