import { DEFAULT_SETTINGS, type AreaDensity, type AreaFill } from '../sketch';
import { STYLES, tinted } from '../styles';
import { buildSwatches, selectSwatch, setSummary } from '../panel';
import { styleSwatch, fillIcon } from '../swatch';
import { TITLE_FONTS, TITLE_FONT_NOTES, TITLE_LAYOUTS, layoutIcon, type TitleLayout } from '../poster';
import { TERRAIN_HINTS, TERRAIN_MODES, type TerrainMode } from '../terrain';
import { LABEL_LANGUAGES } from '../labels';
import { dropdown, type DropdownSearch } from '../dropdown';
import { googleFonts, previewFont } from '../fonts';
import { hersheyName, isHershey, loadHershey } from '../hershey';
import { $, map, preset, settings, state, titleInput } from './state';
import { redraw, redrawSoon, showTerrain } from './redraw';

type SliderKey = 'roughness' | 'strokeWidth' | 'innerStrokeWidth' | 'fillWeight' | 'labelScale' | 'pinScale';
type Toggle = 'labels' | 'doodles' | 'poster' | 'compass' | 'border' | 'inked' | 'wobblyLabels' | 'coords' | 'profile' | 'ripples' | 'fields' | 'blocks' | 'locator' | 'credit' | 'cleanExtras';
type Picker = ReturnType<typeof dropdown>;

export const styleSelect = $<HTMLSelectElement>('#style');
export const tintInput = $<HTMLInputElement>('#tint');
const styleNote = $<HTMLParagraphElement>('#style-note');
const styleGrid = $('#style-grid');
const tintRow = $<HTMLDivElement>('#tint-row');
const fillStyleSelect = $<HTMLSelectElement>('#fill-style');
const sliders = document.querySelectorAll<HTMLInputElement>('input[type="range"][data-setting]');
const toggles = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][data-setting]');
const terrainSelect = $<HTMLSelectElement>('#terrain');
const terrainNote = $<HTMLParagraphElement>('#terrain-note');
const titleFont = $<HTMLSelectElement>('#title-font');
const labelFont = $<HTMLSelectElement>('#label-font');
const coordsFont = $<HTMLSelectElement>('#coords-font');
const labelLanguage = $<HTMLSelectElement>('#label-language');
const titleLayout = $<HTMLSelectElement>('#title-layout');
const labelOptions = $<HTMLDivElement>('#label-options');
const coordsFontRow = $<HTMLDivElement>('#coords-font-row');
const profileRow = $<HTMLDivElement>('#profile-row');
const tiltRow = $<HTMLDivElement>('#tilt-row');
const tiltSlider = $<HTMLInputElement>('#tilt');
const tiltValue = $<HTMLSpanElement>('#tilt-value');

const FILL_NOTES: Record<string, string> = {
  default: "Each look's own patterns",
  hachure: 'Parallel diagonal lines',
  solid: 'Flat colour, no lines',
  'cross-hatch': 'Lines crossing both ways',
  dashed: 'Broken diagonal lines',
  zigzag: 'One continuous zigzag',
  'zigzag-line': 'Rows of small zigzags',
  dots: 'Small dots',
  'hatch-down': 'Diagonal lines the other way',
  herringbone: 'Short slants in a chevron weave',
  waves: 'Rows of smooth waves',
  bricks: 'A brick wall',
  stipple: 'Scattered dots',
};

let fontPicker: Picker;
let labelFontPicker: Picker;
let coordsFontPicker: Picker;
let layoutPicker: Picker;
let languagePicker: Picker;
let terrainPicker: Picker;
let fillPicker: Picker;
let areaFills: { select: HTMLSelectElement; key: AreaFill; picker: Picker; showDensity: () => void }[] = [];
let terrainFromLook = false;
let fontBeforeLook: string | null = null;

const fontNote = (font: string, category = 'Google Fonts') =>
  TITLE_FONT_NOTES[font] ?? category.charAt(0) + category.slice(1).toLowerCase();

const fontChoices = (select: HTMLSelectElement) => () => {
  const fonts = !select.value || TITLE_FONTS.includes(select.value) ? TITLE_FONTS : [...TITLE_FONTS, select.value];
  return fonts.map((font) =>
    isHershey(font)
      ? { value: font, label: font, drawn: () => hersheyName(font), note: fontNote(font) }
      : { value: font, label: font, font, note: fontNote(font) },
  );
};

