import { divisionsOf } from '../countries';
import { loadRegionList } from '../provinces';
import { find, kindNow, state, type Kind } from './state';

type Layer = { row: HTMLElement; toggle: HTMLInputElement; more: HTMLButtonElement | null; options: HTMLElement | null };

const LAYERS: Record<Kind, string[]> = {
  city: ['names', 'drawings', 'hills', 'blocks', 'fields', 'shore'],
  country: ['names', 'regions', 'mountains', 'shore'],
  visited: ['names', 'mountains', 'shore'],
};
const ELSEWHERE: Record<Kind, string> = { city: 'on country maps', country: 'on city maps', visited: 'on other maps' };
const NAMES: Record<Kind, string> = { city: 'Streets, squares and rivers', country: 'Countries, cities and seas', visited: 'Countries and seas' };
const PARTS: Record<string, string> = {
  region: 'regions',
  province: 'provinces',
  state: 'states',
  county: 'counties',
  prefecture: 'prefectures',
  canton: 'cantons',
  country: 'countries',
};
const WITH_THE = /^(Central African|Comoros|Czech|Democratic|Dominican|Federated|Maldives|Netherlands|People's|Philippines|Republic|Seychelles|Turkish|United)|(Islands|Lands|Territories)$/;

const now = find('#layers-now');
const later = find('#layers-later');
const other = find<HTMLDetailsElement>('#layers-other');
const otherName = find('#layers-other-name');
const namesNote = find('#names-note');
const regionsName = find('#regions-name');
const regionsNote = find('#regions-note');
const REGIONS_NAME = regionsName.textContent ?? '';
const REGIONS_NOTE = regionsNote.textContent ?? '';

const layers = new Map<string, Layer>();
const open = new Set<string>();
let arranged: Kind | null = null;

for (const row of document.querySelectorAll<HTMLElement>('.layer')) {
  layers.set(row.dataset.layer!, {
    row,
    toggle: row.querySelector<HTMLInputElement>('.switch')!,
    more: row.querySelector<HTMLButtonElement>('.layer-more'),
    options: row.querySelector<HTMLElement>('.nested'),
  });
}

const capital = (word: string) => word[0].toUpperCase() + word.slice(1);
const withThe = (name: string) => (WITH_THE.test(name) ? `the ${name}` : name);

function regionWords(): { name: string; note: string; ready: boolean } {
  const { focusCountry, focusRegion } = state;
  if (!focusCountry) return { name: REGIONS_NAME, note: REGIONS_NOTE, ready: false };
  const country = withThe(focusCountry);
  const parts = divisionsOf(focusCountry);
  if (!parts.length) return { name: 'Regions', note: `There are none to show for ${country}`, ready: false };
  const counts = new Map<string, number>();
  for (const { kind } of parts) counts.set(kind, (counts.get(kind) ?? 0) + 1);
  const [[kind, most]] = [...counts].sort((first, second) => second[1] - first[1]);
  const word = most > parts.length / 2 ? (PARTS[kind] ?? PARTS.region) : PARTS.region;
  const name = `${capital(word)} of ${country}`;
  if (focusRegion) return { name, note: `Search for ${focusCountry} to see them all`, ready: false };
  return { name, note: counts.size === 1 ? `Draws the ${parts.length} ${word} and their names` : `Draws all ${parts.length} parts and their names`, ready: true };
}

function arrange(kind: Kind): void {
  if (arranged === kind) return;
  arranged = kind;
  const shown = LAYERS[kind];
  const rest = [...layers.keys()].filter((name) => !shown.includes(name));
  now.append(...shown.map((name) => layers.get(name)!.row));
  later.append(...rest.map((name) => layers.get(name)!.row));
  otherName.textContent = `${rest.length} more ${ELSEWHERE[kind]}`;
  other.open = false;
}

export function showLayers(): void {
  const kind = kindNow();
  arrange(kind);
  namesNote.textContent = NAMES[kind];
  const regions = regionWords();
  regionsName.textContent = regions.name;
  regionsNote.textContent = regions.note;
  for (const [name, { row, toggle, more, options }] of layers) {
    const works = LAYERS[kind].includes(name) && (name !== 'regions' || regions.ready);
    toggle.disabled = !works;
    row.classList.toggle('off', !works);
    if (!more || !options) continue;
    const tunable = works && toggle.checked;
    const shown = tunable && open.has(name);
    more.hidden = !tunable;
    more.setAttribute('aria-expanded', String(shown));
    options.hidden = !shown;
  }
}

export async function showRegions(): Promise<void> {
  showLayers();
  if (!state.focusCountry) return;
  await loadRegionList();
  showLayers();
}

export function setupLayers(): void {
  for (const [name, { row, toggle, more }] of layers) {
    if (!more) continue;
    more.addEventListener('click', () => {
      if (!open.delete(name)) open.add(name);
      showLayers();
      if (open.has(name)) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
    toggle.addEventListener('change', () => {
      if (toggle.checked) open.add(name);
      else open.delete(name);
      showLayers();
      if (toggle.checked) row.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }
}
