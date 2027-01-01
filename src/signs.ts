import type { Point, Scene } from './sketch';

export type Box = [number, number, number, number];
export type Sign = { name: string; at: Point | null; boxes: Box[] };
export type Hidden = { name: string; lngLat?: [number, number] };
export type PlacedHidden = { name: string; at: Point | null };

const SAME_SPOT = 14;
const REACH = 4;
const MOST_HIDDEN = 200;

export const bareName = (name: string) => name.replace(/[\s–-]/g, '');

export function isHidden(scene: Scene, name: string, at: Point | null): boolean {
  return (scene.hidden ?? []).some((hidden) => (hidden.at ? at !== null && Math.hypot(hidden.at[0] - at[0], hidden.at[1] - at[1]) < SAME_SPOT : at === null && bareName(hidden.name) === bareName(name)));
}

export function signAt(scene: Scene, [x, y]: Point): Sign | null {
  let best: Sign | null = null;
  let bestGap = Infinity;
  for (const sign of scene.signs ?? []) {
    for (const [left, top, right, bottom] of sign.boxes) {
      if (x < left - REACH || x > right + REACH || y < top - REACH || y > bottom + REACH) continue;
      const gap = Math.hypot((left + right) / 2 - x, (top + bottom) / 2 - y);
      if (gap >= bestGap) continue;
      bestGap = gap;
      best = sign;
    }
  }
  return best;
}

export function parseHidden(value: unknown): Hidden[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MOST_HIDDEN).flatMap((hidden): Hidden[] => {
    if (typeof hidden?.name !== 'string' || !hidden.name.trim()) return [];
    const [longitude, latitude] = Array.isArray(hidden.lngLat) ? hidden.lngLat : [];
    const placed = Number.isFinite(longitude) && Number.isFinite(latitude) && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 85;
    return [{ name: hidden.name.slice(0, 120), ...(placed ? { lngLat: [longitude, latitude] as [number, number] } : {}) }];
  });
}
