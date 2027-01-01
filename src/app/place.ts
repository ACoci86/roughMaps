import { LngLat } from 'maplibre-gl';
import { MINIMUM_ZOOM, MAXIMUM_ZOOM, COUNTRY_MAXIMUM_ZOOM, wholeWorldZoom } from '../picker';
import { findBorder, searchPlaces, suggestPlaces, matchCities, loadCities, fold, nearestCity, samePlace, type Place } from '../search';
import { countryAt, countryPlace, findCountry, flatBounds, isWorld, loadCountries, loadCountryData, matchCountries, WORLD, type Country } from '../countries';
import { findRegion, loadRegionList, matchRegions, regionPlace, type Province } from '../provinces';
import { openStep } from '../panel';
import { posterLayout } from '../poster';
import { find, frame, kindNow, loading, map, narrow, preset, presetView, settings, state, titleInput, zoomLevel, type Kind } from './state';
import { setNormalMap, sketchWhenReady } from './redraw';
import { applyTilt, showDependent } from './look';
import { showRegions } from './layers';
import { colourCountry, showAddRows, showAddStatus, showItems, showOutline, stopTools, updateCursor } from './extras';
import { clearHidden, showHidden } from './hiding';
import { outlineBounds, type Outline } from '../outline';
import type { Hidden } from '../signs';

const searchForm = find<HTMLFormElement>('#search-form');
const searchInput = find<HTMLInputElement>('#search');
const searchStatus = find<HTMLParagraphElement>('#search-status');
const searchResults = find<HTMLUListElement>('#search-results');
const suggestionList = find<HTMLUListElement>('#suggestions');
const tryPlaces = find<HTMLDivElement>('#try-places');
const fitAreaButton = find<HTMLButtonElement>('#fit-area');
const closeUpButton = find<HTMLButtonElement>('#close-up');
const outlineButton = find<HTMLButtonElement>('#outline-button');
const outlineName = find('#outline-name');
const outlineNote = find('#outline-note');
const kindButtons: [Kind, HTMLButtonElement][] = [
  ['city', find<HTMLButtonElement>('#city-button')],
  ['country', find<HTMLButtonElement>('#country-button')],
  ['visited', find<HTMLButtonElement>('#world-button')],
];
const worldPart = find<HTMLDivElement>('#world-part');
const lockButton = find<HTMLButtonElement>('#lock-button');
const lockWord = find('#lock-button > span');
const zoomInButton = find<HTMLButtonElement>('#zoom-in-button');
const zoomOutButton = find<HTMLButtonElement>('#zoom-out-button');
const locate = find<HTMLDivElement>('#locate');
const locateButton = find<HTMLButtonElement>('#locate-button');
const locateStatus = find<HTMLParagraphElement>('#locate-status');
const locateResults = find<HTMLUListElement>('#locate-results');
const rotateSlider = find<HTMLInputElement>('#rotate');
const rotateValue = find<HTMLSpanElement>('#rotate-value');
const straightenButton = find<HTMLButtonElement>('#straighten');

const AREA_MINIMUM_ZOOM = 13;
const SEARCH_MAXIMUM_ZOOM = 17;
const CLOSE_UP_ZOOM = 16;
const SUGGEST_DELAY = 200;
const MAXIMUM_SUGGESTIONS = 6;
const EDITABLE_FIELDS = 'input, textarea, select, [contenteditable="true"]';
const LOCATE_TIMEOUT = 15000;
const LOCATE_MINIMUM_METRES = 250;
const LOCATE_ROUGH_METRES = 5000;
const NEAR_CITY_KILOMETRES = 25;
const SAME_PLACE_DEGREES = 1;
const SAME_ZOOM = 0.12;
const SAME_PIXELS = 40;
const OUTLINE_NOTE = outlineNote.textContent ?? '';
const SEARCH_WORDS: Record<Kind, string> = { city: 'Search a city, town or address', country: 'Search a country or region', visited: 'Or type a country' };
const PLACES_TO_TRY: Record<Kind, string[]> = { city: ['Venice', 'Edinburgh', 'Paris', 'Kyoto'], country: ['Ireland', 'Japan', 'Tuscany', 'Texas'], visited: [] };

type Stay = { place: Place | null; name: string; title: string; center: [number, number]; zoom: number; country?: string; region?: string; hidden: Hidden[]; outline: Outline | null };

const visited = new Map<string, Place>();

