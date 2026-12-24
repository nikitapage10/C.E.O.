import { describe, expect, it } from "vitest";
import { barSays, barTicks, barWhen, chartRange, deadline, floorMarkets, gridLines, hallStatus, hallView, labels, leadMarket, NO_BARS, spanMove, upToNow } from "./hall.ts";
import type { PmBars, PmBoard, PmMarket } from "./polymarket.ts";

const M = (id: string, prob: number, change24h: number | null, volume24h = 1e6, closed = false): PmMarket => ({ id, question: `Will thing ${id} happen by December 31, 2026?`, outcome: "Yes", prob, change24h, volume24h, volume: volume24h * 10, endDate: null, url: null, closed, spark: [] });
const board = (top: PmMarket[], stale = false): PmBoard => ({ ok: true, at: "2026-11-06T06:00:00Z", top, world: [], watch: [], watchlist: [], canPin: false, ...(stale && { stale: true }) });
const BARS: PmBars = {
  from: 1_800_000_000,
  step: 3600,
  bars: [
    [0.33, 0.38, 0.31, 0.36],
    [0.4, 0.4, 0.4, 0.4],
  ],
};

describe("the Exchange's hall (#823, #1370)", () => {
  it("opens on the market with the most to look at today", () => {
    const still = { ...M("1", 0.5, 0), spark: [0.5, 0.5] };
    const lively = { ...M("2", 0.4, 0), spark: [0.3, 0.5, 0.4] };
    expect(leadMarket([still, lively])?.id).toBe("2");
    expect(leadMarket([])).toBeNull();
    expect(floorMarkets(board([M("1", 0.5, 0), M("2", 0.5, 0, 1e6, true)])).map((m) => m.id)).toEqual(["1"]);
    expect(floorMarkets(null)).toEqual([]);
  });

  it("puts the board's markets on the desks' screens", () => {
    const v = hallView("ready", board([M("1", 0.52, 0.03), M("2", 0.2, -0.1), M("3", 0.9, 0, 1e6, true)]), "1", NO_BARS);
    expect(v.quotes.map((q) => [q.odds, q.tone])).toEqual([["52%", "up"], ["20%", "down"]]);
    expect(hallView("idle", null, null, NO_BARS).quotes).toEqual([]);
  });

  it("ends the chart on the price the board shows", () => {
    expect(upToNow(BARS, 0.44).bars).toEqual([BARS.bars[0], [0.4, 0.44, 0.4, 0.44]]);
    expect(upToNow(BARS, 0.4)).toBe(BARS);
    expect(upToNow(NO_BARS, 0.4)).toBe(NO_BARS);
  });

  it("tells two markets with the same name apart by their deadlines", () => {
    expect(deadline("US x Iran effective ceasefire continues through December 25, 2026?")).toBe("through Dec 25");
    expect(deadline("Will Bitcoin dip to $32,500 in December?")).toBe("in Dec");
    expect(deadline("Will J.D. Vance win the 2028 Republican presidential nomination?")).toBe("");
    const l = labels([
      { id: "1", question: "Will the truce hold through December 25, 2026?" },
      { id: "2", question: "Will the truce hold through December 31, 2026?" },
      { id: "3", question: "Will Bitcoin dip to $40,000 by December 31, 2026?" },
      { id: "4", question: "Will there be no change in Fed rates?" },
    ]);
    expect([...l.values()]).toEqual([
      { name: "Truce hold", note: "through Dec 25" },
      { name: "Truce hold", note: "through Dec 31" },
      { name: "Bitcoin dip to $40,000", note: "" },
      { name: "No change in Fed rates", note: "" },
    ]);
  });

  it("says how the read stands", () => {
    expect(hallStatus("ready", board([]))).toBe("live");
    expect(hallStatus("ready", board([], true))).toBe("stale");
    expect(hallStatus("failed", null)).toBe("failed");
    expect(hallStatus("off", null)).toBe("off");
    expect(hallStatus("idle", null)).toBe("reading");
  });

  it("runs the marquee over the markets that aren't on the board, so none is said twice", () => {
    const b = { ...board([M("1", 0.5, 0.02), M("2", 0.4, 0)]), world: [{ ...M("3", 0.3, 0), kind: "world" as const }] } as unknown as PmBoard;
    const v = hallView("ready", b, "1", NO_BARS);
    expect(v).toMatchObject({ status: "live", id: "1", move: null });
    expect(v.tape.map((t) => t.id)).toEqual(["3"]);
  });

  it("keeps the chart inside its scale, never blown up over a point or two, never past 0 or 100", () => {
    expect(chartRange([])).toEqual({ lo: 0, hi: 1 });
    const still = chartRange([[0.5, 0.5, 0.5, 0.5]]);
    expect(still.hi - still.lo).toBeCloseTo(0.04);
    expect(chartRange([[0.01, 0.01, 0.01, 0.01]]).lo).toBe(0);
    expect(chartRange([[0.99, 0.99, 0.99, 0.99]]).hi).toBe(1);
    const wide = chartRange(BARS.bars);
    expect(wide.lo).toBeLessThan(0.31);
    expect(wide.hi).toBeGreaterThan(0.4);
  });

  it("rules it at round figures", () => {
    expect(gridLines({ lo: 0.3, hi: 0.41 })).toEqual([0.3, 0.32, 0.34, 0.36, 0.38, 0.4]);
    expect(gridLines({ lo: 0, hi: 1 })).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1]);
  });

  it("says a bar in words, and which bars get their time", () => {
    expect(barSays(BARS, 0)).toMatch(/: 33% to 36%, high 38%, low 31%$/);
    expect(barSays(BARS, 1)).toMatch(/: held at 40%$/);
    expect(barSays(BARS, 9)).toBe("");
    expect(barWhen({ from: Date.UTC(2026, 11, 4) / 1000, step: 86_400 }, 1)).toBe("Dec 5");
    expect(barTicks(24, 4)).toEqual([7, 15, 23]);
    expect(barTicks(1, 4)).toEqual([0]);
    expect(barTicks(0, 4)).toEqual([]);
  });

  it("takes the day's move from Polymarket and a longer one from the bars", () => {
    expect(spanMove({ change24h: 0.02 }, "day", BARS)).toBe(0.02);
    expect(spanMove({ change24h: 0.02 }, "week", BARS)).toBeCloseTo(0.07);
    expect(spanMove({ change24h: 0.02 }, "month", NO_BARS)).toBeNull();
  });
});
