import { setSummary } from '../panel';
import { formatCoordinates } from '../poster';
import { dropdown } from '../dropdown';
import {
  SIZES,
  DPI_OPTIONS,
  DEFAULT_SIZE,
  DEFAULT_DPI,
  PHONE_SIZE,
  PHONE_DPI,
  pixelSize,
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
} from '../export';
import { find, frame, map, narrow, paper, phone, pickerBox, state, zoomLevel } from './state';
import { sketchWhenReady } from './redraw';

type Picker = ReturnType<typeof dropdown>;

const sizeSelect = find<HTMLSelectElement>('#size');
const dpiSelect = find<HTMLSelectElement>('#dpi');
const orientationSelect = find<HTMLSelectElement>('#orientation');
const customRow = find<HTMLDivElement>('#custom-row');
const customWidth = find<HTMLInputElement>('#custom-width');
const customHeight = find<HTMLInputElement>('#custom-height');
const customUnit = find<HTMLSelectElement>('#custom-unit');
const bleedToggle = find<HTMLInputElement>('#bleed');
const bleedRow = find<HTMLDivElement>('#bleed-row');
const pixelsNote = find<HTMLParagraphElement>('#pixels');
const frameActions = find<HTMLDivElement>('.frame-actions');
const statusBar = find<HTMLDivElement>('.status-bar');
const sheetInfo = find<HTMLSpanElement>('#sheet-info');

const sizeChoices = phone ? SIZES.filter((size) => (size.unit === 'px' ? size.height > size.width : size.id !== 'square')) : SIZES;
const dpiChoices = phone ? DPI_OPTIONS.filter((dpi) => dpi <= PHONE_DPI) : DPI_OPTIONS;
const shortScreen = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
const MINIMUM_LAYOUT_SIDE = 700;

let sizePicker: Picker;
let orientationPicker: Picker;
let shownUnit: string;
let customTimer = 0;

function shapeIcon(width: number, height: number): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(namespace, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('shape-icon');
  const scale = 20 / Math.max(width, height);
  const boxWidth = Math.max(6, width * scale);
  const boxHeight = Math.max(6, height * scale);
  const rectangle = document.createElementNS(namespace, 'rect');
  const attributes = { x: 12 - boxWidth / 2, y: 12 - boxHeight / 2, width: boxWidth, height: boxHeight, rx: 1.5 };
  for (const [key, value] of Object.entries(attributes)) rectangle.setAttribute(key, String(value));
  svg.append(rectangle);
  return svg;
}

function customValues(): CustomSize {
  return { width: Number(customWidth.value), height: Number(customHeight.value), unit: customUnit.value === 'in' ? 'in' : 'mm' };
}

function setCustom(custom: CustomSize): void {
  customUnit.value = custom.unit;
  const [minimum, maximum] = CUSTOM_LIMITS[custom.unit];
  for (const input of [customWidth, customHeight]) {
    input.min = String(minimum);
    input.max = String(maximum);
    input.step = custom.unit === 'in' ? '0.1' : '1';
  }
  const size = customSize(custom);
  customWidth.value = String(size.width);
  customHeight.value = String(size.height);
}

function baseSize() {
  return SIZES.find((size) => size.id === sizeSelect.value) ?? SIZES[0];
}

function trimSize() {
  const base = baseSize();
  if (base.id === CUSTOM_SIZE) return customSize(customValues());
  return oriented(base, orientationSelect.value as Orientation);
}

export function currentSize() {
  const size = trimSize();
  return bleedToggle.checked ? withBleed(size) : size;
}

export function bleedPart(): number {
  return bleedToggle.checked ? bleedShare(currentSize()) : 0;
}

function showSizeControls(): void {
  const base = baseSize();
  customRow.hidden = base.id !== CUSTOM_SIZE;
  orientationPicker.element.hidden = base.id === CUSTOM_SIZE || base.width === base.height;
  bleedRow.hidden = base.unit === 'px' && base.id !== CUSTOM_SIZE;
}

export function outputPixels() {
  return pixelSize(currentSize(), Number(dpiSelect.value));
}

