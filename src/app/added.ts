export type Added = {
  key: object;
  name: () => string;
  meta?: () => string;
  icon: () => Element;
  options?: (changed: () => void) => Node[];
  remove: () => void;
};

const ICON = '<svg class="icon" viewBox="0 0 21 21" width="18" height="18" aria-hidden="true">';
const TRASH_ICON = `${ICON}<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" d="M5.5 4.5h10v12a2 2 0 0 1-2 2h-6a2 2 0 0 1-2-2zm5-2a2 2 0 0 1 1.995 1.85l.005.15h-4a2 2 0 0 1 2-2m-7 2h14m-9 3v8m4-8v8"/></svg>`;
const PEN_ICON = `${ICON}<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" d="M17 4a2.12 2.12 0 0 1 0 3l-9.5 9.5l-4 1l1-3.944l9.504-9.552a2.116 2.116 0 0 1 2.864-.125zm-1.5 2.5l1 1"/></svg>`;

let open: object | null = null;

function heading(item: Added, tag: 'button' | 'div'): { element: HTMLElement; refresh: () => void } {
  const element = document.createElement(tag);
  element.className = 'added-name';
  const icon = document.createElement('span');
  icon.className = 'added-icon';
  const text = document.createElement('span');
  text.className = 'added-text';
  const meta = document.createElement('span');
  meta.className = 'added-meta';
  element.append(icon, text, meta);
  const refresh = () => {
    icon.replaceChildren(item.icon());
    text.textContent = item.name();
    meta.textContent = item.meta?.() ?? '';
    element.title = item.name();
  };
  refresh();
  return { element, refresh };
}

function row(list: HTMLUListElement, item: Added): HTMLLIElement {
  const line = document.createElement('li');
  const head = document.createElement('div');
  head.className = 'added-head';
  const { element, refresh } = heading(item, item.options ? 'button' : 'div');
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'remove';
  remove.innerHTML = TRASH_ICON;
  remove.title = 'Remove';
  remove.setAttribute('aria-label', `Remove ${item.name()}`);
  remove.addEventListener('click', item.remove);
  head.append(element, remove);
  line.append(head);
  if (!item.options) return line;

  const shown = open === item.key;
  element.setAttribute('type', 'button');
  element.setAttribute('aria-expanded', String(shown));
  element.insertAdjacentHTML('beforeend', PEN_ICON);
  const options = document.createElement('div');
  options.className = 'added-options';
  options.hidden = !shown;
  options.append(
    ...item.options(() => {
      refresh();
      remove.setAttribute('aria-label', `Remove ${item.name()}`);
    }),
  );
  line.append(options);
  element.addEventListener('click', () => {
    const opening = options.hidden;
    for (const other of list.querySelectorAll<HTMLElement>('.added-options')) other.hidden = true;
    for (const other of list.querySelectorAll('[aria-expanded="true"]')) other.setAttribute('aria-expanded', 'false');
    options.hidden = !opening;
    element.setAttribute('aria-expanded', String(opening));
    open = opening ? item.key : null;
  });
  return line;
}

export function openAdded(key: object): void {
  open = key;
}

export function revealAdded(): void {
  document.querySelector('#added-list [aria-expanded="true"]')?.closest('li')?.scrollIntoView({ block: 'nearest' });
}

export function showAdded(list: HTMLUListElement, items: Added[]): void {
  list.hidden = items.length === 0;
  list.replaceChildren(...items.map((item) => row(list, item)));
}
