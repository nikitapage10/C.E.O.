import { describe, expect, it } from "vitest";
import { COLUMNS, deadline, floorMarkets, hallStatus, hallView, labels, marketCols } from "./hall.ts";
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
});
