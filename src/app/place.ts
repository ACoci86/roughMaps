import { LngLat } from 'maplibre-gl';
import { MIN_ZOOM, MAX_ZOOM, COUNTRY_MIN_ZOOM, COUNTRY_MAX_ZOOM } from '../picker';
import { searchPlaces, suggestPlaces, matchCities, loadCities, samePlace, type Place } from '../search';
import { loadCountries, loadCountryData, matchCountries, findCountry, countryPlace, type Country } from '../countries';
import { openStep } from '../panel';
import { posterLayout } from '../poster';
import { $, frame, loading, map, narrow, preset, presetView, settings, state, titleInput, zoomLevel } from './state';
import { setNormalMap, sketchWhenReady } from './redraw';
import { showSummaries } from './look';
import { showHighlightWord, updateCursor } from './extras';

const searchForm = $<HTMLFormElement>('#search-form');
const searchInput = $<HTMLInputElement>('#search');
const searchStatus = $<HTMLParagraphElement>('#search-status');
const searchResults = $<HTMLUListElement>('#search-results');
const suggestionList = $<HTMLUListElement>('#suggestions');
const framing = $<HTMLDivElement>('#framing');
const start = $<HTMLDivElement>('#start');
const fitAreaButton = $<HTMLButtonElement>('#fit-area');
const closeUpButton = $<HTMLButtonElement>('#close-up');
const lockButton = $<HTMLButtonElement>('#lock-button');
const recenterButton = $<HTMLButtonElement>('#recenter-button');
const rotateSlider = $<HTMLInputElement>('#rotate');
const rotateValue = $<HTMLSpanElement>('#rotate-value');
const straightenButton = $<HTMLButtonElement>('#straighten');

const SHACKLE_OPEN = 'M8 10.5V7.5a4 4 0 0 1 7.8-1.2';
const SHACKLE_SHUT = 'M8 10.5V7.5a4 4 0 0 1 8 0v3';
const AREA_MIN_ZOOM = 13;
const SEARCH_MAX_ZOOM = 17;
const CLOSE_UP_ZOOM = 16;
const SUGGEST_DELAY = 200;
const MAX_SUGGESTIONS = 6;
const FIELDS = 'input, textarea, select, [contenteditable="true"]';

let lastPlace: Place | null = null;
let focusCapital: Country['capital'] = null;
let suggestTimer = 0;
let suggestRequest: AbortController | null = null;
let suggestions: Place[] = [];
let activeSuggestion = -1;

function showZoom(): void {
  zoomLevel.textContent = `Zoom ${map.getZoom().toFixed(1)}`;
}

function setLocked(on: boolean): void {
  state.locked = on;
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

export function showRecenter(): void {
  const p = map.project(state.home);
  const box = map.getContainer();
  recenterButton.disabled = Math.hypot(p.x - box.clientWidth / 2, p.y - box.clientHeight / 2) < 2;
}

function flyTo(center: [number, number], zoom: number): void {
  setNormalMap(false);
  state.fresh = true;
  loading.hidden = false;
  const here = map.getCenter();
  const same = Math.abs(here.lng - center[0]) < 1e-6 && Math.abs(here.lat - center[1]) < 1e-6;
  state.home = center;
  if (same && Math.abs(map.getZoom() - zoom) < 0.01) {
    showRecenter();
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
  showHighlightWord();
  closeUpButton.textContent = country ? 'Capital close up' : 'Close up';
}

function frameArea(place: Place): void {
  if (state.countryMode) {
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

export function frameTrip(bounds: [[number, number], [number, number]]): void {
  const [[west, south], [east, north]] = bounds;
  setMode(false);
  const fit = map.cameraForBounds(bounds, { padding: 60 })?.zoom ?? CLOSE_UP_ZOOM;
  flyTo([(west + east) / 2, (south + north) / 2], Math.min(SEARCH_MAX_ZOOM, Math.max(MIN_ZOOM, fit)));
}

function setPlace(place: Place): void {
  state.placeName = place.name;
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
  state.focusCountry = country.names[0];
  focusCapital = country.capital;
  frameArea(place);
}

export async function restoreCountry(name: string | undefined): Promise<void> {
  if (name !== undefined) {
    await loadCountryData();
    const country = name ? await findCountry(name) : null;
    setMode(true);
    state.focusCountry = country?.names[0] ?? null;
    focusCapital = country?.capital ?? null;
    lastPlace = country ? countryPlace(country) : null;
  } else {
    setMode(false);
  }
  framing.hidden = lastPlace === null;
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
      const [item, button] = placeItem(place, () => pickSuggestion(place));
      button.className = i === activeSuggestion ? 'active' : '';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(i === activeSuggestion));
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
  return !(event.ctrlKey || event.metaKey || event.altKey) && !(event.target as HTMLElement).closest(FIELDS);
}

function focusSearch(): void {
  searchInput.focus();
  searchInput.select();
}

export function setupView(): void {
  map.on('zoom', showZoom);
  map.jumpTo({ ...presetView(preset), bearing: preset.bearing ?? 0 });
  showZoom();
  titleInput.value = state.placeName;
}

function setupLock(): void {
  lockButton.addEventListener('click', () => setLocked(!state.locked));
  recenterButton.addEventListener('click', () => map.easeTo({ center: state.home, duration: 600 }));
  map.on('moveend', showRecenter);
  document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() !== 'l' || !shortcut(event)) return;
    setLocked(!state.locked);
  });
}

function setupFraming(): void {
  fitAreaButton.addEventListener('click', () => lastPlace && frameArea(lastPlace));
  closeUpButton.addEventListener('click', () => {
    if (!lastPlace) return;
    if (!state.countryMode) {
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
  $<HTMLButtonElement>('#search-focus').addEventListener('click', focusSearch);
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || !shortcut(event)) return;
    event.preventDefault();
    focusSearch();
  });
  searchInput.addEventListener('focus', () => document.body.classList.add('searching'));
  searchInput.addEventListener('blur', () => document.body.classList.remove('searching'));
}

export function setupPlace(): void {
  setupLock();
  setupFraming();
  setupSearch();
  setupRotation();
  setupSearchShortcuts();
}
