import { describe, expect, it } from "vitest";
import { readList, stackOf, type Known, type Shot } from "./album.ts";
import { HOME_ID, type Place } from "./places.ts";

/** Every spot and photo here is made up. */
const HOME = { lat: 39.75, lng: -105 };
const NOW = Date.parse("2026-12-30T12:00:00Z");
const home = { id: HOME_ID, n: "Home", ...HOME, c: "home", t: "", been: [], a: [], q: [] } as unknown as Place;
const known = (more: Partial<Known> = {}): Known => ({ places: [home], memories: [], trips: [], events: [], zone: () => "UTC", ...more });
const some = (start: string, n: number, lat: number, lng: number, every = 20): Shot[] => Array.from({ length: n }, (_, i) => ({ at: Date.parse(start) + i * every * 60_000, lat, lng }));
const all = (...lists: Shot[][]) => lists.flat().sort((a, b) => a.at - b.at);

describe("readList", () => {
  it("reads a date and a spot to a line, and leaves out what isn't one", () => {
    const got = readList("date,latitude,longitude\n2026-10-31T21:05:00-07:00,37.76450,-122.38680\n2026-10-30T08:00:00-0600,39.7,-105.1\nrubbish\n2026-10-30T08:00:00,0,0\n2031-01-01T00:00:00Z,39,-105\n", HOME, NOW);
    expect(got.map((s) => [new Date(s.at).toISOString(), s.lat, s.lng])).toEqual([["2026-10-30T14:00:00.000Z", 39.7, -105.1], ["2026-11-01T04:05:00.000Z", 37.7645, -122.3868]]);
  });
  it("turns a list with longitude first round", () => {
    expect(readList("2026-10-30T08:00:00Z,-75.2,39.7\n2026-10-30T09:00:00Z,-75.3,39.8", HOME, NOW)[0]).toMatchObject({ lat: 39.7, lng: -75.2 });
  });
});

describe("stackOf", () => {
  const show = some("2026-06-05T20:00:00Z", 6, 39.7, -104.9);
  it("makes a night out of photos close together, named by his calendar", () => {
    const s = Date.parse("2026-06-05T19:30:00Z");
    const { stays } = stackOf(show, known({ events: [{ n: "Zoom call", s, f: s + 9e6 }, { n: "Sample Band", s, f: s + 9e6, where: "Sample Hall, 1 Main St" }] }));
    expect(stays).toMatchObject([{ kind: "night", n: "Sample Band", at: "Sample Hall", d: "2026-06-05", y: "2026", shots: 6 }]);
  });
  it("keeps the night before when it runs past midnight", () => {
    expect(stackOf(some("2026-06-06T00:30:00Z", 4, 39.7, -104.9), known()).stays[0]).toMatchObject({ d: "2026-06-05", kind: "night" });
  });
  it("leaves out home and everywhere he always is", () => {
    const work = Array.from({ length: 14 }, (_, i) => some(`2026-03-${String(i + 1).padStart(2, "0")}T10:00:00Z`, 3, 39.72, -104.95)).flat();
    expect(stackOf(all(work, some("2026-04-01T10:00:00Z", 9, 39.7501, -105.0001)), known())).toEqual({ stays: [], always: 51 });
  });
  it("puts what happened on a trip under it, and uses a trip he already has", () => {
    const trip = all(some("2026-07-01T10:00:00Z", 4, 41.88, -87.63), some("2026-07-03T12:00:00Z", 5, 41.9, -87.7));
    const { stays } = stackOf(all(trip, show), known());
    expect(stays.map((s) => s.kind)).toEqual(["trip", "day", "day", "night"]);
    expect(stays[0]).toMatchObject({ d: "2026-07-01", e: "2026-07-03", shots: 9 });
    expect(stays[1]!.trip).toBe(stays[0]!.id);
    const mine = stackOf(trip, known({ trips: [{ id: "t1", from: "2026-07-01", to: "2026-07-04", st: "Past" }] })).stays;
    expect(mine.map((s) => [s.kind, s.trip])).toEqual([["day", "t1"], ["day", "t1"]]);
  });
  it("knows he lived somewhere else in another year", () => {
    const old = Array.from({ length: 20 }, (_, i) => some(`2016-05-${String(i + 1).padStart(2, "0")}T10:00:00Z`, 3, 47.6 + i * 0.01, -122.3)).flat();
    const { stays } = stackOf(old, known());
    expect(stays.some((s) => s.kind === "trip")).toBe(false);
    expect(new Set(stays.map((s) => s.y))).toEqual(new Set(["2016"]));
  });
  it("skips what is in his journal already", () => {
    const m = { id: "m1", n: "Sample Band", d: "2026-06-05", lat: 39.7, lng: -104.9 } as unknown as Known["memories"][number];
    expect(stackOf(show, known({ memories: [m] })).stays).toEqual([]);
  });
  it("sorts a hundred and fifty thousand photos in a few seconds", () => {
    const many = Array.from({ length: 150_000 }, (_, i) => ({ at: Date.parse("2012-01-01T00:00:00Z") + i * 3_000_000, lat: 39.7 + (i % 97) / 400, lng: -105 + (i % 89) / 400 }));
    const t = performance.now();
    stackOf(many, known());
    expect(performance.now() - t).toBeLessThan(15_000);
  }, 60_000);
});
