import * as THREE from "three";
import type { Floor } from "./data.ts";
import { FLOOR_PAINT } from "./style.ts";

/**
 * The finish on the Haven's house (Nikita, 2026-12-23: "more high fidelity and nicer in there" and lighter to run):
 *
 *   mergeStill   everything that never moves, joined into one mesh a material: hundreds of draw calls down to a few
 *                dozen. The kits keep building from unit boxes and cylinders; as each piece is joined it gets softly
 *                rounded edges at its real size, so a cabinet or a sofa catches the light along its edges.
 *   surfaces     small tiling textures drawn here (wood grain, marble veins, cloth), laid on in real units.
 *   floorLook    one tiling floor a finish, sharp however close the camera comes.
 *   roomLight    soft panels of light for steel, stone and glass to reflect.
 *
 * No photographs: every texture is drawn on a canvas when the house is built (Safari gets the same drawings as files, below).
 */

/*
 * Every material works out every point light for every pixel, though most lamps are off or out of reach of it. Skip the
 * ones that give that pixel nothing: the same picture, for much less work. (A shader three writes differently one day is
 * simply left as it is; finish.test.ts says so.)
 */
const DARK = "RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );";
/** three's light loop, with a point light that doesn't reach a pixel left out of it. */
export function skipDarkLights(chunk: string): string {
  if (chunk.includes("if ( directLight.visible ) RE_Direct")) return chunk;
  const from = chunk.indexOf("getPointLightInfo("), at = chunk.indexOf(DARK, from);
  return from < 0 || at < 0 ? chunk : `${chunk.slice(0, at)}if ( directLight.visible ) ${chunk.slice(at)}`;
}
THREE.ShaderChunk.lights_fragment_begin = skipDarkLights(THREE.ShaderChunk.lights_fragment_begin);

/** Marks a piece mergeStill must leave alone, because something moves or hides it later. */
export function live<T extends THREE.Object3D>(o: T): T {
  o.userData.live = true;
  return o;
}

/* ── joining ── */

class Bucket {
  p: number[] = [];
  n: number[] = [];
  uv: number[] = [];
  i: number[] = [];
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    this.p.push(x, y, z);
    this.n.push(nx, ny, nz);
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  }
  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setIndex(this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    return g;
  }
}

/** A box's six faces: the axis it looks along, its sign, then the axes and signs its picture's u and v run along. */
const FACES = [
  [0, 1, 2, -1, 1, 1],
  [0, -1, 2, 1, 1, 1],
  [1, 1, 0, 1, 2, -1],
  [1, -1, 0, 1, 2, 1],
  [2, 1, 0, 1, 1, 1],
  [2, -1, 0, -1, 1, 1],
] as const;

type Put = (p: [number, number, number], n: [number, number, number], u: number, v: number) => number;

/**
 * A box of real size with its edges rounded by `r`, each face a grid of `steps` rings round a flat middle. The normals
 * turn with the rounding, so one ring already reads as a soft edge.
 */
