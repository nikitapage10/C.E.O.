import type { Book } from "@ceo/desk/library.ts";

/**
 * How the books stand in the case (#1393): every one he owns, spine out, in as many shelves as they need, and one turned
 * to the front in each bay. Metres, so the same numbers would build it for real. Pure.
 */

export const PITCH = 0.302, FOOT = 0.13, BOARD = 0.018, POST = 0.028, DEEP = 0.215, BAYS = 2;
const AIR = 0.0012;

export interface Spot {
  /** The middle of the book, on its shelf. */
  x: number;
  y: number;
  z: number;
  row: number;
  /** Metres from the left end of the first shelf, as if they were one long shelf. */
  u: number;
  thick: number;
  tall: number;
  wide: number;
  /** Turned to the front. */
  faced: boolean;
  /** Leaning on the book before it, in radians. */
  tilt: number;
}
export interface Case {
  rows: number;
  /** Inside the posts. */
  width: number;
  /** One bay's middle. */
  bays: number[];
  spots: Spot[];
}

const wobble = (id: string) => {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % 997) / 997;
};
/** A long book is a thick one. */
export const thickOf = (b: Pick<Book, "minutes" | "left">): number => 0.022 + 0.034 * Math.min(1, Math.max(0, ((b.minutes ?? b.left ?? 600) - 180) / 1500));
export const tallOf = (b: Pick<Book, "id">): number => 0.222 + 0.026 * wobble(b.id);
export const floorOf = (row: number, rows: number): number => FOOT + (rows - 1 - row) * PITCH + BOARD;

export function standIn(books: readonly Book[], order: readonly number[]): Case {
  const all = order.map((id) => ({ thick: thickOf(books[id]!), tall: tallOf(books[id]!) })), WIDE = 0.166;
  const run = all.reduce((s, b) => s + b.thick + AIR, 0), n = all.length;
  // As near as it goes to a case a little taller than it is wide.
  let rows = 1;
  while (rows < 6 && (run + rows * BAYS * WIDE) / rows > rows * PITCH * 1.02) rows++;
  const cells = rows * BAYS, bay = Math.max(0.36, (run + cells * (WIDE + 0.03)) / cells + 0.025), width = bay * BAYS + POST * (BAYS - 1);
  const left = (c: number) => -width / 2 + (c % BAYS) * (bay + POST);
  // Shared out by length, so every bay ends up about as full as the next.
  const cell: number[][] = Array.from({ length: cells }, () => []);
  let sum = 0;
  all.forEach((b, i) => {
    cell[Math.min(cells - 1, Math.floor(((sum + b.thick / 2) / run) * cells))]!.push(i);
    sum += b.thick + AIR;
  });
  const spots: Spot[] = Array(n);
  cell.forEach((its, c) => {
    const row = Math.floor(c / BAYS), y0 = floorOf(row, rows), show = its.length > 3 ? its[Math.round((its.length - 1) * [0.3, 0.72, 0.55, 0.2, 0.8, 0.45][(c * 5 + row) % 6]!)] : its[0];
    let x = left(c) + 0.006;
    its.forEach((i, k) => {
      const b = all[i]!, faced = i === show, wide = b.tall * 0.667, room = faced ? wide + 0.03 : b.thick;
      const slack = left(c) + bay - 0.004 - (x + room), tilt = k === its.length - 1 && k > 0 && !faced ? Math.min(0.17, Math.max(0, slack) / b.tall) : 0;
      const mid = x + room / 2 + (tilt * b.tall) / 2;
      spots[i] = { x: mid, y: y0 + b.tall / 2, z: faced ? DEEP / 2 - 0.03 : DEEP / 2 - 0.018 - wide / 2, row, u: row * width + mid + width / 2, thick: b.thick, tall: b.tall, wide, faced, tilt };
      x += room + AIR;
    });
  });
  return { rows, width, bays: Array.from({ length: BAYS }, (_, b) => left(b) + bay / 2), spots };
}

/** The place nearest to `u` metres along; the places go up in `u`. */
export function nearest(spots: readonly Spot[], u: number): number {
  let lo = 0, hi = spots.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (spots[m]!.u <= u) lo = m;
    else hi = m;
  }
  return Math.abs(spots[lo]!.u - u) <= Math.abs((spots[hi]?.u ?? 1e9) - u) ? lo : hi;
}
