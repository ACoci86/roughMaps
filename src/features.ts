import type { Map, GeoJSONFeature, FilterSpecification, ExpressionSpecification } from 'maplibre-gl';
import type { Feature } from 'geojson';
import { besideView } from './dateline';

export type MapFeatures = {
  water: GeoJSONFeature[];
  green: GeoJSONFeature[];
  forest: GeoJSONFeature[];
  fields: GeoJSONFeature[];
  sand: GeoJSONFeature[];
  ice: GeoJSONFeature[];
  rock: GeoJSONFeature[];
  lifts: GeoJSONFeature[];
  buildings: Feature[];
  bridges: GeoJSONFeature[];
  roads: GeoJSONFeature[];
  railways: GeoJSONFeature[];
  streetNames: GeoJSONFeature[];
  places: GeoJSONFeature[];
  waterNames: GeoJSONFeature[];
  pois: GeoJSONFeature[];
  peaks: GeoJSONFeature[];
  streams: GeoJSONFeature[];
  vines: GeoJSONFeature[];
  orchards: GeoJSONFeature[];
  pitches: GeoJSONFeature[];
  sports: GeoJSONFeature[];
  graves: GeoJSONFeature[];
  marsh: GeoJSONFeature[];
  runways: GeoJSONFeature[];
  aprons: GeoJSONFeature[];
  airfields: GeoJSONFeature[];
  sea: GeoJSONFeature[];
  shallows: GeoJSONFeature[];
  aisles: GeoJSONFeature[];
  meadow: GeoJSONFeature[];
  moor: GeoJSONFeature[];
  golf: GeoJSONFeature[];
  scree: GeoJSONFeature[];
  crags: GeoJSONFeature[];
  cliffs: GeoJSONFeature[];
  races: GeoJSONFeature[];
  ferries: GeoJSONFeature[];
  borders: GeoJSONFeature[];
  campuses: GeoJSONFeature[];
  waymarks: GeoJSONFeature[];
  quarries: GeoJSONFeature[];
  roadNumbers: GeoJSONFeature[];
  exits: GeoJSONFeature[];
  stations: GeoJSONFeature[];
  parkNames: GeoJSONFeature[];
  reserves: GeoJSONFeature[];
  reserveNames: GeoJSONFeature[];
  parkAreas: GeoJSONFeature[];
  dams: GeoJSONFeature[];
  gates: GeoJSONFeature[];
  airports: GeoJSONFeature[];
  ridgeNames: GeoJSONFeature[];
  railTunnels: GeoJSONFeature[];
  counties: GeoJSONFeature[];
  allotments: GeoJSONFeature[];
  flowers: GeoJSONFeature[];
  tracks: GeoJSONFeature[];
  playgrounds: GeoJSONFeature[];
  dryLakes: GeoJSONFeature[];
  settled: GeoJSONFeature[];
  helipads: GeoJSONFeature[];
  grounds: GeoJSONFeature[];
  military: GeoJSONFeature[];
  viewpoints: GeoJSONFeature[];
  houseNumbers: GeoJSONFeature[];
  housesZoom?: number;
};

const SOURCE = 'openmaptiles';

const RAIL = ['rail', 'transit'];
const NOT_ROADS = [...RAIL, 'aerialway', 'raceway', 'raceway_construction', 'ferry'];

export const POI_ICONS: Record<string, string> = {
  cafe: 'cafe',
  ice_cream: 'cafe',
  bakery: 'cafe',
  restaurant: 'restaurant',
  fast_food: 'restaurant',
  bar: 'bar',
  beer: 'bar',
  place_of_worship: 'worship',
  museum: 'museum',
  art_gallery: 'museum',
  castle: 'castle',
  ruins: 'ruin',
  monument: 'monument',
  harbor: 'anchor',
  ferry_terminal: 'anchor',
  hospital: 'hospital',
  school: 'school',
  college: 'school',
  library: 'school',
  attraction: 'star',
  stadium: 'stadium',
  zoo: 'zoo',
  theme_park: 'wheel',
  water_park: 'slide',
  office: 'townhall',
  town_hall: 'townhall',
  theatre: 'theatre',
  cinema: 'cinema',
  campsite: 'tent',
  alpine_hut: 'hut',
  wilderness_hut: 'hut',
};

export const FAITH_ICONS: Record<string, string> = {
  christian: 'church',
  muslim: 'mosque',
  jewish: 'synagogue',
  buddhist: 'pagoda',
  taoist: 'pagoda',
  chinese_folk: 'pagoda',
  confucian: 'pagoda',
  shinto: 'torii',
  hindu: 'mandir',
  jain: 'mandir',
  sikh: 'gurdwara',
};

