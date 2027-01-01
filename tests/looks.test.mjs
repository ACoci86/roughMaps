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

test('a city name near the edge moves inwards, and a station named like its town shows only the train', async () => {
  const { prepareScene, layoutLabels, Placer } = await import(`${bundle}drawing.mjs?edge`);
  const scene = prepareScene(map, features, 'Testford');
  const pen = createCanvas(10, 10).getContext('2d');
  const labels = layoutLabels(pen, scene, new Placer(scene.width, scene.height), 1, 'Gaegu');
  const named = (name) => labels.filter(({ glyphs }) => glyphs.map((glyph) => glyph.text).join('') === name);
  const [{ centerX, width }] = named('Edgeville')[0].glyphs;
  assert.ok(centerX + width / 2 < scene.width && centerX < 462);
  assert.equal(named('Littleham').length, 1);
  assert.equal(named('Littleham')[0].mark, undefined);
  assert.equal(labels.filter(({ glyphs, mark }) => !glyphs.length && mark?.kind === 'station').length, 1);
});

test('names keep a gap, and a crowd of neighbourhoods is thinned out', async () => {
  const { prepareScene, layoutLabels, Placer } = await import(`${bundle}drawing.mjs?crowd`);
  const scene = { ...prepareScene(map, features, 'Testford'), peaks: [], stations: [] };
  const pen = createCanvas(10, 10).getContext('2d');
  const spots = Array.from({ length: 144 }, (_, index) => [40 + (index % 6) * 80, 20 + Math.floor(index / 6) * 54]);
  const placed = (count) => {
    const places = spots.slice(0, count).map((spot, index) => ({ name: `Part ${index}`, kind: 'neighbourhood', points: [spot] }));
    return layoutLabels(pen, { ...scene, places }, new Placer(scene.width, scene.height), 1, 'Gaegu').filter(({ role }) => role === 'place').length;
  };
  assert.equal(placed(24), 24);
  assert.ok(placed(144) < 40);
  const beside = (gap) => {
    pen.font = '700 22px "Gaegu", "Gaegu", "Patrick Hand", "LXGW WenKai TC", sans-serif';
    const wide = pen.measureText('Longtown').width;
    const places = [0, wide + gap].map((shift, index) => ({ name: 'Longtown'.slice(0, 8 - index), kind: 'village', points: [[120 + shift, 660]] }));
    return layoutLabels(pen, { ...scene, places }, new Placer(scene.width, scene.height), 1, 'Gaegu').filter(({ role }) => role === 'place').length;
  };
  assert.equal(beside(0), 1);
  assert.equal(beside(30), 2);
});

test('army fences stay on land, and a cliff across water becomes a waterfall', async () => {
  const { prepareScene, sceneFalls, sceneFences } = await import(`${bundle}drawing.mjs?falls`);
  const box = (left, top, right, bottom) => [{ points: [[left, top], [right, top], [right, bottom], [left, bottom]], closed: true }];
  const base = { width: 400, height: 400, zoom: 15, military: [box(100, 100, 300, 300)] };
  const [whole] = sceneFences({ ...base, water: [] });
  assert.equal(whole[0].points.length, 5);
  const cut = sceneFences({ ...base, water: [box(200, 0, 400, 400)] });
  assert.equal(cut.length, 1);
  assert.ok(cut[0][0].points.every(([x]) => x < 200));
  assert.ok(cut[0][0].points.length > 80);
  const scene = prepareScene(map, features, 'Testford');
  assert.equal(scene.cliffs.length, 2);
  assert.equal(sceneFalls(scene).length, 1);
});

test('airports have no trees, low tide sand stays in the sea, and car park rows have no names', async () => {
  const { prepareScene, sceneShallows, spotsFor } = await import(`${bundle}drawing.mjs?coast`);
  const scene = prepareScene(map, features, 'Testford');
  const inside = ([x, y]) => x > 355 && x < 435 && y > 132 && y < 190;
  assert.equal(spotsFor(scene).green.filter(inside).length, 0);
  assert.ok(spotsFor({ ...scene, airfields: [] }).green.some(inside));
  const { rows, dots } = sceneShallows(scene);
  assert.ok(rows.length > 20 && dots.length > 20);
  assert.ok([...rows, ...dots].every(({ x, y }) => y > 1130 && x < 235));
  assert.equal(sceneShallows({ ...scene, sea: [] }).rows.length, 0);
  const streets = scene.streetNames.map((label) => label.name);
  assert.ok(streets.includes('Back Lane') && !streets.includes('Row B5'));
});

test('sea park borders stop at the shore, and rivers have no name in open sea', async () => {
  const { prepareScene, sceneReserves, layoutLabels, Placer } = await import(`${bundle}drawing.mjs?sea`);
  const box = (left, top, right, bottom) => [{ points: [[left, top], [right, top], [right, bottom], [left, bottom]], closed: true }];
  const base = { width: 400, height: 400, zoom: 15, reserves: [box(100, 100, 300, 300)], water: [box(0, 0, 400, 400)] };
  assert.equal(sceneReserves(base).length, 1);
  assert.equal(sceneReserves({ ...base, sea: [box(0, 0, 400, 400)] }).length, 0);
  const scene = prepareScene(map, features, 'Testford');
  const pen = createCanvas(10, 10).getContext('2d');
  const named = (sea) => layoutLabels(pen, { ...scene, sea }, new Placer(scene.width, scene.height), 1, 'Gaegu').some(({ glyphs }) => glyphs.map((glyph) => glyph.text).join('') === 'River Plume');
  assert.ok(named(scene.sea));
  assert.ok(!named([box(-20, 0, 500, 700)]));
});

test('mountains sit on the ridgelines, and the height chart leaves the route free', async () => {
  const { prepareScene, scenePeaks, ridgeLines, clearestBox } = await import(`${bundle}drawing.mjs?ridges`);
  const scene = prepareScene(map, features, 'Testford');
  const land = terrain();
  const [peak] = scenePeaks({ ...scene, terrain: land });
  assert.ok(peak.point[1] < scene.peaks[0].point[1] - 20);
  const nearest = Math.min(...ridgeLines(land).flat().map(([x, y]) => Math.hypot(x - peak.point[0], y - peak.point[1])));
  assert.ok(nearest < 10);
  const area = { left: 0, top: 0, right: 600, bottom: 400 };
  const usual = [14, 276, 194, 344];
  assert.deepEqual(clearestBox(usual, area, [], []), usual);
  assert.deepEqual(clearestBox(usual, area, [[10, 10, 90, 100]], [[60, 300]]), [14, 108, 194, 176]);
  assert.deepEqual(clearestBox(usual, area, [], [[60, 340], [60, 50]]), [406, 14, 586, 82]);
});

test('a close country map has the finer lakes, and every capital has a name', async () => {
  const { findLocator, loadCountryData, loadDetails, prepareCountryScene, layoutLabels, Placer } = await import(`${bundle}drawing.mjs?country`);
  const asked = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(readFileSync(`${root}public${url}`));
  const view = (center, zoom) => {
    const world = 512 * 2 ** zoom;
    const project = ([longitude, latitude]) => ({ x: 480 + ((longitude - center[0]) / 360) * world, y: 320 - ((latitude - center[1]) / 360) * world * 1.45 });
    const reach = [(480 / world) * 360, (320 / world / 1.45) * 360];
    return {
      getContainer: () => ({ clientWidth: 960, clientHeight: 640 }),
      getCenter: () => ({ toArray: () => center }),
      getZoom: () => zoom,
      getBearing: () => 0,
      getBounds: () => ({ getWest: () => center[0] - reach[0], getEast: () => center[0] + reach[0], getSouth: () => center[1] - reach[1], getNorth: () => center[1] + reach[1] }),
      project,
    };
  };
  await loadCountryData();
  const close = view([8.2, 46.8], 7);
  const rough = prepareCountryScene(close, 'Switzerland', '').lakes.length;
  await loadDetails(close);
  const scene = prepareCountryScene(close, 'Switzerland', '');
  assert.ok(scene.lakes.length > rough + 5);
  assert.ok(scene.waterNames.every((label) => label.name !== 'Lago di Como' || label.points[0][0] > 500));
  const pen = createCanvas(10, 10).getContext('2d');
  const written = (country) => {
    const placer = new Placer(960, 640);
    placer.add(country.towns.map(({ point: [x, y] }) => [x - 7, y - 7, x + 7, y + 7]));
    return layoutLabels(pen, country, placer, 1, 'Gaegu').map(({ glyphs }) => glyphs.map((glyph) => glyph.text).join(''));
  };
  const italy = prepareCountryScene(view([12.6, 41.5], 5), 'Italy', '');
  const egypt = prepareCountryScene(view([30.8, 25.5], 4.8), 'Egypt', '');
  const india = prepareCountryScene(view([79, 28], 4.6), 'India', '');
  assert.ok(!written(india).includes('Siachen Glacier') && written(india).includes('Pakistan'));
  for (const middle of [179.2, -180.8]) {
    const fiji = prepareCountryScene(view([middle, -17.7], 6), 'Fiji', '');
    const across = fiji.land[fiji.focus].flatMap(({ points }) => points.map(([x]) => x));
    assert.ok(Math.min(...across) > 0 && Math.max(...across) < 960);
  }
  const suva = await findLocator([178.44, -18.14]);
  const taveuni = await findLocator([-179.98, -16.85]);
  assert.ok(suva.bounds[2] - suva.bounds[0] < 10 && taveuni.bounds[2] - taveuni.bounds[0] < 10);
  globalThis.fetch = asked;
  assert.ok(written(italy).includes('San Marino'));
  assert.deepEqual(['Libya', 'Sudan', 'Saudi Arabia'].filter((name) => !written(egypt).includes(name)), []);
  assert.ok(italy.places.every((place) => !place.name.includes('. ')));
});

