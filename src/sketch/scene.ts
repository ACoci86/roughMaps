import type { Map as MapLibreMap, GeoJSONFeature } from 'maplibre-gl';
import type { Geometry, Polygon, Position } from 'geojson';
import { FAITH_ICONS, isNational, POI_ICONS, STATE_CLASSES, type MapFeatures } from '../features';
import { borderNames, type BorderName } from '../borders';
import { labelName } from '../labels';
import { boundsOf, cutter, innerPoints, insideShape, lineDistance, lineLength, outerHull, ringArea, simplifyShape } from '../shapes';
import type { Town } from '../countries';
import { prepareGrid, type KmGrid } from '../kmgrid';
import type { Locator } from '../locator';
import type { PlacedPin } from '../pins';
import type { PlacedRoute } from '../routes';
import type { Profile } from '../profile';
import type { Region } from '../regions';
import type { PlacedHidden, Sign } from '../signs';
import type { Terrain } from '../terrain';
import { buildingHeight } from './blocks';
import { clipRing, forgetOldMerges, LAST_TILE_ZOOM, mergeAreas, mergeView, nextMergeRound, withoutOverhang } from './merge';
import type { Waymark } from './waymarks';
import { parkLabels } from './parknames';
import { DEVELOPMENT, milliseconds } from './timing';
import { wholeHouses } from './whole';

export type Point = [number, number];
export type Line = { points: Point[]; closed: boolean; key?: number };
export type Shape = Line[];
export type Track = { shape: Shape; kind: 'rail' | 'tram' | 'yard' };
export type Road = { shape: Shape; kind: string; bridge?: boolean; unfinished?: boolean; ramp?: boolean; cycle?: boolean; rough?: boolean };
type Pitch = { shape: Shape; sport: string };
type Stream = { shape: Shape; kind: string; dry: boolean };
export type Label = { name: string; kind: string; points: Point[]; spots?: Point[] };
export type Poi = { name: string; icon: string; rank: number; point: Point; fame?: number };
export type Peak = { name: string; ele: number | null; kind: 'peak' | 'saddle' | 'volcano'; point: Point };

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
  railways: Track[];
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
  streams?: Stream[];
  vines?: Shape[];
  orchards?: Shape[];
  pitches?: Pitch[];
  graves?: Shape[];
  marsh?: Shape[];
  airfields?: Shape[];
  sea?: Shape[];
  openLakes?: Shape[];
  shallows?: Shape[];
  aprons?: Shape[];
  runways?: { shape: Shape; kind: string }[];
  railBridges?: Shape[];
  spans?: Shape[];
  meadow?: Shape[];
  moor?: Shape[];
  golf?: Shape[];
  scree?: Shape[];
  crags?: Shape[];
  cliffs?: Shape[];
  races?: Shape[];
  ferries?: Shape[];
  borders?: { shape: Shape; disputed: boolean }[];
  quarries?: Shape[];
  roadTunnels?: { shape: Shape; kind: string }[];
  roadNumbers?: Label[];
  exits?: Label[];
  stations?: Label[];
  parkNames?: Label[];
  dams?: Shape[];
  reserves?: Shape[];
  airports?: Label[];
  ridgeNames?: Label[];
  railTunnels?: Shape[];
  counties?: { shape: Shape; level: number }[];
  allotments?: Shape[];
  flowers?: Shape[];
  tracks?: Shape[];
  playgrounds?: Shape[];
  dryLakes?: Shape[];
  settled?: Shape[];
  helipads?: Point[];
  grounds?: Shape[];
  military?: Shape[];
  liftNames?: Label[];
  ferryNames?: Label[];
  viewpoints?: Label[];
  houseNumbers?: Label[];
  campuses?: Shape[];
  waymarks?: Waymark[];
  borderNames?: BorderName[];
  seas?: Region[];
  ranges?: Region[];
  deserts?: Region[];
  glaciers?: Region[];
  regionNames?: Label[];
  regionBorders?: Shape[];
  divided?: boolean;
  withRegions?: boolean;
  landNames?: string[];
  world?: boolean;
  hidden?: PlacedHidden[];
  signs?: Sign[];
  outline?: Shape;
};

type Box = [number, number, number, number];

