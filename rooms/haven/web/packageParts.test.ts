import { carrierOf } from "./carriers.ts";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { awayNow, carriersText, dueText, feeText, passText, weeksOf } from "./packageParts.tsx";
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

describe("picking up from afar (#1353)", () => {
  // A Tuesday, 2 PM at home.
  const at = Date.parse("2026-11-10T21:00:00Z"), H = 3_600_000;
  const box: ShelfPackage = { ...made("a", new Date(at)), spot: { kind: "box", box: "12", size: "M" }, code: "10203040", cleared: null, freeDays: 1, rate: 5 };
  it("knows a clock that isn't the one at home, and one that only has another name", () => {
    expect(awayNow(at, "America/New_York")).toBe(true);
    expect(awayNow(at, "America/Denver")).toBe(false);
    expect(awayNow(at, "America/Boise")).toBe(false);
  });
  it("tells whoever goes the place, the code and the time at home, and nothing about the building", () => {
    expect(passText(box, at + H)).toMatch(/^Could you pick up a package for me\? It's in box 12 at Kiosk A\. Type 1020 3040 on the locker screen\. It's free until Wed,? 2:00\sPM\.$/);
    expect(passText({ ...box, spot: { kind: "room" } }, at + 30 * H)).toBe("Could you pick up a package for me? It's in the package room. The code goes in at Kiosk A. Type 1020 3040 on the locker screen.");
  });
  it("says what a day costs only when the mail did", () => {
    expect(feeText(box, at + H)).toMatch(/^Pick it up by .+, then \$5 a day$/);
    expect(feeText(box, at + 30 * H)).toMatch(/^\$5 a day since /);
    expect(feeText({ ...box, rate: undefined }, at + 30 * H)).toMatch(/^Free pickup ended /);
  });
  it("says when a shipment is due", () => {
    const t = { key: "a", shop: "Amazon" as const, stage: "shipped" as const, count: 1, what: "Lamps", hours: "", at };
    expect([["2026-11-10"], ["2026-11-11"], ["2026-11-14"], ["2026-11-20"], ["2026-11-09"], [null]].map(([due]) => dueText({ ...t, due: due ?? null }, at))).toEqual(["Today", "Tomorrow", "Saturday", "Nov 20", "Was due Monday", "No day given"]);
  });
});

it("every surface and picture the package room asks for is a file on the site", () => {
  const asked = [...Object.keys(PACKAGE_SHEETS).map((n) => `haven-${n}`), ...["lobby", "locker", "shelf", "door", "lobby-wide"].map((n) => `packages-${n}`)];
  for (const name of asked) expect(existsSync(`apps/world/public/desk/${name}.webp`), name).toBe(true);
  for (const [, name] of readFileSync("rooms/haven/web/parcel.css", "utf8").matchAll(/\/desk\/([\w-]+)\.webp/g)) expect(existsSync(`apps/world/public/desk/${name}.webp`), name).toBe(true);
});

describe("carrier logos", () => {
  it("knows a carrier by the way the lockers' mail writes it, and no one else's", () => {
    expect(["USPS", "Amazon", "UPS", "FedEx Ground", "Amazon Logistics", "United States Postal Service"].map((n) => carrierOf(n)?.name)).toEqual(["USPS", "Amazon", "UPS", "FedEx", "Amazon", "USPS"]);
    expect(["", "OnTrac", "Upstairs Bakery", "Front desk"].map(carrierOf)).toEqual([null, null, null, null]);
  });
});
