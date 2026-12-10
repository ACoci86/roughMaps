import type { SketchSettings } from '../sketch';
import type { Config } from '../export';
import { $, exportStatus, settings, state, titleInput } from './state';
import { showTerrain } from './redraw';
import { applyTilt, showNote, showSummaries, showTilt, styleSelect, syncControls, tintInput, trackLook } from './look';
import { loadExtras, placeExtras } from './extras';
import { showRecenter } from './place';
import { applyConfig, currentConfig } from './download';

type Saved = Config & { tint: string; home: [number, number] };
type Entry = { state: string; label: string };

const undoButton = $<HTMLButtonElement>('#undo-button');
const redoButton = $<HTMLButtonElement>('#redo-button');
const MAX_UNDO = 60;
const MERGE_MS = 1000;
const VIEW_KEYS = ['place', 'country', 'center', 'zoom', 'bearing', 'size', 'dpi', 'orientation', 'bleed', 'custom'] as const;
const PAPER_KEYS = ['size', 'dpi', 'orientation', 'bleed', 'custom'] as const;
const SETTING_NAMES: Record<keyof SketchSettings, string> = {
  roughness: 'roughness',
  strokeWidth: 'outlines',
  innerStrokeWidth: 'roads',
  fillWeight: 'hatching',
  waterDensity: 'water density',
  parkDensity: 'parks density',
  woodDensity: 'woods density',
  sandDensity: 'sand density',
  buildingDensity: 'buildings density',
  fillStyle: 'fill pattern',
  waterFill: 'water pattern',
  parkFill: 'parks pattern',
  woodFill: 'woods pattern',
  sandFill: 'sand pattern',
  buildingFill: 'buildings pattern',
  labels: 'labels',
  doodles: 'doodles',
  poster: 'title',
  compass: 'compass and scale',
  border: 'poster border',
  coords: 'coordinates',
  labelScale: 'label size',
  pinScale: 'pin size',
  labelFont: 'label font',
  labelLanguage: 'label language',
  inked: 'hand-drawn touches',
  wobblyLabels: 'hand-drawn letters',
  titleFont: 'title font',
  titleLayout: 'title position',
  coordsFont: 'coordinates font',
  terrain: 'terrain',
  profile: 'elevation profile',
  ripples: 'shore lines',
  fields: 'patchwork fields',
  blocks: '3D buildings',
  tilt: 'tilt',
  locator: 'locator map',
  credit: 'map credit',
  cleanExtras: 'clean lines for extras',
};

const changes = { past: [] as Entry[], future: [] as Entry[], current: '', lastLabel: '', lastAt: 0 };
let stepping = false;

const round = (value: number, digits: number) => Number(value.toFixed(digits));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function snapshot(): string {
  const config = currentConfig();
  const saved: Saved = {
    ...config,
    center: [round(config.center[0], 6), round(config.center[1], 6)],
    zoom: round(config.zoom, 3),
    tint: tintInput.value,
    home: [round(state.home[0], 6), round(state.home[1], 6)],
  };
  return JSON.stringify(saved);
}

function changed<T>(before: T[], after: T[], added: string, removed: string, edited: string): string | null {
  if (after.length > before.length) return added;
  if (after.length < before.length) return removed;
  return same(before, after) ? null : edited;
}

function describe(fromState: string, toState: string): string {
  const a = JSON.parse(fromState) as Saved;
  const b = JSON.parse(toState) as Saved;
  if (a.place !== b.place || a.country !== b.country) return `Go to ${b.place}`;
  const item =
    changed(a.pins, b.pins, 'Add a pin', 'Remove a pin', 'Edit a pin') ??
    changed(a.routes, b.routes, 'Add a route', 'Remove a route', 'Edit a route') ??
    changed(a.highlights, b.highlights, 'Highlight a building', 'Remove a highlight', 'Change a highlight');
  if (item) return item;
  if (a.style !== b.style) return 'Change the look';
  if (a.tint !== b.tint) return 'Change the pencil colour';
  if (a.title !== b.title) return 'Edit the title';
  if (PAPER_KEYS.some((k) => !same(a[k], b[k]))) return 'Change the paper';
  if (a.bearing !== b.bearing) return 'Rotate the map';
  if (a.zoom !== b.zoom) return 'Zoom the map';
  if (!same(a.center, b.center)) return 'Move the map';
  const keys = (Object.keys(SETTING_NAMES) as (keyof SketchSettings)[]).filter((k) => !same(a.settings[k], b.settings[k]));
  if (keys.length === 1) return `Change ${SETTING_NAMES[keys[0]]}`;
  return keys.length ? 'Change settings' : 'Change';
}

