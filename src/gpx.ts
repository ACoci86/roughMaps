export type GpxStop = { lngLat: [number, number]; name: string; ele: number | null; color?: string | null };
export type GpxTrack = { points: [number, number][]; ele: number[] | null; color?: string | null };
export type GpxTrip = {
  tracks: GpxTrack[];
  stops: GpxStop[];
  skippedTracks: number;
  skippedStops: number;
  simplifiedTracks: number;
  mostTracks: number;
  mostStops: number;
};
export type Fix = { position: [number, number]; elevation: number | null };

const MAXIMUM_POINTS = 500;
const MAXIMUM_TRACKS = 20;
const MAXIMUM_STOPS = 30;

function coordinate(node: Element): [number, number] | null {
  const latitudeText = node.getAttribute('lat')?.trim();
  const longitudeText = node.getAttribute('lon')?.trim();
  if (!latitudeText || !longitudeText) return null;
  const latitude = Number(latitudeText);
  const longitude = Number(longitudeText);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 85) return null;
  return [longitude, latitude];
}

function child(node: Element, name: string): string {
  for (const element of node.children) if (element.localName === name) return element.textContent?.trim() ?? '';
  return '';
}

function fixes(nodes: Element[]): Fix[] {
  return nodes.flatMap((node): Fix[] => {
    const coordinates = coordinate(node);
    if (!coordinates) return [];
    const elevationText = child(node, 'ele');
    const elevation = Number(elevationText);
    return [{ position: coordinates, elevation: elevationText && Number.isFinite(elevation) ? elevation : null }];
  });
}

function track(fixList: Fix[]): GpxTrack {
  const kept = thin(fixList);
  const allHaveElevation = kept.every((fix) => fix.elevation !== null);
  return { points: kept.map((fix) => fix.position), ele: allHaveElevation ? kept.map((fix) => Math.round(fix.elevation!)) : null };
}

function distance([pointX, pointY]: number[], [startX, startY]: number[], [endX, endY]: number[]): number {
  const deltaX = endX - startX;
  const deltaY = endY - startY;
  const squared = deltaX * deltaX + deltaY * deltaY;
  const along = squared ? Math.max(0, Math.min(1, ((pointX - startX) * deltaX + (pointY - startY) * deltaY) / squared)) : 0;
  return Math.hypot(pointX - (startX + along * deltaX), pointY - (startY + along * deltaY));
}

function keep(flat: number[][], tolerance: number): boolean[] {
  const kept = flat.map(() => false);
  kept[0] = true;
  kept[flat.length - 1] = true;
  const stack: [number, number][] = [[0, flat.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let worst = 0;
    let worstIndex = -1;
    for (let candidate = first + 1; candidate < last; candidate++) {
      const gap = distance(flat[candidate], flat[first], flat[last]);
      if (gap > worst) {
        worst = gap;
        worstIndex = candidate;
      }
    }
    if (worstIndex >= 0 && worst > tolerance) {
      kept[worstIndex] = true;
      stack.push([first, worstIndex], [worstIndex, last]);
    }
  }
  return kept;
}

function thin(fixList: Fix[]): Fix[] {
  if (fixList.length <= MAXIMUM_POINTS) return fixList;
  const middleLatitude = fixList[Math.floor(fixList.length / 2)].position[1];
  const squeeze = Math.cos((middleLatitude * Math.PI) / 180);
  const flat = fixList.map(({ position: [longitude, latitude] }) => [longitude * squeeze, latitude]);
  let tolerance = 0.00001;
  for (;;) {
    const kept = keep(flat, tolerance);
    if (kept.filter(Boolean).length <= MAXIMUM_POINTS) return fixList.filter((_fix, index) => kept[index]);
    tolerance *= 1.6;
  }
}

export function parseGpx(text: string): GpxTrip {
  const gpxDocument = new DOMParser().parseFromString(text, 'application/xml');
  if (gpxDocument.getElementsByTagName('parsererror').length || gpxDocument.documentElement.localName !== 'gpx') {
    throw new Error('This is not a GPX file');
  }
  const all = (parent: Document | Element, name: string) => [...parent.getElementsByTagNameNS('*', name)];
  const trackFixes = [
    ...all(gpxDocument, 'trkseg').map((segment) => fixes(all(segment, 'trkpt'))),
    ...all(gpxDocument, 'rte').map((route) => fixes(all(route, 'rtept'))),
  ].filter((fixList) => fixList.length >= 2);
  const stops = all(gpxDocument, 'wpt').flatMap((node): GpxStop[] => {
    const coordinates = coordinate(node);
    if (!coordinates) return [];
    const elevation = Number(child(node, 'ele'));
    return [{ lngLat: coordinates, name: child(node, 'name'), ele: child(node, 'ele') && Number.isFinite(elevation) ? Math.round(elevation) : null }];
  });
  if (!trackFixes.length && !stops.length) throw new Error('No track or waypoints found in this GPX file');
  return limitedTrip(
    trackFixes.map((fixList) => ({ fixes: fixList })),
    stops,
    MAXIMUM_TRACKS,
    MAXIMUM_STOPS,
  );
}

export function limitedTrip(lines: { fixes: Fix[]; color?: string | null }[], stops: GpxStop[], mostTracks: number, mostStops: number): GpxTrip {
  const keptTracks = lines.slice(0, mostTracks);
  const keptStops = stops.slice(0, mostStops);
  return {
    tracks: keptTracks.map(({ fixes: fixList, color }) => ({ ...track(fixList), ...(color ? { color } : {}) })),
    stops: keptStops,
    skippedTracks: lines.length - keptTracks.length,
    skippedStops: stops.length - keptStops.length,
    simplifiedTracks: keptTracks.filter(({ fixes: fixList }) => fixList.length > MAXIMUM_POINTS).length,
    mostTracks,
    mostStops,
  };
}

function countLabel(count: number, label: string): string {
  return count ? `${count} ${label}${count === 1 ? '' : 's'}` : '';
}

export function gpxImportMessage(trip: GpxTrip, filename: string): string {
  const added = [countLabel(trip.tracks.length, 'route'), countLabel(trip.stops.length, 'pin')].filter(Boolean).join(' and ');
  const skipped = [countLabel(trip.skippedTracks, 'route'), countLabel(trip.skippedStops, 'pin')].filter(Boolean).join(' and ');
  const messages = [`Added ${added} from ${filename}.`];
  if (skipped) messages.push(`Skipped ${skipped} (per-file limits: ${trip.mostTracks} routes and ${trip.mostStops} pins).`);
  if (trip.simplifiedTracks) {
    messages.push(`Simplified ${countLabel(trip.simplifiedTracks, 'route')} to at most ${MAXIMUM_POINTS} points.`);
  }
  return messages.join(' ');
}

export function tripBounds(trip: GpxTrip): [[number, number], [number, number]] {
  const positions = [...trip.tracks.flatMap((route) => route.points), ...trip.stops.map((stop) => stop.lngLat)];
  const longitudes = positions.map((position) => position[0]);
  const latitudes = positions.map((position) => position[1]);
  return [
    [Math.min(...longitudes), Math.min(...latitudes)],
    [Math.max(...longitudes), Math.max(...latitudes)],
  ];
}
