import { describe, expect, it } from "vitest";
import { countFrame } from "./count.ts";

describe("countFrame", () => {
  it("ends on exactly the figure's own text", () => {
    for (const t of ["2", "$3.7M", "26m", "1,204", "0", "4"]) expect(countFrame(t, 1)).toBe(t);
  });
  it("starts from zero and keeps the prefix, suffix and decimals", () => {
    expect(countFrame("$3.7M", 0)).toBe("$0.0M");
    expect(countFrame("92", 0)).toBe("0");
    expect(countFrame("1,204", 0.5)).toMatch(/^1,\d{3}$|^\d{3,4}$|^\d,\d{3}$/);
  });
  it("leaves words and dashes alone", () => {
    expect(countFrame("Green", 0)).toBeNull();
    expect(countFrame("—", 0)).toBeNull();
  });
});
