import { expect, it } from "vitest";
import { FAR, pull } from "./swipe.ts";

it("follows the finger, then gets heavier", () => {
  expect(pull(40)).toBe(40);
  expect(pull(-40)).toBe(-40);
  expect(pull(FAR + 100)).toBeCloseTo(FAR + 35);
  expect(pull(-FAR - 100)).toBeCloseTo(-FAR - 35);
});
