import type { AreaPaint } from '../styles';
import { bandColor, type Hachure } from '../terrain';
import type { Areas } from './areas';
import type { Drawing } from './context';
import { sceneBands, sceneContours, sceneFields, sceneHachures, sceneRidges, sceneRipples } from './layers';
import { mix } from './settings';

const RIPPLE_WIDTHS = [1.1, 0.85, 0.6];

function drawBands(drawing: Drawing): void {
  const { scene, style, context, width, height, steps } = drawing;
  const stops = style.bands;
  const banded = drawing.relief !== 'none' && stops?.length ? sceneBands(scene) : null;
  if (!banded || !stops) return;
  steps.push(() => {
    context.save();
    context.fillStyle = bandColor(stops, banded.base + banded.interval / 2);
    context.fillRect(0, 0, width, height);
    context.restore();
  });
  for (const { level, top, rings } of banded.bands) {
    steps.push(() => {
      context.save();
      context.beginPath();
      for (const ring of rings) {
        context.moveTo(ring[0][0], ring[0][1]);
        for (let pointIndex = 1; pointIndex < ring.length; pointIndex++) context.lineTo(ring[pointIndex][0], ring[pointIndex][1]);
        context.closePath();
      }
      context.fillStyle = bandColor(stops, (level + top) / 2);
      context.fill('evenodd');
      context.restore();
    });
  }
}

function drawFields(drawing: Drawing, areas: Areas): void {
  const { style } = drawing;
  const tones = [mix(style.paper, style.park.color, 0.7), mix(style.paper, style.sand.color, 0.9), mix(style.park.color, style.sand.color, 0.5)];
  const fieldPaint = tones.map((color, toneIndex): AreaPaint => ({
    color,
    pattern: 'lines',
    patternColor: mix(color, style.ink, 0.4),
    gap: 3.5 + toneIndex,
    weight: 0.7,
  }));
  const pick = (id: number) => Math.imul(id + 1, 2654435761) >>> 0;
  areas('fields', sceneFields(drawing.scene), (id) => fieldPaint[pick(id) % 3], { turn: (id) => ((pick(id) >>> 3) % 2) * 90 });
}

export function drawRipples(drawing: Drawing): void {
  const { style, sketched, paint, line } = drawing;
  if (!drawing.settings.ripples) return;
  const rippleInk = mix(style.water.patternColor ?? style.water.color, style.ink, 0.5);
  sceneRipples(drawing.scene).forEach(({ points, closed, ring }, index) => {
    sketched(() => paint(line('ripple', [{ points, closed }], index), { stroke: rippleInk, strokeWidth: RIPPLE_WIDTHS[ring - 1] ?? 0.6 }));
  });
}

function drawHachures(drawing: Drawing): void {
  const { context, steps, relief, reliefInk } = drawing;
  const buckets = new Map<number, Hachure[]>();
  for (const stroke of sceneHachures(drawing.scene)) {
    const weight = Math.round(stroke.weight * 4) / 4;
    const list = buckets.get(weight);
    if (list) list.push(stroke);
    else buckets.set(weight, [stroke]);
  }
  const thinner = relief === 'both' ? 0.7 : 1;
  for (const [weight, list] of buckets) {
    steps.push(() => {
      context.save();
      context.strokeStyle = reliefInk;
      context.lineWidth = weight * thinner;
      context.lineCap = 'round';
      context.beginPath();
      for (const { from, to } of list) {
        context.moveTo(from[0], from[1]);
        context.lineTo(to[0], to[1]);
      }
      context.stroke();
      context.restore();
    });
  }
}

function drawReliefLines(drawing: Drawing): void {
  const { scene, relief, reliefInk, sketched, paint, line } = drawing;
  if (relief === 'hachures' || relief === 'both') drawHachures(drawing);
  if (relief === 'ridges') {
    sceneRidges(scene).forEach((points, index) => {
      sketched(() => paint(line('ridge', [{ points, closed: false }], index), { stroke: reliefInk, strokeWidth: 1 }));
    });
  }
  if (relief === 'contours' || relief === 'both') {
    sceneContours(scene).forEach((contour, index) => {
      sketched(() =>
        paint(line('contour', [{ points: contour.points, closed: contour.closed }], index), {
          stroke: reliefInk,
          strokeWidth: contour.major ? 1.1 : 0.55,
        }),
      );
    });
  }
}

export function drawGround(drawing: Drawing, areas: Areas): void {
  const { scene, style, settings } = drawing;
  drawBands(drawing);
  const icePaint: AreaPaint = style.ice ?? {
    color: mix(style.paper, '#ffffff', 0.5),
    pattern: 'lines',
    patternColor: mix(style.water.patternColor ?? style.water.color, style.paper, 0.35),
    gap: 7,
    weight: 0.6,
  };
  const rockPaint = style.rock;
  if (rockPaint) areas('rock', scene.rock, () => rockPaint);
  if (settings.fields) drawFields(drawing, areas);
  areas('sand', scene.sand, () => style.sand);
  areas('green', scene.green, () => style.park);
  areas('forest', scene.forest, () => style.wood);
  areas('ice', scene.ice, () => icePaint);
  areas('water', scene.water, () => style.water, { parts: scene.waterParts });
  if (!scene.land.length) drawRipples(drawing);
  drawReliefLines(drawing);
}