function roundBox(size: readonly [number, number, number], r: number, steps: number, world: boolean, put: Put, idx: number[]) {
  const half = size.map((s) => s / 2);
  const inner = half.map((h) => h - r);
  // Where the grid's lines stand across a face: the ring angles (45° at the face's edge) out to in, then back out.
  const ring: number[] = [];
  for (let k = 0; k < (r > 0 ? steps : 0); k++) ring.push(Math.tan((Math.PI / 4) * (1 - k / steps)));
  const long = size[0] >= size[2] ? 0 : 2;
  for (const [ax, s, ua, us, va, vs] of FACES) {
    const cols: [number, number][] = [...ring.map((t): [number, number] => [-1, t]), [-1, 0], [1, 0], ...[...ring].reverse().map((t): [number, number] => [1, t])];
    const at: number[][] = [];
    for (const [sv, tv] of cols) {
      const row: number[] = [];
      for (const [su, tu] of cols) {
        const n: [number, number, number] = [0, 0, 0];
        n[ax] = s;
        n[ua] = su * us * tu;
        n[va] = sv * vs * tv;
        const l = Math.hypot(n[0], n[1], n[2]);
        n[0] /= l;
        n[1] /= l;
        n[2] /= l;
        const p: [number, number, number] = [0, 0, 0];
        p[ax] = s * inner[ax]! + n[ax]! * r;
        p[ua] = su * us * inner[ua]! + n[ua]! * r;
        p[va] = sv * vs * inner[va]! + n[va]! * r;
        // In real units the grain runs along the piece's long side; otherwise the picture fills the face.
        const turn = world && ax === 1 && long === 2;
        const u = world ? p[turn ? va : ua]! : (p[ua]! * us) / size[ua]! + 0.5;
        const v = world ? p[turn ? ua : va]! : (p[va]! * vs) / size[va]! + 0.5;
        row.push(put(p, n, u, v));
      }
      at.push(row);
    }
    for (let j = 0; j + 1 < cols.length; j++)
      for (let i = 0; i + 1 < cols.length; i++) {
        const a = at[j]![i]!, b = at[j]![i + 1]!, c = at[j + 1]![i + 1]!, d = at[j + 1]![i]!;
        idx.push(a, b, c, a, c, d);
      }
  }
}

/** A cylinder standing on Y, its rims rounded by `b`: fewer sides for a thin rod, more for a table top. */
function roundCylinder(r: number, h: number, b: number, put: Put, idx: number[]) {
  const n = r < 0.02 ? 10 : r < 0.06 ? 18 : 40;
  const k = Math.SQRT1_2;
  // [radius, height, outward, upward], from the top's middle over the rim, down the side and under.
  const half: [number, number, number, number][] = b > 0 ? [[r - b, h / 2, 0, 1], [r - b * (1 - k), h / 2 - b * (1 - k), k, k], [r, h / 2 - b, 1, 0]] : [];
  const profile = b > 0 ? [half, half.map(([x, y, o, u]): [number, number, number, number] => [x, -y, o, -u]).reverse()].flat() : null;
  const rows: [number, number, number, number][][] = profile ? [profile] : [[[r, h / 2, 1, 0], [r, -h / 2, 1, 0]]];
  for (const strip of rows) {
    const ids = strip.map(([x, y, o, up]) => Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
      return put([x * s, y, x * c], [o * s, up, o * c], i / n, y / h + 0.5);
    }));
    for (let j = 0; j + 1 < ids.length; j++)
      for (let i = 0; i < n; i++) idx.push(ids[j]![i]!, ids[j + 1]![i]!, ids[j + 1]![i + 1]!, ids[j]![i]!, ids[j + 1]![i + 1]!, ids[j]![i + 1]!);
  }
  for (const s of [1, -1]) {
    const mid = put([0, (s * h) / 2, 0], [0, s, 0], 0.5, 0.5);
    const rim = Array.from({ length: n + 1 }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return put([(r - b) * Math.sin(a), (s * h) / 2, (r - b) * Math.cos(a)], [0, s, 0], 0.5 + Math.sin(a) / 2, 0.5 + Math.cos(a) / 2);
    });
    for (let i = 0; i < n; i++) idx.push(mid, rim[s > 0 ? i : i + 1]!, rim[s > 0 ? i + 1 : i]!);
  }
}

export interface Still {
  group: THREE.Group;
  dispose(): void;
}

/**
 * Join a group's still pieces, one mesh a material, taking them out of it. What is marked `live` (with everything under
 * it) stays where it was. A material's `userData` says how its pieces are cut: `soft` (a radius: cloth and cushions),
 * `world` (its texture is in real units), `sharp` (no rounding), and `shade: false` (casts no shadow).
 */
