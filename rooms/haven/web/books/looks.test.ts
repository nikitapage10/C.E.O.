import { describe, expect, it } from "vitest";
import { formOf, indexOf, LOOKS, placeOf, viewOf, type Place } from "./looks.ts";

const place = (): Place => ({ x: 0, y: 0, z: 0, yaw: 0, pitch: 0, size: 1 });

describe("the bookcase's looks", () => {
  for (const { id } of LOOKS)
    for (const tall of [true, false])
      it(`${id}, ${tall ? "upright" : "wide"}: every book has a place of its own and any of them can come forward`, () => {
        for (const n of [1, 7, 60, 248, 400]) {
          const f = formOf(id, n, tall);
          for (const at of new Set([0, 1, Math.floor(n / 2), f.per - 1, f.per, n - 1])) {
            if (at < 0 || at >= n) continue;
            const v = viewOf(f, at), view = { ...v, open: 1, t: 0 };
            expect(indexOf(f, v.row, v.col)).toBe(at);
            const all = Array.from({ length: n }, (_, i) => placeOf(f, i, view, place()));
            const out = all.filter((p) => p.size > 1.01);
            expect(out).toHaveLength(1);
            expect(all[at]!.size).toBeGreaterThan(1.7);
            // It faces the camera, near the middle, and nothing stands nearer.
            expect(Math.abs(all[at]!.x)).toBeLessThan(2.1);
            expect(all[at]!.y).toBeCloseTo(0, 5);
            expect(all[at]!.z).toBeGreaterThan(1);
            expect(Math.max(...all.filter((_, i) => i !== at).map((p) => p.z), -99)).toBeLessThan(0.1);
            // The orrery's rings cross at their two sides, as real ones do.
            if (n > 7 && n <= 248 && id !== "orrery") for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.hypot(all[i]!.x - all[j]!.x, all[i]!.y - all[j]!.y, all[i]!.z - all[j]!.z), `${n} ${at}: ${i} and ${j}`).toBeGreaterThan(0.75);
          }
        }
      });
});
