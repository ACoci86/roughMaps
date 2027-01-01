import { contourLines, hachureStrokes, heightBands, onRidges, ridgeLines, type Contour, type Hachure } from '../terrain';
import { rippleLines, type Ripple } from '../ripples';
import { splitFields } from '../fields';
import { hash } from '../ink';
import { plantRows, rowAngle, type Plant } from '../planting';
import { regionRooms, type Room } from '../regions';
import { boundsOf, finder, lineLength, spaced } from '../shapes';
import { spotsFor } from './doodling';
import type { Line, Point, Scene, Shape, Track } from './scene';

const SEA_STEP = 3;
const SHORTEST_RUN = 8;

function remembered<Key extends object, Value>(make: (key: Key) => Value): (key: Key) => Value {
  const cache = new WeakMap<Key, Value>();
  return (key) => {
    let value = cache.get(key);
    if (value === undefined) cache.set(key, (value = make(key)));
    return value;
  };
}

const contours = remembered(contourLines);
const bands = remembered(heightBands);
const hachures = remembered(hachureStrokes);
const ridges = remembered(ridgeLines);

function dryRuns(points: Point[], wet: (point: Point) => boolean): Point[][] | null {
  const runs: Point[][] = [];
  let run: Point[] | null = null;
  let last = points[0];
  let touched = wet(last);
  if (!touched) runs.push((run = [last]));
  for (let index = 1; index < points.length; index++) {
    const [fromX, fromY] = points[index - 1];
    const [toX, toY] = points[index];
    const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toY - fromY) / SEA_STEP));
    for (let step = 1; step <= steps; step++) {
      const share = step / steps;
      const point: Point = [fromX + (toX - fromX) * share, fromY + (toY - fromY) * share];
      if (wet(point)) {
        touched = true;
        if (run && run[run.length - 1] !== last) run.push(last);
        run = null;
      } else if (!run) runs.push((run = [point]));
      else if (step === steps) run.push(point);
      last = point;
    }
  }
  return touched ? runs : null;
}

export const sceneContours = remembered((scene: Scene): Contour[] => {
  if (!scene.terrain) return [];
  const sea = scene.sea ?? [];
  if (!sea.length) return contours(scene.terrain);
  const wet = finder(sea, scene.height);
  return contours(scene.terrain).flatMap((contour) => {
    const points = contour.closed ? [...contour.points, contour.points[0]] : contour.points;
    const runs = dryRuns(points, wet);
    if (!runs) return [contour];
    return runs.filter((run) => lineLength(run) > SHORTEST_RUN).map((run) => ({ ...contour, points: run, closed: false }));
  });
});

export function sceneBands(scene: Scene): ReturnType<typeof heightBands> | null {
  return scene.terrain ? bands(scene.terrain) : null;
}

export const sceneHachures = remembered((scene: Scene): Hachure[] => {
  if (!scene.terrain) return [];
  if (!scene.water.length) return hachures(scene.terrain);
  const wet = finder(scene.water, scene.height);
  return hachures(scene.terrain).filter(({ from, to }) => !wet(from) && !wet(to));
});

export function sceneRidges(scene: Scene): Point[][] {
  return scene.terrain ? ridges(scene.terrain) : [];
}

export const scenePeaks = remembered((scene: Scene): Scene['peaks'] => {
  if (!scene.terrain) return scene.peaks;
  const lifted = onRidges(scene.terrain, scene.peaks.map((peak) => peak.point));
  return scene.peaks.map((peak, index) => ({ ...peak, point: lifted[index] }));
});

export const sceneRipples = remembered((scene: Scene): Ripple[] => {
  const sea = scene.land.length > 0;
  const shapes = (sea ? scene.land : scene.water).map((shape) => shape.map((line) => line.points));
  return rippleLines(shapes, scene.width, scene.height, sea);
});

export const sceneFields = remembered((scene: Scene): Shape[] => {
  const cuts = [...scene.roads.flatMap((road) => road.shape.map((line) => line.points)), ...scene.railways.flatMap(({ shape }) => shape.map((line) => line.points))];
  return splitFields(scene.fields, cuts, scene);
});

const CELL = 4;

