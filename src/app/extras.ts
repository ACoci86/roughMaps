import { buildingAt, type Scene } from '../sketch';
import { PIN_COLOR, PIN_ICONS, pinAt, pinIconSvg, type Pin, type PinIcon } from '../pins';
import { ROUTE_COLOR, type Route } from '../routes';
import { sampleHeights } from '../terrain';
import { densify, distances, type Profile } from '../profile';
import { gpxImportMessage, parseGpx, tripBounds, type GpxTrip } from '../gpx';
import { parseKml, unzipKml } from '../kml';
import { kilometreMarks } from '../kilometres';
import { signAt } from '../signs';
import { formatHeight } from '../labels';
import { dropdown } from '../dropdown';
import { boundsOf } from '../shapes';
import { openStep } from '../panel';
import { HIGHLIGHT_COLOR, type Config } from '../export';
import { shownName, spotIn, type Country } from '../countries';
import { find, frame, kindNow, map, pickerBox, settings, state, type Highlight } from './state';
import { longitudeLatitudeAt, project } from './points';
import { openAdded, revealAdded, showAdded, type Added } from './added';
import { colourDots } from './colours';
import { closeSignMenu, hideSign, openSignMenu, placedHidden, setupHiding, showHidden } from './hiding';
import { redraw, redrawSoon, showSketch } from './redraw';
import { showDependent } from './look';
import { frameTrip, removeOutline } from './place';

type Tool = 'pin' | 'route' | 'highlight' | 'hide';

const pinForm = find<HTMLFormElement>('#pin-form');
const pinNote = find<HTMLInputElement>('#pin-note');
const pinColor = find<HTMLInputElement>('#pin-color');
const pinIcon = find<HTMLSelectElement>('#pin-icon');
const pinButton = find<HTMLButtonElement>('#pin-button');
const pinGhost = find<HTMLDivElement>('#pin-ghost');
const routeColor = find<HTMLInputElement>('#route-color');
const routeButton = find<HTMLButtonElement>('#route-button');
const routeDone = find<HTMLButtonElement>('#route-done');
const gpxButton = find<HTMLButtonElement>('#gpx-button');
const gpxFile = find<HTMLInputElement>('#gpx-file');
const highlightColor = find<HTMLInputElement>('#highlight-color');
const highlightButton = find<HTMLButtonElement>('#highlight-button');
const highlightName = find('#highlight-name');
const highlightNote = find('#highlight-note');
const highlightPicture = find<HTMLImageElement>('#highlight-picture');
const worldColor = find<HTMLInputElement>('#world-color');
const worldNote = find<HTMLParagraphElement>('#world-note');
const hideButton = find<HTMLButtonElement>('#hide-button');
const hideLabel = find('#hide-button span');
const visitedPart = find<HTMLDivElement>('#visited-part');
const visitedCount = find('#visited-count');
const visitedList = find<HTMLUListElement>('#visited-list');
const addedList = find<HTMLUListElement>('#added-list');
const nothingAdded = find<HTMLParagraphElement>('#nothing-added');
const hideStatus = find<HTMLParagraphElement>('#hide-status');
const addStatus = find<HTMLParagraphElement>('#add-status');
const toolBox = find<HTMLDivElement>('#tool');
const toolBar = find<HTMLDivElement>('#tool-bar');
const toolWords = find('#tool-hint');
const toolCancel = find<HTMLButtonElement>('#tool-cancel');
const toolParts = [...toolBox.querySelectorAll<HTMLElement>('[data-tool]')];
const toolButtons: [Tool, HTMLButtonElement][] = [
  ['pin', pinButton],
  ['route', routeButton],
  ['highlight', highlightButton],
];
const HIDE_HINT = hideStatus.textContent ?? '';
const WORLD_HIDE_HINT = 'Here a click colours a country. To hide names, press the button first.';
const SMALL_COUNTRY = 14;
const ZIP_START = 'PK';
const CLICK_REACH = 4;

type Heights = { at: number[]; ele: number[] };
const sampled = new WeakMap<Route, Heights | 'pending' | null>();

let tool: Tool | null = null;
let draft: Route | null = null;
let draggedPin = -1;
let dragStart: [number, number] = [0, 0];

