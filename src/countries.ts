import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Label, Point, Scene } from './sketch';
import { fold, loadCities, type City, type Place } from './search';
import { nearestLongitude } from './dateline';
import { fetchAgain } from './retry';
import { boundsOf, insideShape, lineDistance, simplifyShape } from './shapes';

type Ring = [number, number][];
type Polygon = Ring[];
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
};

type CountryRow = [string[], string, [string, number, number] | null, [number, number], [number, number, number, number], Polygon[]];
type Lake = [string, Polygon[]];
type River = [string, number, Ring[]];
type Nature = { lakes: Lake[]; rivers: River[]; cells?: string[] };
type Waters = { lakes: [number, ...Lake][]; rivers: [number, ...River][] };

export type Town = { name: string; point: Point; capital: boolean };

let countryList: Promise<Country[]> | null = null;
let natureData: Promise<Nature> | null = null;
let ready: { countries: Country[]; nature: Nature; cities: City[] } | null = null;

export function loadCountries(): Promise<Country[]> {
  countryList ??= fetchAgain('/countries.json', (response) => response.json() as Promise<CountryRow[]>).then((rows) => {
    if (!rows) countryList = null;
    return (rows ?? []).map(([names, short, capital, label, bounds, shapes], index) => ({
      index,
      extent: extentOf(shapes),
      names,
      short,
      capital,
      label,
      bounds,
      shapes,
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

export async function loadDetails(map: MapLibreMap): Promise<void> {
  if (!ready || map.getZoom() < DETAIL_ZOOM) return;
  const wanted = ready.countries.filter((country) => inBounds(map, country.extent)).slice(0, MAXIMUM_DETAIL_FILES);
  await Promise.all([
    ...cellsInView(map, ready.nature.cells ?? []).map(loadWaters),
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
  return [...starts, ...words].slice(0, limit).map(countryPlace);
}

export async function findCountry(name: string): Promise<Country | null> {
  const search = fold(name);
  if (!search) return null;
  const countries = await loadCountries();
  return countries.find((country) => country.names.some((countryName) => fold(countryName) === search)) ?? null;
}

function facing(center: [number, number], limit: number) {
  const radiansPerDegree = Math.PI / 180;
  const [centerLongitude, centerLatitude] = center;
  const centerSine = Math.sin(centerLatitude * radiansPerDegree);
  const centerCosine = Math.cos(centerLatitude * radiansPerDegree);
  return (longitude: number, latitude: number) =>
    centerSine * Math.sin(latitude * radiansPerDegree) + centerCosine * Math.cos(latitude * radiansPerDegree) * Math.cos((longitude - centerLongitude) * radiansPerDegree) > limit;
}

const FOCUS_SIZE = 'nation-focus';
const ROOM_STEP = 22;
const LEAST_ROOM = 14;
const MOST_SPOTS = 6;
const SPOT_GAP = 40;

function findHorizon(
  [centerLongitude, centerLatitude]: [number, number],
  project: (longitude: number, latitude: number) => Point,
  [middleX, middleY]: Point,
): { angle: number; radius: number } {
  const radiansPerDegree = Math.PI / 180;
  const centerRadians = centerLatitude * radiansPerDegree;
  let best = { angle: Math.PI / 2, radius: 0 };
  for (let degrees = 0.1; degrees <= 90; degrees = Math.min(degrees * 1.04, degrees + 0.5)) {
    const distance = degrees * radiansPerDegree;
    const latitude = Math.asin(Math.sin(centerRadians) * Math.cos(distance) + Math.cos(centerRadians) * Math.sin(distance) * 0);
    const longitude = centerLongitude * radiansPerDegree + Math.atan2(Math.sin(distance) * Math.cos(centerRadians), Math.cos(distance) - Math.sin(centerRadians) * Math.sin(latitude));
    const [pointX, pointY] = project(longitude / radiansPerDegree, latitude / radiansPerDegree);
    const reach = Math.hypot(pointX - middleX, pointY - middleY);
    if (reach < best.radius) break;
    best = { angle: distance, radius: reach };
  }
  return best;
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

export function prepareCountryScene(map: MapLibreMap, focus: string | null, title: string): Scene {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const center = map.getCenter().toArray() as [number, number];
  const zoom = map.getZoom();
  const margin = 40;
  const onScreen = ([pointX, pointY]: Point) => pointX > -margin && pointY > -margin && pointX < width + margin && pointY < height + margin;
  const project = (longitude: number, latitude: number): Point => {
    const projected = map.project([nearestLongitude(longitude, center[0]), latitude]);
    return [projected.x, projected.y];
  };
  const [middleX, middleY] = project(center[0], center[1]);
  const { angle: horizon, radius } = findHorizon(center, project, [middleX, middleY]);
  const visible = facing(center, Math.cos(horizon * 0.995));
  const clear = facing(center, Math.cos(horizon * 0.75));
  const projectRing = (ring: Ring, closed: boolean): Line | null => {
    const points = ring.filter(([longitude, latitude]) => visible(longitude, latitude)).map(([longitude, latitude]) => project(longitude, latitude));
    return points.length >= (closed ? 3 : 2) ? { points, closed } : null;
  };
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
    simplifyShape(
      polygons.flatMap((rings) => rings.map((ring) => projectRing(ring, true)).filter((line): line is Line => line !== null)),
      0.5,
    );

  const loaded = ready ?? { countries: [], nature: { lakes: [], rivers: [] }, cities: [] };
  const land: Shape[] = [];
  const places: Label[] = [];
  const towns: Town[] = [];
  const capitals: { name: string; point: Point; focus: boolean; people: number }[] = [];
  const people = new Map<string, number>();
  for (const city of loaded.cities) if (!people.has(city[0])) people.set(city[0], city[6]);
  let focusIndex = -1;

  const detailed = zoom >= DETAIL_ZOOM;
  for (const country of loaded.countries) {
    const shape = toShape((detailed && loadedDetails.get(country.index)) || country.shapes);
    if (!shape.length || !inView(shape)) continue;
    const isFocus = focus !== null && country.names[0] === focus;
    if (isFocus) focusIndex = land.length;
    land.push(shape);
    const [labelLongitude, labelLatitude] = country.label;
    const point = clear(labelLongitude, labelLatitude) ? project(labelLongitude, labelLatitude) : null;
    const name = isFocus || country.short.includes('.') ? country.names[0] : country.short;
    if (isFocus) places.push({ name, kind: FOCUS_SIZE, points: [point && onScreen(point) ? point : [width / 2, height / 2]] });
    else {
      const [first, ...spots] = [...(point && onScreen(point) ? [point] : []), ...roomySpots(shape, name, width, height)];
      if (name && first) places.push({ name, kind: 'nation', points: [first], spots });
    }
    if (country.capital) {
      const [name, capitalLongitude, capitalLatitude] = country.capital;
      const point = clear(capitalLongitude, capitalLatitude) ? project(capitalLongitude, capitalLatitude) : null;
      if (point && point[0] > 10 && point[1] > 10 && point[0] < width - 10 && point[1] < height - 10) {
        capitals.push({ name, point, focus: isFocus, people: people.get(name) ?? 0 });
      }
    }
  }

  const crowded = ([pointX, pointY]: Point) => towns.some((town) => Math.hypot(town.point[0] - pointX, town.point[1] - pointY) < 36);
  capitals.sort((first, second) => Number(second.focus) - Number(first.focus) || second.people - first.people);
  for (const { name, point, focus: isFocus } of capitals) {
    if (!isFocus && crowded(point)) continue;
    towns.push({ name, point, capital: true });
    places.push({ name, kind: 'capital', points: [[point[0], point[1] - 16]], spots: around(point, name, 16) });
  }

  const maximumCities = Math.round(Math.min(40, Math.max(6, 6 + (zoom - 3.5) * 8)));
  let added = 0;
  for (const [name, , , , longitude, latitude] of loaded.cities) {
    if (added >= maximumCities) break;
    if (!clear(longitude, latitude)) continue;
    const point = project(longitude, latitude);
    if (point[0] < 20 || point[1] < 20 || point[0] > width - 20 || point[1] > height - 20) continue;
    if (crowded(point)) continue;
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
    if (name && clear(...polygons[0][0][0]) && (right - left) * (bottom - top) > 4000) waterNames.push({ name, kind: 'lake', points: [[(left + right) / 2, (top + bottom) / 2]] });
  }

  const rivers: { shape: Shape; rank: number }[] = [];
  const minimumRank = zoom < 4 ? 4 : zoom < 5.5 ? 6 : 9;
  for (const [name, rank, parts] of nature.rivers) {
    if (rank > minimumRank) continue;
    const shape = simplifyShape(
      parts.map((part) => projectRing(part, false)).filter((line): line is Line => line !== null),
      0.5,
    );
    if (!shape.length || !shape.some((line) => line.points.some(onScreen))) continue;
    rivers.push({ shape, rank });
    if (!name || rank > 5) continue;
    for (const part of parts) {
      const line = projectRing(part.filter(([longitude, latitude]) => clear(longitude, latitude)), false);
      if (line) waterNames.push({ name, kind: 'river', points: line.points });
    }
  }

  const padding = 30;
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ].map(([cornerX, cornerY]) => Math.hypot(cornerX - middleX, cornerY - middleY));
  const globe = radius < Math.max(...corners);
  const sea: Shape = [
    {
      points: globe
        ? Array.from({ length: 96 }, (_, step): Point => {
            const angle = (step / 96) * Math.PI * 2;
            return [middleX + Math.cos(angle) * radius, middleY + Math.sin(angle) * radius];
          })
        : [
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
    ice: [],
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
    peaks: [],
    land,
    focus: focusIndex,
    lakes,
    rivers,
    towns,
    islets,
  };
}
