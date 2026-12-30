type Stroke = [number, number][];
type Accent = { below?: boolean; strokes: Stroke[] };

const ACCENTED = /[\u00c0-\u024f\u1e00-\u1eff]/g;
const BORROWED = /[ßæøðþłđıœÆØÐÞŁĐŒ]/g;
const TALL = /[bdfhklt]/;
const LOW_TOP = -0.13;
const TALL_TOP = -0.31;
const BOTTOM = 0.27;
const THIN_PEN = 0.065;
const BOLD_PEN = 0.105;

const RING: Stroke = Array.from({ length: 9 }, (_, step) => {
  const turn = (step / 8) * Math.PI * 2;
  return [Math.cos(turn) * 0.055, -0.12 + Math.sin(turn) * 0.055];
});

const ACCENTS: Record<string, Accent> = {
  '\u0300': { strokes: [[[-0.07, -0.18], [0.05, -0.05]]] },
  '\u0301': { strokes: [[[-0.04, -0.05], [0.08, -0.18]]] },
  '\u0302': { strokes: [[[-0.1, -0.05], [0, -0.17], [0.1, -0.06]]] },
  '\u0303': { strokes: [[[-0.13, -0.06], [-0.08, -0.13], [0, -0.1], [0.07, -0.07], [0.13, -0.14]]] },
  '\u0304': { strokes: [[[-0.11, -0.09], [0.11, -0.1]]] },
  '\u0306': { strokes: [[[-0.1, -0.17], [-0.05, -0.08], [0.04, -0.08], [0.1, -0.17]]] },
  '\u0307': { strokes: [[[0, -0.1], [0.005, -0.11]]] },
  '\u0308': { strokes: [[[-0.09, -0.09], [-0.085, -0.1]], [[0.085, -0.1], [0.09, -0.11]]] },
  '\u030a': { strokes: [RING] },
  '\u030b': { strokes: [[[-0.09, -0.05], [-0.02, -0.17]], [[0.04, -0.05], [0.11, -0.17]]] },
  '\u030c': { strokes: [[[-0.1, -0.17], [0, -0.06], [0.1, -0.17]]] },
  '\u0326': { below: true, strokes: [[[0.02, 0.07], [-0.02, 0.15]]] },
  '\u0327': { below: true, strokes: [[[0, 0], [0.04, 0.06], [0, 0.13], [-0.07, 0.11]]] },
  '\u0328': { below: true, strokes: [[[0.1, -0.02], [0.05, 0.06], [0.08, 0.12], [0.14, 0.1]]] },
};

function parts(character: string): [letter: string, accent: string] | null {
  const [letter, accent, more] = [...character.normalize('NFD')];
  return !more && /[A-Za-z]/.test(letter) && letter !== 'j' && ACCENTS[accent] ? [letter, accent] : null;
}

export function canDrawAccents(text: string): boolean {
  return (text.replace(BORROWED, '').match(ACCENTED) ?? []).every((character) => parts(character) !== null);
}

export function borrowedLetters(text: string): string[] {
  return text.match(BORROWED) ?? [];
}

export function withoutAccents(text: string): string {
  return text.replace(ACCENTED, (character) => parts(character)?.[0] ?? character);
}

export function hasAccent(character: string): boolean {
  return withoutAccents(character) !== character;
}

export function drawAccent(context: CanvasRenderingContext2D, character: string, size: number, bold: boolean, halo: number): void {
  const found = parts(character);
  if (!found) return;
  const [letter, accent] = found;
  const { below, strokes } = ACCENTS[accent];
  const top = /[A-Z]/.test(letter) || TALL.test(letter) ? TALL_TOP : LOW_TOP;
  const from = (below ? BOTTOM : top) * size;
  context.lineCap = 'round';
  context.lineWidth = (bold ? BOLD_PEN : THIN_PEN) * size + halo;
  context.beginPath();
  if (letter === 'i' && !below) {
    context.moveTo(0.015 * size, (LOW_TOP + 0.04) * size);
    context.lineTo(-0.02 * size, (BOTTOM - 0.05) * size);
  }
  for (const stroke of strokes) {
    stroke.forEach(([x, y], index) => (index ? context.lineTo(x * size, from + y * size) : context.moveTo(x * size, from + y * size)));
  }
  context.stroke();
}

export function accentHidesLetter(character: string): boolean {
  const found = parts(character);
  return found !== null && found[0] === 'i' && !ACCENTS[found[1]].below;
}
