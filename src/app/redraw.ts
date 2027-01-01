import type { LngLat } from 'maplibre-gl';
import { DETAIL_ZOOM, readFeatures } from '../features';
import { loadHouses, type Details } from '../houses';
import { prepareScene, drawSketch, cancelSketch, type Scene } from '../sketch';
import { loadDetails, prepareCountryScene } from '../countries';
import { loadNeighbours } from '../borders';
import { findLocator } from '../locator';
import { loadTerrain, type Terrain } from '../terrain';
import { find, frame, gaps, loading, map, paper, pickerBox, settings, state, titleInput } from './state';
import { currentStyle } from './look';
import { placeExtras, stopTools } from './extras';
import { bleedPart } from './paper';
import { remember } from './history';
import { mendMap } from './mending';
import { STYLE_URL } from '../picker';

const sheets = [...document.querySelectorAll<HTMLCanvasElement>('#paper .sheet')];
const frameCanvas = find<HTMLCanvasElement>('#map-frame');
const viewButton = find<HTMLButtonElement>('#view-button');
const viewWord = find('#view-button span');

type Anchor = { centerX: number; centerY: number; pickerWidth: number; here: LngLat; east: LngLat };
const ANCHOR_SPAN = 100;
const sceneAnchors = new WeakMap<Scene, Anchor>();
const sheetAnchors = new WeakMap<HTMLCanvasElement, Anchor>();

let shownScene: Scene | null = null;
let liveSheet = sheets[0];
let redrawTimer = 0;
let fadeTimer = 0;
let sketchRun = 0;
let movedAt = 0;
let settleTimer = 0;
let mapLoaded = false;

const mender = mendMap(map, STYLE_URL, (found) => {
  if (found && !state.normalMap && !state.countryMode) {
    loading.hidden = false;
    resketch();
  } else if (!mapLoaded && mender.missing()) loading.hidden = true;
  showGaps();
});

function showGaps(): void {
  gaps.hidden = !loading.hidden || state.countryMode || !mender.missing();
  gaps.querySelector('span')!.textContent = mapLoaded ? 'Part of the map did not load.' : 'The map did not load.';
}

function fillGaps(): void {
  if (!mender.tryAgain()) return;
  loading.hidden = state.normalMap;
  showGaps();
  if (!state.normalMap && mapLoaded) resketch();
}

function anchorHere(): Anchor {
  const centerX = pickerBox.clientWidth / 2;
  const centerY = pickerBox.clientHeight / 2;
  return {
    centerX,
    centerY,
    pickerWidth: pickerBox.clientWidth,
    here: map.unproject([centerX, centerY]),
    east: map.unproject([centerX + ANCHOR_SPAN, centerY]),
  };
}

function follow(): void {
  for (const sheet of sheets) {
    const anchor = sheetAnchors.get(sheet);
    if (!anchor) continue;
    const widthRatio = pickerBox.clientWidth / anchor.pickerWidth || 1;
    const herePoint = map.project(anchor.here);
    const eastPoint = map.project(anchor.east);
    const scaledCos = (eastPoint.x - herePoint.x) / (ANCHOR_SPAN * widthRatio);
    const scaledSin = (eastPoint.y - herePoint.y) / (ANCHOR_SPAN * widthRatio);
    const translateX = herePoint.x - widthRatio * (scaledCos * anchor.centerX - scaledSin * anchor.centerY);
    const translateY = herePoint.y - widthRatio * (scaledSin * anchor.centerX + scaledCos * anchor.centerY);
    const still =
      Math.abs(scaledCos - 1) < 1e-4 && Math.abs(scaledSin) < 1e-4 && Math.abs(translateX) < 0.05 && Math.abs(translateY) < 0.05;
    sheet.style.transform = still
      ? ''
      : `matrix(${scaledCos}, ${scaledSin}, ${-scaledSin}, ${scaledCos}, ${translateX}, ${translateY})`;
  }
}

function countryWish() {
  return { focus: state.focusCountry, region: state.focusRegion, regions: settings.regions };
}

export function makeScene(details: Details | null = null, terrain?: Terrain | null): Scene {
  const features = readFeatures(map);
  if (details) Object.assign(features, details, { housesZoom: DETAIL_ZOOM });
  const scene = state.countryMode
    ? prepareCountryScene(map, state.focusCountry, titleInput.value, countryWish())
    : prepareScene(map, features, titleInput.value, settings.labelLanguage);
  scene.terrain = terrain;
  scene.trim = map.getContainer().clientWidth * bleedPart();
  placeExtras(scene);
  sceneAnchors.set(scene, anchorHere());
  return scene;
}

export async function sceneData() {
  await (state.countryMode ? loadDetails(map, countryWish()) : loadNeighbours(map));
  return Promise.all([state.countryMode ? null : loadHouses(map), terrainFor()]);
}

function showScene(scene: Scene, sheet: HTMLCanvasElement): void {
  shownScene = scene;
  const anchor = sceneAnchors.get(scene);
  if (anchor) sheetAnchors.set(sheet, anchor);
  follow();
  if (sheet === liveSheet) return;
  const oldSheet = liveSheet;
  liveSheet = sheet;
  sheet.classList.remove('old');
  sheet.classList.add('live');
  oldSheet.classList.replace('live', 'old');
  clearTimeout(fadeTimer);
  fadeTimer = window.setTimeout(() => oldSheet.classList.remove('old'), 400);
}

