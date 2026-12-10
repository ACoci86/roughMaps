type Glyph = { left: number; right: number; strokes: number[][] };
type Shaped = { width: number; strokes: number[][] };
type Face = { glyphs: Map<string, Glyph>; shaped: Map<string, Shaped | null> };

const FAMILIES: Record<string, { regular: string[]; bold?: string[]; note: string }> = {
  'Hershey Sans': { regular: ['futural', 'greeks'], bold: ['futuram', 'greekc'], note: 'Single line, for pen plotters' },
  'Hershey Serif': { regular: ['timesr', 'timesg'], bold: ['timesrb', 'timesg'], note: 'Plotter serif, drawn with lines' },
  'Hershey Italic': { regular: ['timesi', 'timesg'], bold: ['timesib', 'timesg'], note: 'Plotter italic, drawn with lines' },
  'Hershey Script': { regular: ['scripts', 'greeks'], bold: ['scriptc', 'greekc'], note: 'Single line handwriting' },
  'Hershey Cursive': { regular: ['cursive', 'greeks'], note: 'Rounder single line handwriting' },
  'Hershey Gothic': { regular: ['gothiceng', 'greekc'], note: 'English blackletter, drawn with lines' },
  'Hershey Gothic German': { regular: ['gothicger', 'greekc'], note: 'German blackletter, drawn with lines' },
  'Hershey Gothic Italian': { regular: ['gothicita', 'greekc'], note: 'Italian blackletter, drawn with lines' },
};
const SHARED = ['cyrillic'];

export const HERSHEY_FONTS = Object.keys(FAMILIES);
export const HERSHEY_NOTES: Record<string, string> = Object.fromEntries(
  Object.entries(FAMILIES).map(([family, { note }]) => [family, note]),
);

const EM = 32;
const BASELINES: Record<string, number> = { alphabetic: 9, middle: 0, top: -16, hanging: -12, bottom: 16, ideographic: 16 };

const SWAP: Record<string, string> = {
  ß: 'ss', æ: 'ae', Æ: 'AE', œ: 'oe', Œ: 'OE', ĳ: 'ij', Ĳ: 'IJ',
  '‘': "'", '’': "'", '‚': ',', '“': '"', '”': '"', '„': '"',
  '\u2013': '-', '\u2014': '-', '−': '-', '…': '...', '·': '.', '×': 'x',
  '′': "'", '″': '"', ς: 'σ', І: 'I', і: 'i', Ј: 'J', ј: 'j', Ѕ: 'S', ѕ: 's', Ґ: 'Г', ґ: 'г', ' ': ' ', ' ': ' ',
};

const dot = (centerX: number, centerY: number) => [
  centerX,
  centerY - 1,
  centerX - 1,
  centerY,
  centerX,
  centerY + 1,
  centerX + 1,
  centerY,
  centerX,
  centerY - 1,
];
const ring = (centerX: number, centerY: number, radius: number) =>
  Array.from({ length: 9 }, (_slot, step) => [
    centerX + Math.cos((step * Math.PI) / 4) * radius,
    centerY + Math.sin((step * Math.PI) / 4) * radius,
  ]).flat();

const ABOVE: Record<string, (top: number) => number[][]> = {
  '̀': (top) => [[1, top + 1, -2, top - 3]],
  '́': (top) => [[-1, top + 1, 2, top - 3]],
  '̂': (top) => [[-3, top + 1, 0, top - 2, 3, top + 1]],
  '̃': (top) => [[-4, top, -3, top - 1.5, -1.5, top - 1.5, 1.5, top, 3, top, 4, top - 1.5]],
  '̄': (top) => [[-3, top - 0.5, 3, top - 0.5]],
  '̆': (top) => [[-3, top - 2, -2, top, 0, top + 0.7, 2, top, 3, top - 2]],
  '̇': (top) => [dot(0, top - 0.5)],
  '̈': (top) => [dot(-2.5, top - 0.5), dot(2.5, top - 0.5)],
  '̊': (top) => [ring(0, top - 1, 1.6)],
  '̋': (top) => [[-3, top + 1, -1, top - 3], [1, top + 1, 3, top - 3]],
  '̌': (top) => [[-3, top - 2, 0, top + 1, 3, top - 2]],
};

