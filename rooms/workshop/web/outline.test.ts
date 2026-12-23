import { describe, expect, it } from "vitest";
import { makeNamed, startOf } from "./make.ts";
import { along, outlineAt } from "./outline.ts";

/** Z up to y up, as the scene does it. */
const yUp = (t: Float32Array) => { const o = new Float32Array(t.length); for (let i = 0; i < t.length; i += 3) o.set([t[i]!, t[i + 2]!, -t[i + 1]!], i); return o; };

describe("the nozzle's line", () => {
  it("goes round the wall of a pot, outside and in, on the wall", () => {
    const pot = makeNamed("pot")!, line = outlineAt(yUp(pot.build(startOf(pot))), null, 50), at = { x: 0, z: 0 };
    expect(line.length).toBeGreaterThan(200);
    for (let far = 0; far < 700; far += 13) {
      along(line, far, at);
      const r = Math.hypot(at.x, at.z);
      expect(r).toBeGreaterThan(45);
      expect(r).toBeLessThan(55);
    }
  });
  it("is empty above the print", () => {
    const pot = makeNamed("pot")!;
    expect(outlineAt(yUp(pot.build(startOf(pot))), null, 500)).toHaveLength(0);
  });
});
