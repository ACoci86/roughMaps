import type { GeoJSONFeature, Map as MapLibreMap } from 'maplibre-gl';
import type { Position } from 'geojson';
import { loadCountries, type Country } from './countries';
import { bordersIn } from './features';
import { nearestLongitude } from './dateline';
import { boundsOf, insideShape, lineLength } from './shapes';

type Point = [number, number];
export type BorderName = { left: string; right: string; points: Point[] };

const PROBES = [0.04, 0.1, 0.2];
const PROBE_PLACES = [0.15, 0.3, 0.5, 0.7, 0.85];
const PROBE_SPAN = 4;
const SHORTEST_BORDER = 60;
const LATIN = /^[\p{Script=Latin}\p{P}\p{Zs}]+$/u;
const NOTE = /\s*[(（].*$/;

type Shape = { points: Point[]; closed: boolean }[];
type Neighbour = { country: Country; parts: { shape: Shape; box: [number, number, number, number] }[] };

let known: Neighbour[] = [];

export async function loadNeighbours(map: MapLibreMap): Promise<void> {
  if (known.length || !bordersIn(map).length) return;
  const countries = await loadCountries();
  known = countries.map((country) => ({
    country,
    parts: country.shapes.map((rings) => ({ shape: rings.map((points) => ({ points, closed: true })), box: boundsOf(rings[0]) })),
  }));
}

function regionName(code: string, language: string): string {
  try {
    return (new Intl.DisplayNames([language], { type: 'region', fallback: 'none' }).of(code) ?? '').replace(NOTE, '');
  } catch {
    return '';
  }
}

export function countryName({ codes, short }: Pick<Country, 'codes' | 'short'>, language: string): string {
  const region = codes[1];
  if (!region) return short;
  if (!['local', 'latin', 'nonlatin'].includes(language)) return regionName(region, language) || short;
  const spoken = new Intl.Locale(`und-${region}`).maximize().language;
  const own = regionName(region, spoken) || short;
  return language === 'latin' && !LATIN.test(own) ? regionName(region, 'en') || short : own;
}

type Votes = Map<string, number>;

function votesBeside(line: Position[], side: 1 | -1): Votes {
  const votes: Votes = new Map();
  for (const reach of PROBES) {
    for (const place of PROBE_PLACES) {
      const index = Math.min(line.length - 2, Math.floor((line.length - 1) * place));
      const [fromX, fromY] = line[Math.max(0, index - PROBE_SPAN)];
      const [toX, toY] = line[Math.min(line.length - 1, index + 1 + PROBE_SPAN)];
      const shrink = Math.cos((fromY * Math.PI) / 180);
      const [alongX, alongY] = [(toX - fromX) * shrink, toY - fromY];
      const span = Math.hypot(alongX, alongY);
      if (!span) continue;
      const [middleX, middleY] = [(line[index][0] + line[index + 1][0]) / 2, (line[index][1] + line[index + 1][1]) / 2];
      const spot: Point = [nearestLongitude(middleX - ((alongY / span) * reach * side) / shrink, 0), middleY + (alongX / span) * reach * side];
      const inside = ({ shape, box: [west, south, east, north] }: Neighbour['parts'][number]) =>
        spot[0] >= west && spot[0] <= east && spot[1] >= south && spot[1] <= north && insideShape(spot, shape);
      const code = known.find(({ parts }) => parts.some(inside))?.country.codes[0];
      if (code) votes.set(code, (votes.get(code) ?? 0) + 1);
    }
  }
  return votes;
}

const mostVoted = (votes: Votes, not: string) => [...votes].filter(([code]) => code !== not).sort(([, first], [, second]) => second - first)[0]?.[0] ?? '';

function countriesBeside(line: Position[], statedLeft: string, statedRight: string): [string, string] {
  const [onLeft, onRight] = [votesBeside(line, 1), votesBeside(line, -1)];
  const score = ([left, right]: [string, string]) => (onLeft.get(left) ?? 0) + (onRight.get(right) ?? 0);
  const one = statedLeft || statedRight;
  const asStated: [string, string] = [statedLeft || mostVoted(onLeft, statedRight), ''];
  asStated[1] = statedRight || mostVoted(onRight, asStated[0]);
  if (!one) return asStated;
  const swapped: [string, string] = [statedRight || mostVoted(onLeft, statedLeft), statedLeft || mostVoted(onRight, statedRight)];
  return score(swapped) > score(asStated) ? swapped : asStated;
}

export function borderNames(borders: GeoJSONFeature[], language: string, toPoints: (line: Position[]) => Point[]): BorderName[] {
  if (!known.length) return [];
  const byCode = new Map(known.flatMap(({ country }) => (country.codes[0] ? [[country.codes[0], country] as const] : [])));
  return borders.flatMap(({ geometry, properties }): BorderName[] => {
    if (Number(properties.disputed) === 1) return [];
    const lines = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : [];
    const stated = [properties.adm0_l, properties.adm0_r].map((code) => (byCode.has(String(code)) ? String(code) : ''));
    return lines.flatMap((line): BorderName[] => {
      const points = toPoints(line);
      if (line.length < 2 || lineLength(points) < SHORTEST_BORDER) return [];
      const [left, right] = countriesBeside(line, stated[0], stated[1]).map((code) => {
        const country = byCode.get(code);
        return country ? countryName(country, language) : '';
      });
      return left || right ? [{ left, right, points }] : [];
    });
  });
}
