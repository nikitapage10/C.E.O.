import type { DishScene } from "./dish3d.js";

/** One canvas for every dish, made once and moved from cook view to cook view: a second WebGL page costs a cheap tablet too much. */
let made: Promise<{ canvas: HTMLCanvasElement; scene: DishScene }> | null = null;

export function dishStage(): Promise<{ canvas: HTMLCanvasElement; scene: DishScene }> {
  made ??= import("./dish3d.js").then((m) => {
    const canvas = document.createElement("canvas");
    return { canvas, scene: m.createDish(canvas) };
  });
  made.catch(() => {
    made = null;
  });
  return made;
}

/** Gives the graphics memory back when he leaves the kitchen. */
export function dropStage(): void {
  const was = made;
  made = null;
  void was?.then((s) => s.scene.dispose()).catch(() => undefined);
}
