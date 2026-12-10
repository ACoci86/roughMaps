import { contourLines, hachureStrokes, heightBands, ridgeLines, type Contour, type Hachure } from '../terrain';
import { rippleLines, type Ripple } from '../ripples';
import { splitFields } from '../fields';
import type { Point, Scene, Shape } from './scene';

function remembered<K extends object, V>(make: (key: K) => V): (key: K) => V {
  const cache = new WeakMap<K, V>();
  return (key) => {
    let value = cache.get(key);
    if (value === undefined) cache.set(key, (value = make(key)));
    return value;
  };
}

const contours = remembered(contourLines);
const bands = remembered(heightBands);
const hachures = remembered(hachureStrokes);
const ridges = remembered(ridgeLines);

export function sceneContours(scene: Scene): Contour[] {
  return scene.terrain ? contours(scene.terrain) : [];
}

export function sceneBands(scene: Scene): ReturnType<typeof heightBands> | null {
  return scene.terrain ? bands(scene.terrain) : null;
}

export function sceneHachures(scene: Scene): Hachure[] {
  return scene.terrain ? hachures(scene.terrain) : [];
}

export function sceneRidges(scene: Scene): Point[][] {
  return scene.terrain ? ridges(scene.terrain) : [];
}

export const sceneRipples = remembered((scene: Scene): Ripple[] => {
  const sea = scene.land.length > 0;
  const shapes = (sea ? scene.land : scene.water).map((shape) => shape.map((l) => l.points));
  return rippleLines(shapes, scene.width, scene.height, sea);
});

export const sceneFields = remembered((scene: Scene): Shape[] => {
  const cuts = [...scene.roads.flatMap((r) => r.shape.map((l) => l.points)), ...scene.railways.flatMap((s) => s.map((l) => l.points))];
  return splitFields(scene.fields, cuts, scene);
});
