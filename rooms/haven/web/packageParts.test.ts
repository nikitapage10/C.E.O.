import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { carriersText, weeksOf } from "./packageParts.tsx";
import { PACKAGE_SHEETS } from "./packageSheets.ts";
import type { ShelfPackage } from "./packages.ts";

const made = (id: string, at: Date, carrier = "USPS"): ShelfPackage => ({ id, kiosk: "A", spot: null, code: null, undo: false, carrier, deliveredAt: at.getTime(), freeDays: 2, fee: null, cleared: { how: "account", at: at.getTime() }, seenAt: null });

describe("the past 30 days (#1353)", () => {
  const now = new Date(2026, 10, 4, 12).getTime(); // A Wednesday, three days after the clocks changed.
  it("sorts them by week, newest first, whatever order they came in", () => {
    const weeks = weeksOf([made("a", new Date(2026, 9, 20, 9)), made("b", new Date(2026, 10, 1, 0, 30)), made("c", new Date(2026, 10, 4, 8)), made("d", new Date(2026, 9, 31, 23))], now);
    expect(weeks.map((w) => [w.name, w.packages.map((p) => p.id).join("")])).toEqual([["This week", "cb"], ["Last week", "d"], ["Week of Oct 18", "a"]]);
  });
  it("counts who brought them, most first", () => {
    const at = new Date(now);
    expect(carriersText([made("a", at), made("b", at, "Amazon"), made("c", at, "Amazon"), made("d", at, "")])).toBe("Amazon 2, USPS 1, Other 1");
  });
});

it("every surface and picture the package room asks for is a file on the site", () => {
  const asked = [...Object.keys(PACKAGE_SHEETS).map((n) => `haven-${n}`), ...["lobby", "locker", "shelf", "door", "lobby-wide"].map((n) => `packages-${n}`)];
  for (const name of asked) expect(existsSync(`apps/world/public/desk/${name}.webp`), name).toBe(true);
  for (const [, name] of readFileSync("rooms/haven/web/parcel.css", "utf8").matchAll(/\/desk\/([\w-]+)\.webp/g)) expect(existsSync(`apps/world/public/desk/${name}.webp`), name).toBe(true);
});
