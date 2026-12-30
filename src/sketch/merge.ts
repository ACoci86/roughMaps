import { union, type Geom } from 'polyclip-ts';
import type { Map as MapLibreMap, GeoJSONFeature } from 'maplibre-gl';
import type { Geometry, Position } from 'geojson';
import { simplifyShape } from '../shapes';
import type { Point } from './scene';

type Box = [number, number, number, number];
type Patch = { geometry: Geometry; polygons: Position[][][]; box: Box; mark: string; cut: boolean };
type Merge = { polygons: Position[][][] | null; used: number };
export type MergeView = { box: Box; squeeze: number; tolerance: number; pixel: number };

const merges = new Map<string, Merge>();
const KEEP_MERGES = 3;
export const LAST_TILE_ZOOM = 14;
const TILE_OVERHANG = 0.08;
const SEAM_LENGTH = 12;
const SEAM_REACH = 0.4;
let mergeRound = 0;

export function clipRing(ring: Position[], [west, south, east, north]: Box): Position[] {
  const edges: [(point: Position) => boolean, (start: Position, end: Position) => Position][] = [
    [(point) => point[0] >= west, (start, end) => [west, start[1] + ((end[1] - start[1]) * (west - start[0])) / (end[0] - start[0])]],
    [(point) => point[0] <= east, (start, end) => [east, start[1] + ((end[1] - start[1]) * (east - start[0])) / (end[0] - start[0])]],
    [(point) => point[1] >= south, (start, end) => [start[0] + ((end[0] - start[0]) * (south - start[1])) / (end[1] - start[1]), south]],
    [(point) => point[1] <= north, (start, end) => [start[0] + ((end[0] - start[0]) * (north - start[1])) / (end[1] - start[1]), north]],
  ];
  let points = ring;
  for (const [inside, cross] of edges) {
    if (!points.length) break;
    const clipped: Position[] = [];
    for (let index = 0; index < points.length; index++) {
      const start = points[index];
      const end = points[(index + 1) % points.length];
      const startInside = inside(start);
      const endInside = inside(end);
      if (startInside) clipped.push(start);
      if (startInside !== endInside) clipped.push(cross(start, end));
    }
    points = clipped;
  }
  if (points.length && (points[0][0] !== points[points.length - 1][0] || points[0][1] !== points[points.length - 1][1])) {
    points.push(points[0]);
  }
  return points;
}

function tileNorth(row: number, tiles: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - (2 * row) / tiles))) * 180) / Math.PI;
}

export function withoutOverhang(rings: Position[][], zoom: number): Position[][] {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [longitude, latitude] of rings[0] ?? []) {
    west = Math.min(west, longitude);
    east = Math.max(east, longitude);
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  if (west > east) return rings;
  const tiles = 2 ** Math.min(LAST_TILE_ZOOM, Math.floor(zoom));
  const middle = (((south + north) / 2) * Math.PI) / 180;
  const column = Math.floor(((west + east) / 720 + 0.5) * tiles);
  const row = Math.floor(((1 - Math.asinh(Math.tan(middle)) / Math.PI) / 2) * tiles);
  const tile: Box = [(column / tiles) * 360 - 180, tileNorth(row + 1, tiles), ((column + 1) / tiles) * 360 - 180, tileNorth(row, tiles)];
  const [slackX, slackY] = [(tile[2] - tile[0]) * TILE_OVERHANG, (tile[3] - tile[1]) * TILE_OVERHANG];
  const over = [tile[0] - west, tile[1] - south, east - tile[2], north - tile[3]];
  const cuts = over.map((distance, side) => distance > 0 && distance < (side % 2 ? slackY : slackX));
  if (!cuts.some(Boolean)) return rings;
  const box = tile.map((edge, side) => (cuts[side] ? edge : side < 2 ? -Infinity : Infinity)) as Box;
  return rings.map((ring) => clipRing(ring, box)).filter((ring) => ring.length > 3);
}

function mergeDetail(zoom: number): number {
  return 0.35 + 1.15 * Math.min(1, Math.max(0, (13 - zoom) / 3));
}

