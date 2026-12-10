import type { RoughCanvas } from 'roughjs/bin/canvas';
import type { Drawable, Options } from 'roughjs/bin/core';
import type { StyleSpec } from '../styles';
import type { KmGrid } from '../kmgrid';
import type { TerrainMode } from '../terrain';
import type { Point, Scene, Shape } from './scene';
import type { SketchSettings } from './settings';

export type Step = () => void;
export type Placed = Drawable & { shift?: Point };
export type SketchPart = 'all' | 'map' | 'frame';

export type Drawing = {
  scene: Scene;
  style: StyleSpec;
  settings: SketchSettings;
  part: SketchPart;
  context: CanvasRenderingContext2D;
  roughCanvas: RoughCanvas;
  width: number;
  height: number;
  roughness: number;
  wobble: Options;
  decor: Options;
  text: string;
  outlineWidth: number;
  hasOutline: boolean;
  inked: boolean;
  relief: TerrainMode;
  reliefInk: string;
  kmGrid: KmGrid | null;
  steps: Step[];
  sketched: (step: Step) => void;
  fixed: (step: Step) => void;
  shaped: (key: string, index: number, shape: Shape, options: Options) => Placed;
  paint: (drawable: Placed, options: Options) => void;
  ink: (drawable: Placed, pen: number, seed: number) => void;
  line: (layer: string, shape: Shape, index: number) => Placed;
};
