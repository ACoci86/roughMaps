import { union } from 'polyclip-ts';

const SIMFEROPOL = [34.1, 44.95];
const SMALLEST_HOLE = 0.001;

const inside = ([x, y], ring) =>
  ring.reduce((odd, [ax, ay], i) => {
    const [bx, by] = ring.at(i - 1);
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !odd : odd;
  }, false);
const area = (ring) => Math.abs(ring.reduce((sum, [x, y], i) => sum + ring.at(i - 1)[0] * y - x * ring.at(i - 1)[1], 0)) / 2;

export function giveCrimea(russia, ukraine) {
  const crimea = russia.find((rings) => inside(SIMFEROPOL, rings[0]));
  if (!crimea) return [russia, ukraine];
  const joined = union([crimea], ...ukraine.map((rings) => [rings]));
  return [russia.filter((rings) => rings !== crimea), joined.map((rings) => rings.filter((ring, i) => !i || area(ring) > SMALLEST_HOLE))];
}