const fontSearch: DropdownSearch = {
  placeholder: 'Search Google Fonts',
  empty: 'No fonts found',
  find: async (query) => {
    const q = query.toLowerCase();
    const starts = (name: string) => (name.toLowerCase() === q ? 0 : name.toLowerCase().startsWith(q) ? 1 : 2);
    const hits = (await googleFonts())
      .filter(([name]) => name.toLowerCase().includes(q))
      .sort((a, b) => starts(a[0]) - starts(b[0]))
      .slice(0, 40);
    hits.forEach(([name]) => previewFont(name));
    return hits.map(([name, category]) => ({ value: name, label: name, font: name, note: fontNote(name, category) }));
  },
};

function setFont(select: HTMLSelectElement, font: string): void {
  if (![...select.options].some((option) => option.value === font)) select.add(new Option(font, font));
  select.value = font;
}

function showFonts(): void {
  setFont(titleFont, settings.titleFont);
  titleLayout.value = settings.titleLayout;
  setFont(labelFont, settings.labelFont);
  setFont(coordsFont, settings.coordsFont);
  fontPicker.refresh();
  layoutPicker.refresh();
  labelFontPicker.refresh();
  coordsFontPicker.refresh();
}

function showTerrainMode(): void {
  terrainSelect.value = settings.terrain;
  terrainPicker.refresh();
}

export function currentStyle() {
  const style = STYLES.find((s) => s.id === styleSelect.value) ?? STYLES[0];
  return style.tint ? tinted(style, tintInput.value) : style;
}

export function showNote(): void {
  styleNote.textContent = currentStyle().note;
  tintRow.hidden = !currentStyle().tint;
  selectSwatch(styleGrid, currentStyle().id);
  setSummary('look', currentStyle().name);
}

export function showSummaries(): void {
  const { pins, routes } = state;
  setSummary('place', state.placeName);
  const terrainName = settings.terrain === 'none' ? '' : TERRAIN_MODES.find((m) => m.id === settings.terrain)?.label;
  terrainNote.textContent = TERRAIN_HINTS[settings.terrain];
  setSummary('map', [terrainName, pins.length && `${pins.length} pin${pins.length === 1 ? '' : 's'}`, routes.length && `${routes.length} route${routes.length === 1 ? '' : 's'}`].filter(Boolean).join(', '));
}

function lookTerrain(): boolean {
  const style = currentStyle();
  const wanted = style.terrain;
  let changed = false;
  if (wanted && settings.terrain !== wanted && (settings.terrain === 'none' || terrainFromLook)) {
    settings.terrain = wanted;
    terrainFromLook = true;
    changed = true;
  } else if (!wanted && terrainFromLook) {
    settings.terrain = 'none';
    terrainFromLook = false;
    changed = true;
  }
  if (style.titleFont && settings.titleFont !== style.titleFont) {
    fontBeforeLook ??= settings.titleFont;
    settings.titleFont = style.titleFont;
    changed = true;
  } else if (!style.titleFont && fontBeforeLook !== null) {
    settings.titleFont = fontBeforeLook;
    fontBeforeLook = null;
    changed = true;
  }
  if (!changed) return false;
  showTerrainMode();
  setFont(titleFont, settings.titleFont);
  fontPicker.refresh();
  return true;
}

export function trackLook(withFont = true): void {
  const look = currentStyle();
  terrainFromLook = Boolean(look.terrain) && settings.terrain === look.terrain;
  if (withFont) fontBeforeLook = look.titleFont && settings.titleFont === look.titleFont ? DEFAULT_SETTINGS.titleFont : null;
}

function svgElement(markup: string): Element {
  const holder = document.createElement('span');
  holder.innerHTML = markup;
  return holder.firstElementChild!;
}

function lookIcon(): Element {
  const style = currentStyle();
  const icon = document.createElement('span');
  icon.className = 'fill-icon look-icon';
  const picture = document.createElement('img');
  picture.src = `/looks/${style.id}.webp`;
  picture.alt = '';
  picture.addEventListener('error', () => icon.replaceChildren(svgElement(styleSwatch(style))));
  icon.append(picture);
  return icon;
}

