import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DOMParser } from '@xmldom/xmldom';
import * as gpx from '../src/gpx.ts';

globalThis.DOMParser = DOMParser;
const { gpxImportMessage, parseGpx } = gpx;

test('skips missing and blank coordinates but keeps zero in tracks, routes and waypoints', () => {
  const trip = parseGpx(`
    <gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1" creator="roughMaps test">
      <trk><trkseg>
        <trkpt lat="0" lon="12"><ele>11</ele></trkpt>
        <trkpt lon="12.1"><ele>99</ele></trkpt>
        <trkpt lat="4" lon=" "><ele>99</ele></trkpt>
        <trkpt lat="1" lon="0"><ele>22</ele></trkpt>
      </trkseg></trk>
      <rte>
        <rtept lat="2" lon="0"/>
        <rtept lat="" lon="3"/>
        <rtept lat="0" lon="4"/>
      </rte>
      <wpt lat="6"><name>Missing longitude</name></wpt>
      <wpt lat=" " lon="3"><name>Blank latitude</name></wpt>
      <wpt lat="0" lon="0"><name>Origin</name><ele>7</ele></wpt>
    </gpx>
  `);

  assert.deepEqual(trip.tracks, [
    { points: [[12, 0], [0, 1]], ele: [11, 22] },
    { points: [[0, 2], [4, 0]], ele: null },
  ]);
  assert.deepEqual(trip.stops, [{ lngLat: [0, 0], name: 'Origin', ele: 7 }]);
});

function gpxWithCounts(tracks, stops) {
  const segment = '<trkseg><trkpt lat="50" lon="4"/><trkpt lat="50.1" lon="4.1"/></trkseg>';
  const waypoints = Array.from({ length: stops }, (_, i) => `<wpt lat="50" lon="4"><name>Stop ${i + 1}</name></wpt>`);
  return `<gpx><trk>${segment.repeat(tracks)}</trk>${waypoints.join('')}</gpx>`;
}

test('reports how many routes and pins were skipped above the per-file limits', () => {
  const trip = parseGpx(gpxWithCounts(22, 31));
  assert.equal(trip.tracks.length, 20);
  assert.equal(trip.stops.length, 30);
  assert.equal(trip.stops.at(-1).name, 'Stop 30');
  assert.equal(trip.skippedTracks, 2);
  assert.equal(trip.skippedStops, 1);
  assert.equal(gpxImportMessage(trip, 'walk.gpx'),
    'Added 20 routes and 30 pins from walk.gpx. Skipped 2 routes and 1 pin (per-file limits: 20 routes and 30 pins).');
});

test('shows no warning when the limits are met exactly', () => {
  const trip = parseGpx(gpxWithCounts(20, 30));
  assert.equal(trip.skippedTracks, 0);
  assert.equal(trip.skippedStops, 0);
  assert.equal(gpxImportMessage(trip, 'walk.gpx'), 'Added 20 routes and 30 pins from walk.gpx.');
});

test('reports when a route was simplified to fit the point limit', () => {
  const points = Array.from({ length: 501 }, (_, i) => `<trkpt lat="50" lon="${4 + i / 1000}"/>`);
  const trip = parseGpx(`<gpx><trk><trkseg>${points.join('')}</trkseg></trk></gpx>`);
  assert.ok(trip.tracks[0].points.length <= 500);
  assert.deepEqual(trip.tracks[0].points.at(0), [4, 50]);
  assert.deepEqual(trip.tracks[0].points.at(-1), [4.5, 50]);
  assert.equal(trip.simplifiedTracks, 1);
  assert.equal(gpxImportMessage(trip, 'walk.gpx'),
    'Added 1 route from walk.gpx. Simplified 1 route to at most 500 points.');
});
