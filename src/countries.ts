import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Label, Peak, Point, Scene } from './sketch';
import type { Region } from './regions';
import { fold, loadCities, type City, type Place } from './search';
import { nearestLongitude } from './dateline';
import { fetchAgain } from './retry';
import { boundsOf, insideShape, lineDistance, ringArea, shortStrokes, simplifyShape } from './shapes';
import { findRegion, loadRegionList, loadRegionShapes, loadedRegions, regionsIn, type Province } from './provinces';

export type Ring = [number, number][];
export type Polygon = Ring[];
type Line = { points: Point[]; closed: boolean };
type Shape = Line[];

export type Country = {
  index: number;
  extent: [number, number, number, number];
  names: string[];
  short: string;
  capital: [string, number, number] | null;
  label: [number, number];
  bounds: [number, number, number, number];
  shapes: Polygon[];
  codes: string[];
};

type CountryRow = [string[], string, [string, number, number] | null, [number, number], [number, number, number, number], Polygon[], string];
type Lake = [string, Polygon[]];
type River = [string, number, Ring[]];
type Area = [string, number, Polygon[]];
type Nature = { lakes: Lake[]; rivers: River[]; cells?: string[]; seas?: Area[]; ranges?: Area[]; deserts?: Area[]; ice?: Area[]; peaks?: [string, number, number][]; divided?: number[] };
type Waters = { lakes: [number, ...Lake][]; rivers: [number, ...River][] };

export type Town = { name: string; point: Point; capital: boolean };

let countryList: Promise<Country[]> | null = null;
let natureData: Promise<Nature> | null = null;
let ready: { countries: Country[]; nature: Nature; cities: City[] } | null = null;

export function loadCountries(): Promise<Country[]> {
  countryList ??= fetchAgain('/countries.json', (response) => response.json() as Promise<CountryRow[]>).then((rows) => {
    if (!rows) countryList = null;
    return (rows ?? []).map(([names, short, capital, label, bounds, shapes, codes], index) => ({
      index,
      extent: extentOf(shapes),
      names,
      short,
      capital,
      label,
      bounds,
      shapes,
      codes: codes ? codes.split(' ') : [],
    }));
  });
  return countryList;
}

function loadNature(): Promise<Nature> {
  natureData ??= fetchAgain('/nature.json', (response) => response.json() as Promise<Nature>).then((nature) => {
    if (!nature) natureData = null;
  return nature ?? { lakes: [], rivers: [] };
  });
  return natureData;
}

function extentOf(shapes: Polygon[]): [number, number, number, number] {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const rings of shapes) {
    for (const [longitude, latitude] of rings[0]) {
      west = Math.min(west, longitude);
      south = Math.min(south, latitude);
      east = Math.max(east, longitude);
      north = Math.max(north, latitude);
    }
  }
  return [west, south, east, north];
}

const DETAIL_ZOOM = 5.5;
const MAXIMUM_DETAIL_FILES = 40;
const details = new Map<number, Promise<Polygon[] | null>>();
const loadedDetails = new Map<number, Polygon[]>();
const WATER_CELL = 15;
const CELLS_AROUND = 24;
const waters = new Map<string, Promise<Waters | null>>();
const loadedWaters = new Map<string, Waters>();

function inBounds(map: MapLibreMap, [west, south, east, north]: Country['extent']): boolean {
  const view = map.getBounds();
  if (north < view.getSouth() || south > view.getNorth()) return false;
  return [-360, 0, 360].some((shift) => east + shift >= view.getWest() && west + shift <= view.getEast());
}

function cellsInView(map: MapLibreMap, known: string[]): string[] {
  const view = map.getBounds();
  const cells = new Set<string>();
  for (let column = Math.floor(view.getWest() / WATER_CELL); column <= Math.floor(view.getEast() / WATER_CELL); column++) {
    for (let row = Math.floor(view.getSouth() / WATER_CELL); row <= Math.floor(view.getNorth() / WATER_CELL); row++) {
      cells.add(`${((((column + CELLS_AROUND / 2) % CELLS_AROUND) + CELLS_AROUND) % CELLS_AROUND) - CELLS_AROUND / 2}_${row}`);
    }
  }
  return known.filter((cell) => cells.has(cell));
}