export function mergeView(map: MapLibreMap): MergeView {
  const bounds = map.getBounds();
  const zoom = map.getZoom();
  const stepLongitude = (bounds.getEast() - bounds.getWest()) / 4;
  const stepLatitude = (bounds.getNorth() - bounds.getSouth()) / 4;
  const snap = (value: number, step: number, up: boolean) => (up ? Math.ceil(value / step) : Math.floor(value / step)) * step;
  const squeeze = Math.cos((map.getCenter().lat * Math.PI) / 180);
  return {
    box: [
      snap(bounds.getWest() - stepLongitude * 0.4, stepLongitude, false),
      snap(bounds.getSouth() - stepLatitude * 0.4, stepLatitude, false),
      snap(bounds.getEast() + stepLongitude * 0.4, stepLongitude, true),
      snap(bounds.getNorth() + stepLatitude * 0.4, stepLatitude, true),
    ],
    squeeze,
    pixel: 360 / (512 * 2 ** zoom),
    tolerance: Number(((mergeDetail(zoom) * 360 * squeeze) / (512 * 2 ** zoom)).toPrecision(3)),
  };
}

const seamReach = ({ pixel, squeeze, tolerance }: MergeView) => tolerance + pixel * squeeze * SEAM_REACH;

function widened(points: Point[], hole: boolean, view: MergeView): Point[] {
  const count = points.length > 1 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1] ? points.length - 1 : points.length;
  if (count < 3) return points;
  const unit = view.pixel * view.squeeze;
  const reach = seamReach(view);
  let turn = 0;
  for (let index = 0; index < count; index++) {
    const [start, end] = [points[index], points[(index + 1) % count]];
    turn += start[0] * end[1] - end[0] * start[1];
  }
  const side = turn > 0 !== hole ? reach : -reach;
  const moved = points.slice(0, count).map(([x, y]): Point => [x, y]);
  for (let index = 0; index < count; index++) {
    const next = (index + 1) % count;
    const [stepX, stepY] = [points[next][0] - points[index][0], points[next][1] - points[index][1]];
    const span = Math.hypot(stepX, stepY);
    if (span < unit * SEAM_LENGTH) continue;
    for (const corner of [index, next]) {
      moved[corner][0] += (stepY / span) * side;
      moved[corner][1] -= (stepX / span) * side;
    }
  }
  return [...moved, [moved[0][0], moved[0][1]]];
}

function thinned(polygons: Position[][][], view: MergeView, joined: boolean): Position[][][] {
  const { squeeze, tolerance } = view;
  return polygons.flatMap((rings) => {
    const kept = rings.flatMap((ring, ringIndex) => {
      const clipped = clipRing(ring, view.box);
      if (clipped.length < 4) return ringIndex === 0 ? [null] : [];
      const line = { points: clipped.map(([longitude, latitude]): Point => [longitude * squeeze, latitude]), closed: true };
      const [simple] = simplifyShape([line], tolerance);
      const kept = (simple ?? line).points;
      return [(joined ? widened(kept, ringIndex > 0, view) : kept).map(([longitude, latitude]) => [longitude / squeeze, latitude])];
    });
    return kept[0] ? [kept as Position[][]] : [];
  });
}