export function mergeStill(root: THREE.Object3D): Still {
  root.updateMatrixWorld(true);
  const home = root.matrixWorld.clone().invert();
  const by = new Map<THREE.Material, Bucket>();
  const gone: THREE.Mesh[] = [];
  const M = new THREE.Matrix4(), N = new THREE.Matrix3();
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), q = new THREE.Vector3(), m = new THREE.Vector3();
  const visit = (o: THREE.Object3D) => {
    if (o.userData.live) return;
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) {
      const mat = o.material as THREE.Material;
      const out = by.get(mat) ?? new Bucket();
      by.set(mat, out);
      gone.push(o);
      M.multiplyMatrices(home, o.matrixWorld);
      const geo = o.geometry as THREE.BufferGeometry;
      const shape = geo.userData.shape as "box" | "cylinder" | undefined;
      if (shape) {
        // The unit shape's scale becomes the piece's real size, so the rounding is even all the way round it.
        M.extractBasis(X, Y, Z);
        const size: [number, number, number] = [X.length(), Y.length(), Z.length()];
        X.normalize();
        Y.normalize();
        Z.normalize();
        const put: Put = (p, n, u, v) => {
          q.setFromMatrixPosition(M).addScaledVector(X, p[0]).addScaledVector(Y, p[1]).addScaledVector(Z, p[2]);
          m.set(0, 0, 0).addScaledVector(X, n[0]).addScaledVector(Y, n[1]).addScaledVector(Z, n[2]);
          return out.vert(q.x, q.y, q.z, m.x, m.y, m.z, u, v);
        };
        const thin = Math.min(...size), soft = mat.userData.soft as number | undefined;
        if (shape === "box") {
          const r = mat.userData.sharp || thin < 0.01 ? 0 : Math.min(soft ?? 0.009, thin * (soft ? 0.42 : 0.24));
          roundBox(size, r, soft && r > 0.015 ? 2 : 1, !!mat.userData.world, put, out.i);
        } else roundCylinder(size[0] / 2, size[1], mat.userData.sharp || thin < 0.01 ? 0 : Math.min(soft ?? 0.007, thin * 0.2), put, out.i);
      } else {
        N.getNormalMatrix(M);
        const p = geo.attributes.position!, n = geo.attributes.normal, uv = geo.attributes.uv;
        const from = out.p.length / 3;
        for (let i = 0; i < p.count; i++) {
          q.fromBufferAttribute(p, i).applyMatrix4(M);
          if (n) m.fromBufferAttribute(n, i).applyMatrix3(N).normalize();
          out.vert(q.x, q.y, q.z, m.x, m.y, m.z, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
        }
        if (geo.index) for (let i = 0; i < geo.index.count; i++) out.i.push(from + geo.index.getX(i));
        else for (let i = 0; i < p.count; i++) out.i.push(from + i);
      }
    }
    for (const c of o.children) visit(c);
  };
  visit(root);
  for (const o of gone) o.removeFromParent();
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  for (const [mat, b] of by) {
    const geo = b.geometry();
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = mat.transparent ? 3 : 1;
    mesh.castShadow = mesh.receiveShadow = !mat.transparent && mat instanceof THREE.MeshStandardMaterial && mat.userData.shade !== false;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }
  return { group, dispose: () => geos.forEach((g) => g.dispose()) };
}

/* ── surfaces ── */

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

function sheet(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, readBack = false): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d", { willReadFrequently: readBack });
  if (c) draw(c);
  return cv;
}

/*
 * Safari hides who is looking by adding faint coloured noise to whatever a page reads back from a canvas, and a texture
 * made from one counts: the wood floor on Nikita's iPhone was sprinkled with green, pink and blue specks (2026-12-23).
 * So there the finely grained sheets come as picture files, drawn once by the very code here (scripts/haven-surfaces.mjs;
 * run it again when a sheet changes). Every other browser still draws them.
 */
