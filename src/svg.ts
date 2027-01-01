import { outlines } from './terrain';

type Matrix = [number, number, number, number, number, number];
type Laser = { paper: string; ink: string };

const LASER_LINE = 0.5;
const TEXT_SCALE = 6;
const PAPER_GAP = 48;
const INK_GAP = 40;
const DARK = 0.3;
const WASH_WIDTH = 3;
const WASH_STRENGTH = 0.7;

function rgba(colour: string): [number, number, number, number] | null {
  const hex = colour.trim().match(/^#([0-9a-f]{3,8})$/i)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join('') : hex;
    const channels = [0, 2, 4, 6].map((offset) => parseInt(full.slice(offset, offset + 2) || 'ff', 16));
    return [channels[0], channels[1], channels[2], channels[3] / 255];
  }
  const inside = colour.match(/^rgba?\(([^)]+)\)$/i)?.[1];
  if (!inside) return null;
  const [red, green, blue, alpha = 1] = inside.split(/[\s,/]+/).filter(Boolean).map(Number);
  return [red, green, blue, alpha];
}

function paperLike(colour: string, paper: string): boolean {
  const channels = rgba(colour);
  if (!channels || !rgba(paper)) return false;
  return channels[3] < 0.2 || gapBetween(colour, paper) < PAPER_GAP;
}

export function isWash(colour: string, width: number): boolean {
  return width > WASH_WIDTH && (rgba(colour)?.[3] ?? 1) < WASH_STRENGTH;
}