const MINIMUM_GREEN_AREA = 60;
const ROAD_KINDS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'path'];
const MINIMUM_PITCH_AREA = 25;
const STREAM_OVERLAP = 3;
const ROOF_OVERLAP = 1;
const SMALLEST_ROOF = 60;
const AISLE_REACH = 1.5;
const STAIRS_ZOOM = 15;
const SHORTEST_STAIRS = 9;
const PATH_KINDS = ['path', 'track'];
const ISLAND_ZOOMS = [0, 8.5, 12, 14.5, 15.5];
const ISLAND_KINDS = ['island', 'island', 'island', 'island', 'isle'];
const ISLAND_SHIFT = 24;
const ROAD_NUMBER = /^[A-Z]{0,3}[ -]?\d{1,4}[A-Z]?$/i;
const EXIT_NUMBER = /^\d{1,3}[ -]?[A-Z]?$/i;
const EXIT_ZOOM = 10.5;
const LANDMARK_ICONS = ['star', 'museum', 'castle', 'ruin', 'monument', 'worship', 'school', 'theatre', 'cinema', 'stadium', 'zoo', 'wheel', 'slide', 'townhall', ...Object.values(FAITH_ICONS)];
const NOT_LANDMARKS = ['artwork', 'school', 'cinema'];
const FOOTWAYS = ['path', 'track'];
const INDOORS = ['corridor', 'platform'];
const CODED = ['trail', 'service'];
const REAL_NAME = /\p{L}{3}|[\u0e00-\u0fff\u3040-\u9fff\uac00-\ud7af]{2}/u;
const HOUSE_NUMBER = /^[\p{L}\d][\p{L}\d /-]{0,5}$/u;
const LEAST_STATE_FAME = 20;
const SMALLEST_BASE = 2500;
const FOREIGN_NAME = /^name:(?!latin$|nonlatin$)/;
const STATION_ORDER = ['station', 'halt', 'subway', 'tram_stop'];
const PEAK_KINDS = ['peak', 'saddle', 'volcano'] as const;
const FLOWER_ZOOM = 14;
const RESERVE_ZOOM = 7;
const RAIL_TUNNEL_ZOOM = 13.5;
const COUNTY_ZOOM = 12.5;
const AIRPORT_ZOOMS: Record<string, number> = { international: 7.5, regional: 9.5, public: 10.5 };
const SMALL_AIRPORT_ZOOM = 11.5;
const HOUSES_ZOOM = 13;
const CAMPUS_ZOOM = 12.5;
const OWN_ICONS = ['alpine_hut', 'wilderness_hut', 'ruins'];
const OLD_WALLS = ['castle', 'ruin'];
const NESTED_PROBES = 12;
const NESTED_MISSES = 0.25;
const HELIPAD_ZOOM = 14;
const HELIPAD_GAP = 22;
const SMALLEST_SETTLED = 24;
const SETTLED_DETAIL = 1.3;
const LOWEST_NAMELESS_HILL = 100;
const STILL_WATER = ['pond', 'swimming_pool'];
const FAR_LAND_ZOOM = 12.5;
const OPEN_LAND = ['heath', 'fell', 'tundra', 'scrub', 'grassland'];
const HELIPORT = /heli(port|pad|copter)|h[ée]li(station|port|surface)|eli(porto|superficie)|hubschrauber|seaplane/i;
const PARK_ORDER = ['national_park', 'park', 'nature_reserve', 'golf_course', 'cemetery', 'garden'];

function positionKey(position: Position | undefined): number {
  if (!position) return 0;
  const xHash = Math.imul(Math.round(position[0] * 1e6), 73856093);
  const yHash = Math.imul(Math.round(position[1] * 1e6), 19349663);
  return ((xHash ^ yHash) >>> 0) % 1000003;
}

