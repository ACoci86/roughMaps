import { DEFAULT_SETTINGS, type AreaDensity, type AreaFill } from '../sketch';
import { STYLES, tinted } from '../styles';
import { buildSwatches, selectSwatch } from '../panel';
import { styleSwatch, fillIcon } from '../swatch';
import { TITLE_FONTS, TITLE_FONT_NOTES, TITLE_LAYOUTS, layoutIcon, type TitleLayout } from '../poster';
import { TERRAIN_HINTS, TERRAIN_MODES, type TerrainMode } from '../terrain';
import { LABEL_LANGUAGES } from '../labels';
import { dropdown, type DropdownSearch } from '../dropdown';
import { googleFonts, previewFont } from '../fonts';
import { hersheyName, isHershey, loadHershey } from '../hershey';
import { find, map, preset, settings, state, titleInput } from './state';
import { redraw, redrawSoon, showTerrain } from './redraw';
import { setupLayers, showLayers } from './layers';

type SliderKey = 'roughness' | 'strokeWidth' | 'innerStrokeWidth' | 'fillWeight' | 'labelScale' | 'pinScale';
type Toggle = 'labels' | 'doodles' | 'mountains' | 'poster' | 'compass' | 'border' | 'inked' | 'wobblyLabels' | 'coords' | 'profile' | 'ripples' | 'fields' | 'blocks' | 'locator' | 'credit' | 'cleanExtras';
type Picker = ReturnType<typeof dropdown>;

export const styleSelect = find<HTMLSelectElement>('#style');
export const tintInput = find<HTMLInputElement>('#tint');
const styleNote = find<HTMLParagraphElement>('#style-note');
const styleGrid = find('#style-grid');
const tintRow = find<HTMLDivElement>('#tint-row');
const fillStyleSelect = find<HTMLSelectElement>('#fill-style');
const sliders = document.querySelectorAll<HTMLInputElement>('input[type="range"][data-setting]');
const toggles = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][data-setting]');
const terrainSelect = find<HTMLSelectElement>('#terrain');
const hillsToggle = find<HTMLInputElement>('#show-hills');
const terrainNote = find<HTMLParagraphElement>('#terrain-note');
const titleFont = find<HTMLSelectElement>('#title-font');
const labelFont = find<HTMLSelectElement>('#label-font');
const coordinatesFont = find<HTMLSelectElement>('#coords-font');
const labelLanguage = find<HTMLSelectElement>('#label-language');
const titleLayout = find<HTMLSelectElement>('#title-layout');
const coordinatesFontRow = find<HTMLDivElement>('#coords-font-row');
const profileRow = find<HTMLDivElement>('#profile-row');
const tiltSlider = find<HTMLInputElement>('#tilt');
const tiltValue = find<HTMLSpanElement>('#tilt-value');
const pinOptions = find<HTMLDivElement>('#pin-options');
const languageRow = find<HTMLDivElement>('#language-row');
const languageNote = find<HTMLParagraphElement>('#language-note');
const locatorToggle = find<HTMLInputElement>('[data-setting="locator"]');
const locatorNote = find('#locator-note');
const LOCATOR_HINT = locatorNote.textContent ?? '';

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
let coordinatesFontPicker: Picker;
let layoutPicker: Picker;
let languagePicker: Picker;
let terrainPicker: Picker;
let fillPicker: Picker;
let areaFills: { select: HTMLSelectElement; key: AreaFill; picker: Picker; showDensity: () => void }[] = [];
let terrainFromLook = false;
let lastTerrain: TerrainMode = 'contours';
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
    const typed = query.toLowerCase();
    const rank = (name: string) => (name.toLowerCase() === typed ? 0 : name.toLowerCase().startsWith(typed) ? 1 : 2);
    const hits = (await googleFonts())
      .filter(([name]) => name.toLowerCase().includes(typed))
      .sort((first, second) => rank(first[0]) - rank(second[0]))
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
  setFont(coordinatesFont, settings.coordsFont);
  fontPicker.refresh();
  layoutPicker.refresh();
  labelFontPicker.refresh();
  coordinatesFontPicker.refresh();
}

