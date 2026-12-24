import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fitOf } from "./PetsStill.tsx";
import { nicheShot, NICHE_VIEW, SHOTS, stillUrl, WALL_FRAME, type Shot, type StillView } from "./petStills.ts";

const ok = SHOTS.wall.states;

describe("the Pets page's pictures", () => {
  it("shows a machine as its reading says it is", () => {
    expect(nicheShot("dry", ok)).toBe("dry");
    expect(nicheShot("dry", { ...ok, dry: { ...ok.dry!, low: true } })).toBe("dry-other");
    expect(nicheShot("wet", { ...ok, wet: { ...ok.wet!, lidOpen: true } })).toBe("wet-other");
    expect(nicheShot("fountain", { ...ok, fountain: { ...ok.fountain!, flowing: false } })).toBe("fountain-other");
    expect(nicheShot("litter", { ...ok, litter: { ...ok.litter!, cat: true } })).toBe("litter-cat");
    expect(nicheShot("fountain", { ...ok, fountain: null })).toBe("fountain-other");
  });

  it("has every picture", () => {
    for (const s of Object.keys(SHOTS) as Shot[]) expect(existsSync(new URL(`../../../apps/world/public${stillUrl(s)}`, import.meta.url)), s).toBe(true);
  });

  it("is laid out by the numbers it was taken with", () => {
    const css = readFileSync(new URL("./pets.css", import.meta.url), "utf8");
    const frame = (v: StillView) => ({ w: v.w - v.left - v.right, h: v.h - v.top - v.bottom });
    for (const v of [WALL_FRAME, NICHE_VIEW]) {
      const { w, h } = frame(v);
      for (const s of [`--k: calc(${w} / ${h})`, `top: calc(-${v.top} / ${h} * 100%)`, `left: calc(-${v.left} / ${w} * 100%)`, `width: calc(${v.w} / ${w} * 100%)`]) expect(css).toContain(s);
    }
  });

  it("keeps a long word inside its quarter", () => {
    expect(fitOf("LOW")).toBe(6.4);
    expect(fitOf("OFFLINE")).toBeLessThan(4);
  });
});
