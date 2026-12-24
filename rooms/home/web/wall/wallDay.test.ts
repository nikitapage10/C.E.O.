import { describe, expect, it } from "vitest";
import type { Plan } from "../plans.ts";
import { dayTitle, hourOn, scheduleOf, span } from "./wallDay.ts";

const plan = (n: string, a: number, b: number, leave: number | null = null, theirs = false): Plan => ({ e: { id: n, n, a, b, c: "home" } as Plan["e"], leave, home: null, theirs });
const day = [plan("Haircut", 16, 16.75, 15.6), plan("Dinner", 18.5, 20), plan("Call", 21, 21.5)];

describe("the wall's schedule", () => {
  it("tells the day in order, the drive and the free time included, and fills the height without an overlap", () => {
    const l = scheduleOf(day, 15.2, 266);
    expect(l.map((x) => x.k)).toEqual(["free", "drive", "plan", "free", "plan", "free", "plan"]);
    l.forEach((x, i) => i && expect(x.y).toBeCloseTo(l[i - 1]!.y + l[i - 1]!.h));
    expect(l.at(-1)!.y + l.at(-1)!.h).toBeCloseTo(266);
  });
  it("keeps to the height on a full day: free time goes first, then the last plans, counted", () => {
    const l = scheduleOf(Array.from({ length: 12 }, (_, i) => plan(`Thing ${i}`, 9 + i, 9.5 + i)), 8, 266);
    expect(l.at(-1)!.k).toBe("more");
    expect(l.filter((x) => x.k === "plan").length + l.at(-1)!.n!).toBe(12);
    expect(l.at(-1)!.y + l.at(-1)!.h).toBeLessThanOrEqual(266.01);
  });
  it("does not count someone else's flight as his time, nor the same free hours twice", () => {
    const l = scheduleOf([plan("Alex's flight", 17, 21, null, true), plan("Pick up Alex", 21, 22, 20)], 16, 266);
    expect(l.filter((x) => x.k === "free").map((x) => [x.a, x.b])).toEqual([[16, 17], [17, 20]]);
  });
  it("reads a point on the line as an hour: inside free time that time, on a plan the end of it", () => {
    const l = scheduleOf(day, 15.2, 266), gap = l[3]!, dinner = l[4]!;
    expect(hourOn(l, gap.y + 1, 15.2)).toBe(17);
    expect(hourOn(l, dinner.y + 5, 15.2)).toBe(20);
    expect(hourOn(l, 500, 15.2)).toBe(21.5);
    expect(hourOn([], 40, 15.2)).toBe(15.25);
  });
  it("says how the day stands", () => {
    expect(dayTitle(day, 15.17, true)).toBe("26 minutes free");
    expect(dayTitle(day, 16.2, true)).toBe("Busy until 4:45");
    expect(dayTitle(day, 22, true)).toBe("Free tonight");
    expect(dayTitle([...day, plan("Alex’s flight", 9, 12, null, true)], 0, false)).toBe("Three things tomorrow");
    expect([span(1.75), span(1), span(0.5)]).toEqual(["1 h 45 min", "1 h", "30 min"]);
  });
});