function loadWaters(cell: string): Promise<Waters | null> {
  let request = waters.get(cell);
  if (!request) {
    request = fetchAgain(`/waters/${cell}.json`, (response) => response.json() as Promise<Waters>).then((found) => {
      if (found) loadedWaters.set(cell, found);
      else waters.delete(cell);
      return found;
    });
    waters.set(cell, request);
  }
  return request;
}

function natureInView(map: MapLibreMap, nature: Nature): Nature {
  const cells = map.getZoom() >= DETAIL_ZOOM ? cellsInView(map, nature.cells ?? []) : [];
  const found = cells.map((cell) => loadedWaters.get(cell));
  if (!found.length || !found.every((cell) => cell !== undefined)) return nature;
  const lakes = new Map<number, Lake>();
  const rivers = new Map<number, River>();
  for (const cell of found) {
    for (const [id, ...lake] of cell.lakes) lakes.set(id, lake);
    for (const [id, ...river] of cell.rivers) rivers.set(id, river);
  }
  return { lakes: [...lakes.values()], rivers: [...rivers.values()] };
}

export type Wish = { focus: string | null; region: string | null; regions: boolean };

export async function loadDetails(map: MapLibreMap, { focus, region, regions }: Wish = { focus: null, region: null, regions: false }): Promise<void> {
  if (!ready) return;
  const close = map.getZoom() >= DETAIL_ZOOM;
  const home = ready.countries.find((country) => country.names[0] === focus);
  const wanted = close ? ready.countries.filter((country) => inBounds(map, country.extent)).slice(0, MAXIMUM_DETAIL_FILES) : home && region !== null ? [home] : [];
  await Promise.all([
    ...(home && (regions || region !== null) ? [loadRegionList(), loadRegionShapes(home.index)] : []),
    ...(close ? cellsInView(map, ready.nature.cells ?? []).map(loadWaters) : []),
    ...wanted.map((country) => {
      let request = details.get(country.index);
      if (!request) {
        request = fetchAgain(`/detail/${country.index}.json`, (response) => response.json() as Promise<Polygon[]>).then((shapes) => {
          if (shapes) loadedDetails.set(country.index, shapes);
          else details.delete(country.index);
          return shapes;
        });
        details.set(country.index, request);
      }
      return request;
    }),
  ]);
}

export async function loadCountryData(): Promise<void> {
  const [countries, nature, cities] = await Promise.all([loadCountries(), loadNature(), loadCities()]);
  ready = { countries, nature, cities };
}

export function countryPlace(country: Country): Place {
  const [west, south, east, north] = country.bounds;
  const name = country.names[0];
  return {
    name,
    label: `${name} (whole country)`,
    center: [(west + east) / 2, (south + north) / 2],
    bounds: [
      [west, south],
      [east, north],
    ],
    country: name,
  };
}

export const WORLD: Place = {
  name: 'World',
  label: 'World map',
  center: [11, 30],
  bounds: [
    [-169, -56],
    [191, 78],
  ],
  country: '',
};

const WORLD_WORDS = ['world', 'world map', 'the world', 'earth', 'globe', 'mondo', 'monde', 'welt', 'weltkarte', 'mundo', 'mapamundi'];

export const isWorld = (place: Place) => place.country === '';

export function isDivided(name: string): boolean {
  const country = ready?.countries.find((candidate) => candidate.names[0] === name);
  return country !== undefined && (ready?.nature.divided ?? []).includes(country.index);
}

export function divisionsOf(name: string): Province[] {
  const country = ready?.countries.find((candidate) => candidate.names[0] === name);
  return country && isDivided(name) ? regionsIn(country.index) : [];
}

export const shownName = (country: Country) => (country.short && !country.short.includes('.') ? country.short : country.names[0]);

const inPolygon = (point: Point, rings: Polygon) => insideShape(point, rings.map((ring) => ({ points: ring, closed: true })));

