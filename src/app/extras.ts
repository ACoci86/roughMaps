import { buildingAt, type Scene } from '../sketch';
import { PIN_COLOR, PIN_ICONS, pinAt, pinIconSvg, type Pin, type PinIcon } from '../pins';
import { ROUTE_COLOR, type Route } from '../routes';
import { sampleHeights } from '../terrain';
import { densify, distances, type Profile } from '../profile';
import { nearestLongitude } from '../dateline';
import { gpxImportMessage, parseGpx, tripBounds } from '../gpx';
import { formatHeight } from '../labels';
import { dropdown } from '../dropdown';
import { HIGHLIGHT_COLOR } from '../export';
import { find, frame, map, pickerBox, settings, state, type Highlight } from './state';
import { redraw, redrawSoon } from './redraw';
import { showDependent, showSummaries } from './look';
import { frameTrip } from './place';

const pinForm = find<HTMLFormElement>('#pin-form');
const pinNote = find<HTMLInputElement>('#pin-note');
const pinColor = find<HTMLInputElement>('#pin-color');
const pinIcon = find<HTMLSelectElement>('#pin-icon');
const pinGhost = find<HTMLDivElement>('#pin-ghost');
const pinStatus = find<HTMLParagraphElement>('#pin-status');
const pinList = find<HTMLUListElement>('#pin-list');
const routeColor = find<HTMLInputElement>('#route-color');
const routeButton = find<HTMLButtonElement>('#route-button');
const routeCancel = find<HTMLButtonElement>('#route-cancel');
const routeStatus = find<HTMLParagraphElement>('#route-status');
const routeList = find<HTMLUListElement>('#route-list');
const gpxButton = find<HTMLButtonElement>('#gpx-button');
const gpxFile = find<HTMLInputElement>('#gpx-file');
const highlightColor = find<HTMLInputElement>('#highlight-color');
const highlightButton = find<HTMLButtonElement>('#highlight-button');
const highlightStatus = find<HTMLParagraphElement>('#highlight-status');
const highlightList = find<HTMLUListElement>('#highlight-list');
const PIN_HINT = pinStatus.textContent ?? '';
const ROUTE_HINT = routeStatus.textContent ?? '';
const HIGHLIGHT_HINT = highlightStatus.textContent ?? '';

const CROSS_ICON =
  '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">' +
  '<path d="M4.6 4.2 C7.8 7.6 11.4 11.6 15.6 15.8"/><path d="M15.9 4.4 C12.2 7.9 8.6 11.9 4.3 15.5"/></svg>';

type Heights = { at: number[]; ele: number[] };
const sampled = new WeakMap<Route, Heights | 'pending' | null>();

let placingNote: string | null = null;
let highlighting = false;
let draft: Route | null = null;
let draggedPin = -1;

function iconOptions(select: HTMLSelectElement, value: PinIcon): void {
  for (const icon of PIN_ICONS) select.add(new Option(icon.label, icon.id));
  select.value = value;
}

function iconPicker(select: HTMLSelectElement, color: () => string) {
  return dropdown(select, () =>
    PIN_ICONS.map((icon) => ({ value: icon.id, label: icon.label, icon: () => pinIconSvg(icon.id, color()) })),
  );
}

function project(longitudeLatitude: [number, number]): [number, number] {
  const [longitude, latitude] = longitudeLatitude;
  const pixel = map.project([nearestLongitude(longitude, map.getCenter().lng), latitude]);
  return [pixel.x, pixel.y];
}

function longitudeLatitudeAt(point: [number, number]): [number, number] {
  const { lng: longitude, lat: latitude } = map.unproject(point);
  return [longitude, latitude];
}

function placedPins() {
  return state.pins.map((pin) => ({ point: project(pin.lngLat), note: pin.note, color: pin.color, icon: pin.icon }));
}

function placedRoutes() {
  return [...state.routes, ...(draft ? [draft] : [])].map((route) => ({ color: route.color, points: route.points.map(project) }));
}

function placedHighlights() {
  return state.highlights.map((highlight) => ({ point: project(highlight.lngLat), color: highlight.color }));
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
}

function usingTool(): boolean {
  return placingNote !== null || draft !== null || highlighting;
}

export function updateCursor(): void {
  const tool = usingTool();
  frame.classList.toggle('placing', tool);
  if (tool || state.locked) map.doubleClickZoom.disable();
  else map.doubleClickZoom.enable();
}

function highlightWord(): string {
  return state.countryMode ? 'country' : 'building';
}

function highlightHint(): string {
  return HIGHLIGHT_HINT.replaceAll('building', highlightWord());
}

export function showHighlightWord(): void {
  if (highlighting) return;
  highlightButton.textContent = `Highlight a ${highlightWord()}`;
  highlightStatus.textContent = highlightHint();
}

function stopHighlighting(): void {
  highlighting = false;
  showHighlightWord();
  updateCursor();
}

