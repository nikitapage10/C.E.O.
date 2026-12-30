import * as THREE from "three";
import { isLite } from "@ceo/engine/web/lite.ts";
import { isPhone } from "@ceo/engine/web/phone.ts";
import type { Patch } from "./scene.ts";

/**
 * Felt, cut and painted in code (#1393): what the puppets and the paper layers of the books' little worlds are made of. A piece is
 * an outline, a colour, light from the upper left and thousands of fibres; it stands padded and thick, never a flat picture.
 */

export type P = readonly [number, number];
type Pen = CanvasRenderingContext2D;
const PX = 440;
export const { sin, cos, PI } = Math;
export const clamp = (v: number) => Math.min(1, Math.max(0, v));
export const ease = (v: number) => { const k = clamp(v); return k * k * (3 - 2 * k); };

/** A closed soft outline through these points. */
export function round(pts: readonly P[], per = 10): P[] {
  const n = pts.length, out: P[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n]!, b = pts[i]!, c = pts[(i + 1) % n]!, d = pts[(i + 2) % n]!;
    for (let k = 0; k < per; k++) {
      const t = k / per, f = (q: 0 | 1) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  return out;
}
/** Corners kept, but every edge a little off true, as scissors leave it. */
export function byHand(pts: readonly P[]): P[] {
  const out: P[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = 7, k = Math.min(0.012, l * 0.03), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    for (let j = 0; j < n; j++) { const t = j / n, w = j ? k * (sin(j * 2.1 + a[0] * 41 + b[1] * 23) * 0.6 + sin(j * 4.7 + a[1] * 31) * 0.4) : 0; out.push([a[0] + (b[0] - a[0]) * t + nx * w, a[1] + (b[1] - a[1]) * t + ny * w]); }
  });
  return out;
}
export const oval = (x: number, y: number, rx: number, ry = rx, wob = 0.03, seed = 1): P[] => Array.from({ length: 40 }, (_, i) => { const a = (i / 40) * PI * 2, k = 1 + wob * sin(a * 3 + seed) + wob * 0.6 * sin(a * 7 + seed * 2); return [x + cos(a) * rx * k, y + sin(a) * ry * k] as const; });

/** How many slices make up a piece's thickness: fewer where each costs more. */
const slices = () => (isPhone() || isLite() ? 3 : 5);

/** Red, green, blue and strength of a color written as #rgb, #rrggbb, #rrggbbaa or rgba(). */
export function parts(color: string): [number, number, number, number] {
  if (!color.startsWith("#")) {
    const [r = 0, g = 0, b = 0, a = 1] = (color.match(/[\d.]+/g) ?? []).map(Number);
    return [r, g, b, a];
  }
  const full = color.length < 6 ? [...color.slice(1)].map((c) => c + c).join("") : color.slice(1), at = (k: number) => parseInt(full.slice(k, k + 2) || "ff", 16);
  return [at(0), at(2), at(4), at(6) / 255];
}

/** A box wide enough for the light in it to fade out before the sheet ends, or the light gets a hard edge. */
export function roomy(box: readonly [number, number, number, number], pieces: readonly { p: readonly P[]; glow?: number }[]): [number, number, number, number] {
  const [l, b, r, t] = box, most = Math.max(r - l, t - b) * 0.4, o: [number, number, number, number] = [l, b, r, t];
  for (const { p, glow } of pieces) {
    if (!glow || !p[0]) continue;
    const [x, y] = p[0];
    o[0] = Math.max(l - most, Math.min(o[0], x - glow));
    o[1] = Math.max(b - most, Math.min(o[1], y - glow));
    o[2] = Math.min(r + most, Math.max(o[2], x + glow));
    o[3] = Math.min(t + most, Math.max(o[3], y + glow));
  }
  return o;
}

