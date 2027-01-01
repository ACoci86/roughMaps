import type { Map as MapLibreMap } from 'maplibre-gl';
import { fetchAgain } from './retry';
import type { Point } from './sketch';
import { simplifyShape } from './shapes';

export type TerrainMode = 'none' | 'contours' | 'hachures' | 'both' | 'ridges';

export const TERRAIN_MODES: { id: TerrainMode; label: string; note: string }[] = [
  { id: 'none', label: 'Off', note: 'No hills or mountains' },
  { id: 'contours', label: 'Contour lines', note: 'Lines of equal height, like a hiking map' },
  { id: 'hachures', label: 'Slope strokes', note: 'Short strokes down the slopes, like an old military map' },
  { id: 'both', label: 'Lines and strokes', note: 'Contour lines and slope strokes together' },
  { id: 'ridges', label: 'Ridgelines', note: 'Rows of lines that rise over the hills' },
];

export const TERRAIN_HINTS: Record<TerrainMode, string> = {
  none: 'Show hills and mountains. Best for outdoor and mountain maps.',
  contours: 'Lines of equal height, with heights written on every fifth line.',
  hachures: 'Short strokes down the slopes, darker where it is steep.',
  both: 'Contour lines with slope strokes underneath.',
  ridges: 'Rows of lines lifted by the height of the land, so mountains stand up like a silhouette.',
};

export const TERRAIN_CREDIT = 'Elevation: Mapzen, USGS and others';

export type Terrain = { columns: number; rows: number; step: number; heights: Float32Array; metres: number };
export type Contour = { points: Point[]; closed: boolean; height: number; major: boolean };
export type Hachure = { from: Point; to: Point; weight: number };

const TILE_URL = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png';
const TILE_SIZE = 256;
const MAXIMUM_ELEVATION_ZOOM = 15;
const MINIMUM_MAP_ZOOM = 8;
const MAXIMUM_TILES = 40;
const MAXIMUM_CACHED = 120;
const STEP = 3;
const EARTH_CIRCUMFERENCE = 40075016.686;
const ROUND_INTERVALS = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000];
const MINIMUM_CONTOUR_LENGTH = 18;

const cache = new Map<string, Promise<Float32Array | null>>();

async function decode(response: Response): Promise<Float32Array> {
  const bitmap = await createImageBitmap(await response.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const canvas = document.createElement('canvas');
  canvas.width = TILE_SIZE;
  canvas.height = TILE_SIZE;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(bitmap, 0, 0);
  bitmap.close();
  const { data: rgba } = context.getImageData(0, 0, TILE_SIZE, TILE_SIZE);
  const heights = new Float32Array(TILE_SIZE * TILE_SIZE);
  for (let pixel = 0; pixel < heights.length; pixel++) {
    heights[pixel] = Math.max(0, rgba[pixel * 4] * 256 + rgba[pixel * 4 + 1] + rgba[pixel * 4 + 2] / 256 - 32768);
  }
  return heights;
}

function readTile(zoom: number, column: number, row: number): Promise<Float32Array | null> {
  const url = TILE_URL.replace('{z}', String(zoom)).replace('{x}', String(column)).replace('{y}', String(row));
  let request = cache.get(url);
  if (!request) {
    request = fetchAgain(url, decode);
    request.then((tile) => {
      if (!tile) cache.delete(url);
    });
    cache.set(url, request);
    while (cache.size > MAXIMUM_CACHED) cache.delete(cache.keys().next().value!);
  }
  return request;
}

function smooth(values: Float32Array, columns: number, rows: number): void {
  const copy = new Float32Array(values);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      let sum = 0;
      let count = 0;
      for (let rowStep = -1; rowStep <= 1; rowStep++) {
        const nearRow = row + rowStep;
        if (nearRow < 0 || nearRow >= rows) continue;
        for (let columnStep = -1; columnStep <= 1; columnStep++) {
          const nearColumn = column + columnStep;
          if (nearColumn < 0 || nearColumn >= columns) continue;
          sum += copy[nearRow * columns + nearColumn];
          count++;
        }
      }
      values[row * columns + column] = sum / count;
    }
  }
}

