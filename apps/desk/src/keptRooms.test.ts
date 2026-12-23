import { afterEach, describe, expect, it, vi } from "vitest";
import { keepsLast, keptAfter, settleShown } from "./keptRooms.ts";

describe("kept rooms", () => {
  it("keeps only the room on screen and the last keepable room left", () => {
    expect(keptAfter(["today"], "haven")).toEqual(["haven", "today"]);
    expect(keptAfter(["haven", "today"], "relay")).toEqual(["relay", "haven"]);
    expect(keptAfter(["relay", "haven"], "haven")).toEqual(["haven", "relay"]);
    expect(keptAfter(["haven", "relay"], "haven")).toEqual(["haven", "relay"]);
  });

  it("never keeps any other room once it is left, and the last keepable one stays through it", () => {
    expect(keptAfter(["foundry"], "boiler")).toEqual(["boiler"]);
    expect(keptAfter(["haven"], "green")).toEqual(["green", "haven"]);
    expect(keptAfter(["green", "haven"], "spire")).toEqual(["spire", "haven"]);
    expect(keptAfter(["spire", "haven"], "today")).toEqual(["today", "haven"]);
  });

  it("keeps nothing where the device can't spare it", () => {
    expect(keptAfter(["haven", "today"], "green", false)).toEqual(["green"]);
  });
});

describe("which devices keep the last room", () => {
  afterEach(() => vi.unstubAllGlobals());
  const screen = (...on: string[]) => vi.stubGlobal("window", { matchMedia: (q: string) => ({ matches: on.some((o) => q.includes(o)) }) });

  it("a computer does, unless it reports little memory", () => {
    screen();
    expect(keepsLast({ deviceMemory: 8 })).toBe(true);
    expect(keepsLast({})).toBe(true);
    expect(keepsLast({ deviceMemory: 2 })).toBe(false);
  });

  it("a phone or a touch screen never does, even when it doesn't report its memory (Safari)", () => {
    screen("max-width");
    expect(keepsLast({})).toBe(false);
    screen("coarse");
    expect(keepsLast({})).toBe(false);
  });
});

describe("a kept room shown again (#958)", () => {
  const anim = (name: string | null, iterations: number) => {
    const a = { finished: false, effect: { getComputedTiming: () => ({ iterations }) }, finish: () => void (a.finished = true) };
    return name === null ? a : Object.assign(a, { animationName: name });
  };
  const page = (list: ReturnType<typeof anim>[]) => ({ dataset: {} as DOMStringMap, getAnimations: () => list as unknown as Animation[] });

  it("plays its entrances the first time, and marks it seen", () => {
    const rise = anim("wv-page-in", 1);
    const el = page([rise]);
    expect(settleShown(el)).toBe(0);
    expect(rise.finished).toBe(false);
    expect(el.dataset.seen).toBe("");
  });

  it("finishes its one-shot CSS animations each time after, leaving loops and script animations alone", () => {
    const rise = anim("wv-page-in", 1), rule = anim("fl-draw", 1), sheet = anim("hv-in", 1), breathe = anim("hv-breathe", Infinity), swarm = anim(null, 1);
    const el = page([rise, rule, sheet, breathe, swarm]);
    settleShown(el);
    expect(settleShown(el)).toBe(3);
    expect([rise, rule, sheet].every((a) => a.finished)).toBe(true);
    expect(breathe.finished).toBe(false);
    expect(swarm.finished).toBe(false);
  });
});
