import { shortName } from "./asides.ts";
import { moveTone, pct, type PmBoard, type PmMarket } from "./polymarket.ts";

/**
 * The Exchange (#430; the trade floor since #823): what its marquee, its headline and the book's figures are made of,
 * worked out from the real reads with no DOM, so it is unit tested (floor.test.ts). The 3D floor's own shape is in
 * hall.ts.
 */

/** Whole points moved on the day, sign kept; null when Polymarket didn't say. */
export const movePts = (c: number | null) => (c === null ? null : Math.round(c * 100));

/* ── the book ── */

export interface BookIn {
  value: number;
  cost: number;
  pnl: number;
  pnlPct: number | null;
  contracts: number;
  avgPrice: number | null;
}

/** A position's return in percent: Polymarket's figure when it sent one, else P&L over cost. */
export function returnPct(p: Pick<BookIn, "pnl" | "cost" | "pnlPct">): number {
  if (p.pnlPct !== null && Number.isFinite(p.pnlPct)) return p.pnlPct;
  return Math.abs(p.cost) > 0 ? (p.pnl / Math.abs(p.cost)) * 100 : 0;
}

/** How many are above water (in profit), under it (at a loss) and on it (flat). */
export function waterline(ps: readonly Pick<BookIn, "pnl">[]): { above: number; under: number; flat: number } {
  let above = 0;
  let under = 0;
  for (const p of ps) {
    if (p.pnl >= 0.005) above++;
    else if (p.pnl <= -0.005) under++;
  }
  return { above, under, flat: ps.length - above - under };
}

/** The price a position marks at now, per contract: its value over its size. */
export const nowPrice = (p: Pick<BookIn, "value" | "contracts">): number | null => (p.contracts > 0 ? Math.max(0, Math.min(1, p.value / p.contracts)) : null);

/** Each open position's share of the book's worth, 0..1; an expired one has none. */
export function bookShares<P extends Pick<BookIn, "value"> & { expired: boolean }>(ps: readonly P[]): Map<P, number> {
  const open = ps.filter((p) => !p.expired);
  const size = (p: P) => (Number.isFinite(p.value) ? Math.abs(p.value) : 0);
  const total = open.reduce((x, p) => x + size(p), 0);
  return new Map(open.map((p) => [p, total > 0 ? size(p) / total : 1 / open.length]));
}

/* ── the marquee ── */

export interface TapeItem {
  id: string;
  name: string;
  odds: string;
  /** "▲7", "▼3", "" when it held or Polymarket didn't say. */
  move: string;
  tone: "up" | "down" | "flat";
  url: string | null;
}

/** The marquee's run: the world-moving markets first, then the busiest, each once, at most `max`. */
export function tapeItems(board: Pick<PmBoard, "top" | "world"> | null, max = 16): TapeItem[] {
  if (!board) return [];
  const seen = new Set<string>();
  const out: TapeItem[] = [];
  for (const m of [...board.world, ...board.top]) {
    if (seen.has(m.id) || m.closed || out.length >= max) continue;
    seen.add(m.id);
    const t = moveTone(m.change24h);
    const pts = Math.abs(movePts(m.change24h) ?? 0);
    out.push({ id: m.id, name: shortName(m.question), odds: pct(m.prob), move: t === "flat" || pts === 0 ? "" : `${t === "up" ? "▲" : "▼"}${pts}`, tone: pts === 0 ? "flat" : t, url: m.url });
  }
  return out;
}

/** The floor's headline word: moving when anything moved a point or more today, quiet when nothing did. */
export function floorWord(board: Pick<PmBoard, "top" | "world"> | null): "moving" | "quiet" | "waiting" {
  if (!board || (!board.top.length && !board.world.length)) return "waiting";
  return [...board.top, ...board.world].some((m) => m.change24h !== null && Math.abs(m.change24h) >= 0.01) ? "moving" : "quiet";
}

/** The markets that moved a point or more today, biggest move first. */
export const biggestMoves = <M extends Pick<PmMarket, "change24h">>(markets: readonly M[]): M[] => markets.filter((m) => m.change24h !== null && Math.abs(m.change24h) >= 0.01).sort((a, b) => Math.abs(b.change24h!) - Math.abs(a.change24h!));
