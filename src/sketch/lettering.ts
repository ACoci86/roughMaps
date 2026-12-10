import { layoutLabels, drawLabel, type Placer } from '../labels';
import { icon, ICON_RADIUS } from '../doodles';
import { gridNumber } from '../kmgrid';
import type { Rect } from '../poster';
import type { Drawing } from './context';
import { doodleDrawer } from './doodling';
import { sceneContours } from './layers';
import type { Label, Point } from './scene';
import { mix } from './settings';

const MAX_ICONS = 40;
const ICON_SPACING = 34;

export function drawGridNumbers(d: Drawing, placer: Placer, area: Rect): void {
  const { style, settings, ctx, kmGrid, steps } = d;
  const gridInk = style.kmGrid;
  if (!kmGrid || !gridInk) return;
  const gridFont = `700 11px "${settings.labelFont}", "Gaegu", sans-serif`;
  ctx.save();
  ctx.font = gridFont;
  for (const { from, to, value, axis } of kmGrid.lines) {
    const east = axis === 'east';
    const span = east ? to[1] - from[1] : to[0] - from[0];
    if (!span) continue;
    const fixedAt = east ? area.y0 + 13 : area.x0 + 14;
    const t = (fixedAt - (east ? from[1] : from[0])) / span;
    const at: Point = east ? [from[0] + t * (to[0] - from[0]), fixedAt] : [fixedAt, from[1] + t * (to[1] - from[1])];
    if (at[0] < area.x0 + 8 || at[0] > area.x1 - 8 || at[1] < area.y0 + 6 || at[1] > area.y1 - 8) continue;
    const label = gridNumber(value);
    const half = ctx.measureText(label).width / 2 + 2;
    if (!placer.tryAdd([[at[0] - half, at[1] - 7, at[0] + half, at[1] + 7]])) continue;
    steps.push(() => {
      ctx.save();
      ctx.font = gridFont;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = style.paper;
      ctx.fillStyle = gridInk;
      ctx.strokeText(label, at[0], at[1]);
      ctx.fillText(label, at[0], at[1]);
      ctx.restore();
    });
  }
  ctx.restore();
}

function drawIcons(d: Drawing, placer: Placer): void {
  const { scene, roughness, wobble, text, steps } = d;
  const drawDoodle = doodleDrawer(d);
  const r = ICON_RADIUS + 1;
  const kept: Point[] = [];
  const shown = scene.pois
    .map((poi, i) => ({ poi, i }))
    .filter(({ poi: { point: [x, y] } }) => {
      if (kept.length >= MAX_ICONS) return false;
      if (kept.some(([kx, ky]) => Math.hypot(kx - x, ky - y) < ICON_SPACING * 2)) return false;
      if (!placer.tryAdd([[x - r, y - r, x + r, y + r]])) return false;
      kept.push([x, y]);
      return true;
    });
  for (const { poi, i } of shown) {
    steps.push(() => drawDoodle(`icon|${roughness}`, i, () => icon(poi.icon, poi.point, i + 1, wobble), text, text));
  }
}

export function drawNames(d: Drawing, placer: Placer): void {
  const { scene, style, settings, ctx, rc, roughness, decor, text, relief, reliefInk, steps } = d;
  const contourLabels =
    relief === 'contours' || relief === 'both'
      ? sceneContours(scene)
          .filter((c) => c.major)
          .map((c): Label => ({ name: String(c.height), kind: 'contour', points: c.points }))
      : [];
  const labels = settings.labels ? layoutLabels(ctx, scene, placer, settings.labelScale, settings.labelFont, contourLabels) : [];

  if (settings.doodles) drawIcons(d, placer);

  const waterInk = style.water.patternColor ? mix(style.water.patternColor, text, 0.35) : text;
  labels.forEach((label, i) => {
    const mark = label.mark;
    if (!mark) return;
    steps.push(() => {
      const [x, y] = mark.point;
      const pen = { ...decor, seed: i + 501, stroke: text, strokeWidth: 1.2 };
      if (mark.kind === 'saddle') {
        rc.arc(x - 4.5, y, 7, 13, -Math.PI / 2, Math.PI / 2, false, pen);
        rc.arc(x + 4.5, y, 7, 13, Math.PI / 2, (Math.PI * 3) / 2, false, pen);
      } else {
        rc.polygon([[x, y - 6], [x + 6.5, y + 4.5], [x - 6.5, y + 4.5]], { ...pen, fill: text, fillStyle: 'solid' });
      }
    });
  });
  const labelInk = (role: string) => (role === 'water' ? waterInk : role === 'terrain' ? reliefInk : text);
  for (const label of labels) {
    steps.push(() =>
      drawLabel(ctx, label, labelInk(label.role), style.paper, settings.wobblyLabels ? Math.min(1.8, 0.7 + roughness * 0.4) : 0),
    );
  }
}
