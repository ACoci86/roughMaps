import { LngLat } from 'maplibre-gl';
import { createPicker, MIN_ZOOM, MAX_ZOOM, COUNTRY_MIN_ZOOM, COUNTRY_MAX_ZOOM } from './picker';
import { readFeatures } from './features';
import { loadHouses } from './houses';
import type { Feature } from 'geojson';
import { prepareScene, drawSketch, cancelSketch, buildingAt, DEFAULT_SETTINGS, type AreaDensity, type AreaFill, type Scene, type SketchSettings } from './sketch';
import { STYLES, tinted } from './styles';
import { searchPlaces, suggestPlaces, matchCities, loadCities, samePlace, type Place } from './search';
import { loadCountries, loadCountryData, loadDetails, matchCountries, findCountry, countryPlace, prepareCountryScene, type Country } from './countries';
import { pickPreset, PRESETS, type Preset } from './presets';
import { sketchingAnimation } from './sketching';
import { setupInstall } from './install';
import { findLocator } from './locator';
import { setupSteps, openStep, setSummary, buildSwatches, selectSwatch } from './panel';
import { styleSwatch, fillIcon } from './swatch';
import { PIN_COLOR, PIN_ICONS, pinIconSvg, type Pin, type PinIcon } from './pins';
import { TITLE_FONTS, TITLE_FONT_NOTES, TITLE_LAYOUTS, layoutIcon, posterLayout, formatCoordinates, type TitleLayout } from './poster';
import { ROUTE_COLOR, type Route } from './routes';
import { pinAt } from './pins';
import { loadTerrain, sampleHeights, TERRAIN_HINTS, TERRAIN_MODES, type Terrain, type TerrainMode } from './terrain';
import { densify, distances, type Profile } from './profile';
import { gpxImportMessage, parseGpx, tripBounds } from './gpx';
import { formatHeight, LABEL_LANGUAGES } from './labels';
import { dropdown, type DropdownSearch } from './dropdown';
import { googleFonts, previewFont } from './fonts';
import { hersheyName, isHershey, loadHershey } from './hershey';
import {
  SIZES,
  DPI_OPTIONS,
  DEFAULT_SIZE,
  DEFAULT_DPI,
  PHONE_SIZE,
  PHONE_DPI,
  pixelSize,
  renderPng,
  renderSvg,
  renderPdf,
  HIGHLIGHT_COLOR,
  download,
  slug,
  parseConfig,
  CUSTOM_SIZE,
  CUSTOM_LIMITS,
  bleedShare,
  withBleed,
  customSize,
  naturalOrientation,
  oriented,
  type Config,
  type CustomSize,
  type Orientation,
} from './export';

const pickerBox = document.querySelector<HTMLDivElement>('#picker')!;
const paper = document.querySelector<HTMLDivElement>('#paper')!;
const sheets = [...document.querySelectorAll<HTMLCanvasElement>('#paper .sheet')];
const frameCanvas = document.querySelector<HTMLCanvasElement>('#map-frame')!;
const styleSelect = document.querySelector<HTMLSelectElement>('#style')!;
const styleNote = document.querySelector<HTMLParagraphElement>('#style-note')!;
const tintRow = document.querySelector<HTMLDivElement>('#tint-row')!;
const tintInput = document.querySelector<HTMLInputElement>('#tint')!;
const fillStyleSelect = document.querySelector<HTMLSelectElement>('#fill-style')!;
const sliders = document.querySelectorAll<HTMLInputElement>('input[type="range"][data-setting]');
const toggles = document.querySelectorAll<HTMLInputElement>('input[type="checkbox"][data-setting]');
const loading = document.querySelector<HTMLDivElement>('#loading')!;
const viewButton = document.querySelector<HTMLButtonElement>('#view-button')!;
const searchForm = document.querySelector<HTMLFormElement>('#search-form')!;
const searchInput = document.querySelector<HTMLInputElement>('#search')!;
const searchStatus = document.querySelector<HTMLParagraphElement>('#search-status')!;
const searchResults = document.querySelector<HTMLUListElement>('#search-results')!;
const suggestionList = document.querySelector<HTMLUListElement>('#suggestions')!;
const frame = document.querySelector<HTMLDivElement>('#frame')!;
const sizeSelect = document.querySelector<HTMLSelectElement>('#size')!;
const dpiSelect = document.querySelector<HTMLSelectElement>('#dpi')!;
const orientationSelect = document.querySelector<HTMLSelectElement>('#orientation')!;
const customRow = document.querySelector<HTMLDivElement>('#custom-row')!;
const customWidth = document.querySelector<HTMLInputElement>('#custom-width')!;
const customHeight = document.querySelector<HTMLInputElement>('#custom-height')!;
const customUnit = document.querySelector<HTMLSelectElement>('#custom-unit')!;
const bleedToggle = document.querySelector<HTMLInputElement>('#bleed')!;
const bleedRow = document.querySelector<HTMLDivElement>('#bleed-row')!;
const pixelsNote = document.querySelector<HTMLParagraphElement>('#pixels')!;
const downloadButton = document.querySelector<HTMLButtonElement>('#download')!;
const saveConfigButton = document.querySelector<HTMLButtonElement>('#save-config')!;
const loadConfigButton = document.querySelector<HTMLButtonElement>('#load-config')!;
const configFile = document.querySelector<HTMLInputElement>('#config-file')!;
const exportStatus = document.querySelector<HTMLParagraphElement>('#export-status')!;
const downloadSvgButton = document.querySelector<HTMLButtonElement>('#download-svg')!;
const downloadSvgzButton = document.querySelector<HTMLButtonElement>('#download-svgz')!;
const titleInput = document.querySelector<HTMLInputElement>('#title')!;
const pinForm = document.querySelector<HTMLFormElement>('#pin-form')!;
const pinNote = document.querySelector<HTMLInputElement>('#pin-note')!;
const pinColor = document.querySelector<HTMLInputElement>('#pin-color')!;
pinColor.value = PIN_COLOR;
const pinIcon = document.querySelector<HTMLSelectElement>('#pin-icon')!;
const pinGhost = document.querySelector<HTMLDivElement>('#pin-ghost')!;
const routeColor = document.querySelector<HTMLInputElement>('#route-color')!;
const routeButton = document.querySelector<HTMLButtonElement>('#route-button')!;
const routeCancel = document.querySelector<HTMLButtonElement>('#route-cancel')!;
const routeStatus = document.querySelector<HTMLParagraphElement>('#route-status')!;
const routeList = document.querySelector<HTMLUListElement>('#route-list')!;
const downloadPdfButton = document.querySelector<HTMLButtonElement>('#download-pdf')!;
const downloadLaserButton = document.querySelector<HTMLButtonElement>('#download-laser')!;
const gpxButton = document.querySelector<HTMLButtonElement>('#gpx-button')!;
const gpxFile = document.querySelector<HTMLInputElement>('#gpx-file')!;
const terrainSelect = document.querySelector<HTMLSelectElement>('#terrain')!;
const terrainNote = document.querySelector<HTMLParagraphElement>('#terrain-note')!;
const ROUTE_HINT = routeStatus.textContent ?? '';
routeColor.value = ROUTE_COLOR;

type SliderKey = 'roughness' | 'strokeWidth' | 'innerStrokeWidth' | 'fillWeight' | 'labelScale' | 'pinScale';
const titleFont = document.querySelector<HTMLSelectElement>('#title-font')!;
const labelFont = document.querySelector<HTMLSelectElement>('#label-font')!;
const coordsFont = document.querySelector<HTMLSelectElement>('#coords-font')!;
const labelLanguage = document.querySelector<HTMLSelectElement>('#label-language')!;
const titleLayout = document.querySelector<HTMLSelectElement>('#title-layout')!;
const framing = document.querySelector<HTMLDivElement>('#framing')!;
const start = document.querySelector<HTMLDivElement>('#start')!;
const fitAreaButton = document.querySelector<HTMLButtonElement>('#fit-area')!;
const closeUpButton = document.querySelector<HTMLButtonElement>('#close-up')!;

function iconOptions(select: HTMLSelectElement, value: PinIcon): void {
  for (const icon of PIN_ICONS) select.add(new Option(icon.label, icon.id));
  select.value = value;
}

function iconPicker(select: HTMLSelectElement, color: () => string) {
  return dropdown(select, () =>
    PIN_ICONS.map((icon) => ({ value: icon.id, label: icon.label, icon: () => pinIconSvg(icon.id, color()) })),
  );
}

