import type { Category } from "./closet.ts";
import type { Cover } from "./closetMesh.ts";

/** The closet stage's plain numbers (#1348, closetScene.ts): springs, the rail's layout and a picture's outline. No three.js. */

export interface Spring {
  v: number;
  d: number;
  to: number;
  /** Stiffness and damping. */
  k: number;
  c: number;
}

/** One step of a spring; `still` (reduced motion) lands it at once. */
export function spring(s: Spring, dt: number, still = false): void {
  if (still) {
    s.v = s.to;
    s.d = 0;
    return;
  }
  s.d += (s.k * (s.to - s.v) - s.c * s.d) * dt;
  s.v += s.d * dt;
}

/**
 * Where a piece `d` places from the front hangs: the front one faces out and steps forward, its neighbours turn edge-on
 * and pack close, as on a real rail pushed apart to look at one thing.
 */
export function railPlace(d: number): { x: number; z: number; turn: number } {
  const side = d / Math.sqrt(d * d + 0.22);
  return { x: d * 0.115 + side * 0.44, z: 0.3 * Math.exp(-d * d * 2.2) - Math.min(0.12, Math.abs(d) * 0.012), turn: -side * 1.14 };
}

export interface Measured {
  /** The cutout's own box in the picture, in texture coordinates (u0, v0, u1, v1; v from the bottom). */
  box: [number, number, number, number];
  /** Width over height of that box. */
  aspect: number;
  cover: Cover;
}

const N = 128;
const PAD = 0.03;

/** Reads a picture's outline: its box and its coverage. A picture with no transparency is one flat card. */
export function measure(img: HTMLImageElement): Measured {
  const S = 256;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, S, S);
  const px = g.getImageData(0, 0, S, S).data;
  let x0 = S;
  let y0 = S;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++)
      if (px[(y * S + x) * 4 + 3]! > 24) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
  if (x1 <= x0 || y1 <= y0) [x0, y0, x1, y1] = [0, 0, S, S];
  c.width = c.height = N;
  g.imageSmoothingQuality = "high";
  const f = { x: img.naturalWidth / S, y: img.naturalHeight / S };
  const m = (N * PAD) / (1 + 2 * PAD);
  g.drawImage(img, x0 * f.x, y0 * f.y, (x1 - x0) * f.x, (y1 - y0) * f.y, m, m, N - 2 * m, N - 2 * m);
  const small = g.getImageData(0, 0, N, N).data;
  const alpha = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) alpha[(N - 1 - y) * N + x] = small[(y * N + x) * 4 + 3]! / 255;
  return { box: [x0 / S, 1 - y1 / S, x1 / S, 1 - y0 / S], aspect: ((x1 - x0) * f.x) / ((y1 - y0) * f.y), cover: { alpha, n: N, pad: PAD } };
}

/** Whether there is cloth at a point of the box (0 to 1, from the bottom left). */
export function clothAt({ alpha, n, pad }: Cover, u: number, v: number): boolean {
  const g = (t: number) => Math.min(n - 1, Math.max(0, Math.round(((t + pad) / (1 + 2 * pad)) * (n - 1))));
  return alpha[g(v) * n + g(u)]! > 0.3;
}

/** The picture with its own colours run out past its edge, so the mesh's edge never picks up what was behind it. */
export function bleed(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth;
  c.height = img.naturalHeight;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0);
  g.globalCompositeOperation = "destination-over";
  for (const r of [1.5, 4, 9, 16])
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const by = (r * c.width) / 1024;
      g.drawImage(img, Math.cos(a) * by, Math.sin(a) * by);
    }
  return c;
}

/** A piece's size on the stage. Each picture fills its own frame, so true proportions come from what the piece is. */
export function sizeOf(category: Category, m: Pick<Measured, "aspect">): { w: number; h: number } {
  const by = (h: number, maxW: number) => (h * m.aspect > maxW ? { w: maxW, h: maxW / m.aspect } : { w: h * m.aspect, h });
  if (category === "bottom") return m.aspect > 0.72 ? by(0.52, 0.56) : by(1.02, 0.56);
  if (category === "outer") return m.aspect < 0.72 ? by(1.08, 0.72) : by(0.8, 0.8);
  if (category === "dress") return by(1.12, 0.72);
  if (category === "shoes") return by(0.34, 0.5);
  if (category === "accessory") return by(0.38, 0.32);
  return by(0.76, 0.78);
}

/** The scale that fits a folded piece (a bit over half its width, half its height) into a cell. */
export const fitOf = (size: { w: number; h: number }, w: number, h: number) => Math.min(w / (size.w * 0.6), h / (size.h * 0.52), 0.95);