function toShape(map: MapLibreMap, geometry: Geometry, minimumArea = 0): Shape {
  const project = (coordinates: Position[]): Point[] =>
    coordinates.map((position) => {
      const projected = map.project([position[0], position[1]]);
      return [projected.x, projected.y];
    });

  const polygon = (rings: Position[][]): Line[] => {
    const lines: Line[] = rings.map((ring) => ({ points: project(ring), closed: true }));
    lines[0].key = positionKey(rings[0][0]);
    return ringArea(lines[0].points) < minimumArea ? [] : lines;
  };

  switch (geometry.type) {
    case 'LineString':
      return [{ points: project(geometry.coordinates), closed: false, key: positionKey(geometry.coordinates[0]) }];
    case 'MultiLineString':
      return geometry.coordinates.map((line) => ({ points: project(line), closed: false, key: positionKey(line[0]) }));
    case 'Polygon':
      return polygon(geometry.coordinates);
    case 'MultiPolygon':
      return geometry.coordinates.flatMap(polygon);
    default:
      return [];
  }
}

function splitPolygons(list: { geometry: Geometry }[]): Polygon[] {
  return list.flatMap((feature): Polygon[] => {
    const geometry = feature.geometry;
    if (geometry.type === 'Polygon') return [geometry];
    if (geometry.type === 'MultiPolygon') return geometry.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }));
    return [];
  });
}