let lastPlace: Place | null = null;
let focusCapital: Country['capital'] = null;
let suggestTimer = 0;
let suggestRequest: AbortController | null = null;
let suggestions: Place[] = [];
let activeSuggestion = -1;
let locateRequest = 0;
let outlineRequest = 0;
let shownKind: Kind | null = null;
const stays = new Map<Kind, Stay>();

function showZoom(): void {
  const zoom = map.getZoom();
  zoomLevel.textContent = zoom.toFixed(1);
  zoomInButton.disabled = state.locked || zoom >= map.getMaxZoom() - 0.01;
  zoomOutButton.disabled = state.locked || zoom <= map.getMinZoom() + 0.01;
}

function setLocked(locked: boolean): void {
  state.locked = locked;
  for (const handler of [map.dragPan, map.scrollZoom, map.touchZoomRotate, map.boxZoom, map.keyboard]) {
    if (locked) handler.disable();
    else handler.enable();
  }
  updateCursor();
  showZoom();
  frame.classList.toggle('locked', locked);
  const label = locked ? 'Unlock map' : 'Lock map';
  lockWord.textContent = label;
  lockButton.setAttribute('aria-pressed', String(locked));
  lockButton.setAttribute('aria-label', label);
  lockButton.title = locked ? 'Let the map move again (L)' : 'Stop the map from moving (L)';
}

function flyTo(center: [number, number], zoom: number): void {
  setNormalMap(false);
  state.fresh = true;
  loading.hidden = false;
  const here = map.getCenter();
  const sameCenter = Math.abs(here.lng - center[0]) < 1e-6 && Math.abs(here.lat - center[1]) < 1e-6;
  if (sameCenter && Math.abs(map.getZoom() - zoom) < 0.01) {
    sketchWhenReady();
    return;
  }
  map.flyTo({ center, zoom, duration: 1500 });
}

function setMode(country: boolean): void {
  if (country === state.countryMode) return;
  state.countryMode = country;
  state.scene = null;
  if (!country) {
    state.focusCountry = null;
    state.focusRegion = null;
    focusCapital = null;
  }
  if (country) {
    map.setMinZoom(wholeWorldZoom(map));
    map.setMaxZoom(COUNTRY_MAXIMUM_ZOOM);
  } else {
    map.setMaxZoom(MAXIMUM_ZOOM);
    map.setMinZoom(MINIMUM_ZOOM);
  }
  applyTilt();
  showZoom();
  showFocus();
}

function showFocus(): void {
  const { focusRegion } = state;
  const kind = kindNow();
  for (const [name, button] of kindButtons) button.setAttribute('aria-pressed', String(name === kind));
  worldPart.hidden = kind !== 'visited';
  locate.hidden = kind !== 'city' || !canLocate();
  searchInput.placeholder = SEARCH_WORDS[kind];
  searchInput.setAttribute('aria-label', kind === 'visited' ? 'Type a country' : SEARCH_WORDS[kind]);
  fitAreaButton.textContent = { city: 'Whole city', country: focusRegion ? 'Whole region' : 'Whole country', visited: 'Whole world' }[kind];
  closeUpButton.textContent = { city: 'Close up', country: focusRegion ? 'Its main city' : 'Its capital', visited: '' }[kind];
  closeUpButton.title = focusCapital ? `Go to ${focusCapital[0]}` : '';
  closeUpButton.hidden = kind !== 'city' && !focusCapital;
  showPlacesToTry(kind);
  showOutlineButton();
  showAddRows();
  showDependent();
  void showRegions();
  showFraming();
}

function showPlacesToTry(kind: Kind): void {
  if (kind === shownKind) return;
  shownKind = kind;
  tryPlaces.hidden = kind === 'visited';
  tryPlaces.replaceChildren(
    ...PLACES_TO_TRY[kind].map((name) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip-button';
      button.textContent = name;
      button.addEventListener('click', () => void tryPlace(kind, name));
      return button;
    }),
  );
}

async function tryPlace(kind: Kind, name: string): Promise<void> {
  const places = kind === 'city' ? await matchCities(name) : await localPlaces(name);
  const place = places.find((found) => fold(found.name) === fold(name));
  if (!place) return;
  clearSearch();
  await goTo(place);
}

function clearSearch(): void {
  hideSuggestions();
  searchInput.value = '';
  searchStatus.textContent = '';
  searchResults.replaceChildren();
}

