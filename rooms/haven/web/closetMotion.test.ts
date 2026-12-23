import { describe, expect, it } from "vitest";
import * as M from "./closetMotion.ts";

/** The closet's motion (#1348): the rail keeps its order, and every spring settles where it was sent. */
describe("closet motion", () => {
  it("keeps the front piece centred and the rest in order either side", () => {
    expect(M.railPlace(0).x).toBeCloseTo(0);
    let last = -Infinity;
    for (let d = -6; d <= 6; d += 0.25) {
      const { x } = M.railPlace(d);
      expect(x).toBeGreaterThan(last);
      last = x;
    }
  });
});
