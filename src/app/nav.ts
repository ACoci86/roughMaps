import { STYLES, tinted } from '../styles';
import { PRESETS, type Preset } from '../presets';
import { setupSteps } from '../panel';
import { styleSwatch } from '../swatch';
import { slug } from '../export';
import { $, closeOnBackdrop, exportStatus, phone, preset, presetSettings, presetView, state } from './state';
import { applyConfig } from './download';
import { paperConfig } from './paper';

const TEXT_FIELD = 'input[type="search"], input[type="text"]';

const panel = $('#panel');
const navLinks = [...document.querySelectorAll<HTMLButtonElement>('.nav-link')];
const galleryDialog = $<HTMLDialogElement>('#gallery-dialog');
const galleryList = $<HTMLUListElement>('#gallery-list');
const tryPlaces = $<HTMLDivElement>('#try-places');

function showNav(): void {
  const current = galleryDialog.open ? 'gallery' : '';
  for (const link of navLinks) {
    const on = link.dataset.nav === current;
    link.classList.toggle('active', on);
    if (on) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function presetStyle(chosen: Preset) {
  const style = STYLES.find((s) => s.id === chosen.style) ?? STYLES[0];
  return style.tint ? tinted(style, chosen.tint ?? style.tint) : style;
}

function buildGallery(): void {
  galleryList.classList.toggle('tall', phone);
  galleryList.replaceChildren(
    ...PRESETS.map((chosen) => {
      const style = presetStyle(chosen);
      const button = document.createElement('button');
      button.type = 'button';
      const chip = document.createElement('span');
      chip.className = 'chip photo';
      const picture = document.createElement('img');
      picture.src = `/gallery/${phone ? 'phone/' : ''}${slug(chosen.place)}.webp`;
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
      name.textContent = chosen.place;
      const look = document.createElement('small');
      look.textContent = style.name;
      button.append(chip, name, look);
      button.addEventListener('click', () => openPreset(chosen));
      const item = document.createElement('li');
      item.append(button);
      return item;
    }),
  );
}

async function openPreset(chosen: Preset): Promise<void> {
  galleryDialog.close();
  await applyConfig({
    app: 'roughMaps',
    version: 1,
    place: chosen.place,
    title: chosen.place,
    pins: state.pins,
    routes: state.routes,
    highlights: state.highlights,
    ...presetView(chosen),
    bearing: chosen.bearing ?? 0,
    style: chosen.style,
    ...(chosen.tint ? { tint: chosen.tint } : {}),
    settings: presetSettings(chosen),
    ...paperConfig(true),
  });
  exportStatus.textContent = `Opened ${chosen.place}`;
}

export function setupNav(): void {
  setupSteps(showNav);

  for (const link of navLinks) {
    link.addEventListener('click', () => {
      if (link.dataset.nav === 'gallery') {
        if (!galleryList.childElementCount) buildGallery();
        galleryDialog.showModal();
      }
      showNav();
    });
  }
  closeOnBackdrop(galleryDialog);
  galleryDialog.addEventListener('close', showNav);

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

  panel.addEventListener('focusin', (event) => {
    if ((event.target as HTMLElement).matches(TEXT_FIELD)) document.body.classList.add('typing');
  });
  panel.addEventListener('focusout', () => {
    window.setTimeout(() => {
      if (!document.activeElement?.matches(TEXT_FIELD)) document.body.classList.remove('typing');
    }, 250);
  });
}
