import type { Book } from "@ceo/desk/library.ts";
import { elementOf, type Element } from "./element.ts";
import { faceOf } from "./faces.ts";

/**
 * A spine drawn for each book (#1393): land and sky of our own in the colours of its cover, foil lines, its title and its
 * number in the series. The land runs on from one book of a series to the next, so a set standing together makes one picture.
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

/** What each land lends to a cover's own colour. */
const TINT: Record<Element, readonly number[]> = { sand: [214, 132, 58], storm: [72, 116, 168], sea: [24, 142, 150], stars: [92, 84, 190], fire: [206, 70, 28], frost: [132, 172, 208], wild: [78, 138, 62], arcane: [146, 84, 190], beast: [38, 128, 122], fleet: [70, 104, 176] };
const FOIL = "#efd08e";
const wave = (x: number, s: number) => Math.sin(x * 0.021 + s) * 0.5 + Math.sin(x * 0.053 + s * 2.1) * 0.3 + Math.sin(x * 0.117 + s * 3.7) * 0.2;
const jag = (x: number, s: number) => {
  // Peaks at uneven steps, the same wherever along the set it is asked.
  const at = x / 34 + s, i = Math.floor(at), f = at - i, r = (n: number) => Math.abs(Math.sin(n * 127.1 + s * 311.7) * 43758.5) % 1;
  return (r(i) * (1 - f) + r(i + 1) * f) * 2 - 1 + wave(x * 3, s) * 0.18;
};

/** The land at the foot, in five bands from far to near, `from` pixels along its series. */
function land(x: Pen, e: Element, col: (k: number, a?: number) => string, W: number, h: number, from: number, s: number) {
  const sharp = e === "storm" || e === "frost" || e === "fire" || e === "arcane", bands = 5;
  for (let b = 0; b < bands; b++) {
    const k = b / (bands - 1), base = h * (0.6 + 0.085 * b), tall = h * (0.075 - 0.008 * b), at = (px: number) => base - (sharp ? jag : wave)((px + from) * (1 + k * 0.4), s + b * 1.7) * tall;
    x.beginPath();
    x.moveTo(0, h);
    for (let px = 0; px <= W + 1; px += 1.5) x.lineTo(px, at(px));
    x.lineTo(W, h);
    const g = x.createLinearGradient(0, base - tall, 0, base + h * 0.14);
    g.addColorStop(0, col(1.25 - k * 0.95));
    g.addColorStop(1, col(0.62 - k * 0.5));
    x.fillStyle = g;
    x.fill();
    x.lineWidth = 0.8;
    x.strokeStyle = b % 2 ? col(1.9, 0.5) : "rgba(239,208,142,.75)";
    x.beginPath();
    for (let px = 0; px <= W + 1; px += 1.5) x.lineTo(px, at(px));
    x.stroke();
    if (e === "sand" || e === "sea") {
      // Ripples under each crest.
      x.strokeStyle = col(1.8, 0.28);
      for (let r = 1; r < 5; r++) {
        x.beginPath();
        for (let px = 0; px <= W + 1; px += 3) x.lineTo(px, at(px) + r * h * 0.011 + Math.sin((px + from) * 0.2 + r) * 1.2);
        x.stroke();
      }
    }
    if (e === "wild" && b > 1) {
      x.fillStyle = col(0.5 - k * 0.35);
      for (let i = Math.floor(from / 9) - 1; i * 9 < from + W + 9; i++) {
        const r = Math.abs(Math.sin(i * 91.7 + b * 13)) , px = i * 9 - from + r * 5, th = h * (0.035 + 0.04 * r) * (0.7 + k * 0.5), y = at(px) + 3;
        x.beginPath();
        x.moveTo(px, y - th);
        x.lineTo(px + th * 0.24, y);
        x.lineTo(px - th * 0.24, y);
        x.fill();
      }
    }
  }
}

/** What is over the land: a sun or a moon, rain, stars, sparks. */
function sky(x: Pen, e: Element, col: (k: number, a?: number) => string, W: number, h: number, seed: number) {
  const r = (n: number) => Math.abs(Math.sin(seed * 0.013 + n * 78.233) * 43758.5) % 1, low = seed % 3, cy = h * [0.565, 0.5, 0.16][low]!, R = W * [0.36, 0.62, 0.3][low]!;
  const g = x.createRadialGradient(W / 2, cy, 0, W / 2, cy, W * 1.7);
  g.addColorStop(0, col(2.5, 0.95));
  g.addColorStop(0.35, col(1.7, 0.45));
  g.addColorStop(1, col(1, 0));
  x.fillStyle = g;
  x.fillRect(0, cy - W * 1.7, W, W * 3.4);
  if (e !== "storm" && e !== "wild") {
    x.fillStyle = e === "fire" || e === "sand" ? "#ffe2a6" : "#f4f1ff";
    x.beginPath();
    x.arc(W / 2, cy, R, 0, 7);
    x.fill();
    if (e === "stars" || e === "arcane" || e === "fleet") {
      x.strokeStyle = FOIL;
      x.lineWidth = 0.9;
      for (const k of [1.35, 1.75, 2.3]) {
        x.beginPath();
        x.ellipse(W / 2, cy, R * k, R * k * 0.42, -0.5, 0, 7);
        x.stroke();
      }
    }
  }
  x.lineWidth = 0.8;
  for (let i = 0; i < 90; i++) {
    const px = r(i) * W, py = h * (0.02 + 0.56 * r(i + 200)), d = 0.4 + r(i + 400) * 1.2;
    x.strokeStyle = x.fillStyle = i % 3 ? col(2.6, 0.5) : "rgba(239,208,142,.85)";
    x.beginPath();
    if (e === "storm" || e === "frost") {
      const l = e === "storm" ? h * 0.03 * d : 0;
      x.moveTo(px, py);
      x.lineTo(px - l * 0.3, py + l);
      x.stroke();
      if (!l) x.fillRect(px, py, d * 1.4, d * 1.4);
    } else if (e === "sand" || e === "sea") {
      if (i % 3) continue;
      x.moveTo(0, py);
      x.bezierCurveTo(W * 0.3, py - 5 * d, W * 0.6, py + 5 * d, W, py - 2);
      x.globalAlpha = 0.35;
      x.stroke();
      x.globalAlpha = 1;
    } else x.fillRect(px, py, d, d * (e === "fire" ? 2.4 : 1));
  }
  if (e === "storm") {
    x.strokeStyle = "#f4f9ff";
    x.lineWidth = 1.5;
    x.shadowColor = col(3);
    x.shadowBlur = 8;
    x.beginPath();
    let px = W * (0.3 + 0.4 * r(7)), py = h * 0.36;
    x.moveTo(px, py);
    for (let i = 0; py < h * 0.63; i++) x.lineTo((px = Math.min(W * 0.92, Math.max(W * 0.08, px + (r(i + 30) - 0.5) * W * 0.5))), (py += h * 0.024));
    x.stroke();
    x.shadowBlur = 0;
  }
}