const files = new Map<string, HTMLImageElement>();
const appleBrowser = () => typeof navigator !== "undefined" && /Apple/.test(navigator.vendor ?? "");
/** The sheets that come as files, by name, and how each is drawn. */
export const SHEETS: Record<string, () => HTMLCanvasElement> = {
  grain: () => grain(),
  marble: () => marble(),
  cloth: () => cloth(),
  ...Object.fromEntries((["wood", "tile", "rubber", "stone", "carpet"] as const).map((f) => [f, () => floorSheet(f, PX.plain)])),
};
/** The city's sheets, which surroundings.ts draws: their files are fetched with the rest. */
export const CITY_SHEETS = ["asphalt", "walk", "roof", "brick", "panel"] as const;
/** A sheet as it comes on this browser: its picture file where one was fetched, else drawn now. */
export const sheetOf = (name: string, draw: () => HTMLCanvasElement): HTMLCanvasElement | HTMLImageElement => files.get(name) ?? draw();
/** Wait for this before building the house: on Safari it fetches the sheets (one that fails is drawn instead). */
export async function finishReady(apple = appleBrowser()): Promise<void> {
  if (!apple) return;
  await Promise.all(
    [...Object.keys(SHEETS), ...CITY_SHEETS].map(async (name) => {
      if (files.has(name)) return;
      const img = new Image();
      img.src = `/desk/haven-${name}.webp`;
      await img.decode().then(() => files.set(name, img), () => {});
    }),
  );
}

/**
 * A soft see-through sheet (a pool of light, a glow, a shadow), worked out as plain numbers and never on a canvas: Safari's
 * noise there showed as coloured dots on the floor wherever such a sheet lay (Nikita's iPhone, 2026-12-23), because these
 * sheets are added in plain light, where a step of one or two on a dark floor is a step you can see. `alpha` is asked at each
 * pixel's middle, `u` across and `v` down, both 0 to 1; `shade` is the sheet's grey.
 */
export function softSheet(w: number, h: number, alpha: (u: number, v: number) => number, shade = 255): THREE.DataTexture {
  const d = new Uint8Array(w * h * 4);
  for (let j = 0, k = 0; j < h; j++)
    for (let i = 0; i < w; i++, k += 4) {
      d[k] = d[k + 1] = d[k + 2] = shade;
      d[k + 3] = Math.round(255 * Math.max(0, Math.min(1, alpha((i + 0.5) / w, (j + 0.5) / h))));
    }
  const t = new THREE.DataTexture(d, w, h);
  // As a canvas would be laid: its first row at the top, smooth near and far.
  t.flipY = true;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
/** A gradient's value at `t`: `stops` are [where, how much], in order, as a canvas gradient takes them. */
export function ramp(stops: readonly (readonly [number, number])[], t: number): number {
  let [a, va] = stops[0]!;
  if (t <= a) return va;
  for (const [b, vb] of stops) {
    if (t < b) return va + ((vb - va) * (t - a)) / (b - a);
    [a, va] = [b, vb];
  }
  return va;
}
/** A round pool, brightest in the middle, `stops` from the middle out to the edge. */
export const softDisc = (px: number, stops: readonly (readonly [number, number])[]) => softSheet(px, px, (u, v) => ramp(stops, Math.hypot(u - 0.5, v - 0.5) * 2));

/** A tiling texture whose picture covers `w` by `h` of the house's units. */
function tiling(cv: HTMLCanvasElement | HTMLImageElement, w: number, h: number, colour: boolean, plain: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / w, 1 / h);
  t.anisotropy = plain ? 2 : 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Draws `f` at its place and wherever it runs off an edge, so the sheet tiles without a seam. */
function wrap(c: CanvasRenderingContext2D, w: number, h: number, f: () => void) {
  for (const dx of [0, -w, w])
    for (const dy of [0, -h, h]) {
      c.save();
      c.translate(dx, dy);
      f();
      c.restore();
    }
}

/** Woven cloth: over-and-under threads, as height. */
const cloth = () =>
  sheet(128, 128, (c) => {
    c.fillStyle = "#808080";
    c.fillRect(0, 0, 128, 128);
    const rnd = rand(5);
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        const over = (x + y) % 2 === 0, v = Math.round((over ? 168 : 92) + rnd() * 40 - 20);
        c.fillStyle = `rgb(${v},${v},${v})`;
        if (over) c.fillRect(x * 4, y * 4 + 0.5, 4, 3);
        else c.fillRect(x * 4 + 0.5, y * 4, 3, 4);
      }
  });