export async function loadTerrain(map: MapLibreMap): Promise<Terrain | null> {
  const zoom = map.getZoom();
  if (zoom < MINIMUM_MAP_ZOOM) return null;
  const { clientWidth: width, clientHeight: height } = map.getContainer();
  const tileZoom = Math.min(MAXIMUM_ELEVATION_ZOOM, Math.max(0, Math.round(zoom)));
  const tileCount = 2 ** tileZoom;
  const exactWorldAt = (screenX: number, screenY: number): Point => {
    const { lng: longitude, lat: latitude } = map.unproject([screenX, screenY]);
    const radians = (Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180;
    return [((longitude + 180) / 360) * tileCount * TILE_SIZE, ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * tileCount * TILE_SIZE];
  };
  const origin = exactWorldAt(0, 0);
  const right = exactWorldAt(width, 0);
  const down = exactWorldAt(0, height);
  const acrossX = (right[0] - origin[0]) / width;
  const acrossY = (right[1] - origin[1]) / width;
  const downX = (down[0] - origin[0]) / height;
  const downY = (down[1] - origin[1]) / height;
  const worldAt = (screenX: number, screenY: number): Point => [origin[0] + acrossX * screenX + downX * screenY, origin[1] + acrossY * screenX + downY * screenY];

  const corners = [worldAt(0, 0), worldAt(width, 0), worldAt(0, height), worldAt(width, height)];
  const firstTileX = Math.floor((Math.min(...corners.map((corner) => corner[0])) - 2) / TILE_SIZE);
  const lastTileX = Math.floor((Math.max(...corners.map((corner) => corner[0])) + 2) / TILE_SIZE);
  const firstTileY = Math.max(0, Math.floor((Math.min(...corners.map((corner) => corner[1])) - 2) / TILE_SIZE));
  const lastTileY = Math.min(tileCount - 1, Math.floor((Math.max(...corners.map((corner) => corner[1])) + 2) / TILE_SIZE));
  if ((lastTileX - firstTileX + 1) * (lastTileY - firstTileY + 1) > MAXIMUM_TILES) return null;

  const keys: string[] = [];
  const requests: Promise<Float32Array | null>[] = [];
  for (let tileX = firstTileX; tileX <= lastTileX; tileX++) {
    for (let tileY = firstTileY; tileY <= lastTileY; tileY++) {
      keys.push(`${tileX}|${tileY}`);
      requests.push(readTile(tileZoom, ((tileX % tileCount) + tileCount) % tileCount, tileY));
    }
  }
  const loaded = await Promise.all(requests);
  if (loaded.some((tile) => !tile)) return null;
  const tiles = new Map(keys.map((key, index) => [key, loaded[index]!]));

  const pixelHeight = (pixelX: number, pixelY: number): number => {
    const tileX = Math.floor(pixelX / TILE_SIZE);
    const tileY = Math.min(lastTileY, Math.max(firstTileY, Math.floor(pixelY / TILE_SIZE)));
    const tile = tiles.get(`${tileX}|${tileY}`);
    if (!tile) return 0;
    const localX = pixelX - tileX * TILE_SIZE;
    const localY = Math.min(TILE_SIZE - 1, Math.max(0, pixelY - tileY * TILE_SIZE));
    return tile[localY * TILE_SIZE + localX];
  };
  const sample = (worldX: number, worldY: number): number => {
    const pixelX = worldX - 0.5;
    const pixelY = worldY - 0.5;
    const floorX = Math.floor(pixelX);
    const floorY = Math.floor(pixelY);
    const blendX = pixelX - floorX;
    const blendY = pixelY - floorY;
    const top = pixelHeight(floorX, floorY) * (1 - blendX) + pixelHeight(floorX + 1, floorY) * blendX;
    const bottom = pixelHeight(floorX, floorY + 1) * (1 - blendX) + pixelHeight(floorX + 1, floorY + 1) * blendX;
    return top * (1 - blendY) + bottom * blendY;
  };

  const columns = Math.ceil(width / STEP) + 1;
  const rows = Math.ceil(height / STEP) + 1;
  const heights = new Float32Array(columns * rows);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const [worldX, worldY] = worldAt(column * STEP, row * STEP);
      heights[row * columns + column] = sample(worldX, worldY);
    }
  }
  smooth(heights, columns, rows);
  smooth(heights, columns, rows);
  const latitude = map.getCenter().lat;
  const metres = (EARTH_CIRCUMFERENCE * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
  return { columns, rows, step: STEP, heights, metres };
}

