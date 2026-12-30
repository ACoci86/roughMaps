import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { build } from 'vite';
import { features, HEIGHT, highlights, map, pins, routes, terrain, WIDTH } from './town.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const saved = `${root}tests/looks/`;
const failed = `${root}tests/failed/`;
const bundle = `${root}node_modules/.looks/`;
const update = process.env.UPDATE_LOOKS === '1';
const FONT = 'Hershey Sans';
const CHANNEL = 12;
const ALLOWED = 10;
const ids = readdirSync(`${root}src/styles/roughmaps`)
  .filter((name) => name.endsWith('.json'))
  .map((name) => name.slice(0, -5));

const OSM = '© OpenStreetMap contributors';
const plainText = new Set();

function makeCanvas(width = 300, height = 150) {
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.strokeText = () => {};
  ctx.fillText = (text) => void plainText.add(text);
  ctx.measureText = (text) => {
    const size = Number(ctx.font.match(/([\d.]+)px/)?.[1] ?? 10);
    const width = text.length * size * 0.5;
    return { width, actualBoundingBoxLeft: 0, actualBoundingBoxRight: width, actualBoundingBoxAscent: size * 0.8, actualBoundingBoxDescent: size * 0.2 };
  };
  return canvas;
}

function seeded() {
  let state = 1;
  return () => {
    state = Math.imul(48271, state) & 0x7fffffff;
    return state / 0x80000000;
  };
}

const realRandom = Math.random;

before(async () => {
  globalThis.document = { createElement: () => makeCanvas(), querySelector: () => null, fonts: { load: async () => [] } };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.fetch = async (url) => {
    if (url !== '/hershey.json') throw new Error(`the drawing code asked for ${url}`);
    return new Response(readFileSync(`${root}public/hershey.json`));
  };
  await build({
    root,
    configFile: false,
    publicDir: false,
    logLevel: 'error',
    ssr: { noExternal: true },
    build: {
      ssr: `${root}tests/drawing.ts`,
      outDir: bundle,
      emptyOutDir: true,
      rolldownOptions: { output: { entryFileNames: 'drawing.mjs' } },
    },
  });
  if (update) rmSync(saved, { recursive: true, force: true });
  rmSync(failed, { recursive: true, force: true });
  mkdirSync(saved, { recursive: true });
});

after(() => {
  Math.random = realRandom;
});

async function draw(id) {
  plainText.clear();
  const { prepareScene, drawSketch, DEFAULT_SETTINGS, STYLES } = await import(`${bundle}drawing.mjs?${id}`);
  const style = STYLES.find((s) => s.id === id);
  assert.ok(style, `no look is called ${id}`);
  Math.random = seeded();
  const scene = prepareScene(map, features, 'Testford');
  Object.assign(scene, { pins, routes, highlights, terrain: style.terrain ? terrain() : undefined });
  const settings = { ...DEFAULT_SETTINGS, labelFont: FONT, titleFont: FONT, coordsFont: FONT, terrain: style.terrain ?? 'none' };
  const canvas = makeCanvas(WIDTH, HEIGHT);
  assert.ok(await drawSketch(canvas, scene, style, settings, { width: WIDTH, height: HEIGHT }));
  const texts = [...plainText].filter((text) => text.trim());
  assert.deepEqual(texts, [OSM], 'only the OpenStreetMap credit may need a system font, and it must always be there');
  return canvas;
}

async function difference(drawn, file) {
  const picture = await loadImage(readFileSync(file));
  if (picture.width !== drawn.width || picture.height !== drawn.height) return { count: Infinity, canvas: drawn };
  const old = createCanvas(drawn.width, drawn.height).getContext('2d');
  old.drawImage(picture, 0, 0);
  const a = old.getImageData(0, 0, drawn.width, drawn.height).data;
  const b = drawn.getContext('2d').getImageData(0, 0, drawn.width, drawn.height).data;
  const canvas = createCanvas(drawn.width, drawn.height);
  const ctx = canvas.getContext('2d');
  const marks = ctx.createImageData(drawn.width, drawn.height);
  let count = 0;
  for (let i = 0; i < a.length; i += 4) {
    const off = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > CHANNEL;
    if (off) count++;
    marks.data.set(off ? [230, 30, 30, 255] : [b[i] / 4 + 191, b[i + 1] / 4 + 191, b[i + 2] / 4 + 191, 255], i);
  }
  ctx.putImageData(marks, 0, 0);
  return { count, canvas };
}

for (const id of ids) {
  test(id, async () => {
    const canvas = await draw(id);
    const file = `${saved}${id}.webp`;
    if (update) {
      writeFileSync(file, canvas.toBuffer('image/webp', 100));
      return;
    }
    assert.ok(existsSync(file), 'this look has no saved picture. Run npm run test:update');
    const result = await difference(canvas, file);
    if (result.count <= ALLOWED) return;
    mkdirSync(failed, { recursive: true });
    writeFileSync(`${failed}${id}.png`, canvas.toBuffer('image/png'));
    writeFileSync(`${failed}${id}-diff.png`, result.canvas.toBuffer('image/png'));
    assert.fail(`${result.count} pixels changed, see tests/failed/${id}-diff.png`);
  });
}

test('tunnels, county borders and far airports follow the zoom', async () => {
  const { prepareScene } = await import(`${bundle}drawing.mjs?zoom`);
  const near = prepareScene(map, features, 'Testford');
  const far = prepareScene({ ...map, getZoom: () => 11 }, features, 'Testford');
  assert.deepEqual([near.railTunnels.length, near.counties.length, near.flowers.length], [0, 0, 2]);
  assert.deepEqual([far.railTunnels.length, far.counties.length, far.flowers.length], [1, 1, 0]);
  assert.equal(prepareScene({ ...map, getZoom: () => 7 }, features, 'Testford').airports.length, 0);
});

