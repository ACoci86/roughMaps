import { fetchAgain } from './retry';
import { pickBorder, type Outline } from './outline';

export type Place = {
  name: string;
  label: string;
  center: [number, number];
  bounds: [[number, number], [number, number]];
  country?: string;
  region?: string;
};

type NominatimResult = {
  name: string;
  category?: string;
  geojson?: { type: string; coordinates: unknown };
  display_name: string;
  addresstype?: string;
  lat: string;
  lon: string;
  boundingbox: [string, string, string, string];
};

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const MINIMUM_GAP_MILLISECONDS = 1000;

const cache = new Map<string, Place[]>();
let lastRequest = 0;

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function takeTurn(): Promise<void> {
  const gap = Date.now() - lastRequest;
  if (gap < MINIMUM_GAP_MILLISECONDS) await wait(MINIMUM_GAP_MILLISECONDS - gap);
  lastRequest = Date.now();
}

const BORDER_DETAIL = 1500;
const FINEST_BORDER = 0.00005;
const COARSEST_BORDER = 0.003;

export async function findBorder(place: Place): Promise<Outline | null> {
  await takeTurn();
  const [[west, south], [east, north]] = place.bounds;
  const detail = Math.min(COARSEST_BORDER, Math.max(FINEST_BORDER, Math.max(east - west, north - south) / BORDER_DETAIL));
  const parameters = new URLSearchParams({ q: place.label, format: 'jsonv2', limit: '10', polygon_geojson: '1', polygon_threshold: detail.toFixed(5) });
  const response = await fetch(`${ENDPOINT}?${parameters}`, { headers: { 'Accept-Language': navigator.language } });
  if (!response.ok) throw new Error(`Search failed (${response.status})`);
  const results = (await response.json()) as NominatimResult[];
  return pickBorder(
    results.map((result) => ({ name: result.name, category: result.category ?? '', longitude: Number(result.lon), latitude: Number(result.lat), geojson: result.geojson })),
    place,
  );
}

export async function searchPlaces(query: string): Promise<Place[]> {
  const key = query.trim().toLowerCase();
  if (!key) return [];
  const cached = cache.get(key);
  if (cached) return cached;

  await takeTurn();
  const parameters = new URLSearchParams({ q: query.trim(), format: 'jsonv2', limit: '5' });
  const response = await fetch(`${ENDPOINT}?${parameters}`, { headers: { 'Accept-Language': navigator.language } });
  if (!response.ok) throw new Error(`Search failed (${response.status})`);

  const results = (await response.json()) as NominatimResult[];
  const places = results.map((result) => {
    const [south, north, west, east] = result.boundingbox.map(Number);
    return {
      name: result.name || result.display_name.split(',')[0],
      label: result.display_name,
      center: [Number(result.lon), Number(result.lat)] as [number, number],
      bounds: [
        [west, south],
        [east, north],
      ] as Place['bounds'],
      ...(result.addresstype === 'country' ? { country: result.name || result.display_name } : {}),
    };
  });
  cache.set(key, places);
  return places;
}

type PhotonFeature = {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    street?: string;
    city?: string;
    state?: string;
    country?: string;
    type?: string;
    osm_value?: string;
    extent?: [number, number, number, number];
  };
};

const PHOTON = 'https://photon.komoot.io/api/';
const PHOTON_LANGUAGES = ['en', 'de', 'fr'];
const SPAN = 0.004;
const suggestCache = new Map<string, Place[]>();

export async function suggestPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const key = query.trim().toLowerCase();
  if (key.length < 3) return [];
  const cached = suggestCache.get(key);
  if (cached) return cached;

  const parameters = new URLSearchParams({ q: query.trim(), limit: '8' });
  const language = navigator.language.slice(0, 2);
  if (PHOTON_LANGUAGES.includes(language)) parameters.set('lang', language);
  const response = await fetch(`${PHOTON}?${parameters}`, { signal });
  if (!response.ok) throw new Error(`Suggestions failed (${response.status})`);

  const { features } = (await response.json()) as { features: PhotonFeature[] };
  const seen = new Set<string>();
  const places = features.flatMap((feature): Place[] => {
    const properties = feature.properties;
    const name = properties.name ?? properties.street;
    if (!name || properties.type === 'country' || properties.osm_value === 'country') return [];
    const parts = [name, properties.city, properties.state, properties.country].filter((part, index, all): part is string => !!part && all.indexOf(part) === index);
    const label = parts.join(', ');
    if (seen.has(label)) return [];
    seen.add(label);
    const [longitude, latitude] = feature.geometry.coordinates;
    const [west, north, east, south] = properties.extent ?? [longitude - SPAN, latitude + SPAN, longitude + SPAN, latitude - SPAN];
    return [{ name, label, center: [longitude, latitude], bounds: [[west, south], [east, north]] }];
  });
  const top = places.slice(0, 5);
  suggestCache.set(key, top);
  return top;
}

export type City = [string, string, string, string, number, number, number];

let cityList: Promise<City[]> | null = null;

export function loadCities(): Promise<City[]> {
  cityList ??= fetchAgain('/cities.json', (response) => response.json() as Promise<City[]>).then((cities) => {
    if (!cities) cityList = null;
    return cities ?? [];
  });
  return cityList;
}

export function fold(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();
}

function cityPlace([name, , region, country, longitude, latitude, population]: City): Place {
  const kilometres = 3 + Math.sqrt(population) / 150;
  const latitudeSpan = kilometres / 111;
  const longitudeSpan = kilometres / (111 * Math.max(0.2, Math.cos((latitude * Math.PI) / 180)));
  const label = [name, region, country].filter((part, index, all) => part && all.indexOf(part) === index).join(', ');
  return {
    name,
    label,
    center: [longitude, latitude],
    bounds: [
      [longitude - longitudeSpan, latitude - latitudeSpan],
      [longitude + longitudeSpan, latitude + latitudeSpan],
    ],
  };
}

export async function matchCities(query: string, limit = 5): Promise<Place[]> {
  const search = fold(query);
  if (search.length < 2) return [];
  const cities = await loadCities();
  const starts: City[] = [];
  const words: City[] = [];
  for (const city of cities) {
    const names = [fold(city[0]), city[1] ? fold(city[1]) : ''];
    if (names.some((name) => name.startsWith(search))) starts.push(city);
    else if (names.some((name) => name.includes(` ${search}`) || name.includes(`-${search}`))) words.push(city);
    if (starts.length >= limit) break;
  }
  return [...starts, ...words].slice(0, limit).map(cityPlace);
}

export async function nearestCity(longitude: number, latitude: number, maximumKilometres: number): Promise<Place | null> {
  const cities = await loadCities();
  const shrink = Math.cos((latitude * Math.PI) / 180);
  let best: City | null = null;
  let bestKilometres = maximumKilometres;
  for (const city of cities) {
    const kilometres = 111 * Math.hypot((city[4] - longitude) * shrink, city[5] - latitude);
    if (kilometres < bestKilometres) {
      best = city;
      bestKilometres = kilometres;
    }
  }
  return best ? cityPlace(best) : null;
}

export function samePlace(first: Place, second: Place): boolean {
  const near = Math.abs(first.center[0] - second.center[0]) < 1.5 && Math.abs(first.center[1] - second.center[1]) < 1.5;
  return fold(first.label) === fold(second.label) || (near && fold(first.name) === fold(second.name));
}