export function stopPlacing(): void {
  placingNote = null;
  updateCursor();
  pinStatus.textContent = PIN_HINT;
}

export function stopTools(): void {
  stopPlacing();
  finishRoute();
  if (highlighting) stopHighlighting();
}

function removeButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'remove';
  button.innerHTML = CROSS_ICON;
  button.title = 'Remove';
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

function colorInput(value: string, title: string, label: string, onInput: (color: string) => void): HTMLInputElement {
  const color = document.createElement('input');
  color.type = 'color';
  color.value = value;
  color.title = title;
  color.setAttribute('aria-label', label);
  color.addEventListener('input', () => onInput(color.value));
  return color;
}

function textSpan(text: string): HTMLSpanElement {
  const span = document.createElement('span');
  span.textContent = text;
  return span;
}

function listItem(...parts: Node[]): HTMLLIElement {
  const item = document.createElement('li');
  item.append(...parts);
  return item;
}

function refreshPins(): void {
  renderPinList();
  showSummaries();
  if (!state.scene) return;
  state.scene.pins = placedPins();
  redraw();
}

function renderPinList(): void {
  pinList.replaceChildren(
    ...state.pins.map((pin, index) => {
      const text = pin.note || '(no note)';
      const note = textSpan(text);
      note.title = text;
      const shape = document.createElement('select');
      shape.setAttribute('aria-label', `Shape of ${text}`);
      iconOptions(shape, pin.icon);
      shape.addEventListener('change', () => {
        pin.icon = shape.value as PinIcon;
        refreshPins();
      });
      const picker = iconPicker(shape, () => pin.color);
      const color = colorInput(pin.color, 'Pin colour', `Colour of ${text}`, (value) => {
        pin.color = value;
        picker.refresh();
        if (!state.scene) return;
        state.scene.pins = placedPins();
        redrawSoon();
      });
      const remove = removeButton(`Remove ${text}`, () => {
        state.pins.splice(index, 1);
        refreshPins();
      });
      return listItem(color, picker.element, note, remove);
    }),
  );
}

function refreshRoutes(): void {
  renderRouteList();
  showSummaries();
  if (!state.scene) return;
  state.scene.routes = placedRoutes();
  state.scene.profile = routeProfile();
  redraw();
}

function renderRouteList(): void {
  showDependent();
  routeList.replaceChildren(
    ...state.routes.map((route, index) => {
      const color = colorInput(route.color, 'Route colour', `Colour of route ${index + 1}`, (value) => {
        route.color = value;
        if (!state.scene) return;
        state.scene.routes = placedRoutes();
        state.scene.profile = routeProfile();
        redrawSoon();
      });
      const remove = removeButton(`Remove route ${index + 1}`, () => {
        state.routes.splice(index, 1);
        refreshRoutes();
      });
      return listItem(color, textSpan(`Route ${index + 1}, ${route.points.length} points`), remove);
    }),
  );
}

function refreshHighlights(): void {
  renderHighlightList();
  showSummaries();
  if (!state.scene) return;
  state.scene.highlights = placedHighlights();
  redraw();
}

function renderHighlightList(): void {
  highlightList.replaceChildren(
    ...state.highlights.map((highlight, index) => {
      const color = colorInput(highlight.color, 'Highlight colour', `Colour of highlight ${index + 1}`, (value) => {
        highlight.color = value;
        if (!state.scene) return;
        state.scene.highlights = placedHighlights();
        redrawSoon();
      });
      const remove = removeButton(`Remove highlight ${index + 1}`, () => {
        state.highlights.splice(index, 1);
        refreshHighlights();
      });
      return listItem(color, textSpan(`Highlight ${index + 1}`), remove);
    }),
  );
}

function showRouteControls(): void {
  routeButton.textContent = draft ? 'Finish route' : 'Draw a route';
  routeCancel.hidden = !draft;
  gpxButton.hidden = !!draft;
  updateCursor();
}

function finishRoute(): void {
  if (!draft) return;
  if (draft.points.length >= 2) state.routes.push(draft);
  routeStatus.textContent = draft.points.length >= 2 ? ROUTE_HINT : 'A route needs at least two points.';
  draft = null;
  showRouteControls();
  refreshRoutes();
}

function cancelRoute(): void {
  if (!draft) return;
  draft = null;
  routeStatus.textContent = ROUTE_HINT;
  showRouteControls();
  refreshRoutes();
}

export function loadExtras(pins: Pin[], routes: Route[], highlights: Highlight[]): void {
  state.pins = pins;
  state.routes = routes;
  state.highlights = highlights;
  draft = null;
  renderPinList();
  renderRouteList();
  renderHighlightList();
  showRouteControls();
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

function setupPins(): void {
  pinColor.value = PIN_COLOR;
  iconOptions(pinIcon, 'pin');
  const pinPicker = iconPicker(pinIcon, () => pinColor.value);
  pinColor.addEventListener('input', pinPicker.refresh);

  pinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    finishRoute();
    if (highlighting) stopHighlighting();
    if (!state.scene || state.normalMap) {
      pinStatus.textContent = 'Sketch the map first, then add pins to it.';
      return;
    }
    placingNote = pinNote.value.trim();
    updateCursor();
    pinStatus.textContent = 'Now click the map where the pin goes. Esc cancels.';
  });
}

