import { describe, expect, it } from "vitest";
import { Flock } from "./islandBirds.ts";

/** The same "random" numbers every run. */
const seeded = (s = 7) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const fly = (f: Flock, secs: number, hands: { x: number; y: number }[] = [], from = 0) => {
  for (let i = 0; i < secs * 60; i++) f.step(1 / 60, hands, from + i / 60);
};
const middle = (f: Flock) => ({ x: f.birds.reduce((a, b) => a + b.x, 0) / f.birds.length, y: f.birds.reduce((a, b) => a + b.y, 0) / f.birds.length });

describe("the island's birds", () => {
  it("stay over the table, always flying", () => {
    const f = new Flock(26, 3, seeded());
    for (let s = 0; s < 60; s += 5) {
      fly(f, 5, [], s);
      for (const b of f.birds) {
        expect(b.x).toBeGreaterThan(0);
        expect(b.x).toBeLessThan(3);
        expect(b.y).toBeGreaterThan(0);
        expect(b.y).toBeLessThan(1);
        expect(Math.hypot(b.vx, b.vy)).toBeGreaterThan(0.1);
      }
    }
  });

  it("break away from a hand", () => {
    const f = new Flock(26, 3, seeded());
    fly(f, 2);
    const hand = middle(f), near = () => f.birds.filter((b) => Math.hypot(b.x - hand.x, b.y - hand.y) < 0.2).length;
    expect(near()).toBeGreaterThan(5);
    fly(f, 1.5, [hand], 2);
    expect(near()).toBe(0);
  });
});