export async function countryAt(longitude: number, latitude: number): Promise<Country | null> {
  const countries = (await loadCountries()).filter((country) => country.short);
  const spots = [0, 360, -360].map((shift): Point => [longitude + shift, latitude]);
  const inside = countries.find(({ shapes }) => shapes.some((rings) => spots.some((spot) => inPolygon(spot, rings))));
  if (inside) return inside;
  let nearest: Country | null = null;
  let least = Infinity;
  for (const country of countries) {
    for (const [ring] of country.shapes) {
      const away = Math.min(...spots.map((spot) => lineDistance(spot, ring)));
      if (away < least) [least, nearest] = [away, country];
    }
  }
  return nearest;
}

const SPOT_HEIGHTS = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8];

export function spotIn({ shapes, label }: Country): [number, number] {
  if (shapes.some((rings) => inPolygon(label, rings))) return label;
  const [largest] = [...shapes].sort((first, second) => ringArea(second[0]) - ringArea(first[0]));
  if (!largest) return label;
  const [west, south, east, north] = boundsOf(largest[0]);
  for (const height of SPOT_HEIGHTS) {
    const latitude = south + (north - south) * height;
    for (const width of SPOT_HEIGHTS) {
      const spot: Point = [west + (east - west) * width, latitude];
      if (inPolygon(spot, largest)) return spot;
    }
  }
  return label;
}

export function flatBounds(bounds: Place['bounds']): Place['bounds'] {
  const [southWest, northEast] = bounds.map(([longitude, latitude]): [number, number] => [longitude, Math.min(HIGHEST_LATITUDE, Math.max(-HIGHEST_LATITUDE, latitude))]);
  return [southWest, northEast];
}

export async function matchCountries(query: string, limit = 3): Promise<Place[]> {
  const search = fold(query);
  if (search.length < 2) return [];
  const countries = await loadCountries();
  const starts: Country[] = [];
  const words: Country[] = [];
  for (const country of countries) {
    if (!country.short) continue;
    const names = country.names.map(fold);
    if (names.some((name) => name.startsWith(search))) starts.push(country);
    else if (search.length > 2 && names.some((name) => name.includes(` ${search}`))) words.push(country);
  }
  const world = WORLD_WORDS.some((word) => word === search || (search.length > 3 && word.startsWith(search))) ? [WORLD] : [];
  return [...world, ...[...starts, ...words].map(countryPlace)].slice(0, limit);
}

export async function findCountry(name: string): Promise<Country | null> {
  const search = fold(name);
  if (!search) return null;
  const countries = await loadCountries();
  return countries.find((country) => country.names.some((countryName) => fold(countryName) === search)) ?? null;
}

const FOCUS_SIZE = 'nation-focus';
const ROOM_STEP = 22;
const LEAST_ROOM = 14;
const MOST_SPOTS = 6;
const SPOT_GAP = 40;
const MOST_PEAKS = 6;
const PEAK_GAP = 70;
const PEAK_REACH = 14;
const SMALLEST_ICE = 5;
export const WORLD_ZOOM = 2.2;
const BORDER_STROKE = 48;
const WORLD_LETTER = 3.1;
const WORLD_RIVER = 2;
const WORLD_SEA = 1;
const FINE_ZOOM = 5.5;
const MAIN_DESERT = 3;

const HIGHEST_LATITUDE = 85.05;
const SIDE_DEGREES = 5;
const WORLDS = [-360, 0, 360];

function worldsInView(map: MapLibreMap): (ring: Ring) => number[] {
  const view = map.getBounds();
  const [west, east] = [view.getWest() - SIDE_DEGREES, view.getEast() + SIDE_DEGREES];
  return (ring) => {
    let [left, right] = [Infinity, -Infinity];
    for (const [longitude] of ring) {
      left = Math.min(left, longitude);
      right = Math.max(right, longitude);
    }
    return WORLDS.filter((shift) => right + shift >= west && left + shift <= east);
  };
}