const NUMBERED = ['motorway', 'trunk', 'primary', 'secondary'];
export const NAMED_PARKS = ['park', 'garden', 'golf_course', 'cemetery', 'nature_reserve'];
const SETTLED = ['residential', 'commercial', 'retail', 'industrial'];
const CAMPUSES = ['school', 'university', 'college', 'kindergarten', 'hospital'];
const GROUNDS = ['stadium', 'zoo', 'theme_park', 'water_park'];
export const STATE_CLASSES = ['office', 'town_hall'];
const STATE_KINDS = ['government', 'townhall', 'courthouse'];
const HUTS = ['alpine_hut', 'wilderness_hut'];
const HOUSE_NUMBER_ZOOM = 16.8;
const GATE_ZOOM = 15;
export const DETAIL_ZOOM = 14;
const NATIONAL_PARK = /national ?par[kc]|parc national\b|par(que|co) na[cz]ional|park narodowy|n[aá]rodn[ií] park|n[aá]rodn[yý] park|nationaal park|nasjonalpark|kansallispuisto|nemzeti park|国立公園|國家公園|국립공원/i;
const PARK_NAME = /park|\b(parc|parco|parque|parcul)\b|forest|wilderness|seashore|recreation area|national landscape|nature reserve|wildlife refuge|r[ée]serve naturelle|riserva naturale|reserva natural|naturschutzgebiet|парк|заповедник|公園|公园|공원/i;
const DULL_PARK = /geopark|biosph|\bzone\b|\bzona\b|kernzone|marine|\btrail\b|\bunit\b|heritage|car park|parking/i;

const isLine: ExpressionSpecification = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false];
const isArea: ExpressionSpecification = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];
const isRail: ExpressionSpecification = ['match', ['get', 'class'], RAIL, true, false];
const notRail: ExpressionSpecification = ['match', ['get', 'class'], NOT_ROADS, false, true];
const isTunnel: ExpressionSpecification = ['==', ['get', 'brunnel'], 'tunnel'];
const isSmallWay: ExpressionSpecification = ['match', ['get', 'class'], ['path', 'track', 'service'], true, false];
const isNationalPark: ExpressionSpecification = ['==', ['get', 'class'], 'national_park'];
const isDry: ExpressionSpecification = ['==', ['get', 'intermittent'], 1];
const isLift: ExpressionSpecification = ['==', ['get', 'class'], 'aerialway'];

function planted(kinds: string[]): ExpressionSpecification {
  return ['match', ['get', 'subclass'], kinds, true, false];
}

function read(map: Map, sourceLayer: string, filter?: FilterSpecification): GeoJSONFeature[] {
  return besideView(map, map.querySourceFeatures(SOURCE, { sourceLayer, filter }));
}

function landcover(map: Map, classes: string[]): GeoJSONFeature[] {
  return read(map, 'landcover', ['match', ['get', 'class'], classes, true, false]);
}

export function bordersIn(map: Map): GeoJSONFeature[] {
  return read(map, 'boundary', ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]]);
}

export function isNational({ properties }: GeoJSONFeature): boolean {
  return properties.class === 'national_park' || (NATIONAL_PARK.test(String(properties.name)) && !DULL_PARK.test(String(properties.name)));
}

export function isPark(feature: GeoJSONFeature): boolean {
  const known = String(feature.properties.name);
  return isNational(feature) || (PARK_NAME.test(known) && !DULL_PARK.test(known));
}

