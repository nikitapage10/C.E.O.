import type { Book } from "@ceo/desk/library.ts";
import { elementOf } from "./element.ts";
import { faceOf } from "./faces.ts";
import { setOf } from "./shelf.ts";

/**
 * A spine for each book (#1393), bound in the art of its own cover: the strip of the picture with the most in it, with the title
 * over its dark part. A series shares one binding: its colour, its mark, and its number, large, always in the same place, so a
 * set reads as one from across the room and no two sets look alike (Nikita, 2026-12-30).
 */

type Pen = CanvasRenderingContext2D;
export const FACES = ['600 PX "Jost Variable", Jost, sans-serif', '500 PX "Bodoni Moda Variable", "Bodoni Moda", Georgia, serif', '600 PX "Cormorant Garamond", Georgia, serif'];
export const seedOf = (s: string) => {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};
/** The title as it is said, without what comes after a colon. */
export const short = (t: string) => t.replace(/\s*[:(].*$/, "").trim() || t;

/** The words broken into lines no longer than `most`, at the largest size that fits. */
export function fit(x: Pen, words: string, face: string, size: number, most: number, lines: number): { px: number; out: string[] } {
  for (let px = size; ; px *= 0.92) {
    x.font = face.replace("PX", `${px}px`);
    const out = [""];
    for (const w of words.split(" ")) {
      const next = `${out.at(-1)} ${w}`.trim();
      if (x.measureText(next).width > most && out.at(-1)) out.push(w);
      else out[out.length - 1] = next;
    }
    if ((out.length <= lines && out.every((l) => x.measureText(l).width <= most)) || px < 7) return { px, out: out.slice(0, lines) };
  }
}

export const FOIL = "#f2d594", MIN_TITLE = 0.46;
/** A set's colour when none was chosen for it. */
export const tintOf = (b: Book): string => {
  const s = seedOf(setOf(b) ?? b.title), l = 0.42, a = 0.27, h = (s * 0.618034) % 1, f = (n: number) => { const k = (n + h * 12) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
};
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export const shade = (c: readonly number[], k: number, a = 1) => `rgba(${c.map((v) => Math.round(Math.min(255, v * k))).join()},${a})`;

/** What volume of its set a book is, as it is written, or nothing. */
export const numberOf = (b: Book): string => b.series?.at?.replace(/[^\d.].*$/, "") || (b.part ? String(b.part.n) : "");

/** The mark of a book's set, `size` across, with its middle there; a book on its own has a plain one. */
export function stamp(x: Pen, b: Book, cx: number, cy: number, size: number) {
  const k = size / 24, name = setOf(b);
  x.save();
  x.translate(cx - 12 * k, cy - 12 * k);
  x.scale(k, k);
  x.fillStyle = "#fff0cc";
  x.fill(new Path2D(b.set?.mark ?? (name ? MARKS[seedOf(name) % MARKS.length]! : "M12 3L17 12L12 21L7 12Z")), "evenodd");
  x.restore();
}

/** Where across a cover, from 0 to 1, a strip `wide` of it holds the most colour and contrast. */
function richest(cover: Pen, wide: number): number {
  const { width: w, height: h } = cover.canvas, y0 = Math.floor(h * 0.34), tall = Math.floor(h * 0.36), d = cover.getImageData(0, y0, w, tall).data, bins = 24, sum = new Float32Array(bins);
  let last = 0;
  for (let i = 0; i < d.length; i += 4 * 7) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!, v = (r + g + b) / 3, at = Math.floor((((i / 4) % w) / w) * bins);
    sum[at]! += (Math.max(r, g, b) - Math.min(r, g, b)) * 1.1 + Math.abs(v - last) * 0.8 + v * 0.25;
    last = v;
  }
  const n = Math.max(1, Math.round(wide * bins));
  let best = 0.5 - wide / 2, most = -1;
  for (let i = 0; i + n <= bins; i++) {
    let t = 0;
    for (let k = 0; k < n; k++) t += sum[i + k]!;
    // The middle wins when it is close.
    t *= 1 - 0.25 * Math.abs((i + n / 2) / bins - 0.5);
    if (t > most) [most, best] = [t, i / bins];
  }
  return best;
}

/** Draws one, `w` by `h`, for a book `thick` as wide as it is tall, from its `cover` and the colour that reads as. */
export function spine(x: Pen, b: Book, cover: Pen, tone: readonly number[], w: number, h: number, thick: number) {
  const W = thick * h, name = setOf(b), seed = seedOf(name ?? b.id), tint = rgb(b.set?.tint ?? tintOf(b)), style = name ? seed % 3 : 3, no = numberOf(b);
  const top = Math.max(...tone, 1), deep = tone.map((v, i) => (v / top) * 62 * (name ? 0.72 : 1) + (name ? tint[i]! * 0.12 : 0));
  x.save();
  x.scale(w / W, 1);
  x.imageSmoothingQuality = "high";
  // The art, from the middle of the cover, where the words are fewest.
  const c = cover.canvas, tall = 0.62, wide = Math.min(1, (W / h) * tall * (c.height / c.width)), at = richest(cover, wide);
  x.drawImage(c, at * c.width, c.height * 0.2, wide * c.width, c.height * tall, 0, 0, W, h);
  const g = x.createLinearGradient(0, 0, 0, h);
  for (const [k, a] of [[0, 0.96], [0.42, 0.9], [0.6, name ? 0.62 : 0.5], [0.72, 0.06], [0.86, 0], [1, 0.45]] as const) g.addColorStop(k, shade(deep, 1, a));
  x.fillStyle = g;
  x.fillRect(0, 0, W, h);
  // The binding of its set.
  const block = (y: number, tallness: number) => {
    const f = x.createLinearGradient(0, h * y, 0, h * (y + tallness));
    f.addColorStop(0, shade(tint, 1.12));
    f.addColorStop(1, shade(tint, 0.72));
    x.fillStyle = f;
    x.fillRect(0, h * y, W, h * tallness);
    x.fillStyle = FOIL;
    x.fillRect(0, h * y - 1, W, 2);
    x.fillRect(0, h * (y + tallness) - 1, W, 2);
  };
  const number = (y: number, tallness: number) => {
    if (!no) return emblem(y, tallness);
    x.textAlign = "center";
    x.textBaseline = "middle";
    fit(x, no, FACES[0]!, Math.min(W * 0.94, h * tallness * 0.86), W * 0.84, 1);
    x.fillStyle = "#fff6e2";
    x.fillText(no, W / 2, h * (y + tallness / 2) + h * 0.003);
  };
  const emblem = (y: number, tallness: number) => stamp(x, b, W / 2, h * (y + tallness / 2), Math.min(W * 0.72, h * tallness * 0.74));
  let from = 0.035, to = 0.9;
  if (style === 0) {
    block(0.012, 0.085);
    emblem(0.012, 0.085);
    block(0.885, 0.1);
    number(0.885, 0.1);
    from = 0.12;
  } else if (style === 1) {
    // A number at the head, ribs across the back, the mark at the foot.
    block(0.012, 0.11);
    number(0.012, 0.11);
    block(0.905, 0.082);
    emblem(0.905, 0.082);
    from = 0.165;
    for (const y of [0.135, 0.7]) {
      const f = x.createLinearGradient(0, h * y, 0, h * (y + 0.012));
      f.addColorStop(0, shade(tint, 1.6));
      f.addColorStop(1, shade(tint, 0.35));
      x.fillStyle = f;
      x.fillRect(0, h * y, W, h * 0.012);
    }
  } else if (style === 2) {
    // Its colour down both edges, and the number in a disc over the art.
    x.fillStyle = shade(tint, 1);
    x.fillRect(0, 0, W * 0.07, h);
    x.fillRect(W * 0.93, 0, W * 0.07, h);
    x.fillStyle = FOIL;
    x.fillRect(W * 0.07, 0, W * 0.018, h);
    x.fillRect(W * 0.912, 0, W * 0.018, h);
    emblem(0.015, 0.07);
    const R = Math.min(W * 0.42, h * 0.055), y = h * 0.925;
    x.beginPath();
    x.arc(W / 2, y, R, 0, 7);
    x.fillStyle = shade(tint, 0.9);
    x.fill();
    x.lineWidth = 2.2;
    x.strokeStyle = FOIL;
    x.stroke();
    number(0.925 - 0.04, 0.08);
    from = 0.1;
    to = 0.86;
  } else {
    x.fillStyle = FOIL;
    for (const y of [0.014, 0.984]) x.fillRect(0, h * y, W, 2);
    emblem(0.93, 0.045);
  }
  // The title runs down the dark, as large as it will go.
  x.save();
  x.translate(W / 2, h * from);
  x.rotate(Math.PI / 2);
  const face = `400 PX "${faceOf(b, elementOf(b, tone))}", Georgia, serif`, title = short(b.title), long = h * ((name ? 0.7 : 0.72) - from);
  let t = fit(x, title, face, W * (style === 2 ? 0.6 : 0.7), long, 1);
  if (t.px < W * MIN_TITLE) t = fit(x, title, face, W * 0.42, long, 2);
  x.textAlign = "left";
  x.textBaseline = "middle";
  x.shadowColor = "rgba(0,0,0,.9)";
  x.shadowBlur = 8;
  x.fillStyle = name && seed % 2 ? "#ffe9b8" : "#fffaf0";
  for (let twice = 0; twice < 2; twice++) t.out.forEach((l, i) => x.fillText(l, 0, (i - (t.out.length - 1) / 2) * t.px * 1.02 + 0.5));
  x.restore();
  if (!name) {
    x.save();
    x.translate(W / 2, h * to);
    x.rotate(Math.PI / 2);
    x.textAlign = "right";
    x.textBaseline = "middle";
    x.shadowColor = "rgba(0,0,0,.9)";
    x.shadowBlur = 6;
    x.fillStyle = FOIL;
    const who = (b.authors[0] ?? "").split(" ").at(-1)!.toUpperCase();
    fit(x, who, FACES[0]!, Math.min(W * 0.34, h * 0.034), h * 0.17, 1);
    x.fillText(who, 0, 0.5);
    x.restore();
  }
  // Rounded: dark toward the hinges, a soft light down one side.
  const r = x.createLinearGradient(0, 0, W, 0);
  for (const [k, a] of [[0, "rgba(0,0,0,.62)"], [0.1, "rgba(0,0,0,.12)"], [0.3, "rgba(255,255,255,.13)"], [0.5, "rgba(255,255,255,0)"], [0.88, "rgba(0,0,0,.16)"], [1, "rgba(0,0,0,.66)"]] as const) r.addColorStop(k, a);
  x.fillStyle = r;
  x.fillRect(0, 0, W, h);
  x.restore();
  if (b.finished) {
    x.fillStyle = "#ffdf95";
    x.fillRect(0, h * 0.987, w, h * 0.013);
  }
}

/** Marks for the sets that were given none, each 24 units square. */
const MARKS = [
  "M12 2L14.6 9.4L22 12L14.6 14.6L12 22L9.4 14.6L2 12L9.4 9.4Z",
  "M12 2A10 10 0 1 0 12 22A10 10 0 1 0 12 2ZM12 6A6 6 0 1 1 12 18A6 6 0 1 1 12 6Z",
  "M3 5L12 2L21 5V13C21 18 16 21 12 22C8 21 3 18 3 13Z",
  "M12 2L22 20H2ZM12 8L7 17H17Z",
  "M15 2A10 10 0 1 0 15 22A12 12 0 0 1 15 2Z",
  "M2 12C6 5 18 5 22 12C18 19 6 19 2 12ZM12 8.5A3.5 3.5 0 1 0 12 15.5A3.5 3.5 0 1 0 12 8.5Z",
  "M13 2L5 13H11L9 22L19 9H13Z",
  "M12 2L20.7 7V17L12 22L3.3 17V7ZM12 6L6.8 9V15L12 18L17.2 15V9Z",
  "M12 22C5 17 4 9 12 2C20 9 19 17 12 22Z",
];