function focusOn(country: Country | null, region: Province | null): void {
  setMode(true);
  const [focusCountry, focusRegion] = [country?.names[0] ?? null, region?.names[0] ?? null];
  if (focusCountry !== state.focusCountry || focusRegion !== state.focusRegion) state.scene = null;
  state.focusCountry = focusCountry;
  state.focusRegion = focusRegion;
  focusCapital = region ? region.capital : (country?.capital ?? null);
  showFocus();
}

function showOutlineButton(): void {
  outlineButton.hidden = state.countryMode;
  outlineButton.disabled = false;
  outlineButton.setAttribute('aria-pressed', String(!state.countryMode && state.outline !== null));
  outlineName.textContent = `Border of ${state.outline?.name ?? state.placeName}`;
  outlineNote.textContent = state.outline ? 'On your map. Press again to remove it' : OUTLINE_NOTE;
}

export function refreshPlace(): void {
  showOutlineButton();
  showFraming();
}

function dropOutline(): void {
  outlineRequest += 1;
  state.outline = null;
  showOutlineButton();
  showItems();
}

export function removeOutline(): void {
  dropOutline();
  showAddStatus();
  showOutline();
}

function isNear({ center }: Place): boolean {
  const { lng: longitude, lat: latitude } = map.getCenter();
  return Math.abs(center[0] - longitude) < SAME_PLACE_DEGREES && Math.abs(center[1] - latitude) < SAME_PLACE_DEGREES;
}

async function shownPlace(): Promise<Place | null> {
  return lastPlace ?? (await searchPlaces(state.placeName)).find(isNear) ?? null;
}

async function toggleOutline(): Promise<void> {
  stopTools();
  if (state.outline) {
    removeOutline();
    return;
  }
  if (state.countryMode) return;
  const request = ++outlineRequest;
  outlineButton.disabled = true;
  showAddStatus('Looking for the border...');
  try {
    const place = await shownPlace();
    const outline = place && (await findBorder(place));
    if (request !== outlineRequest) return;
    if (!place || !outline) {
      showAddStatus(`OpenStreetMap has no border for ${state.placeName}.`);
      return;
    }
    state.outline = outline;
    showAddStatus(`The border of ${place.name}, with everything around it paler.`);
    showOutline();
    frameOutline(outlineBounds(outline));
  } catch {
    if (request === outlineRequest) showAddStatus('Could not get the border. Try again in a moment.');
  } finally {
    showOutlineButton();
  }
}

function roomAround(room: number) {
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const title = settings.poster && titleInput.value.trim()
    ? { title: titleInput.value.trim(), layout: settings.titleLayout, font: settings.titleFont, border: settings.border }
    : null;
  const { map: area } = posterLayout(width, height, settings.border, title);
  return { top: area.top + room, bottom: height - area.bottom + room, left: area.left + room, right: width - area.right + room };
}

type View = { center: [number, number]; zoom: number };

function outlineView(bounds: Place['bounds']): View {
  const camera = map.cameraForBounds(bounds, { padding: roomAround(28) });
  const center = camera?.center ? (LngLat.convert(camera.center).toArray() as [number, number]) : map.getCenter().toArray();
  return { center, zoom: Math.min(SEARCH_MAXIMUM_ZOOM, Math.max(MINIMUM_ZOOM, camera?.zoom ?? AREA_MINIMUM_ZOOM)) };
}

function frameOutline(bounds: Place['bounds']): void {
  const { center, zoom } = outlineView(bounds);
  flyTo(center, zoom);
}

function areaView(place: Place): View {
  if (state.countryMode) {
    const camera = map.cameraForBounds(flatBounds(place.bounds), { padding: roomAround(24) });
    const zoom = Math.min(COUNTRY_MAXIMUM_ZOOM, Math.max(map.getMinZoom(), camera?.zoom ?? 5));
    const center = camera?.center ? (LngLat.convert(camera.center).toArray() as [number, number]) : place.center;
    return { center, zoom };
  }
  const fitZoom = map.cameraForBounds(place.bounds, { padding: 20 })?.zoom ?? CLOSE_UP_ZOOM;
  return { center: place.center, zoom: Math.min(SEARCH_MAXIMUM_ZOOM, Math.max(AREA_MINIMUM_ZOOM, fitZoom)) };
}

function frameArea(place: Place): void {
  const { center, zoom } = areaView(place);
  flyTo(center, zoom);
}

