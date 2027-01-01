import { fold, type Place } from './search';
import { fetchAgain } from './retry';
import type { Polygon, Ring } from './countries';

export type Province = {
  country: number;
  place: number;
  names: string[];
  kind: string;
  bounds: [number, number, number, number];
  label: [number, number];
  capital: [string, number, number] | null;
};

type Row = [number, number, string[], string, Province['bounds'], Province['label'], Province['capital']];
type Divided = { borders: Ring[]; areas: Polygon[][] };

let list: Promise<Province[]> | null = null;
let known: Province[] = [];
const requests = new Map<number, Promise<Divided | null>>();
const loaded = new Map<number, Divided>();

export function loadRegionList(): Promise<Province[]> {
  list ??= fetchAgain('/regions.json', (response) => response.json() as Promise<Row[]>).then((rows) => {
    if (!rows) list = null;
    known = (rows ?? []).map(([country, place, names, kind, bounds, label, capital]) => ({ country, place, names, kind, bounds, label, capital }));
    return known;
  });
  return list;
}

export function loadRegionShapes(country: number): Promise<Divided | null> {
  let request = requests.get(country);
  if (!request) {
    request = fetchAgain(`/regions/${country}.json`, (response) => response.json() as Promise<Divided>).then((found) => {
      if (found) loaded.set(country, found);
      else requests.delete(country);
      return found;
    });
    requests.set(country, request);
  }
  return request;
}

export function loadedRegions(country: number): Divided | null {
  return loaded.get(country) ?? null;
}

export function regionsIn(country: number): Province[] {
  return known.filter((region) => region.country === country);
}

export function findRegion(country: number, name: string): Province | null {
  const search = fold(name);
  const regions = regionsIn(country);
  return regions.find((region) => fold(region.names[0]) === search) ?? regions.find((region) => region.names.some((other) => fold(other) === search)) ?? null;
}

export function regionPlace(region: Province, country: string): Place {
  const [west, south, east, north] = region.bounds;
  const [name] = region.names;
  return {
    name,
    label: `${name}, ${country} (whole ${region.kind})`,
    center: [(west + east) / 2, (south + north) / 2],
    bounds: [
      [west, south],
      [east, north],
    ],
    country,
    region: name,
  };
}

export async function matchRegions(query: string, countryName: (index: number) => string, limit = 2): Promise<{ exact: Place[]; begun: Place[] }> {
  const search = fold(query);
  if (search.length < 3) return { exact: [], begun: [] };
  const regions = await loadRegionList();
  const exact: Province[] = [];
  const begun: Province[] = [];
  for (const region of regions) {
    const names = region.names.map(fold);
    if (names.includes(search)) exact.push(region);
    else if (names.some((name) => name.startsWith(search))) begun.push(region);
  }
  const place = (region: Province) => regionPlace(region, countryName(region.country));
  return { exact: exact.slice(0, limit).map(place), begun: begun.slice(0, limit).map(place) };
}
