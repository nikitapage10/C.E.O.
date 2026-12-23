import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * What stands on the Foundry's belt (#1372): one model per kind of thing being built, put together from plain solids. A
 * model comes out as one painted mesh, one lit mesh, its edges, and a cloud of points spread evenly over it, so a job
 * can be drawn as nanites, as a hologram and as the solid thing, and cut at the height its steps have reached. Every
 * part carries its own roughness and metal (`rm`), read by `painted` (hall.ts). One unit is about a metre and a half.
 */

export interface Opts {
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
  /** Lights up instead of being painted. */
  lit?: boolean | number;
  /** Roughness and metalness. */
  rm?: [number, number];
  /** Corner radius (0 for a plain box, for what is far off or many), top radius, sides, height, arc. */
  r?: number;
  top?: number;
  n?: number;
  h?: number;
  arc?: number;
  half?: number | boolean;
  /** `y` is the middle, not the foot. */
  mid?: number | boolean;
}
interface Part {
  g: THREE.BufferGeometry;
  eg: THREE.BufferGeometry;
  c: THREE.Color;
  lit: boolean;
  rm: [number, number];
  n: THREE.BufferGeometry;
}
type Put = (x: number, y: number, z: number, c: string, o?: Opts) => void;
export interface Kit {
  parts: Part[];
  /** A rounded box: width, height, depth. */
  b: (w: number, h: number, d: number, ...at: Parameters<Put>) => void;
  /** A cylinder: radius, height. */
  c: (r: number, h: number, ...at: Parameters<Put>) => void;
  /** A ball. */
  s: (r: number, ...at: Parameters<Put>) => void;
  /** A ring: radius, thickness. */
  t: (r: number, w: number, ...at: Parameters<Put>) => void;
  /** A cone. */
  k: (r: number, ...at: Parameters<Put>) => void;
}

const DARK = "#2a2d34",
  PALE = "#dfe3ea",
  STEEL = "#8b93a3",
  WOOD = "#8a5f3d",
  LEAF = "#5fae5b";
const K = DARK,
  L = PALE,
  M = STEEL,
  W = WOOD;
const FINISH: Record<string, [number, number]> = {
  [K]: [0.34, 0.75],
  [L]: [0.22, 0.12],
  [M]: [0.24, 1],
  "#3d4350": [0.3, 0.5],
  "#3b3f48": [0.3, 0.6],
  [W]: [0.5, 0],
  "#a97b52": [0.55, 0],
  "#b9643f": [0.27, 0.95],
  "#c9754a": [0.24, 0.95],
  "#e0906a": [0.2, 1],
  "#d9b26a": [0.2, 1],
  "#e7c47c": [0.2, 1],
  "#e7b95a": [0.22, 1],
  "#d49d3c": [0.25, 1],
  "#c9973f": [0.24, 0.9],
  "#f6d489": [0.18, 1],
  [LEAF]: [0.5, 0],
  "#c79a66": [0.8, 0],
  "#8a4f36": [0.75, 0],
  "#a55f41": [0.6, 0],
};

const m4 = new THREE.Matrix4(),
  q = new THREE.Quaternion(),
  e = new THREE.Euler(),
  at3 = new THREE.Vector3(),
  size3 = new THREE.Vector3();
export function kit(): Kit {
  const parts: Part[] = [];
  const add = (g: THREE.BufferGeometry, eg: THREE.BufferGeometry, x: number, y: number, z: number, c: string, o: Opts) => {
    q.setFromEuler(e.set(o.rx ?? 0, o.ry ?? 0, o.rz ?? 0));
    m4.compose(at3.set(x, y, z), q, size3.set(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    g.applyMatrix4(m4);
    if (eg !== g) eg.applyMatrix4(m4);
    parts.push({ g, eg, c: new THREE.Color(c), lit: !!o.lit, rm: o.rm ?? FINISH[c] ?? [0.38, 0], n: g.index ? g.toNonIndexed() : g });
  };
  return {
    parts,
    b: (w, h, d, x, y, z, c, o = {}) => add(o.r === 0 ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, o.n ?? (Math.min(w, h, d) < 0.07 ? 1 : 3), Math.min(o.r ?? 0.04, w / 2.1, h / 2.1, d / 2.1)), new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, c, o),
    c: (r, h, x, y, z, c, o = {}) => {
      const g = new THREE.CylinderGeometry(o.top ?? r, r, h, o.n ?? 40);
      add(g, g, x, o.mid ? y : y + h / 2, z, c, o);
    },
    s: (r, x, y, z, c, o = {}) => {
      const g = new THREE.SphereGeometry(r, o.n ?? 32, Math.round((o.n ?? 32) * 0.62), 0, Math.PI * 2, 0, o.half ? Math.PI / 2 : Math.PI);
      add(g, g, x, y, z, c, o);
    },
    t: (r, w, x, y, z, c, o = {}) => {
      const g = new THREE.TorusGeometry(r, w, 12, 48, o.arc ?? Math.PI * 2);
      add(g, g, x, y, z, c, o);
    },
    k: (r, x, y, z, c, o = {}) => {
      const h = o.h ?? r * 2,
        g = new THREE.ConeGeometry(r, h, o.n ?? 32);
      add(g, g, x, y + h / 2, z, c, o);
    },
  };
}

const plant = (k: Kit, x: number, y: number, z: number, s = 1, g = LEAF) => {
  k.c(0.09 * s, 0.13 * s, x, y, z, "#c96f4a", { top: 0.12 * s });
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    k.s(0.1 * s, x + Math.cos(a) * 0.09 * s, y + (0.2 + 0.035 * i) * s, z + Math.sin(a) * 0.09 * s, g, { sy: 1.7, sx: 0.55, rz: Math.cos(a) * -0.6, rx: Math.sin(a) * 0.6, n: 14 });
  }
};

