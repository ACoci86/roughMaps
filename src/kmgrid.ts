import type { Map as MapLibreMap } from 'maplibre-gl';
import { nearestLongitude } from './dateline';
import type { Point } from './sketch';

export type GridLine = { from: Point; to: Point; value: number; axis: 'east' | 'north' };
export type KmGrid = { lines: GridLine[]; zone: string; spacing: number };

const SPACINGS = [1000, 2000, 5000, 10000, 20000, 50000, 100000];
const MINIMUM_GAP = 90;
const EQUATOR_RADIUS = 6378137;
const FLATTENING = 1 / 298.257223563;
const CENTRAL_SCALE = 0.9996;

function toUtm(longitude: number, latitude: number, zone: number, south: boolean): [number, number] {
  const eccentricitySquared = FLATTENING * (2 - FLATTENING);
  const secondEccentricitySquared = eccentricitySquared / (1 - eccentricitySquared);
  const latitudeRadians = (latitude * Math.PI) / 180;
  const centralMeridian = (((zone - 1) * 6 - 180 + 3) * Math.PI) / 180;
  const sine = Math.sin(latitudeRadians);
  const cosine = Math.cos(latitudeRadians);
  const tangent = Math.tan(latitudeRadians);
  const primeRadius = EQUATOR_RADIUS / Math.sqrt(1 - eccentricitySquared * sine * sine);
  const tangentSquared = tangent * tangent;
  const cosineTerm = secondEccentricitySquared * cosine * cosine;
  const offset = cosine * ((longitude * Math.PI) / 180 - centralMeridian);
  const eccentricityFourth = eccentricitySquared * eccentricitySquared;
  const eccentricitySixth = eccentricityFourth * eccentricitySquared;
  const meridianArc =
    EQUATOR_RADIUS *
    ((1 - eccentricitySquared / 4 - (3 * eccentricityFourth) / 64 - (5 * eccentricitySixth) / 256) * latitudeRadians -
      ((3 * eccentricitySquared) / 8 + (3 * eccentricityFourth) / 32 + (45 * eccentricitySixth) / 1024) * Math.sin(2 * latitudeRadians) +
      ((15 * eccentricityFourth) / 256 + (45 * eccentricitySixth) / 1024) * Math.sin(4 * latitudeRadians) -
      ((35 * eccentricitySixth) / 3072) * Math.sin(6 * latitudeRadians));
  const easting =
    CENTRAL_SCALE * primeRadius * (offset + ((1 - tangentSquared + cosineTerm) * offset ** 3) / 6 + ((5 - 18 * tangentSquared + tangentSquared * tangentSquared + 72 * cosineTerm - 58 * secondEccentricitySquared) * offset ** 5) / 120) + 500000;
  const northing =
    CENTRAL_SCALE *
    (meridianArc +
      primeRadius *
        tangent *
        ((offset * offset) / 2 + ((5 - tangentSquared + 9 * cosineTerm + 4 * cosineTerm * cosineTerm) * offset ** 4) / 24 + ((61 - 58 * tangentSquared + tangentSquared * tangentSquared + 600 * cosineTerm - 330 * secondEccentricitySquared) * offset ** 6) / 720));
  return [easting, south ? northing + 10000000 : northing];
}

export function prepareGrid(map: MapLibreMap, width: number, height: number): KmGrid | null {
  const middle = map.getCenter();
  if (Math.abs(middle.lat) > 84) return null;
  const zone = Math.min(60, Math.max(1, Math.floor((((middle.lng + 180) % 360) + 360) % 360 / 6) + 1));
  const south = middle.lat < 0;
  const utmAt = (screenX: number, screenY: number) => {
    const { lng: longitude, lat: latitude } = map.unproject([screenX, screenY]);
    return toUtm(nearestLongitude(longitude, zone * 6 - 183), latitude, zone, south);
  };
  const origin = utmAt(0, 0);
  const right = utmAt(width, 0);
  const down = utmAt(0, height);
  const acrossEast = (right[0] - origin[0]) / width;
  const acrossNorth = (right[1] - origin[1]) / width;
  const downEast = (down[0] - origin[0]) / height;
  const downNorth = (down[1] - origin[1]) / height;
  const determinant = acrossEast * downNorth - downEast * acrossNorth;
  if (!determinant) return null;
  const toScreen = (easting: number, northing: number): Point => {
    const east = easting - origin[0];
    const north = northing - origin[1];
    return [(east * downNorth - downEast * north) / determinant, (acrossEast * north - acrossNorth * east) / determinant];
  };
  const corners = [origin, right, down, utmAt(width, height)];
  const perPixel = Math.hypot(acrossEast, acrossNorth);
  const spacing = SPACINGS.find((candidate) => candidate / perPixel >= MINIMUM_GAP) ?? SPACINGS[SPACINGS.length - 1];
  const [minimumEasting, maximumEasting] = [Math.min(...corners.map((corner) => corner[0])), Math.max(...corners.map((corner) => corner[0]))];
  const [minimumNorthing, maximumNorthing] = [Math.min(...corners.map((corner) => corner[1])), Math.max(...corners.map((corner) => corner[1]))];
  const lines: GridLine[] = [];
  for (let easting = Math.ceil(minimumEasting / spacing) * spacing; easting <= maximumEasting; easting += spacing) {
    lines.push({ from: toScreen(easting, minimumNorthing), to: toScreen(easting, maximumNorthing), value: easting, axis: 'east' });
  }
  for (let northing = Math.ceil(minimumNorthing / spacing) * spacing; northing <= maximumNorthing; northing += spacing) {
    lines.push({ from: toScreen(minimumEasting, northing), to: toScreen(maximumEasting, northing), value: northing, axis: 'north' });
  }
  return { lines, zone: `${zone}${south ? 'S' : 'N'}`, spacing };
}

export function gridNumber(value: number): string {
  return String(Math.floor(Math.round(value) / 1000) % 100).padStart(2, '0');
}

export function gridNote(grid: KmGrid): string {
  return `UTM zone ${grid.zone}, ${grid.spacing / 1000} km squares`;
}
