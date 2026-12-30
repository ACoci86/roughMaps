import { hash } from '../ink';
import { plantRows, type Plant } from '../planting';
import { lineLength, spaced } from '../shapes';
import type { StyleSpec } from '../styles';
import type { Drawing } from './context';
import { sceneFalls, sceneFences, sceneFerries, sceneFlags, sceneWild, siteSize } from './layers';
import type { Point, Shape } from './scene';
import { colorGap, fade, focusColor, lineInk, mix, vividness } from './settings';

type Box = [number, number, number, number];
type Pen = { stroke: string; width: number; fill?: string; halo?: string };

const TRACK_METRES = 13;
const EARTH_METRES = 40075016.686;
const SHORTEST_CLIFF = 6;
const BORDER_DASH = [13, 6, 2, 6];
const DISPUTED_DASH = [5, 6];
const BORDER_WASH = [15, 10, 5];
const CLEAR_GAP = 100;
const CLEAR_SPRAY = 70;
const FALL_DEPTH = 12;
const LIGHT_PAPER = 130;
const NAME_ROW = 40;
const NAME_GAP = 5;
const RESERVE_WASH = [9, 5];
const RESERVE_DASH = [7, 4];
const MILITARY_DASH = [6, 4];
const FENCE_GAP = 30;
const REGION_DASH = [8, 5, 1.5, 5];
const DRY_SLOPE = -0.06;
const COUNTY_DASH = [1.6, 5];

function nameCover(names: Box[]): (plant: Plant) => boolean {
  const rows = new Map<number, Box[]>();
  for (const box of names) {
    for (let row = Math.floor((box[1] - NAME_GAP) / NAME_ROW); row <= Math.floor((box[3] + NAME_GAP) / NAME_ROW); row++) {
      const list = rows.get(row);
      if (list) list.push(box);
      else rows.set(row, [box]);
    }
  }
  return ({ x, y }) => (rows.get(Math.floor(y / NAME_ROW)) ?? []).some(([left, top, right, bottom]) => x > left - NAME_GAP && x < right + NAME_GAP && y > top - NAME_GAP / 2 && y < bottom + NAME_GAP);
}

function scatter({ scene, context, steps, names }: Drawing, plants: Plant[], pen: Pen, draw: (plant: Plant, size: number) => void): void {
  if (!plants.length) return;
  const size = siteSize(scene);
  steps.push(() => {
    const covered = nameCover(names);
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = pen.stroke;
    context.lineWidth = pen.width * size;
    context.beginPath();
    for (const plant of plants) if (!covered(plant)) draw(plant, size);
    if (pen.fill) {
      context.fillStyle = pen.fill;
      context.fill();
    }
    if (pen.halo) {
      context.strokeStyle = pen.halo;
      context.lineWidth = pen.width * size + 2.4;
      context.stroke();
      context.strokeStyle = pen.stroke;
      context.lineWidth = pen.width * size;
    }
    context.stroke();
    context.restore();
  });
}

