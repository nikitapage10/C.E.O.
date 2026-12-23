import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** What the rooms' own 3D scenes are built with (the Workshop's bench, the Spire's tower). Lazily loaded scene modules only. */

/** Makes and keeps track of what has to be thrown away. */
export class Kit {
  private readonly bin: { dispose(): void }[] = [];
  keep<T extends { dispose(): void }>(t: T): T {
    this.bin.push(t);
    return t;
  }
  mat(o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    return this.keep(new THREE.MeshStandardMaterial(o));
  }
  tex(c: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
    const t = this.keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  mesh(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D, shadow = true): THREE.Mesh {
    const o = new THREE.Mesh(this.keep(g), m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = true;
    into.add(o);
    return o;
  }
  box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D, shadow = true): THREE.Mesh {
    return this.mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, into, shadow);
  }
  round(w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D, shadow = true): THREE.Mesh {
    return this.mesh(new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z, into, shadow);
  }
  rod(r: number, l: number, m: THREE.Material, axis: "x" | "y" | "z", x: number, y: number, z: number, into: THREE.Object3D, sides = 16): THREE.Mesh {
    const g = new THREE.CylinderGeometry(r, r, l, sides);
    if (axis === "x") g.rotateZ(Math.PI / 2);
    if (axis === "z") g.rotateX(Math.PI / 2);
    return this.mesh(g, m, x, y, z, into);
  }
  dispose() {
    for (const t of this.bin) t.dispose();
  }
}

/**
 * Joins what never moves: every plain mesh under `root` that shares a material becomes one, so the picture is the same for
 * a fraction of the draw calls. `apart`: parts that move, hide or are tapped on their own; each is left as it is.
 */
export function fuse(root: THREE.Object3D, apart: readonly THREE.Object3D[] = []): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), heaps = new Map<string, THREE.Mesh[]>();
  const walk = (o: THREE.Object3D) => {
    if (o !== root && (apart.includes(o) || !o.visible)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(m.material) && !m.children.length && m.matrixWorld.determinant() > 0) {
      const key = `${m.material.uuid}|${m.castShadow}|${m.receiveShadow}|${m.renderOrder}|${Object.keys(m.geometry.attributes).sort().join()}`;
      heaps.set(key, [...(heaps.get(key) ?? []), m]);
    }
    for (const c of [...o.children]) walk(c);
  };
  walk(root);
  for (const heap of heaps.values()) {
    if (heap.length < 2) continue;
    const all = heap.map((m) => (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(inv.clone().multiply(m.matrixWorld)));
    const g = mergeGeometries(all), first = heap[0]!;
    for (const q of all) q.dispose();
    if (!g) continue;
    const one = new THREE.Mesh(g, first.material);
    Object.assign(one, { castShadow: first.castShadow, receiveShadow: first.receiveShadow, renderOrder: first.renderOrder });
    for (const m of heap) {
      m.geometry.dispose();
      m.removeFromParent();
    }
    root.add(one);
  }
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}
export const FACE = '"Geist Variable", "Geist", system-ui, sans-serif';

/** Eases to where it's told: critically damped, stepped exactly, so a slow frame never overshoots. */
export class Ease {
  v = 0;
  constructor(public x: number, private readonly k: number) {}
  to(want: number, dt: number, still: boolean): number {
    if (still) return (this.v = 0), (this.x = want);
    const d = this.x - want, e = Math.exp(-this.k * dt), t = (this.v + this.k * d) * dt;
    this.x = want + (d + t) * e;
    this.v = (this.v - this.k * t) * e;
    return this.x;
  }
}
/** Random numbers that come out the same every time. */
export const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);