function heightAt(terrain: Terrain, pointX: number, pointY: number): number {
  const gridX = Math.min(terrain.columns - 1.001, Math.max(0, pointX / terrain.step));
  const gridY = Math.min(terrain.rows - 1.001, Math.max(0, pointY / terrain.step));
  const column = Math.floor(gridX);
  const row = Math.floor(gridY);
  const blendX = gridX - column;
  const blendY = gridY - row;
  const cell = row * terrain.columns + column;
  const heights = terrain.heights;
  const top = heights[cell] * (1 - blendX) + heights[cell + 1] * blendX;
  const bottom = heights[cell + terrain.columns] * (1 - blendX) + heights[cell + terrain.columns + 1] * blendX;
  return top * (1 - blendY) + bottom * blendY;
}

function slopes(terrain: Terrain): number[] {
  const { columns, rows, step, heights } = terrain;
  const values: number[] = [];
  for (let row = 1; row < rows - 1; row += 3) {
    for (let column = 1; column < columns - 1; column += 3) {
      const cell = row * columns + column;
      values.push(Math.hypot(heights[cell + 1] - heights[cell - 1], heights[cell + columns] - heights[cell - columns]) / (2 * step));
    }
  }
  return values.sort((first, second) => first - second);
}

export function contourSpacing(terrain: Terrain): { interval: number; major: number } {
  let low = Infinity;
  let high = -Infinity;
  for (const height of terrain.heights) {
    if (height < low) low = height;
    if (height > high) high = height;
  }
  const steep = slopes(terrain);
  const steepest = steep[Math.floor(steep.length * 0.9)] ?? 0;
  const want = Math.max(steepest * 7, (high - low) / 45);
  const interval = ROUND_INTERVALS.find((candidate) => candidate >= want) ?? ROUND_INTERVALS[ROUND_INTERVALS.length - 1];
  return { interval, major: interval * (interval === 25 || interval === 250 ? 4 : 5) };
}

function chaikin(points: Point[], closed: boolean): Point[] {
  if (points.length < 3) return points;
  const output: Point[] = closed ? [] : [points[0]];
  const last = closed ? points.length : points.length - 1;
  for (let index = 0; index < last; index++) {
    const [fromX, fromY] = points[index];
    const [toX, toY] = points[(index + 1) % points.length];
    output.push([fromX * 0.75 + toX * 0.25, fromY * 0.75 + toY * 0.25], [fromX * 0.25 + toX * 0.75, fromY * 0.25 + toY * 0.75]);
  }
  if (!closed) output.push(points[points.length - 1]);
  return output;
}

function pathLength(points: Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index++) total += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  return total;
}

type Traced = { level: number; points: Point[]; closed: boolean };

