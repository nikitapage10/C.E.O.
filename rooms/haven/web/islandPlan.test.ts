import { describe, expect, it } from "vitest";
import type { HavenPlan, PlanItem, Seg } from "./data.ts";
import { clearOfRig, fourStools, rigSpot } from "./islandPlan.ts";

// A made-up kitchen: cabinets along the top wall, the island below them, a plain wall below that.
const island: PlanItem = { k: "island", x: 200, y: 200, w: 200, h: 70 } as PlanItem;
const range: PlanItem = { k: "range", x: 260, y: 10, w: 60, h: 50 } as PlanItem;
const top: Seg = [0, 0, 600, 0], wall: Seg = [100, 400, 600, 400];
const plan = (items: PlanItem[]) => ({ items }) as unknown as HavenPlan;

describe("where the island's projector hangs", () => {
  it("is the wall across from the cabinets, level with the island's middle", () => {
    expect(rigSpot(plan([island, range]), [top, wall])).toMatchObject({ x: 300, y: 400, out: [0, -1], reach: 165 });
  });

  it("works the same for an island that runs the other way", () => {
    const turn = (i: PlanItem) => ({ ...i, x: i.y, y: i.x, w: i.h, h: i.w });
    const walls: Seg[] = [[0, 0, 0, 600], [400, 100, 400, 600]];
    expect(rigSpot(plan([turn(island), turn(range)]), walls)).toMatchObject({ x: 400, y: 300, out: [-1, 0], reach: 165 });
  });

  it("moves along to solid wall beside a doorway, and gives up when there is none near", () => {
    expect(rigSpot(plan([island, range]), [top, [330, 400, 600, 400]])?.x).toBe(354);
    expect(rigSpot(plan([island, range]), [top, [480, 400, 600, 400]])).toBeNull();
  });

  it("is nowhere without an island, or with the wall across the room", () => {
    expect(rigSpot(plan([range]), [top, wall])).toBeNull();
    expect(rigSpot(plan([island, range]), [top, [100, 700, 600, 700]])).toBeNull();
  });
});

describe("the canvases on that wall", () => {
  const art = (x: number, y = 397): PlanItem => ({ k: "art", x, y, w: 80, h: 6 }) as PlanItem;
  const after = (i: PlanItem) => clearOfRig(plan([island, range, i]), () => [top, wall]).items[2]!;

  it("move clear of the mounts, and only the ones in the way", () => {
    expect(after(art(270)).x).toBeGreaterThanOrEqual(324);
    expect(after(art(450)).x).toBe(450);
    expect(after(art(270, 3)).x).toBe(270);
  });

  it("leave the saved plan as it was", () => {
    const mine = plan([island, range, art(270)]);
    clearOfRig(mine, () => [top, wall]);
    expect(mine.items[2]!.x).toBe(270);
  });
});

describe("the island's bar stools", () => {
  const stool = (x: number, y = 290): PlanItem => ({ k: "stool", x, y, w: 20, h: 20, round: true }) as PlanItem;
  const at = (p: HavenPlan) => p.items.filter((i) => i.k === "stool").map((i) => [i.x, i.y]);

  it("are four, evenly along the side they already stand on, however many the plan has", () => {
    const four = [[215, 290], [265, 290], [315, 290], [365, 290]];
    expect(at(fourStools(plan([island, stool(220), stool(290), stool(360)])))).toEqual(four);
    expect(at(fourStools(plan([island, ...four.map(([x]) => stool(x!)), stool(300)])))).toEqual(four);
  });

  it("are not made up for an island without any", () => {
    expect(at(fourStools(plan([island, stool(290, 900)])))).toEqual([[290, 900]]);
  });
});