/** Wood grain: long soft streaks, near white, so the material keeps its own colour. */
const grain = () =>
  sheet(512, 128, (c) => {
    c.fillStyle = "#e6e2dd";
    c.fillRect(0, 0, 512, 128);
    const rnd = rand(9);
    for (let i = 0; i < 150; i++) {
      const y = rnd() * 128, x = rnd() * 512, l = 120 + rnd() * 380, bend = (rnd() - 0.5) * 7;
      c.strokeStyle = rnd() < 0.62 ? `rgba(70,42,20,${0.05 + rnd() * 0.16})` : `rgba(255,246,232,${0.06 + rnd() * 0.16})`;
      c.lineWidth = 0.6 + rnd() * 2;
      wrap(c, 512, 128, () => {
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x + l * 0.3, y + bend, x + l * 0.7, y - bend, x + l, y);
        c.stroke();
      });
    }
  });

/** Marble: soft grey clouds and a few fine veins, on white. */
const marble = () =>
  sheet(512, 512, (c) => {
    c.fillStyle = "#ffffff";
    c.fillRect(0, 0, 512, 512);
    const rnd = rand(21);
    for (let i = 0; i < 16; i++) {
      const x = rnd() * 512, y = rnd() * 512, r = 50 + rnd() * 110;
      const g = c.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, "rgba(140,144,152,.12)");
      g.addColorStop(1, "rgba(140,144,152,0)");
      wrap(c, 512, 512, () => {
        c.translate(x, y);
        c.fillStyle = g;
        c.fillRect(-r, -r, r * 2, r * 2);
      });
    }
    for (let i = 0; i < 9; i++) {
      const pts: [number, number][] = [[rnd() * 512, rnd() * 512]];
      let a = 0.5 + rnd() * 0.6;
      for (let k = 0; k < 14; k++) {
        a += (rnd() - 0.5) * 0.9;
        const [x, y] = pts[pts.length - 1]!;
        pts.push([x + Math.cos(a) * 26, y + Math.sin(a) * 26]);
      }
      const strong = i < 3;
      wrap(c, 512, 512, () => {
        for (const [w, o] of strong ? [[5, 0.07], [1.6, 0.26]] as const : [[1, 0.17]] as const) {
          c.strokeStyle = `rgba(96,100,110,${o})`;
          c.lineWidth = w;
          c.beginPath();
          pts.forEach(([x, y], k) => (k ? c.lineTo(x, y) : c.moveTo(x, y)));
          c.stroke();
        }
      });
    }
  });

export interface Surfaces {
  wood(m: THREE.MeshStandardMaterial): void;
  stone(m: THREE.MeshStandardMaterial): void;
  /** Cloth, rounded by `soft`. */
  cloth(m: THREE.MeshStandardMaterial, soft: number, bump?: number): void;
  dispose(): void;
}

/** The surfaces the house's own materials wear. `plain`: no relief (a phone, where it is too fine to see and costs a frame). */
export function surfaces(plain = false): Surfaces {
  const w = tiling(sheetOf("grain", grain), 1.4, 0.35, true, plain), s = tiling(sheetOf("marble", marble), 1.3, 1.3, true, plain), k = tiling(sheetOf("cloth", cloth), 0.17, 0.17, false, plain);
  return {
    wood: (m) => {
      m.map = w;
      if (!plain) m.bumpMap = w;
      m.bumpScale = 0.5;
      m.userData.world = true;
    },
    stone: (m) => {
      m.map = s;
      m.userData.world = true;
    },
    cloth: (m, soft, bump = 1.2) => {
      if (!plain) m.bumpMap = k;
      m.bumpScale = bump;
      m.userData.world = true;
      m.userData.soft = soft;
    },
    dispose: () => [w, s, k].forEach((t) => t.dispose()),
  };
}

