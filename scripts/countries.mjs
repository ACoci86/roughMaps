import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { union } from 'polyclip-ts';
import { giveCrimea } from './crimea.mjs';
import { acrossDateLine } from './dateline.mjs';
import { desertName, peakName, rangeName, seaName } from './land-names.mjs';
import { allRegions } from './regions.mjs';
import { lakeName, riverName } from './water-names.mjs';

const folder = process.argv[2];
if (!folder) {
  console.error('Usage: node scripts/countries.mjs <folder with Natural Earth geojson files>');
  process.exit(1);
}

const load = (name) => JSON.parse(readFileSync(join(folder, `${name}.geojson`), 'utf8')).features;
const round = (n, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;
const TOLERANCE = 0.012;
const DETAIL_TOLERANCE = 0.0015;
const WATER_TOLERANCE = 0.003;
const WIDE_TOLERANCE = 0.2;
const NARROW_TOLERANCE = 0.06;
const WIDE_RANK = 4;
const PEAK_RANK = 7;
const ICE_TOLERANCE = 0.035;
const SMALL_ICE_TOLERANCE = 0.009;
const POLAR_ICE = 62;
const SMALLEST_ICE = 0.006;

function away([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function simplify(points, tolerance) {
  if (points.length < 5) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let worst = 0;
    let index = -1;
    for (let i = first + 1; i < last; i++) {
      const d = away(points[i], points[first], points[last]);
      if (d > worst) [worst, index] = [d, i];
    }
    if (index >= 0 && worst > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

function ring(points, detail = false, tolerance = detail ? DETAIL_TOLERANCE : TOLERANCE) {
  const out = [];
  const digits = detail ? 3 : 2;
  for (const [x, y] of simplify(points, tolerance)) {
    const p = [round(x, digits), round(y, digits)];
    const last = out[out.length - 1];
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out;
}

function polygons(geometry, detail = false, tolerance = undefined) {
  const list = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
  return list
    .map((rings) => rings.map((r) => ring(r, detail, tolerance)).filter((r) => r.length >= 4))
    .filter((rings) => rings.length > 0);
}

function lines(geometry, detail = false, tolerance = undefined) {
  const list = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.type === 'MultiLineString' ? geometry.coordinates : [];
  return list.map((l) => ring(l, detail, tolerance)).filter((l) => l.length >= 2);
}

function size(outer) {
  let sum = 0;
  let lat = 0;
  for (let i = 0; i < outer.length; i++) {
    const [x1, y1] = outer[i];
    const [x2, y2] = outer[(i + 1) % outer.length];
    sum += x1 * y2 - x2 * y1;
    lat += y1;
  }
  return (Math.abs(sum) / 2) * Math.cos(((lat / outer.length) * Math.PI) / 180);
}

function insideShapes([x, y], shapes) {
  return shapes.some((rings) => {
    let hit = false;
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i];
        const [xj, yj] = ring[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
      }
    }
    return hit;
  });
}

function withCapital([w, s, e, n], capital, shapes) {
  if (!capital) return [w, s, e, n];
  const [, x, y] = capital;
  const grown = [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)];
  if (grown[2] - grown[0] <= Math.max(40, e - w)) return grown;
  const around = [x - 0.5, y - 0.5, x + 0.5, y + 0.5];
  for (const rings of shapes) {
    for (const [px, py] of rings[0]) {
      if (Math.abs(px - x) > 8 || Math.abs(py - y) > 8) continue;
      around[0] = Math.min(around[0], px);
      around[1] = Math.min(around[1], py);
      around[2] = Math.max(around[2], px);
      around[3] = Math.max(around[3], py);
    }
  }
  return around;
}

function boxOf(ring) {
  return ring.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
}

function anchorOf(shapes, sizes, capital) {
  if (!capital) return sizes.indexOf(Math.max(...sizes));
  const [, x, y] = capital;
  let best = 0;
  let bestDistance = Infinity;
  shapes.forEach((rings, i) => {
    const [w, s, e, n] = boxOf(rings[0]);
    const distance = Math.hypot(Math.max(w - x, 0, x - e), Math.max(s - y, 0, y - n));
    if (distance < bestDistance || (distance === bestDistance && sizes[i] > sizes[best])) {
      bestDistance = distance;
      best = i;
    }
  });
  return best;
}

function mainBounds(shapes, capital) {
  if (!shapes.length) return [0, 0, 0, 0];
  const sizes = shapes.map((rings) => size(rings[0]));
  const biggest = Math.max(...sizes);
  const [bw, bs, be, bn] = boxOf(shapes[anchorOf(shapes, sizes, capital)][0]);
  const beside = ([w, s, e, n], [west, south, east, north]) => w < east + 2.5 && e > west - 2.5 && s < north + 2.5 && n > south - 2.5;
  const boxes = shapes.map((rings) => boxOf(rings[0]));
  const linked = new Set(boxes.keys().filter((i) => beside(boxes[i], [bw, bs, be, bn])));
  const sizeable = [...boxes.keys()].filter((i) => sizes[i] >= biggest * 0.01);
  for (let before = -1; before !== linked.size; ) {
    before = linked.size;
    for (const i of sizeable) if (sizeable.some((j) => linked.has(j) && beside(boxes[i], boxes[j]))) linked.add(i);
  }
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  shapes.forEach((rings, i) => {
    const large = sizes[i] >= biggest * 0.2 && sizes[i] >= 0.5;
    if (!large && !linked.has(i)) return;
    for (const [x, y] of rings[0]) {
      w = Math.min(w, x);
      s = Math.min(s, y);
      e = Math.max(e, x);
      n = Math.max(n, y);
    }
  });
  return [w, s, e, n];
}

const TOWN_NAMES = { Kobenhavn: 'Copenhagen', København: 'Copenhagen', Muineachan: 'Monaghan', 'Ros Comain': 'Roscommon' };
const CRIMEA = ['Crimea', 'Sevastopol'];

function middleOf(shapes) {
  const outer = shapes.reduce((best, rings) => (size(rings[0]) > size(best[0]) ? rings : best));
  const [w, s, e, n] = boxOf(outer[0]);
  let best = [(w + e) / 2, (s + n) / 2];
  let most = -1;
  for (let column = 1; column < 16; column++) {
    for (let row = 1; row < 16; row++) {
      const point = [w + ((e - w) * column) / 16, s + ((n - s) * row) / 16];
      if (!insideShapes(point, [outer])) continue;
      const room = Math.min(...outer.flatMap((ring) => ring.slice(1).map((end, i) => away(point, ring[i], end))));
      if (room > most) [best, most] = [point, room];
    }
  }
  return best.map((value) => round(value));
}

const capitals = new Map();
const places = load('ne_10m_populated_places_simple');
const RANK = { 'Admin-0 capital': 3, 'Admin-0 capital alt': 2, 'Admin-0 region capital': 2, 'Admin-1 capital': 1, 'Admin-1 region capital': 1 };

function near([x, y], shapes, reach) {
  return shapes.some((rings) => {
    const [w, s, e, n] = rings[0].reduce((b, [px, py]) => [Math.min(b[0], px), Math.min(b[1], py), Math.max(b[2], px), Math.max(b[3], py)], [Infinity, Infinity, -Infinity, -Infinity]);
    return x >= w - reach && x <= e + reach && y >= s - reach && y <= n + reach;
  });
}

const MISSING_CAPITALS = {
  Jersey: ['Saint Helier', -2.107, 49.186],
  Guernsey: ['Saint Peter Port', -2.536, 49.455],
  Anguilla: ['The Valley', -63.057, 18.217],
  'British Virgin Islands': ['Road Town', -64.619, 18.428],
  Montserrat: ['Brades', -62.211, 16.792],
  Nauru: ['Yaren', 166.92, -0.547],
  'Norfolk Island': ['Kingston', 167.96, -29.056],
  'Pitcairn Islands': ['Adamstown', -130.101, -25.066],
  'Saint Barthélemy': ['Gustavia', -62.849, 17.896],
  'Saint Helena': ['Jamestown', -5.717, -15.925],
  'Saint Martin': ['Marigot', -63.083, 18.068],
  'Sint Maarten': ['Philipsburg', -63.046, 18.026],
  'Saint Pierre and Miquelon': ['Saint-Pierre', -56.177, 46.78],
  'Turks and Caicos Islands': ['Cockburn Town', -71.14, 21.462],
  'Wallis and Futuna': ['Mata-Utu', -176.174, -13.282],
  'Australian Indian Ocean Territories': ['Flying Fish Cove', 105.679, -10.422],
  'British Indian Ocean Territory': ['Diego Garcia', 72.411, -7.313],
  'French Southern and Antarctic Lands': ['Port-aux-Français', 70.22, -49.35],
};

const SEATS = {
  'South Africa': ['Pretoria', 28.23, -25.7],
  Benin: ['Porto-Novo', 2.62, 6.48],
  Burundi: ['Gitega', 29.93, -3.43],
  'Ivory Coast': ['Yamoussoukro', -5.28, 6.82],
  Kazakhstan: ['Astana', 71.43, 51.18],
  Myanmar: ['Naypyidaw', 96.12, 19.77],
  Tanzania: ['Dodoma', 35.75, -6.18],
  Palestine: ['Ramallah', 35.21, 31.9],
  Palau: ['Ngerulmud', 134.62, 7.5],
  'Turkish Republic of Northern Cyprus': ['North Nicosia', 33.36, 35.19],
  'United States Virgin Islands': ['Charlotte Amalie', -64.93, 18.34],
  Denmark: ['Copenhagen', 12.56, 55.68],
  Colombia: ['Bogotá', -74.09, 4.6],
  Andorra: ['Andorra la Vella', 1.52, 42.5],
  Guam: ['Hagåtña', 144.75, 13.47],
};

function localCapital(shapes, among = places) {
  let best = null;
  for (const { properties: p } of among) {
    if (/station/i.test(p.featurecla)) continue;
    const point = [p.longitude, p.latitude];
    const inside = insideShapes(point, shapes);
    if (!inside && !near(point, shapes, 0.15)) continue;
    const score = (inside ? 1e12 : 0) + (RANK[p.featurecla] ?? 0) * 1e9 + (p.pop_max ?? 0);
    if (!best || score > best.score) best = { score, name: p.name.replace(/\s+/g, ' '), lng: round(p.longitude), lat: round(p.latitude) };
  }
  return best;
}

for (const { properties: p } of places) {
  if (p.featurecla !== 'Admin-0 capital') continue;
  const capital = { name: p.name.replace(/\s+/g, ' '), lng: round(p.longitude), lat: round(p.latitude), pop: p.pop_max ?? 0 };
  for (const key of [p.adm0_a3, p.adm0name]) {
    const best = capitals.get(key);
    if (!best || best.pop < capital.pop) capitals.set(key, capital);
  }
}

function outlinesOf(name, detail) {
  const outlines = new Map(load(name).map(({ properties: p, geometry }) => [p.ADMIN, acrossDateLine(polygons(geometry, detail))]));
  const [russia, ukraine] = giveCrimea(outlines.get('Russia'), outlines.get('Ukraine'));
  return outlines.set('Russia', russia).set('Ukraine', ukraine);
}

const outlines = outlinesOf('ne_50m_admin_0_countries', false);
const details = outlinesOf('ne_10m_admin_0_countries', true);

const NO_COUNTRY = ['Siachen Glacier'];
const CODES = { Kosovo: 'XKK XK' };
const codesOf = ({ ADMIN: name, ISO_A3_EH: three, ISO_A2_EH: two }) => CODES[name] ?? (/^[A-Z]{3}$/.test(three) && /^[A-Z]{2}$/.test(two) ? `${three} ${two}` : '');
const NAME_KEYS = ['NAME_EN', 'NAME_LONG', 'ADMIN', 'NAME', 'NAME_CIAWF', 'NAME_SORT', 'NAME_ALT', 'FORMAL_EN'];

const countries = load('ne_50m_admin_0_countries')
  .map(({ properties: p }) => {
    const keys = [...NAME_KEYS, ...Object.keys(p).filter((k) => /^NAME_[A-Z]{2,3}$/.test(k) && !NAME_KEYS.includes(k))];
    const names = [...new Set(keys.map((k) => p[k]).filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim()))];
    const shapes = outlines.get(p.ADMIN);
    const detail = details.get(p.ADMIN) ?? shapes;
    const found = capitals.get(p.ADM0_A3) ?? capitals.get(p.ADMIN) ?? capitals.get(p.NAME_LONG) ?? localCapital(detail);
    const missing = MISSING_CAPITALS[p.NAME_EN] ?? MISSING_CAPITALS[p.ADMIN];
    const capital = SEATS[p.NAME_EN] ?? SEATS[p.ADMIN] ?? (found ? [found.name, found.lng, found.lat] : missing ?? null);
    return [
      names,
      NO_COUNTRY.includes(p.NAME) ? '' : p.NAME ?? names[0],
      capital,
      [round(p.LABEL_X), round(p.LABEL_Y)],
      withCapital(mainBounds(detail, capital), capital, detail),
      shapes,
      codesOf(p),
      detail,
    ];
  })
  .filter((c) => c[0].length && c[5].length)
  .sort((a, b) => a[0][0].localeCompare(b[0][0]));

const detailFolder = new URL('../public/detail/', import.meta.url);
mkdirSync(detailFolder, { recursive: true });
countries.forEach((country, i) => {
  writeFileSync(new URL(`${i}.json`, detailFolder), JSON.stringify(country.pop()));
});
for (const file of readdirSync(detailFolder)) {
  const index = Number(file.replace(/\.json$/, ''));
  if (!Number.isInteger(index) || index >= countries.length) rmSync(new URL(file, detailFolder));
}

const lakes = load('ne_50m_lakes')
  .map(({ properties: p, geometry }) => [lakeName(p.name), polygons(geometry)])
  .filter(([, shapes]) => shapes.length);

const rivers = load('ne_50m_rivers_lake_centerlines')
  .filter(({ properties: p }) => p.featurecla !== 'Lake Centerline')
  .map(({ properties: p, geometry }) => [riverName(p.name), p.scalerank ?? 9, lines(geometry)])
  .filter(([, , parts]) => parts.length);

const wide = (rank) => (rank <= WIDE_RANK ? WIDE_TOLERANCE : NARROW_TOLERANCE);

const seas = load('ne_10m_geography_marine_polys')
  .map(({ properties: p, geometry }) => [seaName(p), p.scalerank, polygons(geometry, false, wide(p.scalerank))])
  .filter(([name, , shapes]) => name && shapes.length);

const ranges = load('ne_10m_geography_regions_polys')
  .filter(({ properties: p }) => p.FEATURECLA === 'Range/mtn')
  .map(({ properties: p, geometry }) => [rangeName(p), p.SCALERANK, polygons(geometry, false, wide(p.SCALERANK))])
  .filter(([name, , shapes]) => name && shapes.length);

const deserts = load('ne_10m_geography_regions_polys')
  .filter(({ properties: p }) => p.FEATURECLA === 'Desert')
  .map(({ properties: p, geometry }) => [desertName(p), p.SCALERANK, polygons(geometry, false, wide(p.SCALERANK))])
  .filter(([name, , shapes]) => name && shapes.length);

const iceSheets = load('ne_10m_glaciated_areas').filter(({ properties: p }) => p.name !== 'Antarctic Ice Sheet');
const isGreenland = ({ properties: p }) => p.name === 'Greenland Ice Sheet';
const greenland = union(...iceSheets.filter(isGreenland).map(({ geometry }) => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)));
const ice = [{ properties: { name: 'Greenland Ice Sheet', scalerank: 0 }, geometry: { type: 'MultiPolygon', coordinates: greenland } }, ...iceSheets.filter((sheet) => !isGreenland(sheet))]
  .map(({ properties: p, geometry }) => {
    const [[outer]] = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const fine = Math.abs(outer[0][1]) < POLAR_ICE || /jökull/i.test(p.name ?? '');
    return [p.name ?? '', p.scalerank, polygons(geometry, fine, fine ? SMALL_ICE_TOLERANCE : ICE_TOLERANCE).filter((rings) => size(rings[0]) >= SMALLEST_ICE)];
  })
  .filter(([, , shapes]) => shapes.length);

const peaks = load('ne_10m_geography_regions_elevation_points')
  .filter(({ properties: p }) => p.featurecla === 'mountain' && p.name && p.scalerank <= PEAK_RANK)
  .sort((first, second) => first.properties.scalerank - second.properties.scalerank || second.properties.elevation - first.properties.elevation)
  .map(({ properties: p, geometry: { coordinates: [x, y] } }) => [peakName(p.name), round(x), round(y)]);

const CELL = 15;
const waterFolder = new URL('../public/waters/', import.meta.url);
rmSync(waterFolder, { recursive: true, force: true });
mkdirSync(waterFolder, { recursive: true });
const cells = new Map();
const share = (kind, entry, points) => {
  const [w, s, e, n] = boxOf(points);
  for (let column = Math.floor(w / CELL); column <= Math.floor(e / CELL); column++) {
    for (let row = Math.floor(s / CELL); row <= Math.floor(n / CELL); row++) {
      const key = `${column}_${row}`;
      if (!cells.has(key)) cells.set(key, { lakes: [], rivers: [] });
      cells.get(key)[kind].push(entry);
    }
  }
};
let count = 0;
const WRONG_NAMES = { 'Lago di Como': 'Lago Maggiore' };
for (const file of ['ne_10m_lakes', 'ne_10m_lakes_europe']) {
  for (const { properties: p, geometry } of load(file)) {
    const shapes = polygons(geometry, true, WATER_TOLERANCE);
    const name = (file === 'ne_10m_lakes' && WRONG_NAMES[p.name]) || lakeName(p.name);
    if (shapes.length) share('lakes', [count++, name, shapes], shapes.flatMap((rings) => rings[0]));
  }
}
for (const { properties: p, geometry } of [...load('ne_10m_rivers_lake_centerlines'), ...load('ne_10m_rivers_europe')]) {
  if (!geometry || /lake centerline/i.test(p.featurecla)) continue;
  const parts = lines(geometry, true, WATER_TOLERANCE);
  if (parts.length) share('rivers', [count++, riverName(p.name), p.scalerank ?? 9, parts], parts.flat());
}
for (const [key, cell] of cells) writeFileSync(new URL(`${key}.json`, waterFolder), JSON.stringify(cell));

const codeOrder = load('ne_50m_admin_0_countries').map(({ properties: p }) => [p.ADM0_A3, countries.findIndex(([names]) => names.includes(p.ADMIN))]);
const indexOf = new Map(codeOrder);
const regionFolder = new URL('../public/regions/', import.meta.url);
rmSync(regionFolder, { recursive: true, force: true });
mkdirSync(regionFolder, { recursive: true });
const regionRows = [];
const provinces = load('ne_10m_admin_1_states_provinces').map((feature) => (CRIMEA.includes(feature.properties.name) ? { ...feature, properties: { ...feature.properties, adm0_a3: 'UKR' } } : feature));
for (const [index, { areas, borders }] of allRegions(provinces, (p) => indexOf.get(p.adm0_a3) ?? -1, (country) => countries[country][5].some((rings) => rings[0].some(([x]) => x > 180)))) {
  writeFileSync(new URL(`${index}.json`, regionFolder), JSON.stringify({ borders, areas: areas.map(({ shapes }) => shapes) }));
  areas.forEach(({ names, kind, shapes }, place) => {
    const [w, s, e, n] = boxOf(shapes.flatMap((rings) => rings[0]));
    const capital = localCapital(shapes, places.filter(({ properties: p }) => p.longitude > w && p.longitude < e && p.latitude > s && p.latitude < n && insideShapes([p.longitude, p.latitude], shapes)));
    regionRows.push([index, place, names, kind, mainBounds(shapes, null), middleOf(shapes), capital ? [TOWN_NAMES[capital.name] ?? capital.name, capital.lng, capital.lat] : null]);
  });
}
writeFileSync(new URL('../public/regions.json', import.meta.url), JSON.stringify(regionRows));
writeFileSync(new URL('../public/countries.json', import.meta.url), JSON.stringify(countries));
writeFileSync(new URL('../public/nature.json', import.meta.url), JSON.stringify({ lakes, rivers, cells: [...cells.keys()].sort(), seas, ranges, deserts, ice, peaks, divided: [...new Set(regionRows.map(([index]) => index))] }));
console.log(`Wrote ${countries.length} countries, ${lakes.length} lakes, ${rivers.length} rivers, ${seas.length} seas, ${ranges.length} mountain ranges, ${deserts.length} deserts, ${ice.length} glaciers, ${peaks.length} peaks, ${regionRows.length} regions`);
