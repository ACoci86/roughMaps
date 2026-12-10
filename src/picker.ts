import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { showNoMap } from './nomap';

maplibregl.setWorkerUrl(workerUrl);

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron';
const START_CENTER: [number, number] = [-6.2603, 53.3498];
const START_ZOOM = 15;
export const MINIMUM_ZOOM = 9;
export const MAXIMUM_ZOOM = 18;
export const COUNTRY_MINIMUM_ZOOM = 2;
export const COUNTRY_MAXIMUM_ZOOM = 10;

function startMap(container: HTMLElement): maplibregl.Map {
  try {
    return new maplibregl.Map({
      container,
      style: STYLE_URL,
      center: START_CENTER,
      zoom: START_ZOOM,
      minZoom: MINIMUM_ZOOM,
      maxZoom: MAXIMUM_ZOOM,
    });
  } catch (error) {
    showNoMap(error);
    throw error;
  }
}

export function createPicker(container: HTMLElement): maplibregl.Map {
  const map = startMap(container);

  map.dragRotate.disable();
  map.touchZoomRotate.disableRotation();
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

  return map;
}