function iconOptions(select: HTMLSelectElement, value: PinIcon): void {
  for (const icon of PIN_ICONS) select.add(new Option(icon.label, icon.id));
  select.value = value;
}

function iconPicker(select: HTMLSelectElement, color: () => string) {
  return dropdown(select, () =>
    PIN_ICONS.map((icon) => ({ value: icon.id, label: icon.label, icon: () => pinIconSvg(icon.id, color()) })),
  );
}

function placedPins() {
  return state.pins.map((pin) => ({ point: project(pin.lngLat), note: pin.note, color: pin.color, icon: pin.icon }));
}

function placedRoutes() {
  return [...state.routes, ...(draft ? [draft] : [])].map((route) => {
    const points = route.points.map(project);
    return { color: route.color, points, marks: kilometreMarks(route.points, points) };
  });
}

export const onWorld = () => kindNow() === 'visited';

const shownHighlights = () => state.highlights.filter((highlight) => state.countryMode || !highlight.name);

function placedOutline() {
  if (state.countryMode || !state.outline) return undefined;
  const { clientWidth: width, clientHeight: height } = pickerBox;
  const rings = state.outline.rings.map((ring) => ({ points: ring.map(project), closed: true }));
  const [left, top, right, bottom] = boundsOf(rings.flatMap(({ points }) => points));
  return left < width && right > 0 && top < height && bottom > 0 ? rings : undefined;
}

function placedHighlights() {
  return shownHighlights().map((highlight) => ({ point: project(highlight.lngLat), color: highlight.color }));
}

function routeProfile(): Profile | null {
  const longest = state.routes
    .map((route) => ({ route, length: distances(route.points).at(-1) ?? 0 }))
    .sort((first, second) => second.length - first.length)[0];
  if (!longest || longest.length <= 0) return null;
  const { route } = longest;
  if (route.ele && route.ele.length === route.points.length) return { at: distances(route.points), ele: route.ele, color: route.color };
  const known = sampled.get(route);
  if (known && known !== 'pending') return { ...known, color: route.color };
  if (known === undefined) {
    sampled.set(route, 'pending');
    const dense = densify(route.points);
    sampleHeights(dense).then((heights) => {
      sampled.set(route, heights ? { at: distances(dense), ele: heights } : null);
      if (!state.scene || !heights) return;
      state.scene.profile = routeProfile();
      redraw();
    });
  }
  return null;
}

export function placeExtras(target: Scene): void {
  target.pins = placedPins();
  target.routes = placedRoutes();
  target.profile = routeProfile();
  target.highlights = placedHighlights();
  target.hidden = placedHidden();
  target.outline = placedOutline();
}

export function updateCursor(): void {
  frame.classList.toggle('placing', tool !== null);
  if (tool || state.locked) map.doubleClickZoom.disable();
  else map.doubleClickZoom.enable();
}

const highlightWord = () => (state.countryMode ? 'country' : 'building');

export function showAddStatus(text = ''): void {
  if (tool && text) toolWords.textContent = text;
  else addStatus.textContent = text;
}

function toolHint(): string {
  if (tool === 'pin') return 'Click the map where the pin goes';
  if (tool === 'highlight') return `Click a ${highlightWord()} to colour it`;
  if (tool === 'hide') return 'Click the names you do not want';
  const count = draft?.points.length ?? 0;
  if (!count) return 'Click along the way, then press Finish';
  return `${count} point${count === 1 ? '' : 's'}. Keep clicking, then press Finish`;
}

function showTool(message = toolHint()): void {
  for (const [name, button] of toolButtons) button.setAttribute('aria-pressed', String(tool === name));
  for (const part of toolParts) part.hidden = part.dataset.tool !== tool;
  const pressed = toolButtons.find(([name]) => name === tool)?.[1];
  toolBox.hidden = !pressed;
  if (pressed && pressed.nextElementSibling !== toolBox) pressed.after(toolBox);
  toolBar.hidden = tool === null;
  toolCancel.textContent = tool === 'hide' ? 'Done' : 'Cancel';
  routeDone.hidden = tool !== 'route';
  routeDone.disabled = (draft?.points.length ?? 0) < 2;
  hideButton.setAttribute('aria-pressed', String(tool === 'hide'));
  hideLabel.textContent = tool === 'hide' ? 'Done' : 'Pick names to hide';
  hideStatus.textContent = onWorld() ? WORLD_HIDE_HINT : HIDE_HINT;
  toolWords.textContent = tool ? message : '';
  addStatus.textContent = '';
  updateCursor();
}