function setupHighlights(): void {
  highlightColor.value = HIGHLIGHT_COLOR;
  highlightButton.addEventListener('click', () => {
    if (highlighting) {
      stopHighlighting();
      return;
    }
    if (!state.scene || state.normalMap) {
      highlightStatus.textContent = `Sketch the map first, then pick a ${highlightWord()}.`;
      return;
    }
    stopPlacing();
    finishRoute();
    highlighting = true;
    highlightButton.textContent = 'Cancel';
    highlightStatus.textContent = `Now click a ${highlightWord()} on the map. Esc cancels.`;
    updateCursor();
  });
}

function setupRoutes(): void {
  routeColor.value = ROUTE_COLOR;
  routeButton.addEventListener('click', () => {
    if (draft) {
      finishRoute();
      return;
    }
    if (!state.scene || state.normalMap) {
      routeStatus.textContent = 'Sketch the map first, then draw on it.';
      return;
    }
    stopPlacing();
    if (highlighting) stopHighlighting();
    draft = { points: [], color: routeColor.value };
    routeStatus.textContent = 'Click the map to add points. Press Finish route when done, Esc cancels.';
    showRouteControls();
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
      for (const { points, ele: elevation } of trip.tracks) {
        state.routes.push({ points, color: routeColor.value, ...(elevation ? { ele: elevation } : {}) });
      }
      for (const stop of trip.stops) {
        const height = stop.ele === null ? '' : formatHeight(stop.ele);
        const note = [stop.name, height].filter(Boolean).join(', ').slice(0, 40);
        state.pins.push({ lngLat: stop.lngLat, note, color: pinColor.value, icon: 'pin' });
      }
      renderPinList();
      refreshRoutes();
      routeStatus.textContent = gpxImportMessage(trip, file.name);
      frameTrip(tripBounds(trip));
    } catch (error) {
      routeStatus.textContent = (error as Error).message;
    }
  });
}

function setupDragging(): void {
  const mapSurface = map.getCanvasContainer();

  mapSurface.addEventListener(
    'pointerdown',
    (event) => {
      if (!state.scene || state.normalMap || usingTool() || event.button !== 0) return;
      const index = pinAt(placedPins(), mapPoint(event), settings.pinScale);
      if (index < 0) return;
      map.dragPan.disable();
      draggedPin = index;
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
    const overPin = state.scene && !state.normalMap && !usingTool() && pinAt(placedPins(), mapPoint(event), settings.pinScale) >= 0;
    mapSurface.style.cursor = overPin ? 'pointer' : '';
  });

  const endDrag = (event: PointerEvent, keep: boolean) => {
    if (draggedPin < 0) return;
    const pin = state.pins[draggedPin];
    draggedPin = -1;
    pinGhost.hidden = true;
    frame.classList.remove('dragging');
    if (!state.locked) map.dragPan.enable();
    if (keep && pin) pin.lngLat = longitudeLatitudeAt(mapPoint(event));
    refreshPins();
  };

  mapSurface.addEventListener('pointerup', (event) => endDrag(event, true));
  mapSurface.addEventListener('pointercancel', (event) => endDrag(event, false));
}

function setupPlacing(): void {
  map.on('click', (event) => {
    const { scene } = state;
    if (!scene || state.normalMap) return;
    const point: [number, number] = [event.point.x, event.point.y];
    if (draft) {
      draft.points.push(longitudeLatitudeAt(point));
      const count = draft.points.length;
      routeStatus.textContent = `${count} point${count === 1 ? '' : 's'}. Keep clicking, then press Finish route.`;
      refreshRoutes();
      return;
    }
    if (highlighting) {
      if (state.stale) {
        highlightStatus.textContent = 'Wait for the sketch to catch up, then click again.';
        return;
      }
      if (buildingAt(scene, point) < 0) {
        highlightStatus.textContent = `No ${highlightWord()} there. Try clicking right inside one.`;
        return;
      }
      state.highlights.push({ lngLat: longitudeLatitudeAt(point), color: highlightColor.value });
      stopHighlighting();
      refreshHighlights();
      return;
    }
    if (placingNote === null) return;
    state.pins.push({ lngLat: longitudeLatitudeAt(point), note: placingNote, color: pinColor.value, icon: pinIcon.value as PinIcon });
    pinNote.value = '';
    stopPlacing();
    refreshPins();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (placingNote !== null) stopPlacing();
    if (highlighting) stopHighlighting();
    cancelRoute();
  });
}

export function setupExtras(): void {
  setupPins();
  setupHighlights();
  setupRoutes();
  setupDragging();
  setupPlacing();
}
