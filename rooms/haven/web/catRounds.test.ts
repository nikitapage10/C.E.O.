import { describe, expect, it } from "vitest";
import { at, BRISK, CatRounds, DASH } from "./catRounds.ts";
import { dice } from "./machines/kit.ts";
import { boothX, SPAN } from "./petBooths.ts";

/** What Myshka gets up to on the Pets page (#1369). */
describe("Myshka's rounds", () => {
  const long = () => {
    const roll = dice(3), r = new CatRounds(() => roll()), all = [r.next({ x: 0, z: 5, heading: 0 })];
    for (let i = 0; i < 300; i++) all.push(r.next(all.at(-1)!.spot));
    return all;
  };
  it("never stays put, sleeps now and then, and runs only when there is room to", () => {
    const all = long();
    all.slice(1).forEach((s, i) => {
      const was = all[i]!, d = Math.hypot(s.spot.x - was.spot.x, s.spot.z - was.spot.z);
      expect(d).toBeGreaterThan(1);
      if (s.gait === DASH) expect(d).toBeGreaterThan(13);
      if (s.act === "nap") expect(was.act).not.toBe("nap");
    });
    for (const act of ["sit", "groom", "nap", "stand"]) expect(all.some((s) => s.act === act)).toBe(true);
    expect(all.some((s) => s.gait === DASH)).toBe(true);
  });
  it("goes to the machine something really happened at", () => {
    const s = new CatRounds(() => 0.5).to("dry");
    expect(s).toMatchObject({ act: "eat", gait: BRISK, spot: at("dry") });
    expect(Math.abs(s.spot.x - boothX(0))).toBeLessThan(SPAN / 8);
    expect(new CatRounds(() => 0.5).to("litter").act).toBe("watch");
  });
  it("comes to the front when called, and faces out", () => {
    const s = new CatRounds(() => 0.5).greet({ x: 9, z: 4.6, heading: 1 });
    expect(s.spot.z).toBeGreaterThan(6.5);
    expect(Math.abs(s.spot.heading)).toBeLessThan(0.5);
  });
});
