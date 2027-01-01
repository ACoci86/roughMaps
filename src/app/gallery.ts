import { STYLES, tinted } from '../styles';
import { GALLERY, PRESETS, presetName, type Preset } from '../presets';
import { buildChips } from '../panel';
import { styleSwatch } from '../swatch';
import { slug } from '../export';
import { find, closeOnBackdrop, exportStatus, phone, presetSettings, presetView, state } from './state';
import { applyConfig } from './download';
import { paperConfig } from './paper';
import { rememberPlace } from './place';

const dialog = find<HTMLDialogElement>('#gallery-dialog');
const list = find<HTMLUListElement>('#gallery-list');
const groups = find<HTMLDivElement>('#gallery-kinds');

type Example = { lngLat?: [number, number]; points?: [number, number][]; note?: string; name?: string };

const exampleKey = ({ lngLat, points, note, name }: Example) => JSON.stringify([lngLat ?? points, note ?? name ?? '']);
const EXAMPLES = new Set(PRESETS.flatMap(({ pins = [], routes = [], highlights = [] }) => [...pins, ...routes, ...highlights].map(exampleKey)));

function withExamples<Item extends Example>(own: Item[], examples: Item[] = []): Item[] {
  return [...own.filter((item) => !EXAMPLES.has(exampleKey(item))), ...structuredClone(examples)];
}

function mixed(): Preset[] {
  return GALLERY.flatMap(({ maps }) => maps.map((chosen, index) => ({ chosen, turn: (index + 0.5) / maps.length })))
    .sort((one, other) => one.turn - other.turn)
    .map(({ chosen }) => chosen);
}

function presetStyle(chosen: Preset) {
  const style = STYLES.find((look) => look.id === chosen.style) ?? STYLES[0];
  return style.tint ? tinted(style, chosen.tint ?? style.tint) : style;
}

function galleryItem(chosen: Preset): HTMLLIElement {
  const style = presetStyle(chosen);
  const button = document.createElement('button');
  button.type = 'button';
  const chip = document.createElement('span');
  chip.className = 'chip photo';
  const picture = document.createElement('img');
  picture.src = `/gallery/${phone ? 'phone/' : ''}${slug(presetName(chosen))}.webp`;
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
  name.textContent = presetName(chosen);
  const look = document.createElement('small');
  look.textContent = style.name;
  button.append(chip, name, look);
  button.addEventListener('click', () => openPreset(chosen));
  const item = document.createElement('li');
  item.append(button);
  return item;
}

function buildGallery(): void {
  const items = new Map(mixed().map((chosen) => [chosen, galleryItem(chosen)]));
  const everything = [...items.values()];
  list.classList.toggle('tall', phone);
  list.replaceChildren(...everything);
  buildChips(groups, ['All', ...GALLERY.map(({ name }) => name)], (index) => {
    list.replaceChildren(...(index ? GALLERY[index - 1].maps.map((chosen) => items.get(chosen)!) : everything));
    list.scrollTop = 0;
  });
}

async function openPreset(chosen: Preset): Promise<void> {
  dialog.close();
  rememberPlace();
  await applyConfig({
    app: 'roughMaps',
    version: 1,
    place: chosen.place,
    title: presetName(chosen),
    pins: withExamples(state.pins, chosen.pins),
    routes: withExamples(state.routes, chosen.routes),
    highlights: withExamples(state.highlights, chosen.highlights),
    ...presetView(chosen),
    bearing: chosen.bearing ?? 0,
    style: chosen.style,
    ...(chosen.tint ? { tint: chosen.tint } : {}),
    settings: presetSettings(chosen),
    ...paperConfig(true),
    ...(chosen.country === undefined ? {} : { country: chosen.country }),
    ...(chosen.region ? { region: chosen.region } : {}),
  });
  exportStatus.textContent = `Opened ${presetName(chosen)}`;
}

export const galleryOpen = (): boolean => dialog.open;

export function showGallery(): void {
  if (!list.childElementCount) buildGallery();
  dialog.showModal();
}

export function setupGallery(onClose: () => void): void {
  closeOnBackdrop(dialog);
  dialog.addEventListener('close', onClose);
}