/** Each model, from its base up. `c` is the job's own colour. */
const MODELS = {
  printer(k, c) {
    k.b(1.5, 0.16, 1.4, 0, 0, 0, K);
    for (const x of [-0.68, 0.68]) for (const z of [-0.62, 0.62]) k.b(0.13, 1.25, 0.13, x, 0.16, z, K);
    k.b(1.5, 0.14, 1.4, 0, 1.38, 0, K);
    k.b(1.05, 0.06, 1, 0, 0.36, 0.02, c);
    k.b(1.24, 0.05, 0.07, 0, 1.08, 0.1, L);
    k.b(0.28, 0.3, 0.26, 0.18, 0.92, 0.16, L);
    k.k(0.06, 0.18, 0.82, 0.16, "#d7a24d", { h: 0.12, rx: Math.PI });
    k.c(0.2, 0.18, 0.05, 0.42, 0.02, "#ff9d5c");
    k.c(0.15, 0.16, 0.05, 0.6, 0.02, "#ff9d5c");
    k.b(1.2, 0.34, 0.95, 0, 1.52, -0.05, "#3b3f48");
    for (const [i, h] of ["#ff9d5c", "#62c4c0", "#e8706f", "#f2dd5c"].entries()) k.c(0.17, 0.17, -0.42 + 0.28 * i, 1.86, -0.05, h, { rz: Math.PI / 2, mid: 1 });
    k.b(0.42, 0.16, 0.04, 0.42, 1.4, 0.71, c, { lit: 1 });
  },
  boiler(k, c) {
    k.b(1.5, 0.14, 1.05, 0, 0, 0, K);
    k.c(0.52, 1.12, 0, 0.14, 0, "#b9643f");
    k.s(0.52, 0, 1.26, 0, "#c9754a", { half: 1, sy: 0.6 });
    for (const y of [0.34, 0.72, 1.1]) k.t(0.53, 0.035, 0, y, 0, "#d9b26a", { rx: Math.PI / 2 });
    k.c(0.09, 0.5, 0, 1.5, 0, M);
    k.c(0.14, 0.06, 0, 1.98, 0, M);
    k.c(0.2, 0.07, 0, 0.86, 0.54, L, { rx: Math.PI / 2, mid: 1 });
    k.b(0.02, 0.14, 0.02, 0.04, 0.86, 0.59, "#e8706f", { rz: -0.7 });
    k.b(0.34, 0.2, 0.06, 0, 0.32, 0.5, "#ffb066", { lit: 1 });
    for (const s of [-1, 1]) {
      k.c(0.07, 0.9, 0.68 * s, 0.14, 0.15, c);
      k.s(0.09, 0.68 * s, 1.04, 0.15, c);
      k.c(0.06, 0.3, 0.55 * s, 1.04, 0.15, c, { rz: Math.PI / 2, mid: 1 });
    }
    k.t(0.13, 0.025, -0.68, 0.62, 0.26, "#e8706f");
  },
  plants(k) {
    k.b(1.35, 0.12, 0.7, 0, 0, 0, W);
    k.b(1.35, 0.1, 0.7, 0, 1.9, 0, W);
    for (const x of [-0.63, 0.63]) for (const z of [-0.3, 0.3]) k.b(0.07, 1.8, 0.07, x, 0.11, z, W);
    for (const y of [0.72, 1.3]) k.b(1.24, 0.05, 0.62, 0, y, 0, "#a97b52");
    k.b(1.1, 0.03, 0.05, 0, 1.85, 0.2, "#fff0c9", { lit: 1 });
    plant(k, -0.36, 0.12, 0, 1.25);
    plant(k, 0.05, 0.12, 0.05, 1);
    plant(k, 0.42, 0.12, 0, 1.3, "#7cc06a");
    plant(k, -0.3, 0.77, 0.02, 1.15, "#8fd07f");
    plant(k, 0.28, 0.77, 0, 1.3);
    plant(k, -0.4, 1.35, 0, 1, "#b48ad8");
    plant(k, 0.02, 1.35, 0.02, 1.15);
    plant(k, 0.4, 1.35, 0, 1.05, "#e28fb6");
  },
  can(k) {
    k.c(0.5, 0.1, 0, 0, 0, M, { top: 0.58 });
    k.c(0.58, 1.42, 0, 0.1, 0, L, { n: 56 });
    k.c(0.585, 0.62, 0, 0.5, 0, "#c9973f", { n: 56 });
    k.c(0.59, 0.05, 0, 0.44, 0, "#f6d489");
    k.c(0.59, 0.05, 0, 1.12, 0, "#f6d489");
    k.c(0.58, 0.12, 0, 1.52, 0, M, { top: 0.49 });
    k.t(0.49, 0.03, 0, 1.65, 0, L, { rx: Math.PI / 2 });
    k.t(0.1, 0.022, 0, 1.67, 0.14, L, { rx: Math.PI / 2 });
    for (const s of [-1, 1]) k.b(0.13, 0.2, 0.05, 0.16 * s, 0.72, 0.57, "#fff6dd", { lit: 1, r: 0.05 });
    k.t(0.95, 0.012, 0, 0.85, 0, "#ffd98a", { rx: 1.35, lit: 1 });
  },
  chart(k) {
    k.b(1.5, 0.06, 0.6, 0, 0, 0, M);
    k.b(1.36, 0.05, 0.48, 0, 0.05, 0, K);
    k.b(1.3, 1.95, 0.12, 0, 0.08, -0.02, K, { r: 0.1 });
    k.b(1.2, 1.84, 0.04, 0, 0.13, 0.04, "#131826", { r: 0.07, rm: [0.15, 0.1] });
    for (let i = 0; i < 5; i++) k.b(1, 0.007, 0.008, 0, 0.36 + i * 0.2, 0.064, "#46526e", { r: 0 });
    for (const [i, h] of [0.26, 0.42, 0.36, 0.58, 0.72, 0.9].entries()) k.b(0.105, h, 0.07, -0.4 + 0.16 * i, 0.36, 0.09, i > 4 ? "#ffd98a" : "#7d9fe2", { lit: i > 4, r: 0.02 });
    k.b(1.02, 0.018, 0.09, 0, 0.345, 0.09, L, { r: 0.006 });
    for (const [x, y, w] of [[-0.2, 1.74, 0.6], [-0.32, 1.65, 0.36]] as const) k.b(w, y > 1.7 ? 0.06 : 0.03, 0.015, x, y, 0.064, L, { r: 0.01 });
    k.t(0.13, 0.035, 0.38, 1.69, 0.075, "#46526e");
    k.t(0.13, 0.037, 0.38, 1.69, 0.077, "#ffb066", { arc: 4.3, lit: 1 });
    const line = [0.95, 1.08, 1.02, 1.22, 1.32, 1.47];
    for (const [i, y] of line.entries()) {
      const x = -0.4 + 0.16 * i, next = line[i + 1];
      k.s(0.022, x, y, 0.15, "#ffe6bf", { lit: 1 });
      if (next) k.b(Math.hypot(0.16, next - y), 0.012, 0.012, x + 0.08, (y + next) / 2 - 0.006, 0.15, "#ffe6bf", { rz: Math.atan2(next - y, 0.16), lit: 1, r: 0 });
    }
  },
  desk(k, c) {
    k.b(1.9, 0.07, 0.85, 0, 0.5, 0, W);
    for (const x of [-0.85, 0.85]) k.b(0.07, 0.5, 0.7, x, 0, 0, K);
    k.b(0.5, 0.04, 0.3, 0, 0.57, -0.1, M);
    k.b(0.07, 0.3, 0.07, 0, 0.6, -0.15, M);
    k.b(1.45, 0.88, 0.07, 0, 0.86, -0.12, K);
    k.b(1.36, 0.78, 0.03, 0, 0.91, -0.08, "#20304f");
    k.s(0.2, 0.3, 1.3, -0.07, "#ffc27a", { lit: 1, sz: 0.12 });
    k.b(1.36, 0.2, 0.035, 0, 0.92, -0.07, "#7d6cc4");
    k.b(0.8, 0.13, 0.035, -0.26, 1.08, -0.075, c);
    k.b(0.7, 0.04, 0.22, -0.12, 0.57, 0.22, L);
    k.c(0.07, 0.13, 0.62, 0.57, 0.2, "#e8706f");
    plant(k, -0.74, 0.57, 0.1, 0.9);
  },
  island(k) {
    k.b(1.8, 0.72, 0.9, 0, 0, 0, "#3d4350");
    k.b(1.95, 0.09, 1.04, 0, 0.72, 0, L);
    k.b(1.5, 0.015, 0.72, 0, 0.815, 0, "#3f8fc4", { lit: 1 });
    for (const [x, z, s] of [
      [-0.4, 0.08, 0.16],
      [0.15, -0.15, 0.22],
      [0.5, 0.14, 0.12],
    ] as const)
      k.s(s, x, 0.82, z, "#8fd07f", { sy: 0.35 });
    k.b(0.1, 1.5, 0.1, -0.88, 0.8, -0.42, K);
    k.b(0.9, 0.08, 0.08, -0.45, 2.2, -0.42, K);
    k.b(0.3, 0.18, 0.32, -0.05, 2.06, -0.32, "#dfe3ea");
    k.c(0.06, 0.05, -0.05, 2.02, -0.2, "#bfe6ff", { lit: 1 });
    for (const x of [-0.55, 0, 0.55]) k.b(0.02, 0.5, 0.02, x, 0.1, 0.455, M);
  },
  laptop(k, c) {
    k.b(1.7, 0.09, 1.15, 0, 0, 0.2, L, { r: 0.05 });
    k.b(1.45, 0.02, 0.5, 0, 0.09, 0.05, K);
    k.b(0.55, 0.012, 0.32, 0, 0.09, 0.52, M);
    k.b(1.7, 1.12, 0.06, 0, 0.08, -0.44, L, { rx: -0.18 });
    k.b(1.58, 0.98, 0.03, 0, 0.15, -0.395, "#16233c", { rx: -0.18 });
    k.t(0.33, 0.045, 0, 0.5, -0.36, c, { arc: Math.PI, rx: -0.18, lit: 1 });
    k.b(0.035, 0.32, 0.03, 0.1, 0.5, -0.35, "#ff9d5c", { rz: -0.7, rx: -0.18, lit: 1 });
    k.s(0.05, 0, 0.51, -0.34, L);
  },
  clapper(k, c) {
    k.b(1.3, 0.09, 0.62, 0, 0, 0, M);
    for (const x of [-0.5, 0.5]) k.b(0.09, 0.2, 0.2, x, 0.06, 0, K);
    k.b(1.54, 1.0, 0.1, 0, 0.1, -0.005, "#4a3526", { r: 0.03 });
    k.b(1.46, 0.92, 0.12, 0, 0.14, 0, "#1a1d24", { r: 0.02, rm: [0.7, 0] });
    // The slate: its ruled boxes, chalk in them, and a frame of film turning in the corner.
    for (const y of [0.42, 0.72]) k.b(1.36, 0.012, 0.01, 0, y, 0.063, L, { r: 0 });
    for (const [x, y, h] of [[-0.18, 0.72, 0.3], [0.26, 0.17, 0.25], [-0.26, 0.17, 0.25]] as const) k.b(0.012, h, 0.01, x, y, 0.063, L, { r: 0 });
    for (const [x, y, w] of [[-0.45, 0.85, 0.34], [-0.45, 0.78, 0.2], [-0.5, 0.29, 0.26], [0, 0.29, 0.3], [0, 0.23, 0.18], [0.5, 0.29, 0.24], [-0.36, 0.58, 0.5], [-0.42, 0.5, 0.36]] as const) k.b(w, 0.026, 0.01, x, y, 0.064, "#e9e4d8", { r: 0, rm: [0.9, 0] });
    k.c(0.2, 0.03, 0.36, 0.74, 0.075, c, { rx: Math.PI / 2, mid: 1, n: 48 });
    k.c(0.055, 0.04, 0.36, 0.74, 0.08, K, { rx: Math.PI / 2, mid: 1 });
    for (let i = 0; i < 5; i++) k.c(0.042, 0.04, 0.36 + Math.cos(i * 1.2566) * 0.125, 0.74 + Math.sin(i * 1.2566) * 0.125, 0.08, K, { rx: Math.PI / 2, mid: 1, n: 20 });
    k.b(1.54, 0.19, 0.13, 0, 1.1, 0, L, { r: 0.02 });
    for (let i = 0; i < 5; i++) k.b(0.15, 0.192, 0.136, -0.62 + 0.31 * i, 1.099, 0, K, { rz: -0.42, r: 0.01 });
    k.b(1.54, 0.19, 0.13, 0.015, 1.43, 0, L, { rz: 0.2, r: 0.02 });
    for (let i = 0; i < 5; i++) k.b(0.15, 0.192, 0.136, -0.605 + 0.31 * i, 1.43 + (-0.62 + 0.31 * i) * 0.2, 0, K, { rz: 0.62, r: 0.01 });
    k.c(0.075, 0.17, -0.7, 1.22, 0, "#d9b26a", { rx: Math.PI / 2, mid: 1 });
    for (const s of [-1, 1]) k.c(0.025, 0.18, -0.7 + s * 0.04, 1.22 - s * 0.03, 0, K, { rx: Math.PI / 2, mid: 1, n: 6 });
  },
  map(k, c) {
    k.b(1.9, 0.1, 1.5, 0, 0, 0, "#2f4a45");
    k.b(1.9, 0.03, 0.16, 0, 0.1, 0.22, "#5b8fc4", { ry: 0.12 });
    for (const x of [-0.55, 0.1, 0.6]) k.b(0.05, 0.02, 1.5, x, 0.1, 0, "#c8b98f");
    k.b(1.9, 0.02, 0.05, 0, 0.1, -0.3, "#c8b98f");
    const B = [
      [-0.78, -0.55, 0.5],
      [-0.3, -0.55, 0.85],
      [-0.12, -0.1, 0.4],
      [0.36, -0.55, 1.05],
      [0.35, -0.08, 0.6],
      [0.82, -0.55, 0.55],
      [0.82, -0.05, 0.35],
      [-0.75, -0.05, 0.3],
    ] as const;
    for (const [x, z, h] of B) k.b(0.24, h, 0.24, x, 0.1, z, h > 0.8 ? c : "#8d98ab", { r: 0.02 });
    for (const [x, z, h] of [
      [-0.4, 0.52, "#ffd98a"],
      [0.4, 0.55, "#e8706f"],
    ] as const) {
      k.k(0.11, x, 0.12, z, h, { h: 0.36, rx: Math.PI });
      k.s(0.13, x, 0.52, z, h, { lit: 1 });
    }
  },
  works(k, c) {
    k.b(1.9, 0.1, 1.1, 0, 0, 0, K);
    k.b(1.05, 0.62, 0.8, -0.35, 0.1, -0.05, "#8a4f36");
    for (let i = 0; i < 3; i++) k.b(0.33, 0.3, 0.8, -0.7 + 0.35 * i, 0.66, -0.05, "#c3cad8", { rz: 0.55 });
    for (const [x, h] of [
      [0.42, 1.6],
      [0.72, 1.25],
    ] as const) {
      k.c(0.13, h, x, 0.1, -0.2, "#a55f41", { top: 0.09 });
      k.c(0.11, 0.08, x, h, -0.2, L);
    }
    k.b(1.9, 0.08, 0.26, 0, 0.1, 0.42, M);
    for (const x of [-0.6, 0, 0.6]) k.b(0.17, 0.17, 0.17, x, 0.18, 0.42, c, { lit: x === 0 });
    for (const x of [-0.65, -0.35, -0.05]) k.b(0.17, 0.22, 0.03, x, 0.3, 0.36, "#ffcf87", { lit: 1 });
  },
  vacuum(k, c) {
    k.b(1.9, 0.05, 1.3, 0, 0, 0, "#6b533c");
    k.c(0.42, 0.16, -0.42, 0.07, 0.22, L, { n: 56 });
    k.c(0.36, 0.03, -0.42, 0.23, 0.22, K, { n: 56 });
    k.c(0.12, 0.09, -0.42, 0.25, 0.12, M);
    k.b(0.12, 0.02, 0.03, -0.42, 0.26, 0.4, "#8fd07f", { lit: 1 });
    k.b(0.8, 0.24, 0.75, 0.48, 0.05, -0.15, K);
    k.s(0.5, 0.48, 0.72, -0.15, L);
    k.c(0.27, 0.05, 0.48, 0.72, 0.32, K, { rx: Math.PI / 2, mid: 1 });
    k.t(0.27, 0.03, 0.48, 0.72, 0.34, c, { lit: 1 });
    k.c(0.16, 0.07, -0.55, 0.05, -0.42, "#7d9fe2", { top: 0.2 });
  },
  bell(k, c) {
    for (const s of [-1, 1]) {
      k.c(0.52, 0.12, 0.62 * s, 0.52, 0, K, { rz: Math.PI / 2, mid: 1 });
      k.c(0.4, 0.12, 0.76 * s, 0.52, 0, "#b9643f", { rz: Math.PI / 2, mid: 1 });
      k.c(0.1, 0.1, 0.87 * s, 0.52, 0, L, { rz: Math.PI / 2, mid: 1 });
    }
    k.c(0.045, 2, 0, 0.52, 0, L, { rz: Math.PI / 2, mid: 1 });
    k.s(0.26, 0.1, 0.9, -0.55, "#6b4a34");
    k.s(0.25, 0.1, 0.24, 0.72, c);
    k.t(0.17, 0.045, 0.1, 0.48, 0.72, c);
    k.b(1.9, 0.05, 1.7, 0, 0, 0.1, "#39414f");
    k.c(0.05, 1.5, -0.8, 0.05, -0.6, M);
    k.c(0.05, 1.5, 0.8, 0.05, -0.6, M);
    k.c(0.04, 1.7, 0, 1.52, -0.6, L, { rz: Math.PI / 2, mid: 1 });
    k.t(0.09, 0.02, -0.3, 1.4, -0.6, "#f2dd5c");
    k.t(0.09, 0.02, 0.3, 1.4, -0.6, "#f2dd5c");
  },
  house(k) {
    k.b(1.9, 0.1, 1.4, 0, 0, 0, "#6b533c");
    k.b(1.8, 0.95, 0.06, 0, 0.1, -0.64, L);
    k.b(0.06, 0.95, 1.28, -0.88, 0.1, 0, L);
    k.b(0.05, 0.7, 0.55, 0.1, 0.1, -0.35, L);
    k.b(0.5, 0.45, 0.03, -0.45, 0.42, -0.6, "#9fd3ff", { lit: 1 });
    k.b(0.5, 0.45, 0.03, 0.55, 0.42, -0.6, "#ffcf87", { lit: 1 });
    k.b(0.75, 0.2, 0.34, -0.42, 0.1, 0.28, "#7d6cc4");
    k.b(0.75, 0.22, 0.1, -0.42, 0.26, 0.42, "#7d6cc4");
    k.b(0.6, 0.32, 0.3, 0.55, 0.1, -0.28, "#3d4350");
    k.b(0.66, 0.04, 0.36, 0.55, 0.42, -0.28, L);
    k.b(0.55, 0.16, 0.7, 0.55, 0.1, 0.32, "#c9754a");
    k.b(0.5, 0.07, 0.2, 0.55, 0.26, 0.12, L);
    k.c(0.02, 0.6, -0.75, 0.1, -0.45, K);
    k.s(0.1, -0.75, 0.74, -0.45, "#ffe1a6", { lit: 1 });
    plant(k, 0.02, 0.1, 0.5, 1);
  },
  coins(k) {
    const g = "#e7b95a";
    for (const [x, z, n] of [
      [-0.55, 0, 5],
      [0, -0.12, 9],
      [0.55, 0.05, 14],
    ] as const)
      for (let i = 0; i < n; i++) k.c(0.27, 0.085, x + ((i % 3) - 1) * 0.012, 0.1 + i * 0.095, z, i % 2 ? g : "#d49d3c");
    k.b(1.8, 0.1, 1, 0, 0, 0, K);
    k.b(1.5, 0.02, 0.04, 0, 0.1, 0.42, "#8fd07f", { lit: 1 });
  },
  pot(k) {
    k.b(1.7, 0.5, 1.1, 0, 0.03, 0, "#c3cad8", { rm: [0.28, 0.9] });
    for (const x of [-0.72, 0.72]) for (const z of [-0.42, 0.42]) k.c(0.05, 0.04, x, 0, z, K);
    k.b(1.72, 0.05, 1.12, 0, 0.53, 0, "#14161b", { rm: [0.1, 0.2] });
    for (const [x, r] of [[-0.3, 0.44], [0.52, 0.24]] as const) for (const q of [1, 0.7]) k.t(r * q, 0.012, x, 0.585, 0, "#ff8f5a", { rx: Math.PI / 2, lit: 1 });
    k.c(0.42, 0.5, -0.3, 0.59, 0, "#c9754a", { n: 56 });
    k.t(0.42, 0.022, -0.3, 1.08, 0, "#e0906a", { rx: Math.PI / 2 });
    k.t(0.421, 0.01, -0.3, 0.66, 0, "#e0906a", { rx: Math.PI / 2 });
    k.s(0.41, -0.3, 1.1, 0, "#c9754a", { half: 1, sy: 0.34 });
    k.c(0.035, 0.08, -0.3, 1.22, 0, "#d9b26a");
    k.s(0.06, -0.3, 1.32, 0, K, { sy: 0.7 });
    for (const s of [-1, 1]) {
      k.t(0.095, 0.022, -0.3 + 0.48 * s, 0.94, 0, "#d9b26a", { rx: Math.PI / 2 });
      for (const z of [-0.07, 0.07]) k.c(0.014, 0.05, -0.3 + 0.41 * s, 0.94, z, K, { rz: Math.PI / 2, mid: 1, n: 8 });
    }
    k.c(0.2, 0.17, 0.52, 0.59, 0, K, { top: 0.25, n: 48 });
    k.c(0.225, 0.02, 0.52, 0.735, 0, "#e7b95a", { n: 48 });
    k.b(0.55, 0.045, 0.075, 0.96, 0.7, 0.18, W, { ry: -0.38, r: 0.02 });
    for (const x of [-0.6, -0.36, -0.12, 0.12]) {
      k.c(0.062, 0.05, x, 0.3, 0.57, K, { rx: Math.PI / 2, mid: 1 });
      k.b(0.014, 0.05, 0.012, x, 0.3, 0.6, "#ffb066", { lit: 1, r: 0 });
    }
    k.b(0.4, 0.13, 0.015, 0.52, 0.235, 0.552, "#10141d", { r: 0.02 });
    for (const x of [0.42, 0.49, 0.57, 0.64]) k.b(0.035, 0.065, 0.01, x, 0.268, 0.562, "#ffcf87", { lit: 1, r: 0 });
  },
  phone(k, c) {
    k.b(0.97, 1.92, 0.13, 0, 0.06, 0, M, { r: 0.13 });
    k.b(0.93, 1.88, 0.145, 0, 0.08, 0, K, { r: 0.12 });
    k.b(0.84, 1.76, 0.03, 0, 0.14, 0.066, "#131a2b", { r: 0.1, rm: [0.12, 0.1] });
    k.b(0.24, 0.055, 0.02, 0, 1.79, 0.082, "#05070b", { r: 0.025 });
    for (const [y, h] of [[1.3, 0.2], [1.05, 0.12], [1.52, 0.1]] as const) k.b(0.025, h, 0.05, y > 1.4 ? -0.49 : 0.49, y, 0, M, { r: 0.01 });
    // Three messages with their lines of words, and the box to answer in.
    for (const [x, y, w, col, lines] of [[-0.12, 1.42, 0.52, "#2b3650", 2], [0.13, 1.1, 0.48, c, 2], [-0.07, 0.72, 0.62, "#2b3650", 3]] as const) {
      const h = 0.09 + lines * 0.07;
      k.b(w, h, 0.035, x, y, 0.085, col, { r: 0.05 });
      for (let i = 0; i < lines; i++) k.b(w * (i === lines - 1 ? 0.45 : 0.76), 0.022, 0.01, x - (i === lines - 1 ? w * 0.155 : 0), y + h - 0.075 - i * 0.07, 0.106, "#f4efe4", { lit: 1, r: 0 });
    }
    k.b(0.56, 0.12, 0.03, -0.08, 0.34, 0.083, "#26304a", { r: 0.05 });
    k.c(0.066, 0.03, 0.31, 0.4, 0.09, c, { rx: Math.PI / 2, mid: 1, lit: 1 });
    k.b(0.3, 0.018, 0.02, 0, 0.21, 0.083, L, { r: 0.006 });
    k.c(0.5, 0.05, 0, 0, 0, K, { sz: 0.7, n: 56 });
    k.b(0.56, 0.1, 0.34, 0, 0.03, 0, M, { r: 0.05 });
  },
  parcel(k) {
    k.b(1.6, 0.06, 0.8, 0, 0, 0, M);
    k.b(1.6, 0.06, 0.8, 0, 0.86, 0, M);
    for (const x of [-0.77, 0.77]) for (const z of [-0.36, 0.36]) k.b(0.06, 1.7, 0.06, x, 0, z, K);
    for (const [x, y, w, h, z] of [
      [-0.38, 0.06, 0.6, 0.5, 0.02],
      [0.36, 0.06, 0.5, 0.66, 0],
      [-0.2, 0.92, 0.72, 0.42, 0],
      [0.48, 0.92, 0.36, 0.3, 0.06],
    ] as const) {
      k.b(w, h, 0.55, x, y, z, "#c79a66");
      k.b(0.1, h + 0.01, 0.56, x, y, z, "#ead9b8");
    }
    k.b(0.36, 0.02, 0.03, 0.48, 1.05, 0.35, "#8fd07f", { lit: 1 });
  },
  projector(k) {
    k.b(1.7, 1.05, 0.05, 0, 0.75, -0.5, "#e9eef7", { lit: 1 });
    k.b(1.8, 0.07, 0.07, 0, 1.8, -0.5, K);
    for (const x of [-0.8, 0.8]) k.b(0.05, 1.8, 0.05, x, 0, -0.52, K);
    k.b(0.62, 0.3, 0.46, 0, 0.34, 0.45, K);
    k.c(0.12, 0.1, 0.12, 0.5, 0.2, "#9fd3ff", { rx: Math.PI / 2, mid: 1, lit: 1 });
    k.b(0.5, 0.34, 0.4, 0, 0, 0.45, W);
    k.b(1.9, 0.04, 1.5, 0, 0, 0, "#4a2f38");
  },
  closet(k, c) {
    k.b(1.7, 0.08, 0.7, 0, 0, 0, W);
    k.b(1.7, 0.08, 0.7, 0, 1.85, 0, W);
    for (const x of [-0.82, 0.82]) k.b(0.07, 1.85, 0.7, x, 0, 0, W);
    k.c(0.025, 1.6, 0, 1.62, 0, L, { rz: Math.PI / 2, mid: 1 });
    for (const [i, h] of ["#7d9fe2", "#e8706f", L, "#8fd07f", c, "#39414f"].entries()) {
      const x = -0.6 + 0.24 * i;
      k.b(0.12, 0.8 + 0.1 * (i % 3), 0.46, x, 0.75 - 0.1 * (i % 3), 0, h, { r: 0.05 });
      k.t(0.05, 0.012, x, 1.6, 0, L, { ry: Math.PI / 2 });
    }
    for (const x of [-0.5, 0, 0.5]) k.b(0.34, 0.16, 0.36, x, 0.08, 0.05, "#dfe3ea");
  },
  alarm(k) {
    k.c(0.16, 0.1, 0, 0.1, 0, K);
    k.c(0.62, 0.12, 0, 0.28, 0, "#d9b26a");
    k.c(0.58, 0.75, 0, 0.4, 0, "#e7c47c", { top: 0.3 });
    k.s(0.3, 0, 1.15, 0, "#e7c47c", { half: 1 });
    k.t(0.1, 0.03, 0, 1.5, 0, L);
    k.s(0.12, 0, 0.26, 0, M);
    k.b(1.7, 0.09, 0.12, 0, 0.75, 0.45, "#e8706f", { rz: 0.75 });
  },
  football(k, c) {
    k.c(0.62, 0.08, 0, 0, 0, K);
    k.c(0.5, 0.05, 0, 0.08, 0, c);
    k.k(0.2, 0, 0.12, 0, c, { h: 0.34, top: 0.1 });
    k.s(0.5, 0, 1.05, 0, "#8a4a2a", { sx: 0.92, sy: 1.5, sz: 0.92, rm: [0.5, 0] });
    for (const y of [0.62, 1.48]) k.t(0.375, 0.022, 0, y, 0, L, { rx: Math.PI / 2 });
    k.b(0.03, 0.5, 0.03, 0, 0.8, 0.46, L);
    for (let i = 0; i < 5; i++) k.b(0.17, 0.028, 0.035, 0, 0.84 + i * 0.1, 0.465, L);
  },
  ticker(k, c) {
    k.b(1.8, 0.1, 0.9, 0, 0, 0, K);
    for (const x of [-0.78, 0.78]) k.b(0.08, 1.7, 0.08, x, 0.1, -0.25, M);
    k.b(1.72, 1.02, 0.12, 0, 0.72, -0.25, K, { r: 0.05 });
    k.b(1.6, 0.9, 0.03, 0, 0.78, -0.18, "#0f1a2a");
    for (const [i, [a, h]] of (
      [
        [0.2, 0.24],
        [0.3, 0.2],
        [0.24, 0.3],
        [0.42, 0.2],
        [0.36, 0.28],
        [0.52, 0.24],
      ] as const
    ).entries()) {
      k.b(0.13, h, 0.03, -0.6 + 0.24 * i, 0.8 + a, -0.15, i % 3 === 1 ? "#e8706f" : "#8fd07f", { lit: 1, r: 0.01 });
      k.b(0.018, h + 0.16, 0.02, -0.6 + 0.24 * i, 0.72 + a, -0.155, L);
    }
    k.b(1.72, 0.2, 0.16, 0, 1.78, -0.25, "#141a26");
    for (let i = 0; i < 8; i++) k.b(0.12, 0.06, 0.02, -0.68 + 0.195 * i, 1.85, -0.165, i % 3 ? "#ffcf87" : c, { lit: 1, r: 0.01 });
    k.c(0.16, 0.5, 0.5, 0.1, 0.22, "#d9b26a");
    k.t(0.16, 0.02, 0.5, 0.6, 0.22, "#f6d489", { rx: Math.PI / 2 });
  },
  thermostat(k, c) {
    k.b(1.7, 1.7, 0.12, 0, 0.12, -0.1, L, { r: 0.14 });
    k.b(1.2, 0.12, 0.6, 0, 0, 0, K);
    k.c(0.68, 0.16, 0, 0.97, 0.04, M, { rx: Math.PI / 2, mid: 1, n: 64 });
    k.c(0.6, 0.2, 0, 0.97, 0.06, K, { rx: Math.PI / 2, mid: 1, n: 64 });
    k.t(0.5, 0.035, 0, 0.97, 0.17, c, { arc: 4.1, rz: -0.5, lit: 1 });
    for (let i = 0; i < 24; i++) {
      const a = i * 0.2618;
      k.b(0.018, 0.07, 0.02, Math.cos(a) * 0.4, 0.935 + Math.sin(a) * 0.4, 0.17, M, { rz: a - Math.PI / 2, r: 0.004 });
    }
    k.b(0.07, 0.24, 0.03, -0.1, 0.85, 0.17, L, { r: 0.02 });
    k.b(0.07, 0.24, 0.03, 0.08, 0.85, 0.17, L, { r: 0.02 });
  },
  speech(k, c) {
    k.b(1.8, 1.12, 0.42, 0, 0.62, 0, L, { r: 0.2 });
    k.k(0.26, -0.46, 0.2, 0, L, { h: 0.56, rx: Math.PI, rz: -0.35, n: 4 });
    k.b(1.62, 0.94, 0.05, 0, 0.71, 0.2, "#1b2436", { r: 0.16 });
    for (const [i, w] of [1.1, 1.25, 0.7].entries()) k.b(w, 0.09, 0.03, (w - 1.25) / 2, 1.32 - i * 0.22, 0.225, i === 2 ? c : "#ffe6bf", { lit: 1, r: 0.03 });
    k.c(0.5, 0.08, 0, 0, 0, K);
    k.c(0.05, 0.5, 0.1, 0.08, 0, M);
  },
  skyscraper(k, c) {
    k.b(1.4, 0.14, 1.4, 0, 0, 0, K);
    for (const [w, h, y] of [
      [1, 0.7, 0.14],
      [0.74, 0.72, 0.84],
      [0.48, 0.44, 1.56],
    ] as const) {
      k.b(w, h, w, 0, y, 0, "#3b3f48", { r: 0.02 });
      for (let i = 0; i < Math.round(w * 7); i++)
        for (let j = 0; j < Math.round(h * 6); j++)
          for (const s of [0, 1]) {
            const o = -w / 2 + 0.09 + (i * (w - 0.18)) / (Math.round(w * 7) - 1);
            k.b(0.055, 0.075, 0.02, s ? w / 2 : o, y + 0.06 + j * 0.155, s ? o : w / 2, (i * 7 + j * 3 + s) % 5 < 3 ? "#ffd691" : "#46536e", { lit: (i * 7 + j * 3 + s) % 5 < 3, ry: s ? Math.PI / 2 : 0, r: 0 });
          }
    }
    k.b(1.04, 0.04, 1.04, 0, 0.82, 0, c);
    k.b(0.78, 0.04, 0.78, 0, 1.54, 0, c);
    k.k(0.13, 0, 2, 0, M, { h: 0.5, n: 8 });
    k.s(0.04, 0, 2.52, 0, "#ff8f6a", { lit: 1 });
  },
  gears(k, c) {
    const gear = (r: number, x: number, y: number, z: number, n: number, col: string) => {
      k.c(r, 0.24, x, y, z, col, { rx: Math.PI / 2, mid: 1, n: 64 });
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        k.b(r * 0.3, 0.2, 0.24, x + Math.cos(a) * r * 1.06, y - 0.1 + Math.sin(a) * r * 1.06, z, col, { rz: a, r: 0.03 });
      }
      k.t(r * 0.66, 0.035, x, y, z + 0.12, M);
      k.c(r * 0.3, 0.34, x, y, z, K, { rx: Math.PI / 2, mid: 1 });
      k.c(r * 0.13, 0.42, x, y, z, "#f6d489", { rx: Math.PI / 2, mid: 1 });
    };
    k.b(1.8, 0.12, 0.8, 0, 0, 0, K);
    k.b(0.16, 1.2, 0.16, -0.3, 0.1, -0.24, M);
    k.b(0.16, 0.9, 0.16, 0.62, 0.1, -0.24, M);
    gear(0.58, -0.3, 0.86, 0.06, 14, "#c9973f");
    gear(0.36, 0.66, 0.78, 0.06, 9, c);
    gear(0.24, 0.36, 1.52, 0.06, 8, L);
    k.b(0.12, 0.8, 0.12, 0.36, 0.8, -0.24, M);
  },
  shield(k, c) {
    k.b(1.1, 0.1, 0.6, 0, 0, 0, K);
    k.c(0.05, 0.4, 0, 0.1, -0.06, M);
    for (const [s, z, col] of [
      [1, 0, M],
      [0.9, 0.06, "#1b2436"],
      [0.8, 0.1, c],
    ] as const) {
      k.b(1.24 * s, 0.9 * s, 0.12, 0, 1.3 - 0.32 * s, z, col, { r: 0.1 });
      k.c(0.62 * s, 0.12, 0, 1.3 - 0.3 * s, z, col, { rx: Math.PI / 2, mid: 1, sz: 1.18, n: 64 });
    }
    k.b(0.11, 0.36, 0.06, -0.19, 0.88, 0.18, "#fff3dd", { rz: 0.75, lit: 1 });
    k.b(0.11, 0.68, 0.06, 0.12, 0.86, 0.18, "#fff3dd", { rz: -0.62, lit: 1 });
  },
  book(k, c) {
    k.b(1.7, 0.1, 1.2, 0, 0, 0, W);
    for (const s of [-1, 1]) {
      k.b(0.82, 0.06, 1.06, s * 0.42, 0.24, 0, c, { rz: s * 0.2 });
      for (let i = 0; i < 4; i++) k.b(0.78, 0.045, 1, s * 0.41, 0.3 + i * 0.05, 0, i % 2 ? "#efe6d4" : "#fbf5e8", { rz: s * (0.2 - 0.02 * i), rm: [0.8, 0] });
      for (let i = 0; i < 6; i++) k.b(i % 3 === 2 ? 0.34 : 0.56, 0.012, 0.035, s * 0.41, 0.505, -0.36 + i * 0.14, "#6d685f", { rz: s * 0.13, r: 0.004 });
    }
    k.b(0.05, 0.16, 1.08, 0, 0.18, 0, c);
    k.b(0.09, 0.012, 0.7, 0.06, 0.5, 0.24, "#e8706f", { lit: 1, r: 0.004 });
    k.c(0.05, 1.2, -0.72, 0.1, -0.5, M);
    k.s(0.2, -0.72, 1.3, -0.44, "#ffd691", { half: 1, lit: 1 });
  },
  microphone(k, c) {
    k.c(0.5, 0.08, 0, 0, 0, K);
    k.c(0.05, 0.62, 0, 0.08, 0, M);
    k.t(0.42, 0.04, 0, 1.12, 0, M, { arc: Math.PI, rz: Math.PI });
    k.c(0.3, 0.62, 0, 0.86, 0, K, { n: 48 });
    k.t(0.3, 0.03, 0, 1.2, 0, "#d9b26a", { rx: Math.PI / 2 });
    k.s(0.3, 0, 1.48, 0, "#c3cad8", { sy: 1.05, rm: [0.3, 1] });
    for (let i = 0; i < 5; i++) k.t(0.3 * Math.cos(i * 0.27), 0.012, 0, 1.48 + 0.31 * Math.sin(i * 0.27), 0, K, { rx: Math.PI / 2 });
    for (let i = 0; i < 8; i++) k.t(0.305, 0.008, 0, 1.48, 0, K, { ry: i * 0.3927 });
    k.b(0.06, 0.1, 0.02, 0, 1, 0.295, c, { lit: 1 });
  },
  binoculars(k, c) {
    k.b(1.5, 0.1, 1, 0, 0, 0, K);
    for (const a of [0, 2.1, 4.2]) k.c(0.04, 1, Math.cos(a) * 0.24, 0.08, Math.sin(a) * 0.24, M, { rx: Math.sin(a) * 0.28, rz: -Math.cos(a) * 0.28 });
    for (const s of [-1, 1]) {
      k.c(0.27, 0.8, s * 0.32, 1.34, 0.06, K, { rx: Math.PI / 2, mid: 1, top: 0.2 });
      k.t(0.27, 0.035, s * 0.32, 1.34, 0.46, c);
      k.c(0.235, 0.03, s * 0.32, 1.34, 0.47, "#8fc4ff", { rx: Math.PI / 2, mid: 1, lit: 1 });
      k.c(0.15, 0.2, s * 0.32, 1.34, -0.42, M, { rx: Math.PI / 2, mid: 1 });
    }
    k.b(0.34, 0.14, 0.3, 0, 1.28, 0, M);
  },
} satisfies Record<string, (k: Kit, c: string) => void>;

