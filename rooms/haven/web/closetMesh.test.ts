import { describe, expect, it } from "vitest";
import { garment, softShadow, type Cover } from "./closetMesh.ts";

/** A tee: a body with two sleeves standing off it, coverage only. */
function tee(n = 64): Cover {
  const pad = 0.03;
  const alpha = Float32Array.from({ length: n * n }, (_, i) => {
    const u = ((i % n) / (n - 1)) * (1 + 2 * pad) - pad;
    const v = (Math.floor(i / n) / (n - 1)) * (1 + 2 * pad) - pad;
    const body = u > 0.28 && u < 0.72 && v > 0.01 && v < 0.99;
    const sleeves = v > 0.55 && v < 0.9 && u > 0.01 && u < 0.99;
    return body || sleeves ? 1 : 0;
  });
  return { alpha, n, pad };
}

describe("a garment's body", () => {
  const g = garment(tee(), "top", 0.7, 0.75);
  const at = (i: number) => [g.position[i * 3]!, g.position[i * 3 + 1]!, g.position[i * 3 + 2]!] as const;

  it("is one closed skin: every edge is shared by exactly two triangles", () => {
    const edges = new Map<string, number>();
    for (let t = 0; t < g.index.length; t += 3)
      for (let k = 0; k < 3; k++) {
        const [a, b] = [g.index[t + k]!, g.index[t + ((k + 1) % 3)]!];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    expect([...edges.values()].filter((n) => n !== 2)).toEqual([]);
  });

  it("has the front in front of the back, and swells more in the body than the sleeves", () => {
    const thick = (test: (x: number, y: number) => boolean) => {
      const z = { f: -9, b: 9 };
      for (let i = 0; i < g.side.length; i++) {
        const [x, y, d] = at(i);
        if (!test(x, y)) continue;
        if (g.side[i] === 1) z.f = Math.max(z.f, d);
        if (g.side[i] === -1) z.b = Math.min(z.b, d);
      }
      return z.f - z.b;
    };
    const body = thick((x, y) => Math.abs(x) < 0.05 && y < -0.3 && y > -0.5);
    expect(body).toBeGreaterThan(0.08);
    expect(thick((x, y) => x > 0.33 && y > -0.35 && y < -0.1)).toBeLessThan(body);
  });

  it("leans the neck back and points its front at the room", () => {
    const top = [...g.side.keys()].filter((i) => Math.abs(at(i)[0]) < 0.03 && at(i)[1] > -0.02);
    expect(Math.min(...top.map((i) => at(i)[2]))).toBeLessThan(-0.03);
    const chest = [...g.side.keys()].filter((i) => g.side[i] === 1 && Math.abs(at(i)[0]) < 0.05 && Math.abs(at(i)[1] + 0.4) < 0.05);
    expect(chest.every((i) => g.normal[i * 3 + 2]! > 0.9)).toBe(true);
  });

  it("throws a shadow that fades out before the edge of its picture", () => {
    const m = 64;
    const s = softShadow(tee(), m);
    expect(s[(m / 2) * m + m / 2]).toBeGreaterThan(200);
    for (let i = 0; i < m; i++) expect(Math.max(s[i]!, s[i * m]!, s[(m - 1) * m + i]!)).toBe(0);
  });
});