function showsWhole(): boolean {
  const view = state.outline && !state.countryMode ? outlineView(outlineBounds(state.outline)) : lastPlace && areaView(lastPlace);
  if (!view || Math.abs(view.zoom - map.getZoom()) > SAME_ZOOM) return false;
  const [there, here] = [map.project(view.center), map.project(map.getCenter())];
  return Math.hypot(there.x - here.x, there.y - here.y) < SAME_PIXELS;
}

function showFraming(): void {
  const whole = showsWhole();
  fitAreaButton.setAttribute('aria-pressed', String(whole));
  closeUpButton.setAttribute('aria-pressed', String(!whole && !state.countryMode && map.getZoom() >= CLOSE_UP_ZOOM - 1));
}

export function showWholeWorld(): void {
  if (!state.countryMode || !lastPlace || !isWorld(lastPlace)) return;
  frameArea(WORLD);
}

export function frameTrip(bounds: [[number, number], [number, number]]): void {
  const [[west, south], [east, north]] = bounds;
  setMode(false);
  const fitZoom = map.cameraForBounds(bounds, { padding: 60 })?.zoom ?? CLOSE_UP_ZOOM;
  flyTo([(west + east) / 2, (south + north) / 2], Math.min(SEARCH_MAXIMUM_ZOOM, Math.max(MINIMUM_ZOOM, fitZoom)));
}

function setPlace(place: Place): void {
  locateRequest += 1;
  state.placeName = place.name;
  titleInput.value = place.name;
  lastPlace = place;
  visited.set(place.name, place);
  clearHidden();
  dropOutline();
  showAddStatus();
  showLocateStatus('');
  locateResults.replaceChildren();
}

async function enterCountry(country: Country, region: Province | null = null): Promise<void> {
  loading.hidden = false;
  await loadCountryData();
  const place = region ? regionPlace(region, country.names[0]) : countryPlace(country);
  setPlace(place);
  focusOn(country, region);
  frameArea(place);
}

export function rememberPlace(): void {
  stays.set(kindNow(), {
    place: lastPlace,
    name: state.placeName,
    title: titleInput.value,
    center: map.getCenter().toArray(),
    zoom: map.getZoom(),
    ...(state.countryMode ? { country: state.focusCountry ?? '' } : {}),
    ...(state.focusRegion ? { region: state.focusRegion } : {}),
    hidden: state.hidden,
    outline: state.outline,
  });
}

async function goBackTo({ place, name, title, center, zoom, country, region, hidden, outline }: Stay): Promise<void> {
  loading.hidden = false;
  state.placeName = name;
  titleInput.value = title;
  state.hidden = hidden;
  state.outline = outline;
  await restoreCountry(country, region);
  lastPlace = place;
  showHidden();
  showItems();
  refreshPlace();
  flyTo(center, zoom);
}

async function enterWorld(): Promise<void> {
  loading.hidden = false;
  await loadCountryData();
  setPlace(WORLD);
  focusOn(null, null);
  frameArea(WORLD);
}

async function countryHere(): Promise<Country | null> {
  const [longitude, latitude] = stays.get('city')?.center ?? map.getCenter().toArray();
  return countryAt(longitude, latitude);
}

async function switchKind(kind: Kind): Promise<void> {
  if (kind === kindNow()) return;
  clearSearch();
  locateRequest += 1;
  const capital = focusCapital;
  rememberPlace();
  const stay = stays.get(kind);
  if (stay) {
    await goBackTo(stay);
    return;
  }
  if (kind === 'visited') {
    await enterWorld();
    return;
  }
  if (kind === 'country') {
    const country = await countryHere();
    if (country) await enterCountry(country);
    return;
  }
  if (capital) goToCapital(capital);
  else await tryPlace('city', PLACES_TO_TRY.city[0]);
}

async function regionOf(country: Country, name: string | undefined): Promise<Province | null> {
  if (!name) return null;
  await loadRegionList();
  return findRegion(country.index, name);
}

export async function restoreCountry(name: string | undefined, regionName?: string): Promise<void> {
  if (name !== undefined) {
    await loadCountryData();
    const country = name ? await findCountry(name) : null;
    const region = country ? await regionOf(country, regionName) : null;
    focusOn(country, region);
    lastPlace = region ? regionPlace(region, country!.names[0]) : country ? countryPlace(country) : WORLD;
  } else {
    setMode(false);
    showOutlineButton();
    lastPlace = visited.get(state.placeName) ?? null;
  }
  showFraming();
}

