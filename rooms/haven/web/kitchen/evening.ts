import { portionsOf, type MealsFile } from "../meals.ts";
import { servedOf } from "./book.ts";
import { lines, type Line } from "./cooking.js";
import { eaters, houseOf, plateOf, roomFor } from "./week.ts";

/** What tonight's cook has to know: what's missing, what to thaw for tomorrow, and whether there's lunch in it. */
export function eveningOf(f: MealsFile, today: number): { buy: Line[]; thaw?: Line; extra: boolean } {
  const s = f.week?.slots[today];
  const next = f.week?.slots[today + 1];
  const house = houseOf(f);
  const needs = (slot: typeof s): Line[] => {
    if (!slot || plateOf(f, slot, "dinner").kind !== "dish") return [];
    const v = servedOf(f, slot, "dinner");
    return v ? lines(v.recipe, v.plan).filter((l) => !l.out) : [];
  };
  return {
    buy: needs(s).filter((l) => house.level(l.now) === 0),
    thaw: needs(next).find((l) => roomFor(l.now) === "Freezer" && house.level(l.now) > 0),
    extra: !!s && (portionsOf(f.week!)[today] ?? 1) > eaters(s),
  };
}
