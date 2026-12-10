import type { Map as MapLibreMap, GeoJSONFeature } from 'maplibre-gl';
import type { Geometry, Polygon, Position } from 'geojson';
import { POI_ICONS, type MapFeatures } from '../features';
import { labelName } from '../labels';
import { insideShape, ringArea } from '../shapes';
import type { Town } from '../countries';
import { prepareGrid, type KmGrid } from '../kmgrid';
import type { Locator } from '../locator';
import type { PlacedPin } from '../pins';
import type { PlacedRoute } from '../routes';
import type { Profile } from '../profile';
import type { Terrain } from '../terrain';
import { buildingHeight } from './blocks';
import { clipRing, forgetOldMerges, mergeAreas, mergeView, nextMergeRound } from './merge';
import { DEV, ms } from './timing';

export type Point = [number, number];
export type Line = { points: Point[]; closed: boolean; key?: number };
export type Shape = Line[];
type Road = { shape: Shape; kind: string };
export type Label = { name: string; kind: string; points: Point[]; spots?: Point[] };
export type Poi = { name: string; icon: string; rank: number; point: Point };
export type Peak = { name: string; ele: number | null; kind: 'peak' | 'saddle'; point: Point };

export type Scene = {
  width: number;
  height: number;
  zoom: number;
  bearing: number;
  pitch?: number;
  fov?: number;
  center: [number, number];
  title: string;
  pins: PlacedPin[];
  routes: PlacedRoute[];
  highlights: { point: Point; color: string }[];
  trim?: number;
  profile?: Profile | null;
  water: Shape[];
  waterParts: Shape[];
  green: Shape[];
  forest: Shape[];
  fields: Shape[];
  sand: Shape[];
  ice: Shape[];
  rock: Shape[];
  lifts: Shape[];
  buildings: Shape[];
  buildingHeights?: number[];
  bridges: Shape[];
  roads: Road[];
  railways: Shape[];
  streetNames: Label[];
  places: Label[];
  waterNames: Label[];
  pois: Poi[];
  peaks: Peak[];
  language?: string;
  terrain?: Terrain | null;
  kmGrid?: KmGrid | null;
  locator?: Locator | null;
  land: Shape[];
  focus: number;
  lakes: Shape[];
  rivers: { shape: Shape; rank: number }[];
  towns: Town[];
  islets: Point[];
};

type Box = [number, number, number, number];

const MIN_GREEN_AREA = 60;
const ROAD_KINDS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'path'];
const PATH_KINDS = ['path', 'track', 'ferry'];

function coordKey(position: Position | undefined): number {
  if (!position) return 0;
  const a = Math.imul(Math.round(position[0] * 1e6), 73856093);
  const b = Math.imul(Math.round(position[1] * 1e6), 19349663);
  return ((a ^ b) >>> 0) % 1000003;
}

function toShape(map: MapLibreMap, geometry: Geometry, minArea = 0): Shape {
  const project = (coords: Position[]): Point[] =>
    coords.map((p) => {
      const { x, y } = map.project([p[0], p[1]]);
      return [x, y];
    });

  const polygon = (rings: Position[][]): Line[] => {
    const lines: Line[] = rings.map((ring) => ({ points: project(ring), closed: true }));
    lines[0].key = coordKey(rings[0][0]);
    return ringArea(lines[0].points) < minArea ? [] : lines;
  };

  switch (geometry.type) {
    case 'LineString':
      return [{ points: project(geometry.coordinates), closed: false, key: coordKey(geometry.coordinates[0]) }];
    case 'MultiLineString':
      return geometry.coordinates.map((c) => ({ points: project(c), closed: false, key: coordKey(c[0]) }));
    case 'Polygon':
      return polygon(geometry.coordinates);
    case 'MultiPolygon':
      return geometry.coordinates.flatMap(polygon);
    default:
      return [];
  }
}