test('hill land cut into pieces becomes one, and separate meadows stay apart', async () => {
  const { mergeAreas } = await import(`${bundle}drawing.mjs?pieces`);
  const piece = (left, right) => ({ geometry: { type: 'Polygon', coordinates: [[[left, 10], [right + 1, 10.5], [right, 100], [left + 0.3, 101], [left, 10]]] }, properties: {} });
  const view = { box: [-500, -500, 500, 500], squeeze: 1, pixel: 1, tolerance: 0.5 };
  const pieces = [piece(0, 80), piece(81.5, 160)];
  const joined = mergeAreas(pieces, view, undefined, () => true);
  assert.equal(joined.flatMap((geometry) => geometry.coordinates).length, 1);
  assert.equal(mergeAreas(pieces, view).length, 2);
});

test('names in Cyrillic and Greek get Latin letters when the map has none', async () => {
  const { labelName } = await import(`${bundle}drawing.mjs?letters`);
  const english = (name) => labelName({ name }, 'en');
  assert.equal(english('Москва-Товарная-Смоленская'), 'Moskva-Tovarnaya-Smolenskaya');
  assert.equal(english('Невский проспект'), 'Nevsky prospekt');
  assert.equal(english('Майдан Незалежності'), 'Maidan Nezalezhnosti');
  assert.equal(english('Ναυάρχου Νικοδήμου'), 'Navarchou Nikodimou');
  assert.equal(english('ΑΘΗΝΑ'), 'ATHINA');
  assert.equal(english('東京'), '東京');
  assert.equal(labelName({ name: 'Афины', 'name:en': 'Athens' }, 'en'), 'Athens');
  assert.equal(labelName({ name: 'Афины' }, 'local'), 'Афины');
  assert.equal(english('Θηρασιά - Thirasia Summit'), 'Thirasia Summit');
  assert.equal(english("聖馬太堂 St. Matthew's Church"), "St. Matthew's Church");
  assert.equal(english('Café - Bar Ελλάς'), 'Café - Bar Ellas');
  assert.equal(english('Dublin - Heuston'), 'Dublin - Heuston');
  assert.equal(labelName({ name: 'Цар Борис III', 'name:nonlatin': 'Цар Борис' }, 'nonlatin'), 'Цар Борис III');
  assert.equal(labelName({ name: '中環 Central', 'name:nonlatin': '中環 -' }, 'nonlatin'), '中環');
  assert.equal(labelName({ name: 'Улаанбаатар \u1824\u182f\u1820' }, 'local'), 'Улаанбаатар');
  assert.equal(labelName({ name: '\u1824\u182f\u1820' }, 'local'), '\u1824\u182f\u1820');
});

test('land cut by the date line is one piece', async () => {
  const { acrossDateLine } = await import('../scripts/dateline.mjs');
  const box = (west, east) => [[[west, 0], [east, 0], [east, 10], [west, 10], [west, 0]]];
  const joined = acrossDateLine([box(170, 180), box(-180, -175), box(100, 110)]);
  const reach = joined.map(([ring]) => [Math.min(...ring.map(([x]) => x)), Math.max(...ring.map(([x]) => x))]);
  assert.deepEqual(reach.sort((first, second) => first[0] - second[0]), [[100, 110], [170, 185]]);
  const whole = [box(-10, 10)];
  assert.equal(acrossDateLine(whole), whole);
  const cut = JSON.parse(readFileSync(`${root}public/countries.json`)).filter((country) => country[5].some(([ring]) => ring.some(([x]) => x < -179.99)));
  assert.deepEqual(cut.map(([names]) => names[0]), ['Antarctica']);
});

test('Crimea is drawn as part of Ukraine', () => {
  const read = (name) => JSON.parse(readFileSync(`${root}public/${name}.json`));
  const countries = read('countries');
  const holds = ([x, y], [ring]) =>
    ring.reduce((odd, [ax, ay], index) => {
      const [bx, by] = ring.at(index - 1);
      return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
    }, false);
  const outlines = (name) => {
    const index = countries.findIndex(([, short]) => short === name);
    return [countries[index][5], read(`detail/${index}`)];
  };
  for (const shapes of outlines('Ukraine')) {
    const whole = shapes.filter((shape) => holds([34.1, 44.95], shape) && holds([30.51, 50.44], shape));
    assert.deepEqual(whole.map((shape) => shape.length), [1]);
  }
  assert.ok(outlines('Russia').every((shapes) => !shapes.some((shape) => holds([34.1, 44.95], shape))));
  assert.ok(read('cities').some(([name, , , country]) => name === 'Simferopol' && country === 'Ukraine'));
});

test('towns under the compass are left out, and cities have their common names', async () => {
  const { townsUnder } = await import(`${bundle}drawing.mjs?under`);
  const { cityRow } = await import('../scripts/city-names.mjs');
  const towns = [{ name: 'Duisburg', point: [880, 60] }, { name: 'Bruges', point: [240, 120] }];
  assert.deepEqual([...townsUnder(towns, [[860, 20, 912, 90]])], ['Duisburg']);
  assert.deepEqual(cityRow(['Antwerpen', 'Antwerpen', 'Antwerp', 'Belgium', 4.4, 51.2, 5]), ['Antwerp', 'Antwerpen', '', 'Belgium', 4.4, 51.2, 5]);
  assert.equal(cityRow(['Vila Velha', '', 'Amapi', 'Brazil', -51.2, 3.2, 1209091])[6], 0);
  assert.deepEqual(['Rostov', 'Rostov'].map((name, index) => cityRow([name, '', ['', "Yaroslavl'"][index], 'Russia', 0, 0, 1])[0]), ['Rostov-on-Don', 'Rostov']);
  const cities = JSON.parse(readFileSync(`${root}public/cities.json`));
  assert.ok(cities.length > 7000 && cities.every((city) => JSON.stringify(cityRow(city)) === JSON.stringify(city)));
  assert.ok(cities.every((city) => !city.slice(0, 4).some((text) => /[?\u200e]/.test(text))));
  const { lakeName, riverName } = await import('../scripts/water-names.mjs');
  assert.deepEqual(['Donau', 'Dicle', 'Gta lv', 'Tom’', 'Amu  Darya', 'Thames'].map(riverName), ['Danube', 'Tigris', 'Göta älv', 'Tom', 'Amu Darya', 'Thames']);
  const nature = JSON.parse(readFileSync(`${root}public/nature.json`));
  const waters = readdirSync(`${root}public/waters`).map((name) => JSON.parse(readFileSync(`${root}public/waters/${name}`)));
  const lakes = [...nature.lakes.map(([name]) => name), ...waters.flatMap((cell) => cell.lakes.map(([, name]) => name))];
  const rivers = [...nature.rivers.map(([name]) => name), ...waters.flatMap((cell) => cell.rivers.map(([, name]) => name))];
  assert.ok(lakes.every((name) => lakeName(name) === name) && rivers.every((name) => riverName(name) === name));
  assert.ok(rivers.includes('Danube') && ![...lakes, ...rivers].some((name) => name.includes('?')));
});

test('a map on the date line has both of its sides', async () => {
  const { besideView, prepareGrid } = await import(`${bundle}drawing.mjs?beside`);
  const view = (middle) => ({
    getBounds: () => ({ getWest: () => middle - 0.4, getEast: () => middle + 0.4 }),
    getCenter: () => ({ lng: middle, lat: -16.8 }),
    unproject: ([x, y]) => ({ lng: middle - 0.4 + x / 1000, lat: -16.5 - y / 1000 }),
  });
  const dot = (longitude) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [longitude, 5] } });
  const field = { type: 'Feature', properties: { name: 'Field' }, geometry: { type: 'MultiPolygon', coordinates: [[[[179.8, 1], [179.9, 1], [179.9, 2], [179.8, 1]]]] } };
  const [west, east, plot] = besideView(view(-179.9), [dot(179.9), dot(-179.8), field]);
  assert.ok(Math.abs(west.geometry.coordinates[0] + 180.1) < 1e-6);
  assert.equal(east.geometry.coordinates[0], -179.8);
  assert.ok(Math.abs(plot.geometry.coordinates[0][0][0][0] + 180.2) < 1e-6 && plot.properties.name === 'Field');
  assert.equal(field.geometry.coordinates[0][0][0][0], 179.8);
  const list = [dot(-179.9)];
  assert.equal(besideView(view(12), list), list);
  const grid = prepareGrid(view(179.9), 800, 600);
  assert.ok(grid.lines.length > 4 && grid.lines.length < 60);
  assert.ok(prepareGrid(view(-179.9), 800, 600).lines.length < 60);
});

test('running tracks have no trees inside, hill strokes stay off the water, and only quiet lanes get an edge', async () => {
  const { finder, prepareScene, quietness, sceneContours, sceneHachures, spotsFor } = await import(`${bundle}drawing.mjs?ground`);
  const scene = prepareScene(map, features, 'Testford');
  const square = (left, top, right, bottom) => [{ points: [[left, top], [right, top], [right, bottom], [left, bottom]], closed: true }];
  const [oval] = scene.tracks;
  const lawn = { ...scene, green: [square(0, 900, 200, 1070)], allotments: [], buildings: [] };
  const middle = ([x, y]) => Math.abs(x - 70) < 30 && Math.abs(y - 985) < 20;
  assert.equal(oval.length, 2);
  assert.equal(spotsFor(lawn).green.filter(middle).length, 0);
  assert.ok(spotsFor({ ...lawn, tracks: [] }).green.some(middle));
  const hills = { ...scene, terrain: terrain(), water: [square(100, 100, 300, 500)], sea: [square(100, 100, 300, 500)] };
  const wet = ([x, y]) => x > 101 && x < 299 && y > 101 && y < 499;
  const strokes = (from) => sceneHachures(from).filter(({ from: start, to }) => wet(start) || wet(to)).length;
  const along = (points) => points.slice(1).flatMap(([x, y], index) => Array.from({ length: 60 }, (_, part) => [points[index][0] + ((x - points[index][0]) * part) / 59, points[index][1] + ((y - points[index][1]) * part) / 59]));
  const lines = (from) => sceneContours(from).filter(({ points }) => along(points).some(wet)).length;
  const shore = { ...scene, terrain: terrain() };
  const water = finder(shore.sea, scene.height);
  const inSea = ([x, y]) => [-6, 0, 6].every((shift) => water([x, y + shift]) && water([x + shift, y]));
  assert.ok(shore.sea.length > 0 && sceneContours({ ...shore, sea: [] }).some(({ points }) => along(points).some(inSea)));
  assert.ok(!sceneContours(shore).some(({ points }) => along(points).some(inSea)));
  assert.deepEqual([strokes(hills), lines(hills)], [0, 0]);
  const dry = { ...hills, water: [], sea: [] };
  assert.ok(strokes(dry) > 0 && lines(dry) > 0);
  const lanes = (count) => ({ width: 100, height: 100, roads: Array.from({ length: count }, (_, index) => ({ kind: 'minor', shape: [{ points: [[-500, index], [0, index], [100, index]] }] })) });
  assert.deepEqual([quietness(lanes(4)), quietness(lanes(19)), quietness(lanes(40))], [1, 0.5, 0]);
});

