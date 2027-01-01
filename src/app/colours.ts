const COLOURS = [
  ['Yellow', '#f2b134'],
  ['Red', '#e4572e'],
  ['Green', '#5fae6e'],
  ['Blue', '#4a7fd4'],
  ['Pink', '#c75fb0'],
];

export function colourDots(input: HTMLInputElement): () => void {
  const dots = COLOURS.map(([name, colour]) => {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'dot';
    dot.title = name;
    dot.setAttribute('aria-label', name);
    dot.style.background = colour;
    dot.addEventListener('click', () => {
      input.value = colour;
      input.dispatchEvent(new Event('input'));
    });
    input.before(dot);
    return dot;
  });
  const show = () => {
    dots.forEach((dot, index) => dot.setAttribute('aria-pressed', String(COLOURS[index][1] === input.value)));
    input.classList.toggle('chosen', COLOURS.every(([, colour]) => colour !== input.value));
  };
  input.addEventListener('input', show);
  show();
  return show;
}