export function readFeatures(map: Map): MapFeatures {
  const streams = read(map, 'waterway', ['all', isLine, ['!', isTunnel]]);
  return {
    water: read(map, 'water', ['!', isDry]),
    dryLakes: read(map, 'water', isDry),
    green: [...read(map, 'park', ['==', ['get', 'class'], 'nature_reserve']), ...landcover(map, ['grass'])],
    forest: landcover(map, ['wood']),
    fields: read(map, 'landcover', ['all', ['==', ['get', 'class'], 'farmland'], ['!', planted(['vineyard', 'orchard'])]]),
    sand: landcover(map, ['sand']),
    ice: landcover(map, ['ice']),
    rock: landcover(map, ['rock']),
    lifts: read(map, 'transportation', ['all', isLine, isLift]),
    buildings: read(map, 'building'),
    bridges: read(map, 'transportation', isArea),
    roads: read(map, 'transportation', ['all', isLine, notRail, ['!', ['all', isSmallWay, isTunnel]]]),
    railways: read(map, 'transportation', ['all', isLine, isRail, ['!', isTunnel]]),
    streetNames: read(map, 'transportation_name', ['has', 'name']),
    places: read(map, 'place', ['match', ['get', 'class'], ['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood', 'borough', 'island', 'hamlet', 'isolated_dwelling'], true, false]),
    waterNames: [...read(map, 'water_name', ['has', 'name']), ...streams.filter((stream) => 'name' in stream.properties)],
    pois: read(map, 'poi', [
      'all',
      ['has', 'name'],
      ['!', planted(['viewpoint'])],
      ['any', ['match', ['get', 'class'], STATE_CLASSES, false, true], planted(STATE_KINDS)],
      ['any', ['match', ['get', 'class'], Object.keys(POI_ICONS), true, false], ['match', ['get', 'subclass'], HUTS, true, false]],
    ]),
    peaks: read(map, 'mountain_peak', ['match', ['get', 'class'], ['peak', 'volcano', 'saddle'], true, false]),
    streams,
    vines: read(map, 'landcover', planted(['vineyard'])),
    orchards: read(map, 'landcover', planted(['orchard'])),
    pitches: read(map, 'landuse', ['==', ['get', 'class'], 'pitch']),
    sports: read(map, 'poi', ['==', ['get', 'class'], 'pitch']),
    graves: read(map, 'landuse', ['==', ['get', 'class'], 'cemetery']),
    marsh: read(map, 'landcover', ['all', ['==', ['get', 'class'], 'wetland'], ['!', planted(['tidalflat', 'saltern', 'mud'])]]),
    runways: read(map, 'aeroway', ['all', isLine, ['match', ['get', 'class'], ['runway', 'taxiway'], true, false]]),
    aprons: read(map, 'aeroway', ['all', isArea, ['==', ['get', 'class'], 'apron']]),
    airfields: read(map, 'aeroway', ['all', isArea, ['==', ['get', 'class'], 'aerodrome']]),
    sea: read(map, 'water', ['==', ['get', 'class'], 'ocean']),
    shallows: landcover(map, ['wetland', 'sand']),
    aisles: read(map, 'transportation', ['all', isLine, ['==', ['get', 'service'], 'parking_aisle']]),
    meadow: read(map, 'landcover', planted(['meadow', 'grassland'])),
    moor: read(map, 'landcover', planted(['heath', 'scrub', 'shrubbery', 'fell', 'tundra'])),
    golf: read(map, 'landcover', planted(['golf_course'])),
    scree: read(map, 'landcover', planted(['scree'])),
    crags: read(map, 'landcover', planted(['bare_rock'])),
    cliffs: read(map, 'mountain_peak', ['all', isLine, ['==', ['get', 'class'], 'cliff']]),
    races: read(map, 'transportation', ['all', isLine, ['==', ['get', 'class'], 'raceway'], ['!', isTunnel]]),
    ferries: read(map, 'transportation', ['all', isLine, ['==', ['get', 'class'], 'ferry']]),
    borders: bordersIn(map),
    campuses: read(map, 'landuse', ['match', ['get', 'class'], CAMPUSES, true, false]),
    quarries: read(map, 'landuse', ['==', ['get', 'class'], 'quarry']),
    roadNumbers: read(map, 'transportation_name', ['all', isLine, ['has', 'ref'], ['match', ['get', 'class'], NUMBERED, true, false]]),
    exits: read(map, 'transportation_name', ['all', ['==', ['get', 'subclass'], 'junction'], ['has', 'ref'], ['match', ['get', 'class'], ['motorway', 'trunk'], true, false]]),
    stations: read(map, 'poi', ['all', ['has', 'name'], ['==', ['get', 'class'], 'railway']]),
    reserves: read(map, 'park', ['all', isArea, ['any', isNationalPark, ['has', 'name']]]).filter(isNational),
    parkAreas: map.getZoom() < DETAIL_ZOOM ? read(map, 'park', ['all', isArea, ['has', 'name']]).filter(isPark) : [],
    reserveNames: read(map, 'park', ['all', ['has', 'name'], isNationalPark]).filter((feature) => feature.geometry.type === 'Point'),
    airports: read(map, 'aerodrome_label', ['has', 'name']),
    ridgeNames: read(map, 'mountain_peak', ['all', isLine, ['has', 'name']]),
    railTunnels: read(map, 'transportation', ['all', isLine, ['==', ['get', 'class'], 'rail'], isTunnel]),
    counties: read(map, 'boundary', ['all', ['>', ['get', 'admin_level'], 2], ['<=', ['get', 'admin_level'], 6], ['!=', ['get', 'maritime'], 1]]),
    allotments: read(map, 'landcover', planted(['allotments'])),
    flowers: read(map, 'landcover', planted(['flowerbed'])),
    tracks: read(map, 'landuse', ['==', ['get', 'class'], 'track']),
    playgrounds: read(map, 'landuse', ['==', ['get', 'class'], 'playground']),
    settled: read(map, 'landuse', ['match', ['get', 'class'], SETTLED, true, false]),
    helipads: read(map, 'aeroway', ['==', ['get', 'class'], 'helipad']),
    grounds: read(map, 'landuse', ['match', ['get', 'class'], GROUNDS, true, false]),
    military: read(map, 'landuse', ['==', ['get', 'class'], 'military']),
    parkNames: read(map, 'poi', ['all', ['has', 'name'], planted(NAMED_PARKS)]),
    viewpoints: read(map, 'poi', planted(['viewpoint'])),
    waymarks: map.getZoom() >= DETAIL_ZOOM ? read(map, 'poi', planted(['guidepost', 'drinking_water'])) : [],
    dams: read(map, 'landuse', ['==', ['get', 'class'], 'dam']),
    gates: map.getZoom() >= GATE_ZOOM ? read(map, 'aeroway', ['all', ['==', ['get', 'class'], 'gate'], ['has', 'ref']]) : [],
    houseNumbers: map.getZoom() >= HOUSE_NUMBER_ZOOM ? read(map, 'housenumber') : [],
  };
}
