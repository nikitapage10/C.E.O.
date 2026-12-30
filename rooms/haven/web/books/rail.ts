import * as THREE from "three";
import { placeOf, type Form, type Place, type View } from "./looks.ts";

/**
 * The brass rail the covers stand on: one tube through every place the look has, made again as the books move, so it
 * opens round the chosen one with them. A wheel has bars of its own instead (drum.ts).
 */
const SIDES = 6, PER = 3, THICK = 0.034;

export class Rail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private count = 0;
  private lines = 0;
  private place: Place = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, size: 1 };
  private spots = new Float32Array(0);
  private turn = new THREE.Euler();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();

  constructor(mat: THREE.Material) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
  }

  /** The points of one line through the look: the whole of the tower, or each ring in turn. */
  private shape(f: Form) {
    const lines = f.look === "orrery" ? Math.ceil(f.n / f.per) : 1, along = (f.look === "orrery" ? f.per : f.n) * PER + 1;
    if (lines === this.lines && along === this.count) return;
    this.lines = lines;
    this.count = along;
    const n = lines * along * SIDES, index: number[] = [];
    for (let l = 0; l < lines; l++)
      for (let i = 0; i < along - 1; i++)
        for (let s = 0; s < SIDES; s++) {
          const a = (l * along + i) * SIDES + s, b = (l * along + i) * SIDES + ((s + 1) % SIDES);
          index.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(index);
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.spots = new Float32Array(along * 6);
  }

  update(f: Form, view: View, on: number) {
    this.mesh.visible = on > 0.01 && f.look !== "wheel";
    if (!this.mesh.visible) return;
    this.shape(f);
    const g = this.mesh.geometry, at = g.attributes.position as THREE.BufferAttribute, no = g.attributes.normal as THREE.BufferAttribute, P = at.array as Float32Array, N = no.array as Float32Array, S = this.spots, p = this.place, v = this.v;
    const dx = new THREE.Vector3(), side = new THREE.Vector3();
    let o = 0;
    for (let l = 0; l < this.lines; l++) {
      for (let i = 0; i < this.count; i++) {
        const k = Math.min(l * f.per + i / PER - (f.look === "tower" ? 0.5 : 0), l * f.per + (f.look === "orrery" ? f.per - 0.001 : 1e9));
        placeOf(f, k, view, p, true);
        this.q.setFromEuler(this.turn.set(p.pitch, p.yaw, 0));
        v.set(0, 1, 0).applyQuaternion(this.q);
        S.set([p.x - v.x * 0.55, p.y - v.y * 0.55, p.z - v.z * 0.55, v.x, v.y, v.z], i * 6);
      }
      for (let i = 0; i < this.count; i++) {
        const a = Math.max(0, i - 1) * 6, b = Math.min(this.count - 1, i + 1) * 6, c = i * 6;
        dx.set(S[b]! - S[a]!, S[b + 1]! - S[a + 1]!, S[b + 2]! - S[a + 2]!).normalize();
        v.set(S[c + 3]!, S[c + 4]!, S[c + 5]!);
        side.crossVectors(dx, v).normalize();
        for (let s = 0; s < SIDES; s++, o += 3) {
          const t = (s / SIDES) * Math.PI * 2, up = Math.sin(t), out = Math.cos(t);
          for (const [j, u, w] of [[0, v.x, side.x], [1, v.y, side.y], [2, v.z, side.z]] as const) {
            const d = u * up + w * out;
            N[o + j] = d;
            P[o + j] = S[c + j]! + d * THICK * on * (j === 1 ? 1 : 1.5);
          }
        }
      }
    }
    at.needsUpdate = no.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
  }
}
