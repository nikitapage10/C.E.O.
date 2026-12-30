import { describe, expect, it } from "vitest";
import type { Ev, GoogleEvent } from "./calendar.ts";
import { clashes } from "./EventCard.tsx";
import { partKey, partsFor, together, withChange } from "./google.ts";

/** His own changes over what Google said (#1395). Every entry is made up. */
const e = (id: string, title = id): GoogleEvent => ({ id, title, start: "2026-12-24T10:00", end: "2026-12-24T11:00", allDay: false });

describe("the days he turns to", () => {
  it("asks for pairs of months, and nothing for the days already there", () => {
    expect([partKey("2026-12-31"), partKey("2027-01-01"), partKey("2026-09-01")]).toEqual(["2026-5", "2027-0", "2026-4"]);
    expect(partsFor("2026-12-21", "2026-12-27", "2026-12-21")).toEqual([]);
    expect(partsFor("2026-01-01", "2026-12-31", "2026-12-21")).toEqual(["2026-0", "2026-1", "2026-2", "2026-3", "2026-4", "2026-5"]);
  });
  it("believes the newest read about the days around now, and lays his changes over it", () => {
    const parts = new Map([["2026-5", { at: 9, events: [e("old"), e("far")] }], ["now", { at: 5, events: [e("a"), e("b")] }]]);
    const near = (x: GoogleEvent) => x.id !== "far";
    expect(together(parts, new Map<string, GoogleEvent | null>([["b", null], ["a", e("a", "Renamed")], ["new", e("new")]]), near).map((x) => x.title).sort()).toEqual(["Renamed", "far", "new"]);
  });
  it("shows a change before Google answers, whole days to their last one", () => {
    const got = withChange({ ...e("a"), alert: 10, where: "Here" }, { start: "2026-12-30", end: "2027-01-01", alert: null });
    expect(got).toEqual({ id: "a", title: "a", where: "Here", allDay: true, start: "2026-12-30", end: "2027-01-02" });
  });
});

it("says what else is on, but not its own drive, itself or somebody's flight", () => {
  const ev = (n: string, a: number, b: number): Ev => ({ id: n, d: "2026-12-24", a, b, n, c: "busy" });
  const day = [ev("Alex's flight to Lakeside", 9, 14), ev("Drive to Lunch", 11.5, 12), ev("Lunch", 12, 13), ev("Call", 12.5, 13.5), ev("Later", 13, 14)];
  expect(clashes(day, 11.75, 13, "Lunch", "Lunch").map((x) => x.n)).toEqual(["Call"]);
});
