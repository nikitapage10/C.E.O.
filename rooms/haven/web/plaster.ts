import type { HavenPlan, Seg } from "./data.ts";

/**
 * The home's white walls (Nikita, 2026-12-23: his walls are white). Each outside wall gets a white face on its room
 * side only, so it shows when the camera looks at it from inside the home and is gone when the camera looks in over it
 * from outside. Walls between two rooms stay glass (house.ts), or they would hide what is behind them. Plain maths, no
 * three.js (plaster.test.ts).
 */
export interface Face {
  /** Its run along the wall, in plan units. */
  seg: Seg;
  /** The way it faces, into the room: a unit step. */
  into: [number, number];
  /** Bottom and top, in the heights given. */
  y0: number;
  y1: number;
}

/** How far off a wall to look for the room beside it, in plan units. */
const PROBE = 12;

/** `heights`: the wall's top, and a window's bottom and top (a tall one's bottom differs, a balcony door's is the floor). */
export function plaster(plan: HavenPlan, walls: readonly Seg[], heights: { wall: number; top: number; sill: (w: Seg) => number }): Face[] {
  const home = plan.rooms.filter((r) => !r.detached).flatMap((r) => r.parts);
  const inside = (x: number, y: number) => home.some(([a, b, w, h]) => x > a && x < a + w && y > b && y < b + h);
  const out: Face[] = [];
  for (const [x0, y0, x1, y1] of walls) {
    const flat = y0 === y1, line = flat ? y0 : x0;
    const lo = flat ? Math.min(x0, x1) : Math.min(y0, y1), hi = flat ? Math.max(x0, x1) : Math.max(y0, y1);
    const on = [...plan.windows, ...(plan.balconies ?? [])].filter((w) => (flat ? w[1] === line && w[3] === line : w[0] === line && w[2] === line)).map((w) => ({ w, a: flat ? Math.min(w[0], w[2]) : Math.min(w[1], w[3]), b: flat ? Math.max(w[0], w[2]) : Math.max(w[1], w[3]) }));
    // Split wherever a room starts or ends beside the wall, or a window does: each piece is all one thing.
    const cuts = [lo, hi, ...home.flatMap(([x, y, w, h]) => (flat ? [x, x + w] : [y, y + h])), ...on.flatMap((o) => [o.a, o.b])].filter((t) => t >= lo && t <= hi).sort((a, b) => a - b);
    for (let i = 1; i < cuts.length; i++) {
      const [a, b] = [cuts[i - 1]!, cuts[i]!];
      if (b - a < 0.5) continue;
      const m = (a + b) / 2, side = (d: number) => (flat ? inside(m, line + d) : inside(line + d, m));
      const [less, more] = [side(-PROBE), side(PROBE)];
      if (less === more) continue;
      const k = more ? 1 : -1, seg: Seg = flat ? [a, line, b, line] : [line, a, line, b], into: [number, number] = flat ? [0, k] : [k, 0];
      const win = on.find((o) => o.a <= a && o.b >= b);
      if (!win) out.push({ seg, into, y0: 0, y1: heights.wall });
      else out.push({ seg, into, y0: 0, y1: heights.sill(win.w) }, { seg, into, y0: heights.top, y1: heights.wall });
    }
  }
  return out.filter((f) => f.y1 - f.y0 > 1e-3);
}
