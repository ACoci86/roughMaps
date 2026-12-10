import type { LngLat } from 'maplibre-gl';
import type { Feature } from 'geojson';
import { readFeatures } from '../features';
import { loadHouses } from '../houses';
import { prepareScene, drawSketch, cancelSketch, type Scene } from '../sketch';
import { loadDetails, prepareCountryScene } from '../countries';
import { findLocator } from '../locator';
import { loadTerrain, type Terrain } from '../terrain';
import { $, frame, loading, map, paper, pickerBox, settings, state, titleInput } from './state';
import { currentStyle, showSummaries } from './look';
import { placeExtras, stopTools } from './extras';
import { bleedPart } from './paper';
import { remember } from './history';

const sheets = [...document.querySelectorAll<HTMLCanvasElement>('#paper .sheet')];
const frameCanvas = $<HTMLCanvasElement>('#map-frame');
const viewButton = $<HTMLButtonElement>('#view-button');

type Anchor = { x: number; y: number; w: number; here: LngLat; east: LngLat };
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

function anchorHere(): Anchor {
  const x = pickerBox.clientWidth / 2;
  const y = pickerBox.clientHeight / 2;
  return { x, y, w: pickerBox.clientWidth, here: map.unproject([x, y]), east: map.unproject([x + ANCHOR_SPAN, y]) };
}

function follow(): void {
  for (const sheet of sheets) {
    const anchor = sheetAnchors.get(sheet);
    if (!anchor) continue;
    const s = pickerBox.clientWidth / anchor.w || 1;
    const p = map.project(anchor.here);
    const q = map.project(anchor.east);
    const a = (q.x - p.x) / (ANCHOR_SPAN * s);
    const b = (q.y - p.y) / (ANCHOR_SPAN * s);
    const tx = p.x - s * (a * anchor.x - b * anchor.y);
    const ty = p.y - s * (b * anchor.x + a * anchor.y);
    const still = Math.abs(a - 1) < 1e-4 && Math.abs(b) < 1e-4 && Math.abs(tx) < 0.05 && Math.abs(ty) < 0.05;
    sheet.style.transform = still ? '' : `matrix(${a}, ${b}, ${-b}, ${a}, ${tx}, ${ty})`;
  }
}

export function makeScene(houses: Feature[] | null = null, terrain?: Terrain | null): Scene {
  const features = readFeatures(map);
  if (houses) features.buildings = houses;
  const made = state.countryMode
    ? prepareCountryScene(map, state.focusCountry, titleInput.value)
    : prepareScene(map, features, titleInput.value, settings.labelLanguage);
  made.terrain = terrain;
  made.trim = map.getContainer().clientWidth * bleedPart();
  placeExtras(made);
  sceneAnchors.set(made, anchorHere());
  return made;
}

export async function sceneData() {
  if (state.countryMode) await loadDetails(map);
  return Promise.all([state.countryMode ? null : loadHouses(map), terrainFor()]);
}

function showScene(shown: Scene, sheet: HTMLCanvasElement): void {
  shownScene = shown;
  const anchor = sceneAnchors.get(shown);
  if (anchor) sheetAnchors.set(sheet, anchor);
  follow();
  if (sheet === liveSheet) return;
  const old = liveSheet;
  liveSheet = sheet;
  sheet.classList.remove('old');
  sheet.classList.add('live');
  old.classList.replace('live', 'old');
  clearTimeout(fadeTimer);
  fadeTimer = window.setTimeout(() => old.classList.remove('old'), 400);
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
  await ensureLocator(drawn);
  if (drawn !== state.scene || state.stale) return;
  const style = currentStyle();
  const drawFrame = () => drawSketch(frameCanvas, drawn, style, settings, undefined, 'frame');
  paper.style.background = style.paper;
  if (drawn === shownScene) {
    await Promise.all([drawSketch(liveSheet, drawn, style, settings, undefined, 'map'), drawFrame()]);
    return;
  }
  const next = sheets.find((sheet) => sheet !== liveSheet)!;
  const done = await drawSketch(next, drawn, style, settings, undefined, 'map');
  if (!done || state.stale || state.scene !== drawn) return;
  showScene(drawn, next);
  await drawFrame();
}

export function redrawSoon(): void {
  clearTimeout(redrawTimer);
  redrawTimer = window.setTimeout(redraw, 250);
}

async function sketch(): Promise<void> {
  const run = ++sketchRun;
  const readyAt = performance.now();
  const [houses, terrain] = await sceneData();
  if (run !== sketchRun) return;
  const housesAt = performance.now();
  state.scene = makeScene(houses, terrain);
  const sceneAt = performance.now();
  state.stale = false;
  if (state.fresh || !shownScene) showScene(state.scene, liveSheet);
  state.fresh = false;
  await redraw();
  if (run === sketchRun) loading.hidden = true;
  if (import.meta.env.DEV && run === sketchRun) {
    const ms = (time: number) => `${Math.round(time)} ms`;
    console.info(
      `[sketch] total ${ms(performance.now() - movedAt)}: waiting for the map ${ms(readyAt - movedAt)}, ` +
        `houses ${ms(housesAt - readyAt)}, scene ${ms(sceneAt - housesAt)}, drawing ${ms(performance.now() - sceneAt)}`,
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
  if (!map.loaded()) return;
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

export function setNormalMap(on: boolean): void {
  state.normalMap = on;
  paper.hidden = on;
  frame.classList.toggle('sketching', !on);
  viewButton.textContent = on ? 'Show sketch' : 'Show plain map';
}

export function sketchWhenReady(): void {
  setNormalMap(false);
  state.fresh = true;
  loading.hidden = false;
  resketch();
}

export async function showTerrain(): Promise<void> {
  showSummaries();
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
  map.on('move', follow);

  map.on('movestart', () => {
    state.stale = true;
    if (!state.fresh) loading.hidden = true;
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
      if (state.stale || !state.scene) sketchWhenReady();
      else setNormalMap(false);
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
