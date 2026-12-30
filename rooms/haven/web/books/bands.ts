import * as THREE from "three";
import type { Book } from "@ceo/desk/library.ts";
import { isLite } from "@ceo/engine/web/lite.ts";
import { BOARD, DEEP, FOOT, PITCH, POST, type Case } from "./case.ts";
import { elementOf } from "./element.ts";
import { faceOf, facesReady } from "./faces.ts";
import { fit, tintOf } from "./spines.ts";

/**
 * The living parts of the case (#1393): bands of fine gold light that flow along every shelf, up the posts and over the top;
 * each series' name set into the shelf under it, in its own lettering and colour; and nanites, thousands of grains that
 * stream along with the light and gather round the book he is on (Nikita, 2026-12-30). One draw for the bands, one for the nanites.
 */

const PLATE_W = 4096, PLATE_H = 80;

/** What every shelf says, a line of the picture for each, from the top. Its red is the letters, its green where a plate is. */
function plates(c: Case, books: readonly Book[]): HTMLCanvasElement {
  const el = document.createElement("canvas"), x = el.getContext("2d")!, px = PLATE_W / c.width;
  el.width = PLATE_W;
  el.height = PLATE_H * c.rows;
  x.fillRect(0, 0, el.width, el.height);
  x.globalCompositeOperation = "lighter";
  x.textBaseline = "middle";
  c.blocks.forEach((b, i) => {
    // A lone book says its name on its cover.
    if (!b.name || b.count < 2) return;
    const next = c.blocks[i + 1], prev = c.blocks[i - 1], edge = c.width / 2, book = books[b.id]!;
    // It may run a little into the gap on either side.
    const from = Math.max(-edge + 0.01, b.from - (prev?.row === b.row ? (b.from - prev.to) * 0.4 : 0.02)), to = Math.min(edge - 0.01, b.to + (next?.row === b.row ? (next.from - b.to) * 0.4 : 0.02));
    const x0 = (from + edge) * px, x1 = (to + edge) * px, y = PLATE_H * (b.row + 0.5), room = x1 - x0 - 36, count = `${b.count}`;
    const g = x.createLinearGradient(x0, 0, x1, 0);
    for (const [k, a] of [[0, 0], [0.06, 1], [0.94, 1], [1, 0]] as const) g.addColorStop(k, `rgba(0,255,0,${a})`);
    x.fillStyle = g;
    x.fillRect(x0, PLATE_H * b.row + 4, x1 - x0, PLATE_H - 8);
    x.fillStyle = "#f00";
    x.textAlign = "center";
    const face = `400 PX "${faceOf(book, elementOf(book))}", Georgia, serif`, wide = room > 420, t = fit(x, b.name, face, 52, wide ? room - 90 : room, 1), two = t.px < 30 ? fit(x, b.name, face, 33, room, 2) : t;
    const mid = (x0 + x1) / 2 - (wide ? 28 : 0), long = Math.max(...two.out.map((l) => x.measureText(l).width));
    two.out.forEach((l, k) => x.fillText(l, mid, y + 2 + (k - (two.out.length - 1) / 2) * two.px * 1.02));
    if (wide) {
      x.font = '600 32px "Jost Variable", Jost, sans-serif';
      x.textAlign = "left";
      x.fillStyle = "rgba(255,0,0,.62)";
      x.fillText(count, mid + long / 2 + 26, y + 3);
    }
  });
  return el;
}

