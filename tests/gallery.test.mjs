import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { GALLERY, LOOK_SETTINGS, PRESETS, presetName } from '../src/presets.ts';
import { LOOK_KINDS } from '../src/kinds.ts';

const slug = (text) =>
  text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const names = PRESETS.map((map) => slug(presetName(map)));
const looks = LOOK_KINDS.flatMap((kind) => kind.looks);

test('every gallery map has its own name', () => {
  assert.equal(new Set(names).size, names.length);
  for (const { name, maps } of GALLERY) assert.ok(maps.length >= 10, `${name} is too small`);
});

test('every gallery map has a wide and a tall picture, and none is left over', () => {
  for (const folder of ['../public/gallery/', '../public/gallery/phone/']) {
    const pictures = readdirSync(new URL(folder, import.meta.url)).filter((file) => file.endsWith('.webp'));
    assert.deepEqual(pictures.sort(), names.map((name) => `${name}.webp`).sort());
  }
});

test('the gallery shows every look', () => {
  const used = new Set(PRESETS.map((map) => map.style));
  assert.deepEqual([...used].sort(), [...looks].sort());
  assert.deepEqual(Object.keys(LOOK_SETTINGS).sort(), [...looks].sort());
});

test('example pins, routes and colours are complete', () => {
  for (const map of PRESETS) {
    for (const pin of map.pins ?? []) assert.ok(pin.note && pin.icon && pin.color && pin.lngLat.length === 2, presetName(map));
    for (const route of map.routes ?? []) assert.ok(route.points.length > 1 && route.color, presetName(map));
    for (const land of map.highlights ?? []) assert.ok((land.name || map.country === undefined) && land.color && land.lngLat.length === 2, presetName(map));
  }
});

test('the pages only use gallery pictures that are there', () => {
  const pages = ['../README.md', '../index.html'].map((file) => readFileSync(new URL(file, import.meta.url), 'utf8')).join('\n');
  for (const [, name] of pages.matchAll(/gallery\/([\w-]+)\.webp/g)) assert.ok(names.includes(name), `${name} is missing`);
  const saved = readdirSync(new URL('../public/landing/', import.meta.url)).filter((file) => file.startsWith('place-'));
  for (const file of saved) assert.ok(pages.includes(`/landing/${file}`), `${file} is not used`);
  for (const [, file] of pages.matchAll(/\/landing\/(place-[\w-]+\.webp)/g)) assert.ok(saved.includes(file), `${file} is missing`);
});
