import * as THREE from "three";
import { RISE } from "./style.ts";

/**
 * Nikita's real plants (#1352) for the 3D house, the ones their own page draws in full (plantScene.ts): the marble
 * pothos, the philodendron, the fiddle leaf fig, the snake plant and the ZZ. Leaves, stems and pots are one geometry in
 * one material, coloured by a small painted sheet, so a whole cabinet of plants is a single draw.
 */

/** Metres to the house's units: 39.37 in, RISE plan units to the inch, 100 to a unit. */
const M = (39.37 * RISE) / 100;
type P3 = readonly [number, number, number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/* The sheet: a column for each kind of leaf (across it: across the leaf; up it: stalk to tip), the last one plain colours. */
const COLS = 8, CW = 32, CH = 64;
export type Leaf = "pothos" | "philodendron" | "fig" | "snake" | "zz" | "young";
const LEAF: Leaf[] = ["pothos", "philodendron", "fig", "snake", "zz", "young"];
const PLAIN = { stem: 0x6f9a45, bark: 0x7a5c3e, clay: 0xcfb9a8, pale: 0xd9d6d1, coal: 0x2f3136, navy: 0x2b3f66, soil: 0x33261c, cord: 0xb9a98c };
type Plain = keyof typeof PLAIN;

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * Math.max(0, Math.min(1, k))) as RGB;
const hash = (x: number, y: number) => { const v = Math.sin(x * 41.3 + y * 289.1) * 43758.5; return v - Math.floor(v); };
/** Soft blotches, 0 to 1. */
const blot = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), s = (v: number) => v * v * (3 - 2 * v), a = s(x - i), b = s(y - j);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
};
/** A leaf's colour, `x` -1 to 1 across it, `t` 0 to 1 along it. */
const PAINT: Record<Leaf, (x: number, t: number) => RGB> = {
  pothos: (x, t) => {
    // Cream runs out from the middle in uneven streaks, never the same on both halves.
    const s = t * 7 - Math.abs(x) * 2.6 + (x > 0 ? 3.7 : 0), n = blot(s, x * 1.3 + 5) * 0.65 + blot(s * 2.7, x * 4 + 9) * 0.35;
    return mix([58, 122, 54], [218, 226, 178], (n - 0.52) * 9);
  },
  philodendron: (x, t) => mix(mix([42, 104, 46], [58, 130, 58], Math.abs(Math.sin((t - Math.abs(x) * 0.35) * 22)) ** 3), [150, 192, 110], 1 - Math.abs(x) * 9),
  fig: (x, t) => mix(mix([36, 86, 36], [54, 110, 44], blot(x * 3, t * 6)), [128, 164, 86], Math.max(1 - Math.abs(x) * 9, (Math.abs(Math.sin((t - Math.abs(x) * 0.28) * 19)) - 0.94) * 7)),
  snake: (x, t) => (Math.abs(x) > 0.74 ? [214, 204, 108] : mix([48, 92, 58], [142, 170, 128], Math.sin(t * 46 + blot(x * 2, t * 14) * 4) * 0.8)),
  zz: (x) => mix([36, 96, 38], [96, 156, 66], 1 - Math.abs(x) * 6),
  young: (x) => mix([150, 192, 84], [206, 226, 140], 1 - Math.abs(x) * 6),
};

