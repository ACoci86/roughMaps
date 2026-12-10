type Sketch = { w: number; h: number; d: number[] };

const PAPER = '#f4ecd8';
const INK = '#1f2a44';
const DRAW_TIME = 3200;
const DONE = '43.6960° N, 7.2760° E · Nice · Paper cut-outs';

const easel = document.querySelector<HTMLElement>('#easel')!;
const canvas = document.querySelector<HTMLCanvasElement>('#pen')!;
const penStatus = document.querySelector<HTMLElement>('#pen-status')!;
const again = document.querySelector<HTMLButtonElement>('#pen-again')!;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let drawing = 0;

type Strokes = { points: Float32Array[]; lengths: Float32Array[]; total: number };

function decoded({ d: encoded }: Sketch): Strokes {
  const points: Float32Array[] = [];
  const lengths: Float32Array[] = [];
  let total = 0;
  for (let cursor = 0; cursor < encoded.length; ) {
    const count = encoded[cursor++];
    const stroke = new Float32Array(count * 2);
    const reach = new Float32Array(count);
    let pointX = 0;
    let pointY = 0;
    for (let pointIndex = 0; pointIndex < count; pointIndex++) {
      pointX = pointIndex ? pointX + encoded[cursor++] : encoded[cursor++];
      pointY = pointIndex ? pointY + encoded[cursor++] : encoded[cursor++];
      stroke[pointIndex * 2] = pointX / 10;
      stroke[pointIndex * 2 + 1] = pointY / 10;
      if (pointIndex) total += Math.hypot(stroke[pointIndex * 2] - stroke[pointIndex * 2 - 2], stroke[pointIndex * 2 + 1] - stroke[pointIndex * 2 - 1]);
      reach[pointIndex] = total;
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

const eased = (progress: number) => (progress < 0.5 ? 2 * progress * progress : 1 - (2 - 2 * progress) ** 2 / 2) * 0.35 + progress * 0.65;

function draw(sketch: Sketch, { points, lengths, total }: Strokes): void {
  const run = ++drawing;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(canvas.clientWidth * ratio);
  canvas.height = Math.round(canvas.clientHeight * ratio);
  const context = canvas.getContext('2d')!;
  const scale = canvas.width / sketch.w;
  context.fillStyle = PAPER;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.strokeStyle = INK;
  context.lineWidth = 0.75;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  easel.classList.remove('inked');
  penStatus.textContent = 'Sketching Nice...';
  again.hidden = true;
  let started = 0;
  let strokeIndex = 0;
  let pointIndex = 1;
  let penX = points[0][0];
  let penY = points[0][1];
  const step = (now: number) => {
    if (run !== drawing) return;
    started ||= now;
    const progress = Math.min(1, (now - started) / DRAW_TIME);
    const reach = progress < 1 ? eased(progress) * total : Infinity;
    context.beginPath();
    while (strokeIndex < points.length) {
      const stroke = points[strokeIndex];
      const ends = lengths[strokeIndex];
      context.moveTo(penX, penY);
      for (; pointIndex < ends.length && ends[pointIndex] <= reach; pointIndex++) {
        penX = stroke[pointIndex * 2];
        penY = stroke[pointIndex * 2 + 1];
        context.lineTo(penX, penY);
      }
      if (pointIndex < ends.length) {
        const from = ends[pointIndex - 1];
        if (reach > from) {
          const share = (reach - from) / (ends[pointIndex] - from);
          penX = stroke[pointIndex * 2 - 2] + (stroke[pointIndex * 2] - stroke[pointIndex * 2 - 2]) * share;
          penY = stroke[pointIndex * 2 - 1] + (stroke[pointIndex * 2 + 1] - stroke[pointIndex * 2 - 1]) * share;
          context.lineTo(penX, penY);
        }
        break;
      }
      if (++strokeIndex < points.length) {
        pointIndex = 1;
        penX = points[strokeIndex][0];
        penY = points[strokeIndex][1];
      }
    }
    context.stroke();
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
for (const original of calm ? [] : [...originals, ...originals]) {
  const copy = original.cloneNode(true) as HTMLElement;
  copy.setAttribute('aria-hidden', 'true');
  copy.inert = true;
  strip.append(copy);
}
const loopWidth = () => (strip.children[originals.length] as HTMLElement).offsetLeft - originals[0].offsetLeft;
let held: { startX: number; left: number } | null = null;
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
  const elapsed = Math.min(64, now - (last || now));
  last = now;
  if (held || now < restUntil) {
    const wrapped = wrap(strip.scrollLeft);
    if (wrapped !== strip.scrollLeft) {
      if (held) held.left += wrapped - strip.scrollLeft;
      strip.scrollLeft = wrapped;
    }
    position = strip.scrollLeft;
  } else if (onScreen && !document.hidden) {
    position = wrap(position + (STRIP_SPEED * elapsed) / 1000);
    strip.scrollLeft = position;
  }
  requestAnimationFrame(roll);
}

strip.addEventListener('pointerdown', (event) => {
  rest();
  if (event.pointerType !== 'mouse') return;
  held = { startX: event.clientX, left: strip.scrollLeft };
  strip.classList.add('held');
});
window.addEventListener('pointermove', (event) => {
  if (!held) return;
  strip.scrollLeft = held.left - (event.clientX - held.startX);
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
