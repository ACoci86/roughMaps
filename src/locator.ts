import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Options } from 'roughjs/bin/core';
import { loadCountries } from './countries';
import type { Rect } from './poster';
import { ringArea, simplifyShape } from './shapes';

type Ring = [number, number][];
type Polygon = Ring[];
type Box = [number, number, number, number];
type Point = [number, number];
type Colors = { paper: string; ink: string };

export type Locator = { home: Polygon[]; others: Polygon[]; bounds: Box; point: Point };

const REACH_SHARE = 0.12;
const WRAPPING_WIDTH = 180;
const FAR_ISLAND_REACHES = 3;
const NEARBY_DEGREES = 1.5;
const PADDING_SHARE = 0.14;
const SQUARE_RATIO = 0.6;

function inRing([pointX, pointY]: Point, ring: Ring): boolean {
  let hit = false;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const [currentX, currentY] = ring[current];
    const [previousX, previousY] = ring[previous];
    if (currentY > pointY !== previousY > pointY && pointX < ((previousX - currentX) * (pointY - currentY)) / (previousY - currentY) + currentX) hit = !hit;
  }
  return hit;
}

function inPolygon(point: Point, polygon: Polygon): boolean {
  return inRing(point, polygon[0]) && !polygon.slice(1).some((hole) => inRing(point, hole));
}

function extent(polygons: Polygon[]): Box {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons) {
    for (const [longitude, latitude] of polygon[0]) {
      west = Math.min(west, longitude);
      south = Math.min(south, latitude);
      east = Math.max(east, longitude);
      north = Math.max(north, latitude);
    }
  }
  return [west, south, east, north];
}

function ringDistance([longitude, latitude]: Point, ring: Ring): number {
  const squeeze = Math.cos((latitude * Math.PI) / 180);
  let best = Infinity;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const startX = (ring[previous][0] - longitude) * squeeze;
    const startY = ring[previous][1] - latitude;
    const endX = (ring[current][0] - longitude) * squeeze;
    const endY = ring[current][1] - latitude;
    const deltaX = endX - startX;
    const deltaY = endY - startY;
    const along = Math.max(0, Math.min(1, -(startX * deltaX + startY * deltaY) / (deltaX * deltaX + deltaY * deltaY || 1)));
    best = Math.min(best, Math.hypot(startX + deltaX * along, startY + deltaY * along));
  }
  return best;
}

function gap(first: Box, second: Box): number {
  const distanceX = Math.max(0, first[0] - second[2], second[0] - first[2]);
  const distanceY = Math.max(0, first[1] - second[3], second[1] - first[3]);
  return Math.hypot(distanceX, distanceY);
}

function overlaps(first: Box, second: Box): boolean {
  return first[0] <= second[2] && first[2] >= second[0] && first[1] <= second[3] && first[3] >= second[1];
}

export async function findLocator(place: Point): Promise<Locator | null> {
  const countries = await loadCountries();
  const around: Point = [place[0] + (place[0] < 0 ? 360 : -360), place[1]];
  const holds = (spot: Point) => countries.some((candidate) => candidate.shapes.some((polygon) => inPolygon(spot, polygon)));
  const point = !holds(place) && holds(around) ? around : place;
  const spot: Box = [point[0], point[1], point[0], point[1]];
  let country = countries.find((candidate) => candidate.shapes.some((polygon) => inPolygon(point, polygon)));
  let own = country?.shapes.find((polygon) => inPolygon(point, polygon));
  if (!country || !own) {
    let best = NEARBY_DEGREES;
    for (const candidate of countries) {
      for (const polygon of candidate.shapes) {
        if (gap(extent([polygon]), spot) >= best) continue;
        const distance = ringDistance(point, polygon[0]);
        if (distance < best) {
          best = distance;
          country = candidate;
          own = polygon;
        }
      }
    }
  }
  if (!country || !own) return null;
  const largest = country.shapes.reduce((best, polygon) => (ringArea(polygon[0]) > ringArea(best[0]) ? polygon : best));
  const reachOf = (box: Box) => Math.max(box[2] - box[0], box[3] - box[1]) * REACH_SHARE;
  const largestBox = extent([largest]);
  const main = gap(extent([own]), largestBox) <= reachOf(largestBox) * FAR_ISLAND_REACHES ? largest : own;
  const mainBox = extent([main]);
  const reach = reachOf(mainBox);
  const home = country.shapes.filter((polygon) => {
    if (polygon === main || polygon === own) return true;
    const box = extent([polygon]);
    return box[2] - box[0] < WRAPPING_WIDTH && gap(box, mainBox) <= reach;
  });
  let [west, south, east, north] = extent(home);
  const squeeze = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const wide = (east - west) * squeeze;
  const tall = north - south;
  if (wide < tall * SQUARE_RATIO) {
    const grow = (tall * SQUARE_RATIO - wide) / squeeze / 2;
    west -= grow;
    east += grow;
  } else if (tall < wide * SQUARE_RATIO) {
    const grow = (wide * SQUARE_RATIO - tall) / 2;
    south -= grow;
    north += grow;
  }
  const paddingX = (east - west) * PADDING_SHARE;
  const paddingY = (north - south) * PADDING_SHARE;
  const bounds: Box = [west - paddingX, south - paddingY, east + paddingX, north + paddingY];
  const others = countries
    .filter((other) => other !== country)
    .flatMap((other) =>
      other.shapes.filter((polygon) => {
        const box = extent([polygon]);
        return box[2] - box[0] < WRAPPING_WIDTH && overlaps(box, bounds);
      }),
    );
  return { home, others, bounds, point };
}

