import rough from 'roughjs';
import type { Drawable, OpSet, Options } from 'roughjs/bin/core';
import type { StyleSpec } from './styles';
import { loadFont } from './fonts';
import { strokeFonts } from './hershey';
import { inkLines, onlyLines } from './ink';
import { resolveOptions, roughPath } from './roughpath';
import { makeShapes } from './shapepool';
import { areaPainter } from './sketch/areas';
import type { Drawing, Placed, SketchPart, Step } from './sketch/context';
import { drawCountry } from './sketch/country';
import { drawTrees } from './sketch/doodling';
import { drawFlags } from './sketch/wild';
import { drawExtras } from './sketch/extras';
import { drawGround } from './sketch/ground';
import type { Point, Scene, Shape } from './sketch/scene';
import { DEFAULT_SETTINGS, terrainInk, type SketchSettings } from './sketch/settings';
import { drawStreets } from './sketch/streets';
import { beyondOutline } from './sketch/outline';
import { isHidden } from './signs';
import { DEVELOPMENT, milliseconds } from './sketch/timing';

export { prepareScene, buildingAt, highlightShapes, type Point, type Label, type Poi, type Peak, type Scene } from './sketch/scene';
export { DEFAULT_SETTINGS, patternFill, terrainInk, type AreaFill, type AreaDensity, type SketchSettings } from './sketch/settings';
export { sceneContours } from './sketch/layers';
export type { SketchPart } from './sketch/context';

type Wanted = { key: string; index: number; shape: Shape; options: Options };
type Kept = { shape: Shape; drawable: Drawable; used: number };

const BLANK: Placed = { shape: 'path', sets: [], options: resolveOptions({}) };
const HELPER_MINIMUM = 250;
const KEEP_SCENES = 2;
const KEEP_PER_SHAPE = 4;
const SAME_SPOT = 0.01;
const LONGEST_STROKE = 20000;
const shapeCache = new WeakMap<Scene, Map<string, Placed[]>>();
const kept = new Map<string, Map<number, Kept[]>>();
const keptView = { zoom: NaN, bearing: NaN, scenes: 0 };
const sceneNumbers = new WeakMap<Scene, number>();
const jobs = new WeakMap<HTMLCanvasElement, number>();

export function cancelSketch(canvas: HTMLCanvasElement): void {
  jobs.set(canvas, (jobs.get(canvas) ?? 0) + 1);
}

function sceneNumber(scene: Scene): number {
  const known = sceneNumbers.get(scene);
  if (known !== undefined) return known;
  const number = ++keptView.scenes;
  sceneNumbers.set(scene, number);
  if (scene.zoom !== keptView.zoom || scene.bearing !== keptView.bearing) {
    kept.clear();
    keptView.zoom = scene.zoom;
    keptView.bearing = scene.bearing;
    return number;
  }
  for (const byShape of kept.values()) {
    for (const [id, list] of byShape) {
      const recent = list.filter((entry) => entry.used >= number - KEEP_SCENES);
      if (recent.length) byShape.set(id, recent);
      else byShape.delete(id);
    }
  }
  return number;
}

function offsetBetween(from: Shape, to: Shape): Point | null {
  const start = from[0]?.points[0];
  const end = to[0]?.points[0];
  if (!start || !end || from.length !== to.length) return null;
  const offsetX = end[0] - start[0];
  const offsetY = end[1] - start[1];
  for (let lineIndex = 0; lineIndex < from.length; lineIndex++) {
    const fromPoints = from[lineIndex].points;
    const toPoints = to[lineIndex].points;
    if (fromPoints.length !== toPoints.length || from[lineIndex].closed !== to[lineIndex].closed) return null;
    for (let pointIndex = 0; pointIndex < fromPoints.length; pointIndex++) {
      if (
        Math.abs(toPoints[pointIndex][0] - fromPoints[pointIndex][0] - offsetX) > SAME_SPOT ||
        Math.abs(toPoints[pointIndex][1] - fromPoints[pointIndex][1] - offsetY) > SAME_SPOT
      )
        return null;
    }
  }
  return [offsetX, offsetY];
}

