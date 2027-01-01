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

export function outerHull(points: Point[]): Point[] {
  const sorted = [...points].sort((first, second) => first[0] - second[0] || first[1] - second[1]);
  const half = (list: Point[]): Point[] => {
    const kept: Point[] = [];
    for (const point of list) {
      while (kept.length > 1) {
        const [[fromX, fromY], [toX, toY]] = [kept[kept.length - 2], kept[kept.length - 1]];
        if ((toX - fromX) * (point[1] - fromY) - (toY - fromY) * (point[0] - fromX) > 0) break;
        kept.pop();
      }
      kept.push(point);
    }
    return kept.slice(0, -1);
  };
  return [...half(sorted), ...half(sorted.reverse())];
}

export function lineDistance([pointX, pointY]: Point, points: Point[]): number {
  let least = Infinity;
  for (let index = 1; index < points.length; index++) {
    const [fromX, fromY] = points[index - 1];
    const [alongX, alongY] = [points[index][0] - fromX, points[index][1] - fromY];
    const place = Math.min(1, Math.max(0, ((pointX - fromX) * alongX + (pointY - fromY) * alongY) / (alongX ** 2 + alongY ** 2 || 1)));
    least = Math.min(least, Math.hypot(pointX - fromX - alongX * place, pointY - fromY - alongY * place));
  }
  return least;
}

export function lineLength(points: Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index++) total += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  return total;
}

type Spot = { x: number; y: number; alongX: number; alongY: number };

export function spaced(points: Point[], gap: number): Spot[] {
  const spots: Spot[] = [];
  let left = gap / 2;
  for (let pointIndex = 1; pointIndex < points.length; pointIndex++) {
    const [startX, startY] = points[pointIndex - 1];
    const [endX, endY] = points[pointIndex];
    const span = Math.hypot(endX - startX, endY - startY);
    if (!span) continue;
    const [alongX, alongY] = [(endX - startX) / span, (endY - startY) / span];
    let at = left;
    while (at <= span) {
      spots.push({ x: startX + alongX * at, y: startY + alongY * at, alongX, alongY });
      at += gap;
    }
    left = at - span;
  }
  return spots;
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

type Bounds = [left: number, top: number, right: number, bottom: number];

export function boundsOf(points: Point[]): Bounds {
  const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }
  return bounds;
}

function edgesNear([left, top, right, bottom]: Bounds, shape: Line[]): [Point, Point][] {
  const edges: [Point, Point][] = [];
  for (const { points } of shape) {
    for (let current = 0, previous = points.length - 1; current < points.length; previous = current++) {
      const [start, end] = [points[previous], points[current]];
      if ((start[0] < left && end[0] < left) || (start[0] > right && end[0] > right)) continue;
      if ((start[1] < top && end[1] < top) || (start[1] > bottom && end[1] > bottom)) continue;
      edges.push([start, end]);
    }
  }
  return edges;
}

function crossings([startX, startY]: Point, [endX, endY]: Point, edges: [Point, Point][]): number[] {
  const found: number[] = [];
  for (const [[fromX, fromY], [toX, toY]] of edges) {
    const cross = (endX - startX) * (toY - fromY) - (endY - startY) * (toX - fromX);
    if (!cross) continue;
    const along = ((fromX - startX) * (toY - fromY) - (fromY - startY) * (toX - fromX)) / cross;
    const across = ((fromX - startX) * (endY - startY) - (fromY - startY) * (endX - startX)) / cross;
    if (along > 0 && along < 1 && across >= 0 && across <= 1) found.push(along);
  }
  return found.sort((first, second) => first - second);
}