/* ── floors ── */

/** Pixels to a plan unit: a phone never shows a floor larger than half of a desktop's. */
const PX = { full: 4, plain: 2 };

/** Each finish as one tile that repeats: its size in plan units, how it is drawn, how much it shines and how deep it is. */
const FLOORS: Record<(typeof FLOOR_PAINT)[Floor]["grain"], { w: number; h: number; rough: number; bump: number; draw(c: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, base: string): void }> = {
  planks: {
    w: 500,
    h: 250,
    rough: 0.56,
    bump: 1.1,
    draw(c, w, h, rnd) {
      for (let y = 0; y < h; y += 10) {
        // A row's joints: five boards that go round the tile, never in line with the row above.
        const cuts = [0, 0, 0, 0, 0].map((_, i) => i * 100 + rnd() * 46);
        const off = rnd() * 100;
        cuts.forEach((at, i) => {
          const x = at + off, l = (cuts[(i + 1) % 5]! + (i === 4 ? w : 0) - at);
          const hue = 28 + rnd() * 8, sat = 4 + rnd() * 6, lit = 40 + rnd() * 12;
          const lines = Array.from({ length: 13 }, () => [rnd(), rnd(), 0.25 + rnd() * 0.75, rnd(), (rnd() - 0.5) * 1.6] as const);
          for (const dx of [0, -w]) {
            if (x + dx >= w || x + dx + l <= 0) continue;
            c.save();
            c.beginPath();
            c.rect(x + dx + 0.18, y + 0.22, l - 0.36, 9.56);
            c.clip();
            c.fillStyle = `hsl(${hue},${sat}%,${lit}%)`;
            c.fillRect(x + dx, y, l, 10);
            for (const [ly, lx, ll, tone, bend] of lines) {
              c.strokeStyle = tone < 0.68 ? `rgba(38,28,20,${0.05 + tone * 0.15})` : `rgba(255,244,228,${tone * 0.1})`;
              c.lineWidth = 0.25 + tone * 0.55;
              const x0 = x + dx + lx * l * 0.6 - 4, x1 = x0 + ll * l, yy = y + 0.6 + ly * 8.8;
              c.beginPath();
              c.moveTo(x0, yy);
              c.bezierCurveTo(x0 + (x1 - x0) * 0.3, yy + bend, x0 + (x1 - x0) * 0.7, yy - bend, x1, yy);
              c.stroke();
            }
            c.restore();
          }
        });
      }
    },
  },
  tiles: {
    w: 240,
    h: 240,
    rough: 0.3,
    bump: 0.9,
    draw(c, w, h, rnd, base) {
      for (let y = 0; y < h; y += 15)
        for (let x = 0; x < w; x += 30) {
          c.fillStyle = base;
          c.fillRect(x + 0.45, y + 0.45, 29.1, 14.1);
          c.fillStyle = `rgba(255,255,255,${0.04 + rnd() * 0.14})`;
          c.fillRect(x + 0.45, y + 0.45, 29.1, 14.1);
          c.save();
          c.beginPath();
          c.rect(x + 0.45, y + 0.45, 29.1, 14.1);
          c.clip();
          c.strokeStyle = `rgba(90,92,100,${rnd() * 0.16})`;
          c.lineWidth = 0.3 + rnd() * 0.5;
          c.beginPath();
          c.moveTo(x + rnd() * 30, y);
          c.quadraticCurveTo(x + rnd() * 30, y + 7, x + rnd() * 30, y + 15);
          c.stroke();
          c.restore();
        }
    },
  },
  rubber: {
    w: 200,
    h: 200,
    rough: 0.86,
    bump: 0.7,
    draw(c, w, h, rnd) {
      for (let k = 0; k < 2600; k++) {
        c.fillStyle = rnd() < 0.15 ? `rgba(120,140,170,${0.25 + rnd() * 0.25})` : `rgba(255,255,255,${0.02 + rnd() * 0.07})`;
        const s = 0.5 + rnd() * 1.1;
        c.fillRect(rnd() * w, rnd() * h, s, s);
      }
      c.fillStyle = "rgba(0,0,0,.5)";
      for (const v of [0, 100]) {
        c.fillRect(v, 0, 0.9, h);
        c.fillRect(0, v, w, 0.9);
      }
    },
  },
  weave: {
    w: 120,
    h: 120,
    rough: 1,
    bump: 1.6,
    draw(c, w, h, rnd) {
      for (let y = 0; y < h; y += 1)
        for (let x = 0; x < w; x += 1) {
          const v = rnd();
          c.fillStyle = v < 0.5 ? `rgba(0,0,0,${v * 0.26})` : `rgba(255,255,255,${(v - 0.5) * 0.16})`;
          c.fillRect(x, y + (x % 2) * 0.5, 1, 1);
        }
    },
  },
  flat: { w: 50, h: 50, rough: 0.8, bump: 0, draw() {} },
};

