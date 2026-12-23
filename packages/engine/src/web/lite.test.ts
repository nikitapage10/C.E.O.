import { describe, expect, it } from "vitest";
import { decide, intelMac, LITE_STEP, mayAuto, paceOf, stillQuery, struggle } from "./lite.ts";

const mac = "MacIntel", win = "Win32";

describe("when the light version comes on by itself (Nikita, 2026-12-23)", () => {
  it("is on from the start on an Intel Mac, and not on one of Apple's own chips", () => {
    expect(intelMac({ platform: mac, appleTextures: false })).toBe(true);
    expect(intelMac({ platform: mac, appleTextures: true })).toBe(false);
    expect(decide("auto", mac, () => true, false)).toBe(true);
    expect(decide("auto", mac, () => false, false)).toBe(false);
    expect(decide("auto", mac, () => false, true)).toBe(true);
  });
  it("never comes on by itself on Windows, even after a page struggled", () => {
    expect(mayAuto(win)).toBe(false);
    expect(mayAuto("Linux x86_64")).toBe(false);
    expect(mayAuto("iPhone")).toBe(true);
    expect(intelMac({ platform: win, appleTextures: false })).toBe(false);
    expect(decide("auto", win, () => true, true)).toBe(false);
    expect(decide("on", win, () => false, false)).toBe(true);
  });
  it("does what this device's choice says first", () => {
    expect(decide("off", mac, () => true, true)).toBe(false);
    expect(decide("on", mac, () => false, false)).toBe(true);
  });
});

describe("a page that struggles", () => {
  const run = (ms: number, secs: number, from = 0) => {
    const s = struggle();
    s.reset(from);
    for (let t = from; t < from + secs * 1000; t += ms) if (s.frame(t)) return t;
    return null;
  };
  it("is under 25 frames a second for four seconds, once the page has settled", () => {
    const at = run(80, 20);
    expect(at).toBeGreaterThan(7900);
    expect(at).toBeLessThan(9000);
  });
  it("is not a smooth page, nor one held to 30 frames a second to save the battery", () => {
    expect(run(16, 20)).toBeNull();
    expect(run(34, 20)).toBeNull();
  });
  it("is not one long stop while something loads", () => {
    const s = struggle();
    s.reset(0);
    let hit = false;
    for (let t = 4000, i = 0; i < 40; i++, t += i % 4 ? 16 : 2500) hit ||= s.frame(t);
    expect(hit).toBe(false);
  });
});

describe("less motion, as a page's own query reads it", () => {
  it("turns every way of asking, alone or with a width", () => {
    expect(stillQuery("(prefers-reduced-motion: reduce)")).toBe("(min-width: 0px)");
    expect(stillQuery("(prefers-reduced-motion:reduce)")).toBe("(min-width: 0px)");
    expect(stillQuery("(max-width: 760px) and (prefers-reduced-motion: no-preference)")).toBe("(max-width: 760px) and (max-width: 0px)");
    expect(stillQuery("(max-width: 760px)")).toBe("(max-width: 760px)");
  });
});

describe("a scene's pace in the light version", () => {
  it("is smooth while the page is used, and nearly still when it isn't", () => {
    expect(paceOf(100, 100, false)).toBe(LITE_STEP.used);
    expect(paceOf(9000, 100, false)).toBe(LITE_STEP.over);
    expect(paceOf(9000, 9000, true)).toBe(LITE_STEP.busy);
    expect(paceOf(9000, 9000, false)).toBe(LITE_STEP.rest);
  });
});