/** The light each stretch of shelf sheds, in the colour of what stands there: a line for each shelf, from the foot up. */
export function tintsOf(c: Case, books: readonly Book[]): THREE.DataTexture {
  const n = 512, d = new Uint8Array(n * c.rows * 4), col = new THREE.Color();
  const at = (x: number) => ((x + c.width / 2) / c.width) * n;
  for (const b of c.blocks) {
    const book = books[b.id]!, y = c.rows - 1 - b.row;
    col.set(b.tint ?? tintOf(book));
    for (let i = Math.max(0, Math.floor(at(b.from))); i < Math.min(n, at(b.to)); i++) d.set([col.r * 255, col.g * 255, col.b * 255, b.name && b.count > 1 ? 255 : 70], (y * n + i) * 4);
  }
  // Softened along the shelf, so one series' light runs a little into the next.
  const s = d.slice(), R = 5;
  for (let y = 0; y < c.rows; y++) for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    let sum = 0;
    for (let r = -R; r <= R; r++) sum += d[(y * n + Math.min(n - 1, Math.max(0, i + r))) * 4 + k]!;
    s[(y * n + i) * 4 + k] = sum / (R * 2 + 1);
  }
  const t = new THREE.DataTexture(s, n, c.rows, THREE.RGBAFormat);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export interface Bands {
  group: THREE.Group;
  tints: THREE.Texture;
  /** `at` is the middle of the book he is on, in the case's own measure, `size` half of it, and `near` how close he is. */
  step(t: number, lit: number, at: THREE.Vector3, size: { w: number; h: number }, near: number, px: number): void;
  dispose(): void;
}

const FLOW = /* glsl */ `
  float grain(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  // Fine lines that run along x, part and meet again. y goes from -1 to 1 across the band.
  float lines(vec2 p, float seed, float open, float t, float thin) {
    float sum = 0.;
    for (int i = 0; i < 6; i++) {
      float k = float(i), side = k < 2.5 ? 1. : -1., z = mod(k, 3.);
      float swell = sin(p.x * (2.1 + z * .9) + seed * 7. + k * 1.7 + t * (.16 + z * .05)) * .6 + sin(p.x * (5.3 - z) - t * .23 + k * 2.4 + seed) * .4;
      float y = mix(side * (.80 + z * .075) + swell * .035, swell * (.62 - z * .09) + side * z * .1, open);
      float gap = abs(p.y - y), run = p.x * (.75 + .2 * z) * side - t * (.30 + .11 * z) + k * .37 + seed;
      // Light travels down each of them.
      float beat = pow(.5 + .5 * sin(run * 6.2832 * .55), 14.);
      sum += (.20 + 1.5 * beat) * exp(-gap * gap / (thin * thin)) + .05 * beat * exp(-gap * gap / (.05));
    }
    return sum;
  }`;

