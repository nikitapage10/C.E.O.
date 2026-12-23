import { describe, expect, it } from "vitest";
import { sees, type Wall } from "./lidar.ts";

const room: Wall[] = [[0, 0, 10, 0], [10, 0, 10, 6], [10, 6, 0, 6], [0, 6, 0, 0]];
describe("how far the vacuum's turret sees", () => {
  it("to each wall of a closed room", () => {
    const [e, s, w, n] = sees(room, 3, 2, 4, 50);
    expect([e, s, w, n].map((x) => Math.round(x! * 1000) / 1000)).toEqual([7, 4, 3, 2]);
  });
  it("out through a doorway, and no further than it can", () => {
    const door: Wall[] = [[10, 0, 10, 1.5], [10, 2.5, 10, 6], ...room.filter((_, i) => i !== 1)];
    expect(sees(door, 3, 2, 4, 50)[0]).toBe(50);
    expect(sees(door, 3, 4, 4, 50)[0]).toBeCloseTo(7, 5);
  });
});
