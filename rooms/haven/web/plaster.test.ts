import { expect, it } from "vitest";
import type { HavenPlan, Seg } from "./data.ts";
import { plaster } from "./plaster.ts";

const plan = {
  rooms: [
    { detached: false, parts: [[0, 0, 100, 100]] },
    { detached: false, parts: [[100, 0, 100, 100]] },
    { detached: true, parts: [[500, 0, 100, 100]] },
  ],
  windows: [[20, 0, 60, 0]],
} as unknown as HavenPlan;
const walls: Seg[] = [[0, 0, 200, 0], [100, 0, 100, 100], [0, 0, 0, 100], [500, 0, 600, 0]];
const faces = plaster(plan, walls, { wall: 10, top: 9, sill: () => 1 });

it("whitens outside walls on their room side only, and leaves walls between rooms and other blocks alone", () => {
  expect(faces.filter((f) => f.seg[0] === f.seg[2])).toEqual([{ seg: [0, 0, 0, 100], into: [1, 0], y0: 0, y1: 10 }]);
  expect(faces.filter((f) => f.seg[1] === f.seg[3]).every((f) => f.into[1] === 1)).toBe(true);
  expect(faces.some((f) => f.seg[0] >= 500)).toBe(false);
});

it("leaves the windows open, with wall under and over them", () => {
  expect(faces.filter((f) => f.seg[0] === 20).map((f) => [f.y0, f.y1])).toEqual([[0, 1], [9, 10]]);
});

it("leaves a balcony door open from the floor to the window tops, with wall over it", () => {
  const door: Seg = [120, 0, 160, 0];
  const got = plaster({ ...plan, balconies: [door] }, walls, { wall: 10, top: 9, sill: (w) => (w === door ? 0 : 1) });
  expect(got.filter((f) => f.seg[0] === 120).map((f) => [f.y0, f.y1])).toEqual([[9, 10]]);
});
