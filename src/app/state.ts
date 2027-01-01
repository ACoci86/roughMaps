import { createPicker } from '../picker';
import { DEFAULT_SETTINGS, type Scene, type SketchSettings } from '../sketch';
import { LOOK_SETTINGS, TALL_SHEET, WIDE_SHEET, pickPreset, type Preset } from '../presets';
import type { Pin } from '../pins';
import type { Route } from '../routes';
import type { Hidden } from '../signs';
import type { Outline } from '../outline';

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

export function presetView(chosen: Preset): { center: [number, number]; zoom: number } {
  const { clientWidth: width, clientHeight: height } = pickerBox;
  const upright = height > width;
  const [longitude, latitude, zoom] = upright ? chosen.tall : chosen.wide;
  const sheet = upright ? TALL_SHEET : WIDE_SHEET;
  const fit = Math.min(width / sheet.width, height / sheet.height);
  return { center: [longitude, latitude], zoom: zoom + (fit > 0 ? Math.log2(fit) : 0) };
}

export function presetSettings(chosen: Preset): SketchSettings {
  return { ...DEFAULT_SETTINGS, ...LOOK_SETTINGS[chosen.style], ...chosen.settings };
}

export const preset = pickPreset();
export const map = createPicker(pickerBox);
export const settings: SketchSettings = presetSettings(preset);

export type Highlight = { lngLat: [number, number]; color: string; name?: string };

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
  hidden: [] as Hidden[],
  outline: null as Outline | null,
  countryMode: false,
  focusCountry: null as string | null,
  focusRegion: null as string | null,
};

export type Kind = 'city' | 'country' | 'visited';

export const kindNow = (): Kind => (!state.countryMode ? 'city' : state.focusCountry ? 'country' : 'visited');

export function closeOnBackdrop(dialog: HTMLDialogElement): void {
  dialog.querySelector('.dialog-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
}
