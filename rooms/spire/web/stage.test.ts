import { describe, expect, it, vi } from "vitest";
import { lines, stand } from "./live.ts";
import { moodAt } from "./mood.ts";
import { COLS, ROWS, tileQuad, tiles } from "./places.ts";
import { warp } from "./stage.ts";

vi.mock("@ceo/engine/web/lite.ts", () => ({ liteStep: () => 0, isLite: () => false }));

describe("the Spire's rooms", () => {
  it("shows Denver's hour", () => {
    expect(moodAt(new Date("2026-12-24T19:00:00Z"))).toBe("day");
    expect(moodAt(new Date("2026-12-24T23:35:00Z"))).toBe("dusk");
    expect(moodAt(new Date("2026-12-24T07:00:00Z"))).toBe("night");
  });

  it("gives every post a tile of its own, the best one the big one", () => {
    const all = tiles(13, 6), taken = new Set<string>();
    expect(all).toHaveLength(13);
    expect(all[6]).toEqual({ col: 3, row: 0, span: 2 });
    for (const t of all)
      for (let c = 0; c < t.span; c++)
        for (let r = 0; r < t.span; r++) {
          expect(t.col + c).toBeLessThan(COLS);
          expect(t.row + r).toBeLessThan(ROWS);
          taken.add(`${t.col + c},${t.row + r}`);
        }
    expect(taken.size).toBe(16);
    expect(tiles(3, 0).every((t) => t.span === 1)).toBe(true);
  });

  it("lays the first tile at the left of the screen", () => {
    const [tl, tr, br] = tileQuad(0, 0, 1);
    expect(tl[0]).toBeLessThan(tr[0]);
    expect(tr[2]).toBeGreaterThan(br[2]);
    expect(tileQuad(COLS - 1, 0, 1)[1][0]).toBeCloseTo(-tl[0], 1);
  });

  it("warps a box onto four corners", () => {
    const q = [[10, 20], [110, 30], [100, 140], [5, 120]] as [number, number][];
    const m = /matrix3d\((.*)\)/.exec(warp(200, 100, q))![1]!.split(",").map(Number);
    const at = (x: number, y: number) => {
      const w = m[3]! * x + m[7]! * y + m[15]!;
      return [(m[0]! * x + m[4]! * y + m[12]!) / w, (m[1]! * x + m[5]! * y + m[13]!) / w];
    };
    for (const [i, [x, y]] of ([[0, 0], [200, 0], [200, 100], [0, 100]] as const).entries()) {
      expect(at(x, y)[0]).toBeCloseTo(q[i]![0], 2);
      expect(at(x, y)[1]).toBeCloseTo(q[i]![1], 2);
    }
  });

  it("stands the ideas apart", () => {
    const all = stand(20);
    expect(all).toHaveLength(13);
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(1.9);
  });

  it("breaks a title into lines, and ends a long one in an ellipsis", () => {
    const x = { measureText: (s: string) => ({ width: s.length }) as TextMetrics };
    expect(lines(x, "The weekly one-pager", 12, 3)).toEqual(["The weekly", "one-pager"]);
    expect(lines(x, "one two three four five six", 9, 2)).toEqual(["one two", "three…"]);
  });
});