const BELOW: Record<string, number[][]> = {
  '̣': [dot(0, 12)],
  '̦': [[0.5, 11, 0, 13, -1, 14]],
  '̧': [[0, 9, 0, 11, 2, 12, 1.5, 13.5, -1, 14]],
  '̨': [[2, 9, 0, 11, 1, 13, 3, 13]],
};

const BARRED: Record<string, [string, (strokes: number[][]) => number[]]> = {
  ø: ['o', (strokes) => ((bounds) => [bounds.left - 1, 10, bounds.right + 1, -6])(box(strokes))],
  Ø: ['O', (strokes) => ((bounds) => [bounds.left - 1, 10, bounds.right + 1, -14])(box(strokes))],
  ł: ['l', (strokes) => ((stemX) => [stemX - 3, 1, stemX + 3, -3])(crossing(strokes, -1, Math.min))],
  Ł: ['L', (strokes) => ((stemX) => [stemX - 3, 1, stemX + 3, -3])(crossing(strokes, -1, Math.min))],
  đ: ['d', (strokes) => ((stemX) => [stemX - 3, -9, stemX + 2, -9])(crossing(strokes, -9, Math.max))],
  Đ: ['D', (strokes) => ((stemX) => [stemX - 3, -1, stemX + 4, -1])(crossing(strokes, -1, Math.min))],
};

function crossing(strokes: number[][], lineY: number, pick: (...values: number[]) => number): number {
  const crossings: number[] = [];
  for (const stroke of strokes) {
    for (let index = 2; index < stroke.length; index += 2) {
      const [startX, startY, endX, endY] = [stroke[index - 2], stroke[index - 1], stroke[index], stroke[index + 1]];
      if ((startY - lineY) * (endY - lineY) > 0 || startY === endY) continue;
      crossings.push(startX + ((lineY - startY) / (endY - startY)) * (endX - startX));
    }
  }
  return crossings.length ? pick(...crossings) : 0;
}

type Box = { left: number; right: number; top: number; bottom: number };

function box(strokes: number[][]): Box {
  const bounds = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const stroke of strokes) {
    for (let index = 0; index < stroke.length; index += 2) {
      bounds.left = Math.min(bounds.left, stroke[index]);
      bounds.right = Math.max(bounds.right, stroke[index]);
      bounds.top = Math.min(bounds.top, stroke[index + 1]);
      bounds.bottom = Math.max(bounds.bottom, stroke[index + 1]);
    }
  }
  return bounds;
}

function parseGlyph(code: string): Glyph {
  const left = code.charCodeAt(0) - 82;
  const right = code.charCodeAt(1) - 82;
  const strokes: number[][] = [];
  let stroke: number[] = [];
  for (let index = 2; index < code.length; index += 2) {
    if (code[index] === ' ' && code[index + 1] === 'R') {
      if (stroke.length) strokes.push(stroke);
      stroke = [];
    } else stroke.push(code.charCodeAt(index) - 82 - left, code.charCodeAt(index + 1) - 82);
  }
  if (stroke.length) strokes.push(stroke);
  return { left: 0, right: right - left, strokes };
}

