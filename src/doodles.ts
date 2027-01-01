import rough from 'roughjs';
import type { Drawable, Options } from 'roughjs/bin/core';
import type { Point } from './sketch';
import { insideRing } from './shapes';

export type Role = 'badge' | 'line' | 'accent' | 'canopy';
export type Doodle = { drawable: Drawable; role: Role };

type Ring = Point[];
type Box = [number, number, number, number];
type BoxedRing = { ring: Ring; box: Box };

const generator = rough.generator();
const TREE_LIMIT = 900;

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let bits = Math.imul(state ^ (state >>> 15), 1 | state);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), 61 | bits);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  };
}

function boxOf(ring: Ring): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [pointX, pointY] of ring) {
    if (pointX < left) left = pointX;
    if (pointX > right) right = pointX;
    if (pointY < top) top = pointY;
    if (pointY > bottom) bottom = pointY;
  }
  return [left, top, right, bottom];
}

function boxed(rings: Ring[]): BoxedRing[] {
  return rings.map((ring) => ({ ring, box: boxOf(ring) }));
}

function inside(point: Point, rings: BoxedRing[]): boolean {
  const [pointX, pointY] = point;
  let hit = false;
  for (const { ring, box } of rings) {
    if (pointX < box[0] || pointX > box[2] || pointY < box[1] || pointY > box[3]) continue;
    if (insideRing(point, ring)) hit = !hit;
  }
  return hit;
}

export type TreeLayer = { areas: Ring[][]; spacing: number; seed: number };

function gridSpots(
  areas: BoxedRing[][],
  spacing: number,
  step: number,
  seed: number,
  [width, height]: [number, number],
  avoid: BoxedRing[][],
): Point[] {
  const nextRandom = random(seed);
  const spots: Point[] = [];
  const reach = spacing * 0.35;
  for (const rings of areas) {
    const left = Math.max(0, Math.min(...rings.map((ring) => ring.box[0])));
    const top = Math.max(0, Math.min(...rings.map((ring) => ring.box[1])));
    const right = Math.min(width, Math.max(...rings.map((ring) => ring.box[2])));
    const bottom = Math.min(height, Math.max(...rings.map((ring) => ring.box[3])));
    for (let row = 0, rowY = top + step / 2; rowY < bottom; rowY += step * 0.87, row++) {
      for (let columnX = left + (row % 2 ? step / 2 : 0); columnX < right; columnX += step) {
        const spot: Point = [columnX + (nextRandom() - 0.5) * step * 0.5, rowY + (nextRandom() - 0.5) * step * 0.5];
        const around: Point[] = [spot, [spot[0] - reach, spot[1]], [spot[0] + reach, spot[1]], [spot[0], spot[1] - reach], [spot[0], spot[1] + reach]];
        if (around.every((point) => inside(point, rings)) && !avoid.some((area) => inside(spot, area))) spots.push(spot);
      }
    }
  }
  return spots;
}

export function treeSpots(
  layers: TreeLayer[],
  size: [number, number],
  avoidAreas: Ring[][] = [],
  limit = TREE_LIMIT,
): Point[][] {
  const avoid = avoidAreas.map(boxed);
  const boxedLayers = layers.map((layer) => layer.areas.map(boxed));
  const layout = (scale: number) =>
    layers.map((layer, layerIndex) => gridSpots(boxedLayers[layerIndex], layer.spacing, layer.spacing * scale, layer.seed, size, avoid));
  const count = (spots: Point[][]) => spots.reduce((sum, list) => sum + list.length, 0);
  let scale = 1;
  let spots = layout(scale);
  while (count(spots) > limit && scale < 64) {
    scale *= Math.sqrt(count(spots) / limit) * 1.02;
    spots = layout(scale);
  }
  return spots;
}

export function tree([centerX, centerY]: Point, size: number, seed: number, wobble: Options): Doodle[] {
  return [
    { drawable: generator.line(centerX, centerY, centerX, centerY + size * 0.9, { ...wobble, seed, stroke: '#000' }), role: 'line' },
    {
      drawable: generator.circle(centerX, centerY, size, {
        ...wobble,
        seed,
        stroke: '#000',
        fill: '#000',
        fillStyle: 'hachure',
        hachureGap: 2.2,
      }),
      role: 'canopy',
    },
  ];
}

