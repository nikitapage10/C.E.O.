import * as THREE from "three";
import type { Book } from "@ceo/desk/library.ts";
import { hueOf, sized } from "./shelf.ts";

/**
 * What the books wear (#1393): a tall cover and a spine for each, in two textures, so the whole case is a single draw.
 * A book has its printed cover where one was found (api/_haven/jackets.ts); its square audiobook picture is grown to a
 * tall one otherwise; and a book with neither is bound in cloth. The spine takes its colours and its paper from the cover.
 */

const AT_ONCE = 8, FLUSH_MS = 220;
const CLOTH = ["#3a1518", "#14283a", "#1d3327", "#3a2a12", "#2b1a38", "#123034", "#3b1f12", "#22252e"];
const FACES = ['600 PX "Jost Variable", Jost, sans-serif', '500 PX "Bodoni Moda Variable", "Bodoni Moda", Georgia, serif', '600 PX "Cormorant Garamond", Georgia, serif'];
type Pen = CanvasRenderingContext2D;

export const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((done, fail) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => done(img);
    img.onerror = () => fail(new Error("cover"));
    img.src = url;
  });
export const coverUrl = (b: Book, px: number): string | null => b.jacket ?? (b.cover ? sized(b.cover, px) : null);

const pad = (w: number, h: number): Pen => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: true })!;
};
const soft = pad(6, 9);

/** The picture as a tall cover: a tall one cut to fit, a square one with its own colours carried on above and under it. */
export function dress(x: Pen, img: HTMLImageElement, w: number, h: number) {
  const iw = img.naturalWidth, ih = img.naturalHeight, r = iw / ih;
  x.imageSmoothingQuality = "high";
  if (r < 0.82) {
    const s = Math.max(w / iw, h / ih);
    x.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
    return;
  }
  soft.drawImage(img, 0, 0, 6, 9);
  x.drawImage(soft.canvas, 0, 0, w, h);
  x.fillStyle = "rgba(0,0,0,.18)";
  x.fillRect(0, 0, w, h);
  const s = Math.max(w / iw, (w * 0.96) / ih), dh = Math.min(h, ih * s), top = (h - dh) * 0.46, over = 10;
  // The first and last lines of the picture run on for a little way, then give over to its colours.
  for (let k = 0; k < over; k++) {
    x.globalAlpha = 1 - k / over;
    const st = (h * 0.09) / over;
    x.drawImage(img, 0, 0, iw, 2, 0, top - (k + 1) * st, w, st + 1);
    x.drawImage(img, 0, ih - 2, iw, 2, 0, top + dh + k * st - 1, w, st + 1);
  }
  x.globalAlpha = 1;
  x.drawImage(img, (w - iw * s) / 2, top, iw * s, dh);
}