iconOptions(pinIcon, 'pin');
const pinPicker = iconPicker(pinIcon, () => pinColor.value);
pinColor.addEventListener('input', pinPicker.refresh);
for (const font of TITLE_FONTS) titleFont.add(new Option(font, font));
for (const font of TITLE_FONTS) labelFont.add(new Option(font, font));
for (const font of TITLE_FONTS) coordsFont.add(new Option(font, font));
for (const layout of TITLE_LAYOUTS) titleLayout.add(new Option(layout.label, layout.id));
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
const fontPicker = dropdown(titleFont, fontChoices(titleFont), fontSearch);
const labelFontPicker = dropdown(labelFont, fontChoices(labelFont), fontSearch);
const coordsFontPicker = dropdown(coordsFont, fontChoices(coordsFont), fontSearch);
void loadHershey().then(() => [fontPicker, labelFontPicker, coordsFontPicker].forEach((picker) => picker.refresh()));
const layoutPicker = dropdown(titleLayout, () =>
  TITLE_LAYOUTS.map((layout) => ({ value: layout.id, label: layout.label, note: layout.note, icon: () => layoutIcon(layout.id) })),
);
const pinStatus = document.querySelector<HTMLParagraphElement>('#pin-status')!;
const pinList = document.querySelector<HTMLUListElement>('#pin-list')!;
const PIN_HINT = pinStatus.textContent ?? '';

type Toggle = 'labels' | 'doodles' | 'poster' | 'compass' | 'border' | 'inked' | 'wobblyLabels' | 'coords' | 'profile' | 'ripples' | 'fields' | 'blocks' | 'locator' | 'credit' | 'cleanExtras';

const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
const PHONE_ZOOM_OUT = 0.6;

function presetView(chosen: Preset): { center: [number, number]; zoom: number } {
  if (!phone) return { center: chosen.center, zoom: chosen.zoom };
  return chosen.phone ?? { center: chosen.center, zoom: chosen.zoom - PHONE_ZOOM_OUT };
}

const preset = pickPreset();
const map = createPicker(pickerBox);
const zoomLevel = document.querySelector<HTMLSpanElement>('#zoom-level')!;
const showZoom = () => (zoomLevel.textContent = `Zoom ${map.getZoom().toFixed(1)}`);
map.on('zoom', showZoom);
map.jumpTo({ ...presetView(preset), bearing: preset.bearing ?? 0 });
showZoom();
let scene: Scene | null = null;
let shownScene: Scene | null = null;
let liveSheet = sheets[0];
let stale = false;
let fresh = true;
let normalMap = false;
let locked = false;
let home: [number, number] = presetView(preset).center;

type Anchor = { x: number; y: number; w: number; here: LngLat; east: LngLat };
const ANCHOR_SPAN = 100;
const sceneAnchors = new WeakMap<Scene, Anchor>();
const sheetAnchors = new WeakMap<HTMLCanvasElement, Anchor>();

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

map.on('move', follow);
const settings: SketchSettings = { ...DEFAULT_SETTINGS, roughness: preset.roughness, ...preset.settings };
let redrawTimer = 0;
let placeName = preset.place;
let pins: Pin[] = [];
let placingNote: string | null = null;
let countryMode = false;
let focusCountry: string | null = null;
let focusCapital: Country['capital'] = null;
titleInput.value = placeName;

function placedPins() {
  return pins.map((pin) => {
    const { x, y } = map.project(pin.lngLat);
    return { point: [x, y] as [number, number], note: pin.note, color: pin.color, icon: pin.icon };
  });
}

function makeScene(houses: Feature[] | null = null, terrain?: Terrain | null): Scene {
  const features = readFeatures(map);
  if (houses) features.buildings = houses;
  const made = countryMode
    ? prepareCountryScene(map, focusCountry, titleInput.value)
    : prepareScene(map, features, titleInput.value, settings.labelLanguage);
  made.terrain = terrain;
  made.trim = map.getContainer().clientWidth * bleedPart();
  made.pins = placedPins();
  made.routes = placedRoutes();
  made.profile = routeProfile();
  made.highlights = placedHighlights();
  sceneAnchors.set(made, anchorHere());
  return made;
}

for (const style of STYLES) styleSelect.add(new Option(style.name, style.id));
if (STYLES.some((s) => s.id === preset.style)) styleSelect.value = preset.style;
if (preset.tint) tintInput.value = preset.tint;
const styleGrid = document.querySelector<HTMLElement>('#style-grid')!;
buildSwatches(styleGrid, STYLES, (id) => {
  styleSelect.value = id;
  styleSelect.dispatchEvent(new Event('change'));
});

function currentStyle() {
  const style = STYLES.find((s) => s.id === styleSelect.value) ?? STYLES[0];
  return style.tint ? tinted(style, tintInput.value) : style;
}

tintInput.addEventListener('input', () => redrawSoon());

let fadeTimer = 0;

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

async function ensureLocator(target: Scene): Promise<void> {
  if (!settings.locator || countryMode || target.locator !== undefined) return;
  target.locator = await findLocator(target.center);
}

async function redraw(): Promise<void> {
  remember();
  frame.classList.toggle('title-top', settings.poster && settings.titleLayout === 'top' && titleInput.value.trim() !== '');
  if (!scene || stale) return;
  if (scene.language !== undefined && scene.language !== settings.labelLanguage) {
    resketch();
    return;
  }
  const drawn = scene;
  await ensureLocator(drawn);
  if (drawn !== scene || stale) return;
  const style = currentStyle();
  const drawFrame = () => drawSketch(frameCanvas, drawn, style, settings, undefined, 'frame');
  paper.style.background = style.paper;
  if (drawn === shownScene) {
    await Promise.all([drawSketch(liveSheet, drawn, style, settings, undefined, 'map'), drawFrame()]);
    return;
  }
  const next = sheets.find((sheet) => sheet !== liveSheet)!;
  const done = await drawSketch(next, drawn, style, settings, undefined, 'map');
  if (!done || stale || scene !== drawn) return;
  showScene(drawn, next);
  await drawFrame();
}

function redrawSoon(): void {
  clearTimeout(redrawTimer);
  redrawTimer = window.setTimeout(redraw, 250);
}

function showNote(): void {
  styleNote.textContent = currentStyle().note;
  tintRow.hidden = !currentStyle().tint;
  selectSwatch(styleGrid, currentStyle().id);
  setSummary('look', currentStyle().name);
}

function showSummaries(): void {
  setSummary('place', placeName);
  const terrainName = settings.terrain === 'none' ? '' : TERRAIN_MODES.find((m) => m.id === settings.terrain)?.label;
  terrainNote.textContent = TERRAIN_HINTS[settings.terrain];
  setSummary('map', [terrainName, pins.length && `${pins.length} pin${pins.length === 1 ? '' : 's'}`, routes.length && `${routes.length} route${routes.length === 1 ? '' : 's'}`].filter(Boolean).join(', '));
}

showNote();

let sketchRun = 0;

let movedAt = 0;

async function sketch(): Promise<void> {
  const run = ++sketchRun;
  const readyAt = performance.now();
  if (countryMode) await loadDetails(map);
  const [houses, terrain] = await Promise.all([countryMode ? null : loadHouses(map), terrainFor()]);
  if (run !== sketchRun) return;
  const housesAt = performance.now();
  scene = makeScene(houses, terrain);
  const sceneAt = performance.now();
  stale = false;
  if (fresh || !shownScene) showScene(scene, liveSheet);
  fresh = false;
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

function wantsTerrain(): boolean {
  return settings.terrain !== 'none' && !countryMode;
}

function terrainFor(): Promise<Terrain | null | undefined> {
  return wantsTerrain() ? loadTerrain(map) : Promise.resolve(undefined);
}

let settleTimer = 0;
let mapLoaded = false;

function sketchWhenLoaded(): void {
  if (!map.loaded()) return;
  map.off('render', sketchWhenLoaded);
  sketch();
}

function resketch(): void {
  clearTimeout(settleTimer);
  map.off('render', sketchWhenLoaded);
  map.on('render', sketchWhenLoaded);
  map.triggerRepaint();
}

function setNormalMap(on: boolean): void {
  normalMap = on;
  paper.hidden = on;
  frame.classList.toggle('sketching', !on);
  viewButton.textContent = on ? 'Show sketch' : 'Show plain map';
}

function sketchWhenReady(): void {
  setNormalMap(false);
  fresh = true;
  loading.hidden = false;
  resketch();
}

map.on('movestart', () => {
  stale = true;
  sketchRun++;
  if (!fresh) loading.hidden = true;
  for (const sheet of sheets) if (sheet !== liveSheet) cancelSketch(sheet);
  clearTimeout(settleTimer);
  map.off('render', sketchWhenLoaded);
});

map.on('moveend', () => {
  clearTimeout(settleTimer);
  movedAt = performance.now();
  if (normalMap || !mapLoaded) return;
  settleTimer = window.setTimeout(() => {
    loading.hidden = false;
    resketch();
  }, 80);
});

viewButton.addEventListener('click', () => {
  if (normalMap) {
    if (stale || !scene) sketchWhenReady();
    else setNormalMap(false);
    return;
  }
  stopPlacing(PIN_HINT);
  finishRoute();
  if (highlighting) stopHighlighting(highlightHint());
  setNormalMap(true);
  loading.hidden = true;
  clearTimeout(settleTimer);
  map.off('render', sketchWhenLoaded);
  sketchRun++;
});

map.once('load', () => {
  mapLoaded = true;
  sketchWhenReady();
});

styleSelect.addEventListener('change', () => {
  showNote();
  if (lookTerrain()) showTerrain();
  else redraw();
});

setFont(titleFont, settings.titleFont);
titleLayout.value = settings.titleLayout;
setFont(labelFont, settings.labelFont);
setFont(coordsFont, settings.coordsFont);
fontPicker.refresh();
layoutPicker.refresh();
labelFontPicker.refresh();
coordsFontPicker.refresh();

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
const languagePicker = dropdown(labelLanguage, () => LABEL_LANGUAGES.map((language) => ({ value: language.id, label: language.label, note: language.note })));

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
const terrainPicker = dropdown(terrainSelect, () => TERRAIN_MODES.map((mode) => ({ value: mode.id, label: mode.label, note: mode.note })));

async function showTerrain(): Promise<void> {
  showSummaries();
  const shown = scene;
  if (!shown || stale || !wantsTerrain() || shown.terrain !== undefined) {
    redraw();
    return;
  }
  loading.hidden = false;
  const terrain = await loadTerrain(map);
  if (scene !== shown || stale) return;
  shown.terrain = terrain;
  await redraw();
  loading.hidden = true;
}

let terrainFromLook = false;
let fontBeforeLook: string | null = null;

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
  terrainSelect.value = settings.terrain;
  terrainPicker.refresh();
  setFont(titleFont, settings.titleFont);
  fontPicker.refresh();
  return true;
}

