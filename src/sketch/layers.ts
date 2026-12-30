import { contourLines, hachureStrokes, heightBands, ridgeLines, type Contour, type Hachure } from '../terrain';
import { rippleLines, type Ripple } from '../ripples';
import { splitFields } from '../fields';
import { hash } from '../ink';
import { plantRows, rowAngle, type Plant } from '../planting';
import { boundsOf, finder } from '../shapes';
import { spotsFor } from './doodling';
import type { Line, Point, Scene, Shape } from './scene';

function remembered<Key extends object, Value>(make: (key: Key) => Value): (key: Key) => Value {
  const cache = new WeakMap<Key, Value>();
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
  const shapes = (sea ? scene.land : scene.water).map((shape) => shape.map((line) => line.points));
  return rippleLines(shapes, scene.width, scene.height, sea);
});

export const sceneFields = remembered((scene: Scene): Shape[] => {
  const cuts = [...scene.roads.flatMap((road) => road.shape.map((line) => line.points)), ...scene.railways.flatMap((railway) => railway.map((line) => line.points))];
  return splitFields(scene.fields, cuts, scene);
});

const CELL = 4;

export function siteSize(scene: Scene): number {
  return Math.min(1.5, Math.max(0.8, 2 ** ((scene.zoom - 15) * 0.6)));
}

function cellsNear(lines: Point[][], reach: number, { width, height }: Scene): (x: number, y: number) => boolean {
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const taken = new Uint8Array(columns * rows);
  const around = Math.ceil(reach / CELL);
  const mark = (x: number, y: number) => {
    const [middleColumn, middleRow] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    for (let row = Math.max(0, middleRow - around); row <= Math.min(rows - 1, middleRow + around); row++) {
      for (let column = Math.max(0, middleColumn - around); column <= Math.min(columns - 1, middleColumn + around); column++) {
        if (Math.hypot(column - middleColumn, row - middleRow) * CELL <= reach) taken[row * columns + column] = 1;
      }
    }
  };
  for (const points of lines) {
    for (let index = 0; index < points.length; index++) {
      const [fromX, fromY] = points[Math.max(0, index - 1)];
      const [toX, toY] = points[index];
      if (Math.max(fromX, toX) < -reach || Math.min(fromX, toX) > width + reach) continue;
      if (Math.max(fromY, toY) < -reach || Math.min(fromY, toY) > height + reach) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toY - fromY) / CELL));
      for (let step = 1; step <= steps; step++) mark(fromX + ((toX - fromX) * step) / steps, fromY + ((toY - fromY) * step) / steps);
    }
  }
  return (x, y) => taken[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] === 1;
}

export const sceneGraves = remembered((scene: Scene): Plant[] => {
  const graves = scene.graves ?? [];
  if (!graves.length) return [];
  const size = siteSize(scene);
  const [left, top, right, bottom] = boundsOf(graves.flatMap((shape) => shape[0].points));
  const closeBy = ({ points }: Line): boolean => {
    const [lineLeft, lineTop, lineRight, lineBottom] = boundsOf(points);
    return lineLeft <= right && lineRight >= left && lineTop <= bottom && lineBottom >= top;
  };
  const inGraves = finder(graves, scene.height);
  const nearPath = cellsNear(scene.roads.flatMap((road) => road.shape.filter(closeBy).map((line) => line.points)), 6.5 * size, scene);
  const nearTree = cellsNear(spotsFor(scene).green.filter(inGraves).map((spot) => [spot]), 9, scene);
  const inWood = finder(scene.forest, scene.height);
  return graves
    .flatMap((shape) => plantRows(shape, rowAngle(shape), 12.5 * size, 10.5 * size, scene.width, scene.height))
    .filter(({ x, y, seed }) => hash(seed + 0.1) > 0.15 && !nearPath(x, y) && !nearTree(x, y) && !inWood([x, y]));
});

export const sceneReeds = remembered((scene: Scene): Plant[] => {
  const size = siteSize(scene);
  const dry = finder([...scene.water, ...scene.forest], scene.height);
  return (scene.marsh ?? [])
    .flatMap((shape) => plantRows(shape, 0, 11.5 * size, 18 * size, scene.width, scene.height))
    .map(({ x, y, seed }) => ({ x: x + (hash(seed + 0.9) - 0.5) * 14 * size, y: y + (hash(seed + 0.7) - 0.5) * 6 * size, seed }))
    .filter(({ x, y, seed }) => hash(seed + 0.3) > 0.3 && !dry([x, y]));
});