test('low hills need a name, streams have no name inside a lake, and trees leave road tunnels free', async () => {
  const { prepareScene, layoutLabels, Placer, spotsFor } = await import(`${bundle}drawing.mjs?hills`);
  const heights = (properties) => prepareScene(map, { ...features, peaks: [{ ...features.peaks[0], properties: { class: 'peak', ...properties } }] }, 'Testford').peaks.length;
  assert.deepEqual([heights({ ele: 21 }), heights({ ele: 340 }), heights({ ele: 21, name: 'Low Hill' })], [0, 1, 1]);
  const scene = prepareScene(map, features, 'Testford');
  const box = (left, top, right, bottom) => [{ points: [[left, top], [right, top], [right, bottom], [left, bottom]], closed: true }];
  const pen = createCanvas(10, 10).getContext('2d');
  const lines = (changed) => layoutLabels(pen, { ...scene, ...changed }, new Placer(scene.width, scene.height), 1, 'Gaegu').map(({ glyphs }) => glyphs.map((glyph) => glyph.text));
  assert.ok(!lines({ openLakes: [box(-20, 0, 500, 700)] }).some((parts) => parts.join('') === 'River Plume'));
  const [first, second] = lines({ places: [{ name: 'Baile an Fheamrogaigh / Pembrokestown', kind: 'town', points: [[240, 660]] }] }).find((parts) => parts[0].startsWith('Baile'));
  assert.deepEqual([first, second], ['Baile an Fheamrogaigh /', 'Pembrokestown']);
  const tunnel = { kind: 'primary', shape: [{ points: [[300, 290], [480, 290]], closed: false }] };
  const close = (changed) => spotsFor({ ...scene, ...changed }).forest.filter(([x, y]) => x > 310 && x < 470 && Math.abs(y - 290) < 8).length;
  assert.ok(close({ roadTunnels: [] }) > 0);
  assert.equal(close({ roadTunnels: [tunnel] }), 0);
});

test('capitals and city names are right', () => {
  const countries = JSON.parse(readFileSync(`${root}public/countries.json`));
  const capital = (country) => countries.find(([names]) => names[0] === country)[2][0];
  assert.deepEqual(['South Africa', 'Kazakhstan', 'Tanzania', 'Denmark', 'Ireland'].map(capital), ['Pretoria', 'Astana', 'Dodoma', 'Copenhagen', 'Dublin']);
  const cities = JSON.parse(readFileSync(`${root}public/cities.json`));
  assert.ok(cities.every(([name]) => !name.includes('  ')));
  assert.ok(cities.some(([name, other]) => name === 'Copenhagen' && other.includes('København')));
});

test('meadows cut by map tiles join on far maps, and still water has no seam', async () => {
  const { prepareScene } = await import(`${bundle}drawing.mjs?seams`);
  const at = (point) => map.unproject(point).toArray();
  const piece = (kind, id, left, right) => ({ type: 'Feature', id, properties: kind, geometry: { type: 'Polygon', coordinates: [[[left, 60], [right, 60], [right, 260], [left, 260], [left, 60]].map(at)] } });
  const meadows = [piece({ class: 'grass', subclass: 'meadow' }, 1, 40, 200), piece({ class: 'grass', subclass: 'meadow' }, 2, 200.7, 380)];
  const count = (zoom) => prepareScene({ ...map, getZoom: () => zoom }, { ...features, green: meadows, forest: [] }, 'Testford').green.length;
  assert.deepEqual([count(11), count(15)], [1, 2]);
  const lake = [piece({ class: 'lake' }, 5, 40, 210), piece({ class: 'lake' }, 5, 200, 380)];
  assert.equal(prepareScene(map, { ...features, water: lake }, 'Testford').waterParts.length, 1);
});

test('a name is written once for a bay, and a river has no name in a lake', async () => {
  const { prepareScene, layoutLabels, Placer } = await import(`${bundle}drawing.mjs?bays`);
  const scene = prepareScene(map, features, 'Testford');
  const pen = createCanvas(10, 10).getContext('2d');
  const box = (left, top, right, bottom) => [{ points: [[left, top], [right, top], [right, bottom], [left, bottom]], closed: true }];
  const names = (changed) =>
    layoutLabels(pen, { ...scene, places: [], pois: [], stations: [], ...changed }, new Placer(scene.width, scene.height), 1, 'Gaegu')
      .filter(({ role }) => role === 'water')
      .map(({ glyphs }) => glyphs.map((glyph) => glyph.text).join(''));
  const bay = { name: 'Test Basin', kind: 'bay', points: [[60, 400], [240, 400], [420, 400]] };
  const twice = names({ water: [box(0, 300, 480, 560)], waterNames: [bay, { ...bay, points: [[250, 440]] }] });
  assert.equal(twice.filter((name) => name === 'Test Basin').length, 1);
  const river = { name: 'Test River', kind: 'river', points: [[40, 400], [240, 402], [440, 400]] };
  const inLake = (openLakes) => names({ water: [box(0, 370, 480, 430)], openLakes, waterNames: [river] }).includes('Test River');
  assert.deepEqual([inLake([]), inLake([box(0, 370, 480, 430)])], [true, false]);
});

test('walking streets, trails, lifts, ferries, farms and viewpoints are named, and houses have numbers', async () => {
  const { prepareScene, layoutLabels, layoutNumbers, Placer } = await import(`${bundle}drawing.mjs?walks`);
  const scene = prepareScene(map, features, 'Testford');
  const pen = createCanvas(10, 10).getContext('2d');
  const read = (list) => list.map(({ glyphs }) => glyphs.map((glyph) => glyph.text).join(''));
  const labels = layoutLabels(pen, scene, new Placer(scene.width, scene.height), 1, 'Gaegu');
  const names = read(labels);
  for (const name of ['Chapel Row', 'Old Mill Way', 'Test Chair', 'Testford – Isle', 'Low Farm', 'Far View']) assert.ok(names.includes(name), `${name} is missing`);
  assert.equal(labels.filter(({ mark }) => mark?.kind === 'view').length, 2);
  assert.ok(!scene.streetNames.some(({ name, kind }) => (name === 'Mill Street' && kind === 'trail') || name === 'B7'));
  const numbers = read(layoutNumbers(pen, scene, new Placer(scene.width, scene.height), 1, 'Gaegu'));
  assert.deepEqual(numbers.sort(), ['12A', '7', '7', '7', 'F7']);
});

test('a house cut by the edge of a map piece is one house', async () => {
  const { wholeHouses } = await import(`${bundle}drawing.mjs?houses`);
  const [tiles, edge] = [2 ** 14, 8647];
  const place = ([x, y]) => [((edge + x / 4096) / tiles) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (5894 + y / 4096)) / tiles))) * 180) / Math.PI];
  const house = (left, top, right, bottom, height = 8) => ({ polygon: { type: 'Polygon', coordinates: [[[left, top], [right, top], [right, bottom], [left, bottom], [left, top]].map(place)] }, height });
  const wide = ({ polygon }) => Math.round(((Math.max(...polygon.coordinates[0].map(([x]) => x)) - Math.min(...polygon.coordinates[0].map(([x]) => x))) / 360) * tiles * 4096);
  const join = (...list) => wholeHouses(list, 14).map(wide);
  assert.deepEqual(join(house(-200, 900, 64, 1100), house(-64, 900, 300, 1100)), [500]);
  assert.deepEqual(join(house(-30, 900, 40, 960), house(-30, 900, 40, 960)), [70]);
  assert.deepEqual(join(house(-90, 900, 40, 960), house(-64, 900, 40, 960)), [130]);
  assert.deepEqual(join(house(-200, 900, 20, 1000), house(20, 900, 300, 1000), house(-200, 1000, 20, 1100)), [220, 280, 220]);
  assert.deepEqual(join(house(-200, 900, 64, 1100), house(-64, 900, 300, 1100, 30)), [264, 364]);
  const drawn = (...points) => ({ polygon: { type: 'Polygon', coordinates: [[...points, points[0]].map(place)] }, height: 8 });
  const [courtyard, ...more] = wholeHouses([
    drawn([-200, 900], [64, 900], [64, 1000], [-100, 1000], [-100, 1200], [64, 1200], [64, 1300], [-200, 1300]),
    drawn([-64, 900], [300, 900], [300, 1300], [-64, 1300], [-64, 1200], [150, 1200], [150, 1000], [-64, 1000]),
  ], 14);
  assert.equal(more.length, 0);
  assert.deepEqual(courtyard.polygon.coordinates.map((ring) => ring.length), [5, 5]);
  assert.equal(wide(courtyard), 500);
});

