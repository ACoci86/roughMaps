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
let mergeRound = 0;

export function clipRing(ring: Position[], [w, s, e, n]: Box): Position[] {
  const edges: [(p: Position) => boolean, (a: Position, b: Position) => Position][] = [
    [(p) => p[0] >= w, (a, b) => [w, a[1] + ((b[1] - a[1]) * (w - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= e, (a, b) => [e, a[1] + ((b[1] - a[1]) * (e - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= s, (a, b) => [a[0] + ((b[0] - a[0]) * (s - a[1])) / (b[1] - a[1]), s]],
    [(p) => p[1] <= n, (a, b) => [a[0] + ((b[0] - a[0]) * (n - a[1])) / (b[1] - a[1]), n]],
  ];
  let points = ring;
  for (const [inside, cross] of edges) {
    if (!points.length) break;
    const out: Position[] = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const ina = inside(a);
      const inb = inside(b);
      if (ina) out.push(a);
      if (ina !== inb) out.push(cross(a, b));
    }
    points = out;
  }
  if (points.length && (points[0][0] !== points[points.length - 1][0] || points[0][1] !== points[points.length - 1][1])) {
    points.push(points[0]);
  }
  return points;
}

function mergeDetail(zoom: number): number {
  return 0.35 + 1.15 * Math.min(1, Math.max(0, (13 - zoom) / 3));
}

export function mergeView(map: MapLibreMap): MergeView {
  const bounds = map.getBounds();
  const zoom = map.getZoom();
  const stepLng = (bounds.getEast() - bounds.getWest()) / 4;
  const stepLat = (bounds.getNorth() - bounds.getSouth()) / 4;
  const snap = (v: number, step: number, up: boolean) => (up ? Math.ceil(v / step) : Math.floor(v / step)) * step;
  const squeeze = Math.cos((map.getCenter().lat * Math.PI) / 180);
  return {
    box: [
      snap(bounds.getWest() - stepLng * 0.4, stepLng, false),
      snap(bounds.getSouth() - stepLat * 0.4, stepLat, false),
      snap(bounds.getEast() + stepLng * 0.4, stepLng, true),
      snap(bounds.getNorth() + stepLat * 0.4, stepLat, true),
    ],
    squeeze,
    pixel: 360 / (512 * 2 ** zoom),
    tolerance: Number(((mergeDetail(zoom) * 360 * squeeze) / (512 * 2 ** zoom)).toPrecision(3)),
  };
}

function thinned(polygons: Position[][][], view: MergeView): Position[][][] {
  const { squeeze, tolerance } = view;
  return polygons.flatMap((rings) => {
    const kept = rings.flatMap((ring, k) => {
      const clipped = clipRing(ring, view.box);
      if (clipped.length < 4) return k === 0 ? [null] : [];
      const line = { points: clipped.map(([x, y]): Point => [x * squeeze, y]), closed: true };
      const [simple] = simplifyShape([line], tolerance);
      return [(simple ?? line).points.map(([x, y]) => [x / squeeze, y])];
    });
    return kept[0] ? [kept as Position[][]] : [];
  });
}

function patchOf(geometry: Geometry, view: MergeView): Patch | null {
  const polygons =
    geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : null;
  if (!polygons) return null;
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  let count = 0;
  let sum = 0;
  let cut = false;
  const longX = view.pixel * 2;
  const longY = longX * view.squeeze;
  for (const rings of polygons) {
    for (const ring of rings) {
      for (let k = 1; !cut && k < ring.length; k++) {
        const [ax, ay] = ring[k - 1];
        const [bx, by] = ring[k];
        if ((ax === bx && Math.abs(by - ay) > longY) || (ay === by && Math.abs(bx - ax) > longX)) cut = true;
      }
      for (const [x, y] of ring) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        sum += x * 3 + y;
        count++;
      }
    }
  }
  if (!count) return null;
  const [w, south, e, north] = view.box;
  if (maxX < w || minX > e || maxY < south || minY > north) return null;
  const simple = thinned(polygons, view);
  if (!simple.length) return null;
  return {
    cut,
    geometry: { type: 'MultiPolygon', coordinates: simple },
    polygons: simple,
    box: [minX, minY, maxX, maxY],
    mark: `${count}|${minX}|${minY}|${maxX}|${maxY}|${sum}`,
  };
}

function touching(patches: Patch[]): Patch[][] {
  const order = patches
    .map((_, i) => i)
    .sort((a, b) => patches[a].box[0] - patches[b].box[0] || patches[a].box[1] - patches[b].box[1]);
  const parent = patches.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let a = 0; a < order.length; a++) {
    if (!patches[order[a]].cut) continue;
    const p = patches[order[a]].box;
    for (let b = a + 1; b < order.length; b++) {
      if (!patches[order[b]].cut) continue;
      const q = patches[order[b]].box;
      if (q[0] > p[2]) break;
      if (q[1] <= p[3] && q[3] >= p[1]) parent[find(order[a])] = find(order[b]);
    }
  }
  const groups = new Map<number, Patch[]>();
  for (const i of order) {
    const root = find(i);
    const group = groups.get(root);
    if (group) group.push(patches[i]);
    else groups.set(root, [patches[i]]);
  }
  return [...groups.values()];
}

export function mergeAreas(list: GeoJSONFeature[], view: MergeView): Geometry[] {
  if (list.length < 2) return list.map((f) => f.geometry);
  const seen = new Set<string>();
  const patches: Patch[] = [];
  for (const feature of list) {
    const patch = patchOf(feature.geometry, view);
    if (!patch || seen.has(patch.mark)) continue;
    seen.add(patch.mark);
    patches.push(patch);
  }
  return touching(patches).flatMap((group): Geometry[] => {
    if (group.length === 1) return [group[0].geometry];
    group.sort((a, b) => (a.mark < b.mark ? -1 : a.mark > b.mark ? 1 : 0));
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