/** Draws one, `w` by `h`, for a book `thick` as wide as it is tall. `from` is where in its series it begins, in the same measure. */
export function spine(x: Pen, b: Book, tone: readonly number[], w: number, h: number, thick: number, from: number) {
  const W = thick * h, seed = seedOf(b.id), set = seedOf(b.series?.name ?? b.id), e = elementOf(b, tone);
  // A pale or a gray cover still gets a colour deep enough to print foil on.
  const top = Math.max(...tone, 1), gray = (tone[0]! + tone[1]! + tone[2]!) / 3, own = TINT[e], mixed = tone.map((v, i) => Math.max(0, gray + (v - gray) * 1.9) * (150 / top) * 0.72 + own[i]! * 0.28);
  const col = (k: number, a = 1) => `rgba(${mixed.map((v) => Math.round(Math.min(255, Math.max(0, v * k + (k > 1.4 ? (k - 1.4) * 46 : 0))))).join()},${a})`;
  x.save();
  x.scale(w / W, 1);
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, col(0.24));
  g.addColorStop(0.34, col(0.52));
  g.addColorStop(0.6, col(1.15));
  g.addColorStop(1, col(0.3));
  x.fillStyle = g;
  x.fillRect(0, 0, W, h);
  sky(x, e, col, W, h, set);
  land(x, e, col, W, h, from * h, (set % 97) * 0.37);
  // The foil: two rules at the head, two at the foot, and the number of the book between the last ones.
  x.fillStyle = FOIL;
  for (const y of [0.016, 0.024, 0.9, 0.984]) x.fillRect(0, h * y, W, y === 0.024 ? 0.8 : 1.8);
  x.fillStyle = col(0.2);
  x.fillRect(0, h * 0.904, W, h * 0.08);
  x.fillStyle = FOIL;
  x.textAlign = "center";
  x.textBaseline = "middle";
  const no = b.series?.at?.replace(/[^\d.].*$/, "");
  if (no) {
    fit(x, no, FACES[1]!, Math.min(W * 0.62, h * 0.05), W * 0.8, 1);
    x.fillText(no, W / 2, h * 0.945);
  } else {
    x.beginPath();
    x.moveTo(W / 2, h * 0.93);
    x.lineTo(W / 2 + W * 0.13, h * 0.944);
    x.lineTo(W / 2, h * 0.958);
    x.lineTo(W / 2 - W * 0.13, h * 0.944);
    x.fill();
  }
  // The title runs down the sky, large.
  x.translate(W / 2, h * 0.045);
  x.rotate(Math.PI / 2);
  const face = `400 PX "${faceOf(b, e)}", Georgia, serif`, name = short(b.title), long = h * 0.66;
  let t = fit(x, name, face, W * 0.7, long, 1);
  if (t.px < W * 0.46) t = fit(x, name, face, W * 0.44, long, 2);
  x.textAlign = "left";
  x.shadowColor = "rgba(0,0,0,.85)";
  x.shadowBlur = 7;
  const ink = x.createLinearGradient(0, -W / 2, 0, W / 2);
  ink.addColorStop(0, "#fffaf0");
  ink.addColorStop(0.5, seed % 2 ? "#fff3da" : "#f6d997");
  ink.addColorStop(1, "#fffaf0");
  x.fillStyle = ink;
  for (let twice = 0; twice < 2; twice++) t.out.forEach((l, i) => x.fillText(l, 0, (i - (t.out.length - 1) / 2) * t.px * 1.02 + 0.5));
  // Who wrote it, lower down over the land.
  x.fillStyle = FOIL;
  x.textAlign = "right";
  const who = (b.authors[0] ?? "").split(" ").at(-1)!.toUpperCase();
  fit(x, who, FACES[0]!, Math.min(W * 0.36, h * 0.034), h * 0.2, 1);
  x.fillText(who, h * 0.84, 0.5);
  x.restore();
  if (b.finished) {
    x.fillStyle = "#ffdf95";
    x.fillRect(0, h * 0.985, w, h * 0.015);
  }
}
