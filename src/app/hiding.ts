import type { Scene } from '../sketch';
import { signAt, type Sign } from '../signs';
import { exportStatus, find, frame, map, state } from './state';
import { longitudeLatitudeAt, project } from './points';
import { redraw } from './redraw';

const menu = find<HTMLDivElement>('#sign-menu');
const menuName = find<HTMLSpanElement>('#sign-name');
const menuButton = find<HTMLButtonElement>('#sign-hide');
const hiddenList = find<HTMLUListElement>('#hidden-list');

const EYE_ICON =
  '<svg class="icon" viewBox="0 0 21 21" width="16" height="16" aria-hidden="true">' +
  '<g fill="none" fill-rule="evenodd" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 16q4.695 0 8.5-5.5Q15.195 5 10.5 5T2 10.5Q5.805 16 10.5 16"/><path d="M10.5 7q.277 0 .543.042a2.5 2.5 0 0 0 2.915 2.916q.042.264.042.542A3.5 3.5 0 1 1 10.5 7"/></g></svg>';
const MENU_GAP = 10;
const MENU_MARGIN = 8;

let chosen: Sign | null = null;

export function placedHidden() {
  return state.hidden.map(({ name, lngLat }) => ({ name, at: lngLat ? project(lngLat) : null }));
}

function refreshHidden(): void {
  showHidden();
  if (!state.scene) return;
  state.scene.hidden = placedHidden();
  redraw();
}

export function showHidden(): void {
  hiddenList.replaceChildren(
    ...state.hidden.map((hidden) => {
      const text = document.createElement('span');
      text.textContent = hidden.name;
      text.title = hidden.name;
      const show = document.createElement('button');
      show.type = 'button';
      show.className = 'show-again';
      show.innerHTML = `${EYE_ICON}<span>Show</span>`;
      show.setAttribute('aria-label', `Show ${hidden.name} again`);
      show.addEventListener('click', () => {
        state.hidden = state.hidden.filter((other) => other !== hidden);
        refreshHidden();
      });
      const item = document.createElement('li');
      item.append(text, show);
      return item;
    }),
  );
}

export function clearHidden(): void {
  state.hidden = [];
  showHidden();
}

export function hideSign(sign: Sign): void {
  state.hidden = [...state.hidden, { name: sign.name, ...(sign.at ? { lngLat: longitudeLatitudeAt(sign.at) } : {}) }];
  exportStatus.textContent = `${sign.name} is hidden. You can show it again in Layers.`;
  refreshHidden();
}

export function closeSignMenu(): void {
  chosen = null;
  menu.hidden = true;
}

export function openSignMenu(scene: Scene, point: [number, number], event: MouseEvent): boolean {
  closeSignMenu();
  const sign = signAt(scene, point);
  if (!sign) return false;
  chosen = sign;
  menuName.textContent = sign.name;
  menuButton.setAttribute('aria-label', `Hide ${sign.name}`);
  menu.hidden = false;
  const box = frame.getBoundingClientRect();
  const half = menu.offsetWidth / 2 + MENU_MARGIN;
  const x = Math.min(box.width - half, Math.max(half, event.clientX - box.left));
  const above = event.clientY - box.top - MENU_GAP - menu.offsetHeight;
  menu.style.left = `${Math.round(x - menu.offsetWidth / 2)}px`;
  menu.style.top = `${Math.round(above > MENU_MARGIN ? above : event.clientY - box.top + MENU_GAP * 2)}px`;
  return true;
}

export function setupHiding(): void {
  menuButton.addEventListener('click', () => {
    const sign = chosen;
    closeSignMenu();
    if (sign) hideSign(sign);
  });
  map.on('movestart', closeSignMenu);
  document.addEventListener('pointerdown', (event) => {
    if (!menu.hidden && !menu.contains(event.target as Node)) closeSignMenu();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeSignMenu();
  });
}
