import { describe, expect, it } from "vitest";
import { DEFAULT_GYM_PLAN } from "../../../api/_haven/gymShape.ts";
import { gymToday, readGymView } from "./gym.ts";

/** What Home shows of the Gym, Monkey Bars (#660, #1382). Made-up programs only. */

const brief = { n: "Muscle", w: 3, min: 40, days: ["2026-11-02", "2026-11-04", "2026-11-06"] };

describe("the Gym on Home", () => {
  it("says today's workout, then the next one, then where to begin", () => {
    expect(gymToday({ brief, done: [] }, "2026-11-02")).toEqual({ title: "Muscle", line: "Today, about 40 minutes. 0 of 3 done this week.", button: "Start with Bongo" });
    expect(gymToday({ brief, done: ["2026-11-02"] }, "2026-11-02").line).toBe("Done today. 1 of 3 done this week.");
    expect(gymToday({ brief, done: ["2026-11-02"] }, "2026-11-03").line).toBe("Next on Wednesday, about 40 minutes. 1 of 3 done this week.");
    expect(gymToday({ brief: null, done: [] }, "2026-11-03").title).toBe("Pick a goal");
  });

  it("reads a view only when its plan checks out, and keeps only real days", () => {
    const view = { plan: DEFAULT_GYM_PLAN, isDefault: true, week: { start: "2026-11-02T07:00:00Z", done: [{ bad: 1 }] }, weeks: [0, 1, "x"], bars: { brief: { ...brief, days: ["2026-11-04", 7, "soon"] }, done: ["2026-11-02", null] } };
    expect(readGymView(view)).toMatchObject({ isDefault: true, week: { done: [] }, weeks: [0, 1], bars: { brief: { n: "Muscle", days: ["2026-11-04"] }, done: ["2026-11-02"] } });
    expect(readGymView({ ...view, bars: undefined })?.bars).toEqual({ brief: null, done: [] });
    expect(readGymView({ plan: { v: 1 }, week: { start: "x", done: [] } })).toBeNull();
  });
});
