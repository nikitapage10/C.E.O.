/**
 * The day as one current of light (#1360, "Current", picked by Nikita 2026-12-30): where it runs, how tight it is drawn
 * and where its words stand. Loose where he is free, pulled tight and bright where something is booked. Pure, so the
 * picture (stream.ts) and the words over it (Current.tsx) always agree.
 */

/** Something on the current, in hours of the day. `w` and `h` are the room its words need, in pixels. */
export interface Knot {
  id: string;
  a: number;
  b: number;
  w: number;
  h: number;
  next?: boolean;
  /** Someone else's: on the day, but none of his time. */
  theirs?: boolean;
}
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Frame {
  W: number;
  H: number;
  /** The hours at its two ends. */
  from: number;
  to: number;
  /** Where it runs when nothing pulls at it, and how far a knot swings it. */
  mid: number;
  swing: number;
  /** Half its width where he is free, and at a knot. */
  loose: number;
  tight: number;
  /** Words of the page it must keep clear of. */
  keep: Box[];
  /** How far from the edges words stay. */
  pad: number;
}
/** Where one thing's words stand: a line goes from (x, y) on the current to them. */
export interface Label extends Box {
  id: string;
  /** The point on the current. */
  px: number;
  py: number;
  above: boolean;
  /** Its words end at the line instead of starting there. */
  left: boolean;
}
export interface Shape {
  /** Height, half width and brightness at evenly spaced points from `x0` to `x1`. */
  run: Float32Array;
  x0: number;
  x1: number;
  labels: Label[];
  /** Too crowded to name: still on the current, still to be tapped. */
  bare: Array<{ id: string; px: number; py: number }>;
}
export const POINTS = 256;

/** The current pulled up (`dy` less than 0) or down at a place along it, in pixels. */
export interface Lift {
  x: number;
  dy: number;
}
/** How far it is off its own way at `x` when it is pulled at `l`, on a page `W` wide: a smooth hill round each place. */
export function liftAt(l: readonly Lift[], x: number, W: number): number {
  const wide = Math.max(54, W * 0.075);
  let sum = 0, all = 0;
  for (const p of l) {
    const k = Math.exp(-(((x - p.x) / wide) ** 2));
    sum += k * p.dy;
    all += k;
  }
  return sum / Math.max(1, all);
}

export const xOf = (f: Pick<Frame, "W" | "from" | "to">, hour: number): number => ((hour - f.from) / (f.to - f.from)) * f.W;
export const hourAt = (f: Pick<Frame, "W" | "from" | "to">, x: number): number => f.from + (x / f.W) * (f.to - f.from);

/** The hours the current spans: the whole day on a computer; on a phone from just behind now, as far as he has something. */
export function hoursOf(knots: ReadonlyArray<{ a: number; b: number }>, hour: number | null, near: boolean): { from: number; to: number } {
  const first = Math.min(...knots.map((k) => k.a), 24), last = Math.max(...knots.map((k) => k.b), 0);
  if (!near) return { from: Math.max(0, Math.min(7, first - 0.75, hour === null ? 7 : hour - 0.5)), to: Math.max(23, Math.min(24.5, last + 0.75)) };
  const from = hour === null ? Math.max(0, Math.min(first, 23) - 1) : Math.max(0, hour - 0.9);
  return { from, to: Math.max(from + 6.5, Math.min(24.5, last + 1)) };
}

interface At {
  x: number;
  y: number;
  w: number;
  b: number;
}
/** The points it is pulled through. */
function pulls(knots: readonly Knot[], f: Frame): At[] {
  const out: At[] = [], loose = (x: number, y: number, k = 1): At => ({ x, y, w: f.loose * k, b: 0.55 });
  const list = [...knots].sort((p, q) => p.a - q.a), gap = f.loose * 1.6;
  let side = 1, last: At = loose(-f.W * 0.1, f.mid + f.swing * 0.9, 1.25);
  out.push(last);
  if (!list.length) return [last, loose(f.W * 0.2, f.mid + f.swing * 0.1), loose(f.W * 0.48, f.mid - f.swing * 0.5, 0.72), loose(f.W * 0.76, f.mid + f.swing * 0.25), loose(f.W * 1.1, f.mid - f.swing * 0.7, 1.25)].map((p) => ({ ...p, b: 0.85 }));
  for (const k of list) {
    const x = xOf(f, k.a), end = Math.max(x + 6, xOf(f, k.b));
    if (x < last.x + 14) {
      // On top of the one before: it stays tight a little longer.
      if (end > last.x + 8) out.push((last = { x: end, y: last.y, w: f.tight * 1.5, b: 1.1 }));
      continue;
    }
    side = -side;
    // It never turns harder than silk would.
    const free = x - last.x, want = f.mid + side * f.swing, most = free * 0.62, y = last.y + Math.max(-most, Math.min(most, want - last.y));
    if (free > gap * 1.5) out.push(loose(last.x + free * 0.52, (last.y + y) / 2 - side * f.swing * 0.12, Math.min(1.15, 0.55 + free / (f.loose * 9))));
    const soft = k.theirs ? 1.9 : 1;
    out.push({ x, y, w: f.tight * soft, b: k.next ? 1.7 : k.theirs ? 0.8 : 1.15 });
    if (end - x > 14) out.push({ x: end, y: y + (f.mid - y) * 0.12, w: f.tight * 1.45 * soft, b: k.next ? 1.25 : 0.95 });
    last = out.at(-1)!;
  }
  const rest = f.W * 1.1 - last.x;
  if (rest > gap * 2.4) out.push(loose(last.x + rest * 0.45, f.mid + side * f.swing * -0.55, 1));
  out.push(loose(Math.max(f.W * 1.1, last.x + 60), f.mid + side * f.swing * 0.35, 1.3));
  return out;
}

