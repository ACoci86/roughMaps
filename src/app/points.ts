import { nearestLongitude } from '../dateline';
import { map } from './state';

export function project(longitudeLatitude: [number, number]): [number, number] {
  const [longitude, latitude] = longitudeLatitude;
  const pixel = map.project([nearestLongitude(longitude, map.getCenter().lng), latitude]);
  return [pixel.x, pixel.y];
}

export function longitudeLatitudeAt(point: [number, number]): [number, number] {
  const { lng: longitude, lat: latitude } = map.unproject(point);
  return [longitude, latitude];
}