export function siteSize(scene: Scene): number {
  return Math.min(1.5, Math.max(0.8, 2 ** ((scene.zoom - 15) * 0.6)));
}

export function metreSize({ zoom, center }: Scene): number {
  return (512 * 2 ** zoom) / (40075016.686 * Math.cos((center[1] * Math.PI) / 180));
}

function cellsNear(lines: Point[][], reach: number, { width, height }: Scene): (x: number, y: number) => boolean {
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const taken = new Uint8Array(columns * rows);
  const around = Math.ceil(reach / CELL);
  const mark = (x: number, y: number) => {
    const [middleColumn, middleRow] = [Math.floor(x / CELL), Math.floor(y / CELL)];
    for (let row = Math.max(0, middleRow - around); row <= Math.min(rows - 1, middleRow + around); row++) {
      for (let column = Math.max(0, middleColumn - around); column <= Math.min(columns - 1, middleColumn + around); column++) {
        if (Math.hypot(column - middleColumn, row - middleRow) * CELL <= reach) taken[row * columns + column] = 1;
      }
    }
  };
  for (const points of lines) {
    for (let index = 0; index < points.length; index++) {
      const [fromX, fromY] = points[Math.max(0, index - 1)];
      const [toX, toY] = points[index];
      if (Math.max(fromX, toX) < -reach || Math.min(fromX, toX) > width + reach) continue;
      if (Math.max(fromY, toY) < -reach || Math.min(fromY, toY) > height + reach) continue;
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toY - fromY) / CELL));
      for (let step = 1; step <= steps; step++) mark(fromX + ((toX - fromX) * step) / steps, fromY + ((toY - fromY) * step) / steps);
    }
  }
  return (x, y) => taken[Math.floor(y / CELL) * columns + Math.floor(x / CELL)] === 1;
}

export const sceneGraves = remembered((scene: Scene): Plant[] => {
  const graves = scene.graves ?? [];
  if (!graves.length) return [];
  const size = siteSize(scene);
  const [left, top, right, bottom] = boundsOf(graves.flatMap((shape) => shape[0].points));
  const closeBy = ({ points }: Line): boolean => {
    const [lineLeft, lineTop, lineRight, lineBottom] = boundsOf(points);
    return lineLeft <= right && lineRight >= left && lineTop <= bottom && lineBottom >= top;
  };
  const inGraves = finder(graves, scene.height);
  const nearPath = cellsNear(scene.roads.flatMap((road) => road.shape.filter(closeBy).map((line) => line.points)), 6.5 * size, scene);
  const nearTree = cellsNear(spotsFor(scene).green.filter(inGraves).map((spot) => [spot]), 9, scene);
  const nearWall = cellsNear(scene.buildings.flatMap((shape) => shape.filter(closeBy).map((line) => line.points)), 4 * size, scene);
  const taken = finder([...scene.forest, ...scene.buildings], scene.height);
  return graves
    .flatMap((shape) => plantRows(shape, rowAngle(shape), 12.5 * size, 10.5 * size, scene.width, scene.height))
    .filter(({ x, y, seed }) => hash(seed + 0.1) > 0.15 && !nearPath(x, y) && !nearTree(x, y) && !nearWall(x, y) && !taken([x, y]));
});

export type Trail = { open: Shape; wooded: Shape };

export const sceneTrails = remembered((scene: Scene): Map<number, Trail> => {
  const trails = new Map<number, Trail>();
  if (!scene.forest.length) return trails;
  const inWood = finder(scene.forest, scene.height);
  scene.roads.forEach(({ shape, kind }, index) => {
    if (kind !== 'path') return;
    const trail: Trail = { open: [], wooded: [] };
    for (const line of shape) {
      const { points } = line;
      const wooded = points.slice(1).map(([x, y], at) => inWood([(x + points[at][0]) / 2, (y + points[at][1]) / 2]));
      let from = 0;
      for (let at = 1; at <= wooded.length; at++) {
        if (at < wooded.length && wooded[at] === wooded[from]) continue;
        trail[wooded[from] ? 'wooded' : 'open'].push({ ...line, points: points.slice(from, at + 1) });
        from = at;
      }
    }
    if (trail.wooded.length) trails.set(index, trail);
  });
  return trails;
});