function showTerrainMode(): void {
  if (settings.terrain !== 'none') lastTerrain = settings.terrain;
  hillsToggle.checked = settings.terrain !== 'none';
  terrainSelect.value = lastTerrain;
  terrainNote.textContent = TERRAIN_HINTS[lastTerrain];
  terrainPicker.refresh();
  showLayers();
}

export function currentStyle() {
  const style = STYLES.find((look) => look.id === styleSelect.value) ?? STYLES[0];
  return style.tint ? tinted(style, tintInput.value) : style;
}

export function showNote(): void {
  styleNote.textContent = currentStyle().note;
  tintRow.hidden = !currentStyle().tint;
  selectSwatch(styleGrid, currentStyle().id);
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
  select.append(new Option('Main pattern', 'same'), ...[...fillStyleSelect.options].map((option) => new Option(option.text, option.value)));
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
  const minimum = Number(slider.min);
  const maximum = Number(slider.max);
  slider.style.setProperty('--fill', String((Number(slider.value) - minimum) / (maximum - minimum || 1)));
}

function showSlider(slider: HTMLInputElement, moved = false): void {
  const key = slider.dataset.setting as SliderKey;
  if (!moved) slider.value = String(settings[key]);
  find(`[data-value="${key}"]`).textContent = String(settings[key]);
  showFill(slider);
}

export function showDependent(): void {
  const { countryMode } = state;
  labelLanguage.disabled = countryMode;
  languageRow.classList.toggle('off', countryMode);
  languageRow.querySelector<HTMLButtonElement>('.dropdown-button')!.disabled = countryMode;
  languageNote.hidden = !countryMode;
  locatorToggle.disabled = countryMode;
  locatorNote.textContent = countryMode ? 'For city and town maps' : LOCATOR_HINT;
  pinOptions.hidden = state.pins.length === 0;
  coordinatesFontRow.hidden = !settings.poster || !settings.coords;
  profileRow.hidden = state.routes.length === 0;
  showLayers();
}

export function showTilt(): void {
  tiltSlider.value = String(settings.tilt);
  tiltValue.textContent = `${settings.tilt}°`;
}

export function tiltNow(): number {
  return settings.blocks && !state.countryMode ? settings.tilt : 0;
}

export function applyTilt(): void {
  const pitch = tiltNow();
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
  for (const select of [titleFont, labelFont, coordinatesFont]) for (const font of TITLE_FONTS) select.add(new Option(font, font));
  for (const layout of TITLE_LAYOUTS) titleLayout.add(new Option(layout.label, layout.id));
  [fontPicker, labelFontPicker, coordinatesFontPicker] = [titleFont, labelFont, coordinatesFont].map((select) =>
    dropdown(select, fontChoices(select), fontSearch),
  );
  void loadHershey().then(() => [fontPicker, labelFontPicker, coordinatesFontPicker].forEach((picker) => picker.refresh()));
  layoutPicker = dropdown(titleLayout, () =>
    TITLE_LAYOUTS.map((layout) => ({ value: layout.id, label: layout.label, note: layout.note, icon: () => layoutIcon(layout.id) })),
  );

  for (const style of STYLES) styleSelect.add(new Option(style.name, style.id));
  if (STYLES.some((style) => style.id === preset.style)) styleSelect.value = preset.style;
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
  coordinatesFont.addEventListener('change', () => {
    settings.coordsFont = coordinatesFont.value;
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

  const modes = TERRAIN_MODES.filter((mode) => mode.id !== 'none');
  for (const mode of modes) terrainSelect.add(new Option(mode.label, mode.id));
  terrainPicker = dropdown(terrainSelect, () => modes.map((mode) => ({ value: mode.id, label: mode.label, note: mode.note })));
  showTerrainMode();
  const setTerrain = (terrain: TerrainMode) => {
    settings.terrain = terrain;
    terrainFromLook = false;
    showTerrainMode();
    void showTerrain();
  };
  terrainSelect.addEventListener('change', () => setTerrain(terrainSelect.value as TerrainMode));
  hillsToggle.addEventListener('change', () => setTerrain(hillsToggle.checked ? lastTerrain : 'none'));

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
      redraw();
    });
  });

  setupLayers();

  titleInput.addEventListener('input', () => {
    if (!state.scene) return;
    state.scene.title = titleInput.value;
    redrawSoon();
  });
}
