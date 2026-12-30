import { describe, expect, it } from "vitest";
import { acted } from "./acts.ts";
import { parts, roomy } from "./felt.ts";

describe("light sewn into a piece of felt (#1393)", () => {
  it("reads every way a color is written", () => {
    expect(parts("#fff")).toEqual([255, 255, 255, 1]);
    expect(parts("#ff8a2a")).toEqual([255, 138, 42, 1]);
    expect(parts("#ff8a2a80").map((n) => +n.toFixed(2))).toEqual([255, 138, 42, 0.5]);
    expect(parts("rgba(110,255,225,.35)")).toEqual([110, 255, 225, 0.35]);
  });
  it("gives a light room to fade out, but never a sheet far larger than its piece", () => {
    expect(roomy([-1, -1, 1, 1], [{ p: [[0.9, 0]], glow: 0.4 }])).toEqual([-1, -1, 1.3, 1]);
    expect(roomy([-1, -1, 1, 1], [{ p: [[0.9, 0]], glow: 5 }])[2]).toBeCloseTo(1.8);
    expect(roomy([-1, -1, 1, 1], [{ p: [[3, 0]] }])).toEqual([-1, -1, 1, 1]);
  });
});

describe("a blow (#1393)", () => {
  it("stops level, so what is swung stays above the ground", () => {
    for (let t = 0; t < 12; t += 1 / 30) {
      const p = acted([[0, "swing"]], t, 0);
      expect(p.b + p.eb + p.prop + p.lean).toBeGreaterThan(-0.05);
    }
  });
});
