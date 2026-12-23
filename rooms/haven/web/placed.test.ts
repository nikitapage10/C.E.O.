import { describe, expect, it } from "vitest";
import type { HavenPlan } from "./data.ts";
import { backing } from "./placed.ts";

// Made-up rooms, not anyone's home.
const plan = {
  rooms: [
    { id: "kitchen", parts: [[0, 0, 200, 150]] },
    { id: "living", parts: [[200, 0, 200, 150]] },
  ],
} as unknown as HavenPlan;

describe("which wall a piece backs onto", () => {
  it("backs a cabinet run onto the wall behind it when it carries on past its own room", () => {
    const b = backing(plan, 20, 4, 260, 40);
    expect(b).toEqual({ rot: Math.PI, along: 240, into: 36 });
  });

  it("still takes the nearest wall for a piece a little way into it", () => {
    expect(backing(plan, 150, 50, 203, 100).rot).toBe(Math.PI / 2);
  });
});
