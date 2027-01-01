import type { SketchSettings } from '../sketch';
import type { Config } from '../export';
import { find, exportStatus, settings, state, titleInput } from './state';
import { showTerrain } from './redraw';
import { applyTilt, showNote, showTilt, styleSelect, syncControls, tintInput, trackLook } from './look';
import { loadExtras, placeExtras } from './extras';
import { refreshPlace } from './place';
import { applyConfig, currentConfig } from './download';

type Saved = Config & { tint: string };
type Entry = { state: string; label: string };

const undoButton = find<HTMLButtonElement>('#undo-button');
const redoButton = find<HTMLButtonElement>('#redo-button');
const MAXIMUM_UNDO = 60;
const MERGE_MILLISECONDS = 1000;
const VIEW_KEYS = ['place', 'country', 'region', 'center', 'zoom', 'bearing', 'size', 'dpi', 'orientation', 'bleed', 'custom'] as const;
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
  labels: 'names',
  doodles: 'small drawings',
  mountains: 'mountains and deserts',
  regions: 'regions',
  poster: 'title',
  compass: 'compass and scale',
  border: 'double frame',
  coords: 'coordinates',
  labelScale: 'name size',
  pinScale: 'pin size',
  labelFont: 'name font',
  labelLanguage: 'name language',
  inked: 'hand-drawn touches',
  wobblyLabels: 'hand-drawn letters',
  titleFont: 'title font',
  titleLayout: 'title position',
  coordsFont: 'coordinates font',
  terrain: 'hills',
  profile: 'height chart',
  kilometres: 'kilometre marks',
  ripples: 'shore lines',
  fields: 'farm fields',
  blocks: '3D buildings',
  tilt: 'tilt',
  locator: 'the small country map',
  credit: 'map credit',
  cleanExtras: 'clean lines for the extras',
};

const changes = { past: [] as Entry[], future: [] as Entry[], current: '', lastLabel: '', lastAt: 0 };
let stepping = false;

const round = (value: number, digits: number) => Number(value.toFixed(digits));
const same = (first: unknown, second: unknown) => JSON.stringify(first) === JSON.stringify(second);

function snapshot(): string {
  const config = currentConfig();
  const saved: Saved = {
    ...config,
    center: [round(config.center[0], 6), round(config.center[1], 6)],
    zoom: round(config.zoom, 3),
    tint: tintInput.value,
  };
  return JSON.stringify(saved);
}

function changed<Item>(before: Item[], after: Item[], added: string, removed: string, edited: string): string | null {
  if (after.length > before.length) return added;
  if (after.length < before.length) return removed;
  return same(before, after) ? null : edited;
}

function describe(fromState: string, toState: string): string {
  const before = JSON.parse(fromState) as Saved;
  const after = JSON.parse(toState) as Saved;
  if (before.place !== after.place || before.country !== after.country || before.region !== after.region) return `Go to ${after.place}`;
  const extraChange =
    changed(before.pins, after.pins, 'Add a pin', 'Remove a pin', 'Edit a pin') ??
    changed(before.routes, after.routes, 'Add a route', 'Remove a route', 'Edit a route') ??
    changed(before.highlights, after.highlights, after.country === undefined ? 'Colour a building' : 'Colour a country', 'Clear a colour', 'Change a colour') ??
    changed(before.hidden ?? [], after.hidden ?? [], 'Hide a name or icon', 'Show a name or icon', 'Change hidden names') ??
    (same(before.outline, after.outline) ? null : after.outline ? 'Draw the border' : 'Remove the border');
  if (extraChange) return extraChange;
  if (before.style !== after.style) return 'Change the style';
  if (before.tint !== after.tint) return 'Change the pencil colour';
  if (before.title !== after.title) return 'Edit the title';
  if (PAPER_KEYS.some((key) => !same(before[key], after[key]))) return 'Change the paper';
  if (before.bearing !== after.bearing) return 'Rotate the map';
  if (before.zoom !== after.zoom) return 'Zoom the map';
  if (!same(before.center, after.center)) return 'Move the map';
  const keys = (Object.keys(SETTING_NAMES) as (keyof SketchSettings)[]).filter((key) => !same(before.settings[key], after.settings[key]));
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
  const latest = snapshot();
  if (!changes.current) changes.current = latest;
  if (latest === changes.current) return;
  const label = describe(changes.current, latest);
  const now = performance.now();
  const merge = label === changes.lastLabel && now - changes.lastAt < MERGE_MILLISECONDS && changes.past.length > 0;
  if (!merge) {
    changes.past.push({ state: changes.current, label });
    if (changes.past.length > MAXIMUM_UNDO) changes.past.shift();
  } else if (changes.past[changes.past.length - 1].state === latest) {
    changes.past.pop();
  }
  changes.lastLabel = label;
  changes.lastAt = now;
  changes.future = [];
  changes.current = latest;
  showHistory();
}

function restoreLight(saved: Saved): void {
  Object.assign(settings, saved.settings);
  styleSelect.value = saved.style;
  tintInput.value = saved.tint;
  titleInput.value = saved.title;
  loadExtras(saved);
  syncControls();
  showTilt();
  applyTilt();
  showNote();
  refreshPlace();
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
