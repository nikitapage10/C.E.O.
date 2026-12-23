import { describe, expect, it } from "vitest";
import { CatWalk, type Spot } from "./catWalk.ts";

/** Myshka on the Pets page (#1369): Nikita saw him slide and spin on the spot, so neither may come back. */
const G = { pace: 3, gather: 3 }, dt = 1 / 60;
const walk = (from: Spot, to: Spot, hold = 0) => {
  const w = new CatWalk(from), seen: { v: number; moved: number; turned: number; heading: number; way: number }[] = [];
  w.go(to, hold);
  for (let i = 0; i < 3000 && !w.there; i++) {
    const a = w.at;
    w.step(dt, G);
    seen.push({ v: w.speed, moved: Math.hypot(w.at.x - a.x, w.at.z - a.z) / dt, turned: Math.abs(w.at.heading - a.heading), heading: w.at.heading, way: Math.atan2(w.at.x - a.x, w.at.z - a.z) });
  }
  return { w, seen };
};
const cases: [string, Spot, Spot][] = [
  ["straight on", { x: 0, z: 4, heading: Math.PI / 2 }, { x: 8, z: 4, heading: 1.1 }],
  ["back the way he came", { x: 12, z: 4, heading: 1.1 }, { x: -12, z: 7, heading: -1.2 }],
  ["a short hop to one side", { x: 0, z: 4, heading: 1 }, { x: 3, z: 7, heading: -0.6 }],
];

describe("Myshka's walk", () => {
  it.each(cases)("%s: gets there facing the right way", (_n, a, b) => {
    const { w } = walk(a, b);
    expect(w.there).toBe(true);
    expect(w.at.x).toBeCloseTo(b.x, 1);
    expect(w.at.z).toBeCloseTo(b.z, 1);
    expect(Math.cos(w.at.heading - b.heading)).toBeGreaterThan(0.97);
  });

  it.each(cases)("%s: moves at the speed his paws are told, goes the way he faces, and never spins on the spot", (_n, a, b) => {
    const { seen } = walk(a, b);
    for (const s of seen.slice(0, -1)) {
      expect(Math.abs(s.moved - s.v)).toBeLessThan(0.25);
      if (s.v < 0.05) expect(s.turned).toBe(0);
      if (s.v > 1) expect(Math.cos(s.heading - s.way)).toBeGreaterThan(0.8);
    }
    expect(Math.max(...seen.map((s) => s.v))).toBeLessThanOrEqual(G.pace);
  });

  it("gets up before he goes", () => {
    const { seen } = walk(cases[0]![1], cases[0]![2], 0.5);
    expect(seen.slice(0, 28).every((s) => s.moved === 0 && s.v === 0)).toBe(true);
  });
});