test('no gravestone stands on a church', async () => {
  const { prepareScene, sceneGraves } = await import(`${bundle}drawing.mjs?church`);
  const scene = prepareScene(map, features, 'Testford');
  const church = [{ points: [[328, 357], [356, 355], [357, 381], [329, 383]], closed: true }];
  const inside = (list) => list.filter(({ x, y }) => x > 328 && x < 357 && y > 356 && y < 382).length;
  const before = sceneGraves(scene);
  const after = sceneGraves({ ...scene, buildings: [...scene.buildings, church] });
  assert.ok(inside(before) > 2);
  assert.equal(inside(after), 0);
  assert.ok(after.length > 5);
});

test('a trail in the woods stands out, and a viewpoint name is written once', async () => {
  const { layoutLabels, Placer, prepareScene, sceneTrails } = await import(`${bundle}drawing.mjs?trails`);
  const scene = prepareScene(map, features, 'Testford');
  const wood = [{ points: [[100, 0], [200, 0], [200, 100], [100, 100]], closed: true }];
  const walk = { kind: 'path', shape: [{ points: [[20, 50], [90, 50], [112, 50], [180, 50], [230, 50], [280, 50]], closed: false }] };
  const street = { ...walk, kind: 'minor' };
  const trails = sceneTrails({ ...scene, forest: [wood], roads: [street, walk] });
  assert.deepEqual([...trails.keys()], [1]);
  const { open, wooded } = trails.get(1);
  assert.deepEqual(wooded.map(({ points }) => points), [[[90, 50], [112, 50], [180, 50]]]);
  assert.deepEqual(open.map(({ points }) => points), [[[20, 50], [90, 50]], [[180, 50], [230, 50], [280, 50]]]);
  assert.equal(sceneTrails({ ...scene, forest: [], roads: [walk] }).size, 0);
  const lookout = (x, y) => ({ name: 'Castle View', kind: 'viewpoint', points: [[x, y]] });
  const pen = createCanvas(10, 10).getContext('2d');
  const empty = { ...scene, ...Object.fromEntries(Object.entries(scene).filter(([key, value]) => key !== 'center' && Array.isArray(value)).map(([key]) => [key, []])), viewpoints: [lookout(120, 260), lookout(420, 120)] };
  const labels = layoutLabels(pen, empty, new Placer(empty.width, empty.height), 1, 'Gaegu');
  assert.equal(labels.filter(({ mark }) => mark?.kind === 'view').length, 2);
  assert.equal(labels.filter(({ glyphs }) => glyphs.map(({ text }) => text).join('').includes('Castle')).length, 1);
});

test('big parks are named on far maps, and dull zones are not', async () => {
  const { isNational, isPark, layoutLabels, Placer, prepareScene } = await import(`${bundle}drawing.mjs?parks`);
  const known = (name, kind = 'conservation') => ({ properties: { name, class: kind } });
  for (const name of ['Harriman State Park', 'Parc naturel régional du Luberon', 'Naturpark Schönbuch', 'Sierra National Forest', 'Surrey Hills National Landscape']) assert.ok(isPark(known(name)) && !isNational(known(name)), name);
  for (const name of ['Lake District National Park', 'Tatranský národný park', 'Parque Nacional Sierra Nevada', 'Parco Nazionale del Circeo', 'Nationalpark Schwarzwald']) assert.ok(isNational(known(name)), name);
  for (const name of ['North Bull Island Special Protection Area', 'Geopark Schwäbische Alb', 'Kernzone Nationalpark Schwarzwald', 'Appalachian National Scenic Trail', 'Jamaica Bay Unit']) assert.ok(!isPark(known(name)), name);
  const at = (point) => map.unproject(point).toArray();
  const land = (name, points) => ({ type: 'Feature', properties: { name, class: 'conservation' }, geometry: { type: 'Polygon', coordinates: [[...points, points[0]].map(at)] } });
  const far = { ...map, getZoom: () => 11 };
  const parkAreas = [land('Wide State Park', [[-900, 200], [420, 200], [420, 700], [-900, 700]]), land('Tiny State Park', [[430, 900], [470, 900], [470, 940], [430, 940]])];
  const scene = prepareScene(far, { ...features, reserveNames: [], parkNames: [], parkAreas }, 'Testford');
  assert.deepEqual(scene.parkNames.map(({ name, kind }) => [name, kind]), [['Wide State Park', 'reserve']]);
  const [{ points, spots }] = scene.parkNames;
  for (const [x, y] of [...points, ...spots]) assert.ok(x > 0 && x < 420 && y > 200 && y < 700);
  const empty = { ...scene, ...Object.fromEntries(Object.entries(scene).filter(([key, value]) => key !== 'center' && Array.isArray(value)).map(([key]) => [key, []])) };
  const pen = createCanvas(10, 10).getContext('2d');
  const read = (changed) => layoutLabels(pen, { ...empty, ...changed }, new Placer(empty.width, empty.height), 1, 'Gaegu').map(({ glyphs }) => glyphs.map(({ text }) => text).join(''));
  assert.deepEqual(read({ parkNames: scene.parkNames }), ['Wide State Park']);
  const square = (left, top, right, bottom) => ({ points: [[left, top], [right, top], [right, bottom], [left, bottom]], closed: true });
  assert.deepEqual(read({ parkNames: [{ name: 'Second Park', kind: 'park', points: [[250, 500]] }], green: [[square(0, 0, 60, 60), square(100, 400, 460, 600)]] }), ['Second Park']);
});

test('each sport has its own lines, and an unclear ball field stays plain', async () => {
  const { fieldLines, insideShape } = await import(`${bundle}drawing.mjs?sports`);
  const view = { zoom: 17, center: [10, 45], bearing: 0 };
  const shape = (...points) => [{ points, closed: true }];
  const lines = (sport, field, scene = view) => fieldLines({ sport, shape: field }, scene);
  const arc = Array.from({ length: 9 }, (_, step) => [100 + Math.cos((step / 8) * (Math.PI / 2)) * 120, 300 - Math.sin((step / 8) * (Math.PI / 2)) * 120]);
  const fan = shape([100, 300], ...arc);
  const [bases, grass, mound] = lines('baseball', fan);
  assert.ok(Math.hypot(bases[0][0] - 100, bases[0][1] - 300) < 1);
  assert.ok([...bases.slice(1, 4), ...mound].every((point) => insideShape(point, shape([99, 301], [221, 301], [221, 179], [99, 179]))));
  assert.ok(grass.length > 8);
  assert.deepEqual(lines('softball', shape([0, 0], [100, 0], [100, 100], [0, 100])), []);
  const oval = shape(...Array.from({ length: 24 }, (_, step) => [200 + Math.cos((step / 12) * Math.PI) * 120, 200 + Math.sin((step / 12) * Math.PI) * 100]));
  const size = (points) => [0, 1].map((axis) => Math.max(...points.map((point) => point[axis])) - Math.min(...points.map((point) => point[axis])));
  const [across, along] = size(lines('cricket;soccer', oval)[0]);
  const [turnedAcross, turnedAlong] = size(lines('cricket', oval, { ...view, bearing: 90 })[0]);
  assert.ok(along > across * 3 && turnedAcross > turnedAlong * 3);
  assert.deepEqual([lines('cricket', shape([0, 0], [8, 0], [8, 30], [0, 30])), lines('soccer', oval)], [[], []]);
});

test('tracks go under roofs but bridges stay on top, a dam has strokes, and no tree leans over a pitch', async () => {
  const { damStrokes, insideShape, prepareScene, spotsFor } = await import(`${bundle}drawing.mjs?roofs`);
  const at = (point) => map.unproject(point).toArray();
  const rail = (y, more = {}) => ({ type: 'Feature', properties: { class: 'rail', subclass: 'rail', ...more }, geometry: { type: 'LineString', coordinates: [[20, y], [460, y]].map(at) } });
  const hall = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[200, 1000], [300, 1000], [300, 1060], [200, 1060], [200, 1000]].map(at)] } };
  const { railways } = prepareScene(map, { ...features, buildings: [hall], railways: [rail(1020), rail(1040, { brunnel: 'bridge' })] }, 'Testford');
  const ends = railways.map(({ shape }) => shape.map(({ points }) => [Math.round(points[0][0]), Math.round(points.at(-1)[0])]));
  assert.deepEqual(ends, [[[20, 201], [299, 460]], [[20, 460]]]);
  const scene = prepareScene(map, features, 'Testford');
  const [dam] = scene.dams;
  const strokes = damStrokes(dam, 1, 0);
  assert.ok(strokes.length >= 3 && strokes.every(({ from, to }) => insideShape([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], dam)));
  const box = (left, top, right, bottom) => [{ points: [[left, top], [right, top], [right, bottom], [left, bottom]], closed: true }];
  const lawn = { ...scene, green: [box(0, 400, 480, 800)], forest: [], pitches: [], playgrounds: [], buildings: [], meadow: [], moor: [], golf: [] };
  const beside = (list) => list.filter(([x, y]) => x > 195 && x < 305 && y > 495 && y < 605).length;
  assert.ok(beside(spotsFor(lawn).green) > 0);
  assert.equal(beside(spotsFor({ ...lawn, pitches: [{ shape: box(200, 500, 300, 600), sport: 'soccer' }] }).green), 0);
});

test('glaciers that touch are drawn as one sheet of ice', async () => {
  const { prepareScene } = await import(`${bundle}drawing.mjs?ice`);
  const sheet = (left, right) => ({ type: 'Feature', properties: { class: 'ice' }, geometry: { type: 'Polygon', coordinates: [[[left, 100], [right, 104], [right, 300], [left, 296], [left, 100]].map((point) => map.unproject(point).toArray())] } });
  const { ice } = prepareScene(map, { ...features, ice: [sheet(60, 200), sheet(200, 340), sheet(400, 460)] }, 'Testford');
  assert.equal(ice.flat().length, 2);
});

test('laser files keep the ink of every look, and leave out paper and tint', async () => {
  const { fade, isInk, isWash, laserInk, STYLES } = await import(`${bundle}drawing.mjs?laser`);
  for (const { id, ink: chosen, paper } of STYLES) {
    const ink = laserInk({ ink: chosen, paper });
    assert.ok(isInk(ink, { ink, paper }), id);
    assert.ok(!isInk(paper, { ink, paper }), id);
  }
  assert.ok(isWash(fade('#4a90d9', 0.6), 4.9));
  assert.ok(!isWash(fade('#4a90d9', 0.55), 0.8));
  assert.ok(!isWash('#4a90d9', 4.9));
});