terrainSelect.addEventListener('change', () => {
  settings.terrain = terrainSelect.value as TerrainMode;
  terrainFromLook = false;
  showTerrain();
});

fillStyleSelect.value = settings.fillStyle;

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

const fillPicker = dropdown(fillStyleSelect, () =>
  [...fillStyleSelect.options].map((option) => ({
    value: option.value,
    label: option.text,
    note: FILL_NOTES[option.value],
    icon: () => choiceIcon(option.value),
  })),
);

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

const areaFills = [...document.querySelectorAll<HTMLSelectElement>('[data-area-fill]')].map((select) => {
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
      ...[...fillStyleSelect.options].map((option) => ({
        value: option.value,
        label: option.text,
        note: FILL_NOTES[option.value],
        icon: () => choiceIcon(option.value),
      })),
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
});

function refreshFills(): void {
  fillPicker.refresh();
  areaFills.forEach(({ picker }) => picker.refresh());
}

styleSelect.addEventListener('change', refreshFills);
tintInput.addEventListener('input', refreshFills);

fillStyleSelect.addEventListener('change', () => {
  settings.fillStyle = fillStyleSelect.value;
  areaFills.forEach(({ picker }) => picker.refresh());
  redraw();
});

function showFill(slider: HTMLInputElement): void {
  const min = Number(slider.min);
  const max = Number(slider.max);
  slider.style.setProperty('--fill', String((Number(slider.value) - min) / (max - min || 1)));
}

sliders.forEach((slider) => {
  const key = slider.dataset.setting as SliderKey;
  const label = document.querySelector<HTMLSpanElement>(`[data-value="${key}"]`)!;
  slider.value = String(settings[key]);
  label.textContent = String(settings[key]);
  showFill(slider);
  slider.addEventListener('input', () => {
    settings[key] = Number(slider.value);
    label.textContent = String(settings[key]);
    showFill(slider);
    redrawSoon();
  });
});

const labelOptions = document.querySelector<HTMLDivElement>('#label-options')!;
const coordsFontRow = document.querySelector<HTMLDivElement>('#coords-font-row')!;
const profileRow = document.querySelector<HTMLDivElement>('#profile-row')!;
const tiltRow = document.querySelector<HTMLDivElement>('#tilt-row')!;
const tiltSlider = document.querySelector<HTMLInputElement>('#tilt')!;
const tiltValue = document.querySelector<HTMLSpanElement>('#tilt-value')!;

function showDependent(): void {
  labelOptions.hidden = !settings.labels;
  coordsFontRow.hidden = !settings.poster || !settings.coords;
  profileRow.hidden = routes.length === 0;
  tiltRow.hidden = !settings.blocks;
}

function showTilt(): void {
  tiltSlider.value = String(settings.tilt);
  tiltValue.textContent = `${settings.tilt}°`;
}

function applyTilt(): void {
  const pitch = settings.blocks ? settings.tilt : 0;
  if (Math.round(map.getPitch()) !== pitch) map.jumpTo({ pitch });
}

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
  if (!scene) return;
  scene.title = titleInput.value;
  redrawSoon();
});

function updateCursor(): void {
  const tool = placingNote !== null || draft !== null || highlighting;
  frame.classList.toggle('placing', tool);
  if (tool || locked) map.doubleClickZoom.disable();
  else map.doubleClickZoom.enable();
}

type Highlight = { lngLat: [number, number]; color: string };
const highlightColor = document.querySelector<HTMLInputElement>('#highlight-color')!;
const highlightButton = document.querySelector<HTMLButtonElement>('#highlight-button')!;
const highlightStatus = document.querySelector<HTMLParagraphElement>('#highlight-status')!;
const highlightList = document.querySelector<HTMLUListElement>('#highlight-list')!;
const HIGHLIGHT_HINT = highlightStatus.textContent ?? '';
const highlightHint = () => HIGHLIGHT_HINT.replaceAll('building', highlightWord());
highlightColor.value = HIGHLIGHT_COLOR;
let highlights: Highlight[] = [];
let highlighting = false;

function placedHighlights() {
  return highlights.map((h) => {
    const { x, y } = map.project(h.lngLat);
    return { point: [x, y] as [number, number], color: h.color };
  });
}

function highlightWord(): string {
  return countryMode ? 'country' : 'building';
}

function stopHighlighting(message: string): void {
  highlighting = false;
  highlightButton.textContent = `Highlight a ${highlightWord()}`;
  highlightStatus.textContent = message;
  updateCursor();
}

function refreshHighlights(): void {
  renderHighlightList();
  showSummaries();
  if (!scene) return;
  scene.highlights = placedHighlights();
  redraw();
}

function renderHighlightList(): void {
  highlightList.replaceChildren(
    ...highlights.map((h, i) => {
      const name = document.createElement('span');
      name.textContent = `Highlight ${i + 1}`;
      const color = document.createElement('input');
      color.type = 'color';
      color.value = h.color;
      color.title = 'Highlight colour';
      color.setAttribute('aria-label', `Colour of highlight ${i + 1}`);
      color.addEventListener('input', () => {
        h.color = color.value;
        if (!scene) return;
        scene.highlights = placedHighlights();
        redrawSoon();
      });
      const remove = removeButton(`Remove highlight ${i + 1}`, () => {
        highlights.splice(i, 1);
        refreshHighlights();
      });
      const item = document.createElement('li');
      item.append(color, name, remove);
      return item;
    }),
  );
}

highlightButton.addEventListener('click', () => {
  if (highlighting) {
    stopHighlighting(highlightHint());
    return;
  }
  if (!scene || normalMap) {
    highlightStatus.textContent = `Sketch the map first, then pick a ${highlightWord()}.`;
    return;
  }
  stopPlacing(PIN_HINT);
  finishRoute();
  highlighting = true;
  highlightButton.textContent = 'Cancel';
  highlightStatus.textContent = `Now click a ${highlightWord()} on the map. Esc cancels.`;
  updateCursor();
});

function stopPlacing(message: string): void {
  placingNote = null;
  updateCursor();
  pinStatus.textContent = message;
}

function lngLatAt(point: [number, number]): [number, number] {
  const { lng, lat } = map.unproject(point);
  return [lng, lat];
}

let routes: Route[] = [];
let draft: Route | null = null;

function placedRoutes() {
  return [...routes, ...(draft ? [draft] : [])].map((route) => ({
    color: route.color,
    points: route.points.map((p) => {
      const { x, y } = map.project(p);
      return [x, y] as [number, number];
    }),
  }));
}

type Heights = { at: number[]; ele: number[] };
const sampled = new WeakMap<Route, Heights | 'pending' | null>();

function routeProfile(): Profile | null {
  const longest = routes
    .map((route) => ({ route, length: distances(route.points).at(-1) ?? 0 }))
    .sort((a, b) => b.length - a.length)[0];
  if (!longest || longest.length <= 0) return null;
  const { route } = longest;
  if (route.ele && route.ele.length === route.points.length) return { at: distances(route.points), ele: route.ele, color: route.color };
  const known = sampled.get(route);
  if (known && known !== 'pending') return { ...known, color: route.color };
  if (known === undefined) {
    sampled.set(route, 'pending');
    const dense = densify(route.points);
    sampleHeights(dense).then((ele) => {
      sampled.set(route, ele ? { at: distances(dense), ele } : null);
      if (!scene || !ele) return;
      scene.profile = routeProfile();
      redraw();
    });
  }
  return null;
}

function refreshRoutes(): void {
  renderRouteList();
  showSummaries();
  if (!scene) return;
  scene.routes = placedRoutes();
  scene.profile = routeProfile();
  redraw();
}

function routeUi(): void {
  routeButton.textContent = draft ? 'Finish route' : 'Draw a route';
  routeCancel.hidden = !draft;
  gpxButton.hidden = !!draft;
  updateCursor();
}

function finishRoute(): void {
  if (!draft) return;
  if (draft.points.length >= 2) routes.push(draft);
  routeStatus.textContent = draft.points.length >= 2 ? ROUTE_HINT : 'A route needs at least two points.';
  draft = null;
  routeUi();
  refreshRoutes();
}

