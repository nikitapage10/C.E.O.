import type { HavenPlan, PlanItem, Seg } from "./data.ts";

/**
 * Where the kitchen island's projector and Kinect hang (#1367): on the wall that runs along the island's long side,
 * across from the cabinets, straight out from its middle. Worked out from the plan's own walls and furniture, no stored
 * positions. Plain maths, no three.js (islandPlan.test.ts).
 */

export interface RigSpot {
  /** The point on the wall, in plan units. */
  x: number;
  y: number;
  /** The way from the wall out to the island, a unit step. */
  out: [number, number];
  /** From the wall to the island's middle. */
  reach: number;
  island: PlanItem;
}

/** Past this a wall is across the room, not beside the island. */
const FAR = 320;
/** Half the width kept clear on the wall for the two mounts. */
const HALF = 24;

const RUN = new Set(["counter", "range", "fridge", "sink"]);

export function rigSpot(plan: HavenPlan, walls: readonly Seg[]): RigSpot | null {
  const island = plan.items.find((i) => i.k === "island" && !i.round);
  if (!island) return null;
  const cx = island.x + island.w / 2, cy = island.y + island.h / 2;
  const long = island.w >= island.h; // its long side runs along x
  const runs = plan.items.filter((i) => RUN.has(i.k));
  let best: RigSpot | null = null;
  for (const k of [-1, 1] as const) {
    // The cabinets' side is out: something to cook at stands that way, level with the island.
    const cabinets = runs.some((i) => {
      const dx = i.x + i.w / 2 - cx, dy = i.y + i.h / 2 - cy;
      return long ? Math.sign(dy) === k && Math.abs(dx) < island.w : Math.sign(dx) === k && Math.abs(dy) < island.h;
    });
    if (cabinets) continue;
    for (const s of walls) {
      const flat = s[1] === s[3];
      if (flat !== long) continue;
      const line = flat ? s[1] : s[0], reach = (line - (long ? cy : cx)) * k;
      if (reach <= (long ? island.h : island.w) / 2 || reach > FAR || (best && best.reach <= reach)) continue;
      const a = Math.min(flat ? s[0] : s[1], flat ? s[2] : s[3]), b = Math.max(flat ? s[0] : s[1], flat ? s[2] : s[3]);
      // Beside a doorway it moves along to solid wall, but never past the island's own end.
      const mid = long ? cx : cy, at = Math.max(a + HALF, Math.min(b - HALF, mid));
      if (b - a < HALF * 2 || Math.abs(at - mid) > (long ? island.w : island.h) / 2) continue;
      best = { x: long ? at : line, y: long ? line : at, out: long ? [0, -k] : [-k, 0], reach, island };
    }
  }
  return best;
}

/**
 * The plan with the canvases on that wall moved along clear of the mounts, as they hang in the real room, toward the
 * longer free side of the wall. Left as they are when they don't fit there.
 */
export function clearOfRig(plan: HavenPlan, wallsOf: (p: HavenPlan) => Seg[]): HavenPlan {
  const walls = wallsOf(plan), rig = rigSpot(plan, walls);
  if (!rig) return plan;
  const flat = rig.out[0] === 0, at = flat ? rig.x : rig.y, line = flat ? rig.y : rig.x;
  const wall = walls.find((s) => (s[1] === s[3]) === flat && (flat ? s[1] : s[0]) === line && Math.min(flat ? s[0] : s[1], flat ? s[2] : s[3]) <= at && Math.max(flat ? s[0] : s[1], flat ? s[2] : s[3]) >= at);
  if (!wall) return plan;
  const a = Math.min(flat ? wall[0] : wall[1], flat ? wall[2] : wall[3]) + 10, b = Math.max(flat ? wall[0] : wall[1], flat ? wall[2] : wall[3]) - 10;
  const items = plan.items.map((i) => {
    if (i.k !== "art") return i;
    const len = flat ? i.w : i.h, from = flat ? i.x : i.y, off = Math.abs((flat ? i.y + i.h / 2 : i.x + i.w / 2) - line);
    if (off > 12 || from > at + HALF || from + len < at - HALF) return i;
    const to = b - at >= at - a ? at + HALF : at - HALF - len;
    if (to < a || to + len > b) return i;
    return flat ? { ...i, x: to } : { ...i, y: to };
  });
  return { ...plan, items };
}
