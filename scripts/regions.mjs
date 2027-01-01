import { acrossDateLine } from './dateline.mjs';
import { groupOf, isCityCounty, namesOf } from './region-names.mjs';

const TOLERANCES = [[40, 0.012], [14, 0.006], [0, 0.003]];
const SMALLEST_SHARE = 0.000004;

const keyOf = ([x, y]) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)}`;
const signed = (ring) => ring.reduce((sum, [x, y], i) => sum + ring.at(i - 1)[0] * y - x * ring.at(i - 1)[1], 0) / 2;
const inside = ([x, y], ring) =>
  ring.reduce((odd, [ax, ay], i) => {
    const [bx, by] = ring.at(i - 1);
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
  }, false);

function edgesOf(polygons) {
  const edges = new Map();
  for (const rings of polygons) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [from, to] = [keyOf(ring[i - 1]), keyOf(ring[i])];
        if (from === to) continue;
        const back = `${to}|${from}`;
        if (edges.has(back)) edges.delete(back);
        else edges.set(`${from}|${to}`, { from, to, start: ring[i - 1], end: ring[i] });
      }
    }
  }
  return edges;
}

function ringsOf(edges) {
  const leaving = new Map();
  for (const edge of edges.values()) {
    if (!leaving.has(edge.from)) leaving.set(edge.from, []);
    leaving.get(edge.from).push(edge);
  }
  const rings = [];
  for (const [, list] of leaving) {
    while (list.length) {
      const first = list.pop();
      const ring = [first];
      for (let edge = first; edge.to !== first.from; ) {
        edge = leaving.get(edge.to)?.pop();
        if (!edge) break;
        ring.push(edge);
      }
      if (ring.at(-1).to === first.from) rings.push(ring);
    }
  }
  return rings;
}

function away([px, py], [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const long = dx * dx + dy * dy;
  const t = long ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / long)) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function simplify(points, tolerance) {
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop();
    let [worst, index] = [tolerance, -1];
    for (let i = first + 1; i < last; i++) {
      const gap = away(points[i], points[first], points[last]);
      if (gap > worst) [worst, index] = [gap, i];
    }
    if (index >= 0) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, i) => keep[i]).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
}

function arcsOf(ring, corners) {
  const start = Math.max(0, ring.findIndex((edge) => corners.has(edge.from)));
  const turned = [...ring.slice(start), ...ring.slice(0, start)];
  const arcs = [[]];
  turned.forEach((edge, i) => {
    if (i && corners.has(edge.from)) arcs.push([]);
    arcs.at(-1).push(edge);
  });
  return arcs;
}

function smooth(arc, tolerance) {
  const points = [arc[0].start, ...arc.map((edge) => edge.end)];
  const [first, last] = [`${arc[0].from}|${arc[0].to}`, `${arc.at(-1).to}|${arc.at(-1).from}`];
  return first <= last ? simplify(points, tolerance) : simplify(points.reverse(), tolerance).reverse();
}

const withoutRepeats = (points) => points.filter(([x, y], i) => !i || points[i - 1][0] !== x || points[i - 1][1] !== y);

function joinLines(lines) {
  const ends = new Map();
  const at = ([x, y]) => `${x},${y}`;
  const add = (line) => [line[0], line.at(-1)].forEach((end) => ends.set(at(end), [...(ends.get(at(end)) ?? []), line]));
  const remove = (line) => [line[0], line.at(-1)].forEach((end) => ends.set(at(end), ends.get(at(end)).filter((other) => other !== line)));
  lines.forEach(add);
  for (const [spot, here] of ends) {
    if (here.length !== 2 || here[0] === here[1]) continue;
    const [first, second] = ends.get(spot);
    if (!first || !second) continue;
    remove(first);
    remove(second);
    const before = at(first.at(-1)) === spot ? first : [...first].reverse();
    const after = at(second[0]) === spot ? second : [...second].reverse();
    add([...before, ...after.slice(1)]);
  }
  return [...new Set([...ends.values()].flat())];
}

function longestShared(edges, groups) {
  let [best, most] = [null, 0];
  for (const [name, others] of groups) {
    const shared = [...edges.values()].reduce((sum, { from, to, start, end }) => sum + (others.has(`${to}|${from}`) ? Math.hypot(end[0] - start[0], end[1] - start[1]) : 0), 0);
    if (shared > most) [best, most] = [name, shared];
  }
  return best;
}

function regionsOf(features, crosses) {
  const groups = new Map();
  const loose = [];
  for (const { properties, geometry } of features) {
    const polygons = acrossDateLine(geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates, crosses);
    const name = isCityCounty(properties) ? null : groupOf(properties);
    if (!name) {
      loose.push(polygons);
      continue;
    }
    if (!groups.has(name)) groups.set(name, { parts: [], polygons: [] });
    groups.get(name).parts.push(properties);
    groups.get(name).polygons.push(...polygons);
  }
  const outlines = new Map([...groups].map(([name, { polygons }]) => [name, edgesOf(polygons)]));
  for (const polygons of loose) {
    const home = longestShared(edgesOf(polygons), outlines);
    if (!home) continue;
    groups.get(home).polygons.push(...polygons);
    outlines.set(home, edgesOf(groups.get(home).polygons));
  }
  const around = new Map();
  for (const edges of outlines.values()) {
    for (const { from, to } of edges.values()) {
      if (!around.has(from)) around.set(from, new Set());
      if (!around.has(to)) around.set(to, new Set());
      around.get(from).add(to);
      around.get(to).add(from);
    }
  }
  const corners = new Set([...around].filter(([, others]) => others.size !== 2).map(([spot]) => spot));
  const owners = new Map();
  for (const [name, edges] of outlines) {
    for (const { from, to } of edges.values()) {
      const key = from < to ? `${from}|${to}` : `${to}|${from}`;
      owners.set(key, [...(owners.get(key) ?? []), name]);
    }
  }
  const shared = ({ from, to }) => owners.get(from < to ? `${from}|${to}` : `${to}|${from}`).length > 1;
  const borders = new Map();
  const heights = [...groups.values()].flatMap(({ polygons }) => polygons.filter((rings) => Math.abs(signed(rings[0])) > 0.05).flatMap((rings) => rings[0].map(([, y]) => y)));
  const tall = heights.reduce((most, y) => Math.max(most, y), -90) - heights.reduce((least, y) => Math.min(least, y), 90);
  const [, tolerance] = TOLERANCES.find(([least]) => tall >= least) ?? TOLERANCES.at(-1);
  const areas = [...groups].map(([name, { parts, polygons }]) => {
    const upward = Math.sign(signed(polygons[0][0]));
    const rings = ringsOf(outlines.get(name)).map((ring) => {
      const arcs = arcsOf(ring, corners);
      return arcs.flatMap((arc) => {
        const line = smooth(arc, tolerance);
        if (shared(arc[0])) borders.set([`${arc[0].from}|${arc[0].to}`, `${arc.at(-1).to}|${arc.at(-1).from}`].sort()[0], line);
        return line;
      });
    }).map(withoutRepeats);
    const biggest = Math.max(...rings.map((ring) => Math.abs(signed(ring))));
    const kept = rings.filter((ring) => ring.length >= 4 && Math.abs(signed(ring)) >= Math.max(SMALLEST_SHARE, biggest * 5e-5) * (biggest > 0.01 ? 1 : 0));
    const shapes = kept.filter((ring) => Math.sign(signed(ring)) === upward).map((ring) => [ring]);
    for (const hole of kept.filter((ring) => Math.sign(signed(ring)) !== upward)) shapes.find(([outer]) => inside(hole[0], outer))?.push(hole);
    return { ...namesOf(name, parts), shapes };
  }).filter(({ shapes }) => shapes.length);
  return { areas, borders: joinLines([...borders.values()].map(withoutRepeats).filter((line) => line.length > 1)) };
}

export function allRegions(features, countryOf, crosses) {
  const byCountry = new Map();
  for (const feature of features) {
    const index = countryOf(feature.properties);
    if (index < 0) continue;
    if (!byCountry.has(index)) byCountry.set(index, []);
    byCountry.get(index).push(feature);
  }
  return [...byCountry]
    .filter(([, list]) => list.length > 1)
    .map(([index, list]) => [index, regionsOf(list, crosses(index))])
    .filter(([, { areas }]) => areas.length > 1)
    .sort(([first], [second]) => first - second);
}
