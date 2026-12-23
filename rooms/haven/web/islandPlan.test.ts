import { describe, expect, it } from "vitest";
import type { HavenPlan, PlanItem, Seg } from "./data.ts";
import { clearOfRig, realIsland, rigSpot } from "./islandPlan.ts";
import { ISLAND_IN, WALL_TO_MIDDLE_IN } from "./islandSize.ts";
import { RISE } from "./style.ts";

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

describe("the island as it really is", () => {
  const stool = (x: number, y = 290): PlanItem => ({ k: "stool", x, y, w: 20, h: 20, round: true }) as PlanItem;
  const drawn = [island, range, stool(220), stool(290), stool(360)];
  const real = (items: PlanItem[], walls: Seg[] = [top, wall]) => realIsland(plan(items), () => walls).items;
  const W = Math.round(ISLAND_IN.long * RISE), H = Math.round(ISLAND_IN.deep * RISE);

  it("has its real size, its middle the measured way off the projector's wall", () => {
    const i = real(drawn).find((x) => x.k === "island")!;
    expect([i.w, i.h, i.x + i.w / 2]).toEqual([W, H, 300 + (W % 2) / 2]);
    expect(Math.abs(400 - (i.y + i.h / 2) - WALL_TO_MIDDLE_IN * RISE)).toBeLessThanOrEqual(1);
  });

  it("keeps the walkway: where moving would crowd the cabinets, its edge on their side stays put", () => {
    const i = real([...drawn, { ...range, y: 190, x: 300 }]).find((x) => x.k === "island")!;
    expect([i.y, i.h]).toEqual([island.y, H]);
  });

  it("has four stools along the side they stood on, none in it or in each other, however many the plan has", () => {
    for (const items of [drawn, [...drawn, stool(250), stool(330)]]) {
      const all = real(items), i = all.find((x) => x.k === "island")!, s = all.filter((x) => x.k === "stool");
      expect(s).toHaveLength(4);
      s.forEach((x, k) => {
        expect(x.y).toBeGreaterThanOrEqual(i.y + i.h);
        if (k) expect(x.x).toBeGreaterThan(s[k - 1]!.x + x.w);
      });
    }
    expect(real([island, range, stool(290, 900)]).filter((x) => x.k === "stool")).toEqual([stool(290, 900)]);
  });

  it("takes the bin at its end with it, and works turned", () => {
    const turn = (i: PlanItem) => ({ ...i, x: i.y, y: i.x, w: i.h, h: i.w });
    const bin = { k: "bin", x: 406, y: 219, w: 24, h: 32 } as PlanItem, all = real([...drawn, bin]);
    const i = all.find((x) => x.k === "island")!;
    expect(all.find((x) => x.k === "bin")!.x).toBe(i.x + i.w + 6);
    const side = real([...drawn, bin].map(turn), [[0, 0, 0, 600], [400, 100, 400, 600]]);
    expect(side).toEqual(all.map(turn));
  });
});