function reuse(key: string, shape: Shape, number: number): Placed | undefined {
  const id = shape[0]?.key;
  const list = id === undefined ? undefined : kept.get(key)?.get(id);
  for (const entry of list ?? []) {
    const offset = offsetBetween(entry.shape, shape);
    if (!offset) continue;
    entry.used = Math.max(entry.used, number);
    return offset[0] || offset[1] ? { ...entry.drawable, shift: offset } : entry.drawable;
  }
  return undefined;
}

function remember(key: string, shape: Shape, drawable: Drawable, number: number): void {
  const id = shape[0]?.key;
  if (id === undefined) return;
  let byShape = kept.get(key);
  if (!byShape) kept.set(key, (byShape = new Map()));
  const list = byShape.get(id);
  const entry = { shape, drawable, used: number };
  if (!list) byShape.set(id, [entry]);
  else if (list.push(entry) > KEEP_PER_SHAPE) list.shift();
}

type Yielding = { yield?: () => Promise<void> };

function pause(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: Yielding }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => {
    const { port1: receiver, port2: sender } = new MessageChannel();
    receiver.onmessage = () => {
      receiver.close();
      resolve();
    };
    sender.postMessage(null);
  });
}

function shortStrokes(set: OpSet): OpSet[] {
  const { type, ops } = set;
  if (type !== 'fillSketch' || ops.length <= LONGEST_STROKE) return [set];
  const parts: OpSet[] = [];
  let from = 0;
  for (let index = LONGEST_STROKE; index < ops.length; index++) {
    if (ops[index].op !== 'move' || index - from < LONGEST_STROKE) continue;
    parts.push({ type, ops: ops.slice(from, index) });
    from = index;
  }
  return [...parts, { type, ops: ops.slice(from) }];
}

