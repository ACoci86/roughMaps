import { setupSteps } from '../panel';
import { find } from './state';
import { galleryOpen, setupGallery, showGallery } from './gallery';

const TEXT_FIELD = 'input[type="search"], input[type="text"]';

const panel = find('#panel');
const navigationLinks = [...document.querySelectorAll<HTMLButtonElement>('.nav-link')];
const menu = find<HTMLDivElement>('#menu');
const menuButton = find<HTMLButtonElement>('#menu-button');

function showNavigation(): void {
  const current = galleryOpen() ? 'gallery' : '';
  for (const link of navigationLinks) {
    const active = link.dataset.nav === current;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
}

function showMenu(open: boolean): void {
  menu.classList.toggle('open', open);
  menuButton.setAttribute('aria-expanded', String(open));
}

function setupMenu(): void {
  menuButton.addEventListener('click', () => showMenu(!menu.classList.contains('open')));
  menu.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('button, a')) showMenu(false);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!(event.target as HTMLElement).closest('#menu, #menu-button')) showMenu(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.classList.contains('open')) return;
    showMenu(false);
    menuButton.focus();
  });
}

export function setupNavigation(): void {
  setupSteps(showNavigation);

  for (const link of navigationLinks) {
    link.addEventListener('click', () => {
      if (link.dataset.nav === 'gallery') showGallery();
      showNavigation();
    });
  }
  setupGallery(showNavigation);
  setupMenu();

  panel.addEventListener('focusin', (event) => {
    if ((event.target as HTMLElement).matches(TEXT_FIELD)) document.body.classList.add('typing');
  });
  panel.addEventListener('focusout', () => {
    window.setTimeout(() => {
      if (!document.activeElement?.matches(TEXT_FIELD)) document.body.classList.remove('typing');
    }, 250);
  });
}