export function locatorBox(area: Rect, locator: Locator, below: number): Box {
  const [west, south, east, north] = locator.bounds;
  const squeeze = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const ratio = ((east - west) * squeeze) / (north - south);
  const longest = Math.min(150, Math.max(84, (area.right - area.left) * 0.2));
  const width = ratio >= 1 ? longest : longest * ratio;
  const height = ratio >= 1 ? longest / ratio : longest;
  const left = area.left + 14;
  const top = Math.max(area.top + 14, below + 12);
  return [left, top, left + width, top + height];
}

function clip(ring: Point[], [left, top, right, bottom]: Box): Point[] {
  const edges: [(point: Point) => boolean, (from: Point, to: Point) => Point][] = [
    [(point) => point[0] >= left, (from, to) => [left, from[1] + ((to[1] - from[1]) * (left - from[0])) / (to[0] - from[0])]],
    [(point) => point[0] <= right, (from, to) => [right, from[1] + ((to[1] - from[1]) * (right - from[0])) / (to[0] - from[0])]],
    [(point) => point[1] >= top, (from, to) => [from[0] + ((to[0] - from[0]) * (top - from[1])) / (to[1] - from[1]), top]],
    [(point) => point[1] <= bottom, (from, to) => [from[0] + ((to[0] - from[0]) * (bottom - from[1])) / (to[1] - from[1]), bottom]],
  ];
  let points = ring;
  for (const [inside, cross] of edges) {
    if (!points.length) break;
    const kept: Point[] = [];
    for (let index = 0; index < points.length; index++) {
      const current = points[index];
      const next = points[(index + 1) % points.length];
      if (inside(current)) kept.push(current);
      if (inside(current) !== inside(next)) kept.push(cross(current, next));
    }
    points = kept;
  }
  return points;
}

export function drawLocator(
  roughCanvas: RoughCanvas,
  locator: Locator,
  box: Box,
  colors: Colors,
  wobble: Options,
  accent: string,
  faint: string,
  shade: string,
): void {
  const [boxLeft, boxTop, boxRight, boxBottom] = box;
  const [west, south, east, north] = locator.bounds;
  const toBox = ([longitude, latitude]: [number, number]): Point => [
    boxLeft + ((longitude - west) / (east - west)) * (boxRight - boxLeft),
    boxTop + ((north - latitude) / (north - south)) * (boxBottom - boxTop),
  ];
  const inner: Box = [boxLeft + 1.5, boxTop + 1.5, boxRight - 1.5, boxBottom - 1.5];
  const rings = (polygons: Polygon[]) =>
    polygons.flatMap((polygon) => {
      const clipped = clip(polygon[0].map(toBox), inner);
      if (clipped.length < 3) return [];
      const [simple] = simplifyShape([{ points: clipped, closed: true }], 0.5);
      return simple && simple.points.length >= 3 ? [simple.points] : [];
    });
  const line = { ...wobble, roughness: 0.6 * Number(wobble.roughness ?? 1), bowing: 0.5 * Number(wobble.bowing ?? 1) };

  roughCanvas.rectangle(boxLeft, boxTop, boxRight - boxLeft, boxBottom - boxTop, { ...line, seed: 61, stroke: colors.ink, strokeWidth: 1.2, fill: colors.paper, fillStyle: 'solid' });
  rings(locator.others).forEach((ring, index) =>
    roughCanvas.polygon(ring, { ...line, seed: 71 + index, stroke: faint, strokeWidth: 0.7, disableMultiStroke: true }),
  );
  rings(locator.home).forEach((ring, index) =>
    roughCanvas.polygon(ring, { ...line, seed: 171 + index, stroke: colors.ink, strokeWidth: 1, fill: shade, fillStyle: 'hachure', hachureGap: 3, fillWeight: 0.7 }),
  );
  const [pointX, pointY] = toBox(locator.point);
  roughCanvas.circle(pointX, pointY, 9, { ...line, seed: 271, stroke: colors.ink, strokeWidth: 1.1, fill: accent, fillStyle: 'solid' });
}
