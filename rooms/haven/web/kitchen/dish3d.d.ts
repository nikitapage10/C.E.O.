import type { Act, BowlLook } from "./cooking.js";

/** A scene's place on the canvas, in pixels: left, top, width, height. Null while another scene has the whole of it. */
export type Rect = [number, number, number, number];

export interface DishScene {
  /** The bowl as it stands. */
  set(look: BowlLook): void;
  /** One step's scenes, three at most, each the lines it plays in turn (null: the dish itself). `tell` hears where they are. */
  act(scenes: (Act | null)[][], tell: (rects: (Rect | null)[], big: number, playing: number[]) => void): void;
  /** One scene large, or all of them again. */
  focus(scene: number): void;
  /** The scene under a point of the canvas, or -1. */
  at(x: number, y: number): number;
  /** Starts over on the canvas's new parent, and says when its first picture is drawn. */
  watch(drawn: () => void): void;
  /** Prepares a step's scenes before they're needed, so they come up without a stop. */
  warm(scenes: (Act | null)[][]): Promise<void>;
  insets(left: number, top: number, right: number, bottom: number): void;
  /** Everything at rest, drawn now (tests and screenshots). */
  settle(): void;
  peek(seconds: number): void;
  dispose(): void;
}

export function createDish(canvas: HTMLCanvasElement): DishScene;
