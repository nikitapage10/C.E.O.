import { describe, expect, it } from "vitest";
import type { DeviceReading } from "@ceo/desk/homeDevices.ts";
import { BOOTHS, boothX, CAT_SIDE, frameBooth, postersOf, SPAN, statesOf, type Pets } from "./petBooths.ts";

/** The Pets page's four niches (#1369), from made-up readings: what is printed comes from the reading or not at all. */
const dev = (over: Partial<DeviceReading>): DeviceReading => ({ id: "0123456789ab", vendor: "petlibro", kind: "dry-feeder", model: "", place: "", online: true, state: "ok", alerts: [], ...over });
const none: Pets = { dry: null, wet: null, water: null, litter: null };

describe("the brass over the niches", () => {
  it("prints nothing big without a reading, and says it is waiting", () => {
    for (const p of Object.values(postersOf(none))) expect(p).toMatchObject({ big: "", small: "waiting", warn: false });
  });

  it("says offline before any old number", () => {
    expect(postersOf({ ...none, water: dev({ kind: "fountain", online: false, water: 58 }) }).fountain).toMatchObject({ big: "OFFLINE", warn: true });
  });

  it("prints each reading, and flags the ones that want a hand", () => {
    const p = postersOf({
      dry: dev({ foodLow: true, plan: [{ time: "19:30", portions: 3, on: true, status: "next" }] }),
      wet: dev({ kind: "wet-feeder", state: "lid open", plate: 2 }),
      water: dev({ kind: "fountain", state: "flowing", water: 58, filterDays: 4, cleanDays: 5 }),
      litter: dev({ vendor: "whisker", kind: "litter", state: "ready", drawer: 90 }),
    });
    expect(p.dry).toMatchObject({ big: "LOW", small: "next 7:30 PM", warn: true });
    expect(p.wet).toMatchObject({ big: "BOWL 2", small: "open now", warn: false });
    expect(p.fountain).toMatchObject({ big: "58%", small: "flowing", warn: false });
    expect(p.litter).toMatchObject({ big: "90%", small: "full", warn: true });
  });

  it("leaves a missing number out", () => {
    expect(postersOf({ ...none, water: dev({ kind: "fountain", state: "flowing" }) }).fountain.big).toBe("");
    expect(postersOf({ ...none, wet: dev({ kind: "wet-feeder", state: "closed" }) }).wet).toMatchObject({ big: "", small: "closed" });
  });
});

describe("what the machines act out", () => {
  it("nothing for a machine that sent nothing", () => {
    expect(statesOf(none)).toEqual({ dry: null, wet: null, fountain: null, litter: null });
  });

  it("opens the lid only while it is really open, and shows the cat only when it is in there", () => {
    const wet = dev({ kind: "wet-feeder", state: "lid open", plate: 2 });
    expect(statesOf({ ...none, wet }).wet).toMatchObject({ front: 2, lidOpen: true });
    expect(statesOf({ ...none, wet: { ...wet, online: false } }).wet).toMatchObject({ lidOpen: false });
    const litter = dev({ vendor: "whisker", kind: "litter", state: "cat-inside" });
    expect(statesOf({ ...none, litter }).litter).toMatchObject({ cat: true, cycling: false });
    expect(statesOf({ ...none, litter: { ...litter, state: "ready" } }, true).litter).toMatchObject({ cat: false, cycling: true });
  });
});

describe("the camera", () => {
  const v = { w: 1440, h: 780, top: 0, right: 0, bottom: 0, left: 0 }, tan = Math.tan((13 * Math.PI) / 180);
  it("takes in all four, and stands closer for one, with the machine and the cat beside it both in view", () => {
    const all = frameBooth(null, v, tan);
    expect(2 * all.d * tan * (v.w / v.h)).toBeCloseTo(SPAN, 3);
    BOOTHS.forEach((b, i) => {
      const one = frameBooth(b.id, v, tan);
      const half = one.d * tan * (v.w / v.h);
      for (const x of [boothX(i), boothX(i) + CAT_SIDE[b.id]]) expect(Math.abs(x - one.x)).toBeLessThan(half - 1);
      expect(one.d).toBeLessThan(all.d);
    });
  });
});