export function drawWild(drawing: Drawing): void {
  const { scene, style, context } = drawing;
  const { grass, bushes, stones, crags } = sceneWild(scene);
  const leaf = mix(style.wood.patternColor ?? style.wood.color, style.ink, 0.35);
  const stone = mix(lineInk(style), style.paper, 0.3);
  const ground = style.park.color.startsWith('#') ? style.park.color : undefined;

  scatter(drawing, grass, { stroke: leaf, width: 0.8, halo: ground }, ({ x, y, seed }, size) => {
    const tall = (2.6 + 2 * hash(seed)) * size;
    [-1.7, 0.1, 1.8].forEach((lean, blade) => {
      const bend = (hash(seed + 0.2 + blade * 0.3) - 0.5) * 1.2;
      context.moveTo(x + lean * 0.4 * size, y);
      context.lineTo(x + (lean + bend) * size, y - tall * (blade === 1 ? 1 : 0.7));
    });
  });

  scatter(drawing, bushes, { stroke: leaf, width: 0.9, fill: ground ? mix(ground, leaf, 0.12) : fade(leaf, 0.18), halo: ground }, ({ x, y, seed }, size) => {
    const wide = (2.4 + 1.8 * hash(seed)) * size;
    const tall = wide * (1 + 0.4 * hash(seed + 0.4));
    const lean = (hash(seed + 0.6) - 0.5) * wide * 0.4;
    context.moveTo(x - wide, y);
    context.bezierCurveTo(x - wide * 1.4, y - tall, x - wide * 0.2 + lean, y - tall * 1.3, x + lean, y - tall * 0.65);
    context.bezierCurveTo(x + wide * 0.3 + lean, y - tall * 1.5, x + wide * 1.5, y - tall * 0.8, x + wide, y);
  });

  scatter(drawing, stones, { stroke: stone, width: 0.8 }, ({ x, y, seed }, size) => {
    const reach = (0.7 + 2.1 * hash(seed) ** 2) * size;
    const corners = 4 + Math.floor(hash(seed + 0.8) * 3);
    for (let corner = 0; corner <= corners; corner++) {
      const turn = ((corner % corners) / corners) * Math.PI * 2 + seed;
      const far = reach * (0.75 + 0.5 * hash(seed + (corner % corners) * 1.7));
      const [cornerX, cornerY] = [x + Math.cos(turn) * far, y + Math.sin(turn) * far * 0.8];
      if (corner) context.lineTo(cornerX, cornerY);
      else context.moveTo(cornerX, cornerY);
    }
  });

  scatter(drawing, crags, { stroke: stone, width: 0.9 }, ({ x, y, seed }, size) => {
    const wide = (2.6 + 3 * hash(seed)) * size;
    const tall = (2.4 + 2.6 * hash(seed + 0.2)) * size;
    const top = x + (hash(seed + 0.4) - 0.5) * wide;
    context.moveTo(x - wide, y);
    context.lineTo(top, y - tall);
    context.lineTo(x + wide, y + (hash(seed + 0.6) - 0.5) * 2 * size);
    if (hash(seed + 0.9) < 0.3) return;
    context.moveTo(top + wide * 0.15, y - tall * 0.5);
    context.lineTo(top + wide * 0.3, y - tall * 0.05);
  });
}

export function drawFlags({ scene, style, context, steps }: Drawing): void {
  const flags = style.trees === 'none' ? [] : sceneFlags(scene);
  if (!flags.length) return;
  const size = siteSize(scene);
  const leaf = mix(style.wood.patternColor ?? style.wood.color, style.ink, 0.35);
  const ink = lineInk(style);
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const { x, y, seed } of flags) {
      const [wide, high] = [(8 + 3 * hash(seed + 0.1)) * size, (4 + 1.4 * hash(seed + 0.2)) * size];
      context.beginPath();
      for (let step = 0; step <= 12; step++) {
        const turn = (step / 12) * Math.PI * 2;
        const uneven = 1 + (hash(seed + (step % 12) * 1.3) - 0.5) * 0.18;
        const [edgeX, edgeY] = [x + Math.cos(turn) * wide * uneven, y + Math.sin(turn) * high * uneven];
        if (step) context.lineTo(edgeX, edgeY);
        else context.moveTo(edgeX, edgeY);
      }
      context.fillStyle = fade(style.paper, 0.8);
      context.fill();
      context.strokeStyle = leaf;
      context.lineWidth = 0.8 * size;
      context.stroke();

      const tall = (11 + 2.5 * hash(seed)) * size;
      const side = hash(seed + 0.5) < 0.7 ? 1 : -1;
      const top: Point = [x + (hash(seed + 0.3) - 0.5) * 1.6 * size, y - tall];
      context.strokeStyle = ink;
      context.lineWidth = 1.1 * size;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(top[0], top[1]);
      context.stroke();
      context.fillStyle = style.buildings[Math.floor(hash(seed + 0.8) * style.buildings.length)];
      context.beginPath();
      context.moveTo(top[0], top[1]);
      context.lineTo(top[0] + side * (6.8 + 1.4 * hash(seed + 0.7)) * size, top[1] + 2.6 * size);
      context.lineTo(top[0] + (x - top[0]) * 0.45, top[1] + 5.3 * size);
      context.closePath();
      context.fill();
      context.stroke();
    }
    context.restore();
  });
}

