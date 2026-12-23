import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { existsSync } from "node:fs";
import { CITY_SHEETS, live, mergeStill, ramp, SHEETS, skipDarkLights, softDisc } from "./finish.ts";
import { GymGeo, gymMats } from "./gymKit.ts";
import { nearestOn } from "./house.ts";
import { headOf } from "./seatKit.ts";
import type { PlanItem } from "./data.ts";

const item = (k: PlanItem["k"], x: number, y: number, w: number, h: number, round = false): PlanItem => ({ k, x, y, w, h, round });

describe("joining the house's still pieces", () => {
  const G = new GymGeo(gymMats());
  it("draws one mesh a material, whatever the number of pieces", () => {
    const g = new THREE.Group(), a = new THREE.MeshStandardMaterial(), b = new THREE.MeshStandardMaterial();
    for (let i = 0; i < 20; i++) G.b(g, i % 2 ? a : b, 1, 1, 1, i, 0, 0);
    expect(mergeStill(g).group.children).toHaveLength(2);
    expect(g.children).toHaveLength(0);
  });
  it("keeps a rounded box and cylinder exactly their size, turned as they were", () => {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial();
    const inner = new THREE.Group();
    inner.rotation.y = Math.PI / 2;
    inner.position.set(5, 0, 0);
    G.b(inner, m, 2, 0.5, 0.4, 0, 0.25, 0);
    g.add(inner);
    const mesh = mergeStill(g).group.children[0] as THREE.Mesh;
    const box = new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute);
    for (const [got, want] of [[box.min.x, 4.8], [box.max.x, 5.2], [box.min.y, 0], [box.max.y, 0.5], [box.min.z, -1], [box.max.z, 1]] as const) expect(got).toBeCloseTo(want, 5);
    const h = new THREE.Group();
    G.c(h, m, 0.3, 1.2, 0, 0, 0, "x");
    const cyl = new THREE.Box3().setFromBufferAttribute((mergeStill(h).group.children[0] as THREE.Mesh).geometry.attributes.position as THREE.BufferAttribute);
    expect(cyl.max.x - cyl.min.x).toBeCloseTo(1.2, 5);
    expect(cyl.max.y - cyl.min.y).toBeCloseTo(0.6, 2);
  });
  it("faces every triangle outward", () => {
    const g = new THREE.Group();
    G.b(g, new THREE.MeshStandardMaterial(), 1, 0.6, 0.8, 0, 0, 0);
    G.c(g, new THREE.MeshStandardMaterial(), 0.4, 0.5, 0, 0, 0);
    for (const o of mergeStill(g).group.children as THREE.Mesh[]) {
      const p = o.geometry.attributes.position!, ix = o.geometry.index!;
      const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
      for (let i = 0; i < ix.count; i += 3) {
        a.fromBufferAttribute(p, ix.getX(i));
        b.fromBufferAttribute(p, ix.getX(i + 1));
        c.fromBufferAttribute(p, ix.getX(i + 2));
        n.crossVectors(b.clone().sub(a), c.clone().sub(a));
        if (n.length() > 1e-9) expect(n.dot(a.add(b).add(c))).toBeGreaterThan(0);
      }
    }
  });
  it("leaves alone what will move", () => {
    const g = new THREE.Group(), m = new THREE.MeshStandardMaterial();
    G.b(g, m, 1, 1, 1, 0, 0, 0);
    const door = live(G.b(g, m, 1, 1, 1, 2, 0, 0));
    mergeStill(g);
    expect(g.children).toEqual([door]);
  });
});

describe("the light loop", () => {
  it("still finds three's point light loop, and changes it once", () => {
    const chunk = THREE.ShaderChunk.lights_fragment_begin;
    expect(chunk.match(/if \( directLight\.visible \) RE_Direct/g)).toHaveLength(1);
    expect(chunk.indexOf("if ( directLight.visible ) RE_Direct")).toBeLessThan(chunk.indexOf("getSpotLightInfo("));
    expect(skipDarkLights(chunk)).toBe(chunk);
    expect(skipDarkLights("something else")).toBe("something else");
  });
});

describe("which way the furniture looks", () => {
  it("puts a bed's head by its nightstands", () => {
    const bed = item("bed", 100, 100, 190, 200);
    const stands = (y: number) => [bed, item("night", 88, y, 22, 22, true), item("night", 302, y, 22, 22, true)];
    expect(headOf(bed, stands(115))).toBe(Math.PI);
    expect(headOf(bed, stands(285))).toBe(0);
    expect(headOf(bed, [bed])).toBeNull();
  });
  it("turns a stool square to the island, and to nothing across the room", () => {
    const island = item("island", 0, 0, 300, 100);
    expect(nearestOn([island], 40, 130)).toEqual([40, 100]);
    expect(nearestOn([island], 40, 900)).toBeNull();
    // A chair pushed in under the table still looks straight across it.
    expect(nearestOn([island], 40, 8)).toEqual([40, 9]);
  });
});

describe("the sheets Safari gets as files", () => {
  // Safari speckles what is read back from a canvas (2026-12-23): node scripts/haven-surfaces.mjs draws them.
  it("has a file for every one", () => {
    for (const name of [...Object.keys(SHEETS), ...CITY_SHEETS]) expect(existsSync(`apps/world/public/desk/haven-${name}.webp`), name).toBe(true);
  });
});

describe("soft sheets are numbers, not canvases", () => {
  it("a disc is one clean colour, full in the middle and gone at the rim", () => {
    const { data, width } = softDisc(64, [[0, 1], [0.4, 0.4], [1, 0]]).image as { data: Uint8Array; width: number };
    const alpha = (x: number, y: number) => data[(y * width + x) * 4 + 3]!;
    expect(alpha(32, 32)).toBeGreaterThan(240);
    expect(alpha(0, 0)).toBe(0);
    for (let i = 0; i < data.length; i += 4) expect([data[i], data[i + 1], data[i + 2]]).toEqual([255, 255, 255]);
  });
  it("ramp runs straight between its stops and holds at the ends", () => {
    expect([-1, 0, 0.25, 0.5, 2].map((t) => ramp([[0, 1], [0.5, 0], [1, 0]], t))).toEqual([1, 1, 0.5, 0, 0]);
  });
});