function pieceSizes(shape: Shape): { point: Point; size: number }[] {
  return shape.map(({ points }) => {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [pointX, pointY] of points) {
      left = Math.min(left, pointX);
      top = Math.min(top, pointY);
      right = Math.max(right, pointX);
      bottom = Math.max(bottom, pointY);
    }
    return { point: [(left + right) / 2, (top + bottom) / 2], size: Math.max(right - left, bottom - top) };
  });
}

const shapeSize = (shape: Shape) => Math.max(...pieceSizes(shape).map(({ size }) => size));

function around([pointX, pointY]: Point, name: string, gap: number): Point[] {
  const half = name.length * 4.6 + 12;
  const beside = [half, half + 14].flatMap((reach) => [0, -9, 9].flatMap((rise): Point[] => [[pointX + reach, pointY + rise], [pointX - reach, pointY + rise]]));
  return [[pointX, pointY + gap], ...beside];
}

function freeSpot(start: Point, name: string, shape: Shape, towns: Town[]): Point {
  const halfWidth = name.length * 11 + 10;
  const halfHeight = 24;
  const clearOfTowns = ([spotX, spotY]: Point) =>
    towns.every(({ point: [townX, townY] }) => Math.abs(townX - spotX) > halfWidth + 8 || Math.abs(townY - spotY) > halfHeight + 8);
  for (const onLand of [true, false]) {
    for (let radius = 0; radius <= 160; radius += 20) {
      for (let step = 0; step < Math.max(1, radius / 5); step++) {
        const angle = (step / Math.max(1, radius / 5)) * Math.PI * 2;
        const point: Point = [start[0] + Math.cos(angle) * radius * 1.6, start[1] + Math.sin(angle) * radius];
        if ((!onLand || insideShape(point, shape)) && clearOfTowns(point)) return point;
      }
    }
  }
  return start;
}

function spotsNear(shape: Shape, [middleX, middleY]: Point): Point[] {
  return [0, -10, 10, -20, 20].flatMap((rise) => [0, -12, 12, -24, 24].map((side): Point => [middleX + side, middleY + rise])).filter((spot) => insideShape(spot, shape));
}

function roomySpots(shape: Shape, name: string, width: number, height: number): Point[] {
  const half = name.length * 4.8 + 8;
  const outer = shape.map(({ points }) => boundsOf(points));
  const found: { point: Point; room: number }[] = [];
  for (let spotY = 30; spotY < height - 24; spotY += ROOM_STEP) {
    for (let spotX = half + 12; spotX < width - half - 12; spotX += ROOM_STEP) {
      if (!outer.some(([left, top, right, bottom]) => spotX > left && spotX < right && spotY > top && spotY < bottom)) continue;
      if (![-1, 0, 1].every((side) => insideShape([spotX + side * half * 0.9, spotY], shape))) continue;
      const shore = Math.min(...shape.map(({ points }) => lineDistance([spotX, spotY], points)));
      const room = Math.min(shore, spotX, width - spotX, spotY, height - spotY);
      if (room >= LEAST_ROOM) found.push({ point: [spotX, spotY], room });
    }
  }
  const kept: Point[] = [];
  for (const { point } of found.sort((first, second) => second.room - first.room)) {
    if (kept.length === MOST_SPOTS) break;
    if (kept.every((other) => Math.hypot(other[0] - point[0], other[1] - point[1]) > SPOT_GAP)) kept.push(point);
  }
  return kept;
}

