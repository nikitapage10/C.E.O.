import type { HavenPlan, PlanItem, Seg } from "./data.ts";
import { ISLAND_IN, STOOL_IN, WALL_TO_MIDDLE_IN } from "./islandSize.ts";
import { RISE } from "./style.ts";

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
 * The plan with the island as it really is (islandSize.ts): its real size about its own middle along, its middle the
 * measured way from the projector's wall, and four bar stools (Nikita, 2026-12-23) evenly along the side the plan's stand
 * on. The bin at its end keeps its place beside it. Where that would close the cabinets' walkway, it keeps
 * its edge on their side and grows toward the wall; with no such wall its middle stays. An island drawn with no stools gets none.
 */
export function realIsland(plan: HavenPlan, wallsOf: (p: HavenPlan) => Seg[]): HavenPlan {
  const was = plan.items.find((i) => i.k === "island" && !i.round);
  if (!was) return plan;
  // Everything below as if it ran along x; `turn` swaps the two for an island that runs the other way.
  const flat = was.w >= was.h, turn = (i: PlanItem): PlanItem => (flat ? i : { ...i, x: i.y, y: i.x, w: i.h, h: i.w });
  const old = turn(was), w = Math.round(ISLAND_IN.long * RISE), h = Math.round(ISLAND_IN.deep * RISE), x = Math.round(old.x + (old.w - w) / 2);
  const at = (cy: number): PlanItem => ({ ...old, x, w, h, y: Math.round(cy - h / 2) });
  const rig = rigSpot(plan, wallsOf(plan));
  const there = rig && at((flat ? rig.y : rig.x) + (flat ? rig.out[1] : rig.out[0]) * WALL_TO_MIDDLE_IN * RISE);
  const walk = 30 * RISE;
  const shut = there && plan.items.some((i) => RUN.has(i.k) && ((r) => r.x < there.x + w && r.x + r.w > there.x && r.y < there.y + h + walk && r.y + r.h > there.y - walk)(turn(i)));
  // The cabinets' side is where the rig's wall isn't: keep that edge, and grow toward the wall.
  const away = rig ? (flat ? rig.out[1] : rig.out[0]) : 0;
  const isl = there && !shut ? there : at(away ? (away < 0 ? old.y + h / 2 : old.y + old.h - h / 2) : old.y + old.h / 2);
  const mine = (i: PlanItem) => (i.k === "stool" || i.k === "bin") && near(i, was);
  const one = plan.items.find((i) => i.k === "stool" && mine(i)), bin = plan.items.find((i) => i.k === "bin" && mine(i));
  const extra: PlanItem[] = [];
  if (one) {
    const s = turn(one), across = Math.round(STOOL_IN * RISE), side = s.y + s.h / 2 > old.y + old.h / 2;
    for (let i = 0; i < 4; i++) extra.push({ ...s, w: across, h: across, x: isl.x + (w * (i + 0.5)) / 4 - across / 2, y: side ? isl.y + h + 6 : isl.y - 6 - across });
  }
  if (bin) {
    const b = turn(bin), past = b.x + b.w / 2 > old.x + old.w / 2;
    extra.push({ ...b, x: past ? isl.x + w + 6 : isl.x - 6 - b.w, y: Math.round(isl.y + (h - b.h) / 2) });
  }
  return { ...plan, items: [...plan.items.filter((i) => i !== was && !mine(i)), turn(isl), ...extra.map(turn)] };
}

/** Drawn up to the island, not across the room from it. */
const near = (s: PlanItem, i: PlanItem) => s.x + s.w > i.x - 50 && s.x < i.x + i.w + 50 && s.y + s.h > i.y - 50 && s.y < i.y + i.h + 50;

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
