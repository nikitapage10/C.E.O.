import { describe, expect, it } from "vitest";
import { ELEMENTS } from "./element.ts";
import { heightAt } from "./world.ts";

describe("the ground on an open book (#1393)", () => {
  it.each(ELEMENTS)("%s stands on the pages and runs out before the box does", (e) => {
    let most = 0;
    for (let x = -0.19; x <= 0.19; x += 0.01) for (let z = -0.145; z <= 0.145; z += 0.01) {
      const h = heightAt(e, x, z);
      expect(h).toBeGreaterThan(-0.06);
      most = Math.max(most, h);
    }
    expect(most).toBeLessThan(0.2);
    for (const [x, z] of [[0.195, 0], [-0.195, 0.05], [0, 0.15], [0.1, -0.15]] as const) expect(heightAt(e, x, z)).toBe(0);
  });
});