function splitPolygons(list: { geometry: Geometry }[]): Polygon[] {
  return list.flatMap((f): Polygon[] => {
    const g = f.geometry;
    if (g.type === 'Polygon') return [g];
    if (g.type === 'MultiPolygon') return g.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }));
    return [];
  });
}

function clipPolygons(list: Polygon[], box: Box): Polygon[] {
  return list.flatMap((g): Polygon[] => {
    const [outer, ...holes] = g.coordinates.map((ring) => clipRing(ring, box));
    if (!outer || outer.length < 4) return [];
    return [{ type: 'Polygon', coordinates: [outer, ...holes.filter((ring) => ring.length >= 4)] }];
  });
}

function clipShape(shape: Shape, width: number, height: number): Shape {
  const margin = 60;
  const box: Box = [-margin, -margin, width + margin, height + margin];
  const [outer, ...holes] = shape.map((line) => ({ ...line, points: clipRing(line.points, box) as Point[] }));
  if (!outer || outer.points.length < 4) return [];
  return [outer, ...holes.filter((line) => line.points.length >= 4)];
}

function roadKind(cls: string): string {
  const base = cls.replace(/_construction$/, '');
  if (PATH_KINDS.includes(base)) return 'path';
  return ROAD_KINDS.includes(base) ? base : 'service';
}

export function highlightShapes(scene: Scene): Shape[] {
  return scene.land.length ? scene.land : scene.buildings;
}

export function buildingAt(scene: Scene, point: Point): number {
  let best = -1;
  let bestArea = Infinity;
  highlightShapes(scene).forEach((shape, i) => {
    if (!shape.length || !insideShape(point, shape)) return;
    const size = shape.reduce((sum, l) => sum + ringArea(l.points), 0);
    if (size < bestArea) {
      bestArea = size;
      best = i;
    }
  });
  return best;
}

export function prepareScene(map: MapLibreMap, features: MapFeatures, title = '', language = 'local'): Scene {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const margin = 30;
  const onScreen = (shape: Shape) => {
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { points } of shape) {
      for (const [x, y] of points) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    return maxX >= -margin && minX <= width + margin && maxY >= -margin && minY <= height + margin;
  };
  const shapes = (geometries: Geometry[], minArea = 0) =>
    geometries.map((g) => toShape(map, g, minArea)).filter((s) => s.length > 0 && onScreen(s));
  const geometries = (list: GeoJSONFeature[]) => list.map((f) => f.geometry);
  const started = performance.now();
  let merging = 0;
  nextMergeRound();
  const view = mergeView(map);
  const tilted = map.getPitch() > 0;
  const merged = (list: GeoJSONFeature[]) => {
    const from = performance.now();
    const result = mergeAreas(list, view);
    merging += performance.now() - from;
    return result;
  };

  const blocks = features.buildings
    .flatMap((f) => {
      const height = buildingHeight(f.properties);
      return splitPolygons([f]).map((g) => ({ shape: toShape(map, g), height }));
    })
    .filter((b) => b.shape.length > 0 && onScreen(b.shape));

  const scene: Scene = {
    width,
    height,
    zoom: map.getZoom(),
    bearing: map.getBearing(),
    pitch: map.getPitch(),
    fov: map.getVerticalFieldOfView(),
    center: map.getCenter().toArray() as [number, number],
    title,
    pins: [],
    routes: [],
    highlights: [],
    water: shapes(merged(features.water)),
    waterParts: tilted
      ? shapes(clipPolygons(splitPolygons(features.water), view.box)).map((shape) => clipShape(shape, width, height)).filter((shape) => shape.length > 0)
      : shapes(splitPolygons(features.water)),
    green: shapes(merged(features.green), MIN_GREEN_AREA),
    forest: shapes(merged(features.forest), MIN_GREEN_AREA),
    fields: shapes(splitPolygons(merged(features.fields).map((geometry) => ({ geometry }))), MIN_GREEN_AREA),
    sand: shapes(merged(features.sand)),
    ice: shapes(merged(features.ice)),
    rock: shapes(merged(features.rock)),
    lifts: shapes(geometries(features.lifts)),
    buildings: blocks.map((b) => b.shape),
    buildingHeights: blocks.map((b) => b.height),
    bridges: shapes(geometries(features.bridges)),
    roads: features.roads
      .map((f) => ({ shape: toShape(map, f.geometry), kind: roadKind(String(f.properties.class)) }))
      .filter((r) => onScreen(r.shape)),
    railways: shapes(geometries(features.railways)),
    ...prepareNames(map, features, width, height, language),
    language,
    kmGrid: prepareGrid(map, width, height),
    land: [],
    focus: -1,
    lakes: [],
    rivers: [],
    towns: [],
    islets: [],
  };
  forgetOldMerges();
  if (DEV) {
    const total = ms(performance.now() - started);
    const sizes = `${scene.buildings.length} buildings, ${scene.roads.length} roads`;
    console.info(`[sketch] scene ready in ${total}, merging areas ${ms(merging)}, ${sizes}`);
  }
  return scene;
}