/** One sheet of felt to paint on, its pivot at (0, 0). */
export class Sheet {
  readonly x: Pen;
  private n = 1;
  /** How far what is drawn reaches: left, bottom, right, top. */
  private ink: [number, number, number, number] = [9, 9, -9, -9];
  constructor(readonly box: readonly [number, number, number, number], private px = PX) {
    const c = document.createElement("canvas"), [l, b, r, t] = box;
    c.width = Math.ceil((r - l) * px);
    c.height = Math.ceil((t - b) * px);
    this.x = c.getContext("2d")!;
    this.x.setTransform(px, 0, 0, -px, -l * px, t * px);
    this.x.lineCap = this.x.lineJoin = "round";
  }
  private r() {
    this.n = (this.n * 16807) % 2147483647;
    return this.n / 2147483647;
  }
  private inked(l: number, b: number, r: number, t: number, more = 0) {
    const o = this.ink;
    this.ink = [Math.min(o[0], l - more), Math.min(o[1], b - more), Math.max(o[2], r + more), Math.max(o[3], t + more)];
  }
  trace(pts: readonly P[], shut = true) {
    this.x.beginPath();
    for (const [a, b] of pts) this.x.lineTo(a, b);
    if (shut) this.x.closePath();
  }
  /** Lets the foot and the two outer ends melt into the dark, so nothing seems to float. */
  melt(foot: number, side: number, top = 0) {
    const { x } = this, [l, b, r, t] = this.box;
    x.save();
    x.globalCompositeOperation = "destination-out";
    for (const [x0, y0, x1, y1] of [[0, b, 0, b + foot], [l, 0, l + side, 0], [r, 0, r - side, 0], [0, t, 0, t - top]] as const) {
      if (x0 === x1 && y0 === y1) continue;
      const g = x.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, "rgba(0,0,0,1)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.fillRect(l, b, r - l, t - b);
    }
    x.restore();
  }
  /** A piece of felt: a shadow on what is under it, light from the upper left, thousands of fibres, a fuzzy cut edge. `fur` for wool. */
  felt(pts: readonly P[], color: string, o: { fur?: number; stitch?: string; flat?: boolean; shine?: number } = {}) {
    const { x } = this, base = new THREE.Color(color), tone = (k: number, a = 1) => { const c = base.clone().multiplyScalar(k); return `rgba(${[c.r, c.g, c.b].map((v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2))).join()},${a})`; };
    let l = 9, b = 9, r = -9, t = -9;
    for (const [p, q] of pts) { l = Math.min(l, p); r = Math.max(r, p); b = Math.min(b, q); t = Math.max(t, q); }
    const w = r - l, h = t - b;
    // With its fur and its shadow, which is as wide on the canvas however fine the sheet.
    this.inked(l, b, r, t, Math.max(0.03, (o.fur ?? 0) * 1.6, 24 / this.px));
    x.save();
    if (!o.flat) { x.shadowColor = "rgba(8,4,2,.62)"; x.shadowBlur = 13; x.shadowOffsetX = 3; x.shadowOffsetY = 7; }
    this.trace(pts);
    x.fillStyle = tone(1);
    x.fill();
    x.restore();
    x.save();
    this.trace(pts);
    x.clip();
    const g = x.createRadialGradient(l + w * 0.3, t - h * 0.22, 0, l + w * 0.42, t - h * 0.4, Math.max(w, h) * 0.85);
    g.addColorStop(0, tone(1.75, 0.75));
    g.addColorStop(0.45, tone(1.05, 0.3));
    g.addColorStop(1, tone(0.26, 0.85));
    x.fillStyle = g;
    x.fillRect(l, b, w, h);
    const many = Math.min(5200, Math.round(w * h * 30000) + 160);
    for (let i = 0; i < many; i++) {
      const px = l + this.r() * w, py = b + this.r() * h, a = this.r() * PI * 2, k = (o.fur ?? 0.018) * (0.5 + this.r()), lit = this.r();
      x.strokeStyle = lit > 0.5 ? tone(1.9 + lit, 0.17) : tone(0.25 + lit * 0.5, 0.2);
      x.lineWidth = 0.0022 + this.r() * 0.0026;
      x.beginPath();
      x.moveTo(px, py);
      x.quadraticCurveTo(px + cos(a) * k, py + sin(a) * k, px + cos(a + 1.3) * k * 1.5, py + sin(a + 1.3) * k * 1.5);
      x.stroke();
    }
    // The cut edge turns away from the light on one side and catches it on the other.
    x.lineWidth = 0.02;
    x.strokeStyle = tone(0.2, 0.34);
    this.trace(pts);
    x.stroke();
    x.translate(0.006, -0.008);
    x.lineWidth = 0.008;
    x.strokeStyle = tone(2.6, 0.32);
    this.trace(pts);
    x.stroke();
    x.restore();
    const cx = (l + r) / 2, cy = (b + t) / 2;
    pts.forEach(([p, q], i) => {
      const n = pts[(i + 1) % pts.length]!;
      for (let k = 0; k < 3; k++) {
        const u = this.r(), px = p + (n[0] - p) * u, py = q + (n[1] - q) * u, a = Math.atan2(py - cy, px - cx) + (this.r() - 0.5) * 2, d = (o.fur ? o.fur * 0.8 : 0.009) * this.r();
        x.strokeStyle = tone(0.6 + this.r() * 1.3, 0.55);
        x.lineWidth = 0.0024;
        x.beginPath();
        x.moveTo(px, py);
        x.lineTo(px + cos(a) * d, py + sin(a) * d);
        x.stroke();
      }
    });
    if (o.shine) {
      x.save();
      this.trace(pts);
      x.clip();
      x.globalCompositeOperation = "screen";
      const s = x.createLinearGradient(l, t, r, b);
      for (const [at, k] of [[0.12, 0], [0.24, o.shine], [0.32, 0.06], [0.62, 0], [0.7, o.shine * 0.4], [0.78, 0]] as const) s.addColorStop(at, `rgba(255,250,235,${k})`);
      x.fillStyle = s;
      x.fillRect(l, b, w, h);
      x.restore();
    }
    if (o.stitch) this.sew(pts.map(([p, q]) => [p + (cx - p) * 0.09, q + (cy - q) * 0.09] as const), o.stitch);
  }
  /** Thread along a line, each stitch with its own shadow. */
  sew(pts: readonly P[], color: string, shut = true, wide = 0.0055) {
    const { x } = this;
    x.save();
    x.setLineDash([0.017, 0.013]);
    x.lineWidth = wide;
    x.shadowColor = "rgba(0,0,0,.6)";
    x.shadowBlur = 2;
    x.shadowOffsetY = 2;
    x.strokeStyle = color;
    this.trace(pts, shut);
    x.stroke();
    x.restore();
  }
  /** A piece as a scene writes it down. */
  lay(p: Patch) {
    if (p.say) {
      const { x } = this;
      x.save();
      x.translate(p.p[0]![0], p.p[0]![1]);
      x.scale(0.01, -0.01);
      x.font = `600 ${(p.line ?? 0.1) * 100}px "Jost Variable", Jost, sans-serif`;
      x.textAlign = "center";
      x.textBaseline = "middle";
      // Dark words on pale cloth wash out in the scene's light, so they are drawn darker than asked, and all words a little bolder.
      const [r, g, b, a] = parts(p.c), k = r * 0.3 + g * 0.59 + b * 0.11 < 125 ? 0.4 : 1;
      x.fillStyle = x.strokeStyle = `rgba(${Math.round(r * k)},${Math.round(g * k)},${Math.round(b * k)},${a})`;
      x.lineWidth = (p.line ?? 0.1) * 5;
      x.lineJoin = "round";
      const wide = x.measureText(p.say).width * 0.005, [px, py] = p.p[0]!, tall = p.line ?? 0.1;
      this.inked(px - wide, py - tall, px + wide, py + tall, 0.02);
      x.strokeText(p.say, 0, 0);
      x.fillText(p.say, 0, 0);
      x.restore();
    } else if (p.glow) this.glow(p.p[0]![0], p.p[0]![1], p.glow, p.c);
    else if (p.line) this.line(p.p, p.c, p.line);
    else this.felt(p.r === 0 ? byHand(p.p) : round(p.p, p.r ?? 10), p.c, { ...(p.fur !== undefined && { fur: p.fur }), ...(p.shine !== undefined && { shine: p.shine }), ...(p.stitch !== undefined && { stitch: p.stitch }), ...(p.flat && { flat: true }) });
  }
  line(pts: readonly P[], color: string, wide: number) {
    for (const [a, b] of pts) this.inked(a, b, a, b, wide);
    this.x.strokeStyle = color;
    this.x.lineWidth = wide;
    this.trace(pts, false);
    this.x.stroke();
  }
  /** A button, with the light in it. */
  button(px: number, py: number, r: number, color = "#0b0708") {
    this.felt(oval(px, py, r, r, 0), color, { shine: 0.5 });
    this.x.fillStyle = "rgba(255,255,255,.95)";
    this.x.beginPath();
    this.x.arc(px - r * 0.32, py + r * 0.36, r * 0.27, 0, 7);
    this.x.fill();
  }
  glow(px: number, py: number, r: number, color: string) {
    this.inked(px, py, px, py, r);
    const g = this.x.createRadialGradient(px, py, 0, px, py, r);
    const [cr, cg, cb, a] = parts(color), at = (k: number) => `rgba(${cr},${cg},${cb},${(a * k).toFixed(3)})`;
    // As white in the middle as it is strong, then falling off fast, and out to the same color: to black, a dark ring shows round it.
    g.addColorStop(0, `rgba(255,255,255,${Math.min(1, a * 1.3).toFixed(2)})`);
    g.addColorStop(0.2, at(1));
    g.addColorStop(0.45, at(0.42));
    g.addColorStop(0.7, at(0.12));
    g.addColorStop(1, at(0));
    this.x.fillStyle = g;
    this.x.fillRect(px - r, py - r, r * 2, r * 2);
  }
  /** The part of the box with anything on it. Empty cloth costs as much to draw as full, several slices deep. */
  used(): [number, number, number, number] {
    const [l, b, r, t] = this.box, i = this.ink;
    return i[0] >= i[2] ? [l, b, r, t] : [Math.max(l, i[0]), Math.max(b, i[1]), Math.min(r, i[2]), Math.min(t, i[3])];
  }
  /** The piece itself: padded, so light rolls over its edge, and `thick` through, its sides darker than its face. `snug` leaves out the empty cloth around it. */
  mesh(at: number, light: FeltLight, thick = 0.03, snug = false): FeltMesh {
    const [bl, bb, br, bt] = this.box, [l, b, r, t] = snug ? this.used() : this.box, map = new THREE.CanvasTexture(this.x.canvas), geo = new THREE.PlaneGeometry(r - l, t - b).translate((l + r) / 2, (b + t) / 2, 0), uv = geo.getAttribute("uv"), n = !thick ? 1 : thick < 0.01 ? 2 : slices();
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (l + uv.getX(i) * (r - l) - bl) / (br - bl), (b + uv.getY(i) * (t - b) - bb) / (bt - bb));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const off = (9 * this.px) / PX, lod = Math.max(0, 3.6 + Math.log2(this.px / PX)).toFixed(2);
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, light);
      s.fragmentShader = `uniform vec3 uFrom, uGlow;\n${s.fragmentShader}`.replace("#include <color_fragment>", `
        // How far in from the cut edge this is, from a small blurred copy of the piece: that is how high the padding stands.
        vec2 e = ${off.toFixed(2)} / vec2(textureSize(map, 0)); float hx = textureLod(map, vMapUv + vec2(e.x, 0.), ${lod}).a - textureLod(map, vMapUv - vec2(e.x, 0.), ${lod}).a, hy = textureLod(map, vMapUv + vec2(0., e.y), ${lod}).a - textureLod(map, vMapUv - vec2(0., e.y), ${lod}).a;
        vec3 nn = normalize(vec3(-hx * 1.5, -hy * 1.5, .62)); float key = dot(nn, normalize(uFrom)), rim = pow(1. - nn.z, 1.6);
        diffuseColor.rgb *= .50 + .66 * smoothstep(-.1, .95, key); diffuseColor.rgb += uGlow * rim * max(0., dot(nn.xy, vec2(.35, .8)) + .35) * .55;
        #include <color_fragment>`);
    };
    mat.customProgramCacheKey = () => `felt${this.px}`;
    const m = new THREE.InstancedMesh(geo, mat, n), at4 = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      m.setMatrixAt(i, at4.makeTranslation(0, 0, (i - n + 1) * (thick / Math.max(1, n - 1))));
      m.setColorAt(i, c.setScalar(i === n - 1 ? 1 : 0.3 + 0.07 * i));
    }
    m.renderOrder = 5 + at / 100;
    m.userData.at = at;
    m.position.z = at * 0.013;
    m.frustumCulled = false;
    return m;
  }
}
/** Where the light on the felt comes from, and the colour the scene throws on its edges. */
export interface FeltLight { uFrom: { value: THREE.Vector3 }; uGlow: { value: THREE.Color } }
export type FeltMesh = THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