export async function ensureLocator(target: Scene): Promise<void> {
  if (!settings.locator || state.countryMode || target.locator !== undefined) return;
  target.locator = await findLocator(target.center);
}

export async function redraw(): Promise<void> {
  remember();
  frame.classList.toggle('title-top', settings.poster && settings.titleLayout === 'top' && titleInput.value.trim() !== '');
  const drawn = state.scene;
  if (!drawn || state.stale) return;
  if (drawn.language !== undefined && drawn.language !== settings.labelLanguage) {
    resketch();
    return;
  }
  if (drawn.withRegions !== undefined && drawn.withRegions !== settings.regions && state.focusCountry) {
    resketch();
    return;
  }
  await ensureLocator(drawn);
  if (drawn !== state.scene || state.stale) return;
  const style = currentStyle();
  const drawFrame = () => drawSketch(frameCanvas, drawn, style, settings, undefined, 'frame');
  paper.style.background = style.paper;
  if (drawn === shownScene) {
    await Promise.all([drawSketch(liveSheet, drawn, style, settings, undefined, 'map'), drawFrame()]);
    return;
  }
  const nextSheet = sheets.find((sheet) => sheet !== liveSheet)!;
  const done = await drawSketch(nextSheet, drawn, style, settings, undefined, 'map');
  if (!done || state.stale || state.scene !== drawn) return;
  showScene(drawn, nextSheet);
  await drawFrame();
}

export function redrawSoon(): void {
  clearTimeout(redrawTimer);
  redrawTimer = window.setTimeout(redraw, 250);
}

async function sketch(): Promise<void> {
  const run = ++sketchRun;
  const readyAt = performance.now();
  const [details, terrain] = await sceneData();
  if (run !== sketchRun) return;
  const housesAt = performance.now();
  state.scene = makeScene(details, terrain);
  const sceneAt = performance.now();
  state.stale = false;
  if (state.fresh || !shownScene) showScene(state.scene, liveSheet);
  state.fresh = false;
  await redraw();
  if (run === sketchRun) {
    loading.hidden = true;
    showGaps();
  }
  if (import.meta.env.DEV && run === sketchRun) {
    const milliseconds = (time: number) => `${Math.round(time)} ms`;
    console.info(
      `[sketch] total ${milliseconds(performance.now() - movedAt)}: waiting for the map ${milliseconds(readyAt - movedAt)}, ` +
        `houses ${milliseconds(housesAt - readyAt)}, scene ${milliseconds(sceneAt - housesAt)}, drawing ${milliseconds(performance.now() - sceneAt)}`,
    );
  }
}

export function wantsTerrain(): boolean {
  return settings.terrain !== 'none' && !state.countryMode;
}

function terrainFor(): Promise<Terrain | null | undefined> {
  return wantsTerrain() ? loadTerrain(map) : Promise.resolve(undefined);
}

function sketchWhenLoaded(): void {
  if (!map.loaded() || (!state.countryMode && mender.waiting())) return;
  map.off('render', sketchWhenLoaded);
  sketch();
}

function stopSketching(): void {
  sketchRun++;
  clearTimeout(settleTimer);
  map.off('render', sketchWhenLoaded);
}

function resketch(): void {
  clearTimeout(settleTimer);
  map.off('render', sketchWhenLoaded);
  map.on('render', sketchWhenLoaded);
  map.triggerRepaint();
}

export function setNormalMap(normal: boolean): void {
  state.normalMap = normal;
  paper.hidden = normal;
  frame.classList.toggle('sketching', !normal);
  const label = normal ? 'Back to the drawing' : 'Plain map';
  viewWord.textContent = label;
  viewButton.setAttribute('aria-pressed', String(normal));
  viewButton.setAttribute('aria-label', label);
  viewButton.title = normal ? 'Show the drawing again' : 'See the plain map under the drawing';
}

export function showSketch(): void {
  if (!state.normalMap) return;
  if (state.stale || !state.scene) sketchWhenReady();
  else setNormalMap(false);
}

export function sketchWhenReady(): void {
  setNormalMap(false);
  state.fresh = true;
  loading.hidden = false;
  resketch();
}

export async function showTerrain(): Promise<void> {
  const shown = state.scene;
  if (!shown || state.stale || !wantsTerrain() || shown.terrain !== undefined) {
    redraw();
    return;
  }
  loading.hidden = false;
  const terrain = await loadTerrain(map);
  if (state.scene !== shown || state.stale) return;
  shown.terrain = terrain;
  await redraw();
  loading.hidden = true;
}

export function setupRedraw(): void {
  find('#gaps-button').addEventListener('click', fillGaps);
  window.addEventListener('online', fillGaps);

  map.on('move', follow);

  map.on('movestart', () => {
    state.stale = true;
    if (!state.fresh) loading.hidden = true;
    gaps.hidden = true;
    for (const sheet of sheets) if (sheet !== liveSheet) cancelSketch(sheet);
    stopSketching();
  });

  map.on('moveend', () => {
    clearTimeout(settleTimer);
    movedAt = performance.now();
    if (state.normalMap || !mapLoaded) return;
    settleTimer = window.setTimeout(() => {
      loading.hidden = false;
      resketch();
    }, 80);
  });

  viewButton.addEventListener('click', () => {
    if (state.normalMap) {
      showSketch();
      return;
    }
    stopTools();
    setNormalMap(true);
    loading.hidden = true;
    stopSketching();
  });

  map.once('load', () => {
    mapLoaded = true;
    sketchWhenReady();
  });
}