function sheet(): THREE.DataTexture {
  const w = COLS * CW, px = new Uint8Array(w * CH * 4), plains = Object.values(PLAIN);
  for (let y = 0; y < CH; y++)
    for (let x = 0; x < w; x++) {
      const kind = LEAF[Math.floor(x / CW)], c = plains[Math.floor((y / CH) * plains.length)]!;
      const [r, g, b] = kind ? PAINT[kind]((((x % CW) + 0.5) / CW) * 2 - 1, (y + 0.5) / CH) : [c >> 16, (c >> 8) & 255, c & 255];
      px.set([r!, g!, b!, 255], (y * w + x) * 4);
    }
  const t = new THREE.DataTexture(px, w, CH);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function leafMat(): THREE.MeshStandardMaterial {
  const map = sheet();
  return new THREE.MeshStandardMaterial({ map, roughness: 0.55, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.16, side: THREE.DoubleSide });
}

/** Half a leaf's width along it, as a share of its length; how it folds along its middle and bows over. */
const SHAPE: Record<Leaf, { w: (t: number) => number; fold: number; bow: number; rows: number }> = (() => {
  const heart = { w: (t: number) => 0.46 * Math.pow(Math.sin(Math.PI * (0.22 + 0.78 * t)), 0.8) * (1 - 0.3 * t ** 6), fold: 0.22, bow: 0.5, rows: 5 };
  const almond = { w: (t: number) => 0.23 * Math.sin(Math.PI * Math.min(1, 0.06 + 0.94 * t)) ** 0.8, fold: 0.25, bow: 0.25, rows: 3 };
  return {
    pothos: heart, philodendron: heart, zz: almond, young: { ...almond, rows: 4 },
    // A fiddle: a waist a third of the way up, broad shoulders, a blunt tip.
    fig: { w: (t) => 0.13 + 0.26 * Math.sin(Math.PI * Math.min(1, 0.1 + t * 0.93)) ** 0.7 * (0.62 + 0.75 * t) - 0.13 * t ** 14 - 0.05 * Math.exp(-((t - 0.3) ** 2) / 0.02), fold: 0.2, bow: 0.5, rows: 7 },
    snake: { w: (t) => 0.062 * (0.62 + 0.5 * Math.sin(Math.PI * t * 0.9)) * (1 - t ** 5), fold: 0.45, bow: 0.05, rows: 7 },
  };
})();

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

/** Builds plants in metres, standing at a spot; `squash` is how much the house will stretch their heights again. */
export class Foliage {
  private p: number[] = [];
  private uv: number[] = [];
  private i: number[] = [];
  private r = rand(77);
  constructor(private squash: number) {}

  private vert(v: THREE.Vector3, u: number, t: number): number {
    this.p.push(v.x * M, (v.y * M) / this.squash, v.z * M);
    this.uv.push(u, t);
    return this.p.length / 3 - 1;
  }
  private quad(a: number, b: number, c: number, d: number) {
    this.i.push(a, b, c, a, c, d);
  }
  private plain(k: Plain): [number, number] {
    return [(COLS - 0.5) / COLS, (Object.keys(PLAIN).indexOf(k) + 0.5) / Object.keys(PLAIN).length];
  }

  /** One leaf from its stalk's end, growing along `dir`, its face toward `up`. */
  leaf(kind: Leaf, at: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3, len: number) {
    const s = SHAPE[kind], d = dir.clone().normalize(), x = d.clone().cross(up).normalize(), n = x.clone().cross(d).normalize();
    const col = LEAF.indexOf(kind), u = (e: number) => (col + 0.5 + e * 0.46) / COLS, spot = at.clone();
    let was: number[] | null = null;
    for (let j = 0; j <= s.rows; j++) {
      const t = j / s.rows, w = s.w(t) * len, row = [-1, 0, 1].map((e) => this.vert(spot.clone().addScaledVector(x, e * w).addScaledVector(n, Math.abs(e) * w * s.fold), u(e), 0.02 + t * 0.96));
      if (was) for (const k of [0, 1]) this.quad(was[k]!, was[k + 1]!, row[k + 1]!, row[k]!);
      was = row;
      d.addScaledVector(n, -s.bow / s.rows).normalize();
      n.copy(x).cross(d).normalize();
      spot.addScaledVector(d, len / s.rows);
    }
  }

  /** A stalk, vine or trunk through some points. */
  stem(points: THREE.Vector3[], r: number, kind: Plain = "stem", steps = points.length * 3): THREE.CatmullRomCurve3 {
    const c = new THREE.CatmullRomCurve3(points), sides = 4, [u, v] = this.plain(kind), a = V(0, 0, 0), b = V(0, 0, 0);
    let was: number[] | null = null;
    for (let j = 0; j <= steps; j++) {
      const at = c.getPoint(j / steps), d = c.getTangent(j / steps);
      a.set(0.3, 0.1, 1).cross(d).normalize();
      b.copy(d).cross(a);
      const ring = Array.from({ length: sides }, (_, k) => this.vert(at.clone().addScaledVector(a, Math.cos((k / sides) * Math.PI * 2) * r).addScaledVector(b, Math.sin((k / sides) * Math.PI * 2) * r), u, v));
      if (was) for (let k = 0; k < sides; k++) this.quad(was[k]!, was[(k + 1) % sides]!, ring[(k + 1) % sides]!, ring[k]!);
      was = ring;
    }
    return c;
  }

  /** A pot, a little narrower at its foot, with its rim and the soil inside. */
  pot([x, y, z]: P3, r: number, h: number, kind: Plain, taper = 0.86) {
    const n = 20, [u, v] = this.plain(kind), [su, sv] = this.plain("soil");
    const ring = (rr: number, yy: number, a = u, b = v) => Array.from({ length: n + 1 }, (_, i) => this.vert(V(x + Math.sin((i / n) * Math.PI * 2) * rr, y + yy, z + Math.cos((i / n) * Math.PI * 2) * rr), a, b));
    const join = (a: number[], b: number[]) => { for (let i = 0; i < n; i++) this.quad(a[i]!, a[i + 1]!, b[i + 1]!, b[i]!); };
    join(ring(r * taper, 0), ring(r, h));
    join(ring(r, h), ring(r * 0.9, h));
    join(ring(r * 0.9, h), ring(r * 0.88, h * 0.9));
    join(ring(r * 0.88, h * 0.9, su, sv), ring(0, h * 0.92, su, sv));
  }

  /** A trailing plant: a crown of leaves over the pot, and vines that spill over its rim. */
  trailing(kind: Leaf, [x, y, z]: P3, r: number, h: number, crown: number, size: number, vines: P3[][]) {
    const o = V(x, y, z), top = h * 0.9, rnd = (a: number, b: number) => a + this.r() * (b - a);
    for (let i = 0; i < crown; i++) {
      const a = i * 2.4 + rnd(-0.3, 0.3), k = Math.sqrt((i + 0.5) / crown), out = V(Math.cos(a), 0, Math.sin(a));
      const root = out.clone().multiplyScalar(r * 0.4 * k).setY(top).add(o), tip = out.clone().multiplyScalar(r * (0.35 + 0.85 * k)).setY(top + 0.15 - 0.105 * k + rnd(-0.015, 0.02)).add(o);
      this.stem([root, tip], 0.0024, "stem", 1);
      this.leaf(kind, tip, out.clone().add(V(rnd(-0.3, 0.3), 0.25 - k, rnd(-0.3, 0.3))), out.clone().multiplyScalar(0.3 + 0.6 * k).add(V(0, 1, 0)), size * rnd(0.8, 1.15));
    }
    for (const vine of vines) {
      const c = this.stem(vine.map(([a, b, d]) => V(a, b, d).add(o)), 0.0032), n = Math.max(2, Math.round(c.getLength() / (size * 0.55)));
      // Leaves turn away from the pot's middle, left and right of the vine by turns.
      for (let i = 1; i <= n; i++) {
        const t = i / n, at = c.getPointAt(t), along = c.getTangentAt(t), away = at.clone().sub(o).setY(0).normalize(), side = along.clone().cross(away).normalize().multiplyScalar(i % 2 ? 1 : -1);
        this.leaf(kind, at.addScaledVector(side, size * 0.1), side.multiplyScalar(0.75).add(V(0, -0.8, 0)).addScaledVector(away, 0.25), away.clone().add(V(0, 0.35, 0)), size * (1.02 - 0.4 * t) * rnd(0.85, 1.12));
      }
    }
  }

  /** The fiddle leaf fig: one slim trunk, its big leaves turning round it, the newest pale at the top. */
  fig([x, y, z]: P3) {
    const o = V(x, y, z), n = 15, trunk = this.stem([V(0, 0.2, 0), V(0.008, 0.36, 0), V(-0.008, 0.52, 0), V(0.004, 0.68, 0)].map((p) => p.add(o)), 0.0085, "bark", 6);
    for (let i = 0; i < n; i++) {
      const t = 0.2 + (0.8 * i) / (n - 1), a = i * 2.39996 + 0.7, up = -0.12 + 1.67 * t ** 2.2, out = V(Math.cos(a), 0, Math.sin(a) * 0.86);
      const at = trunk.getPointAt(t), tip = at.clone().addScaledVector(out, 0.03).add(V(0, 0.012, 0));
      this.stem([at, tip], 0.0035, "stem", 1);
      this.leaf("fig", tip, out.clone().add(V(0, up, 0)), V(0, 1, 0).addScaledVector(out, -0.55 * up), (0.24 - 0.06 * t ** 3) * (0.92 + this.r() * 0.18));
    }
  }

  /** The snake plant: tall blades standing nearly straight. */
  snake([x, y, z]: P3, k = 1) {
    for (const [a, lean, s, dx] of [[0.2, 0.06, 0.74, 0.024], [2.9, 0.08, 0.7, -0.024], [3.4, 0.2, 0.57, -0.044], [0.1, 0.24, 0.5, 0.046], [1.6, 0.16, 0.44, 0.01], [4.6, 0.14, 0.4, -0.01]] as const) {
      const out = V(Math.cos(a), 0, Math.sin(a) * 0.6);
      this.leaf("snake", V(x + dx * k, y + 0.12 * k, z + out.z * 0.04 * k), V(0, 1, 0).addScaledVector(out, lean), V(Math.sin(a * 5) * 0.5, 0, 1), s * k);
    }
  }

  /** The ZZ: arching stalks, their leaves in pairs. */
  zz([x, y, z]: P3, k = 1) {
    const o = V(x, y, z);
    for (const [a, reach, up] of [[2.7, 0.16, 0.36], [0.5, 0.15, 0.36], [1.6, 0.05, 0.3], [3.6, 0.17, 0.2], [5.8, 0.18, 0.22], [1.0, 0.12, 0.2], [4.7, 0.08, 0.33]] as const) {
      const out = V(Math.cos(a), 0, Math.sin(a) * 0.8), at = (r: number, h: number) => out.clone().multiplyScalar(r * k).setY(h * k).add(o);
      const c = this.stem([at(0.03, 0.14), at(0.03 + reach * 0.3, 0.14 + up * 0.5), at(0.03 + reach, 0.14 + up)], 0.005 * k, "stem", 5), n = Math.round(up * 11) + 2;
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
        const t = 0.26 + (0.74 * i) / (n - 1), al = c.getTangentAt(t), sd = al.clone().cross(V(0, 0.2, 1)).normalize().multiplyScalar(s);
        this.leaf(i > n - 2 && up > 0.32 ? "young" : "zz", c.getPointAt(t), al.clone().multiplyScalar(0.5 + t).add(sd), V(0, 0.8, 0.6), 0.12 * k);
      }
    }
  }

  /** A small rosette, for a shelf. */
  tuft([x, y, z]: P3, size: number) {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4, k = i / 9, out = V(Math.cos(a), 1.6 - 1.3 * k, Math.sin(a));
      this.leaf(i < 3 ? "young" : "zz", V(x, y, z), out, V(-Math.cos(a) * 0.4, 1, -Math.sin(a) * 0.4), size * (0.8 + 0.3 * k));
    }
  }

  mesh(mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.i);
    g.computeVertexNormals();
    return new THREE.Mesh(g, mat);
  }
}
