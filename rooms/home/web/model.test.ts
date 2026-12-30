import { describe, expect, it } from "vitest";
import type { Items } from "../../../api/_home/shape.ts";
import type { Todo } from "../../../api/_today/todos.ts";
import { calendarOf, freeOf, lanesOf, momentIn, readGoogle, type Ev } from "./calendar.ts";
import { bestOf, folderOf, goalPct, habitsOf, nameOfUrl, nextRound, noted, paceOf, papersOf, rateOf, readGoal, safeUrl, streakOf, taskOf, tripsOf } from "./model.ts";
import { readLine } from "./nl.ts";
import { addDays, clockAp, dayKey, dayWord, lengthLong, mondayOf, weekday } from "./time.ts";

/** Home's sums (#1360). Every habit, goal and event here is made up. */

const WED = "2026-12-23";
const at = (v: Record<string, unknown>) => ({ v, at: 1 });
const days = (id: string, ...ks: string[]): Items => Object.fromEntries(ks.map((k) => [`day:${k}`, at({ h: { [id]: 1 } })]));

describe("days", () => {
  it("counts from Monday, over the year's end and a clock change", () => {
    expect(weekday(WED)).toBe(2);
    expect(mondayOf(WED)).toBe("2026-12-21");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-10-31", 2)).toBe("2026-11-02");
    expect([dayWord(WED, WED), dayWord("2026-12-24", WED), dayWord("2026-12-27", WED), dayWord("2027-01-20", WED)]).toEqual(["Today", "Tomorrow", "Sunday", "Jan 20"]);
    expect([clockAp(12.34), clockAp(0), lengthLong(0.58), lengthLong(1), lengthLong(4.6)]).toEqual(["12:20 PM", "12:00 AM", "35 minutes", "an hour", "4.5 hours"]);
  });
});

describe("a habit's run", () => {
  const items = { "habit:x": at({ n: "Walk", rep: [1, 1, 1, 1, 1, 0, 0] }), ...days("x", WED, "2026-12-22", "2026-12-21", "2026-12-18") };
  const h = habitsOf(items)[0]!;
  it("goes on over days it isn't meant for, and today never breaks it", () => {
    expect(streakOf(items, h, WED)).toBe(4);
    expect(streakOf(items, h, "2026-12-24")).toBe(4);
    expect(streakOf(items, h, "2026-12-25")).toBe(0);
    expect(bestOf(items, h, "2026-12-30")).toBe(4);
  });
  it("counts its share from the first day it was logged", () => {
    expect(rateOf(items, h, WED)).toBe(100);
    expect(rateOf(items, h, "2026-12-25")).toBe(80);
    expect(rateOf({}, h, WED)).toBeNull();
  });
});

describe("a goal's pace", () => {
  const goal = (have: number) => readGoal("g", { n: "Ten", num: { have, want: 10 }, start: "2026-12-01", by: "2027-01-10" })!;
  it("holds what is done against the time gone", () => {
    expect([paceOf(goal(9), WED), paceOf(goal(5), WED), paceOf(goal(4), WED), paceOf(goal(0), WED), paceOf(goal(10), WED), paceOf(goal(9), "2027-02-01")]).toEqual(["Ahead", "On pace", "A little behind", "Behind", "Done", "Past its date"]);
  });
  it("notes one percentage a day", () => {
    expect(noted(noted(goal(2), WED), WED).log).toEqual([[WED, 20]]);
    expect(goalPct(readGoal("g", { n: "Steps", ms: [["a", 1], ["b", 0], ["c", 0]] })!)).toBe(33);
  });
});

describe("a to-do's place", () => {
  const now = new Date(`${WED}T10:00:00`).getTime();
  const todo = (o: Partial<Todo> = {}): Todo => ({ id: "todo-1", text: "Call the vet", at: new Date(now).toISOString(), updated: new Date(now).toISOString(), ...o });
  const due = (d: string, h: number) => new Date(`${d}T${String(h).padStart(2, "0")}:00:00`).toISOString();
  it("follows its due date, and his own choice until that day comes", () => {
    const w = (o: Partial<Todo>, items: Items = {}) => taskOf(items, todo(o), now).w;
    expect([w({}), w({ due: due(WED, 19) }), w({ due: due("2026-12-26", 9) }), w({ due: due("2027-01-20", 9) }), w({ due: due("2026-12-20", 9) })]).toEqual(["now", "eve", "week", "some", "now"]);
    const later = { "task:todo-1": at({ w: "week" }) };
    expect([w({}, later), w({ due: due("2026-12-20", 9) }, later)]).toEqual(["week", "now"]);
  });
  it("comes round again on the last day of a short month", () => {
    expect(dayKey(nextRound("month", new Date("2027-01-31T15:00:00").getTime()))).toBe("2027-02-28");
    expect(dayKey(nextRound("week", now))).toBe("2026-12-30");
  });
});

