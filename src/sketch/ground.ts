import type { AreaPaint, StyleSpec } from '../styles';
import { hash, onlyFill } from '../ink';
import { plantRows, rowAngle } from '../planting';
import { bandColor, type Hachure } from '../terrain';
import type { Areas } from './areas';
import type { Drawing } from './context';
import type { Shape } from './scene';
import { sceneBands, sceneContours, sceneFields, sceneHachures, sceneRidges, sceneRipples } from './layers';
import { drawCliffs, drawDryLakes, drawFalls, drawFerries, drawMilitary, drawRaces, drawReserves, drawWild } from './wild';
import { drawAllotments, drawFlowers, drawPlaygrounds, drawRunningTracks, drawShallows, drawSpeckles } from './gardens';
import { drawQuarries } from './quarries';
import { drawPitches } from './pitches';
import { drawDams, drawGraves, drawMarsh, drawRunways } from './sites';
import { colorGap, fade, lineInk, mix, vividness } from './settings';

const LIVELY_ROOF = 30;
const CLEAR_ROOF = 60;
const CAMPUS_SHAKE = 1.2;
const VINE_PENS = [0.8, 1.15, 1.5];
const RIPPLE_WIDTHS = [1.1, 0.85, 0.6];
const STREAM_WIDTHS: Record<string, number> = { river: 5, canal: 4.5, stream: 2, ditch: 1.2, drain: 1.2 };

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

const livelyRoof = (style: StyleSpec) => style.buildings.find((color) => vividness(color) >= LIVELY_ROOF && colorGap(color, style.paper) >= CLEAR_ROOF);

function drawSettled({ scene, style, context, steps }: Drawing): void {
  const settled = scene.settled ?? [];
  if (!settled.length) return;
  const roof = livelyRoof(style);
  steps.push(() => {
    context.save();
    context.beginPath();
    for (const { points } of settled.flat()) {
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
    }
    context.fillStyle = roof ? fade(roof, 0.34) : fade(lineInk(style), 0.13);
    context.fill();
    context.restore();
  });
}

function drawGrounds({ scene, style, context, steps }: Drawing): void {
  const grounds = scene.grounds ?? [];
  if (!grounds.length) return;
  const lively = livelyRoof(style);
  steps.push(() => {
    context.save();
    context.lineJoin = 'round';
    context.beginPath();
    for (const { points } of grounds.flat()) {
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
    }
    for (const wash of [fade(style.paper, 0.46), lively ? fade(lively, 0.17) : fade(lineInk(style), 0.08)]) {
      context.fillStyle = wash;
      context.fill('evenodd');
    }
    context.strokeStyle = fade(lineInk(style), 0.55);
    context.lineWidth = 0.9;
    context.stroke();
    context.restore();
  });
}

function drawCampuses({ scene, style, context, steps }: Drawing): void {
  const campuses = scene.campuses ?? [];
  if (!campuses.length) return;
  const lively = livelyRoof(style);
  steps.push(() => {
    context.save();
    context.lineJoin = 'round';
    context.beginPath();
    for (const { points, key = 0 } of campuses.flat()) {
      points.forEach(([x, y], index) => {
        const shake = (place: number) => (hash((key % 1000) + index * 1.7 + place) - 0.5) * CAMPUS_SHAKE;
        if (index) context.lineTo(x + shake(0.2), y + shake(0.6));
        else context.moveTo(x, y);
      });
      context.closePath();
    }
    context.fillStyle = lively ? fade(lively, 0.15) : fade(lineInk(style), 0.07);
    context.fill('evenodd');
    context.strokeStyle = fade(lineInk(style), 0.38);
    context.lineWidth = 0.8;
    context.stroke();
    context.restore();
  });
}

export function drawRipples(drawing: Drawing): void {
  const { style, sketched, paint, line } = drawing;
  if (!drawing.settings.ripples) return;
  const rippleInk = mix(style.water.patternColor ?? style.water.color, style.ink, 0.5);
  sceneRipples(drawing.scene).forEach(({ points, closed, ring }, index) => {
    sketched(() => paint(line('ripple', [{ points, closed }], index), { stroke: rippleInk, strokeWidth: RIPPLE_WIDTHS[ring - 1] ?? 0.6 }));
  });
}

function drawPlanted(drawing: Drawing, layer: string, list: Shape[], draw: (shape: Shape, leaf: string, size: number) => void): void {
  const { scene, style, roughness, wobble, steps, sketched, shaped, paint } = drawing;
  const leaf = mix(style.wood.patternColor ?? style.wood.color, style.ink, 0.35);
  const soil = fade(style.park.color, 0.45);
  const size = Math.min(1.5, Math.max(0.75, 2 ** ((scene.zoom - 15) * 0.6)));
  list.forEach((shape, index) => {
    sketched(() => {
      const bed = shaped(`${layer}|bed|${roughness}`, index, shape, {
        ...wobble,
        roughness: 0.8 * roughness,
        seed: (shape[0].key ?? index) + 1,
        stroke: 'none',
        fill: '#000',
        fillStyle: 'solid',
      });
      paint(onlyFill(bed), { stroke: 'none', fill: soil });
    });
    steps.push(() => draw(shape, leaf, size));
  });
}