export const sceneReeds = remembered((scene: Scene): Plant[] => {
  const size = siteSize(scene);
  const taken = finder([...scene.water, ...(scene.dryLakes ?? []), ...scene.forest, ...scene.buildings], scene.height);
  return (scene.marsh ?? [])
    .flatMap((shape) => plantRows(shape, 0, 11.5 * size, 18 * size, scene.width, scene.height))
    .map(({ x, y, seed }) => ({ x: x + (hash(seed + 0.9) - 0.5) * 14 * size, y: y + (hash(seed + 0.7) - 0.5) * 6 * size, seed }))
    .filter(({ x, y, seed }) => hash(seed + 0.3) > 0.3 && !taken([x, y]));
});

const solidGround = remembered((scene: Scene) =>
  finder([...scene.water, ...(scene.dryLakes ?? []), ...scene.ice, ...scene.forest, ...(scene.pitches ?? []).map((pitch) => pitch.shape), ...scene.buildings], scene.height),
);

function growing(scene: Scene, shapes: Shape[] | undefined, gap: number, step: number, share: number): Plant[] {
  if (!shapes?.length) return [];
  const size = siteSize(scene);
  const taken = solidGround(scene);
  return shapes
    .flatMap((shape) => plantRows(shape, 0, gap * size, step * size, scene.width, scene.height))
    .map(({ x, y, seed }) => ({ x: x + (hash(seed + 0.9) - 0.5) * step * 0.8 * size, y: y + (hash(seed + 0.7) - 0.5) * gap * 0.6 * size, seed }))
    .filter(({ x, y, seed }) => hash(seed + 0.3) < share && !taken([x, y]));
}

export const sceneWild = remembered((scene: Scene) => ({
  grass: growing(scene, scene.meadow, 21, 30, 0.7),
  bushes: growing(scene, scene.moor, 13, 19, 0.75),
  stones: growing(scene, scene.scree, 10, 13, 0.7),
  crags: growing(scene, scene.crags, 15, 19, 0.75),
}));

export const sceneSpeckles = remembered((scene: Scene): Plant[] => growing(scene, scene.sand, 5.2, 6.4, 0.55));

export const sceneFlags = remembered((scene: Scene): Plant[] => {
  const flags = growing(scene, scene.golf, 50, 64, 0.9);
  if (!flags.length) return [];
  const nearRoad = cellsNear(scene.roads.flatMap((road) => road.shape.map((line) => line.points)), 5 * siteSize(scene), scene);
  return flags.filter(({ x, y }) => !nearRoad(x, y));
});

const BOAT_ROOM = 15;
const BOAT_EDGE = 30;
const SHORTEST_FERRY = 70;
const FERRY_SPOTS = [0.5, 0.38, 0.62, 0.25, 0.75];

export const sceneBoats = remembered((scene: Scene): { spots: Point[]; seed: number }[] => {
  const ferries = sceneFerries(scene).flat().filter(({ points }) => lineLength(points) >= SHORTEST_FERRY);
  if (!ferries.length) return [];
  const afloat = finder(scene.water, scene.height);
  const crossings = [...scene.roads.filter((road) => road.bridge).map((road) => road.shape), ...(scene.railBridges ?? []), ...(scene.spans ?? [])];
  const nearBridge = cellsNear(crossings.flatMap((shape) => shape.map((line) => line.points)), BOAT_ROOM + 4, scene);
  return ferries
    .map(({ points, key = 0 }) => {
      const seen = spaced(points, 12).filter(({ x, y }) => x > BOAT_EDGE && y > BOAT_EDGE && x < scene.width - BOAT_EDGE && y < scene.height - BOAT_EDGE);
      const spots = FERRY_SPOTS.flatMap((share): Point[] => {
        const spot = seen[Math.floor(seen.length * share)];
        if (!spot || nearBridge(spot.x, spot.y) || ![-BOAT_ROOM, 0, BOAT_ROOM].every((shift) => afloat([spot.x + shift, spot.y + 3]))) return [];
        return [[spot.x, spot.y]];
      });
      return { spots, seed: key % 1000, long: seen.length };
    })
    .filter(({ spots }) => spots.length > 0)
    .sort((first, second) => second.long - first.long);
});

