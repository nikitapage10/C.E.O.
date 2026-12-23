import { shortName } from "./asides.ts";
import { biggestMoves, tapeItems, type TapeItem } from "./floor.ts";
import { moveTone, pct, type PmBoard, type PmMarket, type PmStatus } from "./polymarket.ts";

/**
 * The Exchange's hall (#823, glass columns since #1370): what the 3D floor is built from, worked out from the real reads
 * with no DOM and no three.js, so it is unit tested (hall.test.ts). Each of the day's busiest markets is a glass column on
 * the floor, filled to its chance, with a ring where it stood yesterday; the marquee behind them runs the markets that
 * aren't on the floor, so nothing is said twice. His own positions never stand here: they are rows further down.
 */

/** How many columns the floor holds, and how many a phone's width does. */
export const COLUMNS = 7;
export const PHONE_COLUMNS = 4;

export type Tone = "up" | "down" | "flat";

export interface HallCol {
  id: string;
  /** The market's short name. */
  name: string;
  /** Its deadline ("by Dec 31"), where another market in the view has the same name; else "". */
  note: string;
  /** The full question, for the tag's title. */
  question: string;
  /** The figure over the column: the chance ("42%"). */
  odds: string;
  /** How full the column stands, 0..1. */
  fill: number;
  /** Where it stood a day ago, 0..1; null when Polymarket didn't say. */
  was: number | null;
  /** "▲7", "▼3", "" when it held or Polymarket didn't say. */
  move: string;
  tone: Tone;
  /** Its day's money against the busiest beside it, 0..1: how wide the column is. */
  share: number;
}

export interface HallView {
  status: "reading" | "live" | "stale" | "failed" | "off";
  cols: HallCol[];
  tape: TapeItem[];
}

/** The hall's state word from Polymarket's read. */
export function hallStatus(status: PmStatus, board: Pick<PmBoard, "stale"> | null): HallView["status"] {
  if (status === "ready" && board) return board.stale ? "stale" : "live";
  if (status === "failed") return "failed";
  if (status === "off") return "off";
  return "reading";
}

const unit = (x: number) => Math.min(1, Math.max(0, x));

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
    const n = shortName(m.question).replace(/^Will\s+(the\s+)?/, "");
    return n.charAt(0).toUpperCase() + n.slice(1);
  });
  return new Map(markets.map((m, i) => [m.id, { name: names[i]!, note: names.some((n, k) => k !== i && n === names[i]) ? deadline(m.question) : "" }]));
}

/** Markets as columns, in the order given, each as wide as its share of the day's money among them. */
export function marketCols(markets: readonly PmMarket[], n = COLUMNS): HallCol[] {
  const list = markets.slice(0, n);
  const called = labels(list);
  const max = list.reduce((x, m) => Math.max(x, m.volume24h), 0);
  return list.map((m) => {
    const pts = Math.abs(Math.round((m.change24h ?? 0) * 100));
    const t = pts === 0 ? "flat" : moveTone(m.change24h);
    return {
      id: m.id,
      ...called.get(m.id)!,
      question: m.question,
      odds: pct(m.prob),
      fill: unit(m.prob),
      was: m.change24h === null ? null : unit(m.prob - m.change24h),
      move: t === "flat" ? "" : `${t === "up" ? "▲" : "▼"}${pts}`,
      tone: t,
      share: max > 0 ? unit(m.volume24h / max) : 0,
    };
  });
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

/** The hall for a view: its columns, and the marquee with whatever isn't standing on the floor. */
export function hallView(status: PmStatus, board: PmBoard | null, cols: HallCol[]): HallView {
  const on = new Set(cols.map((c) => c.id));
  return { status: hallStatus(status, board), cols, tape: tapeItems(board, 40).filter((t) => !on.has(t.id)).slice(0, 14) };
}