/** The words broken into lines no longer than `most`, at the largest size that fits. */
function fit(x: Pen, words: string, face: string, size: number, most: number, lines: number): { px: number; out: string[] } {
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
const seedOf = (s: string) => {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};
/** The title as it is said, without what comes after a colon. */
const short = (t: string) => t.replace(/\s*[:(].*$/, "").trim() || t;

/** Bound in cloth: a gold rule and its title. */
function cloth(x: Pen, b: Book, w: number, h: number) {
  x.fillStyle = CLOTH[seedOf(b.series?.name ?? b.title) % CLOTH.length]!;
  x.fillRect(0, 0, w, h);
  x.strokeStyle = x.fillStyle = "#d8b878";
  x.lineWidth = w * 0.006;
  x.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
  x.textAlign = "center";
  x.textBaseline = "middle";
  const t = fit(x, short(b.title), FACES[2]!, w * 0.17, w * 0.74, 5);
  t.out.forEach((l, i) => x.fillText(l, w / 2, h * 0.4 + (i - (t.out.length - 1) / 2) * t.px * 1.1));
  fit(x, b.authors[0] ?? "", FACES[2]!, w * 0.075, w * 0.74, 1);
  x.fillText(b.authors[0] ?? "", w / 2, h * 0.85);
}

/** The spine, drawn lying on its side and as wide as the book is thick. */
function spine(x: Pen, b: Book, cover: HTMLCanvasElement, tone: readonly number[], w: number, h: number, thick: number) {
  const W = thick * h, seed = seedOf(b.id), strip = pad(3, 12);
  x.save();
  x.scale(w / W, 1);
  x.imageSmoothingQuality = "high";
  strip.drawImage(cover, cover.width * 0.06, 0, cover.width * 0.3, cover.height, 0, 0, 3, 12);
  x.drawImage(strip.canvas, 0, 0, W, h);
  const css = (k: number, a = 1) => `rgba(${tone.map((v) => Math.round(Math.min(255, v * k))).join()},${a})`;
  x.fillStyle = css(0.8, 0.62);
  x.fillRect(0, 0, W, h);
  // A little of the cover's own picture wraps round at the head or the foot.
  if (seed % 3) {
    const ph = W * (1 + (seed % 5) * 0.14), at = seed % 2 ? 0 : h - ph;
    x.drawImage(cover, cover.width * 0.22, cover.height * (0.25 + (seed % 7) * 0.05), cover.width * 0.56, (cover.width * 0.56 * ph) / W, 0, at, W, ph);
    x.fillStyle = css(0.35);
    x.fillRect(0, at ? at - 1.5 : ph, W, 1.5);
  }
  const lum = (tone[0]! * 0.3 + tone[1]! * 0.59 + tone[2]! * 0.11) * 0.85, ink = lum > 138 ? "#14110f" : ["#fff6e6", "#f3dca6", "#ffffff"][seed % 3]!;
  const head = seed % 3 && seed % 2 ? W * 1.7 : h * 0.045, foot = seed % 3 && !(seed % 2) ? W * 1.7 : h * 0.045, long = h - head - foot;
  x.translate(W / 2, head);
  x.rotate(Math.PI / 2);
  x.fillStyle = ink;
  x.textBaseline = "middle";
  const face = FACES[seedOf(b.series?.name ?? b.id) % FACES.length]!, name = short(b.title), who = (b.authors[0] ?? "").split(" ").at(-1)!.toUpperCase();
  const a = fit(x, who, FACES[0]!, Math.min(W * 0.36, h * 0.034), long * 0.26, 1);
  x.textAlign = "right";
  x.globalAlpha = 0.86;
  x.fillText(a.out[0]!, long, 0.5);
  const free = long - x.measureText(a.out[0]!).width - h * 0.035;
  x.globalAlpha = 1;
  x.textAlign = "left";
  let t = fit(x, name, face, W * 0.66, free, 1);
  if (t.px < W * 0.4) t = fit(x, name, face, W * 0.42, free, 2);
  t.out.forEach((l, i) => x.fillText(l, 0, (i - (t.out.length - 1) / 2) * t.px * 1.02 + 0.5));
  x.restore();
  if (b.finished) {
    // Listened to the end: a thin gold band at the foot.
    x.fillStyle = "#e5bd6d";
    x.fillRect(0, h * 0.985 - 3, w, 3);
  }
}

/** Many small pictures in one texture. */
class Sheet {
  readonly texture: THREE.DataTexture;
  readonly cols: number;
  readonly rows: number;
  readonly pen: Pen;
  readonly w: number;
  readonly h: number;
  private from: THREE.CanvasTexture;
  stale = false;
  constructor(private renderer: THREE.WebGLRenderer, n: number, w: number, h: number) {
    const max = renderer.capabilities.maxTextureSize;
    this.cols = Math.max(1, Math.ceil(Math.sqrt((n * h) / w)));
    this.rows = Math.max(1, Math.ceil(n / this.cols));
    const k = Math.min(1, max / (this.cols * w), max / (this.rows * h));
    this.w = Math.floor(w * k);
    this.h = Math.floor(h * k);
    this.pen = pad(this.w, this.h);
    this.from = new THREE.CanvasTexture(this.pen.canvas);
    this.from.colorSpace = THREE.SRGBColorSpace;
    this.from.generateMipmaps = false;
    const t = (this.texture = new THREE.DataTexture(null, this.cols * this.w, this.rows * this.h, THREE.RGBAFormat));
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.generateMipmaps = true;
    t.flipY = true;
    // Made empty: every tile is laid by hand below.
    t.source.dataReady = false;
    t.needsUpdate = true;
    renderer.initTexture(t);
  }
  lay(i: number) {
    this.texture.generateMipmaps = false;
    this.renderer.copyTextureToTexture(this.from, this.texture, null, new THREE.Vector2((i % this.cols) * this.w, Math.floor(i / this.cols) * this.h));
    this.stale = true;
  }
  flush() {
    if (!this.stale) return;
    this.stale = false;
    this.texture.generateMipmaps = true;
    const gl = this.renderer.getContext();
    this.renderer.state.bindTexture(gl.TEXTURE_2D, (this.renderer.properties.get(this.texture) as { __webglTexture: WebGLTexture }).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
  dispose() {
    this.texture.dispose();
    this.from.dispose();
  }
}

export class Jackets {
  readonly covers: Sheet;
  readonly spines: Sheet;
  /** Each cover's place in the rainbow, and the colour of its boards. */
  readonly hues: number[];
  readonly tones: number[][];
  private flushed = 0;
  private gone = false;

  constructor(renderer: THREE.WebGLRenderer, private books: readonly Book[], private thick: (b: Book) => number, tall: number) {
    this.covers = new Sheet(renderer, books.length, Math.round(tall * 0.667), tall);
    this.spines = new Sheet(renderer, books.length, Math.round(tall * 0.24), Math.round(tall * 1.6));
    this.hues = books.map(() => 9);
    this.tones = books.map(() => [60, 50, 45]);
    books.forEach((b, i) => {
      cloth(this.covers.pen, b, this.covers.w, this.covers.h);
      this.put(i);
    });
    this.flush(Infinity);
  }
  private put(i: number) {
    const c = this.covers, s = this.spines, b = this.books[i]!;
    this.tones[i] = this.tone();
    spine(s.pen, b, c.pen.canvas, this.tones[i]!, s.w, s.h, this.thick(b));
    c.lay(i);
    s.lay(i);
  }
  get waiting(): boolean {
    return this.covers.stale || this.spines.stale;
  }
  /** Makes the smaller copies again, at most every so often while covers come in. */
  flush(now: number) {
    if (!this.waiting || now - this.flushed < FLUSH_MS) return;
    this.flushed = now === Infinity ? 0 : now;
    this.covers.flush();
    this.spines.flush();
  }
  /** Brings in the real covers in this order. `came` is told of each. */
  async load(order: readonly number[], came: (i: number) => void): Promise<void> {
    // A spine drawn before its letters have come would keep the wrong ones.
    await Promise.all(FACES.map((f) => document.fonts.load(f.replace("PX", "40px")).catch(() => null)));
    const left = [...order];
    const one = async () => {
      for (let i = left.shift(); i !== undefined && !this.gone; i = left.shift()) {
        const b = this.books[i]!, url = coverUrl(b, 400), img = url ? await loadImage(url).catch(() => (b.jacket && b.cover ? loadImage(sized(b.cover, 400)).catch(() => null) : null)) : null;
        if (this.gone) return;
        if (img && img.naturalWidth > 20) dress(this.covers.pen, img, this.covers.w, this.covers.h);
        else cloth(this.covers.pen, b, this.covers.w, this.covers.h);
        this.put(i);
        const t = this.tones[i]!;
        this.hues[i] = hueOf(t[0]!, t[1]!, t[2]!);
        came(i);
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
  }
  /** The colour a cover reads as: its stronger colours count for more. */
  private tone(): number[] {
    const { pen, w, h } = this.covers, d = pen.getImageData(0, 0, w, h).data, sum = [0, 0, 0];
    let all = 0;
    for (let k = 0; k < d.length; k += 4 * 97) {
      const r = d[k]!, g = d[k + 1]!, b = d[k + 2]!, q = 0.08 + ((Math.max(r, g, b) - Math.min(r, g, b)) / 255) ** 2;
      sum[0]! += r * q;
      sum[1]! += g * q;
      sum[2]! += b * q;
      all += q;
    }
    return sum.map((v) => v / all);
  }
  dispose() {
    this.gone = true;
    this.covers.dispose();
    this.spines.dispose();
  }
}
