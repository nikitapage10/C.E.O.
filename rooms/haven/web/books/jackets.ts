import * as THREE from "three";
import type { Book } from "@ceo/desk/library.ts";
import { elementOf } from "./element.ts";
import { faceOf, facesReady } from "./faces.ts";
import { pacer } from "./scene.ts";
import { hueOf, setOf, sized } from "./shelf.ts";
import { FACES, FOIL, fit, numberOf, rgb, seedOf, shade, short, spine, stamp, tintOf } from "./spines.ts";

/**
 * What the books wear (#1393): a tall cover and a spine for each, in two textures, so the whole case is a single draw.
 * A book has its printed cover where one was found (api/_haven/jackets.ts); otherwise its square audiobook picture is
 * bound into a tall one, with its set's colour, mark and name over it and its number and author under it; and a book with neither is bound in cloth. The spine is bound in the cover's own art (spines.ts).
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

const HEAD = 0.165;

/** The picture as a tall cover: a tall one cut to fit, a square one set whole into a binding of its own (Nikita, 2026-12-30: a proper cover for each). */
export function dress(x: Pen, img: HTMLImageElement, w: number, h: number, b: Book) {
  const iw = img.naturalWidth, ih = img.naturalHeight, r = iw / ih;
  x.imageSmoothingQuality = "high";
  if (r < 0.82) {
    const s = Math.max(w / iw, h / ih);
    x.drawImage(img, (w - iw * s) / 2, (h - ih * s) / 2, iw * s, ih * s);
    return;
  }
  // A set is bound in its colour, a book on its own in the colours at the edges of its picture.
  const name = setOf(b), no = numberOf(b), art = Math.min(h * 0.7, (w * ih) / iw), top = h * HEAD, foot = top + art;
  soft.drawImage(img, 0, 0, 6, 9);
  const at = (row: number) => {
    const d = soft.getImageData(0, row, 6, 1).data, c = [0, 1, 2].map((k) => [0, 1, 2, 3, 4, 5].reduce((s, i) => s + d[i * 4 + k]!, 0) / 6), most = Math.max(...c, 1);
    return c.map((v) => (v / most) * 118);
  };
  const tint = name ? rgb(b.set?.tint ?? tintOf(b)) : null;
  for (const [y, tall, c, down] of [[0, top, tint ?? at(0), false], [foot, h - foot, tint ?? at(8), true]] as const) {
    const g = x.createLinearGradient(0, y, 0, y + tall);
    g.addColorStop(down ? 1 : 0, shade(c, 0.42));
    g.addColorStop(down ? 0 : 1, shade(c, 0.86));
    x.fillStyle = g;
    x.fillRect(0, y, w, tall + 1);
    weave(x, y, w, tall, h);
  }
  x.drawImage(img, 0, top, w, art);
  // The picture lies a little deeper than its binding.
  for (const [y, to] of [[top, top + h * 0.02], [foot, foot - h * 0.02]] as const) {
    const g = x.createLinearGradient(0, y, 0, to);
    g.addColorStop(0, "rgba(0,0,0,.55)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = g;
    x.fillRect(0, Math.min(y, to), w, h * 0.02);
  }
  x.fillStyle = FOIL;
  for (const y of [top, foot]) {
    x.fillRect(0, y - h * 0.002, w, h * 0.004);
    x.fillRect(w * 0.06, y + (y === top ? -1 : 1) * h * 0.0115 - h * 0.0008, w * 0.88, h * 0.0016);
  }
  const face = `400 PX "${faceOf(b, elementOf(b))}", Georgia, serif`, who = (b.authors[0] ?? "").toUpperCase(), told = b.narrators[0] ? `Told by ${b.narrators[0]}` : "";
  x.textBaseline = "middle";
  x.textAlign = "center";
  x.shadowColor = "rgba(0,0,0,.6)";
  x.shadowBlur = w * 0.012;
  x.fillStyle = "#ffeec4";
  const line = (words: string, f: string, size: number, y: number, most: number, rows = 1) => {
    const t = fit(x, words, f, size, most, rows);
    t.out.forEach((l, i) => x.fillText(l, w / 2, y + (i - (t.out.length - 1) / 2) * t.px * 1.02));
  };
  // Over it, whose it is: the set's mark and name, or who wrote a book that stands alone.
  stamp(x, b, w / 2, h * 0.04, h * 0.045);
  const long = !!name && name.length > 20;
  line(name ?? who, name ? face : FACES[0]!, h * (long ? 0.038 : name ? 0.062 : 0.036), h * (long ? 0.107 : 0.105), w * 0.84, long ? 2 : 1);
  // Under it, its number on a seal that laps over the picture, then who wrote and who tells it.
  const R = h * 0.045, room = h - foot, sealed = !!(name && no);
  if (sealed) {
    x.beginPath();
    x.arc(w / 2, foot, R, 0, 7);
    x.fillStyle = shade(tint!, 0.7);
    x.fill();
    x.shadowBlur = 0;
    x.lineWidth = h * 0.0045;
    x.strokeStyle = FOIL;
    x.stroke();
    x.lineWidth = h * 0.0015;
    x.beginPath();
    x.arc(w / 2, foot, R * 0.82, 0, 7);
    x.stroke();
    x.fillStyle = "#fff6e2";
    line(no, FACES[0]!, R * 1.25, foot + R * 0.06, R * 1.35);
    x.fillStyle = "#ffeec4";
  }
  const by = foot + room * (sealed ? 0.56 : 0.42);
  if (name) line(who, FACES[0]!, h * 0.03, by, w * 0.84);
  else line(short(b.title), face, h * (short(b.title).length > 18 ? 0.038 : 0.05), by, w * 0.84, 2);
  x.globalAlpha = 0.8;
  line(told, FACES[2]!, h * 0.026, foot + room * 0.83, w * 0.84);
  x.globalAlpha = 1;
  x.shadowBlur = 0;
}

/** Book cloth: fine uneven threads both ways, so a binding never reads as a flat fill. */
function weave(x: Pen, y: number, w: number, tall: number, h: number) {
  const step = Math.max(1.5, h * 0.0028), n = (k: number) => Math.abs(Math.sin(k * 127.1) * 43758.5453) % 1;
  for (let k = 0, q = 0; q < tall; k++, q += step) {
    x.fillStyle = k % 2 ? `rgba(255,240,210,${0.02 + 0.05 * n(k + 1)})` : `rgba(0,0,0,${0.03 + 0.08 * n(k + 1)})`;
    x.fillRect(0, y + q, w, Math.min(step * 0.6, tall - q));
  }
  for (let k = 0, q = 0; q < w; k++, q += step) {
    x.fillStyle = k % 2 ? `rgba(255,240,210,${0.01 + 0.03 * n(k + 51)})` : `rgba(0,0,0,${0.01 + 0.05 * n(k + 51)})`;
    x.fillRect(q, y, step * 0.6, tall);
  }
}

/** Bound in cloth: a gold rule and its title. */
function cloth(x: Pen, b: Book, w: number, h: number) {
  x.fillStyle = CLOTH[seedOf(setOf(b) ?? b.title) % CLOTH.length]!;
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
  private from: THREE.DataTexture;
  stale = false;
  constructor(private renderer: THREE.WebGLRenderer, n: number, w: number, h: number) {
    const max = renderer.capabilities.maxTextureSize;
    this.cols = Math.max(1, Math.ceil(Math.sqrt((n * h) / w)));
    this.rows = Math.max(1, Math.ceil(n / this.cols));
    const k = Math.min(1, max / (this.cols * w), max / (this.rows * h));
    this.w = Math.floor(w * k);
    this.h = Math.floor(h * k);
    this.pen = pad(this.w, this.h);
    this.from = new THREE.DataTexture(new Uint8Array(this.w * this.h * 4), this.w, this.h);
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
  /** Its dots are sent, not its canvas: a browser takes about 6 ms to hand over even a small canvas, and there are two for every book. */
  lay(i: number) {
    this.from.image.data = new Uint8Array(this.pen.getImageData(0, 0, this.w, this.h).data.buffer);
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
    this.spines = new Sheet(renderer, books.length, Math.round(tall * 0.36), Math.round(tall * 2.2));
    this.hues = books.map(() => 9);
    this.tones = books.map(() => [60, 50, 45]);
  }
  private put(i: number) {
    const c = this.covers, s = this.spines, b = this.books[i]!;
    this.tones[i] = this.tone();
    spine(s.pen, b, c.pen, this.tones[i]!, s.w, s.h, this.thick(b));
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
    // A slice at a time, so the page keeps moving while they come.
    const pace = pacer(4), one = async () => {
      for (let i = left.shift(); i !== undefined && !this.gone; i = left.shift()) {
        const b = this.books[i]!, url = coverUrl(b, 400), img = url ? await loadImage(url).catch(() => (b.jacket && b.cover ? loadImage(sized(b.cover, 400)).catch(() => null) : null)) : null;
        if (this.gone) return;
        if (img && img.naturalWidth > 20) dress(this.covers.pen, img, this.covers.w, this.covers.h, b);
        else cloth(this.covers.pen, b, this.covers.w, this.covers.h);
        this.put(i);
        const t = this.tones[i]!;
        this.hues[i] = hueOf(t[0]!, t[1]!, t[2]!);
        came(i);
        await pace();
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
