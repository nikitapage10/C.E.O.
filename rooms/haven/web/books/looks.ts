/**
 * Where every cover stands in each of the bookcase's looks (#1393). Pure: the scene asks for a place, the tests ask the
 * same. One cover is 1 by 1; the chosen one stands at the origin facing the camera, and everything else is placed round
 * it, so nothing in the scene has to follow it.
 */

export const LOOKS = [
  { id: "tower", name: "Tower", says: "A spiral of covers that climbs as you turn it" },
  { id: "wheel", name: "Wheel", says: "One great drum that rolls your books toward you" },
  { id: "orrery", name: "Orrery", says: "Rings of covers in orbit round a sun" },
] as const;
export type Look = (typeof LOOKS)[number]["id"];

export interface Place {
  x: number;
  y: number;
  z: number;
  /** Turned about its own upright, and the whole of that tipped back (radians). */
  yaw: number;
  pitch: number;
  size: number;
}

export interface Form {
  look: Look;
  n: number;
  /** Covers in one turn (tower), one row (wheel) or one ring (orrery). */
  per: number;
  /** Turns, rows or rings. */
  rows: number;
  radius: number;
  /** What the camera must take in close up: width on an upright screen, height on a wide one. */
  near: { w: number; h: number };
  /** The whole thing: its size, and how far behind the chosen cover its middle is. */
  whole: { w: number; h: number; back: number };
}

/** From one cover to the next. */
export const STEP = 1.13;
/** From one turn of the tower to the next. */
export const PITCH_UP = 1.2;
const PITCH = PITCH_UP, TAU = Math.PI * 2;
/** How large the chosen cover looks beside the others, once it has come forward. */
export const CHOSEN = { size: 1.85, out: 1.2, looks: 2.08 };

