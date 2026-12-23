import { describe, expect, it } from "vitest";
import { amountText, readShow, readStress, scaleOf, stressed } from "./show.ts";

describe("the card as the page reads it", () => {
  it("draws only a chart with a number in every place", () => {
    const rows = [{ label: "Mon", value: "", amounts: [1] }, { label: "Tue", value: "", amounts: [2] }];
    expect(readShow({ kind: "bars", title: "T", rows })).toEqual({ kind: "bars", title: "T", rows });
    expect(readShow({ kind: "bars", title: "T", rows: [rows[0], { label: "Tue", value: "" }] })).toBeUndefined();
    expect(readShow({ kind: "bars", title: "T", rows: rows.map((r) => ({ ...r, amounts: [1, 2] })) })).toBeUndefined();
    expect(readShow({ kind: "poster", title: "T", rows })).toBeUndefined();
  });
  it("writes amounts the way they are said", () => {
    expect([amountText(1240, "$"), amountText(-3.5, "$"), amountText(72, "°F"), amountText(40, "%"), amountText(3.456, "hours"), amountText(12)]).toEqual(["$1,240", "-$3.5", "72°F", "40%", "3.46 hours", "12"]);
  });
  it("scales on round steps that hold every point", () => {
    expect(scaleOf(61, 74)).toEqual([60, 65, 70, 75]);
    expect(scaleOf(0, 9)).toEqual([0, 5, 10]);
    for (const [lo, hi] of [[3, 3], [-4, 11], [0.012, 0.019], [1200, 98000]] as const) {
      const t = scaleOf(lo, hi);
      expect(t[0]!).toBeLessThanOrEqual(lo);
      expect(t.at(-1)!).toBeGreaterThanOrEqual(hi);
      expect(t.length).toBeLessThanOrEqual(6);
    }
  });
});

describe("the words lit up in his line", () => {
  it("keeps every character and lights each phrase once", () => {
    const text = "Out by 5:15, gate B22. Again: 5:15.";
    const got = stressed(text, ["gate b22", "5:15"]);
    expect(got.map((s) => s.text).join("")).toBe(text);
    expect(got.filter((s) => s.lit).map((s) => s.text)).toEqual(["5:15", "gate B22"]);
    expect(stressed(text, ["nothing"])).toEqual([{ text, lit: false }]);
    expect(readStress(["gate b22", "gate C1", 4], text)).toEqual(["gate b22"]);
  });
});
