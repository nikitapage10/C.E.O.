import { expect, it } from "vitest";
import { ISLAND_IN, ISLAND_SAID, PICTURE_LONG } from "./islandSize.ts";

it("says the island's size in feet and inches, and shapes the picture to it", () => {
  expect(ISLAND_SAID).toBe("6 ft by 3 ft 6 in");
  expect(PICTURE_LONG * (ISLAND_IN.deep - 3)).toBeCloseTo(ISLAND_IN.long - 3);
});
