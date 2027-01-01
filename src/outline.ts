import { fold, type Place } from './search';
import { simplifyShape } from './shapes';

export type Ring = [number, number][];
export type Outline = { name: string; rings: Ring[] };
export type FoundBorder = { name: string; category: string; longitude: number; latitude: number; geojson?: { type: string; coordinates: unknown } };

const MOST_POINTS = 1500;
const MOST_RINGS = 60;
const SCALE = 1e5;
const NEAR_DEGREES = 1;
const PLACE_KINDS = ['place', 'boundary'];

export function tidyRings(rings: Ring[]): Ring[] {
  const flat = rings
    .filter((ring) => ring.length > 3)
    .sort((first, second) => second.length - first.length)
    .slice(0, MOST_RINGS)
    .map((ring) => ({ points: ring.map(([longitude, latitude]): [number, number] => [longitude * SCALE, latitude * SCALE]), closed: true }));
  let tolerance = 1;
  let simple = flat;
  while (simple.reduce((sum, { points }) => sum + points.length, 0) > MOST_POINTS) {
    simple = simplifyShape(flat, tolerance) as typeof flat;
    tolerance *= 1.6;
    if (tolerance > 1e6) break;
  }
  return simple.map(({ points }) => points.map(([x, y]): [number, number] => [Math.round(x) / SCALE, Math.round(y) / SCALE]));
}

function ringsOf(geometry: FoundBorder['geojson']): Ring[] {
  if (geometry?.type === 'Polygon') return geometry.coordinates as Ring[];
  if (geometry?.type === 'MultiPolygon') return (geometry.coordinates as Ring[][]).flat();
  return [];
}

export function pickBorder(found: FoundBorder[], place: Place): Outline | null {
  const wanted = fold(place.name);
  const score = ({ name, category }: FoundBorder) => (fold(name) === wanted ? 0 : fold(name).includes(wanted) || wanted.includes(fold(name)) ? 2 : 4) + (PLACE_KINDS.includes(category) ? 0 : 1);
  const near = ({ longitude, latitude }: FoundBorder) => Math.abs(longitude - place.center[0]) < NEAR_DEGREES && Math.abs(latitude - place.center[1]) < NEAR_DEGREES;
  const [best] = found
    .filter((border) => ringsOf(border.geojson).length > 0 && near(border))
    .map((border, index) => ({ border, rank: score(border) + index / 100 }))
    .filter(({ rank }) => rank < 4)
    .sort((first, second) => first.rank - second.rank);
  return best ? { name: place.name, rings: tidyRings(ringsOf(best.border.geojson)) } : null;
}

export function outlineBounds({ rings }: Outline): [[number, number], [number, number]] {
  const points = rings.flat();
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [longitude, latitude] of points) {
    west = Math.min(west, longitude);
    south = Math.min(south, latitude);
    east = Math.max(east, longitude);
    north = Math.max(north, latitude);
  }
  return [
    [west, south],
    [east, north],
  ];
}

export function parseOutline(value: unknown): Outline | null {
  const outline = value as Partial<Outline> | null;
  if (!outline || typeof outline.name !== 'string' || !Array.isArray(outline.rings)) return null;
  const isPoint = (point: unknown): point is [number, number] => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]) && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 85;
  const rings = outline.rings.filter(Array.isArray).map((ring: unknown[]) => ring.filter(isPoint).map(([longitude, latitude]): [number, number] => [longitude, latitude]));
  const tidy = tidyRings(rings);
  return tidy.length ? { name: outline.name.slice(0, 80), rings: tidy } : null;
}
