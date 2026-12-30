import type { Map as MapLibreMap, VectorTileSource } from 'maplibre-gl';
import type { Feature } from 'geojson';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import { besideView } from './dateline';
import { DETAIL_ZOOM, NAMED_PARKS } from './features';
import { fetchAgain } from './retry';

const SOURCE = 'openmaptiles';
const FROM_ZOOM = 13;
const MAXIMUM_TILES = 48;
const MAXIMUM_CACHED = 240;

export type Details = { buildings: Feature[]; parkNames: Feature[] };

const cache = new Map<string, Promise<Details | null>>();

function tileX(longitude: number, tileCount: number): number {
  return Math.floor(((longitude + 180) / 360) * tileCount);
}

function tileY(latitude: number, tileCount: number): number {
  const radians = (Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * tileCount);
}

function readTile(template: string, column: number, row: number): Promise<Details | null> {
  const url = template.replace('{z}', String(DETAIL_ZOOM)).replace('{x}', String(column)).replace('{y}', String(row));
  let request = cache.get(url);
  if (!request) {
    request = fetchAgain(url, (response) => response.arrayBuffer())
      .then((buffer) => {
        if (!buffer) return null;
        const { building, poi } = new VectorTile(new PbfReader(new Uint8Array(buffer))).layers;
        const details: Details = { buildings: [], parkNames: [] };
        for (let index = 0; index < (building?.length ?? 0); index++) details.buildings.push(building.feature(index).toGeoJSON(column, row, DETAIL_ZOOM));
        for (let index = 0; index < (poi?.length ?? 0); index++) {
          const place = poi.feature(index);
          if (place.properties.name && NAMED_PARKS.includes(String(place.properties.subclass))) details.parkNames.push(place.toGeoJSON(column, row, DETAIL_ZOOM));
        }
        return details;
      })
      .catch(() => null);
    request.then((details) => {
      if (!details) cache.delete(url);
    });
    cache.set(url, request);
    while (cache.size > MAXIMUM_CACHED) cache.delete(cache.keys().next().value!);
  }
  return request;
}

export async function loadHouses(map: MapLibreMap): Promise<Details | null> {
  const zoom = map.getZoom();
  if (zoom >= DETAIL_ZOOM || zoom < FROM_ZOOM) return null;
  const template = (map.getSource(SOURCE) as VectorTileSource | undefined)?.tiles?.[0];
  if (!template) return null;
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const corners = [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ].map(([cornerX, cornerY]) => map.unproject([cornerX, cornerY]));
  const tileCount = 2 ** DETAIL_ZOOM;
  const cornerColumns = corners.map((corner) => tileX(corner.lng, tileCount));
  const cornerRows = corners.map((corner) => tileY(corner.lat, tileCount));
  const [firstColumn, lastColumn] = [Math.min(...cornerColumns), Math.max(...cornerColumns)];
  const [firstRow, lastRow] = [Math.min(...cornerRows), Math.max(...cornerRows)];
  if ((lastColumn - firstColumn + 1) * (lastRow - firstRow + 1) > MAXIMUM_TILES) return null;
  const requests: Promise<Details | null>[] = [];
  for (let column = firstColumn; column <= lastColumn; column++) {
    for (let row = Math.max(0, firstRow); row <= Math.min(tileCount - 1, lastRow); row++) requests.push(readTile(template, ((column % tileCount) + tileCount) % tileCount, row));
  }
  const tiles = await Promise.all(requests);
  if (tiles.some((tile) => tile === null)) return null;
  const known = tiles as Details[];
  return { buildings: besideView(map, known.flatMap(({ buildings }) => buildings)), parkNames: besideView(map, known.flatMap(({ parkNames }) => parkNames)) };
}
