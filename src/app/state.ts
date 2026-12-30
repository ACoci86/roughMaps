import { createPicker } from '../picker';
import { DEFAULT_SETTINGS, type Scene, type SketchSettings } from '../sketch';
import { pickPreset, type Preset } from '../presets';
import type { Pin } from '../pins';
import type { Route } from '../routes';

export function find<ElementType extends Element = HTMLElement>(selector: string): ElementType {
  return document.querySelector<ElementType>(selector)!;
}

export const pickerBox = find<HTMLDivElement>('#picker');
export const paper = find<HTMLDivElement>('#paper');
export const frame = find<HTMLDivElement>('#frame');
export const loading = find<HTMLDivElement>('#loading');
export const gaps = find<HTMLDivElement>('#gaps');
export const titleInput = find<HTMLInputElement>('#title');
export const exportStatus = find<HTMLParagraphElement>('#export-status');
export const zoomLevel = find<HTMLSpanElement>('#zoom-level');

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
