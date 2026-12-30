import * as THREE from "three";
import type { Book } from "@ceo/desk/library.ts";
import { hueOf, sized } from "./shelf.ts";

/**
 * Every cover in one texture, so the whole bookcase is a single draw (#1393). Each book starts with a cover made here
 * from its title, which its own picture replaces as it comes in, the nearest books first. Amazon's picture host lets
 * any page read its covers, GraphicAudio's are this site's own.
 */

const AT_ONCE = 8;
/** Mipmaps are made again at most this often while covers come in. */
const FLUSH_MS = 220;
const CLOTH = ["#3a1518", "#14283a", "#1d3327", "#3a2a12", "#2b1a38", "#123034", "#3b1f12", "#22252e"];

export const loadImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((done, fail) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => done(img);
    img.onerror = () => fail(new Error("cover"));
    img.src = url;
  });

/** The picture filling a square, its longer sides cut evenly. */
function fill(c: CanvasRenderingContext2D, img: HTMLImageElement, px: number) {
  const s = Math.min(img.naturalWidth, img.naturalHeight);
  c.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, px, px);
}

/** A cover for a book that has none yet: cloth, a gold rule and its title. */
function made(c: CanvasRenderingContext2D, b: Book, px: number) {
  let seed = 7;
  for (const ch of b.series?.name ?? b.title) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  c.fillStyle = CLOTH[seed % CLOTH.length]!;
  c.fillRect(0, 0, px, px);
  c.strokeStyle = "#c9a35c";
  c.lineWidth = px * 0.008;
  c.strokeRect(px * 0.07, px * 0.07, px * 0.86, px * 0.86);
  c.fillStyle = "#e9d3a0";
  c.textAlign = "center";
  let size = px * 0.12;
  const words = b.title.split(" ");
  let lines: string[] = [];
  for (; size > px * 0.05; size *= 0.88) {
    c.font = `600 ${size}px Georgia, serif`;
    lines = [""];
    for (const w of words) {
      const next = `${lines.at(-1)} ${w}`.trim();
      if (c.measureText(next).width > px * 0.74 && lines.at(-1)) lines.push(w);
      else lines[lines.length - 1] = next;
    }
    if (lines.length <= 5 && lines.every((l) => c.measureText(l).width < px * 0.76)) break;
  }
  lines.slice(0, 6).forEach((l, i, all) => c.fillText(l, px / 2, px * 0.46 + (i - (all.length - 1) / 2) * size * 1.18));
  c.font = `400 ${px * 0.055}px Georgia, serif`;
  c.fillText((b.authors[0] ?? "").slice(0, 28), px / 2, px * 0.85);
}

export class Atlas {
  readonly texture: THREE.DataTexture;
  readonly grid: number;
  readonly hues: number[];
  private tile: HTMLCanvasElement;
  private pen: CanvasRenderingContext2D;
  private from: THREE.CanvasTexture;
  private px: number;
  private stale = false;
  private flushed = 0;
  private gone = false;

  constructor(private renderer: THREE.WebGLRenderer, private books: readonly Book[], size: number) {
    this.grid = Math.ceil(Math.sqrt(Math.max(1, books.length)));
    this.px = Math.min(400, Math.floor(Math.min(size, renderer.capabilities.maxTextureSize) / this.grid));
    this.tile = document.createElement("canvas");
    this.tile.width = this.tile.height = this.px;
    this.pen = this.tile.getContext("2d", { willReadFrequently: true })!;
    this.from = new THREE.CanvasTexture(this.tile);
    this.from.colorSpace = THREE.SRGBColorSpace;
    this.from.generateMipmaps = false;
    const side = this.grid * this.px, t = new THREE.DataTexture(null, side, side, THREE.RGBAFormat);
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    t.generateMipmaps = true;
    t.flipY = true;
    // Made empty: every tile is laid by hand below.
    t.source.dataReady = false;
    t.needsUpdate = true;
    this.texture = t;
    renderer.initTexture(t);
    this.hues = books.map(() => 9);
    books.forEach((b, i) => {
      made(this.pen, b, this.px);
      this.lay(i);
    });
    this.flush(Infinity);
  }

  private lay(i: number) {
    this.texture.generateMipmaps = false;
    this.renderer.copyTextureToTexture(this.from, this.texture, null, new THREE.Vector2((i % this.grid) * this.px, Math.floor(i / this.grid) * this.px));
    this.stale = true;
  }

  /** Whether anything new came in since the last frame; makes the smaller copies of the texture again. */
  flush(now: number): boolean {
    if (!this.stale || now - this.flushed < FLUSH_MS) return false;
    this.flushed = now === Infinity ? 0 : now;
    this.stale = false;
    this.texture.generateMipmaps = true;
    // The first tile once more: three makes the mipmaps as part of a copy.
    const gl = this.renderer.getContext();
    this.renderer.state.bindTexture(gl.TEXTURE_2D, (this.renderer.properties.get(this.texture) as { __webglTexture: WebGLTexture }).__webglTexture);
    gl.generateMipmap(gl.TEXTURE_2D);
    return true;
  }
  get waiting(): boolean {
    return this.stale;
  }

  /** Brings in the real covers in this order. `came` after each, `done` when none is left. */
  async load(order: readonly number[], came: () => void): Promise<void> {
    const left = order.filter((i) => this.books[i]!.cover);
    const one = async () => {
      for (let i = left.shift(); i !== undefined && !this.gone; i = left.shift()) {
        const img = await loadImage(sized(this.books[i]!.cover!, this.px > 256 ? 400 : 256)).catch(() => null);
        if (!img || this.gone) continue;
        fill(this.pen, img, this.px);
        this.lay(i);
        this.hues[i] = this.colorOf();
        came();
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, one));
  }

  /** The colour a cover reads as: its stronger colours count for more. */
  private colorOf(): number {
    const d = this.pen.getImageData(0, 0, this.px, this.px).data, sum = [0, 0, 0];
    let all = 0;
    for (let k = 0; k < d.length; k += 4 * 97) {
      const r = d[k]!, g = d[k + 1]!, b = d[k + 2]!, w = 0.08 + ((Math.max(r, g, b) - Math.min(r, g, b)) / 255) ** 2;
      sum[0]! += r * w;
      sum[1]! += g * w;
      sum[2]! += b * w;
      all += w;
    }
    return hueOf(sum[0]! / all, sum[1]! / all, sum[2]! / all);
  }

  dispose() {
    this.gone = true;
    this.texture.dispose();
    this.from.dispose();
  }
}