export function trace(values: Float32Array, columns: number, rows: number, step: number, shift: number, interval: number, lowest = -Infinity): Traced[] {
  const levels = new Map<number, Map<number, number[]>>();
  const link = (levelIndex: number, from: number, to: number) => {
    let links = levels.get(levelIndex);
    if (!links) levels.set(levelIndex, (links = new Map()));
    const fromLinks = links.get(from);
    if (fromLinks) fromLinks.push(to);
    else links.set(from, [to]);
    const toLinks = links.get(to);
    if (toLinks) toLinks.push(from);
    else links.set(to, [from]);
  };

  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const cell = row * columns + column;
      const topLeft = values[cell];
      const topRight = values[cell + 1];
      const bottomLeft = values[cell + columns];
      const bottomRight = values[cell + columns + 1];
      const low = Math.min(topLeft, topRight, bottomLeft, bottomRight);
      const high = Math.max(topLeft, topRight, bottomLeft, bottomRight);
      const topEdge = 2 * cell;
      const leftEdge = 2 * cell + 1;
      const rightEdge = 2 * (cell + 1) + 1;
      const bottomEdge = 2 * (cell + columns);
      for (let levelIndex = Math.max(lowest, Math.floor(low / interval) + 1); levelIndex * interval <= high; levelIndex++) {
        const level = levelIndex * interval;
        const [highTopLeft, highTopRight, highBottomLeft, highBottomRight] = [topLeft >= level, topRight >= level, bottomLeft >= level, bottomRight >= level];
        const crossed: number[] = [];
        if (highTopLeft !== highTopRight) crossed.push(topEdge);
        if (highTopRight !== highBottomRight) crossed.push(rightEdge);
        if (highBottomLeft !== highBottomRight) crossed.push(bottomEdge);
        if (highTopLeft !== highBottomLeft) crossed.push(leftEdge);
        if (crossed.length === 2) {
          link(levelIndex, crossed[0], crossed[1]);
        } else if (crossed.length === 4) {
          const middle = (topLeft + topRight + bottomLeft + bottomRight) / 4 >= level;
          if (highTopLeft !== middle) link(levelIndex, topEdge, leftEdge);
          if (highTopRight !== middle) link(levelIndex, topEdge, rightEdge);
          if (highBottomRight !== middle) link(levelIndex, rightEdge, bottomEdge);
          if (highBottomLeft !== middle) link(levelIndex, leftEdge, bottomEdge);
        }
      }
    }
  }

  const spot = (id: number, level: number): Point => {
    const cell = id >> 1;
    const column = cell % columns;
    const row = Math.floor(cell / columns);
    const otherCell = id & 1 ? cell + columns : cell + 1;
    const span = values[otherCell] - values[cell];
    const blend = span ? Math.min(1, Math.max(0, (level - values[cell]) / span)) : 0.5;
    return id & 1 ? [column * step + shift, (row + blend) * step + shift] : [(column + blend) * step + shift, row * step + shift];
  };

  const traced: Traced[] = [];
  for (const [levelIndex, links] of levels) {
    const level = levelIndex * interval;
    const used = new Set<number>();
    const walk = (start: number): void => {
      const ids = [start];
      used.add(start);
      let current = start;
      for (;;) {
        const next = links.get(current)!.find((id) => !used.has(id));
        if (next === undefined) break;
        used.add(next);
        ids.push(next);
        current = next;
      }
      const closed = ids.length > 2 && links.get(current)!.includes(start);
      traced.push({ level, points: ids.map((id) => spot(id, level)), closed });
    };
    for (const [id, linked] of links) if (linked.length === 1 && !used.has(id)) walk(id);
    for (const id of links.keys()) if (!used.has(id)) walk(id);
  }
  return traced;
}

export function smoothLine(points: Point[], closed: boolean): Point[] | null {
  const [simple] = simplifyShape([{ points: chaikin(chaikin(points, closed), closed), closed }], 0.35);
  return simple ? simple.points : null;
}

export function contourLines(terrain: Terrain): Contour[] {
  const { interval, major } = contourSpacing(terrain);
  return trace(terrain.heights, terrain.columns, terrain.rows, terrain.step, 0, interval).flatMap(({ level, points, closed }): Contour[] => {
    if (pathLength(points) < MINIMUM_CONTOUR_LENGTH) return [];
    const smoothed = smoothLine(points, closed);
    return smoothed ? [{ points: smoothed, closed, height: level, major: level % major === 0 }] : [];
  });
}

export type Band = { level: number; top: number; rings: Point[][] };
export type BandStop = { at: number; color: string };

