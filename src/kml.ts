import { limitedTrip, type Fix, type GpxTrip } from './gpx';

const MOST_PINS = 100;
const MOST_ROUTES = 40;
const END_OF_ZIP = 0x06054b50;
const ZIP_ENTRY = 0x02014b50;
const END_SIZE = 22;
const LONGEST_COMMENT = 65535;
const LARGEST_FILE = 40e6;

const all = (parent: Document | Element, name: string) => [...parent.getElementsByTagNameNS('*', name)];

function child(node: Element, name: string): Element | null {
  for (const element of node.children) if (element.localName === name) return element;
  return null;
}

const textOf = (node: Element | null | undefined) => node?.textContent?.trim() ?? '';

function fixOf(numbers: string[]): Fix[] {
  const [longitude, latitude, height] = numbers.map(Number);
  if (numbers.length < 2 || !Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 85) return [];
  return [{ position: [longitude, latitude], elevation: numbers.length > 2 && Number.isFinite(height) ? height : null }];
}

function fixesOf(text: string): Fix[] {
  const list = text
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((part) => fixOf(part.split(',')));
  return list.some(({ elevation }) => elevation) ? list : list.map(({ position }) => ({ position, elevation: null }));
}

function colorOf(style: Element | null, kind: string): string | null {
  const part = style && child(style, kind);
  const found = /^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(textOf(part && child(part, 'color')));
  return found ? `#${found[4]}${found[3]}${found[2]}`.toLowerCase() : null;
}

function styleFinder(kml: Document): (placemark: Element, kind: string) => string | null {
  const styles = new Map(all(kml, 'Style').map((style) => [style.getAttribute('id') ?? '', style]));
  const maps = new Map(
    all(kml, 'StyleMap').map((map) => {
      const pair = all(map, 'Pair').find((candidate) => textOf(child(candidate, 'key')) === 'normal') ?? all(map, 'Pair')[0];
      return [map.getAttribute('id') ?? '', textOf(pair && child(pair, 'styleUrl')).replace(/^#/, '')];
    }),
  );
  return (placemark, kind) => {
    const own = colorOf(child(placemark, 'Style'), kind);
    if (own) return own;
    const id = textOf(child(placemark, 'styleUrl')).replace(/^.*#/, '');
    return colorOf(styles.get(maps.get(id) ?? id) ?? null, kind);
  };
}

export function parseKml(text: string): GpxTrip {
  const kml = new DOMParser().parseFromString(text, 'application/xml');
  if (kml.getElementsByTagName('parsererror').length || kml.documentElement.localName !== 'kml') throw new Error('This is not a KML file');
  const color = styleFinder(kml);
  const tracks: { fixes: Fix[]; color: string | null }[] = [];
  const stops: GpxTrip['stops'] = [];
  for (const placemark of all(kml, 'Placemark')) {
    const name = textOf(child(placemark, 'name')).replace(/\s+/g, ' ');
    for (const point of all(placemark, 'Point')) {
      const [fix] = fixesOf(textOf(child(point, 'coordinates')));
      if (fix) stops.push({ lngLat: fix.position, name, ele: null, color: color(placemark, 'IconStyle') });
    }
    for (const line of all(placemark, 'LineString')) tracks.push({ fixes: fixesOf(textOf(child(line, 'coordinates'))), color: color(placemark, 'LineStyle') });
    for (const edge of all(placemark, 'outerBoundaryIs')) tracks.push({ fixes: fixesOf(textOf(all(edge, 'coordinates')[0])), color: color(placemark, 'LineStyle') ?? color(placemark, 'PolyStyle') });
    for (const track of all(placemark, 'Track')) tracks.push({ fixes: all(track, 'coord').flatMap((coordinate) => fixOf(textOf(coordinate).split(/\s+/))), color: color(placemark, 'LineStyle') });
  }
  const lines = tracks.filter(({ fixes }) => fixes.length >= 2);
  if (!lines.length && !stops.length) {
    if (all(kml, 'NetworkLink').length) throw new Error('This file only holds a link to the map, not the places. In Google My Maps, choose Export to KML and leave "Keep data up to date" unticked');
    throw new Error('No places or lines found in this KML file');
  }
  return limitedTrip(lines, stops, MOST_ROUTES, MOST_PINS);
}

export async function unzipKml(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  let end = buffer.byteLength - END_SIZE;
  const first = Math.max(0, end - LONGEST_COMMENT);
  while (end >= first && view.getUint32(end, true) !== END_OF_ZIP) end--;
  if (end < first) throw new Error('This KMZ file is damaged');
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries: { name: string; method: number; packed: number; size: number; start: number }[] = [];
  for (let index = 0; index < count && at + 46 <= buffer.byteLength && view.getUint32(at, true) === ZIP_ENTRY; index++) {
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength));
    entries.push({ name, method: view.getUint16(at + 10, true), packed: view.getUint32(at + 20, true), size: view.getUint32(at + 24, true), start: view.getUint32(at + 42, true) });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  const kmls = entries.filter(({ name }) => /\.kml$/i.test(name));
  const entry = kmls.find(({ name }) => /^doc\.kml$/i.test(name)) ?? kmls[0];
  if (!entry) throw new Error('There is no map inside this KMZ file');
  if (entry.size > LARGEST_FILE) throw new Error('This KMZ file is too big');
  const from = entry.start + 30 + view.getUint16(entry.start + 26, true) + view.getUint16(entry.start + 28, true);
  const packed = new Uint8Array(buffer, from, entry.packed);
  if (entry.method === 0) return new TextDecoder().decode(packed);
  if (entry.method !== 8) throw new Error('This KMZ file is packed in a way this page cannot read');
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}
