import * as THREE from "three";
import type { Pace, Worn } from "./scene.ts";
import { KEPT, piece, printed, type FeltLight, type FeltMesh } from "./cutout.ts";
import { PI, sin } from "./felt.ts";
import { paint } from "./paint.ts";
import { setOf } from "./ridges.ts";

/**
 * The old multiplane trick (#1393; Nikita: "implement the Disney effect", as his show does it): each world stands between painted layers at their own
 * distances. Two ridges behind it, highest at the sides, and three frames of near things in front, all edges and corners with the middle left open. As
 * the camera drifts they slide past one another, and a flat picture turns into a place.
 */

export class Planes {
  readonly group = new THREE.Group();
  private made = new Map<string, FeltMesh[]>();
  private light: FeltLight = { uFrom: { value: new THREE.Vector3(-0.4, 0.75, 0.5) }, uGlow: { value: new THREE.Color() } };
  private on: FeltMesh[] = [];

  wear(key: string, light: THREE.Color) {
    const next = this.made.get(key);
    if (!next) return;
    this.group.clear();
    this.light.uGlow.value.copy(light).multiplyScalar(0.4);
    this.on = next;
    this.group.add(...next);
    for (const [k, old] of this.made) if (this.made.size > KEPT && old !== next) { drop(old); this.made.delete(k); }
  }
  async make({ key, e, scene }: Worn, pace: Pace): Promise<void> {
    if (this.made.has(key)) return;
    const all: FeltMesh[] = [];
    for (const { cloth, at = 0, z = 0, thick = 0 } of await paint({ kind: "set", e, set: setOf(e, scene?.set) }, pace)) {
      const m = piece(cloth, printed(cloth), at, this.light, thick);
      m.position.z = z;
      all.push(m);
      await pace();
    }
    if (this.made.has(key)) drop(all);
    else this.made.set(key, all);
  }
  /** The pieces made for a book, worn or not. */
  of(key: string): readonly THREE.Object3D[] {
    return this.made.get(key) ?? [];
  }
  /** They come up off the page one after another, the far ones first. */
  step(t: number, up: number) {
    this.group.visible = up > 0.02;
    this.on.forEach((m, i) => {
      const k = Math.min(1, Math.max(0, up * 2.1 - i * 0.24)), s = k * k * (3 - 2 * k);
      m.rotation.x = -(PI / 2) * (1 - s) + 0.18 * sin(k * PI * 2) * (1 - k);
      m.scale.setScalar(0.6 + 0.4 * s);
      m.material.opacity = s;
      m.position.y = 0.006 + 0.0012 * sin(t * 0.7 + i);
    });
  }
  dispose() {
    for (const l of this.made.values()) drop(l);
    this.made.clear();
  }
}
const drop = (l: FeltMesh[]) => { for (const m of l) { m.geometry.dispose(); m.material.map?.dispose(); m.material.dispose(); m.dispose(); } };