function prepareNames(map: MapLibreMap, features: MapFeatures, width: number, height: number, language: string) {
  const margin = 40;
  const visible = ([x, y]: Point) => x > -margin && y > -margin && x < width + margin && y < height + margin;
  const name = (f: GeoJSONFeature) => labelName(f.properties, language);
  const project = (p: Position): Point => {
    const { x, y } = map.project([p[0], p[1]]);
    return [x, y];
  };
  const lines = (list: GeoJSONFeature[]): Label[] =>
    list.flatMap((f) =>
      toShape(map, f.geometry)
        .filter((l) => l.points.length > 1 && l.points.some(visible))
        .map((l) => ({ name: name(f), kind: String(f.properties.class), points: l.points })),
    );
  const points = (list: GeoJSONFeature[]): Label[] => {
    const seen = new Set<string>();
    return list.flatMap((f) => {
      if (f.geometry.type !== 'Point' || seen.has(name(f))) return [];
      const point = project(f.geometry.coordinates);
      if (!visible(point)) return [];
      seen.add(name(f));
      return [{ name: name(f), kind: String(f.properties.class), points: [point] }];
    });
  };

  const seenPoi = new Set<string>();
  const pois = features.pois
    .flatMap((f): Poi[] => {
      if (f.geometry.type !== 'Point') return [];
      const point = project(f.geometry.coordinates);
      const key = `${name(f)}|${Math.round(point[0] / 20)}|${Math.round(point[1] / 20)}`;
      if (!visible(point) || seenPoi.has(key)) return [];
      seenPoi.add(key);
      const sub = String(f.properties.subclass);
      const icon = (sub === 'alpine_hut' || sub === 'wilderness_hut' ? POI_ICONS[sub] : POI_ICONS[String(f.properties.class)]) ?? 'star';
      return [{ name: name(f), icon, rank: Number(f.properties.rank ?? 99), point }];
    })
    .sort((a, b) => a.rank - b.rank);

  const seenPeak = new Set<string>();
  const peaks = features.peaks.flatMap((f): Peak[] => {
    if (f.geometry.type !== 'Point') return [];
    const ele = Number(f.properties.ele);
    const known = f.properties.ele !== undefined && Number.isFinite(ele);
    if (!name(f) && !known) return [];
    const point = project(f.geometry.coordinates);
    const key = `${Math.round(point[0] / 4)}|${Math.round(point[1] / 4)}`;
    if (!visible(point) || seenPeak.has(key)) return [];
    seenPeak.add(key);
    return [{ name: name(f), ele: known ? Math.round(ele) : null, kind: f.properties.class === 'saddle' ? 'saddle' : 'peak', point }];
  });

  return {
    streetNames: lines(features.streetNames).filter((l) => l.name),
    places: points(features.places),
    waterNames: [
      ...points(features.waterNames.filter((f) => f.geometry.type === 'Point')),
      ...lines(features.waterNames.filter((f) => f.geometry.type !== 'Point')),
    ],
    pois,
    peaks,
  };
}
