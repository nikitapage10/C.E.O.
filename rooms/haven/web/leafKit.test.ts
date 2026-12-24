import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { basin, cushion, drape } from "./bedding.ts";
import { Foliage, leafMat } from "./leafKit.ts";
import { RISE } from "./style.ts";

const boxOf = (g: THREE.BufferGeometry) => new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute);

describe("the house's plants and bedding", () => {
  it("stands a plant at its real height, whether or not the house stretches it", () => {
    const high = [RISE, 1].map((squash) => {
      const f = new Foliage(squash);
      f.snake([0, 0, 0]);
      return boxOf(f.mesh(new THREE.MeshBasicMaterial()).geometry).max.y * squash;
    });
    expect(high[0]).toBeCloseTo(high[1]!, 5);
    // Its tallest blade is about 34 inches up.
    expect((high[0]! * 100) / RISE).toBeGreaterThan(28);
    expect((high[0]! * 100) / RISE).toBeLessThan(38);
  });

  it("keeps every leaf on its own part of the sheet, and few enough of them", () => {
    const f = new Foliage(1);
    f.fig([0, 0, 0]);
    const g = f.mesh(leafMat()).geometry, uv = g.attributes.uv!;
    for (let i = 0; i < uv.count; i++) expect(uv.getX(i) > 2 / 8 && uv.getX(i) < 3 / 8 || uv.getX(i) > 7 / 8).toBe(true);
    expect(g.index!.count / 3).toBeLessThan(1000);
  });

  it("hangs the duvet clear of the bed's sides", () => {
    const p = drape(1.4, -0.7, 0.3, 0.3, 0.04).attributes.position!;
    for (let i = 0; i < p.count; i++) if (p.getY(i) * RISE < -0.12 && p.getZ(i) > -0.6) expect(Math.abs(p.getX(i))).toBeGreaterThan(0.68);
  });

  it("stands a back cushion on its edge at its real height, its two halves facing apart", () => {
    const [front, rear] = cushion(0.6, 0.3, 0.12, 0.2, true).map((g) => boxOf(g));
    expect(front!.max.y * RISE).toBeCloseTo(0.15, 5);
    expect(front!.max.z).toBeCloseTo(0.06, 2);
    expect(rear!.min.z).toBeCloseTo(-0.06, 2);
  });

  it("keeps the tub's basin inside its outer walls and off the floor", () => {
    const b = boxOf(basin(1.2, 0.7, 0.24));
    expect([b.min.x, b.max.x, b.max.z, b.max.y]).toEqual([-0.6, 0.6, 0.35, 0.24].map((v) => expect.closeTo(v, 4)));
  });
});