test('towns are shaded only from far, and helicopter pads show only near', async () => {
  const { prepareScene } = await import(`${bundle}drawing.mjs?towns`);
  const near = prepareScene(map, features, 'Testford');
  const far = prepareScene({ ...map, getZoom: () => 12 }, features, 'Testford');
  assert.deepEqual([near.settled.length, near.helipads.length], [0, 1]);
  assert.deepEqual([far.settled.length, far.helipads.length], [1, 0]);
  assert.deepEqual(near.airports.map((airport) => airport.name), ['Airport']);
  assert.equal(near.dryLakes.length, 1);
  assert.equal(near.roads.filter((road) => road.unfinished).length, 1);
});

test('road tunnels, motorway exits and famous places are read from the map', async () => {
  const { prepareScene } = await import(`${bundle}drawing.mjs?sights`);
  const near = prepareScene(map, features, 'Testford');
  const far = prepareScene({ ...map, getZoom: () => 10 }, features, 'Testford');
  assert.equal(near.roadTunnels.length, 1);
  assert.equal(near.roads.length, features.roads.length - 1);
  assert.deepEqual(near.exits.map((exit) => exit.name), ['9', '9', '12A']);
  assert.equal(far.exits.length, 0);
  assert.deepEqual(near.pois.filter((poi) => poi.fame >= 8).map((poi) => poi.name), ['Test Arena']);
});

test('a fountain without its own water gets no name', async () => {
  const { prepareScene, layoutLabels, Placer } = await import(`${bundle}drawing.mjs?names`);
  const scene = prepareScene(map, features, 'Testford');
  const pen = createCanvas(10, 10).getContext('2d');
  const names = layoutLabels(pen, scene, new Placer(scene.width, scene.height), 1, 'Gaegu').map(({ glyphs }) => glyphs.map((glyph) => glyph.text).join(''));
  assert.ok(names.includes('Round Pond'));
  assert.ok(names.includes('Test Arena'));
  assert.ok(!names.includes('Dry Fountain'));
  assert.ok(!names.includes('Little Old Fountain'));
});

test('a station is named once, long names take two lines, small offices stay out', async () => {
  const { prepareScene, layoutLabels, Placer } = await import(`${bundle}drawing.mjs?stations`);
  const scene = prepareScene(map, features, 'Testford');
  const pen = createCanvas(10, 10).getContext('2d');
  scene.airports = [{ name: 'Aeroporto Internazionale di Testford - Cristoforo Colombo', kind: 'international', points: [[240, 500]] }];
  const labels = layoutLabels(pen, scene, new Placer(scene.width, scene.height), 1, 'Gaegu').map(({ glyphs }) => glyphs.map((glyph) => glyph.text));
  const names = labels.map((lines) => lines.join(''));
  assert.ok(names.includes('Test Central'));
  assert.ok(!names.includes('Central'));
  assert.ok(labels.some(([first, second]) => first === 'Aeroporto Internazionale di Testford' && second === 'Cristoforo Colombo'));
  assert.ok(!scene.pois.some((poi) => poi.name === 'Small Council Office'));
  assert.deepEqual([scene.grounds.length, scene.military.length], [1, 1]);
});

test('ferry lines side by side become one', async () => {
  const { prepareScene, sceneFerries } = await import(`${bundle}drawing.mjs?ferries`);
  const scene = prepareScene(map, features, 'Testford');
  assert.deepEqual([scene.ferries.length, sceneFerries(scene).length], [2, 1]);
});

test('water stored twice in the map is drawn once', async () => {
  const { prepareScene } = await import(`${bundle}drawing.mjs?water`);
  assert.equal(prepareScene(map, features, 'Testford').waterParts.length, features.water.length - 1);
});

test('tracks side by side become one from far, and tracks end to end stay whole', async () => {
  const { sceneTracks } = await import(`${bundle}drawing.mjs?tracks`);
  const track = (...points) => ({ kind: 'rail', shape: [{ points, closed: false }] });
  const long = (list) => list.flatMap((entry) => entry.shape).reduce((sum, { points }) => sum + Math.abs(points.at(-1)[0] - points[0][0]), 0);
  const beside = [track([0, 50], [200, 50]), track([0, 53], [199, 53])];
  const joined = [track([0, 50], [100, 50]), track([100, 50], [109, 50]), track([109, 50], [112, 50]), track([112, 50], [200, 50])];
  assert.equal(long(sceneTracks({ zoom: 11, railways: beside })), 200);
  assert.equal(long(sceneTracks({ zoom: 11, railways: joined })), 200);
  assert.equal(long(sceneTracks({ zoom: 15, railways: beside })), 399);
});

test('letters with accents keep the map font', async () => {
  const { canDrawAccents, withoutAccents } = await import(`${bundle}drawing.mjs?accents`);
  assert.ok(canDrawAccents('Bóthar na Trá, Vík, Zürich, Straße'));
  assert.equal(withoutAccents('Bóthar na Trá'), 'Bothar na Tra');
  assert.ok(!canDrawAccents('Hạ Long'));
});

test('every saved picture still has a look', () => {
  const pictures = readdirSync(saved).map((name) => name.slice(0, -5));
  assert.deepEqual(pictures.filter((id) => !ids.includes(id)), []);
});
