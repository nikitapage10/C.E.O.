import { describe, expect, it, vi } from "vitest";
import { even, STEPS, ways, web } from "./flow.ts";

vi.mock("@ceo/engine/web/lite.ts", () => ({ liteStep: () => 0, isLite: () => false }));

const FLOORS = ["tower", "boardroom", "ideas", "show", "invoices", "costs"] as const;

describe("the Spire's nanites and threads", () => {
  it("keeps every way real, short enough for its texture, and quiet", () => {
    for (const f of FLOORS)
      for (const n of [0, 1, 20]) {
        const all = ways(f, {}, n, false);
        expect(all.length).toBeGreaterThan(0);
        for (const w of all) {
          expect(even(w.at)).toHaveLength(STEPS);
          expect(even(w.at).flat().every(Number.isFinite)).toBe(true);
          expect(w.thread).toBeLessThanOrEqual(0.36);
        }
        expect(all.reduce((s, w) => s + w.n, 0)).toBeLessThan(1000);
      }
  });

  it("paces a way evenly from end to end", () => {
    const p = even([[0, 0, 0], [1, 0, 0], [10, 0, 0]]);
    expect(p[0]).toEqual([0, 0, 0]);
    expect(p.at(-1)![0]).toBeCloseTo(10);
    for (let i = 1; i < p.length; i++) expect(p[i]![0] - p[i - 1]![0]).toBeCloseTo(10 / (STEPS - 1));
  });

  it("joins every neuron, each pair once", () => {
    const { spots, pairs } = web(30, 4);
    expect(new Set(pairs.flat()).size).toBe(spots.length);
    expect(new Set(pairs.map((p) => p.join())).size).toBe(pairs.length);
  });

  it("turns the thread of a floor that needs him", () => {
    const hot = (needs: object) => ways("tower", needs, 0, false).filter((w) => w.color === "#ff8d64").length;
    expect([hot({}), hot({ invoices: true, costs: true })]).toEqual([0, 2]);
  });
});
