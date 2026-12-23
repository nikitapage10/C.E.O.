import { describe, expect, it } from "vitest";
import { PINNED } from "./phoneShelf.ts";
import { pageSections } from "./roomPages.ts";
import { colsOf, ICONS } from "./TabFan.tsx";

describe("a room's tabs over its slot", () => {
  it("has a drawn icon for every tab the bar can open", () => {
    expect([...PINNED, "boiler" as const, "rooms" as const].flatMap((id) => (id === "rooms" ? [{ id }] : pageSections(id)).filter((s) => !ICONS[s.id]).map((s) => `${id}: ${s.id}`))).toEqual([]);
  });
  it("wraps into even rows", () => {
    expect([3, 4, 6, 8, 9].map(colsOf)).toEqual([3, 4, 3, 4, 3]);
  });
});