function patchOf(geometry: Geometry, view: MergeView, joined: boolean): Patch | null {
  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : null;
  if (!polygons) return null;
  let [minimumX, minimumY, maximumX, maximumY] = [Infinity, Infinity, -Infinity, -Infinity];
  let count = 0;
  let sum = 0;
  let cut = joined;
  const longX = view.pixel * 2;
  const longY = longX * view.squeeze;
  for (const rings of polygons) {
    for (const ring of rings) {
      for (let pointIndex = 1; !cut && pointIndex < ring.length; pointIndex++) {
        const [startX, startY] = ring[pointIndex - 1];
        const [endX, endY] = ring[pointIndex];
        if ((startX === endX && Math.abs(endY - startY) > longY) || (startY === endY && Math.abs(endX - startX) > longX)) cut = true;
      }
      for (const [pointX, pointY] of ring) {
        if (pointX < minimumX) minimumX = pointX;
        if (pointX > maximumX) maximumX = pointX;
        if (pointY < minimumY) minimumY = pointY;
        if (pointY > maximumY) maximumY = pointY;
        sum += pointX * 3 + pointY;
        count++;
      }
    }
  }
  if (!count) return null;
  const [west, south, east, north] = view.box;
  if (maximumX < west || minimumX > east || maximumY < south || minimumY > north) return null;
  const simple = thinned(polygons, view, joined);
  if (!simple.length) return null;
  const reach = joined ? seamReach(view) : 0;
  return {
    cut,
    geometry: { type: 'MultiPolygon', coordinates: simple },
    polygons: simple,
    box: [minimumX - reach / view.squeeze, minimumY - reach, maximumX + reach / view.squeeze, maximumY + reach],
    mark: `${count}|${minimumX}|${minimumY}|${maximumX}|${maximumY}|${sum}`,
  };
}

function touching(patches: Patch[]): Patch[][] {
  const order = patches
    .map((_, index) => index)
    .sort((first, second) => patches[first].box[0] - patches[second].box[0] || patches[first].box[1] - patches[second].box[1]);
  const parent = patches.map((_, index) => index);
  const find = (index: number): number => {
    while (parent[index] !== index) {
      parent[index] = parent[parent[index]];
      index = parent[index];
    }
    return index;
  };
  for (let position = 0; position < order.length; position++) {
    if (!patches[order[position]].cut) continue;
    const box = patches[order[position]].box;
    for (let otherPosition = position + 1; otherPosition < order.length; otherPosition++) {
      if (!patches[order[otherPosition]].cut) continue;
      const other = patches[order[otherPosition]].box;
      if (other[0] > box[2]) break;
      if (other[1] <= box[3] && other[3] >= box[1]) parent[find(order[position])] = find(order[otherPosition]);
    }
  }
  const groups = new Map<number, Patch[]>();
  for (const patchIndex of order) {
    const root = find(patchIndex);
    const group = groups.get(root);
    if (group) group.push(patches[patchIndex]);
    else groups.set(root, [patches[patchIndex]]);
  }
  return [...groups.values()];
}

export function mergeAreas(list: GeoJSONFeature[], view: MergeView, joins: (feature: GeoJSONFeature) => boolean = () => false, closes: (feature: GeoJSONFeature) => boolean = () => false): Geometry[] {
  if (list.length < 2) return list.map((feature) => feature.geometry);
  const seen = new Set<string>();
  const patches: Patch[] = [];
  for (const feature of list) {
    const patch = patchOf(feature.geometry, view, closes(feature));
    if (!patch || seen.has(patch.mark)) continue;
    seen.add(patch.mark);
    patches.push(joins(feature) ? { ...patch, cut: true } : patch);
  }
  return touching(patches).flatMap((group): Geometry[] => {
    if (group.length === 1) return [group[0].geometry];
    group.sort((left, right) => (left.mark < right.mark ? -1 : left.mark > right.mark ? 1 : 0));
    const key = `${view.tolerance}|${view.box.join(',')}|${group.map((patch) => patch.mark).join(';')}`;
    let merge = merges.get(key);
    if (!merge) {
      merge = { polygons: null, used: mergeRound };
      try {
        const [first, ...rest] = group.map((patch) => patch.polygons as Geom);
        merge.polygons = union(first, ...rest);
      } catch {
        merge.polygons = null;
      }
      merges.set(key, merge);
    }
    merge.used = mergeRound;
    return merge.polygons ? [{ type: 'MultiPolygon', coordinates: merge.polygons }] : group.map((patch) => patch.geometry);
  });
}

export function nextMergeRound(): void {
  mergeRound++;
}

export function forgetOldMerges(): void {
  for (const [key, merge] of merges) if (merge.used <= mergeRound - KEEP_MERGES) merges.delete(key);
}
