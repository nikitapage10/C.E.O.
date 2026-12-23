import { describe, expect, it } from "vitest";
import { bookCols, COLUMNS, deadline, floorMarkets, hallStatus, hallView, labels, marketCols, shareWord, standing } from "./hall.ts";
import type { PmPosition } from "./positions.ts";
import type { PmBoard, PmMarket } from "./polymarket.ts";

const M = (id: string, prob: number, change24h: number | null, volume24h = 1e6, closed = false): PmMarket => ({ id, question: `Will thing ${id} happen by December 31, 2026?`, outcome: "Yes", prob, change24h, volume24h, volume: volume24h * 10, endDate: null, url: null, closed, spark: [] });
const board = (top: PmMarket[], stale = false): PmBoard => ({ ok: true, at: "2026-11-06T06:00:00Z", top, world: [], watch: [], watchlist: [], canPin: false, ...(stale && { stale: true }) });

describe("the Exchange's hall (#823, #1370)", () => {
  it("fills a column to each market's chance, with yesterday's level, the move and its share of the money", () => {
    const cols = marketCols(floorMarkets(board([M("1", 0.62, 0.07, 4e6), M("2", 0.3, -0.03, 1e6), M("3", 0.5, 0, 2e6, true), M("4", 0.1, null, 2e6)])));
    expect(cols.map((c) => c.id)).toEqual(["1", "2", "4"]);
    expect(cols[0]).toMatchObject({ odds: "62%", fill: 0.62, move: "▲7", tone: "up", share: 1, name: "Thing 1 happen", note: "" });
    expect(cols[0]!.was).toBeCloseTo(0.55);
    expect(cols[1]).toMatchObject({ move: "▼3", tone: "down", share: 0.25 });
    expect(cols[1]!.was).toBeCloseTo(0.33);
    expect(cols[2]).toMatchObject({ move: "", tone: "flat", was: null });
  });

  it("has room for only so many columns, and none before Polymarket answers", () => {
    const many = Array.from({ length: 12 }, (_, i) => M(String(i + 1), 0.5, 0.01));
    expect(marketCols(many)).toHaveLength(COLUMNS);
    expect(marketCols(many, 4)).toHaveLength(4);
    expect(marketCols(floorMarkets(null))).toEqual([]);
  });

  it("tells two markets with the same name apart by their deadlines", () => {
    expect(deadline("US x Iran effective ceasefire continues through December 25, 2026?")).toBe("through Dec 25");
    expect(deadline("Will Bitcoin dip to $32,500 in December?")).toBe("in Dec");
    expect(deadline("Will J.D. Vance win the 2028 Republican presidential nomination?")).toBe("");
    const l = labels([
      { id: "1", question: "Will the truce hold through December 25, 2026?" },
      { id: "2", question: "Will the truce hold through December 31, 2026?" },
      { id: "3", question: "Will Bitcoin dip to $40,000 by December 31, 2026?" },
    ]);
    expect([...l.values()]).toEqual([
      { name: "Truce hold", note: "through Dec 25" },
      { name: "Truce hold", note: "through Dec 31" },
      { name: "Bitcoin dip to $40,000", note: "" },
    ]);
  });

  it("always stands the chosen market, in the last place when it isn't among the first few", () => {
    const ms = ["1", "2", "3", "4"].map((id) => M(id, 0.5, 0));
    expect(standing(ms, null, 3).map((m) => m.id)).toEqual(["1", "2", "3"]);
    expect(standing(ms, "2", 3).map((m) => m.id)).toEqual(["1", "2", "3"]);
    expect(standing(ms, "4", 3).map((m) => m.id)).toEqual(["1", "2", "4"]);
    expect(standing(ms, "gone", 3)).toHaveLength(3);
  });

  it("says how the read stands", () => {
    expect(hallStatus("ready", board([]))).toBe("live");
    expect(hallStatus("ready", board([], true))).toBe("stale");
    expect(hallStatus("failed", null)).toBe("failed");
    expect(hallStatus("off", null)).toBe("off");
    expect(hallStatus("idle", null)).toBe("reading");
  });

  it("runs the marquee over the markets that aren't on the floor, so none is said twice", () => {
    const b = board([M("1", 0.5, 0.02), M("2", 0.4, 0), M("3", 0.3, 0)]);
    const v = hallView("ready", b, marketCols(b.top, 2));
    expect(v.cols.map((c) => c.id)).toEqual(["1", "2"]);
    expect(v.tape.map((t) => t.id)).toEqual(["3"]);
  });

  // Made-up fixture sizes: plain numbers, only ever turned into shares.
  const P = (market: string, value: number, pnl: number, o: Partial<PmPosition> = {}): PmPosition => ({ market, outcome: "Yes", url: null, short: false, contracts: 1, avgPrice: 0.5, value, cost: value - pnl, pnl, pnlPct: null, realized: 0, expired: false, ...o });

  it("stands the open positions by their share of the book, biggest first, never a figure (#988)", () => {
    const cols = bookCols("live", [P("Small one?", 10, -1), P("Will the big one happen by December 31, 2026?", 30, 2, { short: true, outcome: "Kings" }), P("Gone one?", 50, 0, { expired: true }), P("Flat one?", 10, 0)], false);
    expect(cols.map((c) => c.name)).toEqual(["Will the big one happen", "Small one", "Flat one"]);
    expect(cols[0]).toMatchObject({ side: "Short Kings", fill: 0.6, odds: "60%", tone: "up", was: null });
    expect(cols[1]).toMatchObject({ fill: 0.2, tone: "down" });
    expect(cols[2]!.tone).toBe("flat");
    expect(JSON.stringify(cols)).not.toMatch(/\$|"value"|"pnl"|"cost"/);
    expect(shareWord(0.001)).toBe("<1%");
    expect(bookCols("live", Array.from({ length: COLUMNS + 3 }, (_, i) => P(`M${i}?`, 1 + i, 0)), false)).toHaveLength(COLUMNS);
    expect(bookCols("live", null, false)).toEqual([]);
  });

  it("stands positions only when the book is live, and flattens their way while Hide is on (#988)", () => {
    const ps = [P("One?", 5, 1), P("Two?", 5, -1)];
    for (const s of ["signed-out", "waiting", "failed", "off", "idle"] as const) expect(bookCols(s, ps, false)).toEqual([]);
    expect(bookCols("live", ps, false).map((c) => c.tone)).toEqual(["up", "down"]);
    expect(bookCols("live", ps, true).map((c) => c.tone)).toEqual(["flat", "flat"]);
  });
});