function cancelRoute(): void {
  if (!draft) return;
  draft = null;
  routeStatus.textContent = ROUTE_HINT;
  routeUi();
  refreshRoutes();
}

routeButton.addEventListener('click', () => {
  if (draft) {
    finishRoute();
    return;
  }
  if (!scene || normalMap) {
    routeStatus.textContent = 'Sketch the map first, then draw on it.';
    return;
  }
  stopPlacing(PIN_HINT);
  if (highlighting) stopHighlighting(highlightHint());
  draft = { points: [], color: routeColor.value };
  routeStatus.textContent = 'Click the map to add points. Press Finish route when done, Esc cancels.';
  routeUi();
});

routeCancel.addEventListener('click', cancelRoute);

routeColor.addEventListener('input', () => {
  if (!draft) return;
  draft.color = routeColor.value;
  refreshRoutes();
});

gpxButton.addEventListener('click', () => gpxFile.click());

gpxFile.addEventListener('change', async () => {
  const file = gpxFile.files?.[0];
  gpxFile.value = '';
  if (!file) return;
  try {
    const trip = parseGpx(await file.text());
    cancelRoute();
    for (const { points, ele } of trip.tracks) routes.push({ points, color: routeColor.value, ...(ele ? { ele } : {}) });
    for (const stop of trip.stops) {
      const height = stop.ele === null ? '' : formatHeight(stop.ele);
      const note = [stop.name, height].filter(Boolean).join(', ').slice(0, 40);
      pins.push({ lngLat: stop.lngLat, note, color: pinColor.value, icon: 'pin' });
    }
    renderPinList();
    refreshRoutes();
    routeStatus.textContent = gpxImportMessage(trip, file.name);
    const [[west, south], [east, north]] = tripBounds(trip);
    const place: Place = {
      name: placeName,
      label: placeName,
      center: [(west + east) / 2, (south + north) / 2],
      bounds: [[west, south], [east, north]],
    };
    setMode(false);
    const fit = map.cameraForBounds(place.bounds, { padding: 60 })?.zoom ?? CLOSE_UP_ZOOM;
    flyTo(place.center, Math.min(SEARCH_MAX_ZOOM, Math.max(MIN_ZOOM, fit)));
  } catch (error) {
    routeStatus.textContent = (error as Error).message;
  }
});

function renderRouteList(): void {
  showDependent();
  routeList.replaceChildren(
    ...routes.map((route, i) => {
      const name = document.createElement('span');
      name.textContent = `Route ${i + 1}, ${route.points.length} points`;
      const color = document.createElement('input');
      color.type = 'color';
      color.value = route.color;
      color.title = 'Route colour';
      color.setAttribute('aria-label', `Colour of route ${i + 1}`);
      color.addEventListener('input', () => {
        route.color = color.value;
        if (!scene) return;
        scene.routes = placedRoutes();
        scene.profile = routeProfile();
        redrawSoon();
      });
      const remove = removeButton(`Remove route ${i + 1}`, () => {
        routes.splice(i, 1);
        refreshRoutes();
      });
      const item = document.createElement('li');
      item.append(color, name, remove);
      return item;
    }),
  );
}

let dragging = -1;
const mapSurface = map.getCanvasContainer();

function moveGhost(event: PointerEvent): void {
  const box = frame.getBoundingClientRect();
  pinGhost.style.left = `${event.clientX - box.left}px`;
  pinGhost.style.top = `${event.clientY - box.top}px`;
}

function mapPoint(event: PointerEvent): [number, number] {
  const box = map.getCanvas().getBoundingClientRect();
  const k = box.width / pickerBox.offsetWidth || 1;
  return [(event.clientX - box.left) / k, (event.clientY - box.top) / k];
}

function usingTool(): boolean {
  return placingNote !== null || draft !== null || highlighting;
}

mapSurface.addEventListener(
  'pointerdown',
  (event) => {
    if (!scene || normalMap || usingTool() || event.button !== 0) return;
    const index = pinAt(placedPins(), mapPoint(event), settings.pinScale);
    if (index < 0) return;
    map.dragPan.disable();
    dragging = index;
    mapSurface.setPointerCapture(event.pointerId);
    mapSurface.style.cursor = '';
    frame.classList.add('dragging');
    pinGhost.style.background = pins[index].color;
    moveGhost(event);
    pinGhost.hidden = false;
    scene.pins = placedPins().filter((_, i) => i !== index);
    redraw();
  },
  true,
);

mapSurface.addEventListener('pointermove', (event) => {
  if (dragging >= 0) {
    moveGhost(event);
    return;
  }
  const overPin = scene && !normalMap && !usingTool() && pinAt(placedPins(), mapPoint(event), settings.pinScale) >= 0;
  mapSurface.style.cursor = overPin ? 'pointer' : '';
});

function endDrag(event: PointerEvent, keep: boolean): void {
  if (dragging < 0) return;
  const pin = pins[dragging];
  dragging = -1;
  pinGhost.hidden = true;
  frame.classList.remove('dragging');
  if (!locked) map.dragPan.enable();
  if (keep && pin) pin.lngLat = lngLatAt(mapPoint(event));
  refreshPins();
}

mapSurface.addEventListener('pointerup', (event) => endDrag(event, true));
mapSurface.addEventListener('pointercancel', (event) => endDrag(event, false));

const lockButton = document.querySelector<HTMLButtonElement>('#lock-button')!;
const recenterButton = document.querySelector<HTMLButtonElement>('#recenter-button')!;
const SHACKLE_OPEN = 'M8 10.5V7.5a4 4 0 0 1 7.8-1.2';
const SHACKLE_SHUT = 'M8 10.5V7.5a4 4 0 0 1 8 0v3';

function setLocked(on: boolean): void {
  locked = on;
  for (const handler of [map.dragPan, map.scrollZoom, map.touchZoomRotate, map.boxZoom, map.keyboard]) {
    if (on) handler.disable();
    else handler.enable();
  }
  updateCursor();
  frame.classList.toggle('locked', on);
  const label = on ? 'Unlock the map' : 'Lock the map';
  lockButton.setAttribute('aria-pressed', String(on));
  lockButton.setAttribute('aria-label', label);
  lockButton.title = `${label} (L)`;
  lockButton.querySelector('.shackle')!.setAttribute('d', on ? SHACKLE_SHUT : SHACKLE_OPEN);
}

function showRecenter(): void {
  const p = map.project(home);
  const box = map.getContainer();
  recenterButton.disabled = Math.hypot(p.x - box.clientWidth / 2, p.y - box.clientHeight / 2) < 2;
}

lockButton.addEventListener('click', () => setLocked(!locked));
recenterButton.addEventListener('click', () => map.easeTo({ center: home, duration: 600 }));
map.on('moveend', showRecenter);
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() !== 'l' || event.ctrlKey || event.metaKey || event.altKey) return;
  if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
  setLocked(!locked);
});

const CROSS =
  '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">' +
  '<path d="M4.6 4.2 C7.8 7.6 11.4 11.6 15.6 15.8"/><path d="M15.9 4.4 C12.2 7.9 8.6 11.9 4.3 15.5"/></svg>';

function removeButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'remove';
  button.innerHTML = CROSS;
  button.title = 'Remove';
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

function refreshPins(): void {
  renderPinList();
  showSummaries();
  if (!scene) return;
  scene.pins = placedPins();
  redraw();
}

function renderPinList(): void {
  pinList.replaceChildren(
    ...pins.map((pin, i) => {
      const note = document.createElement('span');
      note.textContent = pin.note || '(no note)';
      note.title = note.textContent;
      const color = document.createElement('input');
      color.type = 'color';
      color.value = pin.color;
      color.title = 'Pin colour';
      color.setAttribute('aria-label', `Colour of ${note.textContent}`);
      color.addEventListener('input', () => {
        pin.color = color.value;
        picker.refresh();
        if (!scene) return;
        scene.pins = placedPins();
        redrawSoon();
      });
      const shape = document.createElement('select');
      shape.setAttribute('aria-label', `Shape of ${note.textContent}`);
      iconOptions(shape, pin.icon);
      shape.addEventListener('change', () => {
        pin.icon = shape.value as PinIcon;
        refreshPins();
      });
      const picker = iconPicker(shape, () => pin.color);
      const remove = removeButton(`Remove ${note.textContent}`, () => {
        pins.splice(i, 1);
        refreshPins();
      });
      const item = document.createElement('li');
      item.append(color, picker.element, note, remove);
      return item;
    }),
  );
}

pinForm.addEventListener('submit', (event) => {
  event.preventDefault();
  finishRoute();
  if (highlighting) stopHighlighting(highlightHint());
  if (!scene || normalMap) {
    pinStatus.textContent = 'Sketch the map first, then add pins to it.';
    return;
  }
  placingNote = pinNote.value.trim();
  updateCursor();
  pinStatus.textContent = 'Now click the map where the pin goes. Esc cancels.';
});

