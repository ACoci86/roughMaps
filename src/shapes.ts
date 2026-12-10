type Point = [number, number];
type Line = { points: Point[]; closed: boolean; key?: number };

export function ringArea(points: Point[]): number {
  let sum = 0;
  for (let index = 0; index < points.length; index++) {
    const [currentX, currentY] = points[index];
    const [nextX, nextY] = points[(index + 1) % points.length];
    sum += currentX * nextY - nextX * currentY;
  }
  return Math.abs(sum) / 2;
}

export function lineLength(points: Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index++) total += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  return total;
}

export function insideRing([pointX, pointY]: Point, ring: Point[]): boolean {
  let hit = false;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const [currentX, currentY] = ring[current];
    const [previousX, previousY] = ring[previous];
    if (currentY > pointY !== previousY > pointY && pointX < ((previousX - currentX) * (pointY - currentY)) / (previousY - currentY) + currentX) hit = !hit;
  }
  return hit;
}

export function insideShape(point: Point, shape: Line[]): boolean {
  let hit = false;
  for (const { points } of shape) if (insideRing(point, points)) hit = !hit;
  return hit;
}

function distanceToSegment([pointX, pointY]: Point, [startX, startY]: Point, [endX, endY]: Point): number {
  const deltaX = endX - startX;
  const deltaY = endY - startY;
  const lengthSquared = deltaX * deltaX + deltaY * deltaY;
  const along = lengthSquared ? Math.max(0, Math.min(1, ((pointX - startX) * deltaX + (pointY - startY) * deltaY) / lengthSquared)) : 0;
  return Math.hypot(pointX - (startX + along * deltaX), pointY - (startY + along * deltaY));
}

function simplifyPoints(points: Point[], tolerance: number): Point[] {
  if (points.length < 4) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [first, last] = stack.pop()!;
    let worst = 0;
    let index = -1;
    for (let pointIndex = first + 1; pointIndex < last; pointIndex++) {
      const distance = distanceToSegment(points[pointIndex], points[first], points[last]);
      if (distance > worst) {
        worst = distance;
        index = pointIndex;
      }
    }
    if (index >= 0 && worst > tolerance) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

export function simplifyShape(shape: Line[], tolerance: number): Line[] {
  return shape
    .map((line) => {
      const points = simplifyPoints(line.points, tolerance);
      return { ...line, points: line.closed && points.length < 4 ? line.points : points };
    })
    .filter((line) => line.points.length > 1);
}

export function mainAngle(shape: Line[]): number {
  let count = 0;
  let meanX = 0;
  let meanY = 0;
  for (const { points } of shape) {
    for (const [pointX, pointY] of points) {
      meanX += pointX;
      meanY += pointY;
      count++;
    }
  }
  if (count < 3) return 0;
  meanX /= count;
  meanY /= count;
  let spreadX = 0;
  let spreadY = 0;
  let spreadXY = 0;
  for (const { points } of shape) {
    for (const [pointX, pointY] of points) {
      spreadX += (pointX - meanX) ** 2;
      spreadY += (pointY - meanY) ** 2;
      spreadXY += (pointX - meanX) * (pointY - meanY);
    }
  }
  return (0.5 * Math.atan2(2 * spreadXY, spreadX - spreadY) * 180) / Math.PI;
}

function signedArea(points: Point[]): number {
  let sum = 0;
  for (let index = 0; index < points.length; index++) {
    const [currentX, currentY] = points[index];
    const [nextX, nextY] = points[(index + 1) % points.length];
    sum += currentX * nextY - nextX * currentY;
  }
  return sum / 2;
}

export function splitPieces(shape: Line[]): Line[][] {
  if (shape.length < 2 || !shape.every((line) => line.closed)) return [shape];
  const outer = Math.sign(signedArea(shape[0].points));
  const pieces: Line[][] = [];
  for (const ring of shape) {
    if (!pieces.length || Math.sign(signedArea(ring.points)) === outer) pieces.push([ring]);
    else pieces[pieces.length - 1].push(ring);
  }
  return pieces;
}

export function hatchAngle(direction: number): number {
  return -direction - 90;
}