export function showAddRows(): void {
  const country = state.countryMode;
  highlightName.textContent = country ? 'Coloured country' : 'Coloured building';
  highlightNote.textContent = country ? 'Fill one country with colour' : 'Make your home stand out';
  highlightPicture.src = country ? '/panel/a-country.webp' : '/panel/a-building.webp';
  hideButton.hidden = !onWorld();
  showWorldNote();
  showItems();
  if (tool === 'hide' && !onWorld()) tool = null;
  showTool();
}

export function showWorldNote(): void {
  worldNote.hidden = pickerBox.clientHeight <= pickerBox.clientWidth;
}

function showVisited(): void {
  const visited = state.highlights.filter((highlight) => highlight.name);
  visitedPart.hidden = !onWorld() || visited.length === 0;
  visitedCount.textContent = `${visited.length} ${visited.length === 1 ? 'country' : 'countries'}`;
  showAdded(visitedList, [...visited].reverse().map(highlightItem));
}

export function stopTools(keepRoute = true): void {
  const drawn = draft;
  const wasRoute = tool === 'route';
  tool = null;
  draft = null;
  const kept = drawn !== null && keepRoute && drawn.points.length >= 2;
  if (kept) {
    state.routes.push(drawn);
    openAdded(drawn);
  }
  showTool();
  if (wasRoute) refreshRoutes();
}

function startTool(next: Tool): void {
  const same = tool === next;
  stopTools();
  closeSignMenu();
  if (same) return;
  showSketch();
  tool = next;
  if (next === 'route') draft = { points: [], color: routeColor.value };
  showTool();
  toolBox.scrollIntoView({ block: 'nearest' });
}

function colorField(value: string, label: string, onInput: (color: string) => void): HTMLDivElement {
  const field = document.createElement('div');
  field.className = 'colour-row';
  const text = document.createElement('span');
  text.textContent = 'Colour';
  const color = document.createElement('input');
  color.type = 'color';
  color.value = value;
  color.setAttribute('aria-label', label);
  color.addEventListener('input', () => onInput(color.value));
  field.append(text, color);
  return field;
}

function swatch(color: string): HTMLSpanElement {
  const dot = document.createElement('span');
  dot.className = 'added-swatch';
  dot.style.background = color;
  return dot;
}

function routeIcon(color: string): Element {
  const holder = document.createElement('span');
  holder.innerHTML =
    '<svg class="icon" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3 18c4-9 7 2 10-5 1.5-3.5 4-5 8-5" /></svg>';
  const icon = holder.firstElementChild as SVGElement;
  icon.style.color = color;
  icon.style.strokeWidth = '3';
  return icon;
}

function refreshPins(): void {
  showItems();
  if (!state.scene) return;
  state.scene.pins = placedPins();
  redraw();
}

function pinItem(pin: Pin): Added {
  const name = () => pin.note || 'Pin';
  const meta = () => (pin.note ? 'Pin' : '');
  const redrawPins = () => {
    if (!state.scene) return;
    state.scene.pins = placedPins();
    redrawSoon();
  };
  return {
    key: pin,
    name,
    meta,
    icon: () => pinIconSvg(pin.icon, pin.color),
    options: (changed) => {
      const note = document.createElement('input');
      note.type = 'text';
      note.maxLength = 40;
      note.value = pin.note;
      note.placeholder = 'A note, like: we met here';
      note.setAttribute('aria-label', 'Note');
      note.addEventListener('input', () => {
        pin.note = note.value.trim();
        changed();
        redrawPins();
      });
      const shape = document.createElement('select');
      shape.setAttribute('aria-label', 'Pin shape');
      iconOptions(shape, pin.icon);
      const picker = iconPicker(shape, () => pin.color);
      shape.addEventListener('change', () => {
        pin.icon = shape.value as PinIcon;
        changed();
        redrawPins();
      });
      const color = colorField(pin.color, 'Pin colour', (value) => {
        pin.color = value;
        picker.refresh();
        changed();
        redrawPins();
      });
      return [note, picker.element, color];
    },
    remove: () => {
      state.pins = state.pins.filter((other) => other !== pin);
      refreshPins();
    },
  };
}

