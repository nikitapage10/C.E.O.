import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { d20, lying, throwD20 } from "./islandDie.ts";

describe("the island's d20", () => {
  const { faces } = d20();

  it("has every number once, opposite faces adding to 21", () => {
    expect(faces.map((f) => f.n).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    for (const f of faces) expect(faces.find((q) => q.out.dot(f.out) < -0.99)!.n).toBe(21 - f.n);
  });

  it("stops with the thrown number up, the right way round for whoever looks", () => {
    for (const away of [new Vector3(0, 0, -1), new Vector3(1, 0, 0)])
      for (const f of faces) {
        const q = lying(f, away);
        const tops = faces.map((x) => ({ n: x.n, y: x.out.clone().applyQuaternion(q).y })).sort((a, b) => b.y - a.y);
        expect(tops[0]!.n).toBe(f.n);
        expect(tops[0]!.y).toBeCloseTo(1);
        expect(f.top.clone().applyQuaternion(q).dot(away)).toBeCloseTo(1);
      }
  });

  it("throws only 1 to 20, and all of them", () => {
    const seen = new Set(Array.from({ length: 2000 }, throwD20));
    expect([...seen].sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
});
