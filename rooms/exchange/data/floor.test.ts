import { describe, expect, it } from "vitest";
import { biggestMoves, bookShares, floorWord, nowPrice, returnPct, tapeItems, waterline } from "./floor.ts";
import type { PmMarket, PmWorld } from "./polymarket.ts";

const M = (id: string, prob: number, change24h: number | null, volume24h = 1e6): PmMarket => ({ id, question: `Will thing ${id} happen by December 31, 2026?`, outcome: "Yes", prob, change24h, volume24h, volume: volume24h * 10, endDate: null, url: null, closed: false, spark: [] });

describe("the Exchange's floor (#430)", () => {
  it("runs the marquee over the world's markets first, then the busiest, each once, with no closed market", () => {
    const w: PmWorld = { ...M("7", 0.62, 0.07), kind: "geopolitics" };
    const items = tapeItems({ world: [w], top: [M("7", 0.62, 0.07), M("8", 0.3, -0.03), { ...M("9", 0.1, 0), closed: true }] });
    expect(items.map((i) => i.id)).toEqual(["7", "8"]);
    expect(items[0]).toMatchObject({ odds: "62%", move: "▲7", tone: "up", name: "Will thing 7 happen" });
    expect(items[1]!.move).toBe("▼3");
    expect(tapeItems(null)).toEqual([]);
  });

  it("says the floor is moving, quiet or waiting, from the real moves only", () => {
    expect(floorWord(null)).toBe("waiting");
    expect(floorWord({ top: [M("1", 0.5, 0.002)], world: [] })).toBe("quiet");
    expect(floorWord({ top: [M("1", 0.5, -0.02)], world: [] })).toBe("moving");
    expect(biggestMoves([M("1", 0.5, 0.02), M("2", 0.5, -0.06), M("3", 0.5, 0.004), M("4", 0.5, null)]).map((m) => m.id)).toEqual(["2", "1"]);
  });

  it("reads the return and the waterline as before (#387)", () => {
    expect(returnPct({ pnl: 10, cost: 100, pnlPct: 12.5 })).toBe(12.5);
    expect(returnPct({ pnl: 10, cost: 100, pnlPct: null })).toBeCloseTo(10);
    expect(nowPrice({ value: 30, contracts: 40 })).toBe(0.75);
    expect(nowPrice({ value: 30, contracts: 0 })).toBeNull();
    expect(waterline([{ pnl: 2 }, { pnl: -1 }, { pnl: 0 }])).toEqual({ above: 1, under: 1, flat: 1 });
  });

  it("shares the book out among what is still open, by worth", () => {
    const P = (value: number, expired = false) => ({ value, expired });
    const [a, b, gone] = [P(30), P(10), P(50, true)];
    expect([...bookShares([a, b, gone]).values()]).toEqual([0.75, 0.25]);
    expect([...bookShares([P(0), P(0)]).values()]).toEqual([0.5, 0.5]);
    expect(bookShares([]).size).toBe(0);
  });
});