type Draw = (centerX: number, centerY: number, options: Options) => Drawable[];

const ICONS: Record<string, Draw> = {
  cafe: (centerX, centerY, options) => [
    generator.path(`M${centerX - 4} ${centerY - 2}L${centerX + 3} ${centerY - 2}L${centerX + 2} ${centerY + 4}L${centerX - 3} ${centerY + 4}Z`, options),
    generator.arc(centerX + 3, centerY + 0.5, 4, 4, -Math.PI / 2, Math.PI / 2, false, options),
    generator.line(centerX - 1.5, centerY - 6, centerX - 1, centerY - 3.5, options),
    generator.line(centerX + 1, centerY - 6, centerX + 1.5, centerY - 3.5, options),
  ],
  restaurant: (centerX, centerY, options) => [
    generator.line(centerX - 3, centerY - 5, centerX - 3, centerY + 5, options),
    generator.line(centerX - 5, centerY - 5, centerX - 5, centerY - 1.5, options),
    generator.line(centerX - 1, centerY - 5, centerX - 1, centerY - 1.5, options),
    generator.line(centerX - 5, centerY - 1.5, centerX - 1, centerY - 1.5, options),
    generator.path(`M${centerX + 3} ${centerY + 5}L${centerX + 3} ${centerY - 5}Q${centerX + 6} ${centerY - 2} ${centerX + 3} ${centerY}`, options),
  ],
  bar: (centerX, centerY, options) => [
    generator.path(`M${centerX - 4.5} ${centerY - 5}L${centerX + 4.5} ${centerY - 5}L${centerX} ${centerY}Z`, options),
    generator.line(centerX, centerY, centerX, centerY + 4.5, options),
    generator.line(centerX - 3, centerY + 5, centerX + 3, centerY + 5, options),
  ],
  worship: (centerX, centerY, options) => [
    generator.path(`M${centerX - 4} ${centerY + 5}L${centerX - 4} ${centerY - 1}L${centerX} ${centerY - 5.5}L${centerX + 4} ${centerY - 1}L${centerX + 4} ${centerY + 5}Z`, options),
    generator.line(centerX, centerY + 5, centerX, centerY + 1.5, options),
  ],
  church: (centerX, centerY, options) => [
    generator.path(`M${centerX - 4.2} ${centerY + 5.4}l0 -5l4.2 -3.6l4.2 3.6l0 5z`, options),
    generator.line(centerX, centerY - 3.2, centerX, centerY - 8, options),
    generator.line(centerX - 1.9, centerY - 6.2, centerX + 1.9, centerY - 6.2, options),
    generator.line(centerX, centerY + 5.4, centerX, centerY + 2.4, options),
  ],
  mosque: (centerX, centerY, options) => [
    generator.path(
      `M${centerX - 4} ${centerY + 5.4}L${centerX - 4} ${centerY + 0.8}C${centerX - 5} ${centerY - 3} ${centerX - 1} ${centerY - 3.2} ${centerX} ${centerY - 5.4}` +
        `C${centerX + 1} ${centerY - 3.2} ${centerX + 5} ${centerY - 3} ${centerX + 4} ${centerY + 0.8}L${centerX + 4} ${centerY + 5.4}Z`,
      options,
    ),
    generator.line(centerX - 4, centerY + 0.9, centerX + 4, centerY + 0.9, options),
    generator.line(centerX, centerY - 5.4, centerX, centerY - 7.8, options),
    generator.line(centerX - 6.6, centerY + 5.2, centerX - 6.6, centerY - 3.4, options),
    generator.line(centerX + 6.6, centerY + 5.2, centerX + 6.6, centerY - 3.4, options),
  ],
  synagogue: (centerX, centerY, options) => [
    generator.path(`M${centerX} ${centerY - 6.4}l5.5 9.6l-11 0z`, options),
    generator.path(`M${centerX} ${centerY + 6.4}l5.5 -9.6l-11 0z`, options),
  ],
  pagoda: (centerX, centerY, options) => [
    generator.path(`M${centerX - 5} ${centerY - 2.8}Q${centerX - 1.6} ${centerY - 3.4} ${centerX} ${centerY - 7.2}Q${centerX + 1.6} ${centerY - 3.4} ${centerX + 5} ${centerY - 2.8}Z`, options),
    generator.path(
      `M${centerX - 6.8} ${centerY + 1.8}Q${centerX - 3.8} ${centerY + 1.2} ${centerX - 2.6} ${centerY - 1.2}L${centerX + 2.6} ${centerY - 1.2}Q${centerX + 3.8} ${centerY + 1.2} ${centerX + 6.8} ${centerY + 1.8}Z`,
      options,
    ),
    generator.line(centerX - 3.8, centerY + 1.8, centerX - 3.8, centerY + 5.6, options),
    generator.line(centerX + 3.8, centerY + 1.8, centerX + 3.8, centerY + 5.6, options),
    generator.line(centerX - 5.2, centerY + 5.8, centerX + 5.2, centerY + 5.8, options),
  ],
  torii: (centerX, centerY, options) => [
    generator.path(`M${centerX - 7.2} ${centerY - 5.4}Q${centerX} ${centerY - 3.6} ${centerX + 7.2} ${centerY - 5.4}`, options),
    generator.line(centerX - 5.4, centerY - 1.2, centerX + 5.4, centerY - 1.2, options),
    generator.line(centerX - 3.4, centerY - 4.4, centerX - 4.2, centerY + 6, options),
    generator.line(centerX + 3.4, centerY - 4.4, centerX + 4.2, centerY + 6, options),
    generator.line(centerX, centerY - 4.3, centerX, centerY - 1.2, options),
  ],
  mandir: (centerX, centerY, options) => [
    generator.path(
      `M${centerX - 4.6} ${centerY + 5.6}C${centerX - 4.6} ${centerY - 0.6} ${centerX - 1.8} ${centerY - 1.8} ${centerX - 1.2} ${centerY - 5.2}L${centerX + 1.2} ${centerY - 5.2}` +
        `C${centerX + 1.8} ${centerY - 1.8} ${centerX + 4.6} ${centerY - 0.6} ${centerX + 4.6} ${centerY + 5.6}Z`,
      options,
    ),
    generator.line(centerX, centerY - 5.2, centerX, centerY - 7.8, options),
    generator.line(centerX - 2.6, centerY - 1.6, centerX + 2.6, centerY - 1.6, options),
    generator.line(centerX - 4, centerY + 1.4, centerX + 4, centerY + 1.4, options),
    generator.line(centerX, centerY + 5.6, centerX, centerY + 3.2, options),
  ],
  gurdwara: (centerX, centerY, options) => [
    generator.path(
      `M${centerX - 5.6} ${centerY + 5.4}l0 -4.4C${centerX - 6.4} ${centerY - 2.4} ${centerX - 2.8} ${centerY - 2.6} ${centerX - 1.8} ${centerY - 4.8}` +
        `C${centerX - 0.8} ${centerY - 2.6} ${centerX + 2.8} ${centerY - 2.4} ${centerX + 2} ${centerY + 1}l0 4.4z`,
      options,
    ),
    generator.line(centerX - 5.6, centerY + 1, centerX + 2, centerY + 1, options),
    generator.line(centerX + 4.6, centerY + 5.6, centerX + 4.6, centerY - 6, options),
    generator.path(`M${centerX + 4.6} ${centerY - 6}l3.2 1.5l-3.2 1.5`, options),
  ],
  theatre: (centerX, centerY, options) => [
    generator.path(
      `M${centerX - 5.4} ${centerY - 4.8}Q${centerX} ${centerY - 6.4} ${centerX + 5.4} ${centerY - 4.8}C${centerX + 6.2} ${centerY + 1.6} ${centerX + 3} ${centerY + 5} ${centerX} ${centerY + 6.4}` +
        `C${centerX - 3} ${centerY + 5} ${centerX - 6.2} ${centerY + 1.6} ${centerX - 5.4} ${centerY - 4.8}Z`,
      options,
    ),
    generator.path(`M${centerX - 3.6} ${centerY - 1}q1.2 -1.6 2.4 0`, options),
    generator.path(`M${centerX + 1.2} ${centerY - 1}q1.2 -1.6 2.4 0`, options),
    generator.path(`M${centerX - 2.8} ${centerY + 1.6}q2.8 3.4 5.6 0`, options),
  ],
  cinema: (centerX, centerY, options) => [
    generator.path(`M${centerX - 5.6} ${centerY - 1}l11.2 0l0 6.4l-11.2 0z`, options),
    generator.path(`M${centerX - 5.8} ${centerY - 1.8}l10.4 -3.4l-0.6 -2l-10.4 3.4z`, options),
    generator.line(centerX - 2.2, centerY - 2.9, centerX - 1.6, centerY - 5.4, options),
    generator.line(centerX + 1.2, centerY - 4, centerX + 1.8, centerY - 6.5, options),
  ],
  stadium: (centerX, centerY, options) => [
    generator.ellipse(centerX, centerY - 1, 14, 6.4, options),
    generator.ellipse(centerX, centerY - 0.8, 7, 2.4, options),
    generator.path(`M${centerX - 7} ${centerY - 0.6}L${centerX - 5.8} ${centerY + 3.6}Q${centerX} ${centerY + 6.8} ${centerX + 5.8} ${centerY + 3.6}L${centerX + 7} ${centerY - 0.6}`, options),
    generator.path(`M${centerX - 3.4} ${centerY - 4}l0 -3.8l2.8 1.2l-2.8 1`, options),
    generator.path(`M${centerX + 2.8} ${centerY - 4}l0 -3.8l2.8 1.2l-2.8 1`, options),
  ],
  zoo: (centerX, centerY, options) => [
    generator.path(`M${centerX} ${centerY - 0.6}C${centerX + 2.6} ${centerY - 0.6} ${centerX + 5} ${centerY + 5.4} ${centerX + 2} ${centerY + 5.4}Q${centerX} ${centerY + 4.4} ${centerX - 2} ${centerY + 5.4}C${centerX - 5} ${centerY + 5.4} ${centerX - 2.6} ${centerY - 0.6} ${centerX} ${centerY - 0.6}Z`, options),
    generator.ellipse(centerX - 5.2, centerY - 0.6, 2.4, 3.4, options),
    generator.ellipse(centerX - 2, centerY - 4, 2.4, 3.6, options),
    generator.ellipse(centerX + 2, centerY - 4, 2.4, 3.6, options),
    generator.ellipse(centerX + 5.2, centerY - 0.6, 2.4, 3.4, options),
  ],
  wheel: (centerX, centerY, options) => [
    generator.circle(centerX, centerY - 1.4, 11, options),
    ...[0, 1, 2].map((spoke) => {
      const [alongX, alongY] = [5.5 * Math.cos((spoke * Math.PI) / 3 + 0.3), 5.5 * Math.sin((spoke * Math.PI) / 3 + 0.3)];
      return generator.line(centerX - alongX, centerY - 1.4 - alongY, centerX + alongX, centerY - 1.4 + alongY, options);
    }),
    generator.path(`M${centerX - 3.6} ${centerY + 7}L${centerX} ${centerY - 1.4}L${centerX + 3.6} ${centerY + 7}`, options),
  ],
  slide: (centerX, centerY, options) => [
    generator.path(`M${centerX - 6} ${centerY - 5.6}L${centerX - 3.6} ${centerY - 5.6}C${centerX - 1.6} ${centerY - 1} ${centerX + 1} ${centerY + 0.6} ${centerX + 5.6} ${centerY + 0.8}`, options),
    generator.line(centerX - 5, centerY - 5.6, centerX - 5, centerY + 2.4, options),
    generator.line(centerX - 2.6, centerY - 3.4, centerX - 2.6, centerY + 2.4, options),
    generator.path(`M${centerX - 6} ${centerY + 4.6}q1.5 -2 3 0q1.5 2 3 0q1.5 -2 3 0q1.5 2 3 0`, options),
  ],
  townhall: (centerX, centerY, options) => [
    generator.path(`M${centerX - 6.4} ${centerY + 5.2}l0 -4.8l4.2 0l0 -3.6l2.2 -2l2.2 2l0 3.6l4.2 0l0 4.8z`, options),
    generator.path(`M${centerX} ${centerY - 5.2}l0 -3.4l3 1.1l-3 1.1`, options),
    generator.line(centerX, centerY + 5.2, centerX, centerY + 2.6, options),
    generator.line(centerX - 4, centerY + 2.4, centerX - 4, centerY + 3.6, options),
    generator.line(centerX + 4, centerY + 2.4, centerX + 4, centerY + 3.6, options),
  ],
  museum: (centerX, centerY, options) => [
    generator.path(`M${centerX - 5.5} ${centerY - 2}L${centerX} ${centerY - 6}L${centerX + 5.5} ${centerY - 2}Z`, options),
    generator.line(centerX - 3.5, centerY - 1, centerX - 3.5, centerY + 4, options),
    generator.line(centerX, centerY - 1, centerX, centerY + 4, options),
    generator.line(centerX + 3.5, centerY - 1, centerX + 3.5, centerY + 4, options),
    generator.line(centerX - 5.5, centerY + 5, centerX + 5.5, centerY + 5, options),
  ],
  castle: (centerX, centerY, options) => [
    generator.path(
      `M${centerX - 5.5} ${centerY + 5}L${centerX - 5.5} ${centerY - 5}L${centerX - 3.6} ${centerY - 5}L${centerX - 3.6} ${centerY - 3}L${centerX - 1.4} ${centerY - 3}L${centerX - 1.4} ${centerY - 5}` +
        `L${centerX + 1.4} ${centerY - 5}L${centerX + 1.4} ${centerY - 3}L${centerX + 3.6} ${centerY - 3}L${centerX + 3.6} ${centerY - 5}L${centerX + 5.5} ${centerY - 5}L${centerX + 5.5} ${centerY + 5}Z`,
      options,
    ),
    generator.path(`M${centerX - 1.6} ${centerY + 5}L${centerX - 1.6} ${centerY + 1.4}L${centerX} ${centerY}L${centerX + 1.6} ${centerY + 1.4}L${centerX + 1.6} ${centerY + 5}`, options),
  ],
  ruin: (centerX, centerY, options) => [
    generator.path(
      `M${centerX - 5.6} ${centerY + 5}L${centerX - 5.6} ${centerY - 4.6}L${centerX - 4} ${centerY - 5.4}L${centerX - 3.4} ${centerY - 3.2}L${centerX - 2} ${centerY - 3.8}L${centerX - 1.2} ${centerY - 1.2}` +
        `L${centerX + 0.4} ${centerY - 0.4}L${centerX + 1} ${centerY + 2}L${centerX + 2.2} ${centerY + 2.6}L${centerX + 2.6} ${centerY + 5}Z`,
      options,
    ),
    generator.path(`M${centerX - 3.8} ${centerY + 5}L${centerX - 3.8} ${centerY + 1.8}L${centerX - 2.7} ${centerY + 0.6}L${centerX - 1.6} ${centerY + 1.8}L${centerX - 1.6} ${centerY + 5}`, options),
    generator.path(`M${centerX + 3.8} ${centerY + 5}L${centerX + 4.1} ${centerY + 3.2}L${centerX + 5.8} ${centerY + 3.5}L${centerX + 6} ${centerY + 5}Z`, options),
  ],
  monument: (centerX, centerY, options) => [
    generator.path(`M${centerX - 1.8} ${centerY + 3}L${centerX - 1.1} ${centerY - 4.4}L${centerX} ${centerY - 6.4}L${centerX + 1.1} ${centerY - 4.4}L${centerX + 1.8} ${centerY + 3}Z`, options),
    generator.path(`M${centerX - 4.2} ${centerY + 5.2}L${centerX - 4.2} ${centerY + 3}L${centerX + 4.2} ${centerY + 3}L${centerX + 4.2} ${centerY + 5.2}Z`, options),
  ],
  anchor: (centerX, centerY, options) => [
    generator.circle(centerX, centerY - 4.8, 2.6, options),
    generator.line(centerX, centerY - 3.4, centerX, centerY + 5.4, options),
    generator.line(centerX - 2.8, centerY - 1.6, centerX + 2.8, centerY - 1.6, options),
    generator.path(`M${centerX - 5.2} ${centerY + 1}L${centerX - 4.4} ${centerY + 3.6}L${centerX} ${centerY + 5.6}L${centerX + 4.4} ${centerY + 3.6}L${centerX + 5.2} ${centerY + 1}`, options),
  ],
  hospital: (centerX, centerY, options) => [
    generator.path(
      `M${centerX - 1.6} ${centerY - 5}L${centerX + 1.6} ${centerY - 5}L${centerX + 1.6} ${centerY - 1.6}L${centerX + 5} ${centerY - 1.6}L${centerX + 5} ${centerY + 1.6}` +
        `L${centerX + 1.6} ${centerY + 1.6}L${centerX + 1.6} ${centerY + 5}L${centerX - 1.6} ${centerY + 5}L${centerX - 1.6} ${centerY + 1.6}L${centerX - 5} ${centerY + 1.6}` +
        `L${centerX - 5} ${centerY - 1.6}L${centerX - 1.6} ${centerY - 1.6}Z`,
      options,
    ),
  ],
  school: (centerX, centerY, options) => [
    generator.path(`M${centerX} ${centerY - 3}L${centerX - 5} ${centerY - 4.5}L${centerX - 5} ${centerY + 3.5}L${centerX} ${centerY + 5}L${centerX + 5} ${centerY + 3.5}L${centerX + 5} ${centerY - 4.5}Z`, options),
    generator.line(centerX, centerY - 3, centerX, centerY + 5, options),
  ],
  tent: (centerX, centerY, options) => [
    generator.path(`M${centerX - 6} ${centerY + 4.5}L${centerX} ${centerY - 5.5}L${centerX + 6} ${centerY + 4.5}Z`, options),
    generator.path(`M${centerX} ${centerY - 5.5}L${centerX - 1.5} ${centerY + 4.5}M${centerX - 1.5} ${centerY + 4.5}L${centerX + 1.8} ${centerY + 0.5}L${centerX + 2.2} ${centerY + 4.5}`, options),
  ],
  hut: (centerX, centerY, options) => [
    generator.path(`M${centerX - 6} ${centerY - 0.5}L${centerX} ${centerY - 6}L${centerX + 6} ${centerY - 0.5}`, options),
    generator.path(`M${centerX - 4.5} ${centerY - 1.5}L${centerX - 4.5} ${centerY + 5}L${centerX + 4.5} ${centerY + 5}L${centerX + 4.5} ${centerY - 1.5}`, options),
    generator.path(`M${centerX - 1.5} ${centerY + 5}L${centerX - 1.5} ${centerY + 1}L${centerX + 1.5} ${centerY + 1}L${centerX + 1.5} ${centerY + 5}`, options),
  ],
  star: (centerX, centerY, options) => {
    const points: Point[] = [];
    for (let corner = 0; corner < 10; corner++) {
      const radius = corner % 2 ? 2.4 : 5.8;
      const angle = -Math.PI / 2 + (corner * Math.PI) / 5;
      points.push([centerX + radius * Math.cos(angle), centerY + radius * Math.sin(angle)]);
    }
    return [generator.polygon(points, options)];
  },
};

export const ICON_RADIUS = 10;

export function icon(name: string, [centerX, centerY]: Point, seed: number, wobble: Options): Doodle[] {
  const line: Options = {
    ...wobble,
    roughness: (wobble.roughness ?? 1) * 0.5,
    seed,
    stroke: '#000',
    disableMultiStroke: true,
  };
  const badge = generator.circle(centerX, centerY, ICON_RADIUS * 2, {
    ...wobble,
    roughness: (wobble.roughness ?? 1) * 0.6,
    seed,
    stroke: '#000',
    fill: '#000',
    fillStyle: 'solid',
    disableMultiStroke: true,
  });
  const marks = (ICONS[name] ?? ICONS.star)(centerX, centerY, line);
  return [{ drawable: badge, role: 'badge' }, ...marks.map((drawable) => ({ drawable, role: 'line' as Role }))];
}
