import type { AreaPaint } from '../styles';
import { finder, lineDistance, ringArea } from '../shapes';
import { groundScale } from '../furniture';
import { treeSpots, tree, type Doodle } from '../doodles';
import type { Drawing } from './context';
import type { Point, Scene, Shape } from './scene';
import { mix } from './settings';

export type DrawDoodle = (key: string, index: number, make: () => Doodle[], fill: string, stroke: string) => void;

const MAIN_ROADS = ['motorway', 'trunk', 'primary'];
const TUNNEL_ROOM = 9;
const LARGEST_TRACK = 30000;
const CANOPY: Point[] = [[7, 0], [-7, 0], [0, 7], [0, -7]];

const doodleCache = new WeakMap<Scene, Map<string, Doodle[][]>>();
const treeCache = new WeakMap<Scene, { green: Point[]; forest: Point[] }>();

export function doodleDrawer(drawing: Drawing): DrawDoodle {
  const { scene, style, paint } = drawing;
  let doodles = doodleCache.get(scene);
  if (!doodles) doodleCache.set(scene, (doodles = new Map()));
  const known = doodles;
  return (key, index, make, fill, stroke) => {
    let list = known.get(key);
    if (!list) known.set(key, (list = []));
    for (const { drawable, role } of (list[index] ??= make())) {
      if (role === 'badge') paint(drawable, { stroke, strokeWidth: 1, fill: style.paper });
      else if (role === 'canopy') paint(drawable, { stroke, strokeWidth: 0.6, fill, fillWeight: 0.8 });
      else paint(drawable, { stroke, strokeWidth: 1.1, fill });
    }
  };
}

export function spotsFor(scene: Scene): { green: Point[]; forest: Point[] } {
  let spots = treeCache.get(scene);
  if (!spots) {
    const rings = (list: Shape[]) => list.map((shape) => shape.map((line) => line.points));
    const [green, forest] = treeSpots(
      [
        { areas: rings(scene.green), spacing: 24, seed: 7 },
        { areas: rings(scene.forest), spacing: 16, seed: 11 },
      ],
      [scene.width, scene.height],
      rings([
        ...scene.water,
        ...(scene.dryLakes ?? []),
        ...(scene.pitches ?? []).map((pitch) => pitch.shape),
        ...(scene.meadow ?? []),
        ...(scene.moor ?? []),
        ...(scene.golf ?? []),
        ...(scene.allotments ?? []),
        ...(scene.playgrounds ?? []),
        ...(scene.flowers ?? []),
        ...(scene.tracks ?? []),
      ]),
    );
    const built = finder(scene.buildings, scene.height);
    const flying = finder(scene.airfields ?? [], scene.height);
    const scale = groundScale(scene.center[1], scene.zoom);
    const ovals = (scene.tracks ?? []).map((shape) => shape.slice(0, 1)).filter(([outer]) => ringArea(outer.points) * scale ** 2 <= LARGEST_TRACK);
    const sporting = finder(ovals, scene.height);
    const playing = finder([...(scene.pitches ?? []).map((pitch) => pitch.shape), ...(scene.playgrounds ?? [])], scene.height);
    const besidePitch = ([x, y]: Point) => CANOPY.some(([shiftX, shiftY]) => playing([x + shiftX, y + shiftY]));
    const tunnels = (scene.roadTunnels ?? []).filter(({ kind }) => MAIN_ROADS.includes(kind)).flatMap(({ shape }) => shape.map((line) => line.points));
    const outside = (list: Point[]) => list.filter((spot) => !built(spot) && !besidePitch(spot) && tunnels.every((points) => lineDistance(spot, points) > TUNNEL_ROOM));
    treeCache.set(scene, (spots = { green: outside(green).filter((spot) => !flying(spot) && !sporting(spot)), forest: outside(forest) }));
  }
  return spots;
}

export function drawTrees(drawing: Drawing): void {
  const { style, roughness, wobble, steps } = drawing;
  const drawDoodle = doodleDrawer(drawing);
  const spots = spotsFor(drawing.scene);
  const trees = style.trees ?? 'all';
  const treeColor = (paint: AreaPaint) => paint.patternColor ?? mix(paint.color, style.ink, 0.45);
  for (const [kind, list, color] of [
    ['green', trees === 'all' ? spots.green : [], treeColor(style.park)],
    ['forest', trees === 'none' ? [] : spots.forest, treeColor(style.wood)],
  ] as const) {
    list.forEach((spot, index) => {
      steps.push(() => {
        const size = 8 + ((index * 7) % 5);
        drawDoodle(`tree|${kind}|${roughness}`, index, () => tree(spot, size, index + 1, wobble), color, style.ink);
      });
    });
  }
}