function clipPolygons(list: Polygon[], box: Box): Polygon[] {
  return list.flatMap((polygon): Polygon[] => {
    const [outer, ...holes] = polygon.coordinates.map((ring) => clipRing(ring, box));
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

function isBridge(properties: GeoJSONFeature['properties']): boolean {
  return properties.brunnel === 'bridge';
}

function isCycleway({ class: roadClass, subclass, bicycle }: GeoJSONFeature['properties']): boolean {
  return subclass === 'cycleway' || (roadClass === 'path' && subclass === 'path' && bicycle === 'designated');
}

function withoutSeams(pieces: Shape[]): Shape[] {
  if (!pieces.length) return [];
  const outers = pieces.map((shape) => shape[0]);
  const points = outerHull(outers.flatMap((line) => line.points));
  const size = outers.reduce((sum, line) => sum + ringArea(line.points), 0);
  return ringArea(points) < size * 1.15 ? [[{ ...outers[0], points }]] : pieces;
}

function pitchPieces(pitches: GeoJSONFeature[], sports: GeoJSONFeature[]): { pieces: GeoJSONFeature[]; sport: string }[] {
  const sportOf = new Map(sports.map(({ id, properties }) => [id, String(properties.subclass ?? '')]));
  const byId = new Map<string | number, GeoJSONFeature[]>();
  pitches.forEach((pitch, index) => {
    const id = pitch.id ?? `piece ${index}`;
    const known = byId.get(id);
    if (known) known.push(pitch);
    else byId.set(id, [pitch]);
  });
  return [...byId.values()].map((pieces) => ({ pieces, sport: sportOf.get(pieces[0].id) ?? '' }));
}

function trackKind({ subclass, service }: GeoJSONFeature['properties']): Track['kind'] {
  if (subclass === 'tram') return 'tram';
  return service ? 'yard' : 'rail';
}

function roadKind(roadClass: string, subclass: string, shape: Shape, zoom: number): string {
  if (subclass === 'steps' && zoom >= STAIRS_ZOOM && shape.some((line) => lineLength(line.points) >= SHORTEST_STAIRS)) return 'stairs';
  const base = roadClass.replace(/_construction$/, '');
  if (PATH_KINDS.includes(base)) return 'path';
  return ROAD_KINDS.includes(base) ? base : 'service';
}

function centreOf(shape: Shape): Point {
  const [left, top, right, bottom] = boundsOf(shape[0].points);
  return [(left + right) / 2, (top + bottom) / 2];
}

function withoutNested(parts: Shape[]): Shape[] {
  const known = parts.map((shape) => ({ shape, size: ringArea(shape[0].points), box: boundsOf(shape[0].points) }));
  const nested = ({ shape, size, box }: (typeof known)[number]) => {
    const [left, top, right, bottom] = box;
    const around = known.filter((other) => other.size > size && other.box[0] <= right && other.box[2] >= left && other.box[1] <= bottom && other.box[3] >= top);
    if (!around.length) return false;
    const points = innerPoints(shape, NESTED_PROBES);
    let missed = 0;
    for (const point of points) {
      if (!around.some((other) => insideShape(point, other.shape))) missed++;
      if (missed > points.length * NESTED_MISSES) return false;
    }
    return points.length > 0;
  };
  return known.filter((part) => !nested(part)).map(({ shape }) => shape);
}

function apart(points: Point[], gap: number): Point[] {
  const kept: Point[] = [];
  for (const [x, y] of points) if (kept.every((point) => Math.hypot(point[0] - x, point[1] - y) >= gap)) kept.push([x, y]);
  return kept;
}

export function highlightShapes(scene: Scene): Shape[] {
  return scene.land.length ? scene.land : scene.buildings;
}

export function buildingAt(scene: Scene, point: Point): number {
  let best = -1;
  let bestArea = Infinity;
  highlightShapes(scene).forEach((shape, index) => {
    if (!shape.length || !insideShape(point, shape)) return;
    const size = shape.reduce((sum, line) => sum + ringArea(line.points), 0);
    if (size < bestArea) {
      bestArea = size;
      best = index;
    }
  });
  return best;
}

export function prepareScene(map: MapLibreMap, features: MapFeatures, title = '', language = 'local'): Scene {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const margin = 30;
  const onScreen = (shape: Shape) => {
    let [minimumX, minimumY, maximumX, maximumY] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { points } of shape) {
      for (const [pointX, pointY] of points) {
        if (pointX < minimumX) minimumX = pointX;
        if (pointX > maximumX) maximumX = pointX;
        if (pointY < minimumY) minimumY = pointY;
        if (pointY > maximumY) maximumY = pointY;
      }
    }
    return maximumX >= -margin && minimumX <= width + margin && maximumY >= -margin && minimumY <= height + margin;
  };
  const shapes = (geometries: Geometry[], minimumArea = 0) =>
    geometries.map((geometry) => toShape(map, geometry, minimumArea)).filter((shape) => shape.length > 0 && onScreen(shape));
  const geometries = (list: GeoJSONFeature[]) => list.map((feature) => feature.geometry);
  const started = performance.now();
  let merging = 0;
  nextMergeRound();
  const view = mergeView(map);
  const tilted = map.getPitch() > 0;
  const merged = (list: GeoJSONFeature[], joins?: (feature: GeoJSONFeature) => boolean, closes?: (feature: GeoJSONFeature) => boolean) => {
    const from = performance.now();
    const result = mergeAreas(list, view, joins, closes);
    merging += performance.now() - from;
    return result;
  };

  const houses = features.buildings.flatMap((feature) => splitPolygons([feature]).map((polygon) => ({ polygon, height: buildingHeight(feature.properties) })));
  const blocks = wholeHouses(houses, features.housesZoom ?? Math.min(LAST_TILE_ZOOM, Math.floor(map.getZoom())))
    .map(({ polygon, height }) => ({ shape: toShape(map, polygon), height }))
    .filter((block) => block.shape.length > 0 && onScreen(block.shape));

  const plots = (list: GeoJSONFeature[]) => shapes(splitPolygons(merged(list).map((geometry) => ({ geometry }))), MINIMUM_GREEN_AREA);

  const water = shapes(merged(features.water, ({ properties }) => !STILL_WATER.includes(String(properties.class))));
  const flowing = (feature: GeoJSONFeature) => feature.properties.class === 'river';
  const waterPieces = [
    ...splitPolygons(features.water.filter(flowing))
      .map((polygon): Polygon => ({ ...polygon, coordinates: withoutOverhang(polygon.coordinates, map.getZoom()) }))
      .filter((polygon) => polygon.coordinates.length > 0),
    ...splitPolygons(merged(features.water.filter((feature) => !flowing(feature)), ({ properties }) => !STILL_WATER.includes(String(properties.class))).map((geometry) => ({ geometry }))),
  ];
  const besideWater = cutter(water, STREAM_OVERLAP);
  const underRoofs = cutter(blocks.map((block) => block.shape).filter((shape) => ringArea(shape[0].points) >= SMALLEST_ROOF), ROOF_OVERLAP);

  const [roadTunnels, roads] = [true, false].map((tunnel) =>
    features.roads
      .filter(({ properties }) => (properties.brunnel === 'tunnel') === tunnel)
      .map(({ geometry, properties }) => {
        const shape = toShape(map, geometry);
        const kind = roadKind(String(properties.class), String(properties.subclass), shape, map.getZoom());
        return {
          shape,
          kind,
          bridge: isBridge(properties),
          unfinished: String(properties.class).endsWith('_construction'),
          ramp: Number(properties.ramp) === 1,
          cycle: kind === 'path' && isCycleway(properties),
          rough: kind !== 'path' && properties.surface === 'unpaved',
        };
      })
      .filter((road) => onScreen(road.shape)),
  );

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
    water,
    waterParts: withoutNested(
      tilted
        ? shapes(clipPolygons(waterPieces, view.box)).map((shape) => clipShape(shape, width, height)).filter((shape) => shape.length > 0)
        : shapes(waterPieces),
    ),
    dryLakes: plots(features.dryLakes),
    settled:
      map.getZoom() < HOUSES_ZOOM
        ? shapes(geometries(features.settled)).map((shape) => simplifyShape(shape.filter((line) => ringArea(line.points) >= SMALLEST_SETTLED), SETTLED_DETAIL)).filter((shape) => shape.length > 0)
        : [],
    helipads: map.getZoom() >= HELIPAD_ZOOM ? apart(shapes(geometries(features.helipads)).map(centreOf), HELIPAD_GAP) : [],
    green: shapes(merged(features.green, undefined, ({ properties }) => map.getZoom() < FAR_LAND_ZOOM || OPEN_LAND.includes(String(properties.subclass))), MINIMUM_GREEN_AREA),
    forest: shapes(merged(features.forest, undefined, () => true), MINIMUM_GREEN_AREA),
    fields: plots(features.fields),
    sand: shapes(merged(features.sand)),
    ice: shapes(merged(features.ice, undefined, () => true)),
    rock: shapes(merged(features.rock)),
    lifts: shapes(geometries(features.lifts)),
    buildings: blocks.map((block) => block.shape),
    buildingHeights: blocks.map((block) => block.height),
    bridges: shapes(geometries(features.bridges)),
    roads,
    roadTunnels,
    railways: features.railways
      .map(({ geometry, properties }) => ({ shape: toShape(map, geometry), kind: trackKind(properties), bridge: isBridge(properties) }))
      .filter((track) => onScreen(track.shape))
      .map(({ shape, kind, bridge }) => ({ kind, shape: bridge ? shape : shape.flatMap(underRoofs) }))
      .filter((track) => track.shape.length > 0),
    streams: features.streams
      .map(({ geometry, properties }) => ({ shape: toShape(map, geometry), kind: String(properties.class), dry: Number(properties.intermittent) === 1 }))
      .filter((stream) => onScreen(stream.shape))
      .map((stream) => ({ ...stream, shape: stream.shape.flatMap(besideWater) }))
      .filter((stream) => stream.shape.length > 0),
    vines: plots(features.vines),
    orchards: plots(features.orchards),
    pitches: pitchPieces(features.pitches, features.sports).flatMap(({ pieces, sport }) => {
      if (pieces.length === 1) return shapes(splitPolygons(pieces), MINIMUM_PITCH_AREA).map((shape) => ({ shape, sport }));
      const joined = shapes(splitPolygons(merged(pieces).map((geometry) => ({ geometry }))));
      return withoutSeams(joined).filter((shape) => ringArea(shape[0].points) >= MINIMUM_PITCH_AREA).map((shape) => ({ shape, sport }));
    }),
    dams: plots(features.dams),
    graves: plots(features.graves),
    marsh: plots(features.marsh),
    airfields: plots(features.airfields),
    sea: shapes(merged(features.sea)),
    openLakes: shapes(geometries(features.water.filter(({ properties }) => properties.class === 'lake'))),
    shallows: features.sea.length ? plots(features.shallows) : [],
    aprons: plots(features.aprons),
    runways: features.runways.map(({ geometry, properties }) => ({ shape: toShape(map, geometry), kind: String(properties.class) })).filter((way) => onScreen(way.shape)),
    railBridges: shapes(geometries(features.railways.filter(({ properties }) => isBridge(properties)))),
    spans: shapes(splitPolygons(merged(features.bridges.filter(({ properties }) => properties.class === 'bridge')).map((geometry) => ({ geometry })))),
    meadow: plots(features.meadow),
    moor: plots(features.moor),
    golf: plots(features.golf),
    scree: plots(features.scree),
    crags: plots(features.crags),
    cliffs: shapes(geometries(features.cliffs)),
    races: shapes(geometries(features.races)),
    ferries: shapes(geometries(features.ferries)),
    borders: features.borders
      .map(({ geometry, properties }) => ({ shape: toShape(map, geometry), disputed: Number(properties.disputed) === 1 }))
      .filter((border) => onScreen(border.shape)),
    quarries: plots(features.quarries),
    allotments: plots(features.allotments),
    flowers: map.getZoom() >= FLOWER_ZOOM ? shapes(splitPolygons(merged(features.flowers).map((geometry) => ({ geometry })))) : [],
    tracks: plots(features.tracks),
    playgrounds: plots(features.playgrounds),
    grounds: plots(features.grounds),
    campuses: map.getZoom() >= CAMPUS_ZOOM ? plots(features.campuses) : [],
    military: plots(features.military).filter((shape) => ringArea(shape[0].points) >= SMALLEST_BASE),
    reserves: map.getZoom() >= RESERVE_ZOOM ? plots(features.reserves) : [],
    railTunnels: map.getZoom() < RAIL_TUNNEL_ZOOM ? shapes(geometries(features.railTunnels)) : [],
    counties:
      map.getZoom() < COUNTY_ZOOM
        ? features.counties.map(({ geometry, properties }) => ({ shape: toShape(map, geometry), level: Number(properties.admin_level) })).filter((county) => onScreen(county.shape))
        : [],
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
  if (DEVELOPMENT) {
    const total = milliseconds(performance.now() - started);
    const sizes = `${scene.buildings.length} buildings, ${scene.roads.length} roads`;
    console.info(`[sketch] scene ready in ${total}, merging areas ${milliseconds(merging)}, ${sizes}`);
  }
  return scene;
}

function prepareNames(map: MapLibreMap, features: MapFeatures, width: number, height: number, language: string) {
  const margin = 40;
  const visible = ([pointX, pointY]: Point) => pointX > -margin && pointY > -margin && pointX < width + margin && pointY < height + margin;
  const name = (feature: GeoJSONFeature) => labelName(feature.properties, language);
  const project = (position: Position): Point => {
    const projected = map.project([position[0], position[1]]);
    return [projected.x, projected.y];
  };
  const lines = (list: GeoJSONFeature[], kindOf = ({ properties }: GeoJSONFeature) => String(properties.class)): Label[] =>
    list.flatMap((feature) =>
      toShape(map, feature.geometry)
        .filter((line) => line.points.length > 1 && line.points.some(visible))
        .map((line) => ({ name: name(feature), kind: kindOf(feature), points: line.points })),
    );
  const points = (list: GeoJSONFeature[]): Label[] => {
    const seen = new Set<string>();
    return list.flatMap((feature) => {
      if (feature.geometry.type !== 'Point' || seen.has(name(feature))) return [];
      const point = project(feature.geometry.coordinates);
      if (!visible(point)) return [];
      seen.add(name(feature));
      const { class: kind, rank } = feature.properties;
      if (kind !== 'island') return [{ name: name(feature), kind: String(kind), points: [point] }];
      const spots = [ISLAND_SHIFT, -ISLAND_SHIFT].map((shift): Point => [point[0], point[1] + shift]);
      return [{ name: name(feature), kind: ISLAND_KINDS[Number(rank)] ?? 'islet', points: [point], spots }];
    });
  };

  const aisles = lines(features.aisles);
  const inCarPark = ({ points: way }: Label) => {
    const middle = way[Math.floor(way.length / 2)];
    const start = way[Math.floor(way.length / 2) - 1];
    const spot: Point = [(middle[0] + start[0]) / 2, (middle[1] + start[1]) / 2];
    return aisles.some((aisle) => lineDistance(spot, aisle.points) < AISLE_REACH);
  };

  const isIsland = (feature: GeoJSONFeature) => feature.properties.class === 'island';
  const islandFits = (feature: GeoJSONFeature) => map.getZoom() <= (ISLAND_ZOOMS[Number(feature.properties.rank)] ?? Infinity);

  const seenPoi = new Set<string>();
  const pois = features.pois
    .flatMap((feature): Poi[] => {
      if (feature.geometry.type !== 'Point') return [];
      const point = project(feature.geometry.coordinates);
      const key = `${name(feature)}|${Math.round(point[0] / 20)}|${Math.round(point[1] / 20)}`;
      if (!visible(point) || seenPoi.has(key)) return [];
      seenPoi.add(key);
      const subclass = String(feature.properties.subclass);
      const kind = String(feature.properties.class);
      const icon = (kind === 'place_of_worship' && FAITH_ICONS[subclass]) || POI_ICONS[OWN_ICONS.includes(subclass) ? subclass : kind] || 'star';
      const fame = LANDMARK_ICONS.includes(icon) && !NOT_LANDMARKS.includes(subclass) ? Object.keys(feature.properties).filter((key) => FOREIGN_NAME.test(key)).length : 0;
      if (STATE_CLASSES.includes(kind) && fame < LEAST_STATE_FAME) return [];
      return [{ name: name(feature), icon, rank: OLD_WALLS.includes(icon) ? 0 : Number(feature.properties.rank ?? 99), point, fame }];
    })
    .sort((first, second) => first.rank - second.rank);

  const seenPeak = new Set<string>();
  const peaks = features.peaks.flatMap((feature): Peak[] => {
    if (feature.geometry.type !== 'Point') return [];
    const elevation = Number(feature.properties.ele);
    const known = feature.properties.ele !== undefined && Number.isFinite(elevation);
    if (!name(feature) && !(known && elevation >= LOWEST_NAMELESS_HILL)) return [];
    const point = project(feature.geometry.coordinates);
    const key = `${Math.round(point[0] / 4)}|${Math.round(point[1] / 4)}`;
    if (!visible(point) || seenPeak.has(key)) return [];
    seenPeak.add(key);
    return [{ name: name(feature), ele: known ? Math.round(elevation) : null, kind: PEAK_KINDS.find((kind) => kind === feature.properties.class) ?? 'peak', point }];
  });

  const roadNumbers = features.roadNumbers.flatMap((feature): Label[] => {
    const number = String(feature.properties.ref).split(';')[0].trim();
    if (!ROAD_NUMBER.test(number)) return [];
    return lines([feature]).map((label) => ({ ...label, name: number }));
  });

  const exits =
    map.getZoom() < EXIT_ZOOM
      ? []
      : features.exits.flatMap(({ geometry, properties }): Label[] => {
          const number = String(properties.ref).split(';')[0].trim();
          if (geometry.type !== 'Point' || !EXIT_NUMBER.test(number)) return [];
          const at = project(geometry.coordinates);
          return visible(at) ? [{ name: number, kind: String(properties.class), points: [at] }] : [];
        });

  const ranked = (list: GeoJSONFeature[], order: string[]): Label[] => {
    const kindOf = ({ properties }: GeoJSONFeature) => String(properties.subclass ?? properties.class);
    const place = (feature: GeoJSONFeature) => order.indexOf(kindOf(feature));
    const seen = new Set<string>();
    return [...list]
      .sort((first, second) => place(first) - place(second) || Number(first.properties.rank ?? 99) - Number(second.properties.rank ?? 99))
      .flatMap((feature): Label[] => {
        const kind = kindOf(feature);
        if (feature.geometry.type !== 'Point' || seen.has(name(feature))) return [];
        const point = project(feature.geometry.coordinates);
        if (!visible(point)) return [];
        seen.add(name(feature));
        return [{ name: name(feature), kind, points: [point] }];
      });
  };

  const wayKind = ({ properties }: GeoJSONFeature) =>
    properties.subclass === 'pedestrian' ? 'pedestrian' : FOOTWAYS.includes(String(properties.class)) ? 'trail' : String(properties.class);
  const wayNames = lines(features.streetNames.filter(({ properties }) => !INDOORS.includes(String(properties.subclass))), wayKind).filter((label) => (CODED.includes(label.kind) ? REAL_NAME.test(label.name) : label.name));
  const onRoads = new Set(wayNames.filter(({ kind }) => kind !== 'trail').map((label) => label.name));

  const gates = features.gates.flatMap(({ geometry, properties }): Label[] => {
    const number = String(properties.ref).trim();
    if (geometry.type !== 'Point' || !HOUSE_NUMBER.test(number)) return [];
    const point = project(geometry.coordinates);
    return visible(point) ? [{ name: number, kind: 'gate', points: [point] }] : [];
  });

  const numbersAt = new Set<string>();
  const houseNumbers = features.houseNumbers.flatMap(({ geometry, properties }): Label[] => {
    const number = String(properties.housenumber ?? '').trim();
    if (!HOUSE_NUMBER.test(number)) return [];
    const spots = geometry.type === 'Point' ? [geometry.coordinates] : geometry.type === 'MultiPoint' ? geometry.coordinates : [];
    return spots.flatMap((spot): Label[] => {
      const point = project(spot);
      const key = `${number}|${Math.round(point[0] / 30)}|${Math.round(point[1] / 30)}`;
      if (!visible(point) || numbersAt.has(key)) return [];
      numbersAt.add(key);
      return [{ name: number, kind: 'number', points: [point] }];
    });
  });

  const bigParks =
    map.getZoom() >= RESERVE_ZOOM
      ? parkLabels(
          features.parkAreas.flatMap((feature) =>
            splitPolygons([feature]).map((polygon) => ({ name: name(feature), kind: isNational(feature) ? 'national_park' : 'reserve', shape: toShape(map, polygon) })),
          ),
          width,
          height,
        )
      : [];

  const viewpoints = features.viewpoints
    .flatMap((feature): Label[] => {
      if (feature.geometry.type !== 'Point') return [];
      const point = project(feature.geometry.coordinates);
      return visible(point) ? [{ name: name(feature), kind: 'viewpoint', points: [point] }] : [];
    })
    .sort((first, second) => Number(!first.name) - Number(!second.name));

  const waymarks = features.waymarks.flatMap(({ geometry, properties }): Waymark[] => {
    if (geometry.type !== 'Point') return [];
    const point = project(geometry.coordinates);
    return visible(point) ? [{ kind: properties.subclass === 'guidepost' ? 'post' : 'water', point }] : [];
  });
  const outline = (line: Position[]) => line.map(project);
  const nearView = ({ points: way }: BorderName) => {
    const [left, top, right, bottom] = boundsOf(way);
    return right > 0 && bottom > 0 && left < width && top < height;
  };

  return {
    waymarks,
    borderNames: borderNames(features.borders, language, outline).filter(nearView),
    streetNames: wayNames.filter((label) => !(label.kind === 'service' && inCarPark(label)) && !(label.kind === 'trail' && onRoads.has(label.name))),
    liftNames: wayNames.filter((label) => label.kind === 'aerialway'),
    ferryNames: wayNames.filter((label) => label.kind === 'ferry'),
    viewpoints,
    houseNumbers: [...gates, ...houseNumbers],
    places: points([...features.places.filter((feature) => !isIsland(feature)).sort((first, second) => Number(first.properties.rank ?? 99) - Number(second.properties.rank ?? 99)), ...features.places.filter((feature) => isIsland(feature) && islandFits(feature))]),
    waterNames: [
      ...points(features.waterNames.filter((feature) => feature.geometry.type === 'Point')),
      ...lines(features.waterNames.filter((feature) => feature.geometry.type !== 'Point')),
    ],
    pois,
    peaks,
    roadNumbers,
    exits,
    stations: ranked(features.stations.filter(({ properties }) => STATION_ORDER.includes(String(properties.subclass))), STATION_ORDER),
    parkNames: [...bigParks, ...ranked([...features.reserveNames, ...features.parkNames], PARK_ORDER).filter((label) => !bigParks.some((park) => park.name === label.name))],
    airports: ranked(features.airports.filter(({ properties }) => !HELIPORT.test(String(properties.name)) && map.getZoom() >= (AIRPORT_ZOOMS[String(properties.class)] ?? SMALL_AIRPORT_ZOOM)), Object.keys(AIRPORT_ZOOMS)),
    ridgeNames: lines(features.ridgeNames).filter((label) => label.name),
  };
}
