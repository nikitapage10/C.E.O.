import { describe, expect, it } from "vitest";
import { loadOfficeWall, officeWall } from "./officePlan.ts";

/** A made-up home, nothing like the real one: a room ten metres by five with two windows on its far side. */
const M = 1.76 / 0.0254;
const plan = (over = {}) => ({ measured: true, rooms: [{ id: "studio", parts: [[0, 0, 10 * M, 5 * M]] }], windows: [[M, 0, 3 * M, 0], [6 * M, 0, 9 * M, 0], [0, M, 0, 2 * M]], ...over });

describe("the office's own windows (#1366)", () => {
  it("come from the wall with the most of them, against the printer's corner", () => {
    const w = officeWall(plan(), 0.8)!;
    expect(w.left).toBeCloseTo(-9.2, 5);
    expect(w.open.flat().map((n) => Math.round(n * 100) / 100)).toEqual([-8.2, -6.2, -3.2, -0.2]);
  });
  it("read the same from inside whichever way the wall faces", () => {
    const far = officeWall(plan({ windows: [[M, 5 * M, 3 * M, 5 * M], [6 * M, 5 * M, 9 * M, 5 * M]] }), 0.8)!;
    expect(far.open.flat().map((n) => Math.round(n * 100) / 100)).toEqual([-8.2, -5.2, -2.2, -0.2]);
  });
  it("are left alone without a measured plan, a room or windows", async () => {
    for (const p of [null, {}, plan({ measured: false }), plan({ rooms: [] }), plan({ windows: [] }), plan({ windows: "x" })]) expect(officeWall(p, 0.8)).toBeNull();
    expect(await loadOfficeWall(0.8, 50, (async () => new Response("no", { status: 401 })) as typeof fetch)).toBeNull();
    expect(await loadOfficeWall(0.8, 50, (async () => { throw new Error("off"); }) as typeof fetch)).toBeNull();
  });
});