export function prepareCountryScene(map: MapLibreMap, focus: string | null, title: string, wish: Partial<Wish> = {}): Scene {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const center = map.getCenter().toArray() as [number, number];
  const zoom = map.getZoom();
  const margin = 40;
  const onScreen = ([pointX, pointY]: Point) => pointX > -margin && pointY > -margin && pointX < width + margin && pointY < height + margin;
  const flat = (longitude: number, latitude: number): Point => {
    const projected = map.project([longitude, Math.min(HIGHEST_LATITUDE, Math.max(-HIGHEST_LATITUDE, latitude))]);
    return [projected.x, projected.y];
  };
  const project = (longitude: number, latitude: number): Point => flat(nearestLongitude(longitude, center[0]), latitude);
  const worldsOf = worldsInView(map);
  const projectRing = (ring: Ring, shift: number, closed: boolean): Line => ({ points: ring.map(([longitude, latitude]) => flat(longitude + shift, latitude)), closed });
  const inView = (shape: Shape) => shape.some((line) => line.points.some(onScreen)) || covers(shape);
  const covers = (shape: Shape) => {
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const { points } of shape) {
      for (const [pointX, pointY] of points) {
        left = Math.min(left, pointX);
        top = Math.min(top, pointY);
        right = Math.max(right, pointX);
        bottom = Math.max(bottom, pointY);
      }
    }
    return left < width && right > 0 && top < height && bottom > 0;
  };
  const toShape = (polygons: Polygon[]): Shape =>
    shortStrokes(
      simplifyShape(
        polygons.flatMap((rings) => worldsOf(rings[0]).flatMap((shift) => rings.map((ring) => projectRing(ring, shift, true)))),
        0.5,
      ),
      BORDER_STROKE,
    );

  const loaded = ready ?? { countries: [], nature: { lakes: [], rivers: [] }, cities: [] };
  const land: Shape[] = [];
  const landNames: string[] = [];
  const places: Label[] = [];
  const towns: Town[] = [];
  const capitals: { name: string; point: Point; focus: boolean; people: number }[] = [];
  const people = new Map<string, number>();
  for (const city of loaded.cities) if (!people.has(city[0])) people.set(city[0], city[6]);
  let focusIndex = -1;

  const world = focus === null && zoom < WORLD_ZOOM;
  const homeCountry = loaded.countries.find((country) => country.names[0] === focus);
  const divided = homeCountry && (wish.regions || wish.region) ? loadedRegions(homeCountry.index) : null;
  const focusRegion = divided && homeCountry && wish.region ? findRegion(homeCountry.index, wish.region) : null;
  const inFocusRegion = focusRegion ? toShape(divided!.areas[focusRegion.place]) : null;

  const detailed = zoom >= DETAIL_ZOOM;
  for (const country of loaded.countries) {
    const shape = toShape(((detailed || (focusRegion && country === homeCountry)) && loadedDetails.get(country.index)) || country.shapes);
    if (!shape.length || !inView(shape)) continue;
    const isFocus = country === homeCountry && !focusRegion;
    if (isFocus) focusIndex = land.length;
    land.push(shape);
    landNames.push(shownName(country));
    const [labelLongitude, labelLatitude] = country.label;
    const point = project(labelLongitude, labelLatitude);
    const name = isFocus || country.short.includes('.') ? country.names[0] : country.short;
    if (isFocus) places.push({ name, kind: FOCUS_SIZE, points: [onScreen(point) ? point : [width / 2, height / 2]] });
    else if (country !== homeCountry) {
      const [first, ...spots] = [...(onScreen(point) ? [point] : []), ...(world ? spotsNear(shape, point) : []), ...roomySpots(shape, name, width, height)];
      if (name && first && (!world || shapeSize(shape) > name.length * WORLD_LETTER)) places.push({ name, kind: world ? 'world-nation' : 'nation', points: [first], spots });
    }
    if (country.capital && !world) {
      const [name, capitalLongitude, capitalLatitude] = country.capital;
      const point = project(capitalLongitude, capitalLatitude);
      if (point[0] > 10 && point[1] > 10 && point[0] < width - 10 && point[1] < height - 10) {
        capitals.push({ name, point, focus: isFocus, people: people.get(name) ?? 0 });
      }
    }
  }

  if (world) {
    const sizes = new Map(land.map((shape, index) => [landNames[index], shapeSize(shape)]));
    places.sort((first, second) => (sizes.get(second.name) ?? 0) - (sizes.get(first.name) ?? 0));
  }

  const regionNames: Label[] = [];
  if (homeCountry && divided) {
    for (const region of regionsIn(homeCountry.index)) {
      if (region === focusRegion) continue;
      const shape = toShape(divided.areas[region.place] ?? []);
      if (!shape.length || !inView(shape)) continue;
      const point = project(...region.label);
      const [first, ...spots] = [...(onScreen(point) ? [point, ...spotsNear(shape, point)] : []), ...roomySpots(shape, region.names[0], width, height)];
      if (first) regionNames.push({ name: region.names[0], kind: 'region', points: [first], spots });
    }
  }
  if (focusRegion && inFocusRegion?.length) {
    focusIndex = land.length;
    land.push(inFocusRegion);
    landNames.push(focusRegion.names[0]);
    const point = project(...focusRegion.label);
    places.push({ name: focusRegion.names[0], kind: FOCUS_SIZE, points: [onScreen(point) ? point : [width / 2, height / 2]] });
    if (focusRegion.capital) {
      const [name, longitude, latitude] = focusRegion.capital;
      const spot = project(longitude, latitude);
      const known = capitals.find((capital) => Math.hypot(capital.point[0] - spot[0], capital.point[1] - spot[1]) < 8);
      if (known) known.focus = true;
      else if (onScreen(spot)) capitals.push({ name, point: spot, focus: true, people: 0 });
    }
  }

  const crowded = ([pointX, pointY]: Point) => towns.some((town) => Math.hypot(town.point[0] - pointX, town.point[1] - pointY) < 36);
  capitals.sort((first, second) => Number(second.focus) - Number(first.focus) || second.people - first.people);
  for (const { name, point, focus: isFocus } of capitals) {
    if (!isFocus && crowded(point)) continue;
    towns.push({ name, point, capital: true });
    places.push({ name, kind: 'capital', points: [[point[0], point[1] - 16]], spots: around(point, name, 16) });
  }

  const maximumCities = world ? 0 : Math.round(Math.min(40, Math.max(6, 6 + (zoom - 3.5) * 8)));
  const taken = new Set(regionNames.map((region) => region.name));
  let added = 0;
  for (const [name, , , , longitude, latitude] of loaded.cities) {
    if (added >= maximumCities) break;
    const point = project(longitude, latitude);
    if (point[0] < 20 || point[1] < 20 || point[0] > width - 20 || point[1] > height - 20) continue;
    if (crowded(point) || taken.has(name)) continue;
    towns.push({ name, point, capital: false });
    places.push({ name, kind: 'city-dot', points: [[point[0], point[1] - 15]], spots: around(point, name, 15) });
    added++;
  }

  const focusLabel = places.find((place) => place.kind === FOCUS_SIZE);
  if (focusLabel && focusIndex >= 0) {
    const half = focusLabel.name.length * 11 + 16;
    const [spotX, spotY] = freeSpot(focusLabel.points[0], focusLabel.name, land[focusIndex], towns);
    focusLabel.points = [[Math.min(width - half, Math.max(half, spotX)), Math.min(height * 0.72, Math.max(50, spotY))]];
  }

  const islets: Point[] = [];
  const pieces = focusIndex >= 0 ? pieceSizes(land[focusIndex]) : [];
  if (pieces.length && Math.max(...pieces.map((piece) => piece.size)) < 60) {
    for (const { point, size } of pieces) {
      if (size >= 7 || !onScreen(point) || islets.length >= 60) continue;
      if (islets.some(([isletX, isletY]) => Math.hypot(isletX - point[0], isletY - point[1]) < 14)) continue;
      islets.push(point);
    }
  }

  const nature = natureInView(map, loaded.nature);
  const lakes: Shape[] = [];
  const waterNames: Label[] = [];
  for (const [name, polygons] of nature.lakes) {
    const shape = toShape(polygons);
    if (!shape.length || !inView(shape)) continue;
    lakes.push(shape);
    const outer = shape[0].points;
    let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [pointX, pointY] of outer) {
      left = Math.min(left, pointX);
      top = Math.min(top, pointY);
      right = Math.max(right, pointX);
      bottom = Math.max(bottom, pointY);
    }
    if (name && (right - left) * (bottom - top) > 4000) waterNames.push({ name, kind: 'lake', points: [[(left + right) / 2, (top + bottom) / 2]] });
  }

  const rivers: { shape: Shape; rank: number }[] = [];
  const minimumRank = world ? WORLD_RIVER : zoom < 4 ? 4 : zoom < 5.5 ? 6 : 9;
  for (const [name, rank, parts] of nature.rivers) {
    if (rank > minimumRank) continue;
    const lines = parts.flatMap((part) => worldsOf(part).map((shift) => projectRing(part, shift, false)));
    const shape = simplifyShape(lines, 0.5);
    if (!shape.length || !shape.some((line) => line.points.some(onScreen))) continue;
    rivers.push({ shape, rank });
    if (!name || rank > 5 || world) continue;
    for (const { points } of lines) waterNames.push({ name, kind: 'river', points });
  }

  const regionsOf = (areas: Area[] = []): Region[] =>
    areas.flatMap(([name, , polygons]) => {
      const shapes = polygons.flatMap((rings) => worldsOf(rings[0]).map((shift) => rings.map((ring) => projectRing(ring, shift, true)))).filter(inView);
      return shapes.length ? [{ name, shapes }] : [];
    });

  const iceCaps = loaded.countries.filter((country) => country.codes.includes('AQ')).map((country) => toShape(country.shapes));
  const glaciers = (loaded.nature.ice ?? []).map(([, , polygons]) => toShape(polygons));
  const ice = [...iceCaps, ...glaciers].filter((shape) => shape.length && inView(shape) && shapeSize(shape) >= SMALLEST_ICE);

  const home = focusIndex >= 0 ? land[focusIndex] : null;
  const atHome = (point: Point) => !home || insideShape(point, home) || home.some((line) => lineDistance(point, line.points) < PEAK_REACH);
  const peaks: Peak[] = [];
  for (const [name, longitude, latitude] of loaded.nature.peaks ?? []) {
    if (world || peaks.length >= MOST_PEAKS) break;
    const point = project(longitude, latitude);
    if (!onScreen(point) || !atHome(point) || peaks.some((peak) => Math.hypot(peak.point[0] - point[0], peak.point[1] - point[1]) < PEAK_GAP)) continue;
    peaks.push({ name, ele: null, kind: 'peak', point });
  }

  const padding = 30;
  const sea: Shape = [
    {
      points: [
        [-padding, -padding],
        [width + padding, -padding],
        [width + padding, height + padding],
        [-padding, height + padding],
      ],
      closed: true,
    },
  ];

  return {
    width,
    height,
    zoom,
    bearing: map.getBearing(),
    center,
    title,
    pins: [],
    routes: [],
    highlights: [],
    water: [sea],
    waterParts: [],
    green: [],
    forest: [],
    fields: [],
    sand: [],
    ice,
    rock: [],
    lifts: [],
    buildings: [],
    bridges: [],
    roads: [],
    railways: [],
    streetNames: [],
    places,
    waterNames,
    pois: [],
    peaks,
    land,
    focus: focusIndex,
    lakes,
    rivers,
    towns,
    islets,
    seas: regionsOf((loaded.nature.seas ?? []).filter(([, rank]) => !world || rank <= WORLD_SEA)),
    landNames,
    world,
    ranges: regionsOf(world ? [] : loaded.nature.ranges),
    deserts: regionsOf((loaded.nature.deserts ?? []).map(([name, rank, polygons]) => [!world && (rank <= MAIN_DESERT || zoom >= FINE_ZOOM) ? name : '', rank, polygons])),
    glaciers: regionsOf(world ? [] : (loaded.nature.ice ?? []).filter(([name]) => name)),
    regionNames,
    regionBorders: divided ? divided.borders.flatMap((border) => worldsOf(border).map((shift): Shape => [projectRing(border, shift, false)])).filter(inView).map((shape) => shortStrokes(simplifyShape(shape, 0.5), BORDER_STROKE)) : [],
    divided: focusRegion !== null,
    withRegions: wish.regions ?? false,
  };
}
