import { create } from "zustand";
import { PATH, readBars, type PmBars, type PmMarket, type PmSpan } from "./polymarket.ts";

/**
 * The big chart's bars. The day comes with the board and moves with it every minute; a week and a month are asked for
 * when he picks them (GET /api/exchange-markets?market=…&span=…) and kept while the page is open, ten minutes at most.
 */

const KEEP_MS = 10 * 60_000;
type Kept = { at: number; bars: PmBars | "reading" | "failed" };

const useCharts = create<{ got: Readonly<Record<string, Kept>> }>(() => ({ got: {} }));
const keyOf = (id: string, span: PmSpan) => `${id}:${span}`;

async function ask(id: string, span: PmSpan): Promise<void> {
  const key = keyOf(id, span);
  const put = (bars: Kept["bars"]) => useCharts.setState((s) => ({ got: { ...s.got, [key]: { at: Date.now(), bars } } }));
  const had = useCharts.getState().got[key];
  if (had && had.bars !== "failed" && Date.now() - had.at < KEEP_MS) return;
  // An old chart stays up while a fresh one is read.
  if (!had || had.bars === "failed") put("reading");
  try {
    const res = await fetch(`${PATH}?market=${id}&span=${span}`, { headers: { Accept: "application/json" }, credentials: "same-origin" });
    put((res.ok && readBars(await res.json())) || "failed");
  } catch {
    put("failed");
  }
}

/** Asks for a week or a month of a market, unless it is already here. */
export function needChart(id: string | null, span: PmSpan): void {
  if (id && span !== "day") void ask(id, span);
}

/** A market's bars over a span, or how the read stands. */
export function useChart(m: PmMarket | null, span: PmSpan): PmBars | "reading" | "failed" {
  const kept = useCharts((s) => (m ? s.got[keyOf(m.id, span)] : undefined));
  if (!m) return "reading";
  if (span === "day") return m.bars?.bars.length ? m.bars : "failed";
  return kept?.bars ?? "reading";
}
