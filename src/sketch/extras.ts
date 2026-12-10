import { Placer, loadLabelFonts, loadMapFont } from '../labels';
import { drawPosterTitle, drawBorder, loadTitleFont, posterLayout, type PosterLayout, type Rect } from '../poster';
import { drawCompass, drawScaleBar, furnitureBoxes } from '../furniture';
import { drawPin, loadPinFonts, pinBoxes } from '../pins';
import { drawRoute } from '../routes';
import { drawProfile, profileBox } from '../profile';
import { gridNote } from '../kmgrid';
import { drawLocator, locatorBox } from '../locator';
import { TERRAIN_CREDIT } from '../terrain';
import type { Drawing, Step } from './context';
import { drawGridNumbers, drawNames } from './lettering';
import { fade, focusColor, mix } from './settings';

const CREDIT_WIDTH = 165;

function trimPaper({ style, settings, ctx, width, height }: Drawing, sheet: PosterLayout, trim: number): Step {
  const sheetW = width - trim * 2;
  const sheetH = height - trim * 2;
  return () => {
    const map = sheet.map;
    ctx.save();
    ctx.fillStyle = style.paper;
    if (settings.border || map.y0 > 0) ctx.fillRect(0, 0, width, trim);
    if (settings.border || map.y1 < sheetH) ctx.fillRect(0, height - trim, width, trim);
    if (settings.border || map.x0 > 0) ctx.fillRect(0, 0, trim, height);
    if (settings.border || map.x1 < sheetW) ctx.fillRect(width - trim, 0, trim, height);
    if (sheet.band) {
      const top = sheet.band.y0 + trim;
      const tall = sheet.band.y1 - sheet.band.y0;
      ctx.fillRect(0, top, trim, tall);
      ctx.fillRect(width - trim, top, trim, tall);
    }
    ctx.restore();
  };
}

