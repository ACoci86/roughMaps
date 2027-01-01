import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const page = readFileSync(new URL('../app.html', import.meta.url), 'utf8');
const folder = new URL('../src/app/', import.meta.url);
const code = readdirSync(folder).map((name) => readFileSync(new URL(name, folder), 'utf8')).join('\n');
const settings = readFileSync(new URL('../src/sketch/settings.ts', import.meta.url), 'utf8');

const all = (text, pattern) => [...text.matchAll(pattern)].map((match) => match[1]);
const ids = all(page, / id="([^"]+)"/g);

const SELECTS = {
  fillStyle: 'fill-style',
  titleFont: 'title-font',
  titleLayout: 'title-layout',
  labelFont: 'label-font',
  labelLanguage: 'label-language',
  coordsFont: 'coords-font',
  terrain: 'terrain',
  tilt: 'tilt',
};

test('every setting has a control in the panel', () => {
  const defaults = settings.slice(settings.indexOf('DEFAULT_SETTINGS'));
  const keys = all(defaults.slice(0, defaults.indexOf('\n}')), /^ {2}(\w+):/gm);
  assert.ok(keys.length > 35);
  const shown = new Set(all(page, /data-(?:setting|area-fill|area-density)="(\w+)"/g));
  for (const key of keys) assert.ok(shown.has(key) || ids.includes(SELECTS[key]), `${key} has no control`);
});

test('every part the code looks for is on the page once', () => {
  assert.equal(new Set(ids).size, ids.length);
  for (const id of all(code, /find(?:<\w+>)?\('#([\w-]+)[ ']/g)) assert.ok(ids.includes(id), `#${id} is missing`);
});

test('each tab opens its own part of the panel', () => {
  const tabs = all(page, /class="rail-tab" id="tab-(\w+)"/g);
  assert.deepEqual(tabs, ['place', 'look', 'details', 'add', 'poster']);
  for (const tab of tabs) assert.ok(ids.includes(`step-${tab}`));
});

test('every layer has a row, a switch and a picture', () => {
  const rows = all(page, /data-layer="(\w+)"/g);
  const lists = readFileSync(new URL('layers.ts', folder), 'utf8').match(/const LAYERS[^;]+;/)[0];
  const used = new Set(all(lists, /'(\w+)'/g));
  assert.deepEqual([...used].sort(), [...rows].sort());
  for (const row of rows) assert.ok(ids.includes(`show-${row}`), `${row} has no switch`);
});

test('every picture in the panel is there', () => {
  const pictures = all(page + code, /\/panel\/([\w-]+\.webp)/g);
  const saved = readdirSync(new URL('../public/panel/', import.meta.url));
  for (const picture of pictures) assert.ok(saved.includes(picture), `${picture} is missing`);
  for (const picture of saved) assert.ok(pictures.includes(picture), `${picture} is not used`);
});