describe("one typed line", () => {
  it("reads the day, the time, the length, the area and the priority out of it", () => {
    expect(readLine("Lunch with Alex friday 1pm", WED)).toMatchObject({ n: "Lunch with Alex", d: "2026-12-25", a: 13, c: "people" });
    expect(readLine("water filter tomorrow 10 min !1 #home", WED)).toMatchObject({ n: "Water filter", d: "2026-12-24", a: null, p: 1, c: "home" });
    expect(readLine("Studio at 3 for 2 hours", WED)).toMatchObject({ n: "Studio", a: 15, len: 2 });
    expect(readLine("Buy 12 eggs", WED)).toMatchObject({ n: "Buy 12 eggs", d: null, a: null, len: null });
    expect(readLine("Read Sunset Boulevard", WED).d).toBeNull();
  });
  it("reads dates, the next time they come", () => {
    const d = (x: string) => readLine(x, WED).d;
    expect([d("Dentist Jan 14 9am"), d("Dentist on December 23rd"), d("Dentist dec 20"), d("Dentist 14 January"), d("Dentist 1/14"), d("Dentist 1/14/28"), d("Rent on the 1st"), d("Vet in 2 weeks"), d("Party feb 29")]).toEqual(["2027-01-14", WED, "2027-12-20", "2027-01-14", "2027-01-14", "2028-01-14", "2027-01-01", "2027-01-06", "2028-02-29"]);
    expect(readLine("Lake week Jan 30 to Feb 2", WED)).toMatchObject({ n: "Lake week", d: "2027-01-30", to: "2027-02-02", all: true });
    expect(readLine("Lake week jan 14-18", WED)).toMatchObject({ d: "2027-01-14", to: "2027-01-18" });
    expect(readLine("Mum's birthday jan 14 all day", WED)).toMatchObject({ n: "Mum's birthday", d: "2027-01-14", to: null, all: true });
    // Not dates.
    for (const x of ["Order 3/4 inch screws", "March with the band", "Feb 30 party"]) expect([x, readLine(x, WED).n]).toEqual([x, x]);
  });
  it("reads from one time to another", () => {
    const t = (x: string) => { const l = readLine(x, WED); return [l.n, l.a, l.len]; };
    expect(t("Planning friday 2 to 3:30pm")).toEqual(["Planning", 14, 1.5]);
    expect(t("Lunch 11-1pm")).toEqual(["Lunch", 11, 2]);
    expect(t("Shift from 9 to 5")).toEqual(["Shift", 9, 8]);
    expect(t("Class 10:30-11:15")).toEqual(["Class", 10.5, 0.75]);
    expect(t("Party 9pm to 1am")).toEqual(["Party", 21, 4]);
    expect(t("Jan 14 2pm to 4pm review")).toEqual(["Review", 14, 2]);
    expect(t("Read 2 to 4 pages")).toEqual(["Read 2 to 4 pages", null, null]);
  });
  it("reads how often, and where", () => {
    expect(readLine("Yoga every tuesday 6pm", WED)).toMatchObject({ n: "Yoga", d: "2026-12-29", a: 18, rep: "week" });
    expect(readLine("Standup every weekday 9am", WED)).toMatchObject({ n: "Standup", rep: "workdays", repSaid: "every weekday" });
    expect(readLine("Trash every other week", WED)).toMatchObject({ n: "Trash", rep: "two" });
    expect(readLine("Dinner at Corner Table friday 7pm", WED)).toMatchObject({ n: "Dinner at Corner Table", where: "Corner Table", a: 19 });
    expect(readLine("Look at the photos", WED).where).toBe("");
  });
});