test('laser lines run right up to the thing that covers them', async () => {
  const { svgCanvas } = await import(`${bundle}drawing.mjs?laserlines`);
  const target = svgCanvas({ paper: '#ffffff', ink: '#000000', trim: 0 });
  Object.assign(target.canvas, { width: 400, height: 100 });
  const context = target.canvas.getContext('2d');
  context.strokeStyle = '#000000';
  context.beginPath();
  context.moveTo(10, 50);
  context.lineTo(390, 50);
  context.stroke();
  context.fillStyle = '#ffffff';
  context.fillRect(200, 20, 60, 60);
  const svg = await target.toSvg({ width: '400', height: '100' });
  const lines = svg.slice(svg.indexOf('engrave-lines'), svg.indexOf('engrave-solid'));
  const steps = lines.match(/ d="([^"]*)"/)[1].match(/-?[\d.]+/g).map(Number);
  let pen = 0;
  const [left, leftEnd, right, rightEnd] = steps.filter((_, index) => index % 2 === 0).map((step) => Math.round((pen += step)));
  assert.ok(left === 10 && rightEnd === 390 && Math.abs(leftEnd - 200) < 3 && Math.abs(right - 260) < 3, `${leftEnd} ${right}`);
});

test('thin piers get a thin pen', async () => {
  const { pierPen } = await import(`${bundle}drawing.mjs?piers`);
  const pier = (wide) => [{ points: [[0, 0], [200, 0], [200, wide], [0, wide]], closed: true }];
  const pens = [0.5, 2, 3, 20].map((wide) => pierPen(pier(wide)));
  assert.equal(pens[0], 0.3);
  assert.ok(pens[1] > 0.4 && pens[1] < pens[2] && pens[2] < 0.7);
  assert.equal(pens[3], 1);
});

test('lost downloads are tried again', async (t) => {
  const { fetchAgain } = await import(`${bundle}drawing.mjs?downloads`);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answers = [() => Promise.reject(new TypeError('offline')), () => ({ ok: false, status: 503 }), () => ({ ok: true, status: 200, json: async () => 'found' })];
  let asked = 0;
  t.mock.method(globalThis, 'fetch', async () => answers[Math.min(asked++, answers.length - 1)]());
  const settle = async (job) => {
    let done = false;
    job.then(() => (done = true));
    for (let turn = 0; turn < 40 && !done; turn++) {
      await new Promise((next) => setImmediate(next));
      t.mock.timers.tick(5000);
    }
    return job;
  };
  assert.equal(await settle(fetchAgain('/file', (response) => response.json())), 'found');
  assert.equal(asked, 3);
  answers.splice(0, answers.length, () => ({ ok: false, status: 404 }));
  asked = 0;
  assert.equal(await settle(fetchAgain('/file', (response) => response.json())), null);
  assert.equal(asked, 1);
});

test('lost map pieces are asked for again, and what stays lost is known', async (t) => {
  const { mendMap } = await import(`${bundle}drawing.mjs?mending`);
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const heard = {};
  const asked = [];
  const changes = [];
  const fake = {
    on: (name, hear) => (heard[name] = hear),
    refreshTiles: (_, [{ z, x, y }]) => asked.push(`${z}/${x}/${y}`),
    triggerRepaint: () => {},
    getStyle: () => ({}),
    getSource: () => ({ load: () => asked.push('source') }),
    setStyle: () => asked.push('style'),
  };
  const mender = mendMap(fake, 'style', (found) => changes.push(found));
  const event = { sourceId: 'openmaptiles', tile: { tileID: { canonical: { x: 3, y: 4, z: 5 } } } };
  heard.error(event);
  assert.deepEqual([mender.waiting(), mender.missing(), asked.length], [true, false, 0]);
  t.mock.timers.tick(600);
  assert.deepEqual(asked, ['5/3/4']);
  heard.sourcedata(event);
  assert.deepEqual([mender.waiting(), mender.missing(), changes.length], [false, false, 0]);
  for (let turn = 0; turn < 4; turn++) {
    heard.error(event);
    t.mock.timers.tick(5000);
  }
  assert.deepEqual([mender.waiting(), mender.missing(), changes], [false, true, [false]]);
  assert.equal(mender.tryAgain(), true);
  assert.equal(mender.missing(), false);
  heard.error({ sourceId: 'openmaptiles' });
  t.mock.timers.tick(600);
  assert.deepEqual([asked.at(-1), mender.waiting()], ['source', true]);
  heard.sourcedata({ sourceId: 'openmaptiles' });
  assert.equal(mender.waiting(), false);
});

test('ferry lines side by side become one', async () => {
  const { prepareScene, sceneFerries } = await import(`${bundle}drawing.mjs?ferries`);
  const scene = prepareScene(map, features, 'Testford');
  assert.deepEqual([scene.ferries.length, sceneFerries(scene).length], [2, 1]);
});

test('water stored twice in the map is drawn once, and a lake cut in two is one', async () => {
  const { prepareScene } = await import(`${bundle}drawing.mjs?water`);
  const wide = (part) => Math.round(Math.max(...part[0].points.map(([x]) => x)) - Math.min(...part[0].points.map(([x]) => x)));
  const [river, pond, puddle, , , , sea] = features.water;
  const alone = (water) => prepareScene(map, { ...features, water }, 'Testford').waterParts;
  const parts = alone(features.water).map(wide).sort((first, second) => first - second);
  const lake = wide(alone([features.water[3], features.water[4]])[0]);
  assert.deepEqual(parts, [...[river, pond, puddle, sea].map((piece) => wide(alone([piece])[0])), lake].sort((first, second) => first - second));
  assert.ok(lake > 200);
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

test('a title in the bottom right corner stays clear of the credit lines', async () => {
  const { DEFAULT_SETTINGS, drawSketch, posterLayout, prepareScene, STYLES } = await import(`${bundle}drawing.mjs?corner`);
  const title = { title: 'Testford', layout: 'corner-right', font: FONT, border: false };
  for (const room of [0, 32, 48, 64]) {
    const box = posterLayout(360, 540, false, title, room).title;
    assert.ok(box.bottom <= 540 - Math.max(room, 15) && box.right <= 345 && box.left > 0 && box.top > 0);
  }
  Math.random = seeded();
  const scene = prepareScene({ ...map, getContainer: () => ({ clientWidth: 360, clientHeight: 540 }) }, features, 'Testford');
  Object.assign(scene, { terrain: terrain() });
  const canvas = makeCanvas(360, 540);
  const written = [];
  const ctx = canvas.getContext('2d');
  ctx.fillText = (text, x, y) => void written.push({ text, y });
  const settings = { ...DEFAULT_SETTINGS, poster: true, coords: true, credit: true, titleLayout: 'corner-right', labels: false, labelFont: 'Gaegu', titleFont: FONT, coordsFont: 'Gaegu', terrain: 'contours' };
  assert.ok(await drawSketch(canvas, scene, STYLES[0], settings, { width: 360, height: 540 }));
  const coordinates = written.find(({ text }) => /° [NS]/.test(text));
  const credits = written.filter(({ text }) => text === OSM || text.startsWith('Elevation'));
  assert.equal(credits.length, 2);
  assert.ok(Math.min(...credits.map(({ y }) => y)) - 16 > coordinates.y);
});

test('the small picture of each title place stays inside its sheet', async () => {
  const { layoutIcon, TITLE_LAYOUTS } = await import(`${bundle}drawing.mjs?icons`);
  const createElementNS = () => {
    const element = { values: {}, children: [], classList: { add() {} }, setAttribute: (key, value) => void (element.values[key] = Number(value)), append: (child) => void element.children.push(child) };
    return element;
  };
  document.createElementNS = createElementNS;
  for (const { id } of TITLE_LAYOUTS) {
    const [sheet, band] = layoutIcon(id).children.map(({ values }) => values);
    assert.ok(band.x > sheet.x && band.y > sheet.y && band.x + band.width < sheet.x + sheet.width && band.y + band.height < sheet.y + sheet.height, id);
  }
  delete document.createElementNS;
});

function flatMap(center, zoom, width = 960, height = 640) {
  const world = 512 * 2 ** zoom;
  const down = (latitude) => ((1 - Math.asinh(Math.tan((latitude * Math.PI) / 180)) / Math.PI) / 2) * world;
  const up = (y) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / world))) * 180) / Math.PI;
  const reach = (width / 2 / world) * 360;
  return {
    getContainer: () => ({ clientWidth: width, clientHeight: height }),
    getCenter: () => ({ lng: center[0], lat: center[1], toArray: () => center }),
    getZoom: () => zoom,
    getBearing: () => 0,
    getBounds: () => ({ getWest: () => center[0] - reach, getEast: () => center[0] + reach, getSouth: () => up(down(center[1]) + height / 2), getNorth: () => up(down(center[1]) - height / 2) }),
    project: ([longitude, latitude]) => ({ x: width / 2 + ((longitude - center[0]) / 360) * world, y: height / 2 + down(latitude) - down(center[1]) }),
  };
}

async function withData(work) {
  const asked = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(readFileSync(`${root}public${url}`));
  try {
    return await work();
  } finally {
    globalThis.fetch = asked;
  }
}