async function goTo(place: Place): Promise<void> {
  rememberPlace();
  if (isWorld(place)) {
    await enterWorld();
    return;
  }
  if (place.country !== undefined) {
    const country = await findCountry(place.country);
    if (country) {
      await enterCountry(country, await regionOf(country, place.region));
      return;
    }
  }
  setMode(false);
  setPlace(place);
  frameArea(place);
}

async function localPlaces(query: string): Promise<Place[]> {
  const countries = await loadCountries();
  const [named, cities, regions] = await Promise.all([matchCountries(query), matchCities(query), matchRegions(query, (index) => countries[index].names[0])]);
  const ownCity = cities.some((city) => fold(city.name) === fold(query));
  const main = named.filter((place) => fold(place.name) === fold(query));
  const others = named.filter((place) => !main.includes(place));
  const kind = kindNow();
  if (kind === 'country') return [...main, ...regions.exact, ...others, ...regions.begun, ...cities];
  if (kind === 'city' && ownCity) return [...cities.slice(0, 2), ...main, ...regions.exact, ...others, ...cities.slice(2), ...regions.begun];
  return ownCity
    ? [...main, ...cities.slice(0, 2), ...regions.exact, ...others, ...cities.slice(2), ...regions.begun]
    : [...main, ...regions.exact, ...others, ...cities.slice(0, 4), ...regions.begun, ...cities.slice(4)];
}

async function typedCountries(query: string): Promise<Place[]> {
  return (await matchCountries(query, MAXIMUM_SUGGESTIONS)).filter((place) => !isWorld(place));
}

async function wholePlace(query: string): Promise<Place | null> {
  const [first] = await localPlaces(query);
  return first?.country !== undefined && (isWorld(first) || first.region !== undefined || fold(first.name) === fold(query)) ? first : null;
}

function goToCapital([name, longitude, latitude]: NonNullable<Country['capital']>): void {
  setMode(false);
  setPlace({
    name,
    label: name,
    center: [longitude, latitude],
    bounds: [
      [longitude - 0.05, latitude - 0.05],
      [longitude + 0.05, latitude + 0.05],
    ],
  });
  flyTo([longitude, latitude], CLOSE_UP_ZOOM);
}

const canLocate = () => 'geolocation' in navigator && window.isSecureContext;

function locateError(error: GeolocationPositionError): string {
  if (error.code === error.PERMISSION_DENIED) return 'Location is turned off for this site. Allow it in your browser settings, or search instead.';
  if (error.code === error.TIMEOUT) return 'Finding your location took too long. Try again, or search instead.';
  return 'Your browser could not find your location. Search for your place instead.';
}

function showLocateStatus(text: string, busy = false): void {
  locateStatus.textContent = text;
  locateStatus.hidden = !text;
  locateStatus.classList.toggle('busy', busy);
}

function findPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: LOCATE_TIMEOUT,
      maximumAge: 0,
    }),
  );
}

async function findLocation(): Promise<void> {
  const request = ++locateRequest;
  locateButton.disabled = true;
  locateResults.replaceChildren();
  showLocateStatus('Finding your location...', true);
  try {
    await showLocation(request);
  } finally {
    locateButton.disabled = false;
  }
}

async function showLocation(request: number): Promise<void> {
  let position: GeolocationPosition;
  try {
    position = await findPosition();
  } catch (error) {
    if (request === locateRequest) showLocateStatus(locateError(error as GeolocationPositionError));
    return;
  }
  if (request !== locateRequest) return;
  const { longitude, latitude, accuracy } = position.coords;
  const rough = accuracy > LOCATE_ROUGH_METRES;
  const city = await nearestCity(longitude, latitude, rough ? Math.max(NEAR_CITY_KILOMETRES, accuracy / 1000) : NEAR_CITY_KILOMETRES);
  if (request !== locateRequest) return;
  if (rough) {
    showRoughLocation(accuracy, city);
    return;
  }
  const latitudeSpan = Math.max(accuracy, LOCATE_MINIMUM_METRES) / 111320;
  const longitudeSpan = latitudeSpan / Math.max(0.2, Math.cos((latitude * Math.PI) / 180));
  const around: Place['bounds'] = [
    [longitude - longitudeSpan, latitude - latitudeSpan],
    [longitude + longitudeSpan, latitude + latitudeSpan],
  ];
  const name = city?.name ?? 'My place';
  showLocateStatus('');
  searchResults.replaceChildren();
  searchStatus.textContent = city ? `Your location, near ${city.label}` : 'Your location';
  rememberPlace();
  setMode(false);
  setPlace({ name, label: name, center: [longitude, latitude], bounds: city?.bounds ?? around });
  const fitZoom = map.cameraForBounds(around, { padding: 20 })?.zoom ?? CLOSE_UP_ZOOM;
  flyTo([longitude, latitude], Math.min(CLOSE_UP_ZOOM, Math.max(AREA_MINIMUM_ZOOM, fitZoom)));
}

