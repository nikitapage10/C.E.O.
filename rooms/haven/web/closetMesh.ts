import type { Category } from "./closet.ts";

/**
 * A garment's body, made from its picture (#1348). The outline is traced and closed into one skin: the front and the
 * back share every point along the edge, so there is no seam to see through when a piece turns and the edge is drawn by
 * the mesh, not cut out of the picture. The cloth swells inward from the edge, and leans back at the neck or the waist,
 * where the picture shows the inside of the far side. Plain numbers, no three.js.
 */

/** A picture's coverage on an n by n grid laid over its box with a margin; first row at the bottom. */
export interface Cover {
  alpha: Float32Array;
  n: number;
  /** The margin on each side, as a part of the box. */
  pad: number;
}

export interface Garment {
  position: Float32Array<ArrayBuffer>;
  normal: Float32Array<ArrayBuffer>;
  /** Across and up the piece's box, 0 to 1. */
  uv: Float32Array<ArrayBuffer>;
  /** 1 on the front, -1 on the back, 0 along the edge. */
  side: Float32Array<ArrayBuffer>;
  /** How far in from the edge, 0 to 1. */
  deep: Float32Array<ArrayBuffer>;
  index: Uint32Array<ArrayBuffer>;
}

/** Half a piece's thickness, and how quickly it swells in from its edge. */
const BUILD: Record<Category, { thick: number; soft: number; dip: number }> = {
  top: { thick: 0.062, soft: 0.052, dip: 0.05 },
  outer: { thick: 0.075, soft: 0.058, dip: 0.055 },
  dress: { thick: 0.066, soft: 0.055, dip: 0.04 },
  bottom: { thick: 0.056, soft: 0.05, dip: 0.022 },
  shoes: { thick: 0.075, soft: 0.05, dip: 0 },
  accessory: { thick: 0.045, soft: 0.04, dip: 0 },
};

/** 0 at the edge rising to 1 well inside: the screened Poisson equation, so sleeves come out slimmer than the body. */
function swell(alpha: Float32Array, n: number, dx: number, dy: number, soft: number): Float32Array {
  const u = new Float32Array(n * n);
  const [ax, ay] = [1 / (dx * dx), 1 / (dy * dy)];
  const k = 1 / (soft * soft);
  const all = 2 * ax + 2 * ay + k;
  for (let pass = 0; pass < 70; pass++) {
    // Alternate directions, so it settles evenly from every side.
    const back = pass % 2 === 1;
    for (let q = n + 1; q < n * n - n - 1; q++) {
      const i = back ? n * n - 1 - q : q;
      if (alpha[i]! < 0.5) continue;
      const to = (ax * (u[i - 1]! + u[i + 1]!) + ay * (u[i - n]! + u[i + n]!) + k) / all;
      u[i]! += 1.6 * (to - u[i]!);
    }
  }
  return u;
}