map.on('click', (event) => {
  if (!scene || normalMap) return;
  const point: [number, number] = [event.point.x, event.point.y];
  if (draft) {
    draft.points.push(lngLatAt(point));
    const count = draft.points.length;
    routeStatus.textContent = `${count} point${count === 1 ? '' : 's'}. Keep clicking, then press Finish route.`;
    refreshRoutes();
    return;
  }
  if (highlighting) {
    if (stale) {
      highlightStatus.textContent = 'Wait for the sketch to catch up, then click again.';
      return;
    }
    if (buildingAt(scene, point) < 0) {
      highlightStatus.textContent = `No ${highlightWord()} there. Try clicking right inside one.`;
      return;
    }
    highlights.push({ lngLat: lngLatAt(point), color: highlightColor.value });
    stopHighlighting(highlightHint());
    refreshHighlights();
    return;
  }
  if (placingNote === null) return;
  const lngLat = lngLatAt(point);
  pins.push({ lngLat, note: placingNote, color: pinColor.value, icon: pinIcon.value as PinIcon });
  pinNote.value = '';
  stopPlacing(PIN_HINT);
  refreshPins();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (placingNote !== null) stopPlacing(PIN_HINT);
  if (highlighting) stopHighlighting(highlightHint());
  cancelRoute();
});

const AREA_MIN_ZOOM = 13;
const SEARCH_MAX_ZOOM = 17;
const CLOSE_UP_ZOOM = 16;
let lastPlace: Place | null = null;

function flyTo(center: [number, number], zoom: number): void {
  setNormalMap(false);
  fresh = true;
  loading.hidden = false;
  const here = map.getCenter();
  const same = Math.abs(here.lng - center[0]) < 1e-6 && Math.abs(here.lat - center[1]) < 1e-6;
  home = center;
  if (same && Math.abs(map.getZoom() - zoom) < 0.01) {
    showRecenter();
    sketchWhenReady();
    return;
  }
  map.flyTo({ center, zoom, duration: 1500 });
}

function setMode(country: boolean): void {
  if (country === countryMode) return;
  countryMode = country;
  scene = null;
  if (!country) {
    focusCountry = null;
    focusCapital = null;
  }
  if (country) {
    map.setMinZoom(COUNTRY_MIN_ZOOM);
    map.setMaxZoom(COUNTRY_MAX_ZOOM);
  } else {
    map.setMaxZoom(MAX_ZOOM);
    map.setMinZoom(MIN_ZOOM);
  }
  const projection = () => map.setProjection({ type: country ? 'globe' : 'mercator' });
  if (map.isStyleLoaded()) projection();
  else map.once('load', projection);
  if (!highlighting) {
    highlightButton.textContent = `Highlight a ${highlightWord()}`;
    highlightStatus.textContent = highlightHint();
  }
  closeUpButton.textContent = country ? 'Capital close up' : 'Close up';
}

function frameArea(place: Place): void {
  if (countryMode) {
    const { clientWidth: width, clientHeight: height } = map.getContainer();
    const title = settings.poster && titleInput.value.trim()
      ? { title: titleInput.value.trim(), layout: settings.titleLayout, font: settings.titleFont, border: settings.border }
      : null;
    const { map: area } = posterLayout(width, height, settings.border, title);
    const room = 24;
    const padding = {
      top: area.y0 + room,
      bottom: height - area.y1 + room,
      left: area.x0 + room,
      right: width - area.x1 + room,
    };
    const camera = map.cameraForBounds(place.bounds, { padding });
    const zoom = Math.min(COUNTRY_MAX_ZOOM, Math.max(COUNTRY_MIN_ZOOM, camera?.zoom ?? 5));
    const center = camera?.center ? (LngLat.convert(camera.center).toArray() as [number, number]) : place.center;
    flyTo(center, zoom);
    return;
  }
  const fit = map.cameraForBounds(place.bounds, { padding: 20 })?.zoom ?? CLOSE_UP_ZOOM;
  flyTo(place.center, Math.min(SEARCH_MAX_ZOOM, Math.max(AREA_MIN_ZOOM, fit)));
}

function setPlace(place: Place): void {
  placeName = place.name;
  titleInput.value = place.name;
  showSummaries();
  lastPlace = place;
  framing.hidden = false;
  start.hidden = true;
}

async function enterCountry(country: Country): Promise<void> {
  loading.hidden = false;
  await loadCountryData();
  const place = countryPlace(country);
  setPlace(place);
  setMode(true);
  focusCountry = country.names[0];
  focusCapital = country.capital;
  frameArea(place);
}

async function goTo(place: Place): Promise<void> {
  if (place.country !== undefined) {
    const country = await findCountry(place.country);
    if (country) {
      await enterCountry(country);
      return;
    }
  }
  setMode(false);
  setPlace(place);
  frameArea(place);
}

fitAreaButton.addEventListener('click', () => lastPlace && frameArea(lastPlace));
closeUpButton.addEventListener('click', () => {
  if (!lastPlace) return;
  if (!countryMode) {
    flyTo(lastPlace.center, CLOSE_UP_ZOOM);
    return;
  }
  const capital = focusCapital;
  setMode(false);
  if (!capital) {
    flyTo(lastPlace.center, CLOSE_UP_ZOOM);
    return;
  }
  const [name, lng, lat] = capital;
  setPlace({ name, label: name, center: [lng, lat], bounds: [[lng - 0.05, lat - 0.05], [lng + 0.05, lat + 0.05]] });
  flyTo([lng, lat], CLOSE_UP_ZOOM);
});

function showResults(places: Place[]): void {
  searchResults.replaceChildren(
    ...places.slice(1).map((place) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = place.label;
      button.title = place.label;
      button.addEventListener('click', () => {
        searchResults.replaceChildren();
        searchStatus.textContent = place.name;
        goTo(place);
      });
      const item = document.createElement('li');
      item.append(button);
      return item;
    }),
  );
}

const SUGGEST_DELAY = 200;
const MAX_SUGGESTIONS = 6;
let suggestTimer = 0;
let suggestRequest: AbortController | null = null;
let suggestions: Place[] = [];
let activeSuggestion = -1;

function hideSuggestions(): void {
  clearTimeout(suggestTimer);
  suggestRequest?.abort();
  suggestions = [];
  activeSuggestion = -1;
  suggestionList.replaceChildren();
  suggestionList.hidden = true;
  searchInput.setAttribute('aria-expanded', 'false');
}

function pickSuggestion(place: Place): void {
  hideSuggestions();
  if (narrow.matches) searchInput.blur();
  searchInput.value = place.name;
  searchResults.replaceChildren();
  searchStatus.textContent = place.label;
  goTo(place);
}

function showSuggestions(): void {
  suggestionList.replaceChildren(
    ...suggestions.map((place, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = place.label;
      button.title = place.label;
      button.className = i === activeSuggestion ? 'active' : '';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(i === activeSuggestion));
      button.addEventListener('mousedown', (event) => event.preventDefault());
      button.addEventListener('click', () => pickSuggestion(place));
      const item = document.createElement('li');
      item.append(button);
      return item;
    }),
  );
  suggestionList.hidden = suggestions.length === 0;
  searchInput.setAttribute('aria-expanded', String(suggestions.length > 0));
}

searchInput.addEventListener('input', () => {
  clearTimeout(suggestTimer);
  suggestRequest?.abort();
  const query = searchInput.value;
  if (query.trim().length < 2) {
    hideSuggestions();
    return;
  }
  let local: Place[] = [];
  Promise.all([matchCountries(query), matchCities(query)]).then(([countries, cities]) => {
    if (searchInput.value !== query) return;
    const nearby = [...countries, ...cities].slice(0, MAX_SUGGESTIONS);
    local = nearby;
    suggestions = nearby;
    activeSuggestion = -1;
    showSuggestions();
  });
  if (query.trim().length < 3) return;
  suggestTimer = window.setTimeout(async () => {
    const request = new AbortController();
    suggestRequest = request;
    try {
      const places = await suggestPlaces(query, request.signal);
      if (request.signal.aborted || searchInput.value !== query) return;
      const base = local.length ? local : suggestions;
      const extra = places.filter((p) => !base.some((c) => samePlace(c, p)));
      const merged = [...base, ...extra].slice(0, MAX_SUGGESTIONS);
      const active = suggestions[activeSuggestion];
      suggestions = merged;
      activeSuggestion = active ? merged.indexOf(active) : -1;
      showSuggestions();
    } catch {
      return;
    }
  }, SUGGEST_DELAY);
});

searchInput.addEventListener(
  'focus',
  () => {
    void loadCities();
    void loadCountries();
  },
  { once: true },
);

searchInput.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    hideSuggestions();
    return;
  }
  if (!suggestions.length) return;
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    activeSuggestion = (activeSuggestion + step + suggestions.length + 1) % (suggestions.length + 1);
    if (activeSuggestion === suggestions.length) activeSuggestion = -1;
    showSuggestions();
  } else if (event.key === 'Enter' && activeSuggestion >= 0) {
    event.preventDefault();
    pickSuggestion(suggestions[activeSuggestion]);
  }
});

searchInput.addEventListener('blur', hideSuggestions);

searchForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  hideSuggestions();
  if (narrow.matches) searchInput.blur();
  const query = searchInput.value;
  if (!query.trim()) return;
  searchStatus.textContent = 'Searching...';
  searchResults.replaceChildren();
  openStep('place');
  const country = await findCountry(query);
  if (country) {
    if (searchInput.value !== query) return;
    searchStatus.textContent = country.names[0];
    await enterCountry(country);
    return;
  }
  try {
    const places = await searchPlaces(query);
    if (searchInput.value !== query) return;
    if (!places.length) {
      searchStatus.textContent = 'No places found.';
      return;
    }
    searchStatus.textContent = places.length > 1 ? `${places[0].name}. Not it? Try one of these:` : places[0].name;
    showResults(places);
    goTo(places[0]);
  } catch {
    searchStatus.textContent = 'Search failed. Try again in a moment.';
  }
});

const sizeChoices = phone ? SIZES.filter((s) => (s.unit === 'px' ? s.height > s.width : s.id !== 'square')) : SIZES;
const dpiChoices = phone ? DPI_OPTIONS.filter((d) => d <= PHONE_DPI) : DPI_OPTIONS;

for (const size of sizeChoices) {
  let group = [...sizeSelect.querySelectorAll('optgroup')].find((g) => g.label === size.group);
  if (!group) {
    group = document.createElement('optgroup');
    group.label = size.group;
    sizeSelect.append(group);
  }
  group.append(new Option(`${size.label}`, size.id));
}
for (const dpi of dpiChoices) dpiSelect.add(new Option(`${dpi} DPI`, String(dpi)));
sizeSelect.value = phone ? PHONE_SIZE : DEFAULT_SIZE;
dpiSelect.value = String(phone ? PHONE_DPI : DEFAULT_DPI);

function shapeIcon(width: number, height: number): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('shape-icon');
  const k = 20 / Math.max(width, height);
  const w = Math.max(6, width * k);
  const h = Math.max(6, height * k);
  const r = document.createElementNS(ns, 'rect');
  for (const [key, v] of Object.entries({ x: 12 - w / 2, y: 12 - h / 2, width: w, height: h, rx: 1.5 })) r.setAttribute(key, String(v));
  svg.append(r);
  return svg;
}

const sizePicker = dropdown(sizeSelect, () =>
  sizeChoices.map((size) => ({
    value: size.id,
    label: size.label,
    note: size.id === CUSTOM_SIZE ? 'Type your own width and height' : `${size.group} · ${size.width} × ${size.height} ${size.unit}`,
    icon: () => shapeIcon(size.width, size.height),
  })),
);

const orientationPicker = dropdown(orientationSelect, () => [
  { value: 'portrait', label: 'Portrait', note: 'Taller than wide', icon: () => shapeIcon(3, 4) },
  { value: 'landscape', label: 'Landscape', note: 'Wider than tall', icon: () => shapeIcon(4, 3) },
]);

function customValues(): CustomSize {
  return { width: Number(customWidth.value), height: Number(customHeight.value), unit: customUnit.value === 'in' ? 'in' : 'mm' };
}

function setCustom(custom: CustomSize): void {
  customUnit.value = custom.unit;
  const [min, max] = CUSTOM_LIMITS[custom.unit];
  for (const input of [customWidth, customHeight]) {
    input.min = String(min);
    input.max = String(max);
    input.step = custom.unit === 'in' ? '0.1' : '1';
  }
  const size = customSize(custom);
  customWidth.value = String(size.width);
  customHeight.value = String(size.height);
}

setCustom({ width: 200, height: 280, unit: 'mm' });
orientationSelect.value = naturalOrientation(baseSize());
orientationPicker.refresh();

function baseSize() {
  return SIZES.find((s) => s.id === sizeSelect.value) ?? SIZES[0];
}

function trimSize() {
  const base = baseSize();
  if (base.id === CUSTOM_SIZE) return customSize(customValues());
  return oriented(base, orientationSelect.value as Orientation);
}

function currentSize() {
  const size = trimSize();
  return bleedToggle.checked ? withBleed(size) : size;
}

function bleedPart(): number {
  return bleedToggle.checked ? bleedShare(currentSize()) : 0;
}

function showSizeControls(): void {
  const base = baseSize();
  customRow.hidden = base.id !== CUSTOM_SIZE;
  orientationPicker.element.hidden = base.id === CUSTOM_SIZE || base.width === base.height;
  bleedRow.hidden = base.unit === 'px' && base.id !== CUSTOM_SIZE;
}

function outputPixels() {
  return pixelSize(currentSize(), Number(dpiSelect.value));
}

const narrow = window.matchMedia('(max-width: 900px) and (orientation: portrait)');
const short = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
const MIN_LAYOUT = 700;

function fitPreview(): boolean {
  const before = `${pickerBox.style.width} ${pickerBox.style.height}`;
  const oldWidth = pickerBox.style.width ? pickerBox.clientWidth : 0;
  const { width, height } = outputPixels();
  const side = narrow.matches || short.matches ? 14 : 40;
  const top = narrow.matches ? 52 : short.matches ? 12 : 32;
  const bottom = narrow.matches ? 52 : short.matches ? 12 : 96;
  const roomW = frame.clientWidth - side * 2;
  const roomH = frame.clientHeight - top - bottom;
  if (roomW < 40 || roomH < 40) return false;
  const shown = Math.min(roomW / width, roomH / height);
  const drawn = Math.max(shown, MIN_LAYOUT / Math.max(width, height));
  const layoutW = Math.floor(width * drawn);
  const layoutH = Math.floor(height * drawn);
  const shrink = shown / drawn;
  const w = Math.round(layoutW * shrink);
  const h = Math.round(layoutH * shrink);
  for (const el of [pickerBox, paper]) {
    el.style.width = `${layoutW}px`;
    el.style.height = `${layoutH}px`;
  }
  const y = Math.round(top + Math.max(0, roomH - h) / 2);
  frame.parentElement!.style.setProperty('--paper-scale', String(shrink));
  frame.parentElement!.style.setProperty('--paper-top', `${y}px`);
  frame.parentElement!.style.setProperty('--paper-bottom', `${y + h}px`);
  frame.parentElement!.style.setProperty('--paper-right', `${Math.floor((frame.clientWidth - w) / 2)}px`);
  const changed = before !== `${pickerBox.style.width} ${pickerBox.style.height}`;
  if (changed) {
    map.resize();
    if (oldWidth > 0 && layoutW !== oldWidth) map.setZoom(map.getZoom() + Math.log2(layoutW / oldWidth));
  }
  return changed;
}

function showOutput(): void {
  const { width, height } = outputPixels();
  const size = currentSize();
  dpiSelect.hidden = size.unit === 'px';
  showSizeControls();
  pixelsNote.textContent = `${width} × ${height} px`;
  setSummary('poster', size.unit === 'px' ? size.label : `${size.label}, ${dpiSelect.value} DPI`);
  showSheetInfo();
}

function reshape(): void {
  scene = null;
  showOutput();
  fitPreview();
  if (!normalMap && map.isStyleLoaded()) sketchWhenReady();
}

let shownUnit = baseSize().unit;
sizeSelect.addEventListener('change', () => {
  const base = baseSize();
  if (base.unit === 'px' || shownUnit === 'px') {
    orientationSelect.value = naturalOrientation(base);
    orientationPicker.refresh();
  }
  shownUnit = base.unit;
  reshape();
});
orientationSelect.addEventListener('change', reshape);
bleedToggle.addEventListener('change', reshape);
dpiSelect.addEventListener('change', showOutput);

let customTimer = 0;
const customChanged = () => {
  clearTimeout(customTimer);
  customTimer = window.setTimeout(() => {
    setCustom(customValues());
    reshape();
  }, 600);
};
customWidth.addEventListener('input', customChanged);
customHeight.addEventListener('input', customChanged);
customUnit.addEventListener('change', () => {
  const factor = customUnit.value === 'in' ? 1 / 25.4 : 25.4;
  const round = (v: number) => (customUnit.value === 'in' ? Math.round(v * factor * 10) / 10 : Math.round(v * factor));
  setCustom({ width: round(Number(customWidth.value)), height: round(Number(customHeight.value)), unit: customValues().unit });
  reshape();
});
new ResizeObserver(() => fitPreview()).observe(frame);

const frameActions = document.querySelector<HTMLDivElement>('.frame-actions')!;
const statusBar = document.querySelector<HTMLDivElement>('.status-bar')!;
function placeZoomLevel(): void {
  if (narrow.matches) statusBar.prepend(zoomLevel);
  else frameActions.prepend(zoomLevel);
}
narrow.addEventListener('change', placeZoomLevel);
placeZoomLevel();

const sheetInfo = document.querySelector<HTMLSpanElement>('#sheet-info')!;

function showSheetInfo(): void {
  const { lng, lat } = map.getCenter();
  const { width, height } = outputPixels();
  sheetInfo.textContent = `${formatCoordinates([lng, lat]).replace(/\s+(?=\d)/, ', ')}  ·  ${currentSize().label}  ·  ${width} × ${height} px`;
}

map.on('moveend', showSheetInfo);
showOutput();
fitPreview();

