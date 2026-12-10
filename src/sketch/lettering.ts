import { layoutLabels, drawLabel, type Placer } from '../labels';
import { icon, ICON_RADIUS } from '../doodles';
import { gridNumber } from '../kmgrid';
import type { Rect } from '../poster';
import type { Drawing } from './context';
import { doodleDrawer } from './doodling';
import { sceneContours } from './layers';
import type { Label, Point } from './scene';
import { mix } from './settings';

const MAXIMUM_ICONS = 40;
const ICON_SPACING = 34;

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

function drawIcons(drawing: Drawing, placer: Placer): void {
  const { scene, roughness, wobble, text, steps } = drawing;
  const drawDoodle = doodleDrawer(drawing);
  const radius = ICON_RADIUS + 1;
  const kept: Point[] = [];
  const shown = scene.pois
    .map((poi, index) => ({ poi, index }))
    .filter(({ poi: { point: [iconX, iconY] } }) => {
      if (kept.length >= MAXIMUM_ICONS) return false;
      if (kept.some(([keptX, keptY]) => Math.hypot(keptX - iconX, keptY - iconY) < ICON_SPACING * 2)) return false;
      if (!placer.tryAdd([[iconX - radius, iconY - radius, iconX + radius, iconY + radius]])) return false;
      kept.push([iconX, iconY]);
      return true;
    });
  for (const { poi, index } of shown) {
    steps.push(() => drawDoodle(`icon|${roughness}`, index, () => icon(poi.icon, poi.point, index + 1, wobble), text, text));
  }
}

export function drawNames(drawing: Drawing, placer: Placer): void {
  const { scene, style, settings, context, roughCanvas, roughness, decor, text, relief, reliefInk, steps } = drawing;
  const contourLabels =
    relief === 'contours' || relief === 'both'
      ? sceneContours(scene)
          .filter((contour) => contour.major)
          .map((contour): Label => ({ name: String(contour.height), kind: 'contour', points: contour.points }))
      : [];
  const labels = settings.labels ? layoutLabels(context, scene, placer, settings.labelScale, settings.labelFont, contourLabels) : [];

  if (settings.doodles) drawIcons(drawing, placer);

  const waterInk = style.water.patternColor ? mix(style.water.patternColor, text, 0.35) : text;
  labels.forEach((label, index) => {
    const mark = label.mark;
    if (!mark) return;
    steps.push(() => {
      const [markX, markY] = mark.point;
      const pen = { ...decor, seed: index + 501, stroke: text, strokeWidth: 1.2 };
      if (mark.kind === 'saddle') {
        roughCanvas.arc(markX - 4.5, markY, 7, 13, -Math.PI / 2, Math.PI / 2, false, pen);
        roughCanvas.arc(markX + 4.5, markY, 7, 13, Math.PI / 2, (Math.PI * 3) / 2, false, pen);
      } else {
        roughCanvas.polygon([[markX, markY - 6], [markX + 6.5, markY + 4.5], [markX - 6.5, markY + 4.5]], { ...pen, fill: text, fillStyle: 'solid' });
      }
    });
  });
  const labelInk = (role: string) => (role === 'water' ? waterInk : role === 'terrain' ? reliefInk : text);
  for (const label of labels) {
    steps.push(() =>
      drawLabel(context, label, labelInk(label.role), style.paper, settings.wobblyLabels ? Math.min(1.8, 0.7 + roughness * 0.4) : 0),
    );
  }
}