function credit({ style, settings, ctx, text }: Drawing, lines: string[], [x, y]: readonly [number, number]): Step {
  return () => {
    const family = `"${settings.labelFont}", "Gaegu", sans-serif`;
    ctx.save();
    ctx.font = `13px ${family}`;
    const size = Math.min(13, (13 * CREDIT_WIDTH) / ctx.measureText(lines[0]).width);
    ctx.font = `${Math.round(size * 10) / 10}px ${family}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3;
    ctx.strokeStyle = style.paper;
    ctx.fillStyle = text;
    lines.forEach((line, k) => {
      ctx.strokeText(line, x, y - size * 1.25 * k);
      ctx.fillText(line, x, y - size * 1.25 * k);
    });
    ctx.restore();
  };
}

export async function drawExtras(d: Drawing, preview: boolean, cancelled: () => boolean): Promise<boolean> {
  const { scene, style, settings, part, ctx, rc, width, height, decor, text, relief, kmGrid, steps, fixed } = d;
  const title =
    settings.poster && scene.title.trim()
      ? { title: scene.title.trim(), layout: settings.titleLayout, font: settings.titleFont, border: settings.border, coordsFont: settings.coordsFont }
      : null;
  const trim = scene.trim ?? 0;
  const sheetW = width - trim * 2;
  const sheetH = height - trim * 2;
  const sheet = posterLayout(sheetW, sheetH, settings.border, title);
  const area: Rect = { x0: sheet.map.x0 + trim, y0: sheet.map.y0 + trim, x1: sheet.map.x1 + trim, y1: sheet.map.y1 + trim };
  const onSheet = (draw: () => void) => () => {
    ctx.save();
    ctx.translate(trim, trim);
    draw();
    ctx.restore();
  };
  const colors = { paper: style.paper, ink: text };
  const pins = scene.pins.filter(({ point: [x, y] }) => x > area.x0 && y > area.y0 && x < area.x1 && y < area.y1);
  const creditAt = [area.x1 - 10, area.y1 - 7] as const;

  await loadPinFonts(pins, scene.center, settings.labelFont, settings.pinScale);
  if (cancelled()) return false;
  const placer = new Placer(width, height);
  placer.add(sheet.reserved.map(([a, b, c, e]): [number, number, number, number] => [a + trim, b + trim, c + trim, e + trim]));
  if (trim) {
    placer.add([
      [0, 0, width, trim + 4],
      [0, height - trim - 4, width, height],
      [0, 0, trim + 4, height],
      [width - trim - 4, 0, width, height],
    ]);
  }
  const creditLines = [
    ...(settings.credit ? ['© OpenStreetMap contributors', ...(relief === 'none' ? [] : [TERRAIN_CREDIT])] : []),
    ...(kmGrid ? [gridNote(kmGrid)] : []),
  ];
  if (creditLines.length) {
    placer.add([[creditAt[0] - (creditLines.length > 1 ? 215 : 175), creditAt[1] - 16 * creditLines.length, creditAt[0], creditAt[1]]]);
  }
  if (settings.compass) placer.add(furnitureBoxes(sheetW, sheetH, area, scene.bearing));
  const locator = settings.locator && !scene.land.length ? scene.locator : null;
  const locatorArea = locator ? locatorBox(area, locator, title && sheet.title && settings.titleLayout === 'corner' ? sheet.title.y1 + trim : 0) : null;
  if (locatorArea) placer.add([[locatorArea[0] - 4, locatorArea[1] - 4, locatorArea[2] + 4, locatorArea[3] + 4]]);
  const profile = settings.profile && !scene.land.length ? scene.profile : null;
  const profileArea = profile ? profileBox(area, settings.compass) : null;
  if (profileArea) placer.add([profileArea]);
  placer.add(pinBoxes(ctx, pins, scene.center, area.x1, settings.labelFont, settings.pinScale));
  placer.add(scene.towns.map(({ point: [x, y] }) => [x - 7, y - 7, x + 7, y + 7] as [number, number, number, number]));

  if (part !== 'frame') drawGridNumbers(d, placer, area);

  scene.routes.forEach((route, i) => steps.push(() => drawRoute(rc, route, i, colors, decor)));

  if (part !== 'frame' && (settings.labels || settings.doodles)) {
    if (settings.labels) {
      await loadLabelFonts(scene, settings.labelFont);
      if (cancelled()) return false;
    }
    drawNames(d, placer);
  }

  await loadMapFont(settings.labelFont);
  if (cancelled()) return false;
  if (settings.compass) {
    fixed(() => drawCompass(ctx, rc, sheetW, sheetH, area, colors, decor, scene.bearing, settings.labelFont));
    fixed(() => drawScaleBar(ctx, rc, area, scene.zoom, scene.center[1], colors, decor, settings.labelFont));
  }
  if (locator && locatorArea) {
    fixed(() => drawLocator(rc, locator, locatorArea, colors, decor, focusColor(style), mix(text, style.paper, 0.55), mix(text, style.paper, 0.35)));
  }
  if (profile && profileArea) fixed(() => drawProfile(ctx, rc, profile, profileArea, colors, decor, settings.labelFont));

  pins.forEach((pin, i) => steps.push(() => drawPin(ctx, rc, pin, i, scene.center, area.x1, colors, decor, settings.labelFont, settings.pinScale)));

  if (trim) fixed(trimPaper(d, sheet, trim));
  fixed(onSheet(() => drawBorder(ctx, rc, sheetW, sheetH, sheet, colors, decor)));
  if (title) {
    await loadTitleFont(title, scene.center);
    if (cancelled()) return false;
    fixed(onSheet(() => drawPosterTitle(ctx, rc, title, scene.center, sheet, colors, decor, settings.coords)));
  }
  fixed(onSheet(() => rc.rectangle(2, 2, sheetW - 4, sheetH - 4, { ...decor, stroke: text, strokeWidth: 2, seed: 1 })));
  if (trim && preview) {
    fixed(() => {
      ctx.save();
      ctx.strokeStyle = fade(text, 0.55);
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.strokeRect(trim, trim, sheetW, sheetH);
      ctx.restore();
    });
  }
  if (creditLines.length) fixed(credit(d, creditLines, creditAt));
  return true;
}
