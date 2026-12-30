import * as THREE from "three";
import type { Book } from "@ceo/desk/library.ts";
import { elementOf } from "./element.ts";
import { faceOf, facesReady } from "./faces.ts";
import { hueOf, sized } from "./shelf.ts";
import { FACES, fit, seedOf, short, spine } from "./spines.ts";

/**
 * What the books wear (#1393): a tall cover and a spine for each, in two textures, so the whole case is a single draw.
 * A book has its printed cover where one was found (api/_haven/jackets.ts); its square audiobook picture is grown to a
 * tall one otherwise; and a book with neither is bound in cloth. The spine is drawn in the cover's colours (spines.ts).
 */

const AT_ONCE = 8, FLUSH_MS = 220;
const CLOTH = ["#3a1518", "#14283a", "#1d3327", "#3a2a12", "#2b1a38", "#123034", "#3b1f12", "#22252e"];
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

/** Bound in cloth: a gold rule and its title. */
function cloth(x: Pen, b: Book, w: number, h: number) {
  x.fillStyle = CLOTH[seedOf(b.series?.name ?? b.title) % CLOTH.length]!;
  x.fillRect(0, 0, w, h);
  x.strokeStyle = x.fillStyle = "#d8b878";
  x.lineWidth = w * 0.006;
  x.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
  x.textAlign = "center";
  x.textBaseline = "middle";
  const t = fit(x, short(b.title), `400 PX "${faceOf(b, elementOf(b))}", Georgia, serif`, w * 0.17, w * 0.74, 5);
  t.out.forEach((l, i) => x.fillText(l, w / 2, h * 0.4 + (i - (t.out.length - 1) / 2) * t.px * 1.1));
  fit(x, b.authors[0] ?? "", FACES[2]!, w * 0.075, w * 0.74, 1);
  x.fillText(b.authors[0] ?? "", w / 2, h * 0.85);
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
  /** Where each book begins in its series standing together, as a share of a book's height. */
  private along: number[] = [];
  private flushed = 0;
  private gone = false;

  constructor(renderer: THREE.WebGLRenderer, private books: readonly Book[], private thick: (b: Book) => number, tall: number) {
    this.covers = new Sheet(renderer, books.length, Math.round(tall * 0.667), tall);
    this.spines = new Sheet(renderer, books.length, Math.round(tall * 0.36), Math.round(tall * 2.2));
    this.hues = books.map(() => 9);
    this.tones = books.map(() => [60, 50, 45]);
    const run = new Map<string, number>();
    const inSet = (i: number) => Number.parseFloat(books[i]!.series?.at ?? "0") || 0;
    for (const i of books.map((_, i) => i).sort((p, q) => inSet(p) - inSet(q))) {
      const set = books[i]!.series?.name ?? books[i]!.id, at = run.get(set) ?? 0;
      this.along[i] = at;
      run.set(set, at + thick(books[i]!));
    }
    books.forEach((b, i) => {
      cloth(this.covers.pen, b, this.covers.w, this.covers.h);
      this.put(i);
    });
    this.flush(Infinity);
  }
  private put(i: number) {
    const c = this.covers, s = this.spines, b = this.books[i]!;
    this.tones[i] = this.tone();
    spine(s.pen, b, this.tones[i]!, s.w, s.h, this.thick(b), this.along[i]!);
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
    await Promise.all([facesReady(), ...FACES.map((f) => document.fonts.load(f.replace("PX", "40px")).catch(() => null))]);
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