const readyDialog = document.querySelector<HTMLDialogElement>('#ready-dialog')!;
const readyImage = document.querySelector<HTMLImageElement>('#ready-image')!;
const readyName = document.querySelector<HTMLParagraphElement>('#ready-name')!;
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

document.querySelector('#ready-share')!.addEventListener('click', async () => {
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

document.querySelector('#ready-download')!.addEventListener('click', () => {
  if (readyFile) download(readyFile, readyFile.name);
  readyDialog.close();
});

readyDialog.querySelector('.dialog-close')!.addEventListener('click', () => readyDialog.close());
readyDialog.addEventListener('click', (event) => {
  if (event.target === readyDialog) readyDialog.close();
});
readyDialog.addEventListener('close', () => {
  if (readyImage.src) URL.revokeObjectURL(readyImage.src);
  readyImage.removeAttribute('src');
  readyFile = null;
});

const thanks = document.querySelector<HTMLDialogElement>('#thanks')!;
const THANKS_SEEN = 'roughmaps-thanks-seen';
document.querySelector('#thanks-heart')!.append(pinIconSvg('heart', PIN_COLOR));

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

for (const close of thanks.querySelectorAll('.dialog-close, #thanks-later')) {
  close.addEventListener('click', () => thanks.close());
}
document.querySelector('#thanks-coffee')!.addEventListener('click', () => thanks.close());
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && thanks.open) thanks.close();
});

async function exportFile(format: 'png' | 'svg' | 'svgz' | 'pdf' | 'laser'): Promise<void> {
  if (!scene || stale) {
    if (!map.isStyleLoaded()) {
      exportStatus.textContent = 'The map is still loading. Try again in a moment.';
      return;
    }
    if (countryMode) await loadDetails(map);
    const [houses, terrain] = await Promise.all([countryMode ? null : loadHouses(map), terrainFor()]);
    scene = makeScene(houses, terrain);
  }
  if (wantsTerrain() && scene.terrain === undefined) scene.terrain = await loadTerrain(map);
  await ensureLocator(scene);
  const output = outputPixels();
  const buttons = [downloadButton, downloadSvgButton, downloadSvgzButton, downloadPdfButton, downloadLaserButton];
  buttons.forEach((b) => (b.disabled = true));
  exportStatus.textContent = 'Drawing...';
  const started = performance.now();
  try {
    const name = `${slug(placeName)}-${currentStyle().id}`;
    if (format === 'png') {
      const blob = await renderPng(scene, currentStyle(), settings, output);
      deliver(blob, `${name}-${output.width}x${output.height}.png`);
      exportStatus.textContent = `Done in ${seconds(started)} s (${(blob.size / 1e6).toFixed(1)} MB)`;
    } else if (format === 'pdf') {
      const blob = await renderPdf(scene, currentStyle(), settings, currentSize(), output, titleInput.value || placeName, bleedPart());
      deliver(blob, `${name}-${currentSize().id}.pdf`);
      exportStatus.textContent = `Done in ${seconds(started)} s (${(blob.size / 1e6).toFixed(1)} MB)`;
    } else if (format === 'laser') {
      const blob = await renderSvg(scene, currentStyle(), settings, currentSize(), false, true);
      deliver(blob, `${name}-${currentSize().id}-laser.svg`);
      exportStatus.textContent = `Done in ${seconds(started)} s (${(blob.size / 1e6).toFixed(1)} MB)`;
    } else {
      const blob = await renderSvg(scene, currentStyle(), settings, currentSize(), format === 'svgz');
      deliver(blob, `${name}-${currentSize().id}.${format}`);
      exportStatus.textContent = `Done in ${seconds(started)} s (${(blob.size / 1e6).toFixed(1)} MB)`;
    }
    sayThanks();
  } catch (error) {
    exportStatus.textContent = `Export failed: ${(error as Error).message}`;
  } finally {
    buttons.forEach((b) => (b.disabled = false));
  }
}

function seconds(started: number): string {
  return ((performance.now() - started) / 1000).toFixed(1);
}

const downloadOpen = document.querySelector<HTMLButtonElement>('#download-open')!;
const downloadMenu = document.querySelector<HTMLDivElement>('#download-menu')!;

function showDownloadMenu(open: boolean): void {
  downloadMenu.hidden = !open;
  downloadOpen.setAttribute('aria-expanded', String(open));
}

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

for (const [button, kind] of [
  [downloadButton, 'png'],
  [downloadSvgButton, 'svg'],
  [downloadSvgzButton, 'svgz'],
  [downloadPdfButton, 'pdf'],
  [downloadLaserButton, 'laser'],
] as const) {
  button.addEventListener('click', () => {
    showDownloadMenu(false);
    exportFile(kind);
  });
}

function currentConfig(): Config {
  const { lng, lat } = map.getCenter();
  return {
    app: 'roughMaps',
    version: 1,
    place: placeName,
    title: titleInput.value,
    pins: pins.map((pin) => ({ ...pin })),
    routes: routes.map((route) => ({ ...route, points: route.points.map((p) => [...p] as [number, number]) })),
    highlights: highlights.map((h) => ({ ...h, lngLat: [...h.lngLat] as [number, number] })),
    center: [lng, lat],
    zoom: map.getZoom(),
    bearing: Math.round(map.getBearing()),
    style: currentStyle().id,
    ...(currentStyle().tint ? { tint: currentStyle().tint } : {}),
    settings: { ...settings },
    size: sizeSelect.value,
    dpi: Number(dpiSelect.value),
    orientation: orientationSelect.value as Orientation,
    ...(bleedToggle.checked ? { bleed: true } : {}),
    ...(sizeSelect.value === CUSTOM_SIZE ? { custom: customValues() } : {}),
    ...(countryMode ? { country: focusCountry ?? '' } : {}),
  };
}

saveConfigButton.addEventListener('click', () => {
  showDownloadMenu(false);
  const config = currentConfig();
  const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
  download(blob, `${slug(placeName)}-${config.style}.json`);
  exportStatus.textContent = 'Config saved';
});

loadConfigButton.addEventListener('click', () => {
  showDownloadMenu(false);
  configFile.click();
});

function syncControls(): void {
  fillStyleSelect.value = settings.fillStyle;
  areaFills.forEach(({ select, key, showDensity }) => {
    select.value = settings[key];
    showDensity();
  });
  refreshFills();
  terrainSelect.value = settings.terrain;
  terrainPicker.refresh();
  setFont(titleFont, settings.titleFont);
  titleLayout.value = settings.titleLayout;
  setFont(labelFont, settings.labelFont);
  setFont(coordsFont, settings.coordsFont);
  fontPicker.refresh();
  layoutPicker.refresh();
  labelFontPicker.refresh();
  coordsFontPicker.refresh();
  labelLanguage.value = settings.labelLanguage;
  languagePicker.refresh();
  sliders.forEach((slider) => {
    const key = slider.dataset.setting as SliderKey;
    slider.value = String(settings[key]);
    document.querySelector(`[data-value="${key}"]`)!.textContent = String(settings[key]);
    showFill(slider);
  });
  toggles.forEach((toggle) => (toggle.checked = settings[toggle.dataset.setting as Toggle]));
  showDependent();
}

async function applyConfig(config: Config): Promise<void> {
  Object.assign(settings, config.settings);
  styleSelect.value = STYLES.some((s) => s.id === config.style) ? config.style : STYLES[0].id;
  if (config.tint) tintInput.value = config.tint;
  syncControls();
  if (sizeChoices.some((s) => s.id === config.size)) sizeSelect.value = config.size;
  sizePicker.refresh();
  orientationSelect.value = config.orientation ?? naturalOrientation(baseSize());
  shownUnit = baseSize().unit;
  orientationPicker.refresh();
  if (config.custom) setCustom(config.custom);
  bleedToggle.checked = config.bleed === true;
  if (dpiChoices.includes(config.dpi)) dpiSelect.value = String(config.dpi);
  placeName = config.place || 'map';
  titleInput.value = config.title;
  pins = config.pins;
  renderPinList();
  draft = null;
  routes = config.routes;
  highlights = config.highlights;
  renderHighlightList();
  routeUi();
  renderRouteList();
  stopPlacing(PIN_HINT);
  const look = currentStyle();
  terrainFromLook = Boolean(look.terrain) && settings.terrain === look.terrain;
  fontBeforeLook = look.titleFont && settings.titleFont === look.titleFont ? DEFAULT_SETTINGS.titleFont : null;
  showNote();
  showSummaries();
  showOutput();
  fitPreview();
  if (config.country !== undefined) {
    await loadCountryData();
    const country = config.country ? await findCountry(config.country) : null;
    setMode(true);
    focusCountry = country?.names[0] ?? null;
    focusCapital = country?.capital ?? null;
    lastPlace = country ? countryPlace(country) : null;
  } else {
    setMode(false);
  }
  framing.hidden = lastPlace === null;
  home = config.center;
  map.jumpTo({ center: config.center, zoom: config.zoom, bearing: config.bearing, pitch: config.settings.blocks ? config.settings.tilt : 0 });
  showTilt();
  showRotation();
  sketchWhenReady();
}

