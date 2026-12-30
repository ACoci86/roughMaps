import type { Map as MapLibreMap, VectorTileSource } from 'maplibre-gl';
import { RETRY_WAITS } from '../retry';

const SOURCE = 'openmaptiles';

type Tile = { x: number; y: number; z: number };
type Part = Tile | 'source' | 'style';
type Broken = { part: Part; tries: number; timer: number; hopeless: boolean };
type MapEvent = { sourceId?: string; tile?: { tileID: { canonical: Tile } } };

const isTile = (part: Part): part is Tile => typeof part !== 'string';
const nameOf = (part: Part) => (isTile(part) ? `${part.z}/${part.x}/${part.y}` : part);

export function mendMap(map: MapLibreMap, styleUrl: string, changed: (found: boolean) => void) {
  const broken = new Map<string, Broken>();
  let left: Tile[] = [];

  const load = (part: Part) => {
    if (isTile(part)) map.refreshTiles(SOURCE, [part]);
    else if (part === 'source') map.getSource<VectorTileSource>(SOURCE)?.load();
    else map.setStyle(styleUrl, { diff: false });
  };

  const lostPart = ({ sourceId, tile }: MapEvent): Part | null => {
    if (sourceId === SOURCE) return tile ? { x: tile.tileID.canonical.x, y: tile.tileID.canonical.y, z: tile.tileID.canonical.z } : 'source';
    return sourceId || tile || map.getStyle() ? null : 'style';
  };

  const waiting = () => [...broken.values()].some(({ part, timer, hopeless }) => timer !== 0 || (!isTile(part) && !hopeless));
  const missing = () => !waiting() && [...broken.values()].some(({ hopeless }) => hopeless);

  const tryAgain = (): boolean => {
    const parts = [...broken.values()].map(({ part, timer }) => {
      clearTimeout(timer);
      return part;
    });
    broken.clear();
    for (const part of parts) {
      if (!isTile(part)) broken.set(part, { part, tries: 0, timer: 0, hopeless: false });
      load(part);
    }
    return parts.length > 0;
  };

  map.on('error', (event) => {
    const part = lostPart(event as MapEvent);
    if (!part) return;
    const name = nameOf(part);
    const entry = broken.get(name) ?? { part, tries: 0, timer: 0, hopeless: false };
    broken.set(name, entry);
    clearTimeout(entry.timer);
    entry.timer = 0;
    entry.hopeless = entry.tries === RETRY_WAITS.length;
    if (entry.hopeless) {
      map.triggerRepaint();
      changed(false);
      return;
    }
    const retry = () => {
      entry.timer = 0;
      load(part);
      map.triggerRepaint();
    };
    entry.timer = Number(setTimeout(retry, RETRY_WAITS[entry.tries++]));
  });

  map.on('sourcedata', (event) => {
    const { sourceId, tile } = event as MapEvent;
    if (sourceId !== SOURCE || !broken.size) return;
    const late = missing();
    const names = tile ? [nameOf(tile.tileID.canonical)] : ['source', 'style'];
    if (names.map((name) => broken.delete(name)).some(Boolean) && late) changed(true);
  });

  map.on('movestart', () => {
    for (const [name, { part, timer }] of broken) {
      if (!isTile(part)) continue;
      clearTimeout(timer);
      broken.delete(name);
      left.push(part);
    }
  });

  map.on('moveend', () => {
    left.forEach(load);
    left = [];
  });

  return { waiting, missing, tryAgain };
}
