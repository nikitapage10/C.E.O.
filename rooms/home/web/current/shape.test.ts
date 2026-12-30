import { describe, expect, it } from "vitest";
import { heightAt, hourAt, hoursOf, liftAt, shapeOf, xOf, type Frame, type Knot } from "./shape.ts";

const knot = (id: string, a: number, b: number, more: Partial<Knot> = {}): Knot => ({ id, a, b, w: 130, h: 40, ...more });
const frame = (l: Knot[], hour: number | null, more: Partial<Frame> = {}): Frame => ({ W: 1400, H: 520, ...hoursOf(l, hour, false), mid: 300, swing: 70, loose: 80, tight: 20, keep: [], pad: 50, ...more });
const meet = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

describe("the shape of the day on the current", () => {
  const day = [knot("a", 9, 10), knot("b", 10, 10.5), knot("c", 10.5, 11), knot("d", 13, 14, { next: true, w: 260, h: 56 }), knot("e", 18, 20)];

  it("draws the light together where something is booked", () => {
    const f = frame(day, 12), s = shapeOf(day, f);
    const at = (h: number) => s.run[Math.round(((xOf(f, h) - s.x0) / (s.x1 - s.x0)) * (s.run.length / 3 - 1)) * 3 + 1]!;
    expect(at(13.5)).toBeLessThan(at(16) * 0.6);
  });

  it("names every plan once, in words that never lie over each other or over the title", () => {
    const keep = [{ x: 50, y: 20, w: 560, h: 150 }], s = shapeOf(day, frame(day, 12, { keep }));
    expect([...s.labels, ...s.bare].map((l) => l.id).sort()).toEqual(["a", "b", "c", "d", "e"]);
    s.labels.forEach((l, i) => {
      expect(meet(l, keep[0]!)).toBe(false);
      for (const m of s.labels.slice(i + 1)) expect(meet(l, m)).toBe(false);
      expect(l.x).toBeGreaterThanOrEqual(0);
      expect(l.x + l.w).toBeLessThanOrEqual(1400);
    });
  });

  it("knows the hour under a place, and holds a day with nothing in it", () => {
    const f = frame(day, 12);
    expect(hourAt(f, xOf(f, 15.25))).toBeCloseTo(15.25);
    const none = shapeOf([], frame([], 9));
    expect(none.labels).toEqual([]);
    expect(Number.isFinite(heightAt(none, 700))).toBe(true);
  });

  it("is pulled as far as it is held, comes back to its own way beside it, and two close pulls never add up", () => {
    const l = [{ x: 500, dy: -60 }];
    expect(liftAt(l, 500, 1400)).toBeCloseTo(-60);
    expect(Math.abs(liftAt(l, 900, 1400))).toBeLessThan(0.5);
    expect(liftAt([...l, { x: 505, dy: -60 }], 502, 1400)).toBeGreaterThanOrEqual(-60);
    expect(liftAt([], 500, 1400)).toBe(0);
  });
});
