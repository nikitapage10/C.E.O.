import { expect, it } from "vitest";
import type { Ev } from "../calendar.ts";
import { bendAt, gripsOf, pulled, settled } from "./pull.ts";

const ev = (id: string, a: number, b: number, n = id): Ev => ({ id, d: "2026-12-30", a, b, n, c: "busy" });

it("offers what has begun and now, never what is ahead", () => {
  const g = gripsOf([ev("call", 9, 10), ev("dentist", 11.5, 12), ev("dinner", 19, 20)], { call: { u: -0.6, t: 9, n: "call" } }, 14);
  expect(g.map((x) => x.k)).toEqual(["call", "dentist", "n840"]);
  expect(g[0]!.mark?.u).toBe(-0.6);
  expect(g[2]!.now).toBe(true);
});
it("shows a mark Skippy made on its plan once, and one on its own as itself", () => {
  const g = gripsOf([ev("g-1", 9, 10, "Call with the label")], { s560: { u: -0.7, t: 9.33, n: "label call" }, s780: { u: 0.7, t: 13, n: "Walk" } }, 14);
  expect(g.map((x) => [x.k, x.n])).toEqual([["s560", "Call with the label"], ["s780", "Walk"], ["n840", undefined]]);
});
it("goes up for up, no further than all the way, and level near the middle", () => {
  expect(pulled(0, -50, 100)).toBe(0.5);
  expect(pulled(0.5, 400, 100)).toBe(-1);
  expect(settled(0.1)).toBeCloseTo(0);
  expect(settled(-0.456)).toBe(-0.46);
});
it("bends to each mark exactly and is level away from them", () => {
  const m = [{ t: 9, u: -0.6 }, { t: 11, u: 0.8 }, { t: 18, u: 0.5 }];
  for (const x of m) expect(bendAt(m, x.t)).toBeCloseTo(x.u);
  expect(bendAt(m, 6)).toBeCloseTo(0);
  expect(bendAt(m, 14.5)).toBeCloseTo(0);
  expect(bendAt(m, 21)).toBeCloseTo(0);
  expect(bendAt([], 9)).toBeCloseTo(0);
  for (let t = 5; t < 23; t += 0.05) expect(Math.abs(bendAt(m, t + 0.05) - bendAt(m, t))).toBeLessThan(0.1);
});
