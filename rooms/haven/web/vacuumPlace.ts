import type { HavenPlan, PlanRoom } from "./data.ts";
import { pointsOf, type LiveMap } from "./liveRun.ts";
import { matchVacuumRooms } from "./vacuumMatch.ts";

/**
 * Where the vacuum really is, on the drawn house. Its own map (liveRun.ts) and the floor plan are two drawings of one
 * home: the map is measured in 5 cm pixels and turned whichever way the robot first faced, the plan is tidied up. The
 * rooms they share by name line the two up: the quarter turn and the stretch that
 * put them closest, then a pull toward each room's own middle for what the tidying moved. Last, a point the vacuum
 * says is in a room is kept inside that room on the plan, so it never drives through a wall. Pure, so it is tested
 * alone with made-up homes.
 */

export type Pt = [number, number];

export interface Placer {
  /** A point on the vacuum's map, on the plan. `inRoom` keeps it inside the room it is in. */
  at(p: Pt, inRoom?: boolean): Pt;
  /** How far the matched rooms' middles were from their places before the pull, in plan units. */
  off: number;
}

/** Fewer shared rooms than this and a turn is a guess: the vacuum is then not placed. */
const MIN_ROOMS = 3;
/** The robot's half width in plan units (a unit is about a centimetre), kept clear of the walls. */
const INSET = 15;

/** A room's middle on the plan, by area. */
function middle(r: PlanRoom): Pt {
  let x = 0, y = 0, a = 0;
  for (const [px, py, w, h] of r.parts) {
    x += (px + w / 2) * w * h;
    y += (py + h / 2) * w * h;
    a += w * h;
  }
  return [x / a, y / a];
}

/** One axis: the stretch and shift that best carry `from` onto `to`; null when it would be flat or turned over. */
function fitAxis(from: number[], to: number[]): { k: number; b: number } | null {
  const n = from.length, mf = from.reduce((a, v) => a + v, 0) / n, mt = to.reduce((a, v) => a + v, 0) / n;
  let sf = 0, sft = 0;
  for (let i = 0; i < n; i++) {
    sf += (from[i]! - mf) ** 2;
    sft += (from[i]! - mf) * (to[i]! - mt);
  }
  if (sf < 1e-6) return null;
  const k = sft / sf;
  return k > 0 ? { k, b: mt - k * mf } : null;
}

/** The ways a map can lie: as it is, or a quarter, half or three-quarter turn round. Never mirrored: both are the home from above. */
const TURNS: ((p: Pt) => Pt)[] = [([x, y]) => [x, y], ([x, y]) => [-y, x], ([x, y]) => [-x, -y], ([x, y]) => [y, -x]];

/** The nearest point to `p` inside the room, a robot's half width from its edges (or its middle line, in a narrow part). */
export function keepIn(parts: PlanRoom["parts"], [x, y]: Pt, inset = INSET): Pt {
  let best: Pt = [x, y], d = Infinity;
  for (const [px, py, w, h] of parts) {
    const ix = Math.min(inset, w / 2), iy = Math.min(inset, h / 2);
    const q: Pt = [Math.max(px + ix, Math.min(px + w - ix, x)), Math.max(py + iy, Math.min(py + h - iy, y))];
    const e = Math.hypot(q[0] - x, q[1] - y);
    if (e < d) [best, d] = [q, e];
  }
  return best;
}

/** Which of the map's rooms a point is in (its segment), or 0. Runs are y, x, length, two pixels tall. */
export function segmentAt(map: LiveMap, [x, y]: Pt, cell = 2): number {
  const row = Math.floor(y / cell) * cell;
  for (const r of map.rooms) for (let i = 0; i + 2 < r.runs.length; i += 3) if (r.runs[i] === row && x >= r.runs[i + 1]! && x < r.runs[i + 1]! + r.runs[i + 2]!) return r.segment;
  return 0;
}

/** Lines the vacuum's map up with the plan; null when they share too few rooms to be sure which way it lies. */
export function placerOf(plan: Pick<HavenPlan, "rooms">, map: LiveMap): Placer | null {
  const home = plan.rooms.filter((r) => !r.detached);
  const byName = matchVacuumRooms(map.rooms.map((r) => r.name), home);
  const pairs: { seg: number; room: PlanRoom; from: Pt; to: Pt }[] = [];
  for (const room of home) {
    const name = byName.get(room.id);
    const live = name === undefined ? undefined : map.rooms.find((r) => r.name === name);
    if (live) pairs.push({ seg: live.segment, room, from: [live.cx, live.cy], to: middle(room) });
  }
  if (pairs.length < MIN_ROOMS) return null;

  let best: { turn: (p: Pt) => Pt; x: { k: number; b: number }; y: { k: number; b: number }; off: number } | null = null;
  for (const turn of TURNS) {
    const f = pairs.map((p) => turn(p.from));
    const x = fitAxis(f.map((p) => p[0]), pairs.map((p) => p.to[0]));
    const y = fitAxis(f.map((p) => p[1]), pairs.map((p) => p.to[1]));
    // The two drawings are one home, so the stretch is nearly the same both ways.
    if (!x || !y || x.k / y.k > 2 || y.k / x.k > 2) continue;
    const off = Math.sqrt(f.reduce((a, p, i) => a + (p[0] * x.k + x.b - pairs[i]!.to[0]) ** 2 + (p[1] * y.k + y.b - pairs[i]!.to[1]) ** 2, 0) / f.length);
    if (!best || off < best.off * 0.9) best = { turn, x, y, off };
  }
  if (!best) return null;
  const { turn, x, y, off } = best;
  const fit = (p: Pt): Pt => {
    const [a, b] = turn(p);
    return [a * x.k + x.b, b * y.k + y.b];
  };
  const pulls = pairs.map((p) => {
    const at = fit(p.from);
    return { at, dx: p.to[0] - at[0], dy: p.to[1] - at[1] };
  });
  const roomOf = new Map(pairs.map((p) => [p.seg, p.room]));
  return {
    off,
    at(p, inRoom = true) {
      const q = fit(p);
      let dx = 0, dy = 0, w = 0;
      for (const c of pulls) {
        const k = 1 / (400 + (q[0] - c.at[0]) ** 2 + (q[1] - c.at[1]) ** 2);
        dx += c.dx * k;
        dy += c.dy * k;
        w += k;
      }
      const out: Pt = [q[0] + dx / w, q[1] + dy / w];
      if (!inRoom) return out;
      const room = roomOf.get(segmentAt(map, p));
      return keepIn(room ? room.parts : home.flatMap((r) => r.parts), out);
    },
  };
}

/** The run on the plan: the path it has driven, where it is now, and the room it says it is in. */
export interface VacuumRun {
  path: Pt[];
  at: Pt;
  room: string | null;
}

/** How much of the path is drawn: the newest points (a long run has thousands). */
const TRAIL = 400;

export function runOnPlan(plan: Pick<HavenPlan, "rooms">, map: LiveMap): VacuumRun | null {
  const place = placerOf(plan, map);
  if (!place) return null;
  const pts = pointsOf(map.path);
  const at: Pt | undefined = map.robot ? [map.robot.x, map.robot.y] : pts[pts.length - 1];
  if (!at) return null;
  const seg = segmentAt(map, at);
  return { path: pts.slice(-TRAIL).map((p) => place.at(p)), at: place.at(at), room: map.rooms.find((r) => r.segment === seg)?.name ?? null };
}