function showRoughLocation(accuracy: number, city: Place | null): void {
  const within = `within about ${Math.round(accuracy / 1000)} km`;
  if (!city) {
    showLocateStatus(`Your browser only knows roughly where you are (${within}). Search for your place instead.`);
    return;
  }
  showLocateStatus(`Your browser only knows roughly where you are (${within}). Search for your place, or start near:`);
  const [item] = placeItem(city, () => {
    showLocateStatus('');
    locateResults.replaceChildren();
    searchResults.replaceChildren();
    searchStatus.textContent = city.label;
    goTo(city);
  });
  locateResults.replaceChildren(item);
}

function placeItem(place: Place, onClick: () => void): [HTMLLIElement, HTMLButtonElement] {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = place.label;
  button.title = place.label;
  button.addEventListener('click', onClick);
  const item = document.createElement('li');
  item.append(button);
  return [item, button];
}

function showResults(places: Place[]): void {
  searchResults.replaceChildren(
    ...places.slice(1).map((place) => {
      const [item] = placeItem(place, () => {
        searchResults.replaceChildren();
        searchStatus.textContent = place.name;
        goTo(place);
      });
      return item;
    }),
  );
}

function hideSuggestions(): void {
  clearTimeout(suggestTimer);
  suggestRequest?.abort();
  suggestions = [];
  activeSuggestion = -1;
  suggestionList.replaceChildren();
  suggestionList.hidden = true;
  searchInput.setAttribute('aria-expanded', 'false');
}

async function colourTyped(typed: string, suggested = typed): Promise<void> {
  const country = (await findCountry(typed)) ?? (await findCountry(suggested));
  searchStatus.textContent = country ? colourCountry(country) : `No country called ${typed}. Check the spelling.`;
  if (country) searchInput.value = '';
}

function pickSuggestion(place: Place): void {
  hideSuggestions();
  if (kindNow() === 'visited') {
    void colourTyped(place.name);
    return;
  }
  if (narrow.matches) searchInput.blur();
  searchInput.value = place.name;
  searchResults.replaceChildren();
  searchStatus.textContent = place.label;
  goTo(place);
}

function showSuggestions(): void {
  suggestionList.replaceChildren(
    ...suggestions.map((place, index) => {
      const [item, button] = placeItem(place, () => pickSuggestion(place));
      button.className = index === activeSuggestion ? 'active' : '';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(index === activeSuggestion));
      button.addEventListener('mousedown', (event) => event.preventDefault());
      return item;
    }),
  );
  suggestionList.hidden = suggestions.length === 0;
  searchInput.setAttribute('aria-expanded', String(suggestions.length > 0));
}

