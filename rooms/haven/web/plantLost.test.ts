import { expect, it } from "vitest";
import { lostKind } from "./plantLost.ts";

it("knows the three absent species by either name, and leaves the rest to the empty plinth (#1352)", () => {
  expect(["White bird of paradise", "Strelitzia nicolai", "Monstera deliciosa", "Majesty palm", "Ravenea rivularis", "Boston fern", ""].map(lostKind)).toEqual(["strelitzia", "strelitzia", "monstera", "palm", "palm", null, null]);
});
