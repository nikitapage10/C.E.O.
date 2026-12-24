/**
 * Fitting the picture to the real island (#1367). The projector throws its picture off a mirror, so it lands turned,
 * mirrored and out of square. The fit is only four spots on the screen, one for each corner of the island; dragging
 * them until they sit on the real corners undoes all three at once. It is kept on the device that drives the projector.
 *
 * Screen spots run 0 to 1 from the top left. Corners go round the island from its near left: near left, near right,
 * far right, far left.
 */

export type Spot = readonly [number, number];
export type Fit = readonly [Spot, Spot, Spot, Spot];

const KEY = "ceo:island-fit";

/** The largest picture `aspect` times as long as deep that a screen holds whole; on its end on an upright screen. */
export function plainFit(aspect: number, w: number, h: number): Fit {
  const upright = h > w, a = upright ? 1 / aspect : aspect;
  const wide = Math.min(1, (h * a) / w), tall = Math.min(1, w / a / h);
  const l = (1 - wide) / 2, r = 1 - l, t = (1 - tall) / 2, b = 1 - t;
  return upright ? [[l, t], [l, b], [r, b], [r, t]] : [[l, b], [r, b], [r, t], [l, t]];
}

/** A quarter turn: each corner of the island goes to the next spot. */
export const turned = (f: Fit): Fit => [f[1], f[2], f[3], f[0]];
/** Left for right, as a mirror throws it. */
export const mirrored = (f: Fit): Fit => [f[1], f[0], f[3], f[2]];

/** Whether four spots make a picture at all: a corner dragged past another folds it. */
export function sound(f: Fit): boolean {
  let way = 0;
  for (let i = 0; i < 4; i++) {
    const a = f[i]!, b = f[(i + 1) % 4]!, c = f[(i + 2) % 4]!;
    const k = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(k) < 1e-3 || (way && Math.sign(k) !== way)) return false;
    way = Math.sign(k);
  }
  return true;
}

/**
 * The nine numbers (by columns, as WebGL takes them) that turn a screen spot into a place on the island, 0 to 1 along
 * it and 0 to 1 from its near edge: the inverse of the square-to-quadrilateral projection.
 */
export function screenToIsland(f: Fit): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = f;
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0, d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, k = y0;
  // The adjugate is the inverse up to a scale, which a projection doesn't mind; its sign keeps the divisor positive.
  const m = [e - k * h, k * g - d, d * h - e * g, c * h - b, a - c * g, b * g - a * h, b * k - c * e, c * d - a * k, a * e - b * d];
  const mid = m[2]! * ((x0 + x2) / 2) + m[5]! * ((y0 + y2) / 2) + m[8]!;
  return mid < 0 ? m.map((v) => -v) : m;
}

/** Where on the island a screen spot falls. */
export function onIsland(m: readonly number[], x: number, y: number): Spot {
  const w = m[2]! * x + m[5]! * y + m[8]!;
  return [(m[0]! * x + m[3]! * y + m[6]!) / w, (m[1]! * x + m[4]! * y + m[7]!) / w];
}

/** The kept fit, checked; null when there is none. */
export function readFit(store: Pick<Storage, "getItem"> | undefined = globalThis.localStorage): Fit | null {
  try {
    const raw: unknown = JSON.parse(store?.getItem(KEY) ?? "null");
    if (!Array.isArray(raw) || raw.length !== 4) return null;
    if (!raw.every((p) => Array.isArray(p) && p.length === 2 && p.every((v) => typeof v === "number" && v >= -0.5 && v <= 1.5))) return null;
    const f = raw as unknown as Fit;
    return sound(f) ? f : null;
  } catch {
    return null;
  }
}

export function keepFit(f: Fit | null, store: Pick<Storage, "setItem" | "removeItem"> | undefined = globalThis.localStorage) {
  try {
    if (f) store?.setItem(KEY, JSON.stringify(f));
    else store?.removeItem(KEY);
  } catch {
    // Storage is off or full: the fit lasts until the page closes.
  }
}