function showHistory(): void {
  const undo = changes.past.at(-1);
  const redo = changes.future.at(-1);
  undoButton.disabled = !undo;
  redoButton.disabled = !redo;
  undoButton.title = undo ? `Undo: ${undo.label} (Ctrl+Z)` : 'Nothing to undo';
  redoButton.title = redo ? `Redo: ${redo.label} (Ctrl+Shift+Z)` : 'Nothing to redo';
  undoButton.setAttribute('aria-label', undo ? `Undo: ${undo.label}` : 'Undo');
  redoButton.setAttribute('aria-label', redo ? `Redo: ${redo.label}` : 'Redo');
}

export function remember(): void {
  if (stepping) return;
  const now = snapshot();
  if (!changes.current) changes.current = now;
  if (now === changes.current) return;
  const label = describe(changes.current, now);
  const at = performance.now();
  const merge = label === changes.lastLabel && at - changes.lastAt < MERGE_MS && changes.past.length > 0;
  if (!merge) {
    changes.past.push({ state: changes.current, label });
    if (changes.past.length > MAX_UNDO) changes.past.shift();
  } else if (changes.past[changes.past.length - 1].state === now) {
    changes.past.pop();
  }
  changes.lastLabel = label;
  changes.lastAt = at;
  changes.future = [];
  changes.current = now;
  showHistory();
}

function restoreLight(saved: Saved): void {
  Object.assign(settings, saved.settings);
  styleSelect.value = saved.style;
  tintInput.value = saved.tint;
  titleInput.value = saved.title;
  loadExtras(saved.pins, saved.routes, saved.highlights);
  syncControls();
  showTilt();
  applyTilt();
  showNote();
  showSummaries();
  if (state.scene) {
    state.scene.title = titleInput.value;
    placeExtras(state.scene);
  }
  trackLook(false);
}

async function restore(text: string): Promise<void> {
  const saved = JSON.parse(text) as Saved;
  const before = JSON.parse(changes.current) as Saved;
  changes.current = text;
  if (VIEW_KEYS.every((key) => same(saved[key], before[key]))) {
    restoreLight(saved);
    changes.current = snapshot();
    showHistory();
    showTerrain();
    return;
  }
  await applyConfig(saved);
  tintInput.value = saved.tint;
  state.home = saved.home;
  showRecenter();
  changes.current = snapshot();
  showHistory();
}

async function step(back: boolean): Promise<void> {
  if (stepping) return;
  remember();
  const from = back ? changes.past : changes.future;
  const to = back ? changes.future : changes.past;
  const entry = from.pop();
  if (!entry) return;
  const label = entry.label;
  to.push({ state: changes.current, label });
  changes.lastLabel = '';
  stepping = true;
  try {
    await restore(entry.state);
  } finally {
    stepping = false;
  }
  exportStatus.textContent = `${back ? 'Undone' : 'Redone'}: ${label}`;
}

export function setupHistory(): void {
  showHistory();
  undoButton.addEventListener('click', () => step(true));
  redoButton.addEventListener('click', () => step(false));
  document.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if ((event.target as HTMLElement).closest('input[type="text"], input[type="search"], input[type="number"], textarea')) return;
    const key = event.key.toLowerCase();
    if (key === 'z' || key === 'y') {
      event.preventDefault();
      step(key === 'z' && !event.shiftKey);
    }
  });
}