export async function drawSketch(
  canvas: HTMLCanvasElement,
  scene: Scene,
  style: StyleSpec,
  settings: SketchSettings = DEFAULT_SETTINGS,
  output?: { width: number; height: number },
  part: SketchPart = 'all',
): Promise<boolean> {
  const job = output ? null : (jobs.get(canvas) ?? 0) + 1;
  if (job !== null) jobs.set(canvas, job);
  const cancelled = () => job !== null && jobs.get(canvas) !== job;
  await Promise.all([settings.labelFont, settings.titleFont, settings.coordsFont].map(loadFont));
  const started = performance.now();
  const { roughness } = settings;
  const { width, height } = scene;
  const ratio = output ? Math.min(output.width / width, output.height / height) : window.devicePixelRatio || 1;
  canvas.width = output ? output.width : Math.round(width * ratio);
  canvas.height = output ? output.height : Math.round(height * ratio);

  const roughCanvas = rough.canvas(canvas);
  const context = canvas.getContext('2d')!;
  strokeFonts(context);
  if (part !== 'frame') {
    context.fillStyle = style.paper;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);

  const cache = shapeCache.get(scene) ?? new Map<string, Placed[]>();
  shapeCache.set(scene, cache);
  const number = sceneNumber(scene);
  let shapeTime = 0;
  let made = 0;
  let reused = 0;
  let helped = 0;
  let helperTime = 0;
  let planning = false;
  const wanted: Wanted[] = [];
  const asked = new Set<string>();
  const shaped = (key: string, index: number, shape: Shape, options: Options): Placed => {
    let list = cache.get(key);
    if (!list) cache.set(key, (list = []));
    const ready = list[index];
    if (ready) return ready;
    const known = reuse(key, shape, number);
    if (known) {
      reused++;
      return (list[index] = known);
    }
    if (planning) {
      const mark = `${key}#${index}`;
      if (!asked.has(mark)) {
        asked.add(mark);
        wanted.push({ key, index, shape, options });
      }
      return BLANK;
    }
    const from = performance.now();
    const drawable = roughPath(shape, options);
    shapeTime += performance.now() - from;
    made++;
    remember(key, shape, drawable, number);
    return (list[index] = drawable);
  };
  const moved = (drawable: Placed, draw: () => void) => {
    if (planning) return;
    const shift = drawable.shift;
    if (!shift) return draw();
    context.save();
    context.translate(shift[0], shift[1]);
    draw();
    context.restore();
  };
  const wobble = { roughness, bowing: roughness };
  const steps: Step[] = [];
  const shapeSteps: Step[] = [];
  const fixedSteps = new Set<Step>();
  const outlineWidth = style.outline * settings.strokeWidth;
  const gridInk = style.kmGrid;
  const beyond = beyondOutline(scene);
  if (part !== 'frame') scene.signs = [];
  const drawing: Drawing = {
    scene,
    style,
    settings,
    part,
    context,
    roughCanvas,
    width,
    height,
    roughness,
    wobble,
    decor: settings.cleanExtras
      ? { roughness: 0, bowing: 0, disableMultiStroke: true, disableMultiStrokeFill: true }
      : { roughness: 1, bowing: 1 },
    text: style.text ?? style.ink,
    names: [],
    furniture: [],
    shownNames: null,
    coveredTowns: new Set(),
    shows: (name, at, box) => {
      if (beyond(at) || isHidden(scene, name, at)) return false;
      scene.signs?.push({ name, at, boxes: [box] });
      return true;
    },
    outlineWidth,
    hasOutline: outlineWidth > 0,
    inked: settings.inked,
    relief: scene.terrain && !scene.land.length ? settings.terrain : 'none',
    reliefInk: terrainInk(style),
    kmGrid: gridInk && scene.kmGrid && !scene.land.length ? scene.kmGrid : null,
    steps,
    sketched: (step) => {
      shapeSteps.push(step);
      steps.push(step);
    },
    fixed: (step) => {
      if (part === 'map') return;
      fixedSteps.add(step);
      steps.push(step);
    },
    shaped,
    paint: (drawable, options) => moved(drawable, () => roughCanvas.draw({ ...drawable, sets: drawable.sets.flatMap(shortStrokes), options: { ...drawable.options, ...options } })),
    ink: (drawable, pen, seed, color = style.ink) => moved(drawable, () => inkLines(context, onlyLines(drawable), color, pen, seed)),
    line: (layer, shape, index) =>
      shaped(`${layer}|line|${roughness}`, index, shape, {
        ...wobble,
        seed: (shape[0]?.key ?? index) + 1,
        stroke: '#000',
        disableMultiStroke: true,
        preserveVertices: true,
      }),
  };

  const areas = areaPainter(drawing);
  drawGround(drawing, areas);
  if (scene.land.length) drawCountry(drawing, areas);
  if (settings.doodles) {
    drawTrees(drawing);
    drawFlags(drawing);
  }
  drawStreets(drawing, areas);

  let helpers: Promise<void> | null = null;
  if (part !== 'frame') {
    planning = true;
    try {
      for (const step of shapeSteps) step();
    } finally {
      planning = false;
    }
    if (wanted.length >= HELPER_MINIMUM) {
      const sent = performance.now();
      helpers = makeShapes(
        wanted.map(({ shape, options }) => ({ lines: shape, options })),
        (wantedIndex, drawable) => {
          const { key, index, shape } = wanted[wantedIndex];
          cache.get(key)![index] = drawable;
          remember(key, shape, drawable, number);
          helped++;
        },
      ).then(() => {
        helperTime = performance.now() - sent;
      });
    }
  }

  if (!(await drawExtras(drawing, !output, cancelled))) return false;
  if (helpers) {
    await helpers;
    if (cancelled()) return false;
  }

  const todo = part === 'frame' ? steps.filter((step) => fixedSteps.has(step)) : steps;
  const looping = performance.now();
  let working = 0;
  let stepIndex = 0;
  while (stepIndex < todo.length) {
    const from = performance.now();
    const until = from + 12;
    while (stepIndex < todo.length && performance.now() < until) todo[stepIndex++]();
    working += performance.now() - from;
    if (stepIndex < todo.length) {
      await pause();
      if (cancelled()) return false;
    }
  }
  if (DEVELOPMENT && part !== 'frame') {
    const ended = performance.now();
    console.info(
      `[sketch] ${output ? 'export' : 'preview'} took ${milliseconds(ended - started)}: ` +
        `setup ${milliseconds(looping - started)}, helpers ${milliseconds(helperTime)} (${helped} shapes), ` +
        `shapes here ${milliseconds(shapeTime)} (${made} made, ${reused} reused), ` +
        `painting ${milliseconds(working - shapeTime)}, waiting ${milliseconds(ended - looping - working)}`,
    );
  }
  return true;
}
