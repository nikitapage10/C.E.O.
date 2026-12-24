import { describe, expect, it } from "vitest";
import { airLook, DUSK, type Air } from "./plateAir.ts";

const at = (o: Partial<Air>) => airLook({ day: 1, glow: 0, cloud: 0, rain: 0, snow: 0, fog: 0, ...o });
const sum = (c: readonly number[]) => c.reduce((a, b) => a + b, 0);

describe("the sky over a pictured place (#1370)", () => {
  it("is darker at night than by day, overhead and on the ground, and has stars only then", () => {
    expect(sum(at({ day: 0 }).top)).toBeLessThan(sum(at({}).top) / 4);
    expect(sum(at({ day: 0 }).cast)).toBeLessThan(sum(at({}).cast));
    expect(at({ day: 0 }).stars).toBe(1);
    expect(at({}).stars).toBe(0);
    expect(at({ day: 0, cloud: 0.9 }).stars).toBe(0);
  });

  it("is warm along the horizon at dusk, unless cloud shuts it out", () => {
    expect(sum(at({}).warm)).toBe(0);
    expect(sum(airLook(DUSK).warm)).toBeGreaterThan(0.5);
    expect(sum(airLook({ ...DUSK, cloud: 1 }).warm)).toBeLessThan(sum(airLook(DUSK).warm) / 4);
  });

  it("keeps every share and colour in range, whatever it is given", () => {
    const wild = at({ day: 7, glow: -2, cloud: NaN, rain: 9, snow: 4, fog: 3 });
    for (const v of [...wild.top, ...wild.low, ...wild.cloudy, wild.cloud, wild.rain, wild.snow, wild.fog]) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
});
