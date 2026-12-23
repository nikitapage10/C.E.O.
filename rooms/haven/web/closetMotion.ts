import type { Category } from "./closet.ts";

/** The closet stage's plain numbers (#1348, closetScene.ts): springs, the rail's layout and a cutout's body. No three.js. */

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
  return { x: d * 0.115 + side * 0.44, z: 0.3 * Math.exp(-d * d * 2.2) - Math.min(0.12, Math.abs(d) * 0.012), turn: -side * 1.2 };
}

export interface Measured {
  /** The cutout's own box in the picture, in texture coordinates (u0, v0, u1, v1; v from the bottom). */
  box: [number, number, number, number];
  /** Width over height of that box. */
  aspect: number;
  /** How far the cloth stands out at each point, 0 to 255, n by n, first row at the bottom. */
  body: Uint8Array<ArrayBuffer>;
  n: number;
}

/** A cutout's body from its outline: nothing at the edge, rounding up to full a little way in. */
export function bodyOf(alpha: Float32Array, n: number): Uint8Array<ArrayBuffer> {
  const blur = (src: Float32Array, r: number) => {
    const out = new Float32Array(n * n);
    const tmp = new Float32Array(n * n);
    const span = 2 * r + 1;
    const at = (a: Float32Array, i: number, step: number, base: number) => (i < 0 || i >= n ? 0 : a[base + i * step]!);
    for (let y = 0; y < n; y++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(src, i, 1, y * n);
      for (let x = 0; x < n; x++) {
        tmp[y * n + x] = sum / span;
        sum += at(src, x + r + 1, 1, y * n) - at(src, x - r, 1, y * n);
      }
    }
    for (let x = 0; x < n; x++) {
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(tmp, i, n, x);
      for (let y = 0; y < n; y++) {
        out[y * n + x] = sum / span;
        sum += at(tmp, y + r + 1, n, x) - at(tmp, y - r, n, x);
      }
    }
    return out;
  };
  const near = blur(blur(alpha, 4), 3);
  const far = blur(blur(alpha, 8), 8);
  const out = new Uint8Array(n * n);
  for (let i = 0; i < out.length; i++) {
    if (alpha[i]! < 0.3) continue;
    // Half the blur lies outside a straight edge, so 0.5 is the edge.
    const a = Math.min(1, Math.max(0, (near[i]! - 0.5) * 2));
    const b = Math.min(1, Math.max(0, (far[i]! - 0.45) * 1.8));
    out[i] = Math.round(255 * (0.4 * a ** 0.8 * (1.6 - 0.6 * a) + 0.6 * Math.sqrt(a) * a ** 0.4 * Math.sqrt(b)));
  }
  return out;
}

const N = 96;

/** Reads a picture's outline: its box and its body. A picture with no transparency is one flat card. */
export function measure(img: HTMLImageElement): Measured {
  const S = 160;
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
  const f = { x: img.naturalWidth / S, y: img.naturalHeight / S };
  g.drawImage(img, x0 * f.x, y0 * f.y, (x1 - x0) * f.x, (y1 - y0) * f.y, 0, 0, N, N);
  const small = g.getImageData(0, 0, N, N).data;
  const alpha = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) alpha[(N - 1 - y) * N + x] = small[(y * N + x) * 4 + 3]! / 255;
  return { box: [x0 / S, 1 - y1 / S, x1 / S, 1 - y0 / S], aspect: ((x1 - x0) * f.x) / ((y1 - y0) * f.y), body: bodyOf(alpha, N), n: N };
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
