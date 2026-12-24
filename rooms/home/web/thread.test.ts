import { describe, expect, it } from "vitest";
import type { Bar, Ev } from "./calendar.ts";
import type { Task } from "./model.ts";
import { AHEAD, threadOf, TITLE, titleOf, TODOS, type Stop } from "./thread.ts";

const D = "2026-10-14", T = "2026-10-15";
const ev = (n: string, a: number, b: number, d = D, more: Partial<Ev> = {}): Ev => ({ id: n + a, d, a, b, n, c: "busy", ...more });
const task = (t: string, m = 15, more: Partial<Task> = {}): Task => ({ id: t, t, at: 0, a: "home", m, p: 3, w: "now", st: [], ...more });
const run = (o: { evs?: Ev[]; bars?: Bar[]; now?: Task[]; eve?: Task[]; later?: number; hour?: number }) =>
  threadOf({ today: D, hour: o.hour ?? 13, now: o.now ?? [], eve: o.eve ?? [], later: o.later, due: () => "", cal: { day: (k) => (o.evs ?? []).filter((e) => e.d === k), bars: (k) => (o.bars ?? []).filter((b) => b.from <= k && k <= b.to) } });
const names = (s: Stop[]) => s.map((x) => (x.k === "more" ? `+${x.n}` : x.n));

describe("a short title for what was said", () => {
  it("drops the asking and keeps the thing asked", () => {
    expect(titleOf("Stupid can you move the pasta to Friday instead")).toBe("Move the pasta to Friday instead");
    expect(titleOf("Hey Skippy, could you please remind me to call the vet.")).toBe("Call the vet");
    expect(titleOf("To-dos: laundry, new lamp, pack for the lake")).toBe("Laundry, new lamp, pack for the lake");
  });
  it("cuts a long one at a sentence or a word, never past two lines", () => {
    const long = "Send me two or three different ideas one when I press the start button it still doesn't go I'm sorry when I opened it";
    expect(titleOf(long)).toBe("Send me two or three different ideas…");
    expect(titleOf("Take the bikes to the shop on the corner. Then ask them about the brakes and the bell")).toBe("Take the bikes to the shop on the corner");
    for (const s of [long, "x".repeat(300), "word ".repeat(90)]) expect(titleOf(s).length).toBeLessThanOrEqual(TITLE + 2);
  });
  it("leaves short and odd ones alone", () => {
    for (const s of ["Call the vet", "OK", "Stupid Cupid tickets", "To"]) expect(titleOf(s)).toBe(s);
  });
});

describe("the line from now on", () => {
  it("puts to-dos before the event they fit in front of, and the rest after", () => {
    const [today] = run({ evs: [ev("Dentist", 14, 15)], now: [task("Short", 10), task("Long", 120)] });
    expect(names(today!.stops)).toEqual(["Short", "Dentist", "Long"]);
    expect(today!.stops[1]).toMatchObject({ next: true, s: "In an hour" });
  });
  it("folds the drive into its event", () => {
    const [today] = run({ evs: [ev("Drive to Airport", 15, 16), ev("Airport", 16, 17), ev("Drive back from Airport", 17, 18)] });
    expect(names(today!.stops)).toEqual(["Airport"]);
    expect(today!.stops[0]).toMatchObject({ s: "Leave by 3:00, in 2 hours" });
  });
  it("puts leaving first once it is near, and tells a night out once", () => {
    const evs = [ev("Drive to Airport", 22, 23), ev("Airport", 23, 24), { ...ev("Airport", 0, 0.5, T), rest: true }, ev("Drive back from Airport", 0.5, 1.5, T), ev("Lunch", 13, 14, T)];
    const got = run({ evs, now: [task("Short", 10)], hour: 21 });
    expect(names(got[0]!.stops)).toEqual(["Airport", "Short"]);
    expect(got[0]!.stops[0]).toMatchObject({ s: "Leave by 10:00, in an hour" });
    expect(names(got[1]!.stops)).toEqual(["Lunch"]);
    expect(names(run({ evs, now: [task("Short", 10)], hour: 18 })[0]!.stops)).toEqual(["Short", "Airport"]);
  });
  it("shows what is on now, and nothing that is over", () => {
    const [today] = run({ evs: [ev("Gone", 9, 10), ev("Here", 12.5, 13.5)] });
    expect(today!.stops).toHaveLength(1);
    expect(today!.stops[0]).toMatchObject({ on: true, s: "Until 1:30" });
  });
  it("shows a few to-dos and says how many wait, and a planned one only once", () => {
    const many = Array.from({ length: 9 }, (_, i) => task(`Thing ${i}`));
    const [today] = run({ now: many });
    expect(today!.stops).toHaveLength(TODOS + 1);
    expect(names(today!.stops).at(-1)).toBe(`+${9 - TODOS}`);
    // What waits for another day is counted too, never left out unsaid.
    expect(names(run({ now: many.slice(0, 1), later: 2 })[0]!.stops)).toEqual(["Thing 0", "+2"]);
    expect(names(run({ now: [many[0]!], evs: [ev("Thing 0", 15, 16, D, { todo: "Thing 0" })] })[0]!.stops)).toEqual(["Thing 0"]);
  });
  it("goes on to the next days with something on them", () => {
    const got = run({ evs: [ev("A", 9, 10, T), ev("B", 9, 10, "2026-10-18"), ev("C", 11, 12, "2026-10-18"), ev("D", 13, 14, "2026-10-18")], bars: [{ id: "x", from: T, to: "2026-10-16", n: "Away", c: "out" }] });
    expect(got.map((g) => g.day)).toEqual([D, T, "2026-10-18"]);
    expect(names(got[1]!.stops)).toEqual(["Away", "A"]);
    expect(got.flatMap((g) => g.stops).filter((s) => s.k === "ev")).toHaveLength(AHEAD);
    expect(run({})).toEqual([{ day: D, stops: [] }]);
  });
});