const choiceIcon = (value: string): Element => (value === 'default' ? lookIcon() : svgElement(fillIcon(value)));

function fillChoices() {
  return [...fillStyleSelect.options].map((option) => ({
    value: option.value,
    label: option.text,
    note: FILL_NOTES[option.value],
    icon: () => choiceIcon(option.value),
  }));
}

function areaMenu(name: string, key: AreaDensity): { menu: HTMLElement; slider: HTMLInputElement; value: HTMLElement; reset: HTMLButtonElement } {
  const menu = document.createElement('div');
  menu.className = 'area-menu';
  menu.innerHTML =
    '<div class="area-density"><span>Density</span><span class="area-density-value"></span></div>' +
    `<input type="range" data-setting="${key}" min="0.5" max="2" step="0.1" aria-label="${name} density" />` +
    '<div class="range-ends" aria-hidden="true"><span>Sparse</span><span>Dense</span></div>' +
    '<button type="button" class="area-reset">Reset to main pattern</button>';
  return {
    menu,
    slider: menu.querySelector('input')!,
    value: menu.querySelector('.area-density-value')!,
    reset: menu.querySelector('button')!,
  };
}

function areaFill(select: HTMLSelectElement) {
  const key = select.dataset.areaFill as AreaFill;
  const densityKey = select.dataset.areaDensity as AreaDensity;
  const name = (select.getAttribute('aria-label') ?? '').replace(/ pattern$/, '');
  select.append(new Option('Main pattern', 'same'), ...[...fillStyleSelect.options].map((o) => new Option(o.text, o.value)));
  select.value = settings[key];
  const { menu, slider, value, reset } = areaMenu(name, densityKey);
  const showDensity = () => {
    slider.value = String(settings[densityKey]);
    value.textContent = String(settings[densityKey]);
    showFill(slider);
  };
  const picker = dropdown(
    select,
    () => [
      { value: 'same', label: fillStyleSelect.selectedOptions[0]?.text ?? '', icon: () => choiceIcon(settings.fillStyle), hidden: true },
      ...fillChoices(),
    ],
    undefined,
    menu,
  );
  showDensity();
  select.addEventListener('change', () => {
    settings[key] = select.value;
    redraw();
  });
  slider.addEventListener('input', () => {
    settings[densityKey] = Number(slider.value);
    showDensity();
    redrawSoon();
  });
  reset.addEventListener('click', () => {
    select.value = 'same';
    settings[key] = 'same';
    settings[densityKey] = 1;
    showDensity();
    picker.close();
    picker.refresh();
    redraw();
  });
  return { select, key, picker, showDensity };
}

function refreshFills(): void {
  fillPicker.refresh();
  areaFills.forEach(({ picker }) => picker.refresh());
}

function showFill(slider: HTMLInputElement): void {
  const min = Number(slider.min);
  const max = Number(slider.max);
  slider.style.setProperty('--fill', String((Number(slider.value) - min) / (max - min || 1)));
}

function showSlider(slider: HTMLInputElement, moved = false): void {
  const key = slider.dataset.setting as SliderKey;
  if (!moved) slider.value = String(settings[key]);
  $(`[data-value="${key}"]`).textContent = String(settings[key]);
  showFill(slider);
}

export function showDependent(): void {
  labelOptions.hidden = !settings.labels;
  coordsFontRow.hidden = !settings.poster || !settings.coords;
  profileRow.hidden = state.routes.length === 0;
  tiltRow.hidden = !settings.blocks;
}

export function showTilt(): void {
  tiltSlider.value = String(settings.tilt);
  tiltValue.textContent = `${settings.tilt}°`;
}

export function applyTilt(): void {
  const pitch = settings.blocks ? settings.tilt : 0;
  if (Math.round(map.getPitch()) !== pitch) map.jumpTo({ pitch });
}

export function syncControls(): void {
  fillStyleSelect.value = settings.fillStyle;
  areaFills.forEach(({ select, key, showDensity }) => {
    select.value = settings[key];
    showDensity();
  });
  refreshFills();
  showTerrainMode();
  showFonts();
  labelLanguage.value = settings.labelLanguage;
  languagePicker.refresh();
  sliders.forEach((slider) => showSlider(slider));
  toggles.forEach((toggle) => (toggle.checked = settings[toggle.dataset.setting as Toggle]));
  showDependent();
}

