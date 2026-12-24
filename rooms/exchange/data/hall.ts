import { shortName } from "./asides.ts";
import { biggestMoves, tapeItems, type TapeItem } from "./floor.ts";
import { moveTone, pct, type PmBar, type PmBars, type PmBoard, type PmMarket, type PmSpan, type PmStatus } from "./polymarket.ts";

/**
 * The Exchange's floor (#823; the big chart since 2026-12-24, when Nikita said the glass columns looked like "tubes of
 * beer"): what the 3D chart and the board under it are made of, worked out from the real reads with no DOM and no
 * three.js, so it is unit tested (hall.test.ts). One market at a time stands on the floor as candlesticks; the marquee
 * over it runs the markets that aren't on the board.
 */

export interface HallView {
  status: "reading" | "live" | "stale" | "failed" | "off";
  /** The market on the big chart. */
  id: string | null;
  chart: PmBars;
  /** How far it moved over the span shown (0 to 1), which gives the hall its colour. */
  move: number | null;
  tape: TapeItem[];
  /** The board's markets, for the screens on the desks. */
  quotes: Quote[];
}

export interface Quote {
  name: string;
  odds: string;
  tone: TapeItem["tone"];
  spark: number[];
}

/** The hall's state word from Polymarket's read. */
export function hallStatus(status: PmStatus, board: Pick<PmBoard, "stale"> | null): HallView["status"] {
  if (status === "ready" && board) return board.stale ? "stale" : "live";
  if (status === "failed") return "failed";
  if (status === "off") return "off";
  return "reading";
}

/** A question's deadline, short: "by Dec 31", "through Dec 25"; "" when it names none. */
export function deadline(q: string): string {
  const m = /\s(by|before|through|in|on)\s+(?:the end of\s+)?([A-Z][a-z]+)(?:\s+(\d{1,2}))?(?:,?\s+\d{4})?\?*$/.exec(q.trim());
  return m ? `${m[1]} ${m[2]!.slice(0, 3)}${m[3] ? ` ${m[3]}` : ""}` : "";
}

/**
 * What each market in a view is called: its short name without the "Will", and its deadline where two would read alike
 * ("US x Iran effective ceasefire continues", through Dec 25 and through Dec 31).
 */
export function labels(markets: readonly Pick<PmMarket, "id" | "question">[]): Map<string, { name: string; note: string }> {
  const names = markets.map((m) => {
    const n = shortName(m.question).replace(/^Will\s+(there\s+be\s+|the\s+)?/, "");
    return n.charAt(0).toUpperCase() + n.slice(1);
  });
  return new Map(markets.map((m, i) => [m.id, { name: names[i]!, note: names.some((n, k) => k !== i && n === names[i]) ? deadline(m.question) : "" }]));
}

/** The floor's own markets: the busiest still open. */
export const floorMarkets = (board: Pick<PmBoard, "top"> | null): PmMarket[] => (board?.top ?? []).filter((m) => !m.closed);

/** What to pin while nothing is: the open markets moving most today, the news before the crowd, at most `n`. */
export function worthPinning(board: PmBoard | null, n: number): PmMarket[] {
  if (!board) return [];
  const pinned = new Set(board.watchlist);
  const seen = new Set<string>();
  return biggestMoves([...board.world, ...board.top].filter((m) => !m.closed && !pinned.has(m.id) && !seen.has(m.id) && seen.add(m.id))).slice(0, n);
}

/** The market the floor opens on: of the busiest, the one with the most to look at today. */
export function leadMarket(markets: readonly PmMarket[]): PmMarket | null {
  const range = (m: PmMarket) => (m.spark.length ? Math.max(...m.spark) - Math.min(...m.spark) : 0);
  return markets.reduce<PmMarket | null>((best, m) => (best === null || range(m) > range(best) + 1e-6 ? m : best), null);
}

export const NO_BARS: PmBars = { from: 0, step: 3600, bars: [] };

