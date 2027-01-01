import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerHooks } from 'node:module';
import { deflateRawSync } from 'node:zlib';
import { DOMParser } from '@xmldom/xmldom';
import * as gpx from '../src/gpx.ts';

globalThis.DOMParser = DOMParser;
registerHooks({ resolve: (name, context, next) => next(name === './gpx' ? './gpx.ts' : name, context) });
const { parseKml, unzipKml } = await import('../src/kml.ts');

const wrap = (inside) => `<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>${inside}</Document></kml>`;

const map = wrap(`
  <Style id="icon-blue-normal"><IconStyle><color>ffd18802</color></IconStyle></Style>
  <Style id="icon-blue-highlight"><IconStyle><color>ff0000ff</color></IconStyle></Style>
  <StyleMap id="icon-blue">
    <Pair><key>highlight</key><styleUrl>#icon-blue-highlight</styleUrl></Pair>
    <Pair><key>normal</key><styleUrl>#icon-blue-normal</styleUrl></Pair>
  </StyleMap>
  <Style id="line-orange"><LineStyle><color>ff007cf5</color></LineStyle></Style>
  <Folder>
    <Placemark><name>Bridge &amp; river</name><styleUrl>#icon-blue</styleUrl><Point><coordinates>
      -6.26,53.34,0
    </coordinates></Point></Placemark>
    <Placemark><name>No colour</name><Point><coordinates>-6.25,53.35,0</coordinates></Point></Placemark>
    <Placemark><name>Off the earth</name><Point><coordinates>-6.25,153.35,0</coordinates></Point></Placemark>
    <Placemark><name>Walk</name><styleUrl>#line-orange</styleUrl><LineString><coordinates>-6.2,53.3,0 -6.1,53.31,0
      -6.0,53.32,0</coordinates></LineString></Placemark>
    <Placemark><name>Hike</name><LineString><coordinates>1,2,10 1.1,2.1,25.4</coordinates></LineString></Placemark>
    <Placemark><name>Garden</name><Polygon><outerBoundaryIs><LinearRing><coordinates>1,1 2,1 2,2 1,1</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark>
  </Folder>`);

function zip(files) {
  const parts = [];
  const list = [];
  let offset = 0;
  for (const { name, text, pack } of files) {
    const title = Buffer.from(name);
    const plain = Buffer.from(text);
    const body = pack ? deflateRawSync(plain) : plain;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(pack ? 8 : 0, 8);
    head.writeUInt32LE(body.length, 18);
    head.writeUInt32LE(plain.length, 22);
    head.writeUInt16LE(title.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(pack ? 8 : 0, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(plain.length, 24);
    entry.writeUInt16LE(title.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(head, title, body);
    list.push(entry, title);
    offset += 30 + title.length + body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(offset, 16);
  const whole = Buffer.concat([...parts, ...list, end]);
  return whole.buffer.slice(whole.byteOffset, whole.byteOffset + whole.length);
}

test('reads places, lines, shapes and their colours from a Google My Maps file', () => {
  const trip = parseKml(map);
  assert.deepEqual(trip.stops, [
    { lngLat: [-6.26, 53.34], name: 'Bridge & river', ele: null, color: '#0288d1' },
    { lngLat: [-6.25, 53.35], name: 'No colour', ele: null, color: null },
  ]);
  assert.deepEqual(trip.tracks, [
    { points: [[-6.2, 53.3], [-6.1, 53.31], [-6, 53.32]], ele: null, color: '#f57c00' },
    { points: [[1, 2], [1.1, 2.1]], ele: [10, 25] },
    { points: [[1, 1], [2, 1], [2, 2], [1, 1]], ele: null },
  ]);
  assert.equal(gpx.gpxImportMessage(trip, 'trip.kml'), 'Added 3 routes and 2 pins from trip.kml.');
});

test('takes more pins from a map than from a walk, and says what it left out', () => {
  const pins = Array.from({ length: 103 }, (_, index) => `<Placemark><name>P${index}</name><Point><coordinates>${index / 10},5</coordinates></Point></Placemark>`);
  const trip = parseKml(wrap(pins.join('')));
  assert.equal(trip.stops.length, 100);
  assert.equal(gpx.gpxImportMessage(trip, 'big.kml'), 'Added 100 pins from big.kml. Skipped 3 pins (per-file limits: 40 routes and 100 pins).');
});

test('explains files it cannot use', () => {
  assert.throws(() => parseKml(wrap('<NetworkLink><Link><href>https://example.com</href></Link></NetworkLink>')), /only holds a link/);
  assert.throws(() => parseKml(wrap('')), /No places or lines/);
  assert.throws(() => parseKml('<gpx></gpx>'), /not a KML file/);
});

test('opens a KMZ, packed or not, and finds the map among the pictures', async () => {
  for (const pack of [true, false]) {
    const text = await unzipKml(zip([{ name: 'images/icon.png', text: 'picture', pack: false }, { name: 'doc.kml', text: map, pack }]));
    assert.equal(text, map);
  }
  await assert.rejects(unzipKml(zip([{ name: 'readme.txt', text: 'hello', pack: true }])), /no map inside/);
  await assert.rejects(unzipKml(new ArrayBuffer(40)), /damaged/);
});
