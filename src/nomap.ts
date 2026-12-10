import { GPUInitializationError } from 'maplibre-gl';

const NO_WEBGL =
  'roughMaps needs WebGL 2 to load its maps, and this browser does not have it or has it switched off. Try another browser, or turn on hardware acceleration and WebGL in this one, then reload the page.';
const OTHER_ERROR = 'Something went wrong while the map was starting. Reload the page, or try another browser.';

export function showNoMap(error: unknown): void {
  document.body.classList.add('no-map');
  document.querySelector('#no-map-text')!.textContent = error instanceof GPUInitializationError ? NO_WEBGL : OTHER_ERROR;
  document.querySelector<HTMLElement>('#no-map')!.hidden = false;
  document.querySelector('#no-map-reload')!.addEventListener('click', () => location.reload());
}
