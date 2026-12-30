import { hash } from '../ink';
import { spaced } from '../shapes';
import type { Drawing } from './context';
import { sceneTracks } from './layers';
import type { Point, Track } from './scene';
import { colorGap, lineInk, mix } from './settings';
import { drawDashes } from './wild';

const CELL = 4;
const CLEAR_GAP = 40;

type Ties = { gap: number; reach: number; pen: number };

const TIES: Record<Track['kind'], Ties | null> = {
  rail: { gap: 5, reach: 2.8, pen: 0.95 },
  tram: { gap: 13, reach: 1.8, pen: 0.8 },
  yard: null,
};
const RAIL_PENS: Record<Track['kind'], number> = { rail: 1.25, tram: 1, yard: 0.75 };

function crowd(size: number): (x: number, y: number, track: number) => boolean {
  const cells = new Map<number, [number, number, number][]>();
  const key = (column: number, row: number) => column * 100003 + row;
  const wide = CELL * size;
  return (x, y, track) => {
    const [column, row] = [Math.floor(x / wide), Math.floor(y / wide)];
    for (let nextColumn = column - 1; nextColumn <= column + 1; nextColumn++) {
      for (let nextRow = row - 1; nextRow <= row + 1; nextRow++) {
        if (cells.get(key(nextColumn, nextRow))?.some(([otherX, otherY, other]) => other !== track && Math.hypot(otherX - x, otherY - y) < wide)) return true;
      }
    }
    const cell = cells.get(key(column, row));
    if (cell) cell.push([x, y, track]);
    else cells.set(key(column, row), [[x, y, track]]);
    return false;
  };
}

export function drawTracks(drawing: Drawing, inner: number): void {
  const { scene, style, context, roughness, steps, sketched, paint, line } = drawing;
  const size = Math.min(1.7, Math.max(0.75, 2 ** ((scene.zoom - 15) * 0.5))) * inner;
  const ink = colorGap(style.rail, style.paper) < CLEAR_GAP ? lineInk(style) : style.rail;
  const loose = Math.min(1.3, 0.4 + roughness * 0.6);

  if (scene.railTunnels?.length) drawDashes(drawing, scene.railTunnels, mix(ink, style.paper, 0.35), 1.4 * size, [3, 5]);
  const tracks = sceneTracks(scene);
  if (!tracks.length) return;
  tracks.forEach(({ shape, kind }, index) => {
    sketched(() => paint(line('rail', shape, index), { stroke: ink, strokeWidth: RAIL_PENS[kind] * size }));
  });

  steps.push(() => {
    const crowded = crowd(size);
    context.save();
    context.strokeStyle = ink;
    context.lineCap = 'round';
    for (const wanted of ['rail', 'tram'] as const) {
      const ties = TIES[wanted];
      if (!ties) continue;
      context.lineWidth = ties.pen * size;
      context.beginPath();
      tracks.forEach(({ shape, kind }, track) => {
        if (kind !== wanted) return;
        for (const { points, key = 0 } of shape) {
          spaced(points, ties.gap * size).forEach(({ x, y, alongX, alongY }, index) => {
            if (x < -9 || y < -9 || x > scene.width + 9 || y > scene.height + 9 || crowded(x, y, track)) return;
            const seed = (key % 1000) + index;
            const reach = ties.reach * size * (1 + (hash(seed) - 0.5) * 0.4 * loose);
            const lean = (hash(seed + 0.4) - 0.5) * 1.1 * size * loose;
            const slip = (hash(seed + 0.7) - 0.5) * 0.8 * size * loose;
            const end = (side: number): Point => [x - alongY * reach * side + alongX * (slip + lean * side), y + alongX * reach * side + alongY * (slip + lean * side)];
            context.moveTo(...end(1));
            context.lineTo(...end(-1));
          });
        }
      });
      context.stroke();
    }
    context.restore();
  });
}