function cutInside(line: Line, shape: Line[], overlap: number): Line[] {
  const { points } = line;
  const pieces: Point[][] = [];
  let hidden = insideShape(points[0], shape);
  const edges = edgesNear(boundsOf(points), shape);
  if (!edges.length) return hidden ? [] : [line];
  let piece: Point[] = hidden ? [] : [points[0]];
  for (let index = 1; index < points.length; index++) {
    const [start, end] = [points[index - 1], points[index]];
    const span = Math.hypot(end[0] - start[0], end[1] - start[1]);
    if (!span) continue;
    const at = (along: number): Point => [start[0] + (end[0] - start[0]) * along, start[1] + (end[1] - start[1]) * along];
    const cuts = [...crossings(start, end, edges), 1];
    for (let cut = 0; cut + 1 < cuts.length; cut++) {
      const inside = insideShape(at((cuts[cut] + cuts[cut + 1]) / 2), shape);
      if (inside === hidden) continue;
      if (inside) {
        piece.push(at(cuts[cut] + overlap / span));
        pieces.push(piece);
        piece = [];
      } else {
        piece = [at(cuts[cut] - overlap / span)];
      }
      hidden = inside;
    }
    if (!hidden) piece.push(end);
  }
  if (piece.length > 1) pieces.push(piece);
  return pieces.filter((kept) => lineLength(kept) > overlap * 3).map((kept) => ({ ...line, points: kept }));
}

const FINDER_ROW = 8;

export function innerPoints(shape: Line[], most: number): Point[] {
  const { points } = shape[0];
  const stride = Math.max(1, Math.floor(points.length / most));
  const found: Point[] = [];
  for (let index = 1; index < points.length; index += stride) {
    const [[fromX, fromY], [toX, toY]] = [points[index - 1], points[index]];
    const span = Math.hypot(toX - fromX, toY - fromY);
    if (!span) continue;
    const [middleX, middleY] = [(fromX + toX) / 2, (fromY + toY) / 2];
    const inside = [1, -1].map((side): Point => [middleX - ((toY - fromY) / span) * side, middleY + ((toX - fromX) / span) * side]).find((point) => insideShape(point, shape));
    if (inside) found.push(inside);
  }
  return found;
}

export function finder(shapes: Line[][], height: number): (point: Point) => boolean {
  const rows = Math.ceil(height / FINDER_ROW);
  const strips: [Point, Point, number][][] = Array.from({ length: rows }, () => []);
  shapes.forEach((shape, shapeIndex) => {
    for (const { points } of shape) {
      for (let current = 0, previous = points.length - 1; current < points.length; previous = current++) {
        const [start, end] = [points[previous], points[current]];
        const first = Math.max(0, Math.floor(Math.min(start[1], end[1]) / FINDER_ROW));
        const last = Math.min(rows - 1, Math.floor(Math.max(start[1], end[1]) / FINDER_ROW));
        for (let row = first; row <= last; row++) strips[row].push([start, end, shapeIndex]);
      }
    }
  });
  return ([x, y]) => {
    const inside = new Set<number>();
    for (const [start, end, shapeIndex] of strips[Math.floor(y / FINDER_ROW)] ?? []) {
      if (end[1] > y === start[1] > y || x >= ((start[0] - end[0]) * (y - end[1])) / (start[1] - end[1]) + end[0]) continue;
      if (!inside.delete(shapeIndex)) inside.add(shapeIndex);
    }
    return inside.size > 0;
  };
}

export function cutter(shapes: Line[][], overlap: number): (line: Line) => Line[] {
  const areas = shapes.map((shape) => ({ shape, bounds: boundsOf(shape.flatMap((line) => line.points)) }));
  return (line) => {
    const [left, top, right, bottom] = boundsOf(line.points);
    return areas
      .filter(({ bounds }) => bounds[0] <= right && bounds[2] >= left && bounds[1] <= bottom && bounds[3] >= top)
      .reduce((pieces, { shape }) => pieces.flatMap((piece) => cutInside(piece, shape, overlap)), [line]);
  };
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

export function shortStrokes(shape: Line[], stroke: number): Line[] {
  return shape.map((line) => {
    const points: Point[] = [];
    line.points.forEach((point, index) => {
      points.push(point);
      const next = line.points[index + 1] ?? (line.closed ? line.points[0] : point);
      const [stepX, stepY] = [next[0] - point[0], next[1] - point[1]];
      const pieces = Math.round(Math.hypot(stepX, stepY) / stroke);
      for (let piece = 1; piece < pieces; piece++) {
        const along = (piece + 0.25 * Math.sin(piece * 2.4 + index)) / pieces;
        points.push([point[0] + stepX * along, point[1] + stepY * along]);
      }
    });
    return { ...line, points };
  });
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
