import * as THREE from "three";
import { sideOf, STEP, type Form, type View } from "./looks.ts";

/** The wheel's own body: two brass rims set with lamps, and a dark drum with a brass bar under every row. */

const TAU = Math.PI * 2;

/** A round soft lamp, drawn once. */
function lampDot(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const x = c.getContext("2d")!, g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.16, "#ffe9c0");
  g.addColorStop(0.34, "rgba(255,176,84,.42)");
  g.addColorStop(1, "rgba(255,140,40,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Drum {
  readonly group = new THREE.Group();
  private turning = new THREE.Group();
  private made = "";
  private lamps: THREE.PointsMaterial;
  private dot = lampDot();
  private dark = new THREE.MeshBasicMaterial({ color: 0x2a1c13 });

  constructor(private brass: THREE.Material) {
    this.lamps = new THREE.PointsMaterial({ map: this.dot, size: 0.95, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true });
    this.group.add(this.turning);
  }

  private clear() {
    for (const o of [...this.turning.children] as THREE.Mesh[]) {
      o.geometry.dispose();
      (o as unknown as THREE.InstancedMesh).dispose?.();
      this.turning.remove(o);
    }
  }

  private build(f: Form) {
    const key = `${f.per}/${f.rows}`;
    if (key === this.made) return;
    this.made = key;
    this.clear();
    const R = f.radius, half = (f.per * STEP) / 2 + 0.14, add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.x = x;
      this.turning.add(o);
      return o;
    };
    // A rim's outline, from the inside out: a deep step, a bead, a rounded lip.
    const seg = Math.max(96, f.rows * 3), rim = [[-1.5, 0], [-1.42, 0.12], [-0.7, 0.12], [-0.62, 0.2], [-0.1, 0.2], [0, 0.26], [0.2, 0.28], [0.34, 0.24], [0.4, 0.14], [0.4, -0.02], [0.3, -0.1], [-1.5, -0.1]].map(([r, x]) => new THREE.Vector2(R + r!, x!));
    for (const s of [-1, 1]) {
      const g = new THREE.LatheGeometry(rim, seg);
      g.rotateZ(-Math.PI / 2);
      if (s < 0) g.scale(-1, 1, 1);
      if (s < 0 && g.index) g.setIndex([...(g.index.array as Uint16Array)].reverse());
      add(g, this.brass, s * half);
    }
    const body = new THREE.CylinderGeometry(R - 0.3, R - 0.3, half * 2, seg, 1, true);
    body.rotateZ(Math.PI / 2);
    add(body, this.dark);
    const m = new THREE.Matrix4(), turn = new THREE.Matrix4();
    const ring = (geo: THREE.BufferGeometry, n: number, mat: THREE.Material, r: number, xs: number[], shift = 0) => {
      const inst = new THREE.InstancedMesh(geo, mat, n * xs.length);
      let k = 0;
      for (const x of xs)
        for (let i = 0; i < n; i++) {
          turn.makeRotationX(((i + shift) / n) * TAU);
          inst.setMatrixAt(k++, m.makeTranslation(x, 0, r).premultiply(turn));
        }
      inst.frustumCulled = false;
      this.turning.add(inst);
    };
    ring(new THREE.BoxGeometry(half * 2, 0.045, 0.12), f.rows, this.brass, R - 0.16, [0], 0.5);
    ring(new THREE.SphereGeometry(0.085, 12, 8), f.rows * 2, this.brass, R + 0.36, [-half - 0.12, half + 0.12]);
    const n = f.rows * 2, at: number[] = [], tint: number[] = [];
    for (const x of [-half - 0.12, half + 0.12])
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        at.push(x, Math.sin(a) * (R + 0.5), Math.cos(a) * (R + 0.5));
        tint.push(1, 1, 1);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    const dots = new THREE.Points(g, this.lamps);
    dots.name = "lamps";
    dots.frustumCulled = false;
    this.turning.add(dots);
  }

  update(f: Form, view: View, on: number) {
    this.group.visible = on > 0.01 && f.look === "wheel";
    if (!this.group.visible) return;
    this.build(f);
    // It comes up from behind the covers as they take their places.
    this.group.position.set(-(view.col - (f.per - 1) / 2) * STEP + sideOf(f, view), 0, -f.radius - (1 - on) * 6);
    this.turning.rotation.x = -(view.row / f.rows) * TAU;
    this.lamps.opacity = on;
    const dots = this.turning.getObjectByName("lamps") as THREE.Points, c = dots.geometry.attributes.color as THREE.BufferAttribute, n = c.count / 2;
    // The lamps chase round the rim.
    for (let i = 0; i < c.count; i++) {
      const b = 0.35 + 0.65 * Math.max(0, Math.sin((((i % n) / 6) * TAU) - view.t * 2.2)) ** 2;
      c.setXYZ(i, b, b * 0.86, b * 0.66);
    }
    c.needsUpdate = true;
  }

  dispose() {
    this.clear();
    this.lamps.dispose();
    this.dot.dispose();
    this.dark.dispose();
  }
}
