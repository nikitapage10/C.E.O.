import { describe, expect, it } from "vitest";
import { arrangedOf, fillRows, learnedOf, pageOf, partOf, snoozed, snoozeEnds, used, wanted, woken, type Learned } from "./layout.ts";

/** Which panels stand on Home, and what it learns (#1360). */

const NOW = new Date("2026-12-23T12:00:00").getTime();
const DAY = 86_400_000;
const auto = { pins: [], lay: null };
const all = () => true;
const shown = (l: Learned, part: Parameters<typeof pageOf>[2] = "noon", now = NOW) => pageOf(auto, l, part, now, all).shown.map((p) => p.k);
const times = (k: number, f: (l: Learned) => Learned) => Array.from({ length: k }).reduce<Learned>((l) => f(l), {});

describe("the page by itself", () => {
  it("leads with to-dos and the day, and fills every row", () => {
    for (const part of ["am", "noon", "pm", "eve", "night"] as const) {
      const p = pageOf(auto, {}, part, NOW, all);
      expect(p.shown.slice(0, 2)).toEqual([{ k: "todo", w: 5 }, { k: "day", w: 7 }]);
      expect(p.shown.at(-1)).toEqual({ k: "hab", w: 12 });
      expect(p.shown.reduce((n, x) => n + x.w, 0) % 12).toBe(0);
    }
    expect(fillRows([{ k: "a", w: 5 }, { k: "b", w: 4 }, { k: "c", w: 4 }])).toEqual([{ k: "a", w: 5 }, { k: "b", w: 7 }, { k: "c", w: 12 }]);
  });
  it("never asks about energy or mood in the morning, however often they are used", () => {
    const l = times(20, (x) => used(used(x, "en", "am", NOW), "mood", "am", NOW));
    expect(shown(l, "am")).not.toContain("en");
    expect(shown(l, "am")).not.toContain("mood");
  });
  it("shows only panels with something in them", () => {
    expect(pageOf(auto, {}, "noon", NOW, (k) => k !== "gym" && k !== "todo").shown.map((p) => p.k)).not.toContain("gym");
  });
  it("keeps a page arranged by hand as it is", () => {
    const a = arrangedOf({ "ui:home": { v: { lay: [{ k: "goals", w: 6 }, { k: "g:abc", w: 6 }, { k: "nonsense", w: 4 }, { k: "day", w: 99 }], pins: [] }, at: 1 } });
    const l = times(9, (x) => used(x, "day", "noon", NOW));
    expect(pageOf(a, l, "noon", NOW, all).shown).toEqual([{ k: "goals", w: 6 }, { k: "g:abc", w: 6 }, { k: "day", w: 12 }]);
  });
});

describe("a snooze", () => {
  it("takes the panel off, and brings it back by itself", () => {
    const l = snoozed({}, "meal", NOW + 3 * 3_600_000, NOW);
    expect(shown(l)).not.toContain("meal");
    expect(pageOf(auto, l, "noon", NOW, all).asleep).toEqual(["meal"]);
    const later = pageOf(auto, l, "noon", NOW + 4 * 3_600_000, all);
    expect([...later.shown.map((p) => p.k), ...later.more]).toContain("meal");
    expect(later.asleep).toEqual([]);
  });
  it("works on a page arranged by hand too", () => {
    const a = { pins: [], lay: [{ k: "todo", w: 6 }, { k: "meal", w: 6 }] };
    expect(pageOf(a, snoozed({}, "meal", NOW + DAY, NOW), "noon", NOW, all).shown).toEqual([{ k: "todo", w: 12 }]);
  });
  it("ends in the morning, or three hours on", () => {
    expect(new Date(snoozeEnds("tomorrow", NOW, "2026-12-23")).toString()).toContain("Dec 24 2026 07:00");
    expect(new Date(snoozeEnds("week", NOW, "2026-12-23")).toString()).toContain("Dec 30 2026 07:00");
    expect(snoozeEnds("later", NOW, "2026-12-23") - NOW).toBe(3 * 3_600_000);
  });
});

describe("what it learns", () => {
  it("brings up what he uses at this hour", () => {
    const l = times(12, (x) => used(x, "trip", "eve", NOW));
    expect(shown({}, "eve")).not.toContain("trip");
    expect(shown(l, "eve")).toContain("trip");
    expect(wanted("trip", "eve", l, NOW)).toBeGreaterThan(wanted("trip", "am", l, NOW));
  });
  it("lets go of what he keeps putting off, until he uses it again", () => {
    const off = times(3, (x) => snoozed(x, "wat", NOW - 1, NOW));
    expect(shown(off)).not.toContain("wat");
    expect(pageOf(auto, off, "noon", NOW, all).more).toContain("wat");
    const again = Array.from({ length: 4 }).reduce<Learned>((x) => used(x, "wat", "noon", NOW), off);
    expect(shown(again)).toContain("wat");
  });
  it("forgets with time, and doesn't count a snooze he takes back", () => {
    const off = times(3, (x) => snoozed(x, "wat", NOW - 1, NOW));
    expect(shown(off, "noon", NOW + 90 * DAY)).toContain("wat");
    expect(woken(snoozed({}, "wat", NOW + DAY, NOW), "wat", NOW)).toEqual({});
  });
  it("reads back only what makes sense", () => {
    expect(learnedOf({ "ui:panels": { v: { wat: { u: { am: 2, soon: 9 }, s: -4, at: 5 }, junk: { s: 1 } }, at: 1 } })).toEqual({ wat: { u: { am: 2 }, s: 0, at: 5 } });
    expect([partOf(2), partOf(9), partOf(12), partOf(15), partOf(19), partOf(23)]).toEqual(["night", "am", "noon", "pm", "eve", "night"]);
  });
});