export type Art = keyof typeof MODELS;
export const ARTS = Object.keys(MODELS) as Art[];

/** Parts as one mesh: position, normal, paint, and roughness with metal. */
export function merge(list: readonly Part[]): THREE.BufferGeometry {
  const n = list.reduce((s, p) => s + p.n.attributes.position!.count, 0);
  const pos = new Float32Array(n * 3),
    nor = new Float32Array(n * 3),
    col = new Float32Array(n * 3),
    rm = new Float32Array(n * 2);
  let o = 0;
  for (const p of list) {
    const a = p.n.attributes,
      count = a.position!.count;
    pos.set(a.position!.array, o * 3);
    nor.set(a.normal!.array, o * 3);
    for (let i = o; i < o + count; i++) {
      col.set([p.c.r, p.c.g, p.c.b], i * 3);
      rm.set(p.rm, i * 2);
    }
    o += count;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setAttribute("rm", new THREE.BufferAttribute(rm, 2));
  return g;
}

export interface Parts {
  solid: THREE.BufferGeometry;
  lit: THREE.BufferGeometry | null;
}
/** A piece of the hall itself, from the same kit. */
export function parts(make: (k: Kit) => void): Parts {
  const k = kit();
  make(k);
  const lit = k.parts.filter((p) => p.lit);
  return { solid: merge(k.parts.filter((p) => !p.lit)), lit: lit.length ? merge(lit) : null };
}

export interface Model extends Parts {
  edges: THREE.BufferGeometry;
  points: THREE.BufferGeometry;
  h: number;
}
/** Points in each model's cloud. */
export const NANITES = 3200;

/** The model for a job, made once for each colour it comes in. */
export function modelMaker(): { get(art: Art, c: string): Model; dispose(): void } {
  const made = new Map<string, Model>();
  return {
    get(art, c) {
      const key = art + c;
      let m = made.get(key);
      if (!m) made.set(key, (m = build(art, c)));
      return m;
    },
    dispose() {
      for (const m of made.values()) for (const g of [m.solid, m.lit, m.edges, m.points]) g?.dispose();
      made.clear();
    },
  };
}

function build(art: Art, c: string): Model {
  const k = kit();
  (MODELS[art] as (k: Kit, c: string) => void)(k, c);
  const edge: number[] = [];
  for (const p of k.parts) for (const v of new THREE.EdgesGeometry(p.eg, 34).attributes.position!.array) edge.push(v);
  const lit = k.parts.filter((p) => p.lit),
    all = merge(k.parts);
  // The cloud: a point lands on a triangle as often as the triangle is large.
  const a = all.attributes.position!.array,
    sums: number[] = [],
    A = new THREE.Vector3(),
    B = new THREE.Vector3(),
    C = new THREE.Vector3();
  let sum = 0;
  for (let i = 0; i < a.length; i += 9) {
    A.fromArray(a, i);
    sum += B.fromArray(a, i + 3)
      .sub(A)
      .cross(C.fromArray(a, i + 6).sub(A))
      .length();
    sums.push(sum);
  }
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pts = new Float32Array(NANITES * 3),
    own = new Float32Array(NANITES);
  for (let i = 0; i < NANITES; i++) {
    const want = rnd() * sum;
    let lo = 0,
      hi = sums.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sums[mid]! < want) lo = mid + 1;
      else hi = mid;
    }
    let u = rnd(),
      v = rnd();
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    for (let x = 0; x < 3; x++) {
      const p = a[lo * 9 + x]!;
      pts[i * 3 + x] = p + (a[lo * 9 + 3 + x]! - p) * u + (a[lo * 9 + 6 + x]! - p) * v;
    }
    own[i] = rnd();
  }
  const edges = new THREE.BufferGeometry();
  edges.setAttribute("position", new THREE.Float32BufferAttribute(edge, 3));
  const points = new THREE.BufferGeometry();
  points.setAttribute("position", new THREE.BufferAttribute(pts, 3));
  points.setAttribute("rnd", new THREE.BufferAttribute(own, 1));
  all.computeBoundingBox();
  const h = all.boundingBox!.max.y;
  all.dispose();
  return { solid: merge(k.parts.filter((p) => !p.lit)), lit: lit.length ? merge(lit) : null, edges, points, h };
}