export function formOf(look: Look, n: number, tall: boolean): Form {
  const count = Math.max(1, n);
  if (look === "tower") {
    const per = Math.max(8, Math.min(tall ? 14 : 20, Math.ceil(count / 2)));
    const rows = count / per, radius = (per * STEP) / TAU;
    return { look, n, per, rows, radius, near: { w: 3.7, h: 5.7 }, whole: { w: radius * 2 + 2, h: rows * PITCH + 2, back: radius } };
  }
  if (look === "wheel") {
    const per = Math.max(1, Math.min(tall ? 4 : 7, Math.ceil(count / 8)));
    const rows = Math.max(14, Math.ceil(count / per)), radius = (rows * STEP) / TAU;
    return { look, n, per, rows, radius, near: { w: 3.9, h: 5.7 }, whole: { w: per * STEP + 4, h: radius * 2 + 3, back: radius } };
  }
  const rows = Math.max(1, Math.min(tall ? 9 : 7, Math.ceil(count / 12))), per = Math.ceil(count / rows), radius = (Math.max(12, per) * STEP) / TAU;
  return { look, n, per, rows, radius, near: { w: 3.7, h: 5.9 }, whole: { w: radius * 2 + 2.4, h: radius * 2 + 2.4, back: radius } };
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const wrap = (x: number, by: number) => x - Math.round(x / by) * by;

/**
 * What is being looked at: a row (a turn, a ring) and a place along it, either of them between two while it moves. A
 * drag up or down changes the row alone, so the books slide by instead of spinning all the way round.
 */
export interface View {
  row: number;
  col: number;
  /** How far the chosen cover has come out, 0 while it spins fast. */
  open: number;
  /** Seconds, for the orrery's own slow drift. */
  t: number;
}

export const viewOf = (f: Form, i: number): { row: number; col: number } => ({ row: Math.floor(i / f.per), col: i % f.per });

/** The cover a view is on, or the nearest there is. */
export function indexOf(f: Form, row: number, col: number): number {
  let r = Math.round(row), c = Math.round(col);
  if (f.look === "wheel") {
    c = Math.min(f.per - 1, Math.max(0, c));
    r -= Math.floor(r / f.rows) * f.rows;
  } else if (f.look === "orrery") c -= Math.floor(c / f.per) * f.per;
  return Math.min(f.n - 1, Math.max(0, r * f.per + c));
}

/**
 * The covers round the chosen one make room for it: those beside it step aside, those over and under it lift away, and
 * both die out within a few covers.
 */
function room(u: number, v: number, open: number): [number, number] {
  const gap = (open * (CHOSEN.looks - 1)) / 2, au = Math.abs(u), av = Math.abs(v);
  if (!gap) return [u, v];
  const aside = gap * smooth(0, 1, au) * Math.exp(-Math.max(0, au - 1) / 2.4 - av / 0.3), lift = gap * smooth(0, 1, av) * Math.exp(-Math.max(0, au - 1) / 0.75 - Math.max(0, av - 1) / 2);
  return [u + Math.sign(u) * aside, v + Math.sign(v) * lift];
}

/** The place of cover `i`. A rail under the covers asks with `rail`, for the path without the chosen one's step forward. */
export function placeOf(f: Form, i: number, view: View, out: Place, rail = false): Place {
  const { open, t } = view, far = f.radius, line = Math.min(Math.floor(i / f.per), Math.ceil(f.n / f.per) - 1), along = i - line * f.per;
  let c = 0;
  const pick = (u: number, v: number) => (c = rail ? 0 : smooth(0, 1, 1 - Math.max(Math.abs(u), Math.abs(v))) * open);
  if (f.look === "wheel") {
    const u = along - view.col, v = -wrap(line - view.row, f.rows);
    pick(u, v);
    const [u2, v2] = room(u, v, open), a = (v2 / f.rows) * TAU, r = far + c * CHOSEN.out;
    out.x = u2 * STEP + sideOf(f, view);
    out.y = Math.sin(a) * r;
    out.z = Math.cos(a) * r - far;
    out.yaw = 0;
    out.pitch = -a;
  } else if (f.look === "tower") {
    // Along a turn the covers climb down by one row; `down` is what is left once that slope is taken out.
    const u = wrap(along - view.col, f.per), v = -(i / f.per - view.row - view.col / f.per) + u / f.per;
    pick(u, v);
    const [u2, v2] = room(u, v, open), a = (u2 / f.per) * TAU, r = far + c * CHOSEN.out;
    out.x = Math.sin(a) * r;
    out.y = (v2 - u / f.per) * PITCH;
    out.z = Math.cos(a) * r - far;
    out.yaw = a;
    out.pitch = 0;
  } else {
    const d = line - view.row, lone = Math.min(1, Math.abs(d)), u = wrap(along - view.col, f.per);
    pick(u, d);
    const [u2] = room(u, 0, open * (1 - lone));
    const a = (u2 / f.per) * TAU + lone * 0.5 * Math.sin(t * 0.11 + line * 1.7), r = far * (1 - 0.045 * Math.min(4, Math.abs(d))) + c * CHOSEN.out;
    // Each ring is tipped a little more than the last, so they fan out above and below the one in front.
    const tip = (d / Math.max(f.rows, 1)) * Math.PI, flat = Math.cos(a) * r;
    out.x = Math.sin(a) * r;
    out.y = -Math.sin(tip) * flat;
    out.z = Math.cos(tip) * flat - far;
    out.yaw = a;
    out.pitch = tip;
  }
  out.size = 1 + c * (CHOSEN.size - 1);
  return out;
}

/** How far the wheel's chosen cover stands from the middle of the picture: near it, so it is never at the edge of a phone. */
export const sideOf = (f: Form, view: { col: number }): number => (view.col - (f.per - 1) / 2) * STEP * (f.per > 4 ? 0.5 : 0.25);

/** Where the middle of the whole thing is from the chosen cover, up and down. */
export const middleOf = (f: Form, view: { row: number; col: number }): number => (f.look === "tower" ? (view.row + view.col / f.per - (f.n - 1) / 2 / f.per) * PITCH : 0);