function brightness([red, green, blue]: number[]): number {
  return (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
}

function gapBetween(first: string, second: string): number {
  const [one, other] = [rgba(first), rgba(second)];
  return one && other ? Math.hypot(one[0] - other[0], one[1] - other[1], one[2] - other[2]) : Infinity;
}

export function laserInk({ paper, ink }: Laser): string {
  if (gapBetween(ink, paper) >= PAPER_GAP) return ink;
  return brightness(rgba(paper) ?? [255, 255, 255]) < 0.5 ? '#ffffff' : '#000000';
}

export function isInk(colour: string, { paper, ink }: Laser): boolean {
  const channels = rgba(colour);
  if (!channels || channels[3] < 0.5 || paperLike(colour, paper)) return false;
  return gapBetween(colour, ink) < INK_GAP || (brightness(channels) < DARK && brightness(rgba(paper) ?? [255, 255, 255]) >= DARK);
}

type Run = { points: number[]; attributes: string; order: number; reach: number };
type Mask = { rings: number[][]; order: number; rule: CanvasFillRule; ink: boolean };

const COVER_SCALE = 0.2;
const COVER_STEP = 2.5;
const SOLID_SCALE = 0.4;
const SOLID_CELLS = 16e6;

function clipSegment(startX: number, startY: number, endX: number, endY: number, width: number, height: number): number[] | null {
  let enter = 0;
  let exit = 1;
  const deltaX = endX - startX;
  const deltaY = endY - startY;
  for (const [delta, room] of [
    [-deltaX, startX],
    [deltaX, width - startX],
    [-deltaY, startY],
    [deltaY, height - startY],
  ]) {
    if (delta === 0) {
      if (room < 0) return null;
      continue;
    }
    const ratio = room / delta;
    if (delta < 0) {
      if (ratio > exit) return null;
      if (ratio > enter) enter = ratio;
    } else {
      if (ratio < enter) return null;
      if (ratio < exit) exit = ratio;
    }
  }
  return [startX + enter * deltaX, startY + enter * deltaY, startX + exit * deltaX, startY + exit * deltaY];
}

type State = {
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  lineDash: number[];
  lineDashOffset: number;
  lineJoin: CanvasLineJoin;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  letterSpacing: string;
  matrix: Matrix;
};

type Command = { command: 'M' | 'L' | 'C' | 'Z'; at: number[] };
type Piece = { commands: Command[]; left: number; top: number; right: number; bottom: number };

const ANCHORS: Record<string, string> = { left: 'start', start: 'start', center: 'middle', right: 'end', end: 'end' };
const BASELINES: Record<string, string> = {
  top: 'text-before-edge',
  hanging: 'hanging',
  middle: 'central',
  alphabetic: 'alphabetic',
  ideographic: 'ideographic',
  bottom: 'text-after-edge',
};

function rounded(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function tenths(value: number): string {
  const sign = value < 0 ? '-' : '';
  const size = Math.abs(value);
  const whole = Math.floor(size / 10);
  const part = size % 10;
  if (!part) return sign + whole;
  return `${sign}${whole || ''}.${part}`;
}

function pathData(pieces: Piece[]): string {
  let data = '';
  let last = '';
  let penX = 0;
  let penY = 0;
  let startX = 0;
  let startY = 0;
  const put = (command: string, values: number[]) => {
    if (command !== last) data += command;
    else if (values[0] >= 0) data += ' ';
    values.forEach((value, index) => {
      if (index > 0 && value >= 0) data += ' ';
      data += tenths(value);
    });
    last = command === 'm' ? 'l' : command;
  };
  for (const piece of pieces) {
    for (const { command, at } of piece.commands) {
      if (command === 'Z') {
        data += 'z';
        last = 'z';
        penX = startX;
        penY = startY;
        continue;
      }
      const relative = at.map((value, index) => value - (index % 2 ? penY : penX));
      put(command.toLowerCase(), relative);
      penX = at[at.length - 2];
      penY = at[at.length - 1];
      if (command === 'M') {
        startX = penX;
        startY = penY;
      }
    }
  }
  return data;
}

function escape(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function visible(colour: string): boolean {
  return colour !== '' && colour !== 'none' && colour !== 'transparent';
}

class SvgContext {
  private state: State = {
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineDash: [],
    lineDashOffset: 0,
    lineJoin: 'miter',
    font: '10px sans-serif',
    textAlign: 'start',
    textBaseline: 'alphabetic',
    letterSpacing: '0px',
    matrix: [1, 0, 0, 1, 0, 0],
  };
  private stack: State[] = [];
  private pieces: Piece[] = [];
  private group = '';
  private measurer = document.createElement('canvas').getContext('2d')!;
  readonly parts: string[] = [];
  readonly families = new Set<string>();
  readonly characters = new Set<number>();

  readonly textParts: string[] = [];
  private runs: Run[] = [];
  private masks: Mask[] = [];
  private order = 0;
  private outliner: HTMLCanvasElement | null = null;

  constructor(
    private size: () => [number, number],
    private laser: Laser | null = null,
  ) {}

  get fillStyle() { return this.state.fillStyle; }
  set fillStyle(value: string) { this.state.fillStyle = String(value); }
  get strokeStyle() { return this.state.strokeStyle; }
  set strokeStyle(value: string) { this.state.strokeStyle = String(value); }
  get lineWidth() { return this.state.lineWidth; }
  set lineWidth(value: number) { this.state.lineWidth = value; }
  get lineDashOffset() { return this.state.lineDashOffset; }
  set lineDashOffset(value: number) { this.state.lineDashOffset = value; }
  get lineJoin() { return this.state.lineJoin; }
  set lineJoin(value: CanvasLineJoin) { this.state.lineJoin = value; }
  get font() { return this.state.font; }
  set font(value: string) { this.state.font = value; }
  get textAlign() { return this.state.textAlign; }
  set textAlign(value: CanvasTextAlign) { this.state.textAlign = value; }
  get textBaseline() { return this.state.textBaseline; }
  set textBaseline(value: CanvasTextBaseline) { this.state.textBaseline = value; }
  get letterSpacing() { return this.state.letterSpacing; }
  set letterSpacing(value: string) { this.state.letterSpacing = value; }

  save(): void {
    this.stack.push({ ...this.state, lineDash: [...this.state.lineDash], matrix: [...this.state.matrix] });
  }

  restore(): void {
    const previous = this.stack.pop();
    if (previous) this.state = previous;
  }

  setLineDash(dash: number[]): void {
    this.state.lineDash = [...dash];
  }

  getLineDash(): number[] {
    return [...this.state.lineDash];
  }

  setTransform(scaleX: number, skewY: number, skewX: number, scaleY: number, translateX: number, translateY: number): void {
    this.state.matrix = [scaleX, skewY, skewX, scaleY, translateX, translateY];
  }

  translate(offsetX: number, offsetY: number): void {
    const matrix = this.state.matrix;
    matrix[4] += matrix[0] * offsetX + matrix[2] * offsetY;
    matrix[5] += matrix[1] * offsetX + matrix[3] * offsetY;
  }

  rotate(angle: number): void {
    const [scaleX, skewY, skewX, scaleY, translateX, translateY] = this.state.matrix;
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    this.state.matrix = [
      scaleX * cosine + skewX * sine,
      skewY * cosine + scaleY * sine,
      skewX * cosine - scaleX * sine,
      scaleY * cosine - skewY * sine,
      translateX,
      translateY,
    ];
  }

  scale(factorX: number, factorY: number): void {
    const matrix = this.state.matrix;
    matrix[0] *= factorX;
    matrix[1] *= factorX;
    matrix[2] *= factorY;
    matrix[3] *= factorY;
  }

  private zoom(): number {
    const [scaleX, skewY, skewX, scaleY] = this.state.matrix;
    return Math.sqrt(Math.abs(scaleX * scaleY - skewY * skewX));
  }

  private add(command: 'M' | 'L' | 'C', coordinates: number[]): void {
    const [scaleX, skewY, skewX, scaleY, translateX, translateY] = this.state.matrix;
    const at: number[] = [];
    for (let index = 0; index < coordinates.length; index += 2) {
      const [pointX, pointY] = [coordinates[index], coordinates[index + 1]];
      at.push(Math.round((scaleX * pointX + skewX * pointY + translateX) * 10), Math.round((skewY * pointX + scaleY * pointY + translateY) * 10));
    }
    let piece = this.pieces[this.pieces.length - 1];
    if (command === 'M' || !piece) {
      piece = { commands: [], left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      this.pieces.push(piece);
      command = 'M';
      at.splice(0, at.length - 2);
    }
    piece.commands.push({ command, at });
    for (let index = 0; index < at.length; index += 2) {
      if (at[index] < piece.left) piece.left = at[index];
      if (at[index] > piece.right) piece.right = at[index];
      if (at[index + 1] < piece.top) piece.top = at[index + 1];
      if (at[index + 1] > piece.bottom) piece.bottom = at[index + 1];
    }
  }

  private onFrame(reach: number): Piece[] {
    const [width, height] = this.size();
    const margin = Math.ceil(reach * 10) + 10;
    const frameRight = width * 10;
    const frameBottom = height * 10;
    return this.pieces.filter(
      (piece) => piece.right >= -margin && piece.left <= frameRight + margin && piece.bottom >= -margin && piece.top <= frameBottom + margin,
    );
  }

  private emit(attributes: string, element: string): void {
    if (attributes !== this.group) {
      if (this.group) this.parts.push('</g>');
      if (attributes) this.parts.push(`<g ${attributes}>`);
      this.group = attributes;
    }
    this.parts.push(element);
  }

  finish(): void {
    this.emit('', '');
  }

  beginPath(): void {
    this.pieces = [];
  }

  moveTo(pointX: number, pointY: number): void {
    this.add('M', [pointX, pointY]);
  }

  lineTo(pointX: number, pointY: number): void {
    this.add('L', [pointX, pointY]);
  }

  bezierCurveTo(firstControlX: number, firstControlY: number, secondControlX: number, secondControlY: number, endX: number, endY: number): void {
    this.add('C', [firstControlX, firstControlY, secondControlX, secondControlY, endX, endY]);
  }

  closePath(): void {
    this.pieces[this.pieces.length - 1]?.commands.push({ command: 'Z', at: [] });
  }

  rect(left: number, top: number, width: number, height: number): void {
    this.moveTo(left, top);
    this.lineTo(left + width, top);
    this.lineTo(left + width, top + height);
    this.lineTo(left, top + height);
    this.closePath();
  }

  private strokeAttributes(): string {
    const zoom = this.zoom();
    const state = this.state;
    let attributes = `fill="none" stroke="${escape(state.strokeStyle)}" stroke-width="${rounded(state.lineWidth * zoom)}" stroke-linecap="round" stroke-linejoin="${state.lineJoin}"`;
    if (state.lineDash.length) attributes += ` stroke-dasharray="${state.lineDash.map((segment) => rounded(segment * zoom)).join(' ')}"`;
    if (state.lineDashOffset) attributes += ` stroke-dashoffset="${rounded(state.lineDashOffset * zoom)}"`;
    return attributes;
  }

  fill(rule?: CanvasFillRule): void {
    if (this.laser) {
      const colour = this.state.fillStyle;
      if (visible(colour) && this.covers(colour)) this.addMask(this.flatRings(), rule ?? 'nonzero', isInk(colour, this.laser));
      return;
    }
    if (!visible(this.state.fillStyle)) return;
    const pieces = this.onFrame(0);
    if (!pieces.length) return;
    const ruleAttribute = rule === 'evenodd' ? ' fill-rule="evenodd"' : '';
    this.emit(`fill="${escape(this.state.fillStyle)}"${ruleAttribute}`, `<path d="${pathData(pieces)}"/>`);
  }

  private laserLines(): number[][] {
    const [width, height] = this.size();
    const frameRight = width * 10;
    const frameBottom = height * 10;
    const runs: number[][] = [];
    for (const piece of this.pieces) {
      let run: number[] = [];
      let penX = 0;
      let penY = 0;
      let startX = 0;
      let startY = 0;
      const stepTo = (nextX: number, nextY: number) => {
        const clipped = clipSegment(penX, penY, nextX, nextY, frameRight, frameBottom);
        if (clipped) {
          const joined = run.length && run[run.length - 2] === clipped[0] && run[run.length - 1] === clipped[1];
          if (!joined) {
            if (run.length >= 4) runs.push(run);
            run = [clipped[0], clipped[1]];
          }
          run.push(clipped[2], clipped[3]);
        }
        penX = nextX;
        penY = nextY;
      };
      for (const { command, at } of piece.commands) {
        if (command === 'M') {
          [penX, penY] = at;
          [startX, startY] = at;
        } else if (command === 'L') {
          stepTo(at[0], at[1]);
        } else if (command === 'C') {
          const [curveStartX, curveStartY] = [penX, penY];
          for (let step = 1; step <= 6; step++) {
            const along = step / 6;
            const remaining = 1 - along;
            stepTo(
              remaining * remaining * remaining * curveStartX +
                3 * remaining * remaining * along * at[0] +
                3 * remaining * along * along * at[2] +
                along * along * along * at[4],
              remaining * remaining * remaining * curveStartY +
                3 * remaining * remaining * along * at[1] +
                3 * remaining * along * along * at[3] +
                along * along * along * at[5],
            );
          }
        } else {
          stepTo(startX, startY);
        }
      }
      if (run.length >= 4) runs.push(run);
    }
    return runs;
  }

  private flatRings(): number[][] {
    const rings: number[][] = [];
    for (const piece of this.pieces) {
      let ring: number[] = [];
      let penX = 0;
      let penY = 0;
      for (const { command, at } of piece.commands) {
        if (command === 'M') {
          if (ring.length >= 6) rings.push(ring);
          ring = [at[0], at[1]];
          [penX, penY] = at;
        } else if (command === 'L') {
          ring.push(at[0], at[1]);
          [penX, penY] = at;
        } else if (command === 'C') {
          for (let step = 1; step <= 4; step++) {
            const along = step / 4;
            const remaining = 1 - along;
            ring.push(
              remaining * remaining * remaining * penX +
                3 * remaining * remaining * along * at[0] +
                3 * remaining * along * along * at[2] +
                along * along * along * at[4],
              remaining * remaining * remaining * penY +
                3 * remaining * remaining * along * at[1] +
                3 * remaining * along * along * at[3] +
                along * along * along * at[5],
            );
          }
          [penX, penY] = [at[4], at[5]];
        }
      }
      if (ring.length >= 6) rings.push(ring);
    }
    return rings;
  }

  private addMask(rings: number[][], rule: CanvasFillRule = 'nonzero', ink = false): void {
    if (!rings.length) return;
    this.masks.push({ rings, order: this.order++, rule, ink });
  }

  private ringPath(context: CanvasRenderingContext2D, rings: number[][]): void {
    context.beginPath();
    for (const ring of rings) {
      context.moveTo(ring[0], ring[1]);
      for (let index = 2; index < ring.length; index += 2) context.lineTo(ring[index], ring[index + 1]);
      context.closePath();
    }
  }

  private covers(colour: string): boolean {
    const channels = rgba(colour);
    return !!channels && channels[3] >= 0.5;
  }

  private coverage(): { order: Int32Array; columns: number; rows: number } {
    const [width, height] = this.size();
    const columns = Math.ceil(width * 10 * COVER_SCALE);
    const rows = Math.ceil(height * 10 * COVER_SCALE);
    const order = new Int32Array(columns * rows).fill(-1);
    if (!this.masks.length || !columns || !rows) return { order, columns, rows };
    const canvas = document.createElement('canvas');
    canvas.width = columns;
    canvas.height = rows;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.setTransform(COVER_SCALE, 0, 0, COVER_SCALE, 0, 0);
    this.masks.forEach((mask, maskIndex) => {
      const code = maskIndex + 1;
      context.fillStyle = `rgb(${(code >> 16) & 255}, ${(code >> 8) & 255}, ${code & 255})`;
      this.ringPath(context, mask.rings);
      context.fill(mask.rule);
    });
    const pixels = context.getImageData(0, 0, columns, rows).data;
    for (let cell = 0; cell < order.length; cell++) {
      const code = (pixels[cell * 4] << 16) | (pixels[cell * 4 + 1] << 8) | pixels[cell * 4 + 2];
      order[cell] = code ? (this.masks[code - 1]?.order ?? -1) : -1;
    }
    return { order, columns, rows };
  }

  laserPaths(): string[] {
    const { order, columns, rows } = this.coverage();
    const covered = (pointX: number, pointY: number, after: number) => {
      const column = Math.floor(pointX * COVER_SCALE);
      const row = Math.floor(pointY * COVER_SCALE);
      if (column < 0 || row < 0 || column >= columns || row >= rows) return true;
      return order[row * columns + column] > after;
    };
    let reach = 0;
    const hidden = (pointX: number, pointY: number, after: number) =>
      covered(pointX, pointY, after) &&
      covered(pointX - reach, pointY, after) &&
      covered(pointX + reach, pointY, after) &&
      covered(pointX, pointY - reach, after) &&
      covered(pointX, pointY + reach, after);
    const calls = new Map<string, { attributes: string; pieces: Piece[] }>();
    for (const run of this.runs) {
      const key = `${run.order}|${run.attributes}`;
      let call = calls.get(key);
      if (!call) calls.set(key, (call = { attributes: run.attributes, pieces: [] }));
      reach = Math.max(run.reach, 1 / COVER_SCALE);
      let commands: Command[] = [];
      const flush = () => {
        if (commands.length > 1) call!.pieces.push({ commands, left: 0, top: 0, right: 0, bottom: 0 });
        commands = [];
      };
      const visit = (pointX: number, pointY: number) => {
        const at = [Math.round(pointX), Math.round(pointY)];
        const last = commands[commands.length - 1]?.at;
        if (last && last[0] === at[0] && last[1] === at[1]) return;
        commands.push({ command: commands.length ? 'L' : 'M', at });
      };
      const points = run.points;
      let shown = !hidden(points[0], points[1], run.order);
      if (shown) visit(points[0], points[1]);
      for (let index = 2; index < points.length; index += 2) {
        const [startX, startY, endX, endY] = [points[index - 2], points[index - 1], points[index], points[index + 1]];
        const steps = Math.max(1, Math.ceil(Math.hypot(endX - startX, endY - startY) / COVER_STEP));
        for (let step = 1; step <= steps; step++) {
          const pointX = startX + ((endX - startX) * step) / steps;
          const pointY = startY + ((endY - startY) * step) / steps;
          const now = !hidden(pointX, pointY, run.order);
          if (now !== shown) {
            if (now) visit(pointX, pointY);
            else {
              visit(startX + ((endX - startX) * (step - 1)) / steps, startY + ((endY - startY) * (step - 1)) / steps);
              flush();
            }
            shown = now;
          } else if (now && step === steps) {
            visit(pointX, pointY);
          }
        }
      }
      flush();
    }
    const groups = new Map<string, string[]>();
    const seen = new Set<string>();
    for (const { attributes, pieces } of calls.values()) {
      const path = pathData(pieces);
      if (!path || seen.has(path)) continue;
      seen.add(path);
      const paths = groups.get(attributes);
      if (paths) paths.push(`<path d="${path}"/>`);
      else groups.set(attributes, [`<path d="${path}"/>`]);
    }
    return [...groups].flatMap(([attributes, paths]) => [`<g ${attributes}>`, ...paths, '</g>']);
  }

  solidPaths(): string[] {
    const first = this.masks.findIndex((mask) => mask.ink);
    if (first < 0) return [];
    const [width, height] = this.size();
    const scale = Math.min(SOLID_SCALE, Math.sqrt(SOLID_CELLS / (width * height * 100)));
    const columns = Math.ceil(width * 10 * scale);
    const rows = Math.ceil(height * 10 * scale);
    const canvas = document.createElement('canvas');
    canvas.width = columns;
    canvas.height = rows;
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    context.setTransform(scale, 0, 0, scale, 0, 0);
    context.fillStyle = '#000';
    for (const mask of this.masks.slice(first)) {
      context.globalCompositeOperation = mask.ink ? 'source-over' : 'destination-out';
      this.ringPath(context, mask.rings);
      context.fill(mask.rule);
    }
    const alpha = context.getImageData(0, 0, columns, rows).data;
    const wide = columns + 2;
    const values = new Float32Array(wide * (rows + 2));
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) values[(row + 1) * wide + column + 1] = alpha[(row * columns + column) * 4 + 3] / 255;
    }
    return outlines(values, wide, rows + 2, 0.4).map((ring) => {
      const commands: Command[] = ring.map(([gridX, gridY], index) => ({
        command: index ? 'L' : 'M',
        at: [Math.round((gridX - 0.5) / scale), Math.round((gridY - 0.5) / scale)],
      }));
      commands.push({ command: 'Z', at: [] });
      return `<path d="${pathData([{ commands, left: 0, top: 0, right: 0, bottom: 0 }])}"/>`;
    });
  }

  stroke(): void {
    if (this.laser) {
      if (!visible(this.state.strokeStyle)) return;
      if (paperLike(this.state.strokeStyle, this.laser.paper) || isWash(this.state.strokeStyle, this.state.lineWidth)) return;
      const dash = this.state.lineDash.length ? ` stroke-dasharray="${this.state.lineDash.map((segment) => rounded(segment * this.zoom())).join(' ')}"` : '';
      const attributes = `fill="none" stroke="#000000" stroke-width="${LASER_LINE}" stroke-linecap="round" stroke-linejoin="round"${dash}`;
      const order = this.order++;
      const reach = this.state.lineWidth * this.zoom() * 5;
      for (const points of this.laserLines()) this.runs.push({ points, attributes, order, reach });
      return;
    }
    if (!visible(this.state.strokeStyle)) return;
    const pieces = this.onFrame(this.state.lineWidth * this.zoom());
    if (!pieces.length) return;
    this.emit(this.strokeAttributes(), `<path d="${pathData(pieces)}"/>`);
  }

  fillRect(left: number, top: number, width: number, height: number): void {
    if (this.laser) {
      if (!visible(this.state.fillStyle) || !this.covers(this.state.fillStyle)) return;
      const [scaleX, skewY, skewX, scaleY, translateX, translateY] = this.state.matrix;
      const place = (pointX: number, pointY: number) => [
        (scaleX * pointX + skewX * pointY + translateX) * 10,
        (skewY * pointX + scaleY * pointY + translateY) * 10,
      ];
      this.addMask(
        [[...place(left, top), ...place(left + width, top), ...place(left + width, top + height), ...place(left, top + height)]],
        'nonzero',
        isInk(this.state.fillStyle, this.laser),
      );
      return;
    }
    if (!visible(this.state.fillStyle)) return;
    const saved = this.pieces;
    this.pieces = [];
    this.rect(left, top, width, height);
    this.fill();
    this.pieces = saved;
  }

  private text(text: string, textX: number, textY: number, paint: string): void {
    const state = this.state;
    const family = state.font.match(/"([^"]+)"/)?.[1];
    if (family) this.families.add(family);
    for (const character of text) this.characters.add(character.codePointAt(0)!);
    const [scaleX, skewY, skewX, scaleY, translateX, translateY] = state.matrix;
    const font = state.font.replace(/"/g, "'");
    const spacing = parseFloat(state.letterSpacing) ? ` letter-spacing="${escape(state.letterSpacing)}"` : '';
    this.emit(
      '',
      `<text transform="matrix(${[scaleX, skewY, skewX, scaleY, translateX, translateY].map(rounded).join(' ')})" x="${rounded(textX)}" y="${rounded(textY)}" ` +
        `style="font: ${escape(font)}; white-space: pre" text-anchor="${ANCHORS[state.textAlign] ?? 'start'}" ` +
        `dominant-baseline="${BASELINES[state.textBaseline] ?? 'alphabetic'}"${spacing} ${paint}>${escape(text)}</text>`,
    );
  }

  private outline(text: string, textX: number, textY: number): string {
    const state = this.state;
    const canvas = (this.outliner ??= document.createElement('canvas'));
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const setup = () => {
      context.font = state.font;
      if ('letterSpacing' in context) context.letterSpacing = state.letterSpacing;
      context.textAlign = state.textAlign;
      context.textBaseline = state.textBaseline;
    };
    setup();
    const metrics = context.measureText(text);
    const left = metrics.actualBoundingBoxLeft;
    const ascent = metrics.actualBoundingBoxAscent;
    const padding = 3;
    const width = Math.ceil((left + metrics.actualBoundingBoxRight) * TEXT_SCALE) + padding * 2;
    const height = Math.ceil((ascent + metrics.actualBoundingBoxDescent) * TEXT_SCALE) + padding * 2;
    if (width < 4 || height < 4 || width * height > 6e6) return '';
    canvas.width = width;
    canvas.height = height;
    setup();
    context.setTransform(TEXT_SCALE, 0, 0, TEXT_SCALE, padding + left * TEXT_SCALE, padding + ascent * TEXT_SCALE);
    context.fillStyle = '#000';
    context.fillText(text, 0, 0);
    const alpha = context.getImageData(0, 0, width, height).data;
    const columns = width + 2;
    const values = new Float32Array(columns * (height + 2));
    for (let row = 0; row < height; row++) {
      for (let column = 0; column < width; column++) values[(row + 1) * columns + column + 1] = alpha[(row * width + column) * 4 + 3] / 256;
    }
    const [scaleX, skewY, skewX, scaleY, translateX, translateY] = state.matrix;
    const halo = 1.5;
    const corner = (offsetX: number, offsetY: number) => {
      const pointX = textX + offsetX;
      const pointY = textY + offsetY;
      return [(scaleX * pointX + skewX * pointY + translateX) * 10, (skewY * pointX + scaleY * pointY + translateY) * 10];
    };
    const [boxLeft, boxRight, boxTop, boxBottom] = [-left - halo, metrics.actualBoundingBoxRight + halo, -ascent - halo, metrics.actualBoundingBoxDescent + halo];
    this.addMask([[...corner(boxLeft, boxTop), ...corner(boxRight, boxTop), ...corner(boxRight, boxBottom), ...corner(boxLeft, boxBottom)]]);
    return outlines(values, columns, height + 2, 0.4)
      .map((ring) =>
        ring
          .map(([gridX, gridY], index) => {
            const pointX = textX + (gridX - padding - left * TEXT_SCALE) / TEXT_SCALE;
            const pointY = textY + (gridY - padding - ascent * TEXT_SCALE) / TEXT_SCALE;
            return `${index ? 'L' : 'M'}${rounded(scaleX * pointX + skewX * pointY + translateX)} ${rounded(skewY * pointX + scaleY * pointY + translateY)}`;
          })
          .join('') + 'Z',
      )
      .join('');
  }

  fillText(text: string, textX: number, textY: number): void {
    if (!visible(this.state.fillStyle)) return;
    if (this.laser) {
      if (paperLike(this.state.fillStyle, this.laser.paper) || !text.trim()) return;
      const path = this.outline(text, textX, textY);
      if (path) this.textParts.push(`<path d="${path}"/>`);
      return;
    }
    this.text(text, textX, textY, `fill="${escape(this.state.fillStyle)}"`);
  }

  strokeText(text: string, textX: number, textY: number): void {
    if (this.laser || !visible(this.state.strokeStyle)) return;
    const state = this.state;
    this.text(
      text,
      textX,
      textY,
      `fill="none" stroke="${escape(state.strokeStyle)}" stroke-width="${rounded(state.lineWidth)}" stroke-linejoin="${state.lineJoin}"`,
    );
  }

  measureText(text: string): TextMetrics {
    this.measurer.font = this.state.font;
    if ('letterSpacing' in this.measurer) this.measurer.letterSpacing = this.state.letterSpacing;
    return this.measurer.measureText(text);
  }
}

function inRange(range: string, characters: Set<number>): boolean {
  return range.split(',').some((part) => {
    const [from, to = from] = part.trim().replace(/^U\+/i, '').split('-');
    const low = parseInt(from.replace(/\?/g, '0'), 16);
    const high = parseInt(to.replace(/\?/g, 'F'), 16);
    for (const code of characters) if (code >= low && code <= high) return true;
    return false;
  });
}

async function toDataUrl(url: string): Promise<string> {
  const blob = await (await fetch(url)).blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function embeddedFonts(families: Set<string>, characters: Set<number>): Promise<string> {
  const links = [...document.querySelectorAll<HTMLLinkElement>('link[href*="fonts.googleapis.com/css2"]:not([data-preview])')];
  if (!links.length || !characters.size) return '';
  try {
    const sheets = await Promise.all(links.map(async (link) => (await fetch(link.href)).text()));
    const faces = sheets.join('\n').match(/@font-face\s*{[^}]*}/g) ?? [];
    const wanted = faces.filter((face) => {
      const family = face.match(/font-family:\s*'([^']+)'/)?.[1] ?? '';
      const range = face.match(/unicode-range:\s*([^;]+);/)?.[1];
      return families.has(family) && (!range || inRange(range, characters));
    });
    const embedded = await Promise.all(
      wanted.map(async (face) => {
        const url = face.match(/url\(([^)]+)\)/)?.[1];
        return url ? face.replace(url, await toDataUrl(url)) : face;
      }),
    );
    return embedded.join('\n');
  } catch {
    return links.map((link) => `@import url('${link.href}');`).join('\n');
  }
}