function refreshRoutes(): void {
  showItems();
  if (!state.scene) return;
  state.scene.routes = placedRoutes();
  state.scene.profile = routeProfile();
  redraw();
}

function routeItem(route: Route, index: number): Added {
  const kilometres = (distances(route.points).at(-1) ?? 0) / 1000;
  return {
    key: route,
    name: () => `Route ${index + 1}`,
    meta: () => `${kilometres < 10 ? kilometres.toFixed(1) : Math.round(kilometres)} km`,
    icon: () => routeIcon(route.color),
    options: (changed) => [
      colorField(route.color, `Colour of route ${index + 1}`, (value) => {
        route.color = value;
        changed();
        if (!state.scene) return;
        state.scene.routes = placedRoutes();
        state.scene.profile = routeProfile();
        redrawSoon();
      }),
    ],
    remove: () => {
      state.routes = state.routes.filter((other) => other !== route);
      refreshRoutes();
    },
  };
}

function refreshHighlights(): void {
  showItems();
  if (!state.scene) return;
  state.scene.highlights = placedHighlights();
  redraw();
}

function highlightItem(highlight: Highlight, index: number): Added {
  const name = highlight.name ?? `Building ${index + 1}`;
  return {
    key: highlight,
    name: () => name,
    icon: () => swatch(highlight.color),
    options: (changed) => [
      colorField(highlight.color, `Colour of ${name}`, (value) => {
        highlight.color = value;
        changed();
        if (!state.scene) return;
        state.scene.highlights = placedHighlights();
        redrawSoon();
      }),
    ],
    remove: () => {
      state.highlights = state.highlights.filter((other) => other !== highlight);
      refreshHighlights();
    },
  };
}

function outlineIcon(): Element {
  const holder = document.createElement('span');
  holder.innerHTML =
    '<svg class="icon" viewBox="0 0 21 21" width="20" height="20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" d="M2.5 5.5v-1a2 2 0 0 1 2-2h1m0 16h-1a2 2 0 0 1-2-2v-1m16-10v-1a2 2 0 0 0-2-2h-1m0 16h1a2 2 0 0 0 2-2v-1m-11-13h2m2 0h2m-6 16h2m2 0h2m5-11.002V9.5m0 1.998V13.5m-16-6.002V9.5m0 1.998V13.5"/></svg>';
  return holder.firstElementChild!;
}

function outlineItem(name: string): Added {
  return {
    key: outlineItem,
    name: () => `Border of ${name}`,
    icon: outlineIcon,
    remove: removeOutline,
  };
}

export function showItems(): void {
  showDependent();
  showVisited();
  const items = [
    ...state.pins.map(pinItem),
    ...state.routes.map(routeItem),
    ...shownHighlights().map(highlightItem),
    ...(state.outline && !state.countryMode ? [outlineItem(state.outline.name)] : []),
  ];
  nothingAdded.hidden = items.length > 0;
  showAdded(addedList, items);
}

export function showOutline(): void {
  showItems();
  if (!state.scene) return;
  state.scene.outline = placedOutline();
  redraw();
}

function toggleCountry(scene: Scene, point: [number, number]): boolean {
  const index = buildingAt(scene, point);
  if (index < 0) return false;
  const coloured = state.highlights.filter((highlight) => buildingAt(scene, project(highlight.lngLat)) === index);
  if (coloured.length) state.highlights = state.highlights.filter((highlight) => !coloured.includes(highlight));
  else state.highlights = [...state.highlights, { lngLat: longitudeLatitudeAt(point), color: highlightColor.value, name: scene.landNames?.[index] ?? 'Country' }];
  refreshHighlights();
  return true;
}

function looksSmall({ bounds: [west, south, east, north] }: Country): boolean {
  const [[left, bottom], [right, top]] = [project([west, south]), project([east, north])];
  return Math.hypot(right - left, top - bottom) < SMALL_COUNTRY;
}

