import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ISLAND_IN } from "./islandSize.ts";
import { feetMoved, slideView } from "./islandView.ts";

describe("the Island page's view", () => {
  it.each([[390, 730], [1280, 650]])("never squashes the table: a square stays square on a %i by %i screen", (w, h) => {
    const c = new PerspectiveCamera(30, w / h, 0.1, 60);
    c.position.set(0, 0, 5);
    slideView(c, w / h, 0.1);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    const o = new Vector3(0, 0, 0).project(c), x = new Vector3(1, 0, 0).project(c), y = new Vector3(0, 1, 0).project(c);
    expect((x.x - o.x) * w).toBeCloseTo((y.y - o.y) * h, 3);
    expect(c.aspect).toBeCloseTo(w / h);
    expect(o.y).toBeCloseTo(0.2);
  });

  it("counts a move in feet, five to the inch", () => {
    const at = { u: 0.2, v: 0.5 };
    expect(feetMoved(at, at)).toBe(0);
    expect(feetMoved(at, { u: 0.2 + 7 / (ISLAND_IN.long - ISLAND_IN.rim * 2), v: 0.5 })).toBe(35);
  });
});
