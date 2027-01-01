import { STYLES } from '../styles';
import { PIN_COLOR, pinIconSvg } from '../pins';
import { loadTerrain } from '../terrain';
import { renderPng, renderSvg, renderPdf, download, slug, parseConfig, type Config } from '../export';
import { find, closeOnBackdrop, exportStatus, map, phone, settings, state, titleInput } from './state';
import { ensureLocator, makeScene, sceneData, sketchWhenReady, wantsTerrain } from './redraw';
import { currentStyle, showNote, showTilt, styleSelect, syncControls, tiltNow, tintInput, trackLook } from './look';
import { loadExtras } from './extras';
import { restoreCountry, showRotation } from './place';
import { applyPaper, currentSize, bleedPart, fitPreview, outputPixels, paperConfig, showOutput } from './paper';

type Format = 'png' | 'svg' | 'svgz' | 'pdf' | 'laser';

const downloadButton = find<HTMLButtonElement>('#download');
const saveConfigButton = find<HTMLButtonElement>('#save-config');
const loadConfigButton = find<HTMLButtonElement>('#load-config');
const configFile = find<HTMLInputElement>('#config-file');
const downloadOpen = find<HTMLButtonElement>('#download-open');
const downloadMenu = find<HTMLDivElement>('#download-menu');
const readyDialog = find<HTMLDialogElement>('#ready-dialog');
const readyImage = find<HTMLImageElement>('#ready-image');
const readyName = find<HTMLParagraphElement>('#ready-name');
const thanks = find<HTMLDialogElement>('#thanks');
const exportButtons: [HTMLButtonElement, Format][] = [
  [downloadButton, 'png'],
  [find<HTMLButtonElement>('#download-svg'), 'svg'],
  [find<HTMLButtonElement>('#download-svgz'), 'svgz'],
  [find<HTMLButtonElement>('#download-pdf'), 'pdf'],
  [find<HTMLButtonElement>('#download-laser'), 'laser'],
];
const THANKS_SEEN = 'roughmaps-thanks-seen';

let readyFile: File | null = null;

function deliver(blob: Blob, filename: string): void {
  const file = new File([blob], filename, { type: blob.type });
  if (!phone || !navigator.canShare?.({ files: [file] })) {
    download(blob, filename);
    return;
  }
  readyFile = file;
  readyImage.hidden = !blob.type.startsWith('image/');
  if (!readyImage.hidden) readyImage.src = URL.createObjectURL(blob);
  readyName.textContent = filename;
  readyDialog.showModal();
}

function thanksSeen(): boolean {
  try {
    return localStorage.getItem(THANKS_SEEN) === '1';
  } catch {
    return false;
  }
}

function sayThanks(): void {
  if (thanks.open || thanksSeen()) return;
  if (readyDialog.open) {
    readyDialog.addEventListener('close', sayThanks, { once: true });
    return;
  }
  try {
    localStorage.setItem(THANKS_SEEN, '1');
  } catch {}
  window.setTimeout(() => thanks.show(), 600);
}

function seconds(started: number): string {
  return ((performance.now() - started) / 1000).toFixed(1);
}

async function exportFile(format: Format): Promise<void> {
  if (!state.scene || state.stale) {
    if (!map.isStyleLoaded()) {
      exportStatus.textContent = 'The map is still loading. Try again in a moment.';
      return;
    }
    const [details, terrain] = await sceneData();
    state.scene = makeScene(details, terrain);
  }
  if (wantsTerrain() && state.scene.terrain === undefined) state.scene.terrain = await loadTerrain(map);
  await ensureLocator(state.scene);
  const output = outputPixels();
  exportButtons.forEach(([button]) => (button.disabled = true));
  exportStatus.textContent = 'Drawing...';
  const started = performance.now();
  try {
    const baseName = `${slug(state.placeName)}-${currentStyle().id}`;
    let blob: Blob;
    let filename: string;
    if (format === 'png') {
      blob = await renderPng(state.scene, currentStyle(), settings, output);
      filename = `${baseName}-${output.width}x${output.height}.png`;
    } else if (format === 'pdf') {
      blob = await renderPdf(state.scene, currentStyle(), settings, currentSize(), output, titleInput.value || state.placeName, bleedPart());
      filename = `${baseName}-${currentSize().id}.pdf`;
    } else if (format === 'laser') {
      blob = await renderSvg(state.scene, currentStyle(), settings, currentSize(), false, true);
      filename = `${baseName}-${currentSize().id}-laser.svg`;
    } else {
      blob = await renderSvg(state.scene, currentStyle(), settings, currentSize(), format === 'svgz');
      filename = `${baseName}-${currentSize().id}.${format}`;
    }
    deliver(blob, filename);
    exportStatus.textContent = `Done in ${seconds(started)} s (${(blob.size / 1e6).toFixed(1)} MB)`;
    sayThanks();
  } catch (error) {
    exportStatus.textContent = `Export failed: ${(error as Error).message}`;
  } finally {
    exportButtons.forEach(([button]) => (button.disabled = false));
  }
}