/** The mesh for a piece `w` by `h`, hung by the middle of its top edge at 0,0. */
export function garment(cover: Cover, category: Category, w: number, h: number): Garment {
  const { n, pad } = cover;
  // A little smoothing takes the stairs out of the outline.
  const alpha = new Float32Array(n * n);
  for (let y = 1; y < n - 1; y++)
    for (let x = 1; x < n - 1; x++) {
      const i = y * n + x;
      const c = cover.alpha;
      alpha[i] = (4 * c[i]! + 2 * (c[i - 1]! + c[i + 1]! + c[i - n]! + c[i + n]!) + c[i - n - 1]! + c[i - n + 1]! + c[i + n - 1]! + c[i + n + 1]!) / 16;
    }
  const { thick, soft, dip } = BUILD[category];
  const span = 1 + 2 * pad;
  const at = (g: number) => (g / (n - 1)) * span - pad;
  const u = swell(alpha, n, (w * span) / (n - 1), (h * span) / (n - 1), soft);

  // The neck or the waist: the middle of the top edge, as wide as the outline is a little below it.
  let mid = 0.5;
  let half = 0;
  const row = Math.round((((category === "bottom" ? 0.985 : 0.965) + pad) / span) * (n - 1));
  let a = n;
  let b = -1;
  for (let x = 0; x < n; x++)
    if (alpha[row * n + x]! >= 0.5) {
      a = Math.min(a, x);
      b = Math.max(b, x);
    }
  if (b > a) {
    mid = (at(a) + at(b)) / 2;
    half = ((at(b) - at(a)) / 2) * w;
  }
  const lean = (px: number, py: number) => {
    if (!dip || !half) return 0;
    const ex = (px - (mid - 0.5) * w) / (half * 0.8);
    const ey = py / dip;
    return -thick * 0.6 * Math.exp(-ex * ex) * Math.exp(-ey * ey);
  };

  const pos: number[] = [];
  const uv: number[] = [];
  const side: number[] = [];
  const deep: number[] = [];
  const add = (gx: number, gy: number, swelled: number, s: number) => {
    const [tu, tv] = [at(gx), at(gy)];
    const [px, py] = [(tu - 0.5) * w, (tv - 1) * h];
    // The ends of a hanger curve forward, and the shoulders with them.
    const curve = category === "shoes" ? 0 : px * px * 0.3;
    pos.push(px, py, s * thick * swelled + lean(px, py) + curve);
    uv.push(tu, tv);
    side.push(s);
    deep.push(swelled);
    return side.length - 1;
  };
  const front = new Int32Array(n * n).fill(-1);
  const rear = new Int32Array(n * n).fill(-1);
  const edge = new Map<number, number>();
  const inside = (i: number) => alpha[i]! >= 0.5;
  /** The point where the outline crosses between two neighbours; both skins use the same one. */
  const cross = (i: number, j: number) => {
    const [lo, hi] = i < j ? [i, j] : [j, i];
    const key = lo * 2 + (hi - lo === 1 ? 0 : 1);
    let v = edge.get(key);
    if (v === undefined) {
      const t = (0.5 - alpha[lo]!) / (alpha[hi]! - alpha[lo]!);
      v = add((lo % n) + (hi - lo === 1 ? t : 0), Math.floor(lo / n) + (hi - lo === 1 ? 0 : t), 0, 0);
      edge.set(key, v);
    }
    return v;
  };
  const node = (i: number, s: 1 | -1) => {
    const of = s > 0 ? front : rear;
    if (of[i]! < 0) of[i] = add(i % n, Math.floor(i / n), u[i]!, s);
    return of[i]!;
  };
  const index: number[] = [];
  for (let y = 0; y < n - 1; y++)
    for (let x = 0; x < n - 1; x++) {
      const i = y * n + x;
      const c = [i, i + 1, i + n + 1, i + n];
      const count = c.filter(inside).length;
      if (!count) continue;
      for (const s of [1, -1] as const) {
        const ring: number[] = [];
        for (let k = 0; k < 4; k++) {
          const [p, q] = [c[k]!, c[(k + 1) % 4]!];
          if (inside(p)) ring.push(node(p, s));
          if (inside(p) !== inside(q)) ring.push(cross(p, q));
        }
        for (let k = 1; k < ring.length - 1; k++) index.push(ring[0]!, ...(s > 0 ? [ring[k]!, ring[k + 1]!] : [ring[k + 1]!, ring[k]!]));
      }
    }

  // The grid leaves steps along a slanting edge: a few passes of each edge point drawn towards its neighbours take them out.
  const next = new Map<number, number[]>();
  for (let t = 0; t < index.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const [p, q] = [index[t + k]!, index[t + ((k + 1) % 3)]!];
      if (side[p] === 0 && side[q] === 0) next.set(p, [...(next.get(p) ?? []), q].filter((x, i, l) => l.indexOf(x) === i));
    }
  for (const by of [0.5, 0.5, 0.5, -0.36, 0.4]) {
    const was = pos.slice();
    for (const [p, near] of next) {
      if (near.length !== 2) continue;
      for (let k = 0; k < 3; k++) pos[p * 3 + k]! += ((was[near[0]! * 3 + k]! + was[near[1]! * 3 + k]!) / 2 - was[p * 3 + k]!) * by;
      uv[p * 2] = pos[p * 3]! / w + 0.5;
      uv[p * 2 + 1] = pos[p * 3 + 1]! / h + 1;
    }
  }

  const normal = new Float32Array(pos.length);
  for (let t = 0; t < index.length; t += 3) {
    const [p, q, r] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    const [ux, uy, uz] = [pos[q]! - pos[p]!, pos[q + 1]! - pos[p + 1]!, pos[q + 2]! - pos[p + 2]!];
    const [vx, vy, vz] = [pos[r]! - pos[p]!, pos[r + 1]! - pos[p + 1]!, pos[r + 2]! - pos[p + 2]!];
    const face = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const o of [p, q, r]) for (let k = 0; k < 3; k++) normal[o + k]! += face[k]!;
  }
  for (let o = 0; o < normal.length; o += 3) {
    const l = Math.hypot(normal[o]!, normal[o + 1]!, normal[o + 2]!) || 1;
    for (let k = 0; k < 3; k++) normal[o + k]! /= l;
  }
  return { position: new Float32Array(pos), normal, uv: new Float32Array(uv), side: new Float32Array(side), deep: new Float32Array(deep), index: new Uint32Array(index) };
}

/** A soft shadow of the outline on an m by m grid whose middle half is the box; first row at the bottom. */
export function softShadow(cover: Cover, m = 64): Uint8Array<ArrayBuffer> {
  const { n, pad, alpha } = cover;
  let a = new Float32Array(m * m);
  for (let y = 0; y < m; y++)
    for (let x = 0; x < m; x++) {
      const [bu, bv] = [((x + 0.5) / m) * 2 - 0.5, ((y + 0.5) / m) * 2 - 0.5];
      const gx = Math.round(((bu + pad) / (1 + 2 * pad)) * (n - 1));
      const gy = Math.round(((bv + pad) / (1 + 2 * pad)) * (n - 1));
      if (gx >= 0 && gy >= 0 && gx < n && gy < n) a[y * m + x] = alpha[gy * n + gx]!;
    }
  const r = Math.round(m / 16);
  for (const step of [1, m, 1, m, 1, m]) {
    const out = new Float32Array(m * m);
    for (let i = 0; i < a.length; i++) {
      const along = step === 1 ? i % m : Math.floor(i / m);
      for (let k = -r; k <= r; k++) if (along + k >= 0 && along + k < m) out[i]! += a[i + k * step]! / (2 * r + 1);
    }
    a = out;
  }
  return Uint8Array.from(a, (v) => Math.round(Math.min(1, v) * 255));
}