export function setupLook(): void {
  for (const select of [titleFont, labelFont, coordsFont]) for (const font of TITLE_FONTS) select.add(new Option(font, font));
  for (const layout of TITLE_LAYOUTS) titleLayout.add(new Option(layout.label, layout.id));
  [fontPicker, labelFontPicker, coordsFontPicker] = [titleFont, labelFont, coordsFont].map((select) =>
    dropdown(select, fontChoices(select), fontSearch),
  );
  void loadHershey().then(() => [fontPicker, labelFontPicker, coordsFontPicker].forEach((picker) => picker.refresh()));
  layoutPicker = dropdown(titleLayout, () =>
    TITLE_LAYOUTS.map((layout) => ({ value: layout.id, label: layout.label, note: layout.note, icon: () => layoutIcon(layout.id) })),
  );

  for (const style of STYLES) styleSelect.add(new Option(style.name, style.id));
  if (STYLES.some((s) => s.id === preset.style)) styleSelect.value = preset.style;
  if (preset.tint) tintInput.value = preset.tint;
  buildSwatches(styleGrid, STYLES, (id) => {
    styleSelect.value = id;
    styleSelect.dispatchEvent(new Event('change'));
  });
  showNote();

  styleSelect.addEventListener('change', () => {
    showNote();
    if (lookTerrain()) showTerrain();
    else redraw();
    refreshFills();
  });
  tintInput.addEventListener('input', () => {
    redrawSoon();
    refreshFills();
  });

  showFonts();
  titleFont.addEventListener('change', () => {
    settings.titleFont = titleFont.value;
    fontBeforeLook = null;
    redraw();
  });
  labelFont.addEventListener('change', () => {
    settings.labelFont = labelFont.value;
    redraw();
  });
  coordsFont.addEventListener('change', () => {
    settings.coordsFont = coordsFont.value;
    redraw();
  });

  for (const language of LABEL_LANGUAGES) labelLanguage.add(new Option(language.label, language.id));
  labelLanguage.value = settings.labelLanguage;
  languagePicker = dropdown(labelLanguage, () => LABEL_LANGUAGES.map((language) => ({ value: language.id, label: language.label, note: language.note })));
  labelLanguage.addEventListener('change', () => {
    settings.labelLanguage = labelLanguage.value;
    redraw();
  });
  titleLayout.addEventListener('change', () => {
    settings.titleLayout = titleLayout.value as TitleLayout;
    redraw();
  });

  for (const mode of TERRAIN_MODES) terrainSelect.add(new Option(mode.label, mode.id));
  terrainSelect.value = settings.terrain;
  terrainPicker = dropdown(terrainSelect, () => TERRAIN_MODES.map((mode) => ({ value: mode.id, label: mode.label, note: mode.note })));
  terrainSelect.addEventListener('change', () => {
    settings.terrain = terrainSelect.value as TerrainMode;
    terrainFromLook = false;
    showTerrain();
  });

  fillStyleSelect.value = settings.fillStyle;
  fillPicker = dropdown(fillStyleSelect, fillChoices);
  areaFills = [...document.querySelectorAll<HTMLSelectElement>('[data-area-fill]')].map(areaFill);
  fillStyleSelect.addEventListener('change', () => {
    settings.fillStyle = fillStyleSelect.value;
    areaFills.forEach(({ picker }) => picker.refresh());
    redraw();
  });

  sliders.forEach((slider) => {
    const key = slider.dataset.setting as SliderKey;
    showSlider(slider);
    slider.addEventListener('input', () => {
      settings[key] = Number(slider.value);
      showSlider(slider, true);
      redrawSoon();
    });
  });

  tiltSlider.addEventListener('input', () => {
    settings.tilt = Number(tiltSlider.value);
    showTilt();
    applyTilt();
  });

  toggles.forEach((toggle) => {
    const key = toggle.dataset.setting as Toggle;
    toggle.checked = settings[key];
    toggle.addEventListener('change', () => {
      settings[key] = toggle.checked;
      if (key === 'blocks') applyTilt();
      showDependent();
      showSummaries();
      redraw();
    });
  });

  titleInput.addEventListener('input', () => {
    if (!state.scene) return;
    state.scene.title = titleInput.value;
    redrawSoon();
  });
}