export function showRotation(): void {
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

function shortcut(event: KeyboardEvent): boolean {
  return !(event.ctrlKey || event.metaKey || event.altKey) && !(event.target as HTMLElement).closest(EDITABLE_FIELDS);
}

function focusSearch(): void {
  openStep('place');
  searchInput.focus();
  searchInput.select();
}

export function setupView(): void {
  map.on('zoom', showZoom);
  map.on('resize', () => {
    if (state.countryMode) map.setMinZoom(wholeWorldZoom(map));
  });
  map.jumpTo({ ...presetView(preset), bearing: preset.bearing ?? 0 });
  showZoom();
  titleInput.value = state.placeName;
}

export function framePreset(): void {
  map.jumpTo(presetView(preset));
}

function setupLock(): void {
  lockButton.addEventListener('click', () => setLocked(!state.locked));
  zoomInButton.addEventListener('click', () => map.zoomIn({ duration: 300 }));
  zoomOutButton.addEventListener('click', () => map.zoomOut({ duration: 300 }));
  document.addEventListener('keydown', (event) => {
    if (!shortcut(event)) return;
    const key = event.key.toLowerCase();
    if (key === 'l') setLocked(!state.locked);
    if ((event.target as HTMLElement).closest('.maplibregl-canvas-container') || state.locked) return;
    if (key === '+' || key === '=') map.zoomIn({ duration: 300 });
    if (key === '-' || key === '_') map.zoomOut({ duration: 300 });
  });
}

function setupLocate(): void {
  locateButton.addEventListener('click', findLocation);
}

async function frameShown(): Promise<void> {
  searchStatus.textContent = '';
  try {
    const place = (await matchCities(state.placeName)).find(isNear) ?? (await shownPlace());
    if (!place) {
      searchStatus.textContent = `Search for ${state.placeName} first to see all of it.`;
      return;
    }
    lastPlace = place;
    frameArea(place);
  } catch {
    searchStatus.textContent = 'Could not find the edges. Try again in a moment.';
  }
}

function setupFraming(): void {
  for (const [kind, button] of kindButtons) button.addEventListener('click', () => void switchKind(kind));
  outlineButton.addEventListener('click', () => void toggleOutline());
  fitAreaButton.addEventListener('click', () => {
    if (state.outline && !state.countryMode) frameOutline(outlineBounds(state.outline));
    else if (lastPlace) frameArea(lastPlace);
    else void frameShown();
  });
  map.on('moveend', showFraming);
  closeUpButton.addEventListener('click', () => {
    if (!state.countryMode) {
      flyTo(lastPlace?.center ?? map.getCenter().toArray(), CLOSE_UP_ZOOM);
      return;
    }
    const capital = focusCapital;
    if (!capital) return;
    rememberPlace();
    clearSearch();
    goToCapital(capital);
  });
}

function setupSearch(): void {
  searchInput.addEventListener('input', () => {
    clearTimeout(suggestTimer);
    suggestRequest?.abort();
    const query = searchInput.value;
    if (query.trim().length < 2) {
      hideSuggestions();
      return;
    }
    let local: Place[] = [];
    const visiting = kindNow() === 'visited';
    (visiting ? typedCountries(query) : localPlaces(query)).then((found) => {
      if (searchInput.value !== query) return;
      const nearby = found.slice(0, MAXIMUM_SUGGESTIONS);
      local = nearby;
      suggestions = nearby;
      activeSuggestion = -1;
      showSuggestions();
    });
    if (visiting || query.trim().length < 3) return;
    suggestTimer = window.setTimeout(async () => {
      const request = new AbortController();
      suggestRequest = request;
      try {
        const places = await suggestPlaces(query, request.signal);
        if (request.signal.aborted || searchInput.value !== query) return;
        const base = local.length ? local : suggestions;
        const extra = places.filter((place) => !base.some((listed) => samePlace(listed, place)));
        const merged = [...base, ...extra].slice(0, MAXIMUM_SUGGESTIONS);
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
      void loadRegionList();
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
    const query = searchInput.value;
    if (kindNow() === 'visited') {
      const [first] = suggestions.length ? suggestions : await typedCountries(query);
      hideSuggestions();
      if (query.trim()) await colourTyped(query.trim(), first?.name);
      return;
    }
    hideSuggestions();
    if (narrow.matches) searchInput.blur();
    if (!query.trim()) return;
    searchStatus.textContent = 'Searching...';
    searchResults.replaceChildren();
    const city = kindNow() === 'city' ? (await matchCities(query)).find((found) => fold(found.name) === fold(query)) : undefined;
    const country = city ? null : await findCountry(query);
    const whole = city ?? (country ? countryPlace(country) : await wholePlace(query));
    if (whole) {
      if (searchInput.value !== query) return;
      searchStatus.textContent = whole.name;
      await goTo(whole);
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
}

function setupRotation(): void {
  rotateSlider.addEventListener('input', () => rotateTo(Number(rotateSlider.value)));
  straightenButton.addEventListener('click', () => {
    rotateTo(0);
    showRotation();
  });
  requestAnimationFrame(showRotation);
}

function setupSearchShortcuts(): void {
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || !shortcut(event)) return;
    event.preventDefault();
    focusSearch();
  });
  searchInput.addEventListener('focus', () => {
    if (narrow.matches) requestAnimationFrame(() => searchForm.scrollIntoView({ block: 'start' }));
  });
}

export function setupPlace(): void {
  setupLock();
  setupFraming();
  setupSearch();
  setupRotation();
  setupSearchShortcuts();
  setupLocate();
  showFocus();
}
