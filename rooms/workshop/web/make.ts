import { ShapeUtils, Vector2 } from "three";

/**
 * Simple things made to his own sizes (#1366): each is one closed solid built here in millimetres, Z up, standing the way
 * it should print, with no supports. The model check takes it from there like any file. No outside service, no AI.
 */

export interface MakeField {
  id: string;
  name: string;
  unit: "mm" | "";
  min: number;
  max: number;
  start: number;
}
export type Sizes = Record<string, number>;
export interface Make {
  id: string;
  name: string;
  /** What it is for, or how it prints, in one line. */
  note: string;
  fields: MakeField[];
  build(s: Sizes): Float32Array;
}
type P = readonly [number, number];
type P3 = readonly [number, number, number];

const f = (id: string, name: string, start: number, min: number, max: number, unit: MakeField["unit"] = "mm"): MakeField => ({ id, name, start, min, max, unit });

/* ── solids ── */

class Soup {
  private readonly t: number[] = [];
  tri(a: P3, b: P3, c: P3) {
    this.t.push(...a, ...b, ...c);
  }
  /** A wall between two heights along a closed line. `out`: which way it faces. */
  wall(line: readonly P[], lo: number, hi: number, out: boolean) {
    line.forEach((a, i) => {
      const b = line[(i + 1) % line.length]!;
      const [p, q] = out ? [a, b] : [b, a];
      this.tri([p[0], p[1], lo], [q[0], q[1], lo], [q[0], q[1], hi]);
      this.tri([p[0], p[1], lo], [q[0], q[1], hi], [p[0], p[1], hi]);
    });
  }
  /** A flat face at one height, with holes in it. */
  face(line: readonly P[], holes: readonly (readonly P[])[], z: number, up: boolean) {
    const all = [...line, ...holes.flat()], v = (l: readonly P[]) => l.map(([x, y]) => new Vector2(x, y));
    for (const [a, b, c] of ShapeUtils.triangulateShape(v(line), holes.map(v)) as [number, number, number][]) {
      const [p, q, r] = [all[a]!, all[b]!, all[c]!], left = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0;
      const [m, n] = left === up ? [q, r] : [r, q];
      this.tri([p[0], p[1], z], [m[0], m[1], z], [n[0], n[1], z]);
    }
  }
  done(): Float32Array {
    return Float32Array.from(this.t);
  }
}

const areaOf = (l: readonly P[]) => l.reduce((s, [x, y], i) => { const [u, v] = l[(i + 1) % l.length]!; return s + x * v - u * y; }, 0) / 2;
const ccw = (l: P[]): P[] => (areaOf(l) < 0 ? [...l].reverse() : l);

function roundRect(x: number, y: number, w: number, d: number, r: number): P[] {
  const k = Math.max(0.01, Math.min(r, w / 2 - 0.01, d / 2 - 0.01)), out: P[] = [];
  for (const [cx, cy, a0] of [[x + w - k, y + d - k, 0], [x + k, y + d - k, 1], [x + k, y + k, 2], [x + w - k, y + k, 3]] as const) {
    for (let i = 0; i <= 8; i++) {
      const a = ((a0 + i / 8) * Math.PI) / 2;
      out.push([cx + Math.cos(a) * k, cy + Math.sin(a) * k]);
    }
  }
  return out;
}

/** An outline pulled straight up. */
function prism(line: P[], h: number): Float32Array {
  const s = new Soup(), l = ccw(line);
  s.face(l, [], 0, false);
  s.face(l, [], h, true);
  s.wall(l, 0, h, true);
  return s.done();
}

/** A closed outline of (radius, height), turned round the middle. */
function lathe(line: P[], n = 128): Float32Array {
  const s = new Soup(), l = ccw(line);
  const at = ([r, z]: P, i: number): P3 => { const a = ((i % n) / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r, z]; };
  for (let i = 0; i < n; i++) l.forEach((p, k) => {
    const q = l[(k + 1) % l.length]!;
    if (p[0] === 0 && q[0] === 0) return;
    if (p[0] > 0) s.tri(at(p, i), at(p, i + 1), at(q, i));
    if (q[0] > 0) s.tri(at(q, i), at(p, i + 1), at(q, i + 1));
  });
  return s.done();
}