function compose(face: Face, character: string): Shaped | null {
  const plain = face.glyphs.get(character);
  if (plain) return { width: plain.right, strokes: plain.strokes };
  if (character === '°') return { width: 8, strokes: [ring(4, -10, 2.2)] };
  const barred = BARRED[character];
  if (barred) {
    const base = face.glyphs.get(barred[0]);
    if (!base) return null;
    return { width: base.right, strokes: [...base.strokes, barred[1](base.strokes)] };
  }
  const [first, ...marks] = [...character.normalize('NFD')];
  const base = SWAP[first] ?? first;
  const glyph = face.glyphs.get(base);
  if (!glyph || !marks.length || marks.some((mark) => !ABOVE[mark] && !BELOW[mark])) return null;
  const dotless = base === 'i' || base === 'j';
  const strokes = dotless ? glyph.strokes.filter((stroke) => box([stroke]).bottom > -6) : glyph.strokes;
  const bounds = box(glyph.strokes);
  const middle = (bounds.left + bounds.right) / 2;
  let top = base !== base.toLowerCase() || /[bdfhklt]/.test(base) ? -15 : -8;
  const added: number[][] = [];
  for (const mark of marks) {
    const shapes = ABOVE[mark]?.(top) ?? BELOW[mark];
    added.push(...shapes.map((stroke) => stroke.map((value, index) => (index % 2 ? value : value + middle))));
    if (ABOVE[mark]) top -= 4;
  }
  return { width: glyph.right, strokes: [...strokes, ...added] };
}

let sources: Map<string, Map<string, Glyph>> | null = null;
const merged = new Map<string, Face>();

function faceFor(names: string[]): Face | null {
  if (!sources) return null;
  const key = names.join(' ');
  let face = merged.get(key);
  if (!face) {
    const glyphs = new Map<string, Glyph>();
    for (const name of [...names, ...SHARED]) for (const [character, glyph] of sources.get(name) ?? []) if (!glyphs.has(character)) glyphs.set(character, glyph);
    face = { glyphs, shaped: new Map() };
    merged.set(key, face);
  }
  return face;
}
let loading: Promise<void> | null = null;

export function isHershey(family: string): boolean {
  return Object.hasOwn(FAMILIES, family);
}

export function loadHershey(): Promise<void> {
  loading ??= fetch('/hershey.json')
    .then((response) => (response.ok ? (response.json() as Promise<{ fonts: Record<string, Record<string, string>> }>) : Promise.reject(new Error(String(response.status)))))
    .then(({ fonts }) => {
      sources = new Map(
        Object.entries(fonts).map(([name, codes]) => [name, new Map(Object.entries(codes).map(([character, code]) => [character, parseGlyph(code)]))]),
      );
    })
    .catch(() => {
      loading = null;
    });
  return loading;
}

