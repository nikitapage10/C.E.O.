import { describe, expect, it } from "vitest";
import { denver, habitOf, noted, signs, sipsOf, usualBy, type Sips } from "./habits.ts";
import type { DeviceReading } from "./types.ts";

/** What is usual for the cat (#1369). Every number is made up. */

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** A Tuesday, 7 PM Mountain. */
const NOW = Date.parse("2027-03-03T02:00:00Z");
const d = (kind: DeviceReading["kind"], more: Partial<DeviceReading>): DeviceReading => ({ id: "0123456789ab", vendor: "petlibro", kind, model: "T", place: "", online: true, state: "ok", alerts: [], ...more });
/** `n` days before today, 200 mL a day by the evening. */
const past = (n: number): Sips => Object.fromEntries(Array.from({ length: n }, (_, i) => [denver(NOW - (i + 1) * DAY).day, { 12: 90, 19: 200, 20: 210 }]));

describe("what is usual for the cat", () => {
  it("writes down the count for this hour and keeps two weeks", () => {
    const got = noted(past(20), [d("fountain", { drankMl: 120 })], NOW);
    expect(got["2027-03-02"]).toEqual({ 19: 120 });
    expect(Object.keys(got)).toHaveLength(14);
    expect(noted({}, [d("fountain", { drankMl: 120, stale: true })], NOW)).toEqual({});
  });

  it("calls nothing usual until it has five days, then goes by the hour", () => {
    expect(usualBy(past(4), NOW)).toBeNull();
    expect(usualBy(past(5), NOW)).toBe(200);
    expect(usualBy(past(5), NOW - 6 * HOUR)).toBe(90);
    // Nothing was read near that hour.
    expect(usualBy(past(5), NOW - 10 * HOUR)).toBeNull();
  });

  it("gives the page his week, with the days it never read left empty", () => {
    const h = habitOf({ ...past(5), "2027-03-02": { 19: 150 } }, NOW);
    expect(h.week.map((x) => x.ml)).toEqual([null, 210, 210, 210, 210, 210, 150]);
    expect(h).toMatchObject({ full: 210, usual: 200 });
  });

  it("speaks up for a day without the litter box, and far less water by the evening", () => {
    const box = (h: number, more = {}) => d("litter", { lastUse: new Date(NOW - h * HOUR).toISOString(), ...more });
    expect(signs({}, [box(25)], NOW)).toEqual({ known: ["myshka-box"], wanted: ["myshka-box"] });
    expect(signs({}, [box(20)], NOW).wanted).toEqual([]);
    expect(signs({}, [box(80)], NOW).wanted).toEqual([]);
    expect(signs({}, [box(25, { catInside: true })], NOW).wanted).toEqual([]);
    // A robot that is offline, or never said when, says nothing.
    expect(signs({}, [box(40, { online: false }), d("litter", { lastUse: null })], NOW)).toEqual({ known: [], wanted: [] });
    const sip = (ml: number) => [d("fountain", { drankMl: ml })];
    expect(signs(past(6), sip(30), NOW).wanted).toEqual(["myshka-water"]);
    expect(signs(past(6), sip(120), NOW)).toEqual({ known: ["myshka-water"], wanted: [] });
    expect(signs(past(3), sip(0), NOW)).toEqual({ known: [], wanted: [] });
    // At noon it waits.
    expect(signs(past(6), sip(0), NOW - 7 * HOUR)).toEqual({ known: [], wanted: [] });
  });

  it("drops anything in the file that isn't a day of counts", () => {
    expect(sipsOf({ days: { "2027-03-01": { 9: 5, x: 1, 10: "7" }, nope: { 1: 1 } } })).toEqual({ "2027-03-01": { 9: 5 } });
    expect(sipsOf(null)).toEqual({});
  });
});