/** A band of one thickness along a line, round at both ends. */
function band(mid: P[], t: number): P[] {
  const h = t / 2, left: P[] = [], right: P[] = [];
  const dir = (a: P, b: P): P => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  mid.forEach((p, i) => {
    const a = i ? dir(mid[i - 1]!, p) : dir(p, mid[1]!), b = i < mid.length - 1 ? dir(p, mid[i + 1]!) : a;
    const nx = -(a[1] + b[1]), ny = a[0] + b[0], l = Math.hypot(nx, ny) || 1;
    // The corner's own distance, so both sides keep their thickness.
    const m = h / Math.max(0.3, (nx * -a[1] + ny * a[0]) / l);
    left.push([p[0] + (nx / l) * m, p[1] + (ny / l) * m]);
    right.push([p[0] - (nx / l) * m, p[1] - (ny / l) * m]);
  });
  const cap = (p: P, d: P): P[] => Array.from({ length: 7 }, (_, i) => { const a = Math.atan2(d[1], d[0]) + Math.PI / 2 - ((i + 1) / 8) * Math.PI; return [p[0] + Math.cos(a) * h, p[1] + Math.sin(a) * h]; });
  const last = mid.length - 1, away = dir(mid[1]!, mid[0]!);
  return [...left, ...cap(mid[last]!, dir(mid[last - 1]!, mid[last]!)), ...right.reverse(), ...cap(mid[0]!, away)];
}
const arc = (cx: number, cy: number, r: number, from: number, to: number, n: number): P[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });

/* ── the things ── */

const WALL = 1.6;
const FLOOR = 1.2;

