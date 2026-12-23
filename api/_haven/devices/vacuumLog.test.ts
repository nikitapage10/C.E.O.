import { describe, expect, it } from "vitest";
import { partsOf, recordOf, summaryOf } from "./vacuumLog.ts";

describe("what the vacuum remembers", () => {
  it("reads the totals and the newest clean, in either shape Roborock sends", () => {
    const totals = { count: 21, hours: 10, m2: 320 };
    expect(summaryOf({ clean_time: 36_000, clean_area: 320_000_000, clean_count: 21, records: [1_766_300_000, 1_766_400_000] })).toEqual({ totals, newest: 1_766_400_000 });
    expect(summaryOf([36_000, 320_000_000, 21, [1_766_400_000, 1_766_300_000]])).toEqual({ totals, newest: 1_766_400_000 });
    expect(summaryOf([])).toEqual({ newest: null });
    expect(summaryOf("ok")).toEqual({ newest: null });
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