export type SvgCanvas = {
  canvas: HTMLCanvasElement;
  toSvg: (size: { width: string; height: string }) => Promise<string>;
};

export function svgCanvas(laser: (Laser & { trim: number }) | null = null): SvgCanvas {
  const target = { width: 0, height: 0, getContext: () => context };
  const context = new SvgContext(() => [target.width, target.height], laser);
  return {
    canvas: target as unknown as HTMLCanvasElement,
    toSvg: async ({ width, height }) => {
      context.finish();
      if (laser) {
        const trim = laser.trim;
        return [
          `<?xml version="1.0" encoding="UTF-8"?>`,
          `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${target.width} ${target.height}">`,
          `<g id="engrave-lines">`,
          ...context.laserPaths(),
          `</g>`,
          `<g id="engrave-solid" fill="none" stroke="#0000ff" stroke-width="${LASER_LINE}">`,
          ...context.solidPaths(),
          `</g>`,
          `<g id="engrave-text" fill="none" stroke="#0000ff" stroke-width="${LASER_LINE}">`,
          ...context.textParts,
          `</g>`,
          `<g id="cut" fill="none" stroke="#ff0000" stroke-width="${LASER_LINE}">`,
          `<rect x="${rounded(trim)}" y="${rounded(trim)}" width="${rounded(target.width - trim * 2)}" height="${rounded(target.height - trim * 2)}"/>`,
          `</g>`,
          `</svg>`,
        ].join('\n');
      }
      const fonts = await embeddedFonts(context.families, context.characters);
      return [
        `<?xml version="1.0" encoding="UTF-8"?>`,
        `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${target.width} ${target.height}">`,
        fonts ? `<style><![CDATA[${fonts}]]></style>` : '',
        `<clipPath id="frame"><rect width="${target.width}" height="${target.height}"/></clipPath>`,
        `<g clip-path="url(#frame)">`,
        ...context.parts.filter(Boolean),
        `</g>`,
        `</svg>`,
      ].join('\n');
    },
  };
}