export const MAKES: readonly Make[] = [
  {
    id: "tray",
    name: "Divided tray",
    note: "For a drawer or the desk. Measure the drawer and take 1 mm off.",
    fields: [f("w", "Width", 160, 20, 256), f("d", "Depth", 100, 20, 256), f("h", "Height", 35, 5, 250), f("cols", "Across", 3, 1, 12, ""), f("rows", "Deep", 2, 1, 12, "")],
    build({ w, d, h, ...s0 }) {
      // No pocket narrower than 5 mm, however many are asked for.
      const cols = Math.min(s0.cols!, Math.floor((w! - WALL) / (5 + WALL))), rows = Math.min(s0.rows!, Math.floor((d! - WALL) / (5 + WALL)));
      const line = roundRect(0, 0, w!, d!, 4), s = new Soup(), pw = (w! - WALL * (cols + 1)) / cols, pd = (d! - WALL * (rows + 1)) / rows, pockets: P[][] = [];
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) pockets.push(roundRect(WALL + i * (pw + WALL), WALL + j * (pd + WALL), pw, pd, 4 - WALL));
      s.face(line, [], 0, false);
      s.wall(line, 0, h!, true);
      s.face(line, pockets.map((p) => [...p].reverse()), h!, true);
      for (const p of pockets) {
        s.wall(p, FLOOR, h!, false);
        s.face(p, [], FLOOR, true);
      }
      return s.done();
    },
  },
  {
    id: "box",
    name: "Box with a lid",
    note: "Both parts print together. The lid has a lip that drops inside, with a quarter of a millimetre to spare.",
    fields: [f("w", "Width", 90, 25, 256), f("d", "Depth", 60, 25, 124), f("h", "Height", 40, 12, 250)],
    build({ w, d, h }) {
      const s = new Soup(), t = 2, top = 2, lip = 4, y1 = -d! - 8, inside = roundRect(t, t, w! - t * 2, d! - t * 2, 3), box = roundRect(0, 0, w!, d!, 5);
      s.face(box, [], 0, false);
      s.wall(box, 0, h!, true);
      s.face(box, [[...inside].reverse()], h!, true);
      s.wall(inside, t, h!, false);
      s.face(inside, [], t, true);
      // The lid lies on its face, lip up.
      const lid = roundRect(0, y1, w!, d!, 5), a = t + 0.25, b = a + 1.6, out = roundRect(a, y1 + a, w! - a * 2, d! - a * 2, 2.75), inn = roundRect(b, y1 + b, w! - b * 2, d! - b * 2, 1.4);
      s.face(lid, [], 0, false);
      s.wall(lid, 0, top, true);
      s.face(lid, [[...out].reverse()], top, true);
      s.wall(out, top, top + lip, true);
      s.face(out, [[...inn].reverse()], top + lip, true);
      s.wall(inn, top, top + lip, false);
      s.face(inn, [], top, true);
      return s.done();
    },
  },
  {
    id: "pot",
    name: "Plant pot",
    note: "With a drain hole. PETG stands up to water and sun better than PLA.",
    fields: [f("w", "Top width", 120, 40, 250), f("h", "Height", 105, 30, 250)],
    build({ w, h }) {
      // Never leans out far enough to need holding up, however low and wide.
      const R = w! / 2, r = Math.max(R * 0.76, R - h! * 0.6), hole = Math.max(4, R * 0.12), t = 2.4;
      return lathe([[hole, 0], [r, 0], [R, h!], [R - t, h!], [r - t + ((R - r) * t) / h!, t], [hole, t]]);
    },
  },
  {
    id: "saucer",
    name: "Pot saucer",
    note: "Type the width of the pot's foot. It gets 6 mm of room all round.",
    fields: [f("w", "Pot's foot", 92, 30, 230), f("h", "Height", 15, 6, 50)],
    build({ w, h }) {
      const r = w! / 2 + 6, lean = Math.min(5, h! * 0.35), t = 2;
      return lathe([[0, 0], [r, 0], [r + lean, h!], [r + lean - t, h!], [r - t + (lean * t) / h!, t], [0, t]]);
    },
  },
  {
    id: "hook",
    name: "Wall hook",
    note: "Goes up with a mounting strip. It prints on its side, which makes it strong.",
    fields: [f("h", "Back", 60, 30, 200), f("gap", "Opening", 24, 8, 100), f("w", "Width", 18, 8, 80)],
    build({ h, gap, w }) {
      const t = 5, r = (gap! + t) / 2, back = Math.max(h!, r * 2 + t);
      return prism(band([[0, back], ...arc(r, r + t / 2, r, 180, 360, 32), [r * 2, r + t / 2 + r * 0.7]], t), w!);
    },
  },
  {
    id: "clip",
    name: "Cable clip",
    note: "Press the cable in from the top. The flat foot takes double-sided tape.",
    fields: [f("d", "Cable", 6, 2, 30), f("w", "Width", 10, 5, 60)],
    build({ d, w }) {
      const t = Math.max(1.8, d! * 0.2), inner = d! / 2 + 0.2, out = inner + t, foot = 2.2, cy = out + 0.2, open = 40;
      const side = (Math.asin(Math.max(-1, (foot - cy) / out)) * 180) / Math.PI, half = out + 6;
      return prism([[-half, 0], [half, 0], [half, foot], ...arc(0, cy, out, side, 90 - open, 28), ...arc(0, cy, inner, 90 - open, -270 + open, 48), ...arc(0, cy, out, 90 + open, 180 - side, 28), [-half, foot]], w!);
    },
  },
  {
    id: "stand",
    name: "Phone stand",
    note: "Measure the phone with its case on. It prints on its side.",
    fields: [f("slot", "Phone thickness", 12, 6, 40), f("h", "Back height", 85, 40, 180), f("w", "Width", 60, 20, 200)],
    build({ slot, h, w }) {
      const t = 4, x = slot! + t, lean = (68 * Math.PI) / 180, tx = x + Math.cos(lean) * h!, ty = t / 2 + Math.sin(lean) * h!;
      return prism(band([[0, 14], [0, t / 2], [x, t / 2], [tx, ty], [tx + h! * 0.42, t / 2]], t), w!);
    },
  },
];
export const makeNamed = (id: string) => MAKES.find((m) => m.id === id) ?? null;
export const startOf = (m: Make): Sizes => Object.fromEntries(m.fields.map((q) => [q.id, q.start]));
/** A typed number, kept to what can be built. Counts are whole. */
export function sizeFor(q: MakeField, v: number): number {
  const n = Math.min(q.max, Math.max(q.min, Number.isFinite(v) ? v : q.start));
  return q.unit ? Math.round(n * 10) / 10 : Math.round(n);
}