function showDownloadMenu(open: boolean): void {
  downloadMenu.hidden = !open;
  downloadOpen.setAttribute('aria-expanded', String(open));
}

export function currentConfig(): Config {
  const { lng: longitude, lat: latitude } = map.getCenter();
  const style = currentStyle();
  return {
    app: 'roughMaps',
    version: 1,
    place: state.placeName,
    title: titleInput.value,
    pins: state.pins.map((pin) => ({ ...pin })),
    routes: state.routes.map((route) => ({ ...route, points: route.points.map((point) => [...point] as [number, number]) })),
    highlights: state.highlights.map((highlight) => ({ ...highlight, lngLat: [...highlight.lngLat] as [number, number] })),
    ...(state.hidden.length ? { hidden: state.hidden.map((hidden) => ({ ...hidden })) } : {}),
    ...(state.outline ? { outline: state.outline } : {}),
    center: [longitude, latitude],
    zoom: map.getZoom(),
    bearing: Math.round(map.getBearing()),
    style: style.id,
    ...(style.tint ? { tint: style.tint } : {}),
    settings: { ...settings },
    ...paperConfig(),
    ...(state.countryMode ? { country: state.focusCountry ?? '' } : {}),
    ...(state.focusRegion ? { region: state.focusRegion } : {}),
  };
}

export async function applyConfig(config: Config): Promise<void> {
  Object.assign(settings, config.settings);
  styleSelect.value = STYLES.some((style) => style.id === config.style) ? config.style : STYLES[0].id;
  if (config.tint) tintInput.value = config.tint;
  syncControls();
  applyPaper(config);
  state.placeName = config.place || 'map';
  titleInput.value = config.title;
  loadExtras(config);
  trackLook();
  showNote();
  showOutput();
  fitPreview();
  await restoreCountry(config.country, config.region);
  map.jumpTo({ center: config.center, zoom: config.zoom, bearing: config.bearing, pitch: tiltNow() });
  showTilt();
  showRotation();
  sketchWhenReady();
}

function setupReady(): void {
  find('#ready-share').addEventListener('click', async () => {
    if (!readyFile) return;
    try {
      await navigator.share({ files: [readyFile] });
      readyDialog.close();
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      download(readyFile, readyFile.name);
      readyDialog.close();
    }
  });
  find('#ready-download').addEventListener('click', () => {
    if (readyFile) download(readyFile, readyFile.name);
    readyDialog.close();
  });
  closeOnBackdrop(readyDialog);
  readyDialog.addEventListener('close', () => {
    if (readyImage.src) URL.revokeObjectURL(readyImage.src);
    readyImage.removeAttribute('src');
    readyFile = null;
  });
}

function setupThanks(): void {
  find('#thanks-heart').append(pinIconSvg('heart', PIN_COLOR));
  for (const closer of thanks.querySelectorAll('.dialog-close, #thanks-later, #thanks-coffee')) {
    closer.addEventListener('click', () => thanks.close());
  }
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && thanks.open) thanks.close();
  });
}

function setupMenu(): void {
  downloadOpen.addEventListener('click', () => {
    const open = downloadOpen.getAttribute('aria-expanded') !== 'true';
    showDownloadMenu(open);
    if (open) downloadButton.focus();
  });
  document.addEventListener('click', (event) => {
    if (!(event.target as HTMLElement).closest('.download')) showDownloadMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && downloadOpen.getAttribute('aria-expanded') === 'true') {
      showDownloadMenu(false);
      downloadOpen.focus();
    }
  });
  for (const [button, format] of exportButtons) {
    button.addEventListener('click', () => {
      showDownloadMenu(false);
      exportFile(format);
    });
  }
}

function setupConfigFiles(): void {
  saveConfigButton.addEventListener('click', () => {
    const config = currentConfig();
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    download(blob, `${slug(state.placeName)}-${config.style}.json`);
    exportStatus.textContent = 'Map saved. Press Open saved map to change it later.';
  });
  loadConfigButton.addEventListener('click', () => configFile.click());
  configFile.addEventListener('change', async () => {
    const file = configFile.files?.[0];
    configFile.value = '';
    if (!file) return;
    try {
      await applyConfig(parseConfig(await file.text()));
      exportStatus.textContent = `Opened ${state.placeName}`;
    } catch (error) {
      exportStatus.textContent = (error as Error).message;
    }
  });
}

export function setupDownload(): void {
  setupReady();
  setupThanks();
  setupMenu();
  setupConfigFiles();
}