const ALL_TRACKS_ZOOM = 13;
const TRACK_STEP = 4;
const TRACK_ROOM = 5.5;
const FERRY_ROOM = 18;
const SAME_WAY = 0.8;
const SHARED_SPOTS = 4;
const JOIN_SPOTS = 4;

type Spots = ReturnType<typeof spaced>;

function twinOf(taken: Map<number, Spots>, { x, y, alongX, alongY }: Spots[number], room: number): Spots[number] | undefined {
  const [column, row] = [Math.floor(x / room), Math.floor(y / room)];
  for (let nextColumn = column - 1; nextColumn <= column + 1; nextColumn++) {
    for (let nextRow = row - 1; nextRow <= row + 1; nextRow++) {
      const near = taken.get(nextColumn * 100003 + nextRow)?.find((spot) => {
        const [shiftX, shiftY] = [spot.x - x, spot.y - y];
        const sameWay = Math.abs(spot.alongX * alongX + spot.alongY * alongY) > SAME_WAY;
        return sameWay && Math.abs(shiftX * alongX + shiftY * alongY) <= TRACK_STEP / 2 && Math.abs(shiftY * alongX - shiftX * alongY) < room;
      });
      if (near) return near;
    }
  }
  return undefined;
}

function keptRuns(shared: boolean[]): [number, number][] {
  const runs: [number, number][] = [];
  let from = 0;
  for (let index = 0; index <= shared.length; index++) {
    if (index < shared.length && !shared[index]) continue;
    let to = index;
    while (to < shared.length && shared[to]) to++;
    const ends = to >= shared.length;
    if (!ends && to - index < SHARED_SPOTS) {
      index = to;
      continue;
    }
    if (index > from) runs.push([from && from - 1, Math.min(index + 1, shared.length)]);
    from = to;
    index = to;
  }
  return runs;
}

function withoutTwins(lines: Line[], room: number): Shape[] {
  const taken = new Map<number, Spots>();
  return lines.map((line) => {
    const { points, key } = line;
    const spots = spaced(points, TRACK_STEP);
    if (!spots.length) return [line];
    const twins = spots.map((spot) => twinOf(taken, spot, room));
    const joint = (edge: number, way: 1 | -1): Point[] => {
      for (let step = JOIN_SPOTS; step >= 0; step--) {
        const twin = twins[edge + step * way];
        if (twin) return [[twin.x, twin.y]];
      }
      return [];
    };
    return keptRuns(twins.map(Boolean)).map(([from, to]) => {
      const kept = spots.slice(from, to);
      for (const spot of kept) {
        const cellKey = Math.floor(spot.x / room) * 100003 + Math.floor(spot.y / room);
        const cell = taken.get(cellKey);
        if (cell) cell.push(spot);
        else taken.set(cellKey, [spot]);
      }
      const middle = kept.map(({ x, y }): Point => [x, y]);
      return { points: [...(from ? joint(from, -1) : [points[0]]), ...middle, ...(to < spots.length ? joint(to - 1, 1) : [points[points.length - 1]])], closed: false, key };
    });
  });
}

const longestFirst = (first: Line, second: Line) => lineLength(second.points) - lineLength(first.points);

export const sceneTracks = remembered((scene: Scene): Track[] => {
  if (scene.zoom >= ALL_TRACKS_ZOOM) return scene.railways;
  const order = ['rail', 'tram', 'yard'];
  const tracks = scene.railways
    .flatMap(({ shape, kind }) => shape.map((line) => ({ line, kind })))
    .sort((first, second) => order.indexOf(first.kind) - order.indexOf(second.kind) || longestFirst(first.line, second.line));
  const shapes = withoutTwins(tracks.map(({ line }) => line), TRACK_ROOM);
  return tracks.map(({ kind }, index): Track => ({ kind, shape: shapes[index] })).filter(({ shape }) => shape.length > 0);
});

