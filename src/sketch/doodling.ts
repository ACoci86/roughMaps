import type { AreaPaint } from '../styles';
import { treeSpots, tree, type Doodle } from '../doodles';
import type { Drawing } from './context';
import type { Point, Scene, Shape } from './scene';
import { mix } from './settings';

export type DrawDoodle = (key: string, i: number, make: () => Doodle[], fill: string, stroke: string) => void;

const doodleCache = new WeakMap<Scene, Map<string, Doodle[][]>>();
const treeCache = new WeakMap<Scene, { green: Point[]; forest: Point[] }>();

export function doodleDrawer(d: Drawing): DrawDoodle {
  const { scene, style, paint } = d;
  let doodles = doodleCache.get(scene);
  if (!doodles) doodleCache.set(scene, (doodles = new Map()));
  const known = doodles;
  return (key, i, make, fill, stroke) => {
    let list = known.get(key);
    if (!list) known.set(key, (list = []));
    for (const { drawable, role } of (list[i] ??= make())) {
      if (role === 'badge') paint(drawable, { stroke, strokeWidth: 1, fill: style.paper });
      else if (role === 'canopy') paint(drawable, { stroke, strokeWidth: 0.6, fill, fillWeight: 0.8 });
      else paint(drawable, { stroke, strokeWidth: 1.1, fill });
    }
  };
}

function spotsFor(scene: Scene): { green: Point[]; forest: Point[] } {
  let spots = treeCache.get(scene);
  if (!spots) {
    const rings = (list: Shape[]) => list.map((shape) => shape.map((l) => l.points));
    const [green, forest] = treeSpots(
      [
        { areas: rings(scene.green), spacing: 24, seed: 7 },
        { areas: rings(scene.forest), spacing: 16, seed: 11 },
      ],
      [scene.width, scene.height],
      rings(scene.water),
    );
    treeCache.set(scene, (spots = { green, forest }));
  }
  return spots;
}

export function drawTrees(d: Drawing): void {
  const { style, roughness, wobble, steps } = d;
  const drawDoodle = doodleDrawer(d);
  const cached = spotsFor(d.scene);
  const trees = style.trees ?? 'all';
  const treeColor = (paint: AreaPaint) => paint.patternColor ?? mix(paint.color, style.ink, 0.45);
  for (const [kind, list, colour] of [
    ['green', trees === 'all' ? cached.green : [], treeColor(style.park)],
    ['forest', trees === 'none' ? [] : cached.forest, treeColor(style.wood)],
  ] as const) {
    list.forEach((spot, i) => {
      steps.push(() => {
        const size = 8 + ((i * 7) % 5);
        drawDoodle(`tree|${kind}|${roughness}`, i, () => tree(spot, size, i + 1, wobble), colour, style.ink);
      });
    });
  }
}