describe("the calendar", () => {
  it("reads Google's events, with whole days apart", () => {
    const got = readGoogle({ events: [{ id: "a", title: "Dinner with Alex", start: "2026-12-23T19:00:00", end: "2026-12-23T21:00:00", allDay: false }, { id: "b", title: "", start: "2026-12-24", end: "2026-12-26", allDay: true }, { id: "c", title: "Late", start: "2026-12-23T23:00:00", end: "2026-12-24T01:00:00", allDay: false }, null] });
    expect(got.evs.map((e) => [e.d, e.a, e.b])).toEqual([[WED, 19, 21], [WED, 23, 24], ["2026-12-24", 0, 1]]);
    expect(got.bars).toMatchObject([{ from: "2026-12-24", to: "2026-12-25", n: "Busy", c: "busy" }]);
  });
  it("reads a time in the calendar's own zone, wherever he is", () => {
    // His calendar keeps Denver time: ten at night there is midnight in New York, five in the morning in UTC.
    expect(momentIn("America/Denver", "2026-12-23T22:00")).toBe(Date.parse("2026-12-24T05:00:00Z"));
    expect(momentIn("America/Denver", "2026-07-04T22:00")).toBe(Date.parse("2026-07-05T04:00:00Z"));
    expect(momentIn("America/Denver", "2027-03-14T03:30")).toBe(Date.parse("2027-03-14T09:30:00Z"));
    expect(momentIn("America/Denver", "2026-12-23T22:00:00-05:00")).toBe(Date.parse("2026-12-24T03:00:00Z"));
    expect(momentIn("Not/AZone", "2026-12-23T22:00")).toBe(Date.parse("2026-12-23T22:00"));
    const got = readGoogle({ zone: "America/Denver", events: [{ id: "a", title: "Pickup", start: "2026-12-23T22:00", end: "2026-12-23T22:45", allDay: false }] }).evs[0]!;
    const here = new Date("2026-12-24T05:00:00Z");
    expect([got.d, got.a]).toEqual([dayKey(here.getTime()), here.getHours() + here.getMinutes() / 60]);
  });
  it("repeats a weekly one from its first day, but for the weeks skipped", () => {
    const cal = calendarOf({ "event:e": at({ n: "Class", c: "body", d: WED, a: 12, b: 13, weekly: 1, skip: ["2026-12-30"] }) }, { evs: [], bars: [] }, []);
    expect([cal.day("2026-12-16"), cal.day(WED), cal.day("2026-12-30"), cal.day("2027-01-06")].map((x) => x.length)).toEqual([0, 1, 0, 1]);
  });
  it("finds the open stretches, and lanes for what overlaps", () => {
    const e = (id: string, a: number, b: number): Ev => ({ id, d: WED, a, b, n: id, c: "busy" });
    const evs = [e("x", 10, 12), e("y", 11, 13), e("z", 15, 16)];
    expect(freeOf(evs, 9.6)).toEqual([[13, 15], [16, 21]]);
    expect([...lanesOf(evs)]).toEqual([["x", [0, 2]], ["y", [1, 2]], ["z", [0, 1]]]);
  });
});

describe("trips and papers", () => {
  it("calls a booked trip past once it is over", () => {
    const trips = tripsOf({ "trip:a": at({ n: "Coast", st: "Booked", from: "2026-11-01", to: "2026-11-04" }), "trip:b": at({ n: "Hills", st: "Booked", from: "2027-02-01" }) }, WED);
    expect(trips.map((t) => [t.n, t.st])).toEqual([["Hills", "Booked"], ["Coast", "Past"]]);
  });
  it("keeps only safe links, and names and files them", () => {
    expect([safeUrl("javascript:alert(1)"), safeUrl("http://a.example"), safeUrl("https://me:pw@a.example/x")]).toEqual([null, null, null]);
    expect(nameOfUrl("https://drive.google.com/file/d/abc/view")).toBe("Google Drive");
    expect(nameOfUrl("https://github.com/a/b/blob/main/ROOMS.md")).toBe("ROOMS.md");
    expect([folderOf("Lease 2027", "https://drive.google.com/x"), folderOf("Notes", "https://a.example/")]).toEqual(["Home", null]);
    expect(papersOf({ "paper:a": at({ url: "https://a.example/x.pdf", f: "Nowhere" }), "paper:b": at({ url: "ftp://x" }) })).toMatchObject([{ n: "x.pdf", f: null }]);
  });
});
