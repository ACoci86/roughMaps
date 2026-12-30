import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Feature, Position } from 'geojson';

type Coordinates = Position | Position[] | Position[][] | Position[][][];

export function nearestLongitude(longitude: number, middle: number): number {
  return longitude - 360 * Math.round((longitude - middle) / 360);
}

function firstLongitude(coordinates: Coordinates): number {
  const [first] = coordinates;
  return Array.isArray(first) ? firstLongitude(first as Coordinates) : first;
}

function moved(coordinates: Coordinates, shift: number): Coordinates {
  if (!Array.isArray(coordinates[0])) return [(coordinates[0] as number) + shift, ...(coordinates as Position).slice(1)];
  return (coordinates as Position[]).map((part) => moved(part, shift)) as Coordinates;
}

export function besideView<Kind extends Feature>(map: MapLibreMap, features: Kind[]): Kind[] {
  const view = map.getBounds();
  if (view.getWest() >= -180 && view.getEast() <= 180) return features;
  const middle = map.getCenter().lng;
  return features.map((feature) => {
    const { geometry } = feature;
    if (geometry.type === 'GeometryCollection' || !geometry.coordinates.length) return feature;
    const longitude = firstLongitude(geometry.coordinates);
    const shift = nearestLongitude(longitude, middle) - longitude;
    if (Math.abs(shift) < 1) return feature;
    return { type: 'Feature', properties: feature.properties, geometry: { ...geometry, coordinates: moved(geometry.coordinates, shift) } } as Kind;
  });
}
