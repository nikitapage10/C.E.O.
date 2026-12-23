import type { MealsFile, Slot } from "../meals.ts";
import { servedOf } from "./book.ts";
import { groupsOf, picsOf, type Group } from "./cooking.js";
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

/** A step's scenes, as the canvas takes them. */
export const scenesOf = (g: Group) => picsOf(g).map((p) => p.plays.map((x) => x.act));

/** Gets the canvas and the first step of tonight's dinner ready while he's still looking at the week. */
export async function warmTonight(f: MealsFile, s: Slot | undefined): Promise<void> {
  const { scene } = await dishStage();
  const it = s && servedOf(f, s, "dinner");
  const g = it && groupsOf(it.recipe, it.plan)[0];
  if (g) await scene.warm(scenesOf(g));
}

/** Gives the graphics memory back when he leaves the kitchen. */
export function dropStage(): void {
  const was = made;
  made = null;
  void was?.then((s) => s.scene.dispose()).catch(() => undefined);
}
