import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { movers, weld } from "./plantWeld.ts";

const box = (color: number, x = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color }));
  m.position.x = x;
  return m;
};
const meshes = (o: THREE.Object3D) => { const l: THREE.Mesh[] = []; o.traverse((c) => { if ((c as THREE.Mesh).isMesh) l.push(c as THREE.Mesh); }); return l; };

describe("weld", () => {
  it("joins what stands still, each piece in its own colour, and leaves what moves alone", () => {
    const g = new THREE.Group(), arm = new THREE.Group(), a = box(0xff0000), b = box(0x00ff00, 3), tip = box(0x0000ff, 1), tip2 = box(0xffffff, 2);
    arm.add(tip, tip2);
    g.add(a, b, arm);
    const moved = movers(g, [0, 1].map((t) => () => { arm.rotation.z = t; }));
    expect([...moved]).toEqual([arm]);
    weld(g, moved);
    expect(meshes(g)).toHaveLength(2);
    expect(arm.parent).toBe(g);
    expect(meshes(arm)).toHaveLength(1);
    const still = g.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh, c = still.geometry.attributes.color!;
    still.geometry.computeBoundingBox();
    expect(still.geometry.boundingBox!.max.x).toBeCloseTo(3.5);
    expect([c.getX(0), c.getY(0), c.getX(c.count - 1), c.getY(c.count - 1)]).toEqual([1, 0, 0, 1]);
  });

  it("keeps whole a part that is shrunk to nothing while off stage", () => {
    const g = new THREE.Group(), hold = new THREE.Group();
    hold.add(box(1), box(2, 2));
    g.add(hold);
    weld(g, movers(g, [1, 0].map((k) => () => { hold.scale.setScalar(k); })));
    const one = meshes(hold)[0]!;
    one.geometry.computeBoundingBox();
    expect(one.geometry.boundingBox!.max.x).toBeCloseTo(2.5);
  });

  it("winds a mirrored piece the right way out", () => {
    const g = new THREE.Group(), side = new THREE.Group();
    side.scale.x = -1;
    side.add(box(1, 2));
    g.add(side, box(2));
    weld(g, new Set());
    const { position: p, normal: n } = meshes(g)[0]!.geometry.attributes as Record<string, THREE.BufferAttribute>;
    for (let i = 0; i < p!.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p!, i + k)), face = b!.sub(a!).cross(c!.sub(a!));
      expect(face.dot(new THREE.Vector3().fromBufferAttribute(n!, i))).toBeGreaterThan(0);
    }
  });
});