export function drawCliffs({ scene, style, context, steps }: Drawing): void {
  const edges = (scene.cliffs ?? []).flat().filter(({ points }) => lineLength(points) >= SHORTEST_CLIFF);
  if (!edges.length) return;
  const size = siteSize(scene);
  const falling = new Set(sceneFalls(scene).flatMap(({ spots }) => spots.map(({ x, y }) => `${x}|${y}`)));
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.strokeStyle = lineInk(style);
    for (const { points, key = 0 } of edges) {
      context.lineWidth = 1.4 * size;
      context.beginPath();
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
      context.lineWidth = 0.85 * size;
      context.beginPath();
      spaced(points, 3.4 * size).forEach(({ x, y, alongX, alongY }, index) => {
        if (falling.has(`${x}|${y}`)) return;
        const seed = (key % 1000) + index * 2.3;
        const long = (index % 2 ? 4.4 : 7.6) * size * (0.8 + 0.45 * hash(seed));
        const lean = (hash(seed + 0.4) - 0.5) * 1.6 * size;
        context.moveTo(x, y);
        context.lineTo(x - alongY * long + alongX * lean, y + alongX * long + alongY * lean);
      });
      context.stroke();
    }
    context.restore();
  });
}

export function drawFalls({ scene, style, context, steps }: Drawing): void {
  const falls = sceneFalls(scene);
  if (!falls.length) return;
  const size = siteSize(scene);
  const { color, patternColor } = style.water;
  const lightPaper = colorGap(style.paper, '#ffffff') < LIGHT_PAPER;
  const foamColor = lightPaper ? mix(style.paper, '#ffffff', 0.75) : colorGap(style.paper, color) >= CLEAR_GAP ? mix(color, '#ffffff', 0.8) : style.paper;
  const spray = [patternColor, color, mix(color, style.ink, 0.4)].find((tone) => tone && colorGap(tone, foamColor) >= CLEAR_SPRAY) ?? lineInk(style);
  steps.push(() => {
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    for (const { spots, key } of falls) {
      const seed = key % 1000;
      const down = (index: number, share: number): Point => {
        const { x, y, alongX, alongY } = spots[index];
        const reach = FALL_DEPTH * size * share;
        return [x - alongY * reach, y + alongX * reach];
      };
      const feet: number[] = [];
      for (let index = 0; index < spots.length - 1; index += 2 + Math.floor(hash(seed + index * 0.7) * 2)) feet.push(index);
      feet.push(spots.length - 1);
      const foam = (from: 'start' | 'end') => {
        feet.forEach((foot, index) => {
          const [x, y] = down(foot, 0.85 + 0.25 * hash(seed + foot));
          if (!index) {
            if (from === 'start') context.moveTo(x, y);
            else context.lineTo(x, y);
            return;
          }
          const [firstX, firstY] = down(feet[index - 1], 1.35 + 0.35 * hash(seed + foot + 0.3));
          const [secondX, secondY] = down(foot, 1.35 + 0.35 * hash(seed + foot + 0.6));
          context.bezierCurveTo(firstX, firstY, secondX, secondY, x, y);
        });
      };
      context.fillStyle = foamColor;
      context.beginPath();
      spots
        .map(({ x, y }): Point => [x, y])
        .reverse()
        .forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      foam('end');
      context.closePath();
      context.fill();
      context.strokeStyle = spray;
      context.lineWidth = 0.9 * size;
      context.beginPath();
      foam('start');
      spots.forEach((_, index) => {
        const lean = (hash(seed + index * 1.7) - 0.5) * 0.9 * size;
        const [topX, topY] = down(index, 0.12 + 0.14 * hash(seed + index * 2.3));
        const [footX, footY] = down(index, 0.5 + 0.4 * hash(seed + index * 3.1));
        context.moveTo(topX, topY);
        context.bezierCurveTo(topX + lean, topY + lean, footX - lean, footY - lean, footX, footY);
      });
      context.stroke();
      context.strokeStyle = lineInk(style);
      context.lineWidth = 1.3 * size;
      context.beginPath();
      spots.forEach(({ x, y }, index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
    }
    context.restore();
  });
}

export function drawDashes({ context, roughness, steps }: Drawing, shapes: Shape[], stroke: string, width: number, dash: number[]): void {
  const loose = Math.min(1.4, roughness);
  steps.push(() => {
    context.save();
    context.lineJoin = 'round';
    context.strokeStyle = stroke;
    context.lineWidth = width;
    context.setLineDash(dash);
    context.beginPath();
    for (const { points, key = 0 } of shapes.flat()) {
      const shaky = (place: number, reach: number) => (hash((key % 1000) + place * 1.9) - 0.5) * reach * loose;
      points.forEach(([x, y], index) => {
        const [endX, endY] = [x + shaky(index, 0.9), y + shaky(index + 0.5, 0.9)];
        if (!index) {
          context.moveTo(endX, endY);
          return;
        }
        const [beforeX, beforeY] = points[index - 1];
        const bend = shaky(index + 0.25, Math.min(3, Math.hypot(x - beforeX, y - beforeY) * 0.06));
        context.bezierCurveTo(
          beforeX + (x - beforeX) * 0.35 + bend,
          beforeY + (y - beforeY) * 0.35 - bend,
          beforeX + (x - beforeX) * 0.7 - bend,
          beforeY + (y - beforeY) * 0.7 + bend,
          endX,
          endY,
        );
      });
    }
    context.stroke();
    context.restore();
  });
}

export function drawDryLakes(drawing: Drawing): void {
  const { scene, style, context, width, height, steps } = drawing;
  const lakes = scene.dryLakes ?? [];
  if (!lakes.length) return;
  const { color, patternColor } = style.water;
  const wash = mix(style.paper, color, 0.25);
  const ink = [patternColor, color].find((tone) => tone && Math.min(colorGap(tone, style.paper), colorGap(tone, wash)) >= CLEAR_GAP * 0.6) ?? lineInk(style);
  const size = siteSize(scene);
  steps.push(() => {
    context.save();
    context.beginPath();
    for (const { points } of lakes.flat()) {
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
    }
    context.fillStyle = fade(color, 0.25);
    context.fill();
    context.strokeStyle = ink;
    context.lineCap = 'round';
    context.lineWidth = 0.95 * size;
    context.beginPath();
    for (const { x, y, seed } of lakes.flatMap((shape) => plantRows(shape, DRY_SLOPE, 7.5 * size, 19 * size, width, height))) {
      if (hash(seed + 0.7) < 0.22) continue;
      const reach = (2.4 + 3.6 * hash(seed + 0.2)) * size;
      const rise = reach * (Math.tan(DRY_SLOPE) + (hash(seed + 0.5) - 0.5) * 0.12);
      const bend = (hash(seed + 0.9) - 0.5) * 1.6 * size;
      context.moveTo(x - reach, y - rise);
      context.bezierCurveTo(x - reach / 3, y - rise / 3 - bend, x + reach / 3, y + rise / 3 - bend, x + reach, y + rise);
    }
    context.stroke();
    context.restore();
  });
  drawDashes(drawing, lakes.map((shape) => shape.map((line) => ({ ...line, points: [...line.points, line.points[0]] }))), ink, 1.2, [6, 4]);
}

export function drawRaces(drawing: Drawing): void {
  const { scene, style, sketched, paint, line } = drawing;
  const races = scene.races ?? [];
  if (!races.length) return;
  const metre = (512 * 2 ** scene.zoom) / (EARTH_METRES * Math.cos((scene.center[1] * Math.PI) / 180));
  const wide = Math.max(2.4, TRACK_METRES * metre);
  const ink = lineInk(style);
  for (const [stroke, strokeWidth] of [[ink, wide + 1.8], [mix(style.paper, ink, 0.4), wide]] as const) {
    races.forEach((shape, index) => sketched(() => paint(line('race', shape, index), { stroke, strokeWidth })));
  }
  if (wide >= 4) drawDashes(drawing, races, style.paper, Math.max(0.7, wide * 0.13), [wide * 1.2, wide * 1.2]);
}

export function drawFerries(drawing: Drawing): void {
  const { scene, style, text } = drawing;
  const ferries = sceneFerries(scene);
  if (!ferries.length) return;
  const { color, patternColor = style.ink } = style.water;
  const stroke = [style.ink, text, style.paper].find((ink) => colorGap(ink, color) > CLEAR_GAP && colorGap(ink, patternColor) > CLEAR_GAP / 2) ?? patternColor;
  drawDashes(drawing, ferries, stroke, 1.4, [2.2, 5.8]);
}

function borderColor(style: StyleSpec): string {
  const lively = [style.road.colors?.primary, style.road.path, ...style.buildings].find((color) => color && vividness(color) >= 60 && colorGap(color, style.paper) > CLEAR_GAP);
  return lively ?? (vividness(style.water.color) >= 40 ? focusColor(style) : style.ink);
}

export function drawReserves(drawing: Drawing): void {
  const { scene, style, context, steps } = drawing;
  const reserves = scene.reserves ?? [];
  if (!reserves.length) return;
  const green = mix(style.wood.patternColor ?? style.wood.color, style.ink, 0.15);
  const leaf = colorGap(green, style.paper) >= CLEAR_GAP ? green : mix(lineInk(style), style.paper, 0.35);
  steps.push(() => {
    context.save();
    context.lineJoin = 'round';
    context.beginPath();
    for (const { points } of reserves.flat()) {
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.closePath();
    }
    context.strokeStyle = fade(leaf, 0.12);
    for (const width of RESERVE_WASH) {
      context.lineWidth = width;
      context.stroke();
    }
    context.restore();
  });
  drawDashes(drawing, reserves, leaf, 1.3, RESERVE_DASH);
}

export function drawMilitary(drawing: Drawing): void {
  const { scene, style, context, steps } = drawing;
  const fences = sceneFences(scene);
  if (!fences.length) return;
  const ink = mix(lineInk(style), style.paper, 0.2);
  drawDashes(drawing, fences, ink, 1.1, MILITARY_DASH);
  steps.push(() => {
    context.save();
    context.strokeStyle = ink;
    context.lineWidth = 1.2;
    context.beginPath();
    for (const { points, key = 0 } of fences.flat()) {
      spaced(points, FENCE_GAP).forEach(({ x, y }, index) => {
        if (x < -9 || y < -9 || x > scene.width + 9 || y > scene.height + 9) return;
        const seed = (key % 1000) + index * 2.3;
        const turn = Math.PI / 4 + (hash(seed) - 0.5) * 0.5;
        const reach = 2.7 + hash(seed + 0.4) * 0.8;
        for (const angle of [turn, turn + Math.PI / 2 + (hash(seed + 0.7) - 0.5) * 0.3]) {
          context.moveTo(x - Math.cos(angle) * reach, y - Math.sin(angle) * reach);
          context.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
        }
      });
    }
    context.stroke();
    context.restore();
  });
}

export function drawCounties(drawing: Drawing): void {
  const counties = drawing.scene.counties ?? [];
  const ink = mix(lineInk(drawing.style), drawing.style.paper, 0.25);
  for (const wide of [true, false]) {
    const shapes = counties.filter(({ level }) => level <= 4 === wide).map(({ shape }) => shape);
    if (shapes.length) drawDashes(drawing, shapes, ink, wide ? 1.4 : 1.1, wide ? REGION_DASH : COUNTY_DASH);
  }
}

export function drawBorders(drawing: Drawing): void {
  const { scene, style, context, steps } = drawing;
  const borders = scene.borders ?? [];
  if (!borders.length) return;
  steps.push(() => {
    context.save();
    context.lineJoin = 'round';
    context.strokeStyle = fade(borderColor(style), 0.19);
    context.beginPath();
    for (const { points } of borders.flatMap((border) => border.shape)) {
      points.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
    }
    for (const width of BORDER_WASH) {
      context.lineWidth = width;
      context.stroke();
    }
    context.restore();
  });
  for (const disputed of [false, true]) {
    const shapes = borders.filter((border) => border.disputed === disputed).map((border) => border.shape);
    if (shapes.length) drawDashes(drawing, shapes, lineInk(style), 2, disputed ? DISPUTED_DASH : BORDER_DASH);
  }
}