export function heightBands(terrain: Terrain): { base: number; interval: number; bands: Band[] } {
  const { columns, rows, step, heights } = terrain;
  let low = Infinity;
  let high = -Infinity;
  for (const height of heights) {
    if (height < low) low = height;
    if (height > high) high = height;
  }
  const interval = ROUND_INTERVALS.find((candidate) => candidate >= Math.max(20, (high - low) / 12)) ?? ROUND_INTERVALS[ROUND_INTERVALS.length - 1];
  const wide = columns + 2;
  const padded = new Float32Array(wide * (rows + 2)).fill(low - interval * 2);
  for (let row = 0; row < rows; row++) padded.set(heights.subarray(row * columns, (row + 1) * columns), (row + 1) * wide + 1);
  const lowest = Math.floor(low / interval) + 1;
  const byLevel = new Map<number, Point[][]>();
  for (const { level, points, closed } of trace(padded, wide, rows + 2, step, -step, interval, lowest)) {
    if (!closed || pathLength(points) < 10) continue;
    const smoothed = smoothLine(points, true);
    if (!smoothed || smoothed.length < 3) continue;
    const rings = byLevel.get(level);
    if (rings) rings.push(smoothed);
    else byLevel.set(level, [smoothed]);
  }
  const bands = [...byLevel]
    .sort((first, second) => first[0] - second[0])
    .map(([level, rings]) => ({ level, top: level + interval, rings }));
  return { base: (lowest - 1) * interval, interval, bands };
}

function hex(color: string): number[] {
  return [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16));
}

export function bandColor(stops: BandStop[], height: number): string {
  if (height <= stops[0].at) return stops[0].color;
  for (let index = 1; index < stops.length; index++) {
    const next = stops[index];
    if (height > next.at) continue;
    const previous = stops[index - 1];
    const blend = (height - previous.at) / (next.at - previous.at);
    const [from, to] = [hex(previous.color), hex(next.color)];
    return '#' + from.map((channel, channelIndex) => Math.round(channel + (to[channelIndex] - channel) * blend).toString(16).padStart(2, '0')).join('');
  }
  return stops[stops.length - 1].color;
}

function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function hachureStrokes(terrain: Terrain): Hachure[] {
  const width = (terrain.columns - 1) * terrain.step;
  const height = (terrain.rows - 1) * terrain.step;
  const spacing = 7;
  const reach = spacing * 0.7;
  const nextRandom = random(7);
  const strokes: Hachure[] = [];
  const probe = terrain.step;
  for (let row = 0, rowY = spacing / 2; rowY < height; rowY += spacing * 0.87, row++) {
    for (let columnX = row % 2 ? spacing / 2 : 0; columnX < width; columnX += spacing) {
      const spotX = columnX + (nextRandom() - 0.5) * spacing * 0.5;
      const spotY = rowY + (nextRandom() - 0.5) * spacing * 0.5;
      const riseX = (heightAt(terrain, spotX + probe, spotY) - heightAt(terrain, spotX - probe, spotY)) / (2 * probe);
      const riseY = (heightAt(terrain, spotX, spotY + probe) - heightAt(terrain, spotX, spotY - probe)) / (2 * probe);
      const rise = Math.hypot(riseX, riseY);
      const slope = (Math.atan(rise / terrain.metres) * 180) / Math.PI;
      if (slope < 5 || rise === 0) continue;
      const downhillX = -riseX / rise;
      const downhillY = -riseY / rise;
      const strength = Math.min(1, slope / 60);
      const lit = (downhillX + downhillY) * -Math.SQRT1_2;
      const weight = (0.15 + 0.95 * strength) * (1 - 0.45 * lit);
      strokes.push({ from: [spotX - downhillX * reach, spotY - downhillY * reach], to: [spotX + downhillX * reach, spotY + downhillY * reach], weight });
    }
  }
  return strokes;
}

const RIDGE_GAP = 9;
const RIDGE_LIFT = 2.5;
const RIDGE_ROOM = 0.32;
const RIDGE_EDGE = 0.5;

function ridgeScale(terrain: Terrain): { low: number; high: number; middle: number; lift: number } {
  const height = (terrain.rows - 1) * terrain.step;
  let low = Infinity;
  let high = -Infinity;
  let sum = 0;
  for (const value of terrain.heights) {
    if (value < low) low = value;
    if (value > high) high = value;
    sum += value;
  }
  const middle = sum / terrain.heights.length;
  return { low, high, middle, lift: Math.min(RIDGE_LIFT / terrain.metres, (height * RIDGE_ROOM) / Math.max(1, high - low)) };
}