/** One tile of a floor finish, `px` pixels to a plan unit. */
function floorSheet(floor: Floor, px: number): HTMLCanvasElement {
  const paint = FLOOR_PAINT[floor], f = FLOORS[paint.grain];
  return sheet(f.w * px, f.h * px, (c) => {
    c.scale(px, px);
    // The gaps between boards show this, darkened.
    c.fillStyle = paint.grain === "planks" ? "#3b3835" : paint.base;
    c.fillRect(0, 0, f.w, f.h);
    if (paint.grain === "tiles") {
      c.fillStyle = "rgba(0,0,0,.3)";
      c.fillRect(0, 0, f.w, f.h);
    }
    f.draw(c, f.w, f.h, rand(11), paint.base);
  });
}

/** A floor finish's material; lay it with a `uv` in plan units. */
export function floorLook(floor: Floor, plain = false): { mat: THREE.MeshStandardMaterial; dispose(): void } {
  const f = FLOORS[FLOOR_PAINT[floor].grain];
  const map = tiling(files.get(floor) ?? floorSheet(floor, plain ? PX.plain : PX.full), f.w, f.h, true, plain);
  // The same picture as height: a gap is dark, so it is low.
  const mat = new THREE.MeshStandardMaterial({ map, roughness: f.rough, metalness: 0, ...(f.bump && !plain ? { bumpMap: map, bumpScale: f.bump } : {}) });
  return { mat, dispose: () => (map.dispose(), mat.dispose()) };
}

/**
 * The dark where things meet the floor, as one soft sheet over it. `paint` fills the shapes at a third of a pixel a plan unit;
 * the blur is worked out here, since a canvas can't blur on every phone. Nothing falls outside `within`.
 */