/** The current through a day, and where the words stand on it. */
export function shapeOf(knots: readonly Knot[], f: Frame): Shape {
  const p = pulls(knots, f), n = p.length, x0 = p[0]!.x, x1 = p[n - 1]!.x;
  // Slopes that never overshoot a point (Fritsch and Carlson), so a crest is where the knot is.
  const d = p.slice(1).map((q, i) => (q.y - p[i]!.y) / (q.x - p[i]!.x));
  const m = p.map((_, i) => (i === 0 ? d[0]! : i === n - 1 ? d[n - 2]! : d[i - 1]! * d[i]! <= 0 ? 0 : (2 * d[i - 1]! * d[i]!) / (d[i - 1]! + d[i]!)));
  const run = new Float32Array(POINTS * 3);
  for (let i = 0, k = 0; i < POINTS; i++) {
    const x = x0 + ((x1 - x0) * i) / (POINTS - 1);
    while (k < n - 2 && x > p[k + 1]!.x) k++;
    const a = p[k]!, b = p[k + 1]!, h = b.x - a.x, t = (x - a.x) / h, u = t * t * (3 - 2 * t);
    run[i * 3] = (2 * t ** 3 - 3 * t * t + 1) * a.y + (t ** 3 - 2 * t * t + t) * h * m[k]! + u * b.y + (t ** 3 - t * t) * h * m[k + 1]!;
    run[i * 3 + 1] = a.w + (b.w - a.w) * u;
    run[i * 3 + 2] = a.b + (b.b - a.b) * u;
  }
  // Then smoothed along its length, so that no bend in it is sharper than a hand could draw.
  const reach = Math.max(3, Math.round(((f.W * 0.035) / (x1 - x0)) * POINTS));
  for (let pass = 0; pass < 2; pass++)
    for (const j of [0, 1, 2]) {
      const was = Array.from({ length: POINTS }, (_, i) => run[i * 3 + j]!);
      for (let i = 0; i < POINTS; i++) {
        const r = Math.min(reach, i, POINTS - 1 - i);
        let sum = 0;
        for (let k = i - r; k <= i + r; k++) sum += was[k]!;
        run[i * 3 + j] = sum / (2 * r + 1);
      }
    }
  const at = (x: number, j: 0 | 1) => run[Math.max(0, Math.min(POINTS - 1, Math.round(((x - x0) / (x1 - x0)) * (POINTS - 1)))) * 3 + j]!;

  const labels: Label[] = [], bare: Shape["bare"] = [], taken: Box[] = [...f.keep];
  const hits = (b: Box) => taken.some((t) => b.x < t.x + t.w + 14 && t.x < b.x + b.w + 14 && b.y < t.y + t.h + 8 && t.y < b.y + b.h + 8);
  // What he needs first gets the best place.
  for (const k of [...knots].sort((p, q) => Number(!!q.next) - Number(!!p.next) || Number(!!p.theirs) - Number(!!q.theirs) || p.a - q.a)) {
    const px = Math.max(f.pad * 0.6, Math.min(f.W - f.pad * 0.6, xOf(f, k.a))), py = at(px, 0);
    const up = py <= f.mid;
    let best: Label | null = null;
    for (const above of k.next ? [true, false] : [up, !up])
      for (const left of px + 12 + k.w > f.W - f.pad ? [true] : px - 12 - k.w < f.pad ? [false] : [false, true]) {
        const x = left ? px - 11 - k.w : px + 11;
        if (x < 4 || x + k.w > f.W - 4) continue;
        let edge = above ? Infinity : -Infinity;
        for (let s = x - 6; s <= x + k.w + 6; s += 8) edge = above ? Math.min(edge, at(s, 0) - at(s, 1) * 1.25) : Math.max(edge, at(s, 0) + at(s, 1) * 1.25);
        const b: Label = { id: k.id, px, py, above, left, x, w: k.w, h: k.h, y: above ? edge - 10 - k.h : edge + 10 };
        while (b.y >= 0 && b.y + b.h <= f.H && hits(b)) b.y += above ? -6 : 6;
        if (b.y < 0 || b.y + b.h > f.H) continue;
        const far = (q: Label) => Math.abs(q.y + q.h / 2 - py) + (q.above === up ? 0 : 60) + (q.left ? 30 : 0);
        if (!best || far(b) < far(best)) best = b;
      }
    if (best) {
      labels.push(best);
      taken.push(best);
    } else bare.push({ id: k.id, px, py });
  }
  return { run, x0, x1, labels, bare };
}
/** Its height at `x`. */
export function heightAt(s: Shape, x: number): number {
  const t = Math.max(0, Math.min(POINTS - 1, ((x - s.x0) / (s.x1 - s.x0)) * (POINTS - 1))), i = Math.min(POINTS - 2, Math.floor(t));
  return s.run[i * 3]! + (s.run[i * 3 + 3]! - s.run[i * 3]!) * (t - i);
}