function drawVines(drawing: Drawing): void {
  const { scene, context, width, height } = drawing;
  drawPlanted(drawing, 'vines', scene.vines ?? [], (shape, leaf, size) => {
    const angle = rowAngle(shape);
    const plants = plantRows(shape, angle, 6.2 * size, 4.4 * size, width, height);
    context.save();
    context.strokeStyle = leaf;
    context.lineCap = 'round';
    VINE_PENS.forEach((pen, penIndex) => {
      context.lineWidth = pen * size;
      context.beginPath();
      for (const { x, y, seed } of plants) {
        if (Math.floor(hash(seed + 0.8) * VINE_PENS.length) !== penIndex) continue;
        const reach = (1 + 0.8 * hash(seed + 0.2)) * size;
        const turn = angle + (hash(seed + 0.6) - 0.5) * 0.7;
        const [reachX, reachY] = [Math.cos(turn) * reach, Math.sin(turn) * reach];
        const bend = 0.75 * size;
        context.moveTo(x - reachX, y - reachY);
        context.bezierCurveTo(x - reachX / 3, y - reachY / 3 - bend, x + reachX / 3, y + reachY / 3 - bend, x + reachX, y + reachY);
      }
      context.stroke();
    });
    context.restore();
  });
}

function drawOrchards(drawing: Drawing): void {
  const { scene, context, width, height } = drawing;
  drawPlanted(drawing, 'orchards', scene.orchards ?? [], (shape, leaf, size) => {
    context.save();
    context.strokeStyle = leaf;
    context.fillStyle = fade(leaf, 0.35);
    context.lineWidth = 0.9 * size;
    context.beginPath();
    for (const { x, y, seed } of plantRows(shape, rowAngle(shape), 9.5 * size, 9.5 * size, width, height)) {
      const reach = (1.9 + 0.9 * hash(seed + 0.2)) * size;
      const rise = reach * (1.2 + 0.25 * hash(seed + 0.6));
      const lean = (hash(seed + 0.9) - 0.5) * reach * 0.5;
      context.moveTo(x - reach, y);
      context.bezierCurveTo(x - reach + lean, y - rise, x + reach + lean, y - rise, x + reach, y);
      context.bezierCurveTo(x + reach - lean, y + rise, x - reach - lean, y + rise, x - reach, y + lean * 0.4);
    }
    context.fill();
    context.stroke();
    context.restore();
  });
}

function streamPen(style: StyleSpec): { ink: string; clear: boolean; banks: boolean } {
  const { color, patternColor } = style.water;
  const wave = patternColor ?? style.ink;
  if (colorGap(color, style.paper) < 60) return { ink: wave, clear: true, banks: colorGap(wave, style.ink) < 100 || colorGap(wave, style.road.fill) < 60 };
  const bold = patternColor && colorGap(patternColor, style.paper) > colorGap(color, style.paper) ? patternColor : mix(color, style.ink, 0.15);
  return { ink: bold, clear: false, banks: false };
}

function drawStreams(drawing: Drawing): void {
  const { scene, style, sketched, paint, line } = drawing;
  const { ink, clear, banks } = streamPen(style);
  const scale = 2 ** (scene.zoom - 16);
  const streams = (scene.streams ?? []).map((stream, index) => {
    const full = STREAM_WIDTHS[stream.kind] ?? STREAM_WIDTHS.stream;
    return { ...stream, index, width: Math.max(banks ? 1.2 + full * 0.5 : 0.7 + full * 0.25, full * scale) };
  });
  const pass = (stroke: string, extra: number, dashed: boolean) => {
    for (const { shape, dry, index, width } of streams) {
      sketched(() =>
        paint(line('stream', shape, index), { stroke, strokeWidth: width + extra, strokeLineDash: dry && dashed ? [7, 4] : undefined }),
      );
    }
  };
  if (clear) pass(style.paper, banks ? 5 : 3, false);
  if (banks) pass(ink, 2, false);
  pass(banks ? style.water.color : ink, 0, !banks);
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

export function icePaint(style: StyleSpec): AreaPaint {
  return (
    style.ice ?? {
      color: mix(style.paper, '#ffffff', 0.5),
      pattern: 'lines',
      patternColor: mix(style.water.patternColor ?? style.water.color, style.paper, 0.35),
      gap: 7,
      weight: 0.6,
    }
  );
}

export function drawGround(drawing: Drawing, areas: Areas): void {
  const { scene, style, settings } = drawing;
  drawBands(drawing);
  const rockPaint = style.rock;
  if (rockPaint) areas('rock', scene.rock, () => rockPaint);
  drawSettled(drawing);
  if (settings.fields) drawFields(drawing, areas);
  drawVines(drawing);
  drawOrchards(drawing);
  areas('sand', scene.sand, () => style.sand);
  drawSpeckles(drawing);
  drawCampuses(drawing);
  areas('green', scene.green, () => style.park);
  drawGrounds(drawing);
  areas('forest', scene.forest, () => style.wood);
  if (!scene.land.length) areas('ice', scene.ice, () => icePaint(style));
  drawQuarries(drawing);
  drawWild(drawing);
  drawGraves(drawing, areas);
  drawAllotments(drawing);
  drawRunningTracks(drawing);
  drawPitches(drawing);
  drawPlaygrounds(drawing);
  drawFlowers(drawing);
  drawMarsh(drawing);
  drawDryLakes(drawing);
  drawStreams(drawing);
  drawRunways(drawing, areas);
  drawRaces(drawing);
  areas('water', scene.water, () => style.water, { parts: scene.waterParts });
  if (!scene.land.length) drawRipples(drawing);
  drawDams(drawing);
  drawShallows(drawing);
  drawReserves(drawing);
  drawMilitary(drawing);
  drawCliffs(drawing);
  drawFalls(drawing);
  drawFerries(drawing);
  drawReliefLines(drawing);
}