export function colourCountry(country: Country): string {
  const name = shownName(country);
  if (state.highlights.some((highlight) => highlight.name === name)) return `${name} is already coloured.`;
  state.highlights = [...state.highlights, { lngLat: spotIn(country), color: highlightColor.value, name }];
  refreshHighlights();
  return looksSmall(country) ? `${name} is coloured. It is small, so zoom in to see it.` : `${name} is coloured.`;
}

export function loadExtras({ pins, routes, highlights, hidden = [], outline }: Pick<Config, 'pins' | 'routes' | 'highlights' | 'hidden' | 'outline'>): void {
  state.pins = pins;
  state.routes = routes;
  state.highlights = highlights;
  state.hidden = hidden;
  state.outline = outline ?? null;
  draft = null;
  tool = null;
  closeSignMenu();
  showItems();
  showHidden();
  showTool();
}

function moveGhost(event: PointerEvent): void {
  const box = frame.getBoundingClientRect();
  pinGhost.style.left = `${event.clientX - box.left}px`;
  pinGhost.style.top = `${event.clientY - box.top}px`;
}

function mapPoint(event: PointerEvent): [number, number] {
  const box = map.getCanvas().getBoundingClientRect();
  const scale = box.width / pickerBox.offsetWidth || 1;
  return [(event.clientX - box.left) / scale, (event.clientY - box.top) / scale];
}

function setupTools(): void {
  for (const [name, button] of toolButtons) button.addEventListener('click', () => startTool(name));
  hideButton.addEventListener('click', () => startTool('hide'));
  toolCancel.addEventListener('click', () => stopTools(false));
  routeDone.addEventListener('click', () => {
    stopTools();
    revealAdded();
  });

  pinColor.value = PIN_COLOR;
  iconOptions(pinIcon, 'pin');
  const pinPicker = iconPicker(pinIcon, () => pinColor.value);
  pinColor.addEventListener('input', pinPicker.refresh);
  pinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    pinNote.blur();
  });

  highlightColor.value = HIGHLIGHT_COLOR;
  worldColor.value = HIGHLIGHT_COLOR;
  const showColour = colourDots(worldColor);
  highlightColor.addEventListener('input', () => {
    worldColor.value = highlightColor.value;
    showColour();
  });
  worldColor.addEventListener('input', () => (highlightColor.value = worldColor.value));

  routeColor.value = ROUTE_COLOR;
  routeColor.addEventListener('input', () => {
    if (!draft) return;
    draft.color = routeColor.value;
    refreshRoutes();
  });
}

async function readTrip(file: File): Promise<GpxTrip> {
  const start = await file.slice(0, 2).text();
  const text = start === ZIP_START ? await unzipKml(await file.arrayBuffer()) : await file.text();
  return /<(\w+:)?kml[\s>]/i.test(text.slice(0, 2000)) ? parseKml(text) : parseGpx(text);
}

function setupImport(): void {
  gpxButton.addEventListener('click', () => gpxFile.click());

  gpxFile.addEventListener('change', async () => {
    const file = gpxFile.files?.[0];
    gpxFile.value = '';
    if (!file) return;
    try {
      const trip = await readTrip(file);
      stopTools(false);
      for (const { points, ele: elevation, color } of trip.tracks) {
        state.routes.push({ points, color: color ?? routeColor.value, ...(elevation ? { ele: elevation } : {}) });
      }
      for (const stop of trip.stops) {
        const height = stop.ele === null ? '' : formatHeight(stop.ele);
        const note = [stop.name, height].filter(Boolean).join(', ').slice(0, 40);
        state.pins.push({ lngLat: stop.lngLat, note, color: stop.color ?? pinColor.value, icon: 'pin' });
      }
      refreshRoutes();
      frameTrip(tripBounds(trip));
      showAddStatus(gpxImportMessage(trip, file.name));
    } catch (error) {
      showAddStatus((error as Error).message);
    }
  });
}