export function buildBands(c: Case, books: readonly Book[]): Bands {
  const group = new THREE.Group(), w = c.width, zf = DEEP / 2, top = FOOT + c.rows * PITCH, W = w + POST * 2;
  /* ── the bands ── */
  const pos: number[] = [], at: number[] = [], text: number[] = [], kind: number[] = [], index: number[] = [];
  // A flat strip from a to b, `tall` across. `line` is its shelf, or -1 where it has no words.
  const strip = (x0: number, y0: number, x1: number, y1: number, z: number, line: number, seed: number, up = false) => {
    const n = pos.length / 3, long = up ? y1 - y0 : x1 - x0;
    for (const [px, py, u, v] of [[x0, y0, 0, 0], [x1, y0, 1, 0], [x1, y1, 1, 1], [x0, y1, 0, 1]] as const) {
      pos.push(px, py, z);
      at.push(up ? v * long : u * long, up ? u * 2 - 1 : v * 2 - 1);
      text.push(u, line < 0 ? -9 : 1 - (line + 1 - v) / c.rows);
      kind.push(seed, (up ? x1 - x0 : y1 - y0) / 2);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (let r = 0; r < c.rows; r++) strip(-w / 2, FOOT + (c.rows - 1 - r) * PITCH, w / 2, FOOT + (c.rows - 1 - r) * PITCH + BOARD, zf + 0.0015, r, r * 1.31);
  strip(-W / 2, top - 0.004, W / 2, top + 0.075, zf + 0.012, -1, 9.2);
  strip(-W / 2, 0.03, W / 2, FOOT - 0.012, zf - 0.018, -1, 5.7);
  for (const s of [-1, 1]) strip(s < 0 ? -W / 2 : w / 2, 0.02, s < 0 ? -w / 2 : W / 2, top, zf + 0.002, -1, 3 + s, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aAt", new THREE.Float32BufferAttribute(at, 2));
  g.setAttribute("aText", new THREE.Float32BufferAttribute(text, 2));
  g.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 2));
  g.setIndex(index);
  const words = new THREE.CanvasTexture(plates(c, books)), tints = tintsOf(c, books);
  words.anisotropy = 8;
  words.minFilter = THREE.LinearMipmapLinearFilter;
  void facesReady().then(() => {
    words.image = plates(c, books);
    words.needsUpdate = true;
  });
  const u = { uT: { value: 0 }, uLit: { value: 1 }, uWords: { value: words }, uTints: { value: tints }, uAt: { value: new THREE.Vector3() }, uHalf: { value: new THREE.Vector2(0.08, 0.12) }, uNear: { value: 0 }, uPx: { value: 1 }, uW: { value: w }, uRows: { value: c.rows } };
  const bands = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: u,
    vertexShader: "attribute vec2 aAt, aText, aKind; varying vec2 vAt, vText, vKind; varying vec3 vP; void main() { vAt = aAt; vText = aText; vKind = aKind; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `${FLOW}
      uniform float uT, uLit, uNear, uRows; uniform sampler2D uWords, uTints; uniform vec3 uAt; varying vec2 vAt, vText, vKind; varying vec3 vP;
      void main() {
        bool said = vText.y > -1.;
        vec2 w = said ? texture2D(uWords, vText).rg : vec2(0.);
        vec4 tint = said ? texture2D(uTints, vec2(vText.x, (floor(vText.y * uRows) + .5) / uRows)) : vec4(1., .74, .42, 0.);
        float across = fwidth(vAt.y), close = exp(-dot(vP.xy - uAt.xy, vP.xy - uAt.xy) / .05) * uNear;
        float thin = max(.028, across * .8), l = lines(vAt, vKind.x, 1. - w.g, uT, thin) * min(1., .03 / thin + .25);
        // Black steel, brushed along its length.
        vec3 col = vec3(.011, .011, .013) * (.8 + .4 * grain(vec2(floor(vAt.y * 40.), floor(vAt.x * 6.)))) * (1.25 - abs(vAt.y));
        vec3 gold = mix(vec3(1., .47, .10), vec3(1., .64, .24), .5 + .5 * sin(vAt.x * 3. + uT * .2));
        vec3 own = tint.rgb / max(.25, max(tint.r, max(tint.g, tint.b)));
        col += mix(gold, own * 1.1 + .12, w.g * .75) * l * (.50 + .9 * close);
        col += own * w.g * (.045 + .05 * close) * (1. - vAt.y * vAt.y);
        col += mix(vec3(1., .93, .80), own + .35, .22) * w.r * (1.05 + .7 * close);
        gl_FragColor = vec4(col * mix(.25, 1., uLit), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  /* ── the nanites ── */
  const n = isLite() ? 1600 : Math.min(innerWidth, innerHeight) < 600 ? 4200 : 8000, seeds = new Float32Array(n * 4), home = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = (k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1, lane = Math.floor(r(1) * (c.rows + 3));
    seeds.set([r(2), r(3), r(4), r(5)], i * 4);
    // Which way it flows: along a shelf's lip, over the top, or up a post.
    home.set(lane < c.rows ? [0, FOOT + lane * PITCH + BOARD, 0] : lane === c.rows ? [0, top + 0.08, 1] : [lane === c.rows + 1 ? -W / 2 + POST / 2 : W / 2 - POST / 2, 0, 2], i * 3);
  }
  const p = new THREE.BufferGeometry();
  p.setAttribute("position", new THREE.BufferAttribute(home, 3));
  p.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
  const grains = new THREE.Points(p, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uT, uNear, uPx, uW, uRows; uniform vec3 uAt; uniform vec2 uHalf; uniform sampler2D uTints; attribute vec4 aSeed; varying float vK; varying vec3 vCol;
      // A way round the book, from 0 to 1, a little off its edges.
      vec2 round_(float k, vec2 h) { float a = k * 6.2832; vec2 d = vec2(cos(a), sin(a)); return d / max(abs(d.x) / h.x, abs(d.y) / h.y) * (.94 + .06 * sin(a * 4.)); }
      void main() {
        float s = aSeed.x, go = (.018 + .035 * aSeed.y) * (aSeed.z < .5 ? 1. : -1.);
        vec3 at; float along;
        if (position.z < 1.5) {
          along = fract(s + uT * go / uW * 2.); float x = (along - .5) * uW;
          float swell = position.z > .5 ? .05 : .010;
          at = vec3(x, position.y + swell * (.45 + sin(x * 5. + uT * .4 + aSeed.w * 1.2) * .5 + (aSeed.y - .5) * .8), ${(zf + 0.008).toFixed(4)} + .016 * sin(x * 9. - uT * .7 + aSeed.w * 6.));
        } else {
          along = fract(s + uT * abs(go) * .5); at = vec3(position.x + .012 * sin(along * 26. + uT * .5 + aSeed.w * 2.), along * ${top.toFixed(3)}, ${(zf + 0.008).toFixed(4)} + .012 * cos(along * 21. + aSeed.w * 6.));
        }
        // Those that pass near the chosen book are drawn off their way, and circle it.
        vec2 far = at.xy - uAt.xy; float reach = .20 + .42 * aSeed.w, pull = uNear * smoothstep(reach, reach * .35, length(far) * .55);
        float turn = fract(s * 7.3 + uT * (.045 + .05 * aSeed.y)); vec2 r = round_(turn, uHalf + .006 + .045 * aSeed.w * aSeed.w * aSeed.w);
        vec3 by = vec3(uAt.xy + r, uAt.z + .02 * sin(turn * 25. + uT + aSeed.z * 6.));
        float bow = sin(pull * 3.1416); at = mix(at, by, pull) + vec3(0., 0., bow * .05);
        vK = (.35 + .65 * pow(.5 + .5 * sin(uT * (1. + 2. * aSeed.z) + aSeed.w * 40.), 3.)) * smoothstep(0., .03, along) * smoothstep(1., .97, along);
        float row = floor((at.y - ${FOOT.toFixed(3)}) / ${PITCH.toFixed(3)}); vec4 tint = texture2D(uTints, vec2(at.x / uW + .5, (row + .5) / uRows));
        vCol = mix(vec3(1., .60, .20), tint.rgb / max(.3, max(tint.r, max(tint.g, tint.b))) + .15, tint.a * .55 * (1. - pull)); if (aSeed.z > .86) vCol = vec3(1., .97, .9);
        vec4 e = modelViewMatrix * vec4(at, 1.); gl_Position = projectionMatrix * e; gl_PointSize = clamp(uPx * (.0016 + .0026 * aSeed.y * aSeed.y * aSeed.y) / -e.z, 1., 9.);
        vK *= min(1., uPx * .0026 / -e.z) * (.8 + 1.1 * pull);
      }`,
    fragmentShader: `uniform float uLit; varying float vK; varying vec3 vCol; void main() { float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vCol * vK * 1.25 * smoothstep(1., .25, d) * uLit, 1.);\n#include <colorspace_fragment>\n}`,
  }));
  grains.frustumCulled = false;
  group.add(bands, grains);
  return {
    group,
    tints,
    step(t, lit, to, size, near, px) {
      u.uT.value = t;
      u.uLit.value = lit;
      u.uAt.value.copy(to);
      u.uHalf.value.set(size.w, size.h);
      u.uNear.value = near;
      u.uPx.value = px;
    },
    dispose() {
      g.dispose();
      p.dispose();
      words.dispose();
      tints.dispose();
      bands.material.dispose();
      grains.material.dispose();
    },
  };
}