export function fitPreview(): boolean {
  const before = `${pickerBox.style.width} ${pickerBox.style.height}`;
  const oldWidth = pickerBox.style.width ? pickerBox.clientWidth : 0;
  const { width, height } = outputPixels();
  const side = narrow.matches || shortScreen.matches ? 14 : 40;
  const top = narrow.matches ? 52 : shortScreen.matches ? 12 : 32;
  const bottom = narrow.matches ? 52 : shortScreen.matches ? 12 : 96;
  const roomWidth = frame.clientWidth - side * 2;
  const roomHeight = frame.clientHeight - top - bottom;
  if (roomWidth < 40 || roomHeight < 40) return false;
  const shownScale = Math.min(roomWidth / width, roomHeight / height);
  const layoutScale = Math.max(shownScale, MINIMUM_LAYOUT_SIDE / Math.max(width, height));
  const layoutWidth = Math.floor(width * layoutScale);
  const layoutHeight = Math.floor(height * layoutScale);
  const shrink = shownScale / layoutScale;
  const shownWidth = Math.round(layoutWidth * shrink);
  const shownHeight = Math.round(layoutHeight * shrink);
  for (const box of [pickerBox, paper]) {
    box.style.width = `${layoutWidth}px`;
    box.style.height = `${layoutHeight}px`;
  }
  const paperTop = Math.round(top + Math.max(0, roomHeight - shownHeight) / 2);
  const stage = frame.parentElement!.style;
  stage.setProperty('--paper-scale', String(shrink));
  stage.setProperty('--paper-top', `${paperTop}px`);
  stage.setProperty('--paper-bottom', `${paperTop + shownHeight}px`);
  stage.setProperty('--paper-right', `${Math.floor((frame.clientWidth - shownWidth) / 2)}px`);
  const changed = before !== `${pickerBox.style.width} ${pickerBox.style.height}`;
  if (changed) {
    map.resize();
    if (oldWidth > 0 && layoutWidth !== oldWidth) map.setZoom(map.getZoom() + Math.log2(layoutWidth / oldWidth));
  }
  return changed;
}

function showSheetInfo(): void {
  const { lng: longitude, lat: latitude } = map.getCenter();
  const { width, height } = outputPixels();
  sheetInfo.textContent = `${formatCoordinates([longitude, latitude]).replace(/\s+(?=\d)/, ', ')}  ·  ${currentSize().label}  ·  ${width} × ${height} px`;
}

export function showOutput(): void {
  const { width, height } = outputPixels();
  const size = currentSize();
  dpiSelect.hidden = size.unit === 'px';
  showSizeControls();
  pixelsNote.textContent = `${width} × ${height} px`;
  setSummary('poster', size.unit === 'px' ? size.label : `${size.label}, ${dpiSelect.value} DPI`);
  showSheetInfo();
}

function reshape(): void {
  state.scene = null;
  showOutput();
  fitPreview();
  if (!state.normalMap && map.isStyleLoaded()) sketchWhenReady();
}

function placeZoomLevel(): void {
  if (narrow.matches) statusBar.prepend(zoomLevel);
  else frameActions.prepend(zoomLevel);
}

export function paperConfig(full = false) {
  return {
    size: sizeSelect.value,
    dpi: Number(dpiSelect.value),
    orientation: orientationSelect.value as Orientation,
    ...(full || bleedToggle.checked ? { bleed: bleedToggle.checked } : {}),
    ...(full || sizeSelect.value === CUSTOM_SIZE ? { custom: customValues() } : {}),
  };
}

export function applyPaper(config: Config): void {
  if (sizeChoices.some((size) => size.id === config.size)) sizeSelect.value = config.size;
  sizePicker.refresh();
  orientationSelect.value = config.orientation ?? naturalOrientation(baseSize());
  shownUnit = baseSize().unit;
  orientationPicker.refresh();
  if (config.custom) setCustom(config.custom);
  bleedToggle.checked = config.bleed === true;
  if (dpiChoices.includes(config.dpi)) dpiSelect.value = String(config.dpi);
}

export function setupPaper(): void {
  for (const size of sizeChoices) {
    let group = [...sizeSelect.querySelectorAll('optgroup')].find((optgroup) => optgroup.label === size.group);
    if (!group) {
      group = document.createElement('optgroup');
      group.label = size.group;
      sizeSelect.append(group);
    }
    group.append(new Option(size.label, size.id));
  }
  for (const dpi of dpiChoices) dpiSelect.add(new Option(`${dpi} DPI`, String(dpi)));
  sizeSelect.value = phone ? PHONE_SIZE : DEFAULT_SIZE;
  dpiSelect.value = String(phone ? PHONE_DPI : DEFAULT_DPI);

  sizePicker = dropdown(sizeSelect, () =>
    sizeChoices.map((size) => ({
      value: size.id,
      label: size.label,
      note: size.id === CUSTOM_SIZE ? 'Type your own width and height' : `${size.group} · ${size.width} × ${size.height} ${size.unit}`,
      icon: () => shapeIcon(size.width, size.height),
    })),
  );
  orientationPicker = dropdown(orientationSelect, () => [
    { value: 'portrait', label: 'Portrait', note: 'Taller than wide', icon: () => shapeIcon(3, 4) },
    { value: 'landscape', label: 'Landscape', note: 'Wider than tall', icon: () => shapeIcon(4, 3) },
  ]);

  setCustom({ width: 200, height: 280, unit: 'mm' });
  orientationSelect.value = naturalOrientation(baseSize());
  orientationPicker.refresh();

  shownUnit = baseSize().unit;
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
    const round = (value: number) => (customUnit.value === 'in' ? Math.round(value * factor * 10) / 10 : Math.round(value * factor));
    setCustom({ width: round(Number(customWidth.value)), height: round(Number(customHeight.value)), unit: customValues().unit });
    reshape();
  });
  new ResizeObserver(() => fitPreview()).observe(frame);

  narrow.addEventListener('change', placeZoomLevel);
  placeZoomLevel();

  map.on('moveend', showSheetInfo);
  showOutput();
  fitPreview();
}