function setupDragging(): void {
  const mapSurface = map.getCanvasContainer();

  mapSurface.addEventListener(
    'pointerdown',
    (event) => {
      if (!state.scene || state.normalMap || tool || event.button !== 0) return;
      const index = pinAt(placedPins(), mapPoint(event), settings.pinScale);
      if (index < 0) return;
      map.dragPan.disable();
      draggedPin = index;
      dragStart = [event.clientX, event.clientY];
      mapSurface.setPointerCapture(event.pointerId);
      mapSurface.style.cursor = '';
      frame.classList.add('dragging');
      pinGhost.style.background = state.pins[index].color;
      moveGhost(event);
      pinGhost.hidden = false;
      state.scene.pins = placedPins().filter((_, pinIndex) => pinIndex !== index);
      redraw();
    },
    true,
  );

  mapSurface.addEventListener('pointermove', (event) => {
    if (draggedPin >= 0) {
      moveGhost(event);
      return;
    }
    const { scene } = state;
    const ready = scene && !state.normalMap && !tool;
    const point = mapPoint(event);
    const overPin = ready && pinAt(placedPins(), point, settings.pinScale) >= 0;
    const overOther = ready && !overPin && !state.stale && (onWorld() ? buildingAt(scene, point) >= 0 : signAt(scene, point) !== null);
    mapSurface.style.cursor = overPin || overOther ? 'pointer' : '';
  });

  const endDrag = (event: PointerEvent, keep: boolean) => {
    if (draggedPin < 0) return;
    const pin = state.pins[draggedPin];
    draggedPin = -1;
    pinGhost.hidden = true;
    frame.classList.remove('dragging');
    if (!state.locked) map.dragPan.enable();
    const clicked = Math.hypot(event.clientX - dragStart[0], event.clientY - dragStart[1]) < CLICK_REACH;
    if (keep && pin && !clicked) pin.lngLat = longitudeLatitudeAt(mapPoint(event));
    if (keep && pin && clicked) openAdded(pin);
    refreshPins();
    if (!keep || !clicked) return;
    openStep('add');
    revealAdded();
  };

  mapSurface.addEventListener('pointerup', (event) => endDrag(event, true));
  mapSurface.addEventListener('pointercancel', (event) => endDrag(event, false));
}

function placeAt(scene: Scene, point: [number, number]): void {
  if (tool === 'route' && draft) {
    draft.points.push(longitudeLatitudeAt(point));
    showTool();
    refreshRoutes();
    return;
  }
  if (tool === 'pin') {
    const pin: Pin = { lngLat: longitudeLatitudeAt(point), note: pinNote.value.trim(), color: pinColor.value, icon: pinIcon.value as PinIcon };
    state.pins.push(pin);
    pinNote.value = '';
    openAdded(pin);
    stopTools();
    refreshPins();
    revealAdded();
    return;
  }
  if (state.stale) {
    showAddStatus('Wait for the drawing to finish, then click again');
    return;
  }
  if (tool === 'hide') {
    const sign = signAt(scene, point);
    if (sign) hideSign(sign);
    showAddStatus(sign ? `${sign.name} is hidden. Click another one, or press Done` : 'No name there. Click right on one');
    return;
  }
  if (buildingAt(scene, point) < 0) {
    showAddStatus(`No ${highlightWord()} there. Click right inside one`);
    return;
  }
  stopTools();
  if (state.countryMode) {
    toggleCountry(scene, point);
    return;
  }
  const highlight: Highlight = { lngLat: longitudeLatitudeAt(point), color: highlightColor.value };
  state.highlights.push(highlight);
  openAdded(highlight);
  refreshHighlights();
  revealAdded();
}

function setupPlacing(): void {
  map.on('click', (event) => {
    const { scene } = state;
    if (!scene || state.normalMap) return;
    const point: [number, number] = [event.point.x, event.point.y];
    if (tool) {
      placeAt(scene, point);
      return;
    }
    if (state.stale || pinAt(placedPins(), point, settings.pinScale) >= 0) return;
    if (onWorld()) toggleCountry(scene, point);
    else openSignMenu(scene, point, event.originalEvent);
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && tool) stopTools(false);
  });
}

export function setupExtras(): void {
  setupTools();
  setupImport();
  setupHiding();
  setupDragging();
  setupPlacing();
  showItems();
  showTool();
}
