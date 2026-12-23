import { describe, expect, it } from "vitest";
import { FAKE_PLAN } from "../../../api/_haven/plan.fixture.ts";
import type { LiveMap } from "./liveRun.ts";
import { keepIn, placerOf, runOnPlan, segmentAt, type Pt } from "./vacuumPlace.ts";

/** The made-up home as the vacuum would map it: 5 cm pixels, turned a quarter `turns` times, and a little off here and there. */
function mapOf(turns: number, wobble = 0): { map: LiveMap; see: (p: Pt) => Pt } {
  const rooms = FAKE_PLAN.rooms.filter((r) => !r.detached);
  const see = ([x, y]: Pt): Pt => {
    let p: Pt = [x / 5, y / 5];
    for (let i = 0; i < turns; i++) p = [200 - p[1], p[0]];
    return p;
  };
  const live = rooms.map((r, i) => {
    const [x, y, w, h] = r.parts[0]!;
    const shift = wobble * (i % 2 ? 1 : -1);
    const a = see([x + shift, y]), b = see([x + w + shift, y + h]);
    const x0 = Math.round(Math.min(a[0], b[0])), x1 = Math.round(Math.max(a[0], b[0])), y0 = 2 * Math.round(Math.min(a[1], b[1]) / 2), y1 = Math.max(a[1], b[1]);
    const runs: number[] = [];
    for (let yy = y0; yy < y1; yy += 2) runs.push(yy, x0, x1 - x0);
    return { segment: 16 + i, name: r.vacuum ?? `Room ${16 + i}`, runs, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, order: null, pct: null, state: "off" as const };
  });
  return { map: { w: 200, h: 200, rooms: live, walls: [], path: [], robot: null, charger: null }, see };
}
const near = (a: Pt, b: Pt, by: number) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(by);

describe("the vacuum's place on the plan", () => {
  it.each([0, 1, 2, 3])("finds it whichever way the map lies (%i quarter turns)", (turns) => {
    const { map, see } = mapOf(turns);
    const place = placerOf(FAKE_PLAN, map)!;
    for (const p of [[130, 200], [400, 200], [800, 300], [450, 600], [900, 700]] as Pt[]) near(place.at(see(p)), p, 12);
  });

  it("stays close when the plan was tidied up", () => {
    const { map, see } = mapOf(1, 25);
    const place = placerOf(FAKE_PLAN, map)!;
    for (const p of [[130, 200], [400, 200], [800, 300]] as Pt[]) near(place.at(see(p)), p, 60);
  });

  it("keeps it in the room it says it is in, clear of the wall", () => {
    const { map, see } = mapOf(0);
    const at = placerOf(FAKE_PLAN, map)!.at(see([222, 100]));
    expect(at[0]).toBeGreaterThanOrEqual(235);
    expect(keepIn([[0, 0, 100, 20]], [50, 90])).toEqual([50, 10]);
  });

  it("is not placed on a guess", () => {
    const { map } = mapOf(0);
    expect(placerOf(FAKE_PLAN, { ...map, rooms: map.rooms.slice(0, 2) })).toBeNull();
    expect(placerOf(FAKE_PLAN, { ...map, rooms: map.rooms.map((r) => ({ ...r, name: "Somewhere" })) })).toBeNull();
  });

  it("carries the run over: its path, the robot and its room", () => {
    const { map, see } = mapOf(2);
    const path = ([[400, 100], [400, 150], [420, 200]] as Pt[]).map(see);
    const robot = { x: path[2]![0], y: path[2]![1], a: 0 };
    expect(segmentAt(map, path[0]!)).toBe(17);
    const run = runOnPlan(FAKE_PLAN, { ...map, path: path.flat(), robot })!;
    expect(run.room).toBe("Kitchen");
    expect(run.path).toHaveLength(3);
    near(run.at, [420, 200], 12);
    expect(runOnPlan(FAKE_PLAN, map)).toBeNull();
  });
});
