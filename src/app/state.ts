import { createPicker } from '../picker';
import { DEFAULT_SETTINGS, type Scene, type SketchSettings } from '../sketch';
import { pickPreset, type Preset } from '../presets';
import type { Pin } from '../pins';
import type { Route } from '../routes';

export function $<T extends Element = HTMLElement>(selector: string): T {
  return document.querySelector<T>(selector)!;
}

export const pickerBox = $<HTMLDivElement>('#picker');
export const paper = $<HTMLDivElement>('#paper');
export const frame = $<HTMLDivElement>('#frame');
export const loading = $<HTMLDivElement>('#loading');
export const titleInput = $<HTMLInputElement>('#title');
export const exportStatus = $<HTMLParagraphElement>('#export-status');
export const zoomLevel = $<HTMLSpanElement>('#zoom-level');

export const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
export const narrow = window.matchMedia('(max-width: 900px) and (orientation: portrait)');
const PHONE_ZOOM_OUT = 0.6;

export function presetView(chosen: Preset): { center: [number, number]; zoom: number } {
  if (!phone) return { center: chosen.center, zoom: chosen.zoom };
  return chosen.phone ?? { center: chosen.center, zoom: chosen.zoom - PHONE_ZOOM_OUT };
}

export function presetSettings(chosen: Preset): SketchSettings {
  return { ...DEFAULT_SETTINGS, roughness: chosen.roughness, ...chosen.settings };
}

export const preset = pickPreset();
export const map = createPicker(pickerBox);
export const settings: SketchSettings = presetSettings(preset);

export type Highlight = { lngLat: [number, number]; color: string };

export const state = {
  scene: null as Scene | null,
  stale: false,
  fresh: true,
  normalMap: false,
  locked: false,
  home: presetView(preset).center,
  placeName: preset.place,
  pins: [] as Pin[],
  routes: [] as Route[],
  highlights: [] as Highlight[],
  countryMode: false,
  focusCountry: null as string | null,
};

export function closeOnBackdrop(dialog: HTMLDialogElement): void {
  dialog.querySelector('.dialog-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}
