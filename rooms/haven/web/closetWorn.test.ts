import { describe, expect, it } from "vitest";
import type { ClosetItem } from "./closet.ts";
import { SAMPLES } from "./closetSamples.ts";
import { monthBy, wearSum, weeksOf, wornOn } from "./closetWorn.ts";

const with_ = (worn: Record<number, string[]>): ClosetItem[] => SAMPLES.map((i, n) => ({ ...i, worn: worn[n] ?? [] }));

describe("the wear log", () => {
  it("lays a month out from Sunday", () => {
    const w = weeksOf("2026-12");
    expect(w[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(w.flat().filter(Boolean)).toHaveLength(31);
    expect([monthBy("2026-12", 1), monthBy("2026-01", -1)]).toEqual(["2027-01", "2025-12"]);
  });
  it("reads a day back top to toe", () => {
    const order = ["outer", "top", "dress", "bottom", "shoes", "accessory"];
    const got = wornOn(SAMPLES.map((i) => ({ ...i, worn: ["2026-12-20"] })), "2026-12-20").map((i) => order.indexOf(i.category));
    expect(got).toEqual(got.toSorted((a, b) => a - b));
    expect(wornOn(SAMPLES, "2026-12-20")).toEqual([]);
  });
  it("counts what's used, worn most and left waiting", () => {
    const items = with_({ 0: ["2026-12-01", "2026-12-20"], 1: ["2026-08-01"], 2: ["2026-12-19"] });
    const s = wearSum(items, "2026-12-23");
    expect(s.used).toBe(2);
    expect(s.most.map((i) => i.id)).toEqual([items[0]!.id]);
    expect(s.waiting[0]!.days).toBeNull();
    expect(wearSum(items.slice(0, 3), "2026-12-23").waiting).toEqual([{ item: items[1], days: 144 }]);
  });
});