export function hersheyName(family: string): SVGSVGElement | null {
  const face = isHershey(family) ? faceFor(FAMILIES[family].regular) : null;
  const letters = face && shape(face, family);
  if (!letters) return null;
  let cursor = 0;
  let pathData = '';
  for (const letter of letters) {
    for (const stroke of letter.strokes) {
      pathData += `M${stroke[0] + cursor} ${stroke[1]}`;
      for (let index = 2; index < stroke.length; index += 2) pathData += `L${stroke[index] + cursor} ${stroke[index + 1]}`;
    }
    cursor += letter.width;
  }
  const svgNamespace = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('viewBox', `-1 -14 ${cursor + 2} 31`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', family);
  svg.style.height = '1.05em';
  svg.style.verticalAlign = 'middle';
  const path = document.createElementNS(svgNamespace, 'path');
  path.setAttribute('d', pathData);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', 'currentColor');
  path.setAttribute('stroke-width', '2.2');
  path.setAttribute('stroke-linecap', 'round');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  return svg;
}

type Pen = { family: string; size: number; heavy: boolean; face: Face };

function penFor(font: string): Pen | null {
  const match = font.match(/(?:^|\s)(\d*\.?\d+)px(?:\s*\/\s*\S+)?\s+["']?([^"',]+?)["']?\s*(?:,|$)/);
  if (!match || !isHershey(match[2])) return null;
  const family = FAMILIES[match[2]];
  const bold = /(?:^|\s)(bold|bolder|[6-9]00)\s/.test(font);
  const face = faceFor((bold && family.bold) || family.regular);
  return face ? { family: match[2], size: Number(match[1]), heavy: bold && !family.bold, face } : null;
}

function shape(face: Face, text: string): Shaped[] | null {
  const characters = [...[...text].map((character) => SWAP[character] ?? character).join('')];
  const letters: Shaped[] = [];
  for (const character of characters) {
    if (!face.shaped.has(character)) face.shaped.set(character, compose(face, character));
    const shaped = face.shaped.get(character);
    if (!shaped) return null;
    letters.push(shaped);
  }
  return letters;
}

function spacing(context: CanvasRenderingContext2D): number {
  return 'letterSpacing' in context ? parseFloat(context.letterSpacing) || 0 : 0;
}

function measure(context: CanvasRenderingContext2D, pen: Pen, letters: Shaped[]): number {
  return letters.reduce((sum, letter) => sum + letter.width, 0) * (pen.size / EM) + spacing(context) * letters.length;
}

function trace(context: CanvasRenderingContext2D, pen: Pen, letters: Shaped[], anchorX: number, baselineY: number): void {
  const scale = pen.size / EM;
  const width = measure(context, pen, letters);
  const align = context.textAlign;
  let cursor = align === 'center' ? anchorX - width / 2 : align === 'right' || align === 'end' ? anchorX - width : anchorX;
  const base = BASELINES[context.textBaseline] ?? 9;
  const gap = spacing(context);
  context.beginPath();
  for (const letter of letters) {
    for (const stroke of letter.strokes) {
      context.moveTo(cursor + stroke[0] * scale, baselineY + (stroke[1] - base) * scale);
      for (let index = 2; index < stroke.length; index += 2) context.lineTo(cursor + stroke[index] * scale, baselineY + (stroke[index + 1] - base) * scale);
    }
    cursor += letter.width * scale + gap;
  }
}

function ink(pen: Pen): number {
  return Math.max(0.6, pen.size * (pen.heavy ? 0.095 : 0.07));
}

function withoutHershey(font: string, family: string): string {
  return font.replace(new RegExp(`["']?${family}["']?\\s*,\\s*`), '');
}

const patched = new WeakSet<object>();

export function strokeFonts(context: CanvasRenderingContext2D): void {
  if (patched.has(context)) return;
  patched.add(context);
  const fill = context.fillText.bind(context);
  const outline = context.strokeText.bind(context);
  const metrics = context.measureText.bind(context);

  const fallback = <T>(pen: Pen, run: () => T): T => {
    const font = context.font;
    context.font = withoutHershey(font, pen.family);
    const result = run();
    context.font = font;
    return result;
  };

  const draw = (text: string, anchorX: number, anchorY: number, halo: boolean, plain: () => void) => {
    const pen = penFor(context.font);
    if (!pen) return plain();
    const letters = shape(pen.face, text);
    if (!letters) return fallback(pen, plain);
    context.save();
    if (!halo) context.strokeStyle = context.fillStyle;
    context.lineWidth = halo ? context.lineWidth + ink(pen) : ink(pen);
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.setLineDash([]);
    trace(context, pen, letters, anchorX, anchorY);
    context.stroke();
    context.restore();
  };

  context.fillText = (text: string, anchorX: number, anchorY: number, maxWidth?: number) =>
    draw(text, anchorX, anchorY, false, () => (maxWidth === undefined ? fill(text, anchorX, anchorY) : fill(text, anchorX, anchorY, maxWidth)));
  context.strokeText = (text: string, anchorX: number, anchorY: number, maxWidth?: number) =>
    draw(text, anchorX, anchorY, true, () =>
      maxWidth === undefined ? outline(text, anchorX, anchorY) : outline(text, anchorX, anchorY, maxWidth),
    );
  context.measureText = (text: string) => {
    const pen = penFor(context.font);
    if (!pen) return metrics(text);
    const letters = shape(pen.face, text);
    if (!letters) return fallback(pen, () => metrics(text));
    const width = measure(context, pen, letters);
    const scale = pen.size / EM;
    const base = BASELINES[context.textBaseline] ?? 9;
    return {
      width,
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: width,
      actualBoundingBoxAscent: (base + 12) * scale,
      actualBoundingBoxDescent: (16 - base) * scale,
      fontBoundingBoxAscent: (base + 16) * scale,
      fontBoundingBoxDescent: (16 - base) * scale,
    } as TextMetrics;
  };
}