test('country maps are flat, and big countries at the edge of the world stay whole', async () => {
  const { flatBounds, loadCountryData, prepareCountryScene } = await import(`${bundle}drawing.mjs?flat`);
  await withData(loadCountryData);
  const wide = (shape) => shape.flatMap(({ points }) => points.map(([x]) => x));
  const russia = prepareCountryScene(flatMap([109, 66], 1.9), 'Russia', '');
  const across = wide(russia.land[russia.focus]);
  assert.ok(Math.min(...across) > 0 && Math.max(...across) < 960, `Russia goes from ${Math.min(...across)} to ${Math.max(...across)}`);
  const south = prepareCountryScene(flatMap([0, -60], 0.91), 'Antarctica', '');
  assert.ok(south.land.flat().every(({ points }) => points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))));
  for (const scene of [russia, south]) {
    const corners = scene.water[0][0].points;
    assert.deepEqual([Math.min(...corners.map(([x]) => x)) < 0, Math.max(...corners.map(([x]) => x)) > 960, corners.length], [true, true, 4]);
  }
  assert.deepEqual(flatBounds([[-180, -90], [180, -60]]), [[-180, -85.05], [180, -60]]);
  const twice = prepareCountryScene(flatMap([175, -17], 1), 'Fiji', '');
  assert.equal(twice.towns.filter(({ name }) => name === 'Suva').length, 1);
});

test('sea names stay in the sea, and small mountains stay on dry land, off borders and towns', async () => {
  const { drawSketch, DEFAULT_SETTINGS, finder, layoutLabels, loadCountryData, Placer, prepareCountryScene, sceneMounts, sceneRanges, sceneSeas, STYLES } = await import(`${bundle}drawing.mjs?seas`);
  await withData(loadCountryData);
  const pen = createCanvas(10, 10).getContext('2d');
  const named = (scene, rooms = { seas: sceneSeas(scene), ranges: sceneRanges(scene) }) =>
    layoutLabels(pen, scene, new Placer(960, 640), 1, 'Gaegu', [], true, rooms).map(({ glyphs, role }) => ({ role, glyphs, name: glyphs.map((glyph) => glyph.text).join('') }));
  const italy = prepareCountryScene(flatMap([12.6, 42], 4.8), 'Italy', '');
  const labels = named(italy);
  const names = labels.map(({ name }) => name);
  assert.deepEqual(['AdriaticSea', 'TyrrhenianSea', 'IonianSea', 'Alps'].filter((name) => !names.includes(name)), []);
  const dry = finder(italy.land, 640);
  const seas = labels.filter(({ name }) => name.endsWith('Sea'));
  assert.ok(seas.every(({ role, glyphs }) => role === 'water' && glyphs.every(({ centerX, centerY }) => !dry([centerX, centerY]))));
  const near = prepareCountryScene(flatMap([12.5, 42], 4.7, 904, 508), 'Italy', '');
  const seaNames = (scene, ranges) => named(scene, { seas: sceneSeas(scene), ranges }).map(({ name }) => name).filter((name) => name.endsWith('Sea')).sort();
  const withMounts = seaNames(near, sceneRanges(near));
  assert.ok(withMounts.includes('AdriaticSea'));
  assert.deepEqual(withMounts, seaNames({ ...near, peaks: [] }, []));
  assert.ok(italy.peaks.length > 1 && italy.peaks.length <= 6 && italy.peaks.every(({ ele }) => ele === null));

  const swiss = prepareCountryScene(flatMap([8.2, 46.8], 7), 'Switzerland', '');
  const mounts = sceneMounts(swiss);
  const land = finder(swiss.land, 640);
  const wet = finder(swiss.lakes, 640);
  assert.ok(mounts.length > 60 && mounts.length < 700, `${mounts.length} mountains`);
  const bad = mounts.filter(({ x, y }) => !land([x, y]) && !land([x, y - 6]));
  assert.ok(bad.length < mounts.length * 0.02 && mounts.every(({ x, y }) => !wet([x, y])));
  assert.ok(mounts.every(({ x, y }) => swiss.towns.every(({ point }) => Math.hypot(point[0] - x, point[1] - y) > 4)));
  assert.ok(new Set(mounts.map(({ tall }) => tall.toFixed(2))).size > mounts.length / 2);

  const norway = prepareCountryScene(flatMap([17.86, 66.73], 3.1, 904, 508), 'Norway', '');
  const small = sceneMounts(norway);
  assert.ok(small.length > 8, `${small.length} mountains in Norway`);
  assert.ok(norway.peaks.some(({ name }) => name === 'Galdhøpiggen'));
  const style = STYLES.find(({ id }) => id === 'atlas');
  const settings = { ...DEFAULT_SETTINGS, labelFont: FONT, titleFont: FONT, coordsFont: FONT };
  const ink = async (extra) => {
    const canvas = makeCanvas(960, 640);
    Math.random = seeded();
    await drawSketch(canvas, swiss, style, { ...settings, ...extra }, { width: 960, height: 640 });
    return Buffer.from(canvas.getContext('2d').getImageData(0, 0, 960, 640).data);
  };
  const [on, off, bare] = [await ink({}), await ink({ mountains: false }), await ink({ mountains: false })];
  assert.ok(!on.equals(off) && off.equals(bare));
});

test('country names stand on their own side of the border', async () => {
  const { borderNames, countryName, layoutLabels, loadNeighbours, Placer, prepareScene } = await import(`${bundle}drawing.mjs?borders`);
  const swissFrench = [[7.13, 47.49], [7.25, 47.43], [7.38, 47.44], [7.5, 47.52], [7.56, 47.57]];
  const line = (coordinates, properties) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates } });
  const view = flatMap([7.35, 47.48], 11);
  const real = { ...view, querySourceFeatures: () => [line(swissFrench, {})] };
  await withData(() => loadNeighbours(real));
  const toPoints = (coordinates) => coordinates.map((position) => Object.values(view.project(position)));
  const sides = (coordinates, properties) => borderNames([line(coordinates, properties)], 'en', toPoints).map(({ left, right }) => `${left}|${right}`);
  assert.deepEqual(sides(swissFrench, { adm0_l: 'FRA', adm0_r: 'CHE' }), ['France|Switzerland']);
  assert.deepEqual(sides(swissFrench, { adm0_r: 'CHE' }), ['France|Switzerland']);
  assert.deepEqual(sides(swissFrench, { adm0_l: 'CHE' }), ['France|Switzerland']);
  assert.deepEqual(sides([...swissFrench].reverse(), { adm0_l: 'CHE', adm0_r: 'FRA' }), ['Switzerland|France']);
  assert.deepEqual(sides(swissFrench, { disputed: 1 }), []);
  const swiss = { codes: ['CHE', 'CH'], short: 'Switzerland' };
  assert.deepEqual(['local', 'it', 'en'].map((language) => countryName(swiss, language)), ['Schweiz', 'Svizzera', 'Switzerland']);
  assert.deepEqual(['local', 'latin'].map((language) => countryName({ codes: ['GRC', 'GR'], short: 'Greece' }, language)), ['Ελλάδα', 'Greece']);

  const scene = prepareScene(map, features, '');
  const straight = [[0, 320], [960, 320]];
  const labels = layoutLabels(createCanvas(10, 10).getContext('2d'), { ...scene, width: 960, height: 640, places: [], borderNames: [{ left: 'North', right: 'South', points: straight }] }, new Placer(960, 640), 1, 'Gaegu');
  const height = (name) => labels.find(({ glyphs }) => glyphs.map(({ text }) => text).join('') === name).glyphs[0].centerY;
  assert.ok(height('North') < 310 && height('South') > 330);
});

test('slip roads, cycle paths, gravel roads, school grounds and ruins are read from the map', async () => {
  const { prepareScene, drawSketch, DEFAULT_SETTINGS, STYLES, SIZES } = await import(`${bundle}drawing.mjs?ways`);
  const scene = prepareScene(map, features, '');
  const kinds = (key) => scene.roads.filter((road) => road[key]).map(({ kind }) => kind);
  assert.deepEqual([kinds('ramp'), kinds('cycle'), kinds('rough')], [['primary'], ['path'], ['minor']]);
  assert.equal(scene.campuses.length, 1);
  assert.deepEqual(scene.pois.filter(({ icon }) => ['castle', 'ruin'].includes(icon)).map(({ name, icon }) => `${name} ${icon}`).sort(), ['Castle castle', 'Old Keep ruin']);
  assert.equal(scene.waymarks.length, 3);
  const settings = { ...DEFAULT_SETTINGS, labelFont: FONT, titleFont: FONT, coordsFont: FONT };
  const ink = async (id, waymarks) => {
    const canvas = makeCanvas(WIDTH, HEIGHT);
    Math.random = seeded();
    await drawSketch(canvas, { ...scene, waymarks }, STYLES.find((style) => style.id === id), settings, { width: WIDTH, height: HEIGHT });
    return Buffer.from(canvas.getContext('2d').getImageData(0, 0, WIDTH, HEIGHT).data);
  };
  assert.ok((await ink('atlas', scene.waymarks)).equals(await ink('atlas', [])), 'only hiking looks show signposts');
  assert.ok(!(await ink('trekking', scene.waymarks)).equals(await ink('trekking', [])));
  const frames = SIZES.filter(({ group }) => group === 'Frames');
  assert.equal(frames.length, 11);
  assert.ok(frames.every(({ label, width, height, unit }) => label === `Frame ${unit === 'mm' ? width / 10 : width} × ${unit === 'mm' ? height / 10 : height} ${unit === 'mm' ? 'cm' : 'in'}`));
  assert.equal(new Set(SIZES.map(({ id }) => id)).size, SIZES.length);
});

test('every saved picture still has a look', () => {
  const pictures = readdirSync(saved).map((name) => name.slice(0, -5));
  assert.deepEqual(pictures.filter((id) => !ids.includes(id)), []);
});

const plainSettings = (DEFAULT_SETTINGS, extra = {}) => ({ ...DEFAULT_SETTINGS, labelFont: FONT, titleFont: FONT, coordsFont: FONT, ...extra });

async function inkOf(drawing, scene, extra = {}, id = 'atlas') {
  const canvas = makeCanvas(scene.width, scene.height);
  Math.random = seeded();
  assert.ok(await drawing.drawSketch(canvas, scene, drawing.STYLES.find((style) => style.id === id), plainSettings(drawing.DEFAULT_SETTINGS, extra), { width: scene.width, height: scene.height }));
  return Buffer.from(canvas.getContext('2d').getImageData(0, 0, scene.width, scene.height).data);
}