export const sceneFerries = remembered((scene: Scene): Shape[] => withoutTwins((scene.ferries ?? []).flat().sort(longestFirst), FERRY_ROOM).filter((shape) => shape.length > 0));

const SHORE_ROOM = 7;
const FENCE_STEP = 4;
const SHORTEST_FENCE = 8;

function onLandOnly(lines: Line[], water: Shape[], height: number): Shape[] {
  const wet = finder(water, height);
  const onLand = ({ x, y }: Spots[number]) => [[0, 0], [SHORE_ROOM, 0], [-SHORE_ROOM, 0], [0, SHORE_ROOM], [0, -SHORE_ROOM]].every(([shiftX, shiftY]) => !wet([x + shiftX, y + shiftY]));
  return lines.flatMap((line): Shape[] => {
    const points = [...line.points, line.points[0]];
    const spots = spaced(points, FENCE_STEP);
    const first = spots.findIndex((spot) => !onLand(spot));
    if (first < 0) return [[{ ...line, points }]];
    const runs: Point[][] = [[]];
    for (const spot of [...spots.slice(first), ...spots.slice(0, first)]) {
      if (onLand(spot)) runs[runs.length - 1].push([spot.x, spot.y]);
      else if (runs[runs.length - 1].length) runs.push([]);
    }
    return runs.filter((run) => run.length >= SHORTEST_FENCE).map((run) => [{ ...line, points: run, closed: false }]);
  });
}

export const sceneFences = remembered((scene: Scene): Shape[] => (scene.military?.length ? onLandOnly(scene.military.flat(), scene.water, scene.height) : []));

export const sceneReserves = remembered((scene: Scene): Shape[] => (scene.reserves?.length ? onLandOnly(scene.reserves.flat(), scene.sea ?? [], scene.height) : []));

const SAND_ROW = 5;
const SAND_STEP = 6;
const SAND_SHORE = 3;

export const sceneShallows = remembered((scene: Scene): { rows: Plant[]; dots: Plant[]; size: number } => {
  const size = Math.max(1, siteSize(scene));
  if (!scene.shallows?.length || !scene.sea?.length) return { rows: [], dots: [], size };
  const wet = finder(scene.sea, scene.height);
  const bare = ({ x, y }: Plant) => wet([x, y]) && wet([x - SAND_SHORE, y]) && wet([x + SAND_SHORE, y]);
  const planted = (row: number, step: number) => scene.shallows!.flatMap((shape) => plantRows(shape, 0, row * size, step * size, scene.width, scene.height)).filter(bare);
  return { rows: planted(SAND_ROW, SAND_STEP * 2), dots: planted(SAND_ROW * 1.6, SAND_STEP * 1.2), size };
});

const TOOTH_GAP = 3.4;
const FALL_REACH = 7;
const SHORTEST_FALL = 4;

export type Fall = { spots: Spots; key: number };

export const sceneFalls = remembered((scene: Scene): Fall[] => {
  const cliffs = (scene.cliffs ?? []).flat();
  if (!cliffs.length) return [];
  const wet = finder(scene.water, scene.height);
  return cliffs.flatMap(({ points, key = 0 }) => {
    const runs: Spots[] = [[]];
    for (const spot of spaced(points, TOOTH_GAP * siteSize(scene))) {
      const { x, y, alongX, alongY } = spot;
      if ([-FALL_REACH, 0, FALL_REACH].every((reach) => wet([x - alongY * reach, y + alongX * reach]))) runs[runs.length - 1].push(spot);
      else if (runs[runs.length - 1].length) runs.push([]);
    }
    return runs.filter((run) => run.length >= SHORTEST_FALL).map((spots) => ({ spots, key }));
  });
});

export const sceneSeas = remembered((scene: Scene): Room[] => {
  if (!scene.seas?.length) return [];
  const dry = finder(scene.land, scene.height);
  return regionRooms(scene.seas, (point) => !dry(point), scene.width, scene.height);
});

export const sceneRanges = remembered((scene: Scene): Room[] => {
  const wide = [...(scene.ranges ?? []), ...(scene.deserts ?? []), ...(scene.glaciers ?? [])].filter(({ name }) => name);
  return wide.length ? regionRooms(wide, finder(scene.land, scene.height), scene.width, scene.height) : [];
});