export function quotes(board: PmBoard | null): Quote[] {
  const top = floorMarkets(board), named = labels(top);
  return top.map((m) => ({ name: named.get(m.id)!.name, odds: pct(m.prob), tone: moveTone(m.change24h), spark: m.spark }));
}

/** The floor: the chart on it, and the marquee with whatever isn't on the board under it. */
export function hallView(status: PmStatus, board: PmBoard | null, id: string | null, chart: PmBars, move: number | null = null): HallView {
  const on = new Set(floorMarkets(board).map((m) => m.id));
  return { status: hallStatus(status, board), id, chart, move, tape: tapeItems(board, 40).filter((t) => !on.has(t.id)).slice(0, 14), quotes: quotes(board) };
}

/* ── the chart ── */

/** The chart brought up to the board's price: prices for a chart are read less often, and the page must not say two things. */
export function upToNow(chart: PmBars, prob: number | null | undefined): PmBars {
  const last = chart.bars.at(-1);
  if (!last || prob === null || prob === undefined || last[3] === prob) return chart;
  const bar: PmBar = [last[0], Math.max(last[1], prob), Math.min(last[2], prob), prob];
  return { ...chart, bars: [...chart.bars.slice(0, -1), bar] };
}

/** How far a market moved over the span shown: Polymarket's own figure for a day, first bar to last for longer. */
export function spanMove(m: Pick<PmMarket, "change24h"> | null, span: PmSpan, chart: PmBars): number | null {
  if (span === "day") return m?.change24h ?? null;
  const [a, z] = [chart.bars[0], chart.bars.at(-1)];
  return a && z ? z[3] - a[0] : null;
}

/** The prices the chart runs between: its own low and high with air round them, never closer than four points apart. */
export function chartRange(bars: readonly PmBar[]): { lo: number; hi: number } {
  if (!bars.length) return { lo: 0, hi: 1 };
  const low = Math.min(...bars.map((b) => b[2]));
  const high = Math.max(...bars.map((b) => b[1]));
  const span = Math.max(0.04, (high - low) * 1.16);
  const lo = Math.max(0, Math.min(1 - span, (low + high) / 2 - span / 2));
  return { lo, hi: Math.min(1, lo + span) };
}

/** The lines across it: round figures, three to six of them. */
export function gridLines({ lo, hi }: { lo: number; hi: number }): number[] {
  const step = [0.01, 0.02, 0.05, 0.1, 0.2, 0.25].find((s) => (hi - lo) / s <= 5.5) ?? 0.25;
  const out: number[] = [];
  for (let k = Math.max(0, Math.ceil(lo / step - 1e-9)); k * step <= hi + 1e-9; k++) out.push(Math.round(k * step * 100) / 100);
  return out;
}

const HOUR: Intl.DateTimeFormatOptions = { hour: "numeric" };
const DAY: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };

/** When a bar began, in his own time: "9 PM" on a day, "Tue 6 PM" on a week, "Dec 4" on a month. */
export function barWhen({ from, step }: Pick<PmBars, "from" | "step">, i: number): string {
  const at = new Date((from + i * step) * 1000);
  return at.toLocaleString("en-US", step >= 86_400 ? { ...DAY, timeZone: "UTC" } : step > 3600 ? { weekday: "short", ...HOUR } : HOUR);
}

/** One bar in words: "9 PM: 33% to 36%, high 38%, low 31%". */
export function barSays(chart: PmBars, i: number): string {
  const b = chart.bars[i];
  if (!b) return "";
  const [o, h, l, c] = b.map(pct) as [string, string, string, string];
  return h === l ? `${barWhen(chart, i)}: held at ${c}` : `${barWhen(chart, i)}: ${o} to ${c}, high ${h}, low ${l}`;
}

/** The bars that get their time written under them: about `want`, evenly spaced, the last one always. */
export function barTicks(n: number, want: number): number[] {
  if (n < 2) return n ? [0] : [];
  const gap = Math.max(1, Math.round((n - 1) / Math.max(1, want - 1)));
  const out: number[] = [];
  for (let i = n - 1; i >= 0; i -= gap) out.unshift(i);
  return out;
}
