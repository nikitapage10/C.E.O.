import type { Book } from "@ceo/desk/library.ts";
import { setOf } from "./shelf.ts";

/**
 * How the books stand in the case (#1393): every one he owns, in as many shelves as they need. A series is one tight block of spines with
 * its name under it and a gap on either side, led by a cover when it is short; a book that stands alone shows its cover; his favorites come first, from the
 * top shelf on, and are larger (Nikita, 2026-12-30). Metres, so the same numbers would build it for real. Pure.
 */

export const PITCH = 0.352, FOOT = 0.13, BOARD = 0.042, POST = 0.052, DEEP = 0.232, ROWS = 7;
const AIR = 0.0012, GAP = 0.02, LOVED = 1.24;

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
/** A stretch of a shelf that belongs together. */
export interface Block {
  row: number;
  /** From and to, across the case. */
  from: number;
  to: number;
  /** What its plate says; none when the order isn't by series. */
  name: string | null;
  count: number;
  tint: string | null;
  loved: boolean;
  /** One of its books, for its lettering. */
  id: number;
}
export interface Case {
  rows: number;
  /** Inside the posts. */
  width: number;
  spots: Spot[];
  blocks: Block[];
}

const wobble = (id: string) => {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return (h % 997) / 997;
};
/** A long book is a thick one. */
export const thickOf = (b: Pick<Book, "minutes" | "left">): number => 0.022 + 0.034 * Math.min(1, Math.max(0, ((b.minutes ?? b.left ?? 600) - 180) / 1500));
export const tallOf = (b: Pick<Book, "id" | "series" | "set">): number => 0.214 + 0.026 * wobble(b.set?.name ?? b.series?.name ?? b.id) + 0.003 * wobble(b.id);
export const floorOf = (row: number, rows: number): number => FOOT + (rows - 1 - row) * PITCH + BOARD;

interface Item { slot: number; thick: number; tall: number; wide: number; faced: boolean; room: number }
interface Unit { items: Item[]; long: number; name: string | null; count: number; tint: string | null; loved: boolean }

/** `grouped`: the order is by series, so they stand in blocks. In any other order it is a plain row, with a cover turned to the front here and there. */
export function standIn(books: readonly Book[], order: readonly number[], grouped = true): Case {
  const units: Unit[] = [], own = new Map<string, number>();
  for (const id of order) { const n = setOf(books[id]!); if (n) own.set(n, (own.get(n) ?? 0) + 1); }
  let last: string | null = null;
  order.forEach((id, slot) => {
    const b = books[id]!, set = setOf(b), loved = grouped && !!b.set?.loved, k = loved ? LOVED : 1, thick = thickOf(b) * (loved ? 1.12 : 1), tall = tallOf(b) * k, wide = tall * 0.667, alone = !set || own.get(set) === 1;
    const joined = grouped && !alone && set === last, faced = grouped ? alone || (!joined && (loved || own.get(set)! < 5)) : slot % 11 === 5, room = (faced ? wide + 0.012 : thick) + AIR;
    last = set;
    const it: Item = { slot, thick, tall, wide, faced, room };
    if (joined || (!grouped && slot)) {
      units.at(-1)!.items.push(it);
      units.at(-1)!.long += room;
    } else units.push({ items: [it], long: room, name: grouped ? set ?? b.title : null, count: alone ? 1 : own.get(set!)!, tint: b.set?.tint ?? null, loved });
  });
  // Laid from the left like words on a line. A block too long for what is left goes on below, and says so again.
  const lay = (width: number) => {
    const rows: { u: Unit; items: Item[]; long: number }[][] = [[]];
    let x = 0;
    units.forEach((u) => {
      if (x > 0 && x + u.long > width && (u.long <= width * 0.5 || width - x < width * 0.2)) { rows.push([]); x = 0; }
      let part = { u, items: [] as Item[], long: 0 };
      rows.at(-1)!.push(part);
      for (const it of u.items) {
        if (x > 0 && x + it.room > width) {
          if (!part.items.length) rows.at(-1)!.pop();
          rows.push([(part = { u, items: [], long: 0 })]);
          x = 0;
        }
        part.items.push(it);
        part.long += it.room;
        x += it.room;
      }
      x += GAP;
    });
    return rows;
  };
  // As narrow as will do for so many shelves, and about as tall as it is wide.
  let width = 0.72, rows = lay(width);
  while (rows.length > ROWS || rows.length * PITCH > width * 1.3) rows = lay((width += 0.02));
  const spots: Spot[] = Array(order.length), blocks: Block[] = [], W = width + 0.03;
  rows.forEach((parts, row) => {
    const y0 = floorOf(row, rows.length), used = parts.reduce((s, p) => s + p.long, 0), slack = Math.max(0, W - 0.016 - used), n = parts.length, gap = n > 1 ? Math.min(0.07, slack / (n - 1)) : 0;
    let x = -W / 2 + 0.008 + (grouped ? (slack - gap * (n - 1)) / 2 : 0);
    for (const p of parts) {
      const from = x;
      for (const it of p.items) {
        const mid = x + it.room / 2;
        spots[it.slot] = { x: mid, y: y0 + it.tall / 2, z: it.faced ? DEEP / 2 - 0.034 : DEEP / 2 - 0.022 - it.wide / 2, row, u: row * W + mid + W / 2, thick: it.thick, tall: it.tall, wide: it.wide, faced: it.faced, tilt: 0 };
        x += it.room;
      }
      blocks.push({ row, from, to: x, name: p.u.name, count: p.u.count, tint: p.u.tint, loved: p.u.loved, id: order[p.items[0]!.slot]! });
      x += gap;
    }
  });
  return { rows: rows.length, width: W, spots, blocks };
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