export function onRidges(terrain: Terrain, points: Point[]): Point[] {
  const { middle, lift } = ridgeScale(terrain);
  return points.map(([x, y]): Point => [x, y - (heightAt(terrain, x, y) - middle) * lift]);
}

export function ridgeLines(terrain: Terrain): Point[][] {
  const width = (terrain.columns - 1) * terrain.step;
  const height = (terrain.rows - 1) * terrain.step;
  const { low, high, middle, lift } = ridgeScale(terrain);
  const sampleXs: number[] = [];
  for (let sampleX = 0; sampleX <= width; sampleX += terrain.step) sampleXs.push(sampleX);
  const horizon = new Float32Array(sampleXs.length).fill(Infinity);
  const lines: Point[][] = [];
  const below = (middle - low) * lift;
  const above = (high - middle) * lift;
  for (let base = height + below + RIDGE_GAP / 2; base > -above; base -= RIDGE_GAP) {
    let run: Point[] = [];
    const finish = () => {
      if (run.length > 1) lines.push(run);
      run = [];
    };
    sampleXs.forEach((sampleX, sampleIndex) => {
      const lineY = base - (heightAt(terrain, sampleX, base) - middle) * lift;
      if (lineY < horizon[sampleIndex] - RIDGE_EDGE) run.push([sampleX, lineY]);
      else finish();
      if (lineY < horizon[sampleIndex]) horizon[sampleIndex] = lineY;
    });
    finish();
  }
  return lines.flatMap((points) => {
    const [simple] = simplifyShape([{ points, closed: false }], 0.3);
    return simple && simple.points.length > 1 ? [simple.points] : [];
  });
}

const SAMPLE_TILES = 36;

export async function sampleHeights(points: [number, number][]): Promise<number[] | null> {
  if (!points.length) return null;
  const project = ([longitude, latitude]: [number, number], tileCount: number): Point => {
    const radians = (Math.max(-85, Math.min(85, latitude)) * Math.PI) / 180;
    return [((longitude + 180) / 360) * tileCount * TILE_SIZE, ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * tileCount * TILE_SIZE];
  };
  for (let zoom = 12; zoom >= 6; zoom--) {
    const tileCount = 2 ** zoom;
    const spots = points.map((point) => project(point, tileCount));
    const keys = new Map<string, [number, number]>();
    for (const [spotX, spotY] of spots) {
      const tileX = Math.floor(spotX / TILE_SIZE);
      const tileY = Math.min(tileCount - 1, Math.max(0, Math.floor(spotY / TILE_SIZE)));
      keys.set(`${tileX}|${tileY}`, [tileX, tileY]);
    }
    if (keys.size > SAMPLE_TILES) continue;
    const loaded = await Promise.all([...keys.values()].map(([tileX, tileY]) => readTile(zoom, ((tileX % tileCount) + tileCount) % tileCount, tileY)));
    if (loaded.some((tile) => !tile)) return null;
    const tiles = new Map([...keys.keys()].map((key, index) => [key, loaded[index]!]));
    return spots.map(([spotX, spotY]) => {
      const tileX = Math.floor(spotX / TILE_SIZE);
      const tileY = Math.min(tileCount - 1, Math.max(0, Math.floor(spotY / TILE_SIZE)));
      const tile = tiles.get(`${tileX}|${tileY}`)!;
      const localX = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor(spotX - tileX * TILE_SIZE)));
      const localY = Math.min(TILE_SIZE - 1, Math.max(0, Math.floor(spotY - tileY * TILE_SIZE)));
      return Math.round(tile[localY * TILE_SIZE + localX]);
    });
  }
  return null;
}

export function outlines(values: Float32Array, columns: number, rows: number, tolerance: number): Point[][] {
  return trace(values, columns, rows, 1, -1, 0.5, 1).flatMap(({ points, closed }) => {
    if (!closed || points.length < 3) return [];
    const [simple] = simplifyShape([{ points, closed: true }], tolerance);
    return simple && simple.points.length >= 3 ? [simple.points] : [];
  });
}
