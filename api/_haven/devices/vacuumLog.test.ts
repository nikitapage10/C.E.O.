import { describe, expect, it } from "vitest";
import { partsOf, recordOf, summaryOf, weekStarts } from "./vacuumLog.ts";

describe("what the vacuum remembers", () => {
  it("reads the totals and the newest clean, in either shape Roborock sends", () => {
    const totals = { count: 21, hours: 10, m2: 320 };
    expect(summaryOf({ clean_time: 36_000, clean_area: 320_000_000, clean_count: 21, records: [1_766_300_000, 1_766_400_000] })).toEqual({ totals, starts: [1_766_400_000, 1_766_300_000] });
    expect(summaryOf([36_000, 320_000_000, 21, [1_766_400_000, 1_766_300_000]])).toEqual({ totals, starts: [1_766_400_000, 1_766_300_000] });
    expect(summaryOf([])).toEqual({ starts: [] });
    expect(summaryOf("ok")).toEqual({ starts: [] });
  });

  it("reads the past week's cleans, and always the newest", () => {
    const now = 1_766_400_000, day = 86_400;
    expect(weekStarts([now - day, now - 6 * day, now - 8 * day], now * 1000)).toEqual([now - day, now - 6 * day]);
    expect(weekStarts([now - 30 * day, now - 40 * day], now * 1000)).toEqual([now - 30 * day]);
    expect(weekStarts(Array.from({ length: 20 }, (_, i) => now - i * 3600), now * 1000)).toHaveLength(14);
  });

  it("reads one clean, in either shape", () => {
    const got = { at: 1_766_400_000_000, minutes: 43, m2: 58.3, whole: true };
    expect(recordOf([{ begin: 1_766_400_000, end: 1_766_402_600, duration: 2580, area: 58_250_000, error: 0, complete: 1 }])).toEqual(got);
    expect(recordOf([[1_766_400_000, 1_766_402_600, 2580, 58_250_000, 0, 1]])).toEqual(got);
    expect(recordOf([1_766_400_000, 1_766_402_600, 2580, 58_250_000, 0, 0])).toEqual({ ...got, whole: false });
    expect(recordOf([])).toBeNull();
  });

  it("says how much of each part is left, and only for the parts that were sent", () => {
    expect(partsOf([{ main_brush_work_time: 540_000, filter_work_time: 612_000 }])).toEqual([
      { id: "main-brush", left: 50, hours: 150 },
      { id: "filter", left: 0, hours: -20 },
    ]);
    expect(partsOf(null)).toEqual([]);
  });
});
