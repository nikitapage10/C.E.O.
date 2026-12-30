import { describe, expect, it } from "vitest";
import type { Plan } from "../plans.ts";
import { dayTitle, headOf, span } from "./day.ts";

const plan = (n: string, a: number, b: number, leave: number | null = null, theirs = false): Plan => ({ e: { id: n, n, a, b, c: "home" } as Plan["e"], leave, home: null, theirs });
const day = [plan("Haircut", 16, 16.75, 15.6), plan("Dinner", 18.5, 20), plan("Call", 21, 21.5)];

describe("what Home says of the day", () => {
  it("says how the day stands", () => {
    expect(dayTitle(day, 15.17, true)).toBe("26 minutes free");
    expect(dayTitle(day, 16.2, true)).toBe("Busy until 4:45");
    expect(dayTitle(day, 22, true)).toBe("Free tonight");
    expect(dayTitle([...day, plan("Alex’s flight", 9, 12, null, true)], 0, false)).toBe("Three things tomorrow");
    expect([span(1.75), span(1), span(0.5)]).toEqual(["1 h 45 min", "1 h", "30 min"]);
  });
  it("leads with how long he is free, else what is on", () => {
    const h = (hour: number, l: Plan[]) => headOf({ hour, today: "2026-10-14", cal: { day: (d: string) => (d === "2026-10-14" ? l.map((p) => p.e) : []) } } as unknown as Parameters<typeof headOf>[0]);
    expect(h(17.5, [day[1]!])).toMatchObject({ big: "An hour free", small: "Then Dinner at 6:30" });
    expect(h(19, [day[1]!])).toMatchObject({ big: "Dinner", small: "Until 8:00" });
    expect(h(20.5, [])).toMatchObject({ big: "The evening is yours" });
  });
});