const changedIn = (first, second, width, [left, top, right, bottom]) => {
  let count = 0;
  for (let y = Math.max(0, Math.floor(top)); y < bottom; y++) for (let x = Math.max(0, Math.floor(left)); x < right; x++) if (Math.abs(first[(y * width + x) * 4] - second[(y * width + x) * 4]) > CHANNEL) count++;
  return count;
};

test('each religion and each kind of sight has its own icon', async () => {
  const { FAITH_ICONS, icon, POI_ICONS } = await import(`${bundle}drawing.mjs?icons`);
  const faiths = ['christian', 'muslim', 'jewish', 'buddhist', 'shinto', 'hindu', 'sikh'].map((faith) => FAITH_ICONS[faith]);
  const sights = ['theatre', 'cinema', 'stadium', 'zoo', 'town_hall', 'theme_park', 'water_park'].map((kind) => POI_ICONS[kind]);
  assert.equal(new Set([...faiths, ...sights]).size, faiths.length + sights.length);
  for (const name of [...faiths, ...sights]) assert.ok(icon(name, [20, 20], 1, { roughness: 1, bowing: 1 }).length > 1, `${name} has no drawing`);
});

test('ice covers Greenland, and desert dots stay on dry sand', async () => {
  const drawing = await import(`${bundle}drawing.mjs?ice`);
  const { finder, loadCountryData, prepareCountryScene, sceneDunes, sceneRanges } = drawing;
  await withData(loadCountryData);
  const greenland = prepareCountryScene(flatMap([-42, 72], 2.3), 'Greenland', '');
  const icy = finder(greenland.ice, 640);
  const home = finder([greenland.land[greenland.focus]], 640);
  const spots = Array.from({ length: 96 * 64 }, (_, spot) => [(spot % 96) * 10 + 5, Math.floor(spot / 96) * 10 + 5]).filter(home);
  const share = spots.filter(icy).length / spots.length;
  assert.ok(share > 0.6 && share < 0.95, `ice covers ${share}`);
  assert.ok(sceneRanges(greenland).some(({ name }) => name === 'Greenland Ice Sheet'));

  const libya = prepareCountryScene(flatMap([17, 26.5], 4.8), 'Libya', '');
  const grains = sceneDunes(libya);
  const dry = finder(libya.land, 640);
  const wet = finder(libya.lakes, 640);
  assert.ok(grains.length > 300 && grains.every(({ x, y }) => dry([x, y]) && !wet([x, y])), `${grains.length} dots`);
  assert.ok(sceneRanges(libya).some(({ name }) => name === 'Libyan Desert'));
  assert.equal(sceneDunes(prepareCountryScene(flatMap([-8, 53.4], 6), 'Ireland', '')).length, 0);
  const [on, off] = [await inkOf(drawing, libya), await inkOf(drawing, libya, { mountains: false })];
  assert.ok(!on.equals(off));
});

test('regions show their lines only when asked, and one region can be the whole map', async () => {
  const drawing = await import(`${bundle}drawing.mjs?regions`);
  const { findRegion, insideShape, loadCountries, loadCountryData, loadDetails, matchRegions, prepareCountryScene, regionsIn } = drawing;
  await withData(loadCountryData);
  const italyMap = flatMap([12.6, 42], 4.8);
  const plain = prepareCountryScene(italyMap, 'Italy', '');
  assert.deepEqual([plain.regionNames.length, plain.regionBorders.length], [0, 0]);
  await withData(() => loadDetails(italyMap, { focus: 'Italy', region: null, regions: true }));
  const split = prepareCountryScene(italyMap, 'Italy', '', { regions: true });
  assert.equal(split.regionNames.length, 20);
  assert.ok(split.regionBorders.length > 20);
  assert.ok(!(await inkOf(drawing, plain)).equals(await inkOf(drawing, split)));

  const countries = await loadCountries();
  const italy = countries.findIndex(({ names }) => names[0] === 'Italy');
  assert.equal(regionsIn(italy).length, 20);
  const closer = flatMap([11.1, 43.4], 7.2);
  await withData(() => loadDetails(closer, { focus: 'Italy', region: 'Tuscany', regions: false }));
  const tuscany = prepareCountryScene(closer, 'Italy', '', { region: 'Tuscany' });
  assert.equal(tuscany.landNames[tuscany.focus], 'Tuscany');
  const spotOf = (longitude, latitude) => Object.values(closer.project([longitude, latitude]));
  assert.ok(insideShape(spotOf(11.33, 43.32), tuscany.land[tuscany.focus]), 'Siena is in Tuscany');
  assert.ok(!insideShape(spotOf(12.39, 43.11), tuscany.land[tuscany.focus]), 'Perugia is not in Tuscany');
  assert.ok(tuscany.towns.some(({ name, capital }) => name === 'Florence' && capital));
  assert.ok(tuscany.regionNames.some(({ name }) => name === 'Umbria') && !tuscany.regionNames.some(({ name }) => name === 'Tuscany'));

  const nameOf = (index) => countries[index].names[0];
  const labels = async (query) => (await matchRegions(query, nameOf)).exact.map(({ label }) => label);
  assert.deepEqual(await labels('toscana'), ['Tuscany, Italy (whole region)']);
  assert.deepEqual(await labels('Texas'), ['Texas, United States of America (whole state)']);
  assert.deepEqual(await labels('County Kerry'), ['Kerry, Ireland (whole county)']);
  assert.equal(findRegion(italy, 'Nowhere'), null);
});

test('every country split into regions has its file, and no region name comes twice', () => {
  const rows = JSON.parse(readFileSync(`${root}public/regions.json`));
  const { divided } = JSON.parse(readFileSync(`${root}public/nature.json`));
  const files = readdirSync(`${root}public/regions`).map((name) => Number.parseInt(name));
  assert.deepEqual([...files].sort((a, b) => a - b), [...divided].sort((a, b) => a - b));
  const countries = JSON.parse(readFileSync(`${root}public/countries.json`));
  const twice = [];
  for (const index of divided) {
    const own = rows.filter(([country]) => country === index);
    const { areas } = JSON.parse(readFileSync(`${root}public/regions/${index}.json`));
    assert.ok(own.length > 1 && own.every(([, place]) => areas[place]?.length), `${countries[index][0][0]} misses a shape`);
    const names = own.map(([, , [name]]) => name);
    twice.push(...names.filter((name, at) => names.indexOf(name) !== at).map((name) => `${countries[index][0][0]}: ${name}`));
  }
  assert.deepEqual(twice, []);
});

test('the world map names the big countries, not their capitals', async () => {
  const { layoutLabels, loadCountryData, matchCountries, Placer, prepareCountryScene, sceneRanges, sceneSeas } = await import(`${bundle}drawing.mjs?world`);
  await withData(loadCountryData);
  const world = prepareCountryScene(flatMap([11, 30], 0.91), null, '');
  assert.deepEqual([world.world, world.focus, world.towns.length, world.peaks.length], [true, -1, 0, 0]);
  const pen = createCanvas(10, 10).getContext('2d');
  const names = layoutLabels(pen, world, new Placer(960, 640), 1, 'Gaegu', [], true, { seas: sceneSeas(world), ranges: sceneRanges(world) }).map(({ glyphs }) => glyphs.map((glyph) => glyph.text).join(''));
  assert.deepEqual(['Brazil', 'Canada', 'Russia', 'China', 'Australia', 'India'].filter((name) => !names.includes(name)), []);
  assert.equal(world.landNames.length, world.land.length);
  assert.equal((await matchCountries('world'))[0].country, '');
  assert.ok(!prepareCountryScene(flatMap([12.6, 42], 4.8), null, '').world);
});

test('a name or an icon can be hidden, and nothing else moves', async () => {
  const drawing = await import(`${bundle}drawing.mjs?hiding`);
  const { parseHidden, prepareScene, signAt } = drawing;
  const scene = prepareScene(map, features, 'Testford');
  const before = await inkOf(drawing, scene);
  const named = scene.signs;
  const town = named.find(({ name }) => name === 'Testford');
  const icon = named.find(({ name, at }) => at && name === 'Castle (icon)');
  assert.ok(town && town.at === null && icon, named.map(({ name }) => name).join(', '));
  const middle = ([left, top, right, bottom]) => [(left + right) / 2, (top + bottom) / 2];
  assert.equal(signAt(scene, middle(town.boxes[0])).name, 'Testford');
  assert.equal(signAt(scene, middle(icon.boxes[0])), icon);
  scene.hidden = [{ name: 'Testford', at: null }, { name: icon.name, at: [icon.at[0] + 2, icon.at[1]] }];
  const after = await inkOf(drawing, scene);
  const gone = named.map(({ name }) => name).filter((name) => !scene.signs.some((sign) => sign.name === name));
  assert.deepEqual(gone.sort(), ['Castle (icon)', 'Testford']);
  for (const { name, boxes } of scene.signs) assert.deepEqual(named.find((sign) => sign.name === name && sign.boxes[0][0] === boxes[0][0])?.boxes, boxes, `${name} moved`);
  assert.ok(changedIn(before, after, WIDTH, icon.boxes[0]) > 20);
  assert.deepEqual(parseHidden([{ name: 'Rome' }, { name: '' }, 4, { name: 'Bar', lngLat: [200, 3] }, { name: 'Pub', lngLat: [1, 2] }]), [{ name: 'Rome' }, { name: 'Bar' }, { name: 'Pub', lngLat: [1, 2] }]);
});

