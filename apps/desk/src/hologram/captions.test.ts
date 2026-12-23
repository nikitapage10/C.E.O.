import { describe, expect, it } from "vitest";
import { spokenShare } from "./captions.ts";

describe("the call's caption follows the speech (#952)", () => {
  it("counts how much of a line has been said", () => {
    expect(spokenShare(0, 150)).toBe(0);
    expect(spokenShare(5_000, 150)).toBe(0.5);
    expect(spokenShare(60_000, 150)).toBe(1);
    expect(spokenShare(1_000, 0)).toBe(1);
  });
});
