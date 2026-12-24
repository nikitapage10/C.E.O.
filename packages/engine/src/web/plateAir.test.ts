import { describe, expect, it } from "vitest";
import { CLEAR, type SkyLook } from "./home/outside.ts";
import { airLook } from "./plateAir.ts";

const at = (day: number, glow = 0, look: Partial<SkyLook> = {}) => airLook({ day, glow, look: { ...CLEAR, ...look } });
const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0);

describe("the sky over a pictured place (#1370, #1386)", () => {
  it("is darker at night than by day, overhead and on the ground, and has stars only then", () => {
    expect(sum(at(0).top)).toBeLessThan(sum(at(1).top) / 4);
    expect(sum(at(0).cast)).toBeLessThan(sum(at(1).cast));
    expect(at(0).stars).toBe(1);
    expect(at(1).stars).toBe(0);
    expect(at(0, 0, { cloud: 0.9 }).stars).toBe(0);
  });

  it("is warm along the horizon at dusk, unless cloud shuts it out", () => {
    expect(sum(at(1).warm)).toBe(0);
    expect(sum(at(0.5, 1, { cloud: 1 }).warm)).toBeLessThan(sum(at(0.5, 1).warm) / 4);
  });

  it("darkens the ground in a storm and whitens the mountains with snow on them", () => {
    expect(sum(at(1, 0, { cloud: 1, storm: true, gloom: 0.48 }).cast)).toBeLessThan(sum(at(1, 0, { cloud: 1 }).cast));
    expect(sum(at(1, 0, { lying: 1 }).hill)).toBeGreaterThan(sum(at(1).hill));
  });
});