test('a border makes everything around it paler, and only that', async () => {
  const drawing = await import(`${bundle}drawing.mjs?border`);
  const { outlineBounds, parseOutline, pickBorder, prepareScene } = drawing;
  const scene = prepareScene(map, features, '');
  const before = await inkOf(drawing, scene, { poster: false });
  scene.outline = [{ points: [[150, 400], [400, 420], [380, 800], [170, 780]], closed: true }];
  const after = await inkOf(drawing, scene, { poster: false });
  const dark = (ink, [left, top, right, bottom]) => {
    let sum = 0;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) sum += 255 - ink[(y * WIDTH + x) * 4];
    return sum;
  };
  const outside = [20, 60, 460, 360];
  const inside = [190, 440, 360, 760];
  assert.ok(dark(after, outside) < dark(before, outside) * 0.75, 'the outside is not paler');
  assert.ok(Math.abs(dark(after, inside) / dark(before, inside) - 1) < 0.08, 'the inside changed');

  const square = (x, y, size) => [[x, y], [x + size, y], [x + size, y + size], [x, y + size], [x, y]];
  const place = { name: 'Oldtown', label: 'Oldtown, Town', center: [10, 50], bounds: [[9.9, 49.9], [10.1, 50.1]] };
  const found = (name, category, x, geojson) => ({ name, category, longitude: x, latitude: 50, geojson });
  const far = found('Oldtown', 'place', 40, { type: 'Polygon', coordinates: [square(40, 50, 0.02)] });
  const shop = found('Oldtown', 'shop', 10, { type: 'Polygon', coordinates: [square(10.3, 50, 0.001)] });
  const real = found('Oldtown', 'boundary', 10, { type: 'MultiPolygon', coordinates: [[square(10, 50, 0.02)], [square(10.05, 50, 0.01)]] });
  const border = pickBorder([found('Oldtown', 'place', 10, { type: 'Point', coordinates: [10, 50] }), far, shop, real], place);
  assert.deepEqual(outlineBounds(border), [[10, 50], [10.06, 50.02]]);
  assert.equal(pickBorder([far], place), null);
  const round = Array.from({ length: 9000 }, (_, step) => [10 + Math.cos(step / 1432.4) * (1 + (step % 2) * 1e-4), 50 + Math.sin(step / 1432.4)]);
  const tidy = parseOutline({ name: 'Ring', rings: [round] });
  assert.ok(tidy.rings[0].length > 50 && tidy.rings[0].length <= 1500, `${tidy.rings[0].length} points`);
  assert.equal(parseOutline({ name: 'Bad', rings: [[[1, 2], ['a', 3]]] }), null);
});

test('kilometre marks sit on the route, at the right distance', async () => {
  const drawing = await import(`${bundle}drawing.mjs?kilometres`);
  const { kilometreMarks, prepareScene } = drawing;
  const degree = 111.195;
  const straight = [[0, 0], [5.5 / degree, 0]];
  const five = kilometreMarks(straight, [[0, 50], [550, 50]]);
  assert.deepEqual(five.map(({ label }) => label), ['1', '2', '3', '4', '5']);
  five.forEach(({ point: [x, y] }, index) => assert.ok(Math.abs(x - (index + 1) * 100) < 0.5 && y === 50, `${x}`));
  assert.deepEqual(kilometreMarks(straight, [[0, 50], [110, 50]]).map(({ label }) => label), ['5']);
  assert.deepEqual(kilometreMarks(straight, [[0, 50], [20, 50]]), []);
  assert.deepEqual(kilometreMarks([[0, 0]], [[0, 0]]), []);
  const long = kilometreMarks([[0, 0], [1, 0], [1, 1], [0, 1]], [[0, 0], [400, 0], [400, -400], [0, -400]]);
  assert.deepEqual(long.slice(0, 3).map(({ label }) => label), ['20', '40', '60']);
  const scene = prepareScene(map, features, '');
  scene.routes = [{ color: '#2a6fdb', points: [[40, 300], [440, 300]], marks: [{ point: [240, 300], label: '1' }] }];
  const [off, on] = [await inkOf(drawing, scene), await inkOf(drawing, scene, { kilometres: true })];
  assert.ok(changedIn(off, on, WIDTH, [229, 289, 251, 311]) > 60);
  assert.ok(changedIn(off, on, WIDTH, [60, 292, 200, 308]) === 0);
});

test('a saved file keeps the region, the border, the hidden names and the coloured countries', async () => {
  const { DEFAULT_SETTINGS, parseConfig } = await import(`${bundle}drawing.mjs?saved`);
  const config = {
    app: 'roughMaps', version: 1, place: 'Tuscany', title: 'Tuscany', pins: [], routes: [], center: [11, 43], zoom: 7, bearing: 0, style: 'atlas', size: '', dpi: 300,
    settings: { ...DEFAULT_SETTINGS, regions: true, kilometres: true },
    country: 'Italy', region: 'Tuscany',
    highlights: [{ lngLat: [2, 47], color: '#112233', name: 'France' }],
    hidden: [{ name: 'Pisa' }], outline: { name: 'Box', rings: [[[1, 1], [2, 1], [2, 2], [1, 2], [1, 1]]] },
  };
  const read = parseConfig(JSON.stringify(config));
  assert.deepEqual([read.country, read.region, read.settings.regions, read.settings.kilometres], ['Italy', 'Tuscany', true, true]);
  assert.deepEqual([read.highlights, read.hidden, read.outline], [config.highlights, config.hidden, config.outline]);
  const bare = parseConfig(JSON.stringify({ ...config, region: undefined, hidden: undefined, outline: undefined, settings: {} }));
  assert.deepEqual([bare.region, bare.hidden, bare.outline, bare.settings.regions, bare.settings.kilometres], [undefined, undefined, undefined, false, false]);
});

test('every kind of map can be saved as a vector file and a laser file', async () => {
  const drawing = await import(`${bundle}drawing.mjs?files`);
  const { drawSketch, loadCountryData, loadDetails, prepareCountryScene, prepareScene, STYLES, svgCanvas } = drawing;
  await withData(loadCountryData);
  const italyMap = flatMap([12.6, 42], 4.8);
  await withData(() => loadDetails(italyMap, { focus: 'Italy', region: null, regions: true }));
  const town = prepareScene(map, features, 'Testford');
  town.outline = [{ points: [[150, 400], [400, 420], [380, 800], [170, 780]], closed: true }];
  town.routes = [{ color: '#2a6fdb', points: [[40, 300], [440, 300]], marks: [{ point: [240, 300], label: '1' }] }];
  Object.assign(town, { pins, highlights, terrain });
  const scenes = {
    town,
    italy: prepareCountryScene(italyMap, 'Italy', '', { regions: true }),
    libya: prepareCountryScene(flatMap([17, 26.5], 4.8), 'Libya', ''),
    greenland: prepareCountryScene(flatMap([-42, 72], 2.3), 'Greenland', ''),
    world: prepareCountryScene(flatMap([11, 30], 0.91), null, ''),
  };
  document.querySelectorAll = () => [];
  for (const [name, scene] of Object.entries(scenes)) {
    for (const laser of [false, true]) {
      const style = STYLES.find(({ id }) => id === 'atlas');
      const target = svgCanvas(laser ? { paper: style.paper, ink: style.ink, trim: 0 } : null);
      Math.random = seeded();
      assert.ok(await drawSketch(target.canvas, scene, style, plainSettings(drawing.DEFAULT_SETTINGS, { kilometres: true, regions: true }), { width: scene.width, height: scene.height }));
      const svg = await target.toSvg({ width: '210mm', height: '297mm' });
      assert.ok((svg.match(/<path /g) ?? []).length > 20, `${name} is empty`);
      assert.ok(!/NaN|undefined|Infinity/.test(svg.replace(/base64,[A-Za-z0-9+/=]+/g, '')), `${name} has a broken number`);
    }
  }
  delete document.querySelectorAll;
});

test('long straight borders are drawn in short uneven strokes that stay on the line', async () => {
  const { shortStrokes } = await import(`${bundle}drawing.mjs?strokes`);
  const [{ points }] = shortStrokes([{ points: [[0, 0], [480, 0], [480, 30]], closed: false }], 48);
  const along = points.filter(([, y]) => y === 0).map(([x]) => x);
  const steps = along.slice(1).map((x, index) => x - along[index]);
  assert.ok(along.length === 11 && steps.every((step) => step > 20 && step < 76), steps.join(' '));
  assert.ok(new Set(steps.map((step) => Math.round(step))).size > 4);
  assert.deepEqual(points.at(-1), [480, 30]);
});

test('a big print is drawn in memory, and an empty sheet is never handed over', async () => {
  const { prepareScene, renderPng, DEFAULT_SETTINGS, STYLES } = await import(`${bundle}drawing.mjs`);
  const scene = prepareScene(map, features, 'Testford');
  const settings = { ...DEFAULT_SETTINGS, labelFont: FONT, titleFont: FONT, coordsFont: FONT, terrain: 'none' };
  const usual = document.createElement;
  const print = async (width, height, emptyOn) => {
    const tries = [];
    document.createElement = () => {
      const canvas = makeCanvas();
      const open = canvas.getContext.bind(canvas);
      let inMemory;
      canvas.getContext = (kind, options) => {
        const context = open(kind);
        if (inMemory !== undefined || options?.willReadFrequently === undefined) return context;
        inMemory = options.willReadFrequently;
        tries.push(inMemory ? 'memory' : 'graphics card');
        if (emptyOn.includes(tries.at(-1))) context.getImageData = () => ({ data: [0, 0, 0, 0] });
        return context;
      };
      canvas.toBlob = (done) => done(new Blob(['png']));
      return canvas;
    };
    try {
      await renderPng(scene, STYLES[0], settings, { width, height });
    } catch (error) {
      tries.push(error.message);
    } finally {
      document.createElement = usual;
    }
    return tries.filter((step, index) => step !== tries[index - 1]);
  };
  assert.deepEqual(await print(360, 540, []), ['graphics card']);
  assert.deepEqual(await print(360, 540, ['graphics card']), ['graphics card', 'memory']);
  assert.deepEqual(await print(4000, 6000, []), ['memory']);
  const given = await print(360, 540, ['graphics card', 'memory']);
  assert.match(given.at(-1), /too big for your browser/);
});
