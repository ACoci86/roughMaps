type Sketch = { w: number; h: number; d: number[] };

const PAPER = '#f4ecd8';
const INK = '#1f2a44';
const DRAW_MS = 3200;
const DONE = '43.6960° N, 7.2760° E · Nice · Paper cut-outs';

const easel = document.querySelector<HTMLElement>('#easel')!;
const canvas = document.querySelector<HTMLCanvasElement>('#pen')!;
const penStatus = document.querySelector<HTMLElement>('#pen-status')!;
const again = document.querySelector<HTMLButtonElement>('#pen-again')!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let drawing = 0;

type Strokes = { points: Float32Array[]; lengths: Float32Array[]; total: number };

function decoded({ d }: Sketch): Strokes {
  const points: Float32Array[] = [];
  const lengths: Float32Array[] = [];
  let total = 0;
  for (let i = 0; i < d.length; ) {
    const count = d[i++];
    const stroke = new Float32Array(count * 2);
    const reach = new Float32Array(count);
    let x = 0;
    let y = 0;
    for (let k = 0; k < count; k++) {
      x = k ? x + d[i++] : d[i++];
      y = k ? y + d[i++] : d[i++];
      stroke[k * 2] = x / 10;
      stroke[k * 2 + 1] = y / 10;
      if (k) total += Math.hypot(stroke[k * 2] - stroke[k * 2 - 2], stroke[k * 2 + 1] - stroke[k * 2 - 1]);
      reach[k] = total;
    }
    points.push(stroke);
    lengths.push(reach);
  }
  return { points, lengths, total };
}

function finish(): void {
  easel.classList.add('inked');
  penStatus.textContent = DONE;
  again.hidden = calm;
}

const eased = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2) * 0.35 + t * 0.65;

function draw(sketch: Sketch, { points, lengths, total }: Strokes): void {
  const run = ++drawing;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);
  const ctx = canvas.getContext('2d')!;
  const scale = canvas.width / sketch.w;
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.75;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  easel.classList.remove('inked');
  penStatus.textContent = 'Sketching Nice...';
  again.hidden = true;
  let started = 0;
  let at = 0;
  let point = 1;
  let penX = points[0][0];
  let penY = points[0][1];
  const step = (now: number) => {
    if (run !== drawing) return;
    started ||= now;
    const progress = Math.min(1, (now - started) / DRAW_MS);
    const reach = progress < 1 ? eased(progress) * total : Infinity;
    ctx.beginPath();
    while (at < points.length) {
      const stroke = points[at];
      const ends = lengths[at];
      ctx.moveTo(penX, penY);
      for (; point < ends.length && ends[point] <= reach; point++) {
        penX = stroke[point * 2];
        penY = stroke[point * 2 + 1];
        ctx.lineTo(penX, penY);
      }
      if (point < ends.length) {
        const from = ends[point - 1];
        if (reach > from) {
          const share = (reach - from) / (ends[point] - from);
          penX = stroke[point * 2 - 2] + (stroke[point * 2] - stroke[point * 2 - 2]) * share;
          penY = stroke[point * 2 - 1] + (stroke[point * 2 + 1] - stroke[point * 2 - 1]) * share;
          ctx.lineTo(penX, penY);
        }
        break;
      }
      if (++at < points.length) {
        point = 1;
        penX = points[at][0];
        penY = points[at][1];
      }
    }
    ctx.stroke();
    if (progress < 1) requestAnimationFrame(step);
    else finish();
  };
  requestAnimationFrame(step);
}

async function sketchHero(): Promise<void> {
  if (calm) return finish();
  try {
    const sketch: Sketch = await (await fetch('/landing/hero-strokes.json')).json();
    const strokes = decoded(sketch);
    again.addEventListener('click', () => draw(sketch, strokes));
    const shown = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        shown.disconnect();
        draw(sketch, strokes);
      },
      { threshold: 0.3 },
    );
    shown.observe(easel);
  } catch {
    finish();
  }
}

const stage = document.querySelector<HTMLElement>('#stage')!;
const stageName = document.querySelector<HTMLElement>('#stage-name')!;
const cards = [...document.querySelectorAll<HTMLButtonElement>('#look-cards button')];
const lookPicture = (card: HTMLButtonElement) => `/landing/look-${card.dataset.look}.webp`;
let choosing = 0;

for (const card of cards) {
  card.addEventListener('pointerenter', () => (new Image().src = lookPicture(card)), { once: true });
  card.addEventListener('click', async () => {
    if (card.getAttribute('aria-pressed') === 'true') return;
    const run = ++choosing;
    const label = card.querySelector('span')!.textContent!.trim();
    for (const other of cards) other.setAttribute('aria-pressed', String(other === card));
    stageName.textContent = label;
    const front = stage.querySelector<HTMLImageElement>('img.shown')!;
    const back = stage.querySelector<HTMLImageElement>('img:not(.shown)')!;
    back.src = lookPicture(card);
    back.alt = `Stockholm's old town drawn in the ${label} look, with a heart pin that says we met here`;
    await back.decode().catch(() => {});
    if (run !== choosing) return;
    back.classList.add('shown');
    front.classList.remove('shown');
    front.alt = '';
  });
}

const STRIP_SPEED = 32;
const STRIP_REST = 2500;
const strip = document.querySelector<HTMLElement>('#strip')!;
const originals = [...strip.children] as HTMLElement[];
for (const item of calm ? [] : [...originals, ...originals]) {
  const copy = item.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  strip.append(copy);
}
const loopWidth = () => (strip.children[originals.length] as HTMLElement).offsetLeft - originals[0].offsetLeft;
let held: { x: number; left: number } | null = null;
let restUntil = 0;
let onScreen = false;
let position = 0;
let last = 0;

const rest = () => (restUntil = performance.now() + STRIP_REST);

function wrap(value: number): number {
  const width = loopWidth();
  if (width <= 0) return value;
  if (value >= width * 2) return value - width;
  if (value < width) return value + width;
  return value;
}

function roll(now: number): void {
  const step = Math.min(64, now - (last || now));
  last = now;
  if (held || now < restUntil) {
    const wrapped = wrap(strip.scrollLeft);
    if (wrapped !== strip.scrollLeft) {
      if (held) held.left += wrapped - strip.scrollLeft;
      strip.scrollLeft = wrapped;
    }
    position = strip.scrollLeft;
  } else if (onScreen && !document.hidden) {
    position = wrap(position + (STRIP_SPEED * step) / 1000);
    strip.scrollLeft = position;
  }
  requestAnimationFrame(roll);
}

strip.addEventListener('pointerdown', (event) => {
  rest();
  if (event.pointerType !== 'mouse') return;
  held = { x: event.clientX, left: strip.scrollLeft };
  strip.classList.add('held');
});
window.addEventListener('pointermove', (event) => {
  if (!held) return;
  strip.scrollLeft = held.left - (event.clientX - held.x);
  rest();
});
window.addEventListener('pointerup', () => {
  if (!held) return;
  held = null;
  strip.classList.remove('held');
  rest();
});
strip.addEventListener('wheel', rest, { passive: true });
strip.addEventListener('touchstart', rest, { passive: true });
strip.addEventListener('touchmove', rest, { passive: true });
strip.addEventListener('touchend', rest, { passive: true });
strip.addEventListener('focusin', rest);

new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting)).observe(strip);
if (!calm) {
  strip.scrollLeft = position = loopWidth();
  requestAnimationFrame(roll);
}

sketchHero();
