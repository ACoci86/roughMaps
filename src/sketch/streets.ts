import type { Areas } from './areas';
import { blockLift } from './blocks';
import type { Drawing } from './context';
import { drawHighlights } from './highlights';
import type { Point } from './scene';
import { fade, mix } from './settings';

const ROAD_WIDTHS: Record<string, number> = {
  motorway: 8,
  trunk: 8,
  primary: 7,
  secondary: 6,
  tertiary: 5,
  minor: 4,
  service: 2.5,
  path: 1.2,
};

function pylons(points: Point[], gap: number): Point[] {
  const spots: Point[] = [];
  let left = gap / 2;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const span = Math.hypot(bx - ax, by - ay);
    let at = left;
    while (at <= span) {
      spots.push([ax + ((bx - ax) * at) / span, ay + ((by - ay) * at) / span]);
      at += gap;
    }
    left = at - span;
  }
  return spots;
}

function drawRoads(d: Drawing, inner: number): void {
  const { scene, style, sketched, paint, line } = d;
  const road = style.road;
  const blank = !scene.buildings.length && road.edgeRatio <= 0 && !road.colors && road.fill.toLowerCase() === style.paper.toLowerCase();
  const roadFill = blank ? mix(style.ink, style.paper, 0.3) : null;
  const scale = 2 ** (scene.zoom - 16);
  const roadWidth = (kind: string) =>
    kind === 'path' && road.trail
      ? Math.max(road.trail, ROAD_WIDTHS.path * scale) * inner
      : Math.max(0.6, (ROAD_WIDTHS[kind] ?? 1) * scale) * inner * (road.scale ?? 1);
  const trailDash = road.trail ? [road.trail * 3.5, road.trail * 2.2] : [4, 3];
  const roads = scene.roads.map((r, i) => ({ ...r, i, width: roadWidth(r.kind) })).sort((a, b) => a.width - b.width);

  for (const r of roads) {
    if (r.kind === 'path') {
      sketched(() =>
        paint(line('road', r.shape, r.i), { stroke: road.path, strokeWidth: r.width, strokeLineDash: trailDash }),
      );
    } else if (road.edgeRatio > 0) {
      sketched(() =>
        paint(line('road', r.shape, r.i), { stroke: road.edge, strokeWidth: r.width * (1 + 2 * road.edgeRatio) }),
      );
    }
  }
  for (const r of roads) {
    if (r.kind === 'path') continue;
    sketched(() =>
      paint(line('road', r.shape, r.i), {
        stroke: roadFill ?? road.colors?.[r.kind] ?? road.fill,
        strokeWidth: r.width,
        strokeLineDash: road.dash,
      }),
    );
  }
}

function drawPaperGrid(d: Drawing, grid: string): void {
  const { ctx, width, height } = d;
  d.steps.push(() => {
    const cell = Math.max(10, Math.round(Math.min(width, height) / 30));
    const rule = (every: number, alpha: number, weight: number) => {
      ctx.save();
      ctx.strokeStyle = fade(grid, alpha);
      ctx.lineWidth = weight;
      ctx.beginPath();
      for (let x = 0; x <= width; x += cell * every) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = 0; y <= height; y += cell * every) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();
      ctx.restore();
    };
    rule(1, 0.6, 0.7);
    rule(5, 0.9, 1.1);
  });
}

export function drawStreets(d: Drawing, areas: Areas): void {
  const { scene, style, settings, rc, decor, kmGrid, steps, sketched, paint, line } = d;
  const heights = scene.buildingHeights;
  const blocks = settings.blocks && !scene.land.length && heights !== undefined && heights.length === scene.buildings.length;
  const drawBuildings = () => {
    areas('buildings', scene.buildings, (i) => ({ ...style.buildingPattern, color: style.buildings[i % style.buildings.length] }), {
      raise: blocks ? blockLift(scene) : undefined,
    });
    if (!scene.land.length) drawHighlights(d);
  };
  if (!blocks) drawBuildings();

  areas('bridges', scene.bridges, () => ({ color: style.paper }));

  const inner = settings.innerStrokeWidth;
  if (inner > 0) {
    scene.railways.forEach((shape, i) => {
      sketched(() =>
        paint(line('rail', shape, i), { stroke: style.rail, strokeWidth: 1.5 * inner, strokeLineDash: [8, 4] }),
      );
    });
    drawRoads(d, inner);
  }

  if (blocks) drawBuildings();

  const gridInk = style.kmGrid;
  if (kmGrid && gridInk) {
    kmGrid.lines.forEach(({ from, to }, i) => {
      steps.push(() =>
        rc.line(from[0], from[1], to[0], to[1], {
          ...decor,
          roughness: 0.5 * Number(decor.roughness),
          bowing: 0.3 * Number(decor.bowing),
          seed: i + 701,
          stroke: gridInk,
          strokeWidth: 0.8,
          disableMultiStroke: true,
        }),
      );
    });
  }

  const liftInk = style.lift ?? style.ink;
  scene.lifts.forEach((shape, i) => {
    sketched(() => paint(line('lift', shape, i), { stroke: liftInk, strokeWidth: 1.2 }));
    steps.push(() => {
      shape.flatMap((l) => pylons(l.points, 26)).forEach(([x, y], k) => {
        rc.circle(x, y, 4, { ...decor, seed: i * 31 + k + 901, stroke: liftInk, strokeWidth: 0.8, fill: liftInk, fillStyle: 'solid' });
      });
    });
  });

  if (style.grid) drawPaperGrid(d, style.grid);
}
