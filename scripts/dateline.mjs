import { union } from 'polyclip-ts';

const EDGE = 179.995;

const longitudes = (shapes) => shapes.flatMap((rings) => rings[0].map(([x]) => x));
const open = (ring) => ring.slice(0, ring.length - Number(ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1]));
const flat = (ring) => open(ring).filter(([x, y], i, all) => {
  const [before, after] = [all.at(i - 1), all[(i + 1) % all.length]];
  return !(x === 180 && before[0] === 180 && after[0] === 180 && (y - before[1]) * (after[1] - y) > 0);
});

export function acrossDateLine(shapes, always = false) {
  const all = longitudes(shapes);
  const poles = shapes.some((rings) => Math.max(...longitudes([rings])) > EDGE && Math.min(...longitudes([rings])) < -EDGE);
  if (poles || (!always && (!all.some((x) => x > EDGE) || !all.some((x) => x < -EDGE)))) return shapes;
  const moved = shapes.map((rings) => (rings[0][0][0] < 0 ? rings.map((ring) => ring.map(([x, y]) => [Math.round((x + 360) * 1000) / 1000, y])) : rings));
  const cut = (rings) => rings[0].some(([x]) => Math.abs(x - 180) < 180 - EDGE);
  const snapped = moved.filter(cut).map((rings) => rings.map((ring) => ring.map(([x, y]) => [Math.abs(x - 180) < 180 - EDGE ? 180 : x, y])));
  if (!snapped.length) return moved;
  const joined = union(...snapped.map((rings) => [rings]));
  return [...moved.filter((rings) => !cut(rings)), ...joined.map((rings) => rings.map((ring) => ((kept) => [...kept, kept[0]])(flat(ring))))];
}
