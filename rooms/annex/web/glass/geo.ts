import { BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Material } from "three";

/** The Glasshouse's shapes, all made in code: tapered limbs, folded leaves, fern fronds, petals (#1375). */

/** A seeded random, so the garden grows the same way every visit. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Triangles gathered into one geometry. */
export class Mould {
  p: number[] = [];
  n: number[] = [];
  c: number[] = [];
  /** Round a limb (0 to 1) and along it (in units): only limbs give it. */
  uv: number[] = [];
  i: number[] = [];
  vert(x: number, y: number, z: number, nx = 0, ny = 1, nz = 0, col?: Color): number {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    if (col) this.c.push(col.r, col.g, col.b);
    return this.p.length / 3 - 1;
  }
  build(smooth = false): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute("normal", new BufferAttribute(new Float32Array(this.n), 3));
    if (this.c.length) g.setAttribute("color", new BufferAttribute(new Float32Array(this.c), 3));
    if (this.uv.length === (this.p.length / 3) * 2) g.setAttribute("uv", new BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.i);
    if (smooth) g.computeVertexNormals();
    return g;
  }
}

const UP = new Vector3(0, 1, 0);

/** A limb through `pts`, its thickness running through `radii`, laid into a mould. `from` is where its grain starts. */
export function limb(m: Mould, pts: Vector3[], radii: number[], sides: number, col: (t: number, a: number) => Color, from = 0) {
  const side = new Vector3();
  const over = new Vector3();
  const dir = new Vector3();
  let prev: number[] | null = null;
  let along = from;
  pts.forEach((p, k) => {
    if (k) along += p.distanceTo(pts[k - 1]!);
    dir.copy(pts[Math.min(k + 1, pts.length - 1)]!).sub(pts[Math.max(k - 1, 0)]!).normalize();
    if (k === 0) side.crossVectors(dir, Math.abs(dir.y) > 0.9 ? new Vector3(1, 0, 0) : UP).normalize();
    else side.addScaledVector(dir, -side.dot(dir)).normalize();
    over.crossVectors(dir, side);
    const ring: number[] = [];
    for (let s = 0; s <= sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const c = Math.cos(a);
      const q = Math.sin(a);
      const nx = side.x * c + over.x * q;
      const ny = side.y * c + over.y * q;
      const nz = side.z * c + over.z * q;
      const r = radii[k]!;
      ring.push(m.vert(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, col(k / (pts.length - 1), a)));
      m.uv.push(s / sides, along);
    }
    if (prev) for (let s = 0; s < sides; s++) m.i.push(prev[s]!, ring[s]!, prev[s + 1]!, prev[s + 1]!, ring[s]!, ring[s + 1]!);
    // Closed at its foot, so a limb grown out of another never shows a hole.
    if (!prev) {
      const foot = m.vert(p.x - dir.x * radii[k]! * 0.5, p.y - dir.y * radii[k]! * 0.5, p.z - dir.z * radii[k]! * 0.5, -dir.x, -dir.y, -dir.z, col(0, 0));
      m.uv.push(0, along);
      for (let s = 0; s < sides; s++) m.i.push(foot, ring[s]!, ring[s + 1]!);
    }
    prev = ring;
  });
}

/** The same path with `times` points between each two, curving through them all. */
export function smoothPath(pts: Vector3[], radii: number[], times: number): { pts: Vector3[]; radii: number[] } {
  const curve = new CatmullRomCurve3(pts, false, "centripetal");
  const n = (pts.length - 1) * times;
  const out: Vector3[] = [];
  const rs: number[] = [];
  for (let k = 0; k <= n; k++) {
    const u = k / times;
    const i = Math.min(pts.length - 2, Math.floor(u));
    const f = u - i;
    out.push(curve.getPoint(k / n));
    rs.push(radii[i]! + (radii[i + 1]! - radii[i]!) * f * f * (3 - 2 * f));
  }
  return { pts: out, radii: rs };
}