const DUNE_STEP = 8.5;
const DUNE_SHARE = 0.52;

export type Grain = { x: number; y: number; size: number };

export const sceneDunes = remembered((scene: Scene): Grain[] => {
  const shapes = (scene.deserts ?? []).flatMap((desert) => desert.shapes);
  if (!shapes.length) return [];
  const sandy = finder(shapes, scene.height);
  const onLand = finder(scene.land, scene.height);
  const wet = finder([...scene.lakes, ...scene.ice], scene.height);
  const grains: Grain[] = [];
  for (let row = 0; row * DUNE_STEP < scene.height; row++) {
    for (let column = 0; column * DUNE_STEP < scene.width; column++) {
      const seed = row * 409.7 + column * 3.13;
      const x = (column + hash(seed)) * DUNE_STEP;
      const y = (row + hash(seed + 0.31)) * DUNE_STEP;
      const drift = 0.5 + 0.5 * Math.sin(x / 43 + 2.1 * Math.sin(y / 67)) * Math.sin(y / 31 + 1.7 * Math.sin(x / 89));
      if (hash(seed + 0.57) > DUNE_SHARE * (0.35 + 1.1 * drift)) continue;
      if (sandy([x, y]) && onLand([x, y]) && !wet([x, y])) grains.push({ x, y, size: 0.55 + 0.5 * hash(seed + 0.83) });
    }
  }
  return grains;
});

const MOUNT_ROW = 15;
const MOUNT_STEP = 25;
const MOUNT_SHARE = 0.6;
const MOUNT_ROOM = 10;
const NARROW_ROOM = 5;
const NARROW_ROW = 10;
const NARROW_STEP = 15;
const NARROW_SIZE = 0.62;
const FEW_MOUNTS = 10;

export type Mount = { x: number; y: number; half: number; tall: number; seed: number };

export const sceneMounts = remembered((scene: Scene): Mount[] => {
  if (!scene.ranges?.length) return [];
  const onLand = finder(scene.land, scene.height);
  const wet = finder([...scene.lakes, ...scene.ice], scene.height);
  const lines = [...scene.land, ...scene.lakes, ...scene.rivers.map((river) => river.shape)].flatMap((shape) => shape.map((line) => (line.closed ? [...line.points, line.points[0]] : line.points)));
  const taken = [...lines, ...scene.towns.map((town) => [town.point])];
  const [nearLine, atLine] = [MOUNT_ROOM, NARROW_ROOM].map((room) => cellsNear(taken, room, scene));
  return scene.ranges
    .flatMap(({ shapes }) => {
      const spotsIn = (row: number, step: number) =>
        shapes
          .flatMap((shape) => plantRows(shape, 0, row, step, scene.width, scene.height))
          .filter(({ x, y, seed }) => hash(seed + 0.3) < MOUNT_SHARE * (0.75 + 0.5 * Math.sin(x / 61 + seed / 900) * Math.sin(y / 47)) && onLand([x, y]) && !wet([x, y]));
      const roomy = spotsIn(MOUNT_ROW, MOUNT_STEP).filter(({ x, y }) => !nearLine(x, y - 4));
      const tight = roomy.length < FEW_MOUNTS ? spotsIn(NARROW_ROW, NARROW_STEP).filter(({ x, y }) => !atLine(x, y - 2) && roomy.every((spot) => Math.hypot(spot.x - x, spot.y - y) > MOUNT_ROW)) : [];
      return [...roomy.map((spot) => ({ ...spot, size: 1 })), ...tight.map((spot) => ({ ...spot, size: NARROW_SIZE }))];
    })
    .map(({ x, y, seed, size }) => {
      const big = (0.75 + 0.6 * hash(seed + 0.6) ** 2) * size;
      return { x: x + (hash(seed + 0.9) - 0.5) * 10 * size ** 3, y: y + (hash(seed + 0.7) - 0.5) * 7 * size ** 3, half: 8.5 * big, tall: 10.5 * big * (0.85 + 0.3 * hash(seed + 0.2)), seed };
    })
    .sort((first, second) => first.y - second.y);
});
