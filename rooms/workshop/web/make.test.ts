import { describe, expect, it } from "vitest";
import { findings, looseEdges, measure, setDown, UPRIGHT } from "./check.ts";
import { MAKES, makeNamed, sizeFor, startOf, type Sizes } from "./make.ts";

const P2S = { x: 256, y: 256, z: 256 };
/** The volume with its sign: positive when every face looks outward. */
const signed = (t: Float32Array) => {
  let v = 0;
  for (let i = 0; i < t.length; i += 9) {
    const [a, b, c, d, e, f, g, h, k] = t.subarray(i, i + 9) as unknown as [number, number, number, number, number, number, number, number, number];
    v += a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  }
  return v / 6;
};
const stood = (id: string, s: Sizes = {}) => {
  const m = makeNamed(id)!, t = m.build({ ...startOf(m), ...s });
  return { t, m: measure(setDown(t, UPRIGHT, 1)) };
};

describe("things made to size (#1366)", () => {
  it("are closed, face outward, and print as they stand", () => {
    for (const make of MAKES) {
      for (const pick of ["start", "min"] as const) {
        const t = make.build(Object.fromEntries(make.fields.map((q) => [q.id, q[pick]]))), m = measure(setDown(t, UPRIGHT, 1));
        expect(looseEdges(t), `${make.id} ${pick}`).toBe(0);
        expect(signed(t), `${make.id} ${pick}`).toBeGreaterThan(0);
        if (pick === "start") expect(findings(m, 0, P2S, "P2S").filter((q) => !q.ok).map((q) => `${make.id} ${q.id}`)).toEqual([]);
      }
    }
  });

  it("come out at the sizes asked for", () => {
    const tray = stood("tray", { w: 200, d: 120, h: 40, cols: 4, rows: 1 });
    expect(tray.m.size.map((n) => Math.round(n * 10) / 10)).toEqual([200, 120, 40]);
    // More than fits is as many as fit.
    expect(looseEdges(stood("tray", { w: 20, d: 20, cols: 12, rows: 12 }).t)).toBe(0);
    // Four pockets out of the block, down to the floor.
    expect(tray.m.volume).toBeLessThan(200 * 120 * 40 * 0.12);
    expect(stood("pot", { w: 150, h: 130 }).m.size[2]).toBeCloseTo(130, 3);
    expect(stood("pot", { w: 150, h: 130 }).m.size[0]).toBeCloseTo(150, 1);
    expect(stood("clip", { w: 14 }).m.size[2]).toBeCloseTo(14, 3);
  });

  it("stay sound at any size that can be typed", () => {
    let r = 9;
    const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    for (const make of MAKES) for (let n = 0; n < 40; n++) {
      // Every corner of what is allowed, then anywhere between.
      const s = Object.fromEntries(make.fields.map((q, i) => [q.id, sizeFor(q, n < 2 ** make.fields.length ? ((n >> i) & 1 ? q.max : q.min) : q.min + (q.max - q.min) * rnd())]));
      const t = make.build(s), m = measure(setDown(t, UPRIGHT, 1)), at = `${make.id} ${JSON.stringify(s)}`;
      expect(looseEdges(t), at).toBe(0);
      expect(signed(t), at).toBeGreaterThan(0);
      expect(m.hanging, at).toBe(0);
      expect(findings(m, 0, P2S, "P2S").find((q) => q.id === "fit")!.ok, at).toBe(true);
    }
  });

  it("gives the box a lid that drops in", () => {
    const { m } = stood("box", { w: 80, d: 50, h: 30 });
    expect(m.size.map((n) => Math.round(n * 10) / 10)).toEqual([80, 108, 30]);
  });

  it("keeps a typed size to what can be built", () => {
    const [w, , , cols] = makeNamed("tray")!.fields as [never, never, never, never];
    expect(sizeFor(w, 9999)).toBe(256);
    expect(sizeFor(w, 80.26)).toBe(80.3);
    expect(sizeFor(w, Number.NaN)).toBe(160);
    expect(sizeFor(cols, 2.6)).toBe(3);
  });
});