/** A leaf lying along +z, folded a little down its middle and drooping at the tip. `w` its half width at length 1. */
export function leafGeometry(w: number, droop: number, segs: number, fold = 0.25): BufferGeometry {
  const m = new Mould();
  for (let k = 0; k <= segs; k++) {
    const t = k / segs;
    const half = w * Math.sin(Math.PI * Math.pow(t, 0.72)) + (k === 0 ? 0.012 : 0);
    const y = 0.22 * Math.sin(t * Math.PI * 0.6) - droop * t * t;
    m.vert(-half, y + half * fold, t);
    m.vert(0, y, t);
    m.vert(half, y + half * fold, t);
    if (k) {
      const a = (k - 1) * 3;
      const b = k * 3;
      for (const o of [0, 1]) m.i.push(a + o, b + o, a + o + 1, a + o + 1, b + o, b + o + 1);
    }
  }
  return m.build(true);
}

/** A fern or palm frond along +z: a rib with a pair of narrow leaflets at every step, arching over. */
export function frondGeometry(pairs: number, width: number, droop: number): BufferGeometry {
  const m = new Mould();
  const y = (t: number) => 0.42 * Math.sin(t * Math.PI * 0.62) - droop * t * t;
  for (let k = 0; k < pairs; k++) {
    const t0 = k / pairs;
    const t1 = (k + 1) / pairs;
    const a = m.vert(-0.006, y(t0), t0);
    const b = m.vert(0.006, y(t0), t0);
    const c = m.vert(-0.006, y(t1), t1);
    const d = m.vert(0.006, y(t1), t1);
    m.i.push(a, c, b, b, c, d);
    if (k === 0) continue;
    const len = width * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + t0 * 0.9)), 0.7);
    const wide = (0.62 / pairs) * 1.25;
    for (const s of [-1, 1]) {
      const p0 = m.vert(0, y(t0), t0);
      const p1 = m.vert(s * len * 0.5, y(t0) - len * 0.04, t0 + len * 0.2 - wide);
      const p2 = m.vert(s * len, y(t0) - len * 0.3, t0 + len * 0.46);
      const p3 = m.vert(s * len * 0.45, y(t0) + len * 0.03, t0 + len * 0.18 + wide);
      if (s > 0) m.i.push(p0, p1, p2, p0, p2, p3);
      else m.i.push(p0, p2, p1, p0, p3, p2);
    }
  }
  return m.build(true);
}

/** A half-open bloom standing on its stem: two rings of cupped petals. */
export function bloomGeometry(): BufferGeometry {
  const m = new Mould();
  for (let ring = 0; ring < 2; ring++)
    for (let k = 0; k < 4; k++) {
      const a0 = ((k + ring * 0.5) / 4) * Math.PI * 2;
      const rows = 4;
      const cols = 4;
      const base = m.p.length / 3;
      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        const rad = (0.16 + 0.36 * Math.sin(v * Math.PI * 0.62)) * (ring ? 0.84 : 1) - 0.05 * v * v;
        const span = 0.95 * Math.sin(Math.PI * (0.16 + 0.72 * v));
        for (let c = 0; c <= cols; c++) {
          const u = (c / cols) * 2 - 1;
          const a = a0 + u * span;
          const rr = rad * (1 - 0.1 * u * u) + (ring ? 0 : 0.02);
          const h = v * (ring ? 1.08 : 1) - 0.12 * u * u * v;
          m.vert(Math.cos(a) * rr, h, Math.sin(a) * rr);
        }
      }
      for (let r = 0; r < rows; r++)
        for (let c = 0; c < cols; c++) {
          const q = base + r * (cols + 1) + c;
          m.i.push(q, q + cols + 1, q + 1, q + 1, q + cols + 1, q + cols + 2);
        }
    }
  return m.build(true);
}

export interface Spot {
  at: Vector3;
  turn: Quaternion;
  size: Vector3;
  col: Color;
}

/** Every copy of one shape as one draw. */
export function many(geo: BufferGeometry, mat: Material, spots: Spot[], shadow = false): InstancedMesh {
  const mesh = new InstancedMesh(geo, mat, Math.max(1, spots.length));
  const M = new Matrix4();
  spots.forEach((s, i) => {
    mesh.setMatrixAt(i, M.compose(s.at, s.turn, s.size));
    mesh.setColorAt(i, s.col);
  });
  mesh.count = spots.length;
  mesh.castShadow = shadow;
  mesh.receiveShadow = shadow;
  mesh.frustumCulled = false;
  return mesh;
}