configFile.addEventListener('change', async () => {
  const file = configFile.files?.[0];
  configFile.value = '';
  if (!file) return;
  try {
    await applyConfig(parseConfig(await file.text()));
    exportStatus.textContent = `Loaded ${placeName}`;
  } catch (error) {
    exportStatus.textContent = (error as Error).message;
  }
});

const rotateSlider = document.querySelector<HTMLInputElement>('#rotate')!;
const rotateValue = document.querySelector<HTMLSpanElement>('#rotate-value')!;
const straightenButton = document.querySelector<HTMLButtonElement>('#straighten')!;
function showRotation(): void {
  const bearing = Math.round(map.getBearing());
  rotateSlider.value = String(bearing);
  rotateValue.textContent = `${bearing}°`;
  straightenButton.disabled = bearing === 0;
}

function rotateTo(bearing: number): void {
  map.jumpTo({ bearing });
  rotateValue.textContent = `${Math.round(bearing)}°`;
  straightenButton.disabled = Math.round(bearing) === 0;
}

rotateSlider.addEventListener('input', () => rotateTo(Number(rotateSlider.value)));
straightenButton.addEventListener('click', () => {
  rotateTo(0);
  showRotation();
});
requestAnimationFrame(showRotation);

sketchingAnimation(loading);

const panel = document.querySelector<HTMLElement>('#panel')!;
setupSteps(showNav);

const navLinks = [...document.querySelectorAll<HTMLButtonElement>('.nav-link')];
const galleryDialog = document.querySelector<HTMLDialogElement>('#gallery-dialog')!;
const galleryList = document.querySelector<HTMLUListElement>('#gallery-list')!;

function showNav(): void {
  const current = galleryDialog.open ? 'gallery' : '';
  for (const link of navLinks) {
    const on = link.dataset.nav === current;
    link.classList.toggle('active', on);
    if (on) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

for (const link of navLinks) {
  link.addEventListener('click', () => {
    const name = link.dataset.nav;
    if (name === 'gallery') {
      if (!galleryList.childElementCount) buildGallery();
      galleryDialog.showModal();
    }
    showNav();
  });
}

for (const dialog of [galleryDialog]) {
  dialog.querySelector('.dialog-close')!.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', showNav);
}

function presetStyle(preset: Preset) {
  const style = STYLES.find((s) => s.id === preset.style) ?? STYLES[0];
  return style.tint ? tinted(style, preset.tint ?? style.tint) : style;
}

function buildGallery(): void {
  galleryList.classList.toggle('tall', phone);
  galleryList.replaceChildren(
    ...PRESETS.map((preset) => {
      const style = presetStyle(preset);
      const button = document.createElement('button');
      button.type = 'button';
      const chip = document.createElement('span');
      chip.className = 'chip photo';
      const picture = document.createElement('img');
      picture.src = `/gallery/${phone ? 'phone/' : ''}${slug(preset.place)}.webp`;
      picture.alt = '';
      picture.width = phone ? 280 : 400;
      picture.height = phone ? 396 : 225;
      picture.loading = 'lazy';
      picture.decoding = 'async';
      picture.addEventListener('error', () => {
        chip.classList.remove('photo');
        chip.innerHTML = styleSwatch(style);
      });
      chip.append(picture);
      const name = document.createElement('b');
      name.textContent = preset.place;
      const look = document.createElement('small');
      look.textContent = style.name;
      button.append(chip, name, look);
      button.addEventListener('click', () => openPreset(preset));
      const item = document.createElement('li');
      item.append(button);
      return item;
    }),
  );
}

async function openPreset(preset: Preset): Promise<void> {
  galleryDialog.close();
  await applyConfig({
    app: 'roughMaps',
    version: 1,
    place: preset.place,
    title: preset.place,
    pins,
    routes,
    highlights,
    ...presetView(preset),
    bearing: preset.bearing ?? 0,
    style: preset.style,
    ...(preset.tint ? { tint: preset.tint } : {}),
    settings: { ...DEFAULT_SETTINGS, roughness: preset.roughness, ...preset.settings },
    size: sizeSelect.value,
    dpi: Number(dpiSelect.value),
    orientation: orientationSelect.value as Orientation,
    custom: customValues(),
    bleed: bleedToggle.checked,
  });
  exportStatus.textContent = `Opened ${preset.place}`;
}

const tryPlaces = document.querySelector<HTMLDivElement>('#try-places')!;
tryPlaces.replaceChildren(
  ...PRESETS.filter((p) => p !== preset)
    .sort(() => Math.random() - 0.5)
    .slice(0, 4)
    .map((p) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'kind';
      button.textContent = p.place;
      button.addEventListener('click', () => openPreset(p));
      return button;
    }),
);

document.querySelector<HTMLButtonElement>('#search-focus')!.addEventListener('click', () => {
  searchInput.focus();
  searchInput.select();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
  if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable="true"]')) return;
  event.preventDefault();
  searchInput.focus();
  searchInput.select();
});

const TEXT_FIELD = 'input[type="search"], input[type="text"]';
panel.addEventListener('focusin', (event) => {
  if ((event.target as HTMLElement).matches(TEXT_FIELD)) document.body.classList.add('typing');
});
panel.addEventListener('focusout', () => {
  window.setTimeout(() => {
    if (!document.activeElement?.matches(TEXT_FIELD)) document.body.classList.remove('typing');
  }, 250);
});
searchInput.addEventListener('focus', () => document.body.classList.add('searching'));
searchInput.addEventListener('blur', () => document.body.classList.remove('searching'));

titleInput.addEventListener('input', showSummaries);
showSummaries();

const undoButton = document.querySelector<HTMLButtonElement>('#undo-button')!;
const redoButton = document.querySelector<HTMLButtonElement>('#redo-button')!;
const MAX_UNDO = 60;
const MERGE_MS = 1000;
type Saved = Config & { tint: string; home: [number, number] };
type Entry = { state: string; label: string };
const changes = { past: [] as Entry[], future: [] as Entry[], current: '', lastLabel: '', lastAt: 0 };
let stepping = false;
const VIEW_KEYS = ['place', 'country', 'center', 'zoom', 'bearing', 'size', 'dpi', 'orientation', 'bleed', 'custom'] as const;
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

const round = (value: number, digits: number) => Number(value.toFixed(digits));

function snapshot(): string {
  const config = currentConfig();
  const state: Saved = {
    ...config,
    center: [round(config.center[0], 6), round(config.center[1], 6)],
    zoom: round(config.zoom, 3),
    tint: tintInput.value,
    home: [round(home[0], 6), round(home[1], 6)],
  };
  return JSON.stringify(state);
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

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
  if (['size', 'dpi', 'orientation', 'bleed', 'custom'].some((k) => !same(a[k as keyof Saved], b[k as keyof Saved]))) return 'Change the paper';
  if (a.bearing !== b.bearing) return 'Rotate the map';
  if (a.zoom !== b.zoom) return 'Zoom the map';
  if (!same(a.center, b.center)) return 'Move the map';
  const keys = (Object.keys(SETTING_NAMES) as (keyof SketchSettings)[]).filter((k) => !same(a.settings[k], b.settings[k]));
  if (keys.length === 1) return `Change ${SETTING_NAMES[keys[0]]}`;
  return keys.length ? 'Change settings' : 'Change';
}

function showHistory(): void {
  const undo = changes.past[changes.past.length - 1];
  const redo = changes.future[changes.future.length - 1];
  undoButton.disabled = !undo;
  redoButton.disabled = !redo;
  undoButton.title = undo ? `Undo: ${undo.label} (Ctrl+Z)` : 'Nothing to undo';
  redoButton.title = redo ? `Redo: ${redo.label} (Ctrl+Shift+Z)` : 'Nothing to redo';
  undoButton.setAttribute('aria-label', undo ? `Undo: ${undo.label}` : 'Undo');
  redoButton.setAttribute('aria-label', redo ? `Redo: ${redo.label}` : 'Redo');
}

function remember(): void {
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

function restoreLight(state: Saved): void {
  Object.assign(settings, state.settings);
  styleSelect.value = state.style;
  tintInput.value = state.tint;
  titleInput.value = state.title;
  pins = state.pins;
  routes = state.routes;
  highlights = state.highlights;
  draft = null;
  syncControls();
  showTilt();
  applyTilt();
  renderPinList();
  renderRouteList();
  renderHighlightList();
  routeUi();
  showNote();
  showSummaries();
  if (scene) {
    scene.title = titleInput.value;
    scene.pins = placedPins();
    scene.routes = placedRoutes();
    scene.profile = routeProfile();
    scene.highlights = placedHighlights();
  }
  const look = currentStyle();
  terrainFromLook = Boolean(look.terrain) && settings.terrain === look.terrain;
}

async function restore(saved: string): Promise<void> {
  const state = JSON.parse(saved) as Saved;
  const before = JSON.parse(changes.current) as Saved;
  changes.current = saved;
  if (VIEW_KEYS.every((key) => same(state[key], before[key]))) {
    restoreLight(state);
    changes.current = snapshot();
    showHistory();
    showTerrain();
    return;
  }
  await applyConfig(state);
  tintInput.value = state.tint;
  home = state.home;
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

setupInstall(document.querySelector<HTMLButtonElement>('#install-button')!);
showDependent();