export function contactShadows(w: number, h: number, within: readonly (readonly [number, number, number, number])[], paint: (c: CanvasRenderingContext2D) => void): THREE.DataTexture | null {
  const S = 1 / 3, W = Math.ceil(w * S), H = Math.ceil(h * S);
  const cv = sheet(W, H, (c) => {
    c.scale(S, S);
    paint(c);
  }, true);
  const c = cv.getContext("2d");
  if (!c) return null;
  const d = c.getImageData(0, 0, W, H).data;
  const src = new Float32Array(W * H);
  for (let i = 0; i < src.length; i++) src[i] = d[i * 4 + 3]!;
  // A tight shadow where they touch, and a wide faint one round it.
  const near = blur(src, W, H, 1), far = blur(src, W, H, 6);
  const inside = new Uint8Array(W * H);
  for (const [x, y, rw, rh] of within)
    for (let j = Math.max(0, Math.floor(y * S)); j < Math.min(H, Math.ceil((y + rh) * S)); j++) inside.fill(1, j * W + Math.max(0, Math.floor(x * S)), j * W + Math.min(W, Math.ceil((x + rw) * S)));
  // Black all over but how much of it there is: straight from the numbers, not back through the canvas (`softSheet`).
  return softSheet(W, H, (u, v) => {
    const i = Math.floor(v * H) * W + Math.floor(u * W);
    return inside[i] ? (near[i]! * 0.72 + far[i]! * 0.5) / 255 : 0;
  }, 0);
}

/** Two passes of a box blur `r` pixels either way: close to a gaussian, and quick. */
function blur(src: Float32Array, W: number, H: number, r: number): Float32Array {
  let a = src, b = new Float32Array(src.length);
  const run = (from: Float32Array, to: Float32Array, n: number, lines: number, step: number, next: number) => {
    for (let l = 0; l < lines; l++) {
      const o = l * next;
      let sum = 0;
      for (let i = -r; i < n; i++) {
        if (i + r < n) sum += from[o + (i + r) * step]!;
        if (i - r - 1 >= 0) sum -= from[o + (i - r - 1) * step]!;
        if (i >= 0) to[o + i * step] = sum / (2 * r + 1);
      }
    }
  };
  for (let k = 0; k < 2; k++) {
    run(a, b, W, H, 1, W);
    const c = new Float32Array(src.length);
    run(b, c, H, W, W, 1);
    a = c;
    b = new Float32Array(src.length);
  }
  return a;
}

/* ── light to reflect ── */

/**
 * What the house's surfaces reflect: a dark room with long soft panels of light overhead and a pale window to one side,
 * made once into three's reflection texture. How bright it is follows the day (`scene.environmentIntensity`).
 */
export function roomLight(renderer: THREE.WebGLRenderer): { texture: THREE.Texture; dispose(): void } {
  const cv = sheet(256, 128, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "#8b91a3");
    g.addColorStop(0.45, "#4b4f5e");
    g.addColorStop(0.55, "#2b2a2c");
    g.addColorStop(1, "#1a1816");
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 128);
    const panel = (x: number, y: number, w: number, h: number, col: string) => {
      c.fillStyle = col;
      c.fillRect(x, y, w, h);
    };
    for (const x of [12, 76, 140, 204]) panel(x, 16, 34, 13, "#fff3df");
    for (const x of [44, 172]) panel(x, 40, 40, 14, "#cfdcf6");
    panel(110, 46, 22, 12, "#ffd9a8");
  });
  const tex = new THREE.CanvasTexture(cv);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pm = new THREE.PMREMGenerator(renderer);
  const made = pm.fromEquirectangular(tex);
  tex.dispose();
  pm.dispose();
  return { texture: made.texture, dispose: () => made.dispose() };
}

/**
 * For a phone: the room's light only on what would really mirror it (steel, glass, lacquer). Working it out for every
 * pixel of the floors and walls costs a small screen more than the rest of their finish. Gives those materials back, so
 * their strength can follow the day; what the others lose, the caller adds to the sky's own light.
 */
export function shinyOnly(root: THREE.Object3D, env: THREE.Texture): THREE.MeshStandardMaterial[] {
  const shiny = new Set<THREE.MeshStandardMaterial>();
  root.traverse((o) => {
    const mats = (o as THREE.Mesh).material;
    for (const m of Array.isArray(mats) ? mats : mats ? [mats] : [])
      if (m instanceof THREE.MeshStandardMaterial && (m.metalness > 0.3 || m.roughness < 0.45)) shiny.add(m);
  });
  for (const m of shiny) m.envMap = env;
  return [...shiny];
}
