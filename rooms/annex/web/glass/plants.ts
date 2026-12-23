import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  type IUniform,
} from "three";
import { LANTERN_COLOUR } from "../../data/jobs.ts";
import { bloomGeometry, frondGeometry, leafGeometry, limb, many, Mould, rng, smoothPath, type Spot } from "./geo.ts";
import { VEILED, type Outside } from "./air.ts";
import { lanternCage, lanternGlass, lanternMaterial } from "./lantern.ts";

/** What every growing thing shares: the clock its leaves sway to and the light that comes through them. */
export interface Green {
  t: IUniform<number>;
  /** Where the sun or the moon stands, and its light. */
  sun: IUniform<Vector3>;
  beam: IUniform<Color>;
  /** The picture's height, in its own pixels. */
  tall: IUniform<number>;
}
type Keep = <T extends { dispose: () => void }>(x: T) => T;

/** A leaf: sways, and glows a little where the light behind it comes through. `sway` in units at the tip. */
export function leafMaterial(g: Green, sway: number, through: number, veins = 0): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0, side: DoubleSide, envMapIntensity: 0.6 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = g.t;
    sh.uniforms.uSun = g.sun;
    sh.uniforms.uBeam = g.beam;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uT; varying vec3 vLeafW; varying vec2 vLeafT;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vLeafT = position.xz;
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 1.7 + instanceMatrix[3].z * 2.3 + instanceMatrix[3].y;
          float bend = position.z * position.z * ${sway.toFixed(3)};
          transformed.y += sin(uT * 1.1 + ph) * bend;
          transformed.x += sin(uT * .83 + ph * 1.4) * bend * .7;
        #endif`,
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 lw = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          lw = instanceMatrix * lw;
        #endif
        vLeafW = (modelMatrix * lw).xyz;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>\nuniform vec3 uSun, uBeam; varying vec3 vLeafW; varying vec2 vLeafT;`)
      .replace(
        "#include <color_fragment>",
        veins
          ? `#include <color_fragment>
        {
          // A pale midrib, side veins running up from it, and a darker foot.
          float out1 = abs(vLeafT.x), up = vLeafT.y - out1 * .75;
          float side = abs(fract(up * ${veins.toFixed(1)}) - .5) * 2.;
          float wv = fwidth(up * ${veins.toFixed(1)}) * 2.;
          diffuseColor.rgb *= .8 + .34 * smoothstep(.0, .55, side) * (1. - smoothstep(.5, 1.6, wv));
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.9 + .02, smoothstep(.022, .006, out1) * .75);
          diffuseColor.rgb *= .62 + .5 * smoothstep(0., .55, vLeafT.y);
        }`
          : "#include <color_fragment>",
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        {
          vec3 toEye = normalize(cameraPosition - vLeafW);
          float back = pow(max(0., dot(-toEye, uSun)), 2.) + .18;
          totalEmissiveRadiance += diffuseColor.rgb * uBeam * back * ${through.toFixed(2)} * (.55 + .45 * vLeafT.y);
        }`,
      );
  };
  m.customProgramCacheKey = () => `leaf-${sway}-${through}-${veins}`;
  return m;
}

/** Bark: long plates split by dark furrows that run along the limb and wind round it, moss on the upper side, and
 *  threads of gold rising up the grain, the way it does through everything in Ilyr. */
function barkMaterial(t: IUniform<number>): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, envMapIntensity: 0.7 });
  m.defines = { USE_UV: "" };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = t;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vUpW;").replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nvUpW = mat3(modelMatrix) * objectNormal;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vUpW; uniform float uT;
        float bh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        // Noise that closes on itself round the limb, \`n\` cells to a turn.
        float bn(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); float a = mod(i.x, n), b = mod(i.x + 1., n);
          return mix(mix(bh(vec2(a, i.y)), bh(vec2(b, i.y)), f.x), mix(bh(vec2(a, i.y + 1.)), bh(vec2(b, i.y + 1.)), f.x), f.y); }
        float bark(vec2 u){
          float bend = bn(vec2(u.x * 5., u.y * 2.1), 5.) * 1.1;
          float a = abs(bn(vec2(u.x * 16. + bend, u.y * 1.9), 16.) - .5) * 2.;
          float b = abs(bn(vec2(u.x * 29. + bend * 2., u.y * 6.), 29.) - .5) * 2.;
          // On a thin or a far limb the furrows are finer than a pixel: they fade out before they can shimmer.
          vec2 w = fwidth(u); w.x = min(w.x, 1. - w.x);
          float fa = 1. - smoothstep(.12, .4, max(w.x * 16., w.y * 1.9)), fb = 1. - smoothstep(.12, .4, max(w.x * 29., w.y * 6.));
          return mix(.72, smoothstep(.0, .34, a), fa) * .74 + mix(.7, smoothstep(.0, .5, b), fb) * .26;
        }`,
      )
      .replace("#include <color_fragment>", `#include <color_fragment>
        float hide = bark(vUv);
        diffuseColor.rgb *= .1 + .92 * hide;
        float moss = smoothstep(.35, .95, normalize(vUpW).y + bn(vec2(vUv.x * 9., vUv.y * 5.), 9.) * .7 - .3) * (.4 + .6 * hide);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.07, .11, .028), moss * .7);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        {
          float lane = vUv.x * 4. + (bn(vec2(vUv.x * 4., vUv.y * 1.3), 4.) - .5) * 1.5 + vUv.y * .35, wl = min(fwidth(lane), .2);
          float line = 1. - smoothstep(.009, .009 + wl * 1.2, abs(fract(lane) - .5));
          float rise = .35 + .65 * pow(.5 + .5 * sin(vUv.y * 3.2 - uT * .9 + floor(lane) * 2.1), 3.);
          totalEmissiveRadiance += vec3(1., .6, .2) * line * rise * (1. - smoothstep(.04, .13, wl)) * step(0., vUv.y);
        }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          float hx = dFdx(hide), hy = dFdy(hide);
          vec3 r1 = cross(py, normal), r2 = cross(normal, px); float det = dot(px, r1);
          // Never steeper than the light can follow, and flat toward the limb's own outline, where a pixel spans too much.
          vec3 lean = (hx * r1 + hy * r2) * .035 / (abs(det) + 1e-9) * sign(det);
          lean *= min(1., .8 / (length(lean) + 1e-4)) * smoothstep(.2, .6, dot(normal, normalize(vViewPosition)));
          normal = normalize(normal - lean);
        }`);
  };
  m.customProgramCacheKey = () => "bark";
  return m;
}

const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

/* ── the job tree ── */

export interface Fruit {
  id: string;
  /** new, saved or applied. */
  tone: "new" | "saved" | "applied";
  /** The match, 0 to 100: a better match hangs larger, lower and brighter. */
  score: number;
}
export const MAX_FRUIT = 56;

export interface Plant {
  root: Group;
  /** What the pointer can touch, and what a touched copy is (a fruit's id). */
  touch: { mesh: InstancedMesh; ids: string[] } | null;
  step: (t: number, dt: number) => void;
  /** Lights a fruit up under the pointer. */
  hover: (id: string | null) => void;
  /** Where a fruit hangs, in the plant's own space. */
  at: (id: string) => Vector3 | null;
  /** The height its name stands at. */
  top: number;
}

/** How far below its twig each lantern hangs. */
const HANG = (i: number) => 0.27 + ((i * 7) % 5) * 0.06;

/** A tree with a twisting trunk and a wide crown. Its fruits are given: one lantern each. */
export function jobTree(keep: Keep, green: Green, few: boolean): Plant & { fruits: (f: Fruit[]) => void } {
  const root = new Group();
  const r = rng(4107);
  const wood = new Mould();
  const tips: { p: Vector3; d: Vector3; depth: number }[] = [];
  const hooks: Vector3[] = [];
  const dark = new Color(0x4a3628);
  const lit = new Color(0xa58563);
  const tmp = new Color();
  const grow = (from: Vector3, dir: Vector3, len: number, rad: number, depth: number) => {
    const n = depth === 0 ? 9 : 6;
    const pts = [from.clone()];
    // A limb starts narrow inside the one it grows from, so its open end never shows.
    const radii = [rad * (depth === 0 ? 1.75 : 0.55)];
    const d = dir.clone();
    const twist = r() * 6.28;
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const bend = depth === 0 ? 0.34 : 0.26;
      d.x += Math.cos(twist + t * 5.2) * bend * 0.5 + (r() - 0.5) * 0.14;
      d.z += Math.sin(twist + t * 5.2) * bend * 0.5 + (r() - 0.5) * 0.14;
      // The crown spreads: limbs level out, then lift at their ends.
      d.y += depth === 0 ? 0.1 : t < 0.55 ? -0.05 : 0.12;
      d.normalize();
      pts.push(pts[k - 1]!.clone().addScaledVector(d, len / n));
      radii.push(rad * (1 - t * [0.42, 0.62, 0.7, 0.86][depth]!) * (depth === 0 ? 1 + 0.55 * Math.exp(-t * 7) : 1));
    }
    // Each limb thins to a tip, and the first of its shoots carries on from there, so nothing ends in a stump.
    const s = smoothPath(pts, radii, few || depth > 1 ? 1 : 2);
    limb(wood, s.pts, s.radii, few ? [12, 8, 5, 4][depth]! : [26, 14, 7, 5][depth]!, (t, a) => tmp.copy(dark).lerp(lit, 0.5 + 0.18 * Math.sin(a * 2 + t * 5 + depth) + 0.2 * t).clone());
    if (depth >= 2) for (const k of depth === 2 ? [3, 5, 6] : [2, 4, 6]) tips.push({ p: pts[k]!, d: d.clone(), depth });
    if (depth === 1 || depth === 2) hooks.push(pts[Math.max(3, n - 1)]!.clone(), pts[Math.max(2, n - 3)]!.clone());
    if (depth === 3) hooks.push(pts[n]!.clone());
    if (depth === 3) return;
    const kids = depth === 0 ? 6 : depth === 1 ? 4 : 3;
    const spin = r() * 6.28;
    for (let k = 0; k < kids; k++) {
      const a = spin + (k / kids) * 6.28 + (r() - 0.5) * 0.5;
      const on = k === 0;
      const at = on ? n : depth === 0 ? n - 1 - (k % 3) : n - (k % 3);
      const out = depth === 0 ? 1.15 : 0.85;
      // One limb goes on up and makes the crown's dome; the rest spread under it.
      const nd = V(Math.cos(a) * out, depth === 0 ? (on ? 1.5 : 0.42 + r() * 0.42) : 0.22 + r() * 0.3, Math.sin(a) * out);
      if (depth || on) nd.addScaledVector(d, on ? 1.3 : 0.8);
      grow(pts[at]!, nd.normalize(), len * (depth === 0 ? (on ? 0.6 : 0.66) : 0.62) * (0.85 + r() * 0.3), radii[at]! * (on ? 0.9 : depth === 0 ? 0.62 : 0.7), depth + 1);
    }
  };
  grow(V(0, 0, 0), V(0.12, 1, 0.05), 2.75, 0.27, 0);
  // Roots, gripping the soil.
  for (let k = 0; k < 7; k++) {
    const a = (k / 7) * 6.28 + r() * 0.4;
    const L = 0.65 + r() * 0.4;
    const pts = [V(Math.cos(a) * 0.02, 0.52, Math.sin(a) * 0.02), V(Math.cos(a) * 0.36, 0.12, Math.sin(a) * 0.36), V(Math.cos(a + 0.2) * L * 0.8, 0.03, Math.sin(a + 0.2) * L * 0.8), V(Math.cos(a + 0.35) * L * 1.15, -0.08, Math.sin(a + 0.35) * L * 1.15)];
    const s = smoothPath(pts, [0.1, 0.13, 0.065, 0.02], few ? 1 : 3);
    limb(wood, s.pts, s.radii, few ? 7 : 11, (t, q) => tmp.copy(dark).lerp(lit, 0.25 + 0.2 * Math.sin(q * 3 + t * 5)).clone(), -9);
  }
  const bark = new Mesh(keep(wood.build()), keep(barkMaterial(green.t)));
  bark.castShadow = bark.receiveShadow = true;
  root.add(bark);

  // Places to hang, apart from one another, the best ones first: low, out at the front, in plain sight.
  const places: Vector3[] = [];
  const want = hooks.map((p) => ({ p, k: p.z * 1.0 - Math.abs(p.x) * 0.12 - p.y * 0.3 + Math.hypot(p.x, p.z) * 0.35 })).sort((a, b) => b.k - a.k);
  for (const gap of [0.62, 0.42, 0.28, 0.16])
    for (const w of want) if (places.length < MAX_FRUIT && !places.includes(w.p) && places.every((q) => Math.hypot(q.x - w.p.x, q.y - w.p.y) > gap || q.distanceTo(w.p) > gap * 2.6)) places.push(w.p);
  // Room for each lantern: no leaf grows through it, and only a few hang in front of it.
  const airy = (at: Vector3) =>
    places.every((q, i) => {
      const dx = at.x - q.x;
      const dy = at.y - (q.y - HANG(i));
      const dz = at.z - q.z;
      return Math.hypot(dx, dy) > 0.23 || dz < -0.24 || dz > 1.1;
    });
  const spots: Spot[] = [];
  const E = new Euler();
  const each = few ? 9 : 25;
  let top = 0;
  for (const tip of tips) {
    top = Math.max(top, tip.p.y);
    for (let k = 0; k < each; k++) {
      const a = r() * 6.28;
      const lift = -0.5 + r() * 1.2;
      E.set(-lift, a, (r() - 0.5) * 0.9, "YXZ");
      const s = (few ? 0.2 : 0.14) + r() * 0.16;
      const at = tip.p.clone().add(V((r() - 0.5) * 0.52, (r() - 0.35) * 0.4, (r() - 0.5) * 0.52));
      if (!airy(at)) continue;
      const hi = Math.min(1, Math.max(0, (at.y - 2.2) / 2.6));
      spots.push({ at, turn: new Quaternion().setFromEuler(E), size: V(s, s, s), col: new Color().setHSL(0.26 + r() * 0.1 - hi * 0.03, 0.6 + r() * 0.2, 0.06 + hi * 0.07 + r() * 0.05) });
    }
  }
  const leaves = many(keep(leafGeometry(0.27, 0.32, 5)), keep(leafMaterial(green, 0.16, 0.8, 9)), spots, true);
  keep(leaves);
  root.add(leaves);

  // The lanterns (lantern.ts): the glass, its cage, and the soft light round each.
  const heart = new InstancedMesh(keep(lanternGlass(few)), keep(lanternMaterial(green.t)), MAX_FRUIT);
  const cap = new InstancedMesh(keep(lanternCage(few)), keep(new MeshStandardMaterial({ color: 0xb8904a, metalness: 0.95, roughness: 0.28, side: DoubleSide })), MAX_FRUIT);
  const glowGeo = keep(new BufferGeometry());
  const glowAt = new BufferAttribute(new Float32Array(MAX_FRUIT * 3), 3);
  const glowTint = new BufferAttribute(new Float32Array(MAX_FRUIT * 4), 4);
  glowGeo.setAttribute("position", glowAt);
  glowGeo.setAttribute("tint", glowTint);
  const glow = new Points(
    glowGeo,
    keep(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        uniforms: { tall: green.tall },
        vertexShader: `uniform float tall; attribute vec4 tint; varying vec3 vC; void main(){ vC = tint.rgb; vec4 mv = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = tint.a * length(modelMatrix[0].xyz) * projectionMatrix[1][1] * tall * .5 / -mv.z; }`,
        fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; gl_FragColor = vec4(vC * pow(1. - d, 2.6) * .34, 1.); }`,
      }),
    ),
  );
  glow.frustumCulled = false;
  root.add(glow);
  for (const m of [heart, cap]) {
    m.count = 0;
    m.frustumCulled = false;
    keep(m);
    root.add(m);
  }
  const threadGeo = keep(new BufferGeometry());
  threadGeo.setAttribute("position", new BufferAttribute(new Float32Array(MAX_FRUIT * 6), 3));
  root.add(new LineSegments(threadGeo, keep(new LineBasicMaterial({ color: 0xc9a85c, transparent: true, opacity: 0.6 }))));
  let hung: { f: Fruit; p: Vector3; s: number; y: number; ph: number }[] = [];
  let lit1: string | null = null;
  const ids: string[] = [];
  const M = new Matrix4();
  const Q = new Quaternion();
  const col = new Color();
  const paint = () => {
    hung.forEach((h, i) => {
      const on = lit1 === h.f.id;
      col.set(LANTERN_COLOUR[h.f.tone]);
      // Deeper than the legend's colour, since light this strong washes out on its way to the screen.
      heart.setColorAt(i, col.setRGB(col.r ** 1.5, col.g ** 1.5, col.b ** 1.5).multiplyScalar((0.55 + 0.7 * Math.max(0, h.f.score / 100)) * (on ? 1.7 : 1)));
      glowTint.setXYZW(i, col.r, col.g, col.b, h.s * (on ? 10 : 7));
    });
    glowTint.needsUpdate = true;
    if (heart.instanceColor) heart.instanceColor.needsUpdate = true;
  };
  heart.setColorAt(0, col.set(1, 1, 1));
  const swing = (t: number) => {
    const th = threadGeo.attributes.position!.array as Float32Array;
    hung.forEach((h, i) => {
      const x = h.p.x + Math.sin(t * 0.9 + h.ph) * 0.02;
      const z = h.p.z + Math.cos(t * 0.75 + h.ph) * 0.02;
      const s = h.s * (lit1 === h.f.id ? 1.25 : 1);
      M.compose(V(x, h.p.y - h.y, z), Q.identity(), V(s, s * 1.12, s));
      heart.setMatrixAt(i, M);
      cap.setMatrixAt(i, M);
      glowAt.setXYZ(i, x, h.p.y - h.y, z);
      th.set([h.p.x, h.p.y, h.p.z, x, h.p.y - h.y + s * 1.6, z], i * 6);
    });
    heart.instanceMatrix.needsUpdate = cap.instanceMatrix.needsUpdate = glowAt.needsUpdate = true;
    threadGeo.attributes.position!.needsUpdate = true;
  };
  return {
    root,
    top: top + 0.5,
    touch: { mesh: heart, ids },
    fruits: (list) => {
      const best = [...list].sort((a, b) => b.score - a.score).slice(0, Math.min(MAX_FRUIT, places.length));
      hung = best.map((f, i) => ({ f, p: places[i]!, s: 0.062 + 0.075 * Math.pow(Math.max(0, Math.min(100, f.score)) / 100, 2), y: HANG(i), ph: i * 1.9 }));
      ids.length = 0;
      ids.push(...hung.map((h) => h.f.id));
      heart.count = cap.count = hung.length;
      glowGeo.setDrawRange(0, hung.length);
      threadGeo.setDrawRange(0, hung.length * 2);
      paint();
      swing(0);
      heart.computeBoundingSphere();
    },
    hover: (id) => {
      if (id === lit1) return;
      lit1 = id;
      paint();
    },
    at: (id) => {
      const h = hung.find((x) => x.f.id === id);
      return h ? V(h.p.x, h.p.y - h.y + h.s, h.p.z) : null;
    },
    step: (t) => {
      swing(t);
    },
  };
}

/* ── the flower chamber ── */

/**
 * Blooms in rows like a chamber's seats, coloured by part and running from one side to the other: one for each thing its
 * feed has counted (Election night: a race called, in the winner's colour) until the rows are full, and past that each
 * part's share of them. Before any count: closed buds.
 */
export function chamber(keep: Keep, few: boolean): Plant & { fill: (parts: { colour: string; n: number }[]) => void } {
  const root = new Group();
  const max = few ? 90 : 190;
  const seats: { x: number; z: number; a: number; row: number }[] = [];
  const rows = few ? 6 : 8;
  let total = 0;
  const lens = Array.from({ length: rows }, (_, k) => 0.36 + (k / (rows - 1)) * 1.02);
  for (const q of lens) total += q;
  lens.forEach((rad, row) => {
    const n = Math.round((rad / total) * max);
    for (let k = 0; k < n; k++) {
      const a = -0.35 + ((k + 0.5) / n) * (Math.PI + 0.7);
      seats.push({ x: -Math.cos(a) * rad, z: -Math.sin(a) * rad * 0.86 + 0.32, a, row });
    }
  });
  seats.sort((p, q) => p.a - q.a);
  const r = rng(77);
  const stem = keep(new CylinderGeometry(0.008, 0.013, 1, 5));
  stem.translate(0, 0.5, 0);
  const stems: Spot[] = [];
  const blades: Spot[] = [];
  const E = new Euler();
  const tall = seats.map((s) => 0.42 + (s.row / rows) * 0.62 + r() * 0.2);
  const big = seats.map(() => 0.118 + r() * 0.034);
  const tilt = seats.map(() => [(r() - 0.5) * 0.3, (r() - 0.5) * 0.3] as const);
  seats.forEach((s, i) => {
    stems.push({ at: V(s.x, 0, s.z), turn: new Quaternion(), size: V(1, tall[i]!, 1), col: new Color(0x4e7a45) });
    for (let k = 0; k < (few ? 2 : 4); k++) {
      E.set(-0.8 - r() * 0.45, r() * 6.28, 0, "YXZ");
      const q = 0.26 + r() * 0.4;
      blades.push({ at: V(s.x, k > 1 ? tall[i]! * (0.15 + r() * 0.3) : 0, s.z), turn: new Quaternion().setFromEuler(E), size: V(q * 0.62, q, q), col: new Color().setHSL(0.29 + r() * 0.08, 0.42, 0.13 + r() * 0.12) });
    }
  });
  const stemMesh = many(stem, keep(new MeshStandardMaterial({ roughness: 0.7 })), stems);
  const bladeMesh = many(keep(leafGeometry(0.16, 0.25, 4)), keep(new MeshStandardMaterial({ roughness: 0.6, side: DoubleSide })), blades);
  const petal = keep(new MeshStandardMaterial({ roughness: 0.42, side: DoubleSide }));
  petal.onBeforeCompile = (sh) => {
    // Pale at the throat, streaked along each petal, deepest at the lip; a bud (narrow and green) stays plain.
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vPetal;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPetal = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vPetal;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        float streak = .5 + .5 * sin(atan(vPetal.z, vPetal.x) * 44.);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.95, .9, .66), smoothstep(.34, .0, vPetal.y) * .6);
        diffuseColor.rgb *= .8 + .3 * vPetal.y - .16 * streak * smoothstep(1., .3, vPetal.y);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * (.2 + .3 * vPetal.y);`);
  };
  const blooms = new InstancedMesh(keep(bloomGeometry()), petal, seats.length);
  blooms.frustumCulled = false;
  blooms.castShadow = true;
  for (const m of [stemMesh, bladeMesh, blooms]) root.add(keep(m));
  const bud = new Color(0x7f9a63);
  const cols = seats.map(() => bud);
  let open = 0;
  const M = new Matrix4();
  const Q = new Quaternion();
  const lay = (t: number) => {
    seats.forEach((s, i) => {
      const on = cols[i] !== bud;
      const z = on ? big[i]! : 0.07;
      E.set(tilt[i]![0] + Math.sin(t * 0.9 + s.x * 2 + s.z) * 0.07, i, tilt[i]![1] + Math.cos(t * 0.7 + s.x * 1.5) * 0.07);
      M.compose(V(s.x, tall[i]! - 0.01, s.z), Q.setFromEuler(E), V(z * (on ? 1 : 0.55), z * 1.25, z * (on ? 1 : 0.55)));
      blooms.setMatrixAt(i, M);
    });
    blooms.instanceMatrix.needsUpdate = true;
  };
  const paint = () => {
    seats.forEach((_, i) => blooms.setColorAt(i, cols[i]!));
    if (blooms.instanceColor) blooms.instanceColor.needsUpdate = true;
  };
  paint();
  lay(0);
  return {
    root,
    top: 1.65,
    touch: null,
    hover: () => {},
    at: () => null,
    fill: (parts) => {
      const sum = parts.reduce((n, p) => n + p.n, 0);
      open = Math.min(seats.length, sum);
      let i = 0;
      cols.fill(bud);
      parts.forEach((p) => {
        const n = sum ? Math.round((p.n / sum) * open) : 0;
        const col = new Color(p.colour);
        for (let k = 0; k < n && i < seats.length; k++) cols[i++] = col;
      });
      paint();
      lay(0);
    },
    step: (t) => lay(t),
  };
}

/* ── ideas: a seedling under its own bell jar ── */

export const MAX_JARS = 7;
/** Where each idea's jar stands in the nursery bed. */
export const jarSpot = (i: number): Vector3 => (i === 0 ? V(0, 0, 0.12) : V(Math.cos(1.2 + ((i - 1) / 6) * 6.283) * 0.98, 0, Math.sin(1.2 + ((i - 1) / 6) * 6.283) * 0.98 + 0.05));

export function seedling(keep: Keep, green: Green, seed: number, glass: ShaderMaterial): Group {
  const g = new Group();
  const r = rng(seed * 131 + 9);
  const m = new Mould();
  const col = new Color(0x7fae5c);
  const h = 0.34 + r() * 0.2;
  const lean = (r() - 0.5) * 0.12;
  const pts = [V(0, 0, 0), V(lean * 0.4, h * 0.4, 0.01), V(lean, h * 0.75, 0), V(lean * 0.6, h, 0)];
  limb(m, pts, [0.016, 0.014, 0.012, 0.009], 6, () => col);
  g.add(new Mesh(keep(m.build()), keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }))));
  const spots: Spot[] = [];
  const E = new Euler();
  const pairs = 2 + Math.floor(r() * 2);
  for (let k = 0; k < pairs; k++)
    for (const s of [0, Math.PI]) {
      E.set(-0.35 - k * 0.15, s + k * 1.4 + r() * 0.3, 0, "YXZ");
      const q = 0.2 - k * 0.035;
      spots.push({ at: V(lean * 0.8, h * (1 - k * 0.27), 0), turn: new Quaternion().setFromEuler(E), size: V(q * 1.2, q, q), col: new Color().setHSL(0.25 + r() * 0.07, 0.6, 0.3) });
    }
  g.add(keep(many(keep(leafGeometry(0.3, 0.2, 5)), keep(leafMaterial(green, 0.05, 0.9)), spots)));
  const jar = new Mesh(keep(new SphereGeometry(0.3, 24, 12, 0, 6.2832, 0, Math.PI / 2)), glass);
  jar.scale.y = 1.15;
  jar.position.y = 0.4;
  const side = new Mesh(keep(new CylinderGeometry(0.3, 0.3, 0.4, 24, 1, true)), glass);
  side.position.y = 0.2;
  const knob = new Mesh(keep(new SphereGeometry(0.035, 12, 8)), keep(new MeshStandardMaterial({ color: 0xb08d47, metalness: 0.9, roughness: 0.25 })));
  knob.position.y = 0.77;
  const foot = new Mesh(keep(new CylinderGeometry(0.33, 0.35, 0.04, 28)), knob.material);
  foot.position.y = 0.02;
  jar.renderOrder = side.renderOrder = 7;
  g.add(jar, side, knob, foot);
  return g;
}

/* ── the garden round the walls ── */

/**
 * Planted against the glass all round, thick at the back and the sides: broad banana leaves, palms, ferns, and trailing
 * vines from the ribs. `open(angle)` says where nothing grows (the door, and where the viewer stands).
 */
export function garden(keep: Keep, green: Green, R: number, few: boolean, open: (a: number) => boolean, ribs: { a: number; pts: Vector3[] }[]): Group {
  const g = new Group();
  const r = rng(829);
  const broad: Spot[] = [];
  const frond: Spot[] = [];
  const small: Spot[] = [];
  const wood = new Mould();
  const E = new Euler();
  const turn = (lift: number, yaw: number, roll = 0) => new Quaternion().setFromEuler(E.set(-lift, yaw, roll, "YXZ"));
  const hue = (h: number, s: number, l: number) => new Color().setHSL(h, s, l);
  const brown = new Color(0x4a3a2c);
  const fern = (x: number, y: number, z: number, s: number, n: number) => {
    const a0 = r() * 6.28;
    for (let k = 0; k < n; k++) {
      const q = s * (0.75 + r() * 0.45);
      frond.push({ at: V(x, y, z), turn: turn(0.35 + r() * 0.6, a0 + (k / n) * 6.28 + r() * 0.2), size: V(q, q, q), col: hue(0.29 + r() * 0.07, 0.46, 0.12 + r() * 0.09) });
    }
  };
  const banana = (x: number, z: number, s: number) => {
    const n = 7 + Math.floor(r() * 3);
    const a0 = r() * 6.28;
    const h = s * 0.55;
    limb(wood, [V(x, 0.3, z), V(x + 0.05, 0.3 + h * 0.5, z), V(x, 0.3 + h, z)], [0.14 * s * 0.5, 0.11 * s * 0.5, 0.07 * s * 0.5], 9, () => hue(0.24, 0.3, 0.2));
    for (let k = 0; k < n; k++) {
      const q = s * (0.75 + r() * 0.4);
      broad.push({ at: V(x, 0.3 + h * (0.75 + 0.25 * (k / n)), z), turn: turn(0.55 + r() * 0.65, a0 + k * 2.4, (r() - 0.5) * 0.4), size: V(q * 1.05, q, q), col: hue(0.28 + r() * 0.06, 0.48, 0.13 + r() * 0.09) });
    }
  };
  const palm = (x: number, z: number, h: number) => {
    const lx = -x * 0.05;
    const lz = -z * 0.05;
    const pts = Array.from({ length: 8 }, (_, k) => V(x + lx * Math.pow(k / 7, 2) * 2, 0.2 + (h * k) / 7, z + lz * Math.pow(k / 7, 2) * 2));
    limb(wood, pts, pts.map((_, k) => 0.17 - k * 0.011 + (k === 0 ? 0.07 : 0)), 10, (t) => brown.clone().multiplyScalar(0.75 + 0.35 * Math.sin(t * 90)));
    const topAt = pts[7]!;
    const n = few ? 11 : 17;
    for (let k = 0; k < n; k++) {
      const q = 2.3 + r() * 0.7;
      frond.push({ at: topAt.clone(), turn: turn(0.15 + (k % 3) * 0.32 + r() * 0.12, k * 2.4), size: V(q * 0.92, q, q), col: hue(0.27 + r() * 0.05, 0.45, 0.12 + r() * 0.08) });
    }
  };
  const bed0 = R - 3.3;
  const N = few ? 60 : 170;
  for (let k = 0; k < N; k++) {
    const a = (k / N) * 6.283 + r() * 0.05;
    if (open(a)) continue;
    const rr = bed0 + 0.5 + r() * 2.1;
    const x = Math.cos(a) * rr;
    const z = Math.sin(a) * rr;
    const what = r();
    if (what < 0.24) banana(x, z, 1.8 + r() * 1.9);
    else if (what < 0.84) fern(x, 0.35, z, 1.1 + r() * 1.1, few ? 8 : 12);
    else
      for (let q = 0; q < 9; q++) small.push({ at: V(x + (r() - 0.5) * 0.7, 0.4, z + (r() - 0.5) * 0.7), turn: turn(0.6 + r() * 0.8, r() * 6.28), size: V(0.5, 0.6, 0.6), col: hue(0.3 + r() * 0.14, 0.4, 0.17 + r() * 0.12) });
    // Low cover along the bed's edge.
    for (let q = 0; q < (few ? 3 : 6); q++) {
      const b = a + (r() - 0.5) * 0.08;
      const e = bed0 + 0.12 + r() * 0.5;
      small.push({ at: V(Math.cos(b) * e, 0.42, Math.sin(b) * e), turn: turn(0.3 + r() * 0.7, r() * 6.28), size: V(0.36, 0.34, 0.34), col: hue(0.27 + r() * 0.1, 0.42, 0.14 + r() * 0.12) });
    }
  }
  for (const [a, h] of [[-2.55, 6.4], [-2.05, 7.6], [-0.42, 6.9], [0.12, 5.8], [3.02, 5.6], [-1.75, 5.4]] as const) palm(Math.cos(a) * (R - 2.4), Math.sin(a) * (R - 2.4), h);
  // Vines: up the ribs, and hanging from them in strands.
  for (const { a, pts } of ribs) {
    if (r() < 0.3) continue;
    const reach = 4 + Math.floor(r() * 5);
    for (let k = 1; k < Math.min(pts.length, reach); k++)
      for (let q = 0; q < (few ? 4 : 9); q++) {
        const p = pts[k - 1]!.clone().lerp(pts[k]!, r()).multiplyScalar(0.985);
        small.push({ at: p.add(V((r() - 0.5) * 0.3, (r() - 0.5) * 0.3, (r() - 0.5) * 0.3)), turn: turn(-0.4 + r(), r() * 6.28), size: V(0.26, 0.26, 0.26).multiplyScalar(0.7 + r() * 0.6), col: hue(0.28 + r() * 0.06, 0.45, 0.13 + r() * 0.1) });
      }
    if (open(a) || r() < 0.35) continue;
    const from = pts[Math.min(pts.length - 1, 5 + Math.floor(r() * 3))]!;
    const strands = few ? 1 : 3;
    for (let s = 0; s < strands; s++) {
      const x = from.x + (r() - 0.5) * 0.9;
      const z = from.z + (r() - 0.5) * 0.9;
      const L = 1.4 + r() * 2.4;
      const n = Math.round(L * (few ? 5 : 9));
      for (let k = 0; k < n; k++) small.push({ at: V(x + Math.sin(k * 0.9 + s) * 0.05, from.y - (k / n) * L, z + Math.cos(k * 1.1) * 0.05), turn: turn(-0.7 - r() * 0.5, k * 2.4), size: V(0.21, 0.22, 0.22), col: hue(0.26 + r() * 0.07, 0.48, 0.15 + r() * 0.12) });
    }
  }
  const tall = keep(leafMaterial(green, 0.05, 0.62));
  const ribbed = keep(leafMaterial(green, 0.05, 0.62, 15));
  const low = keep(leafMaterial(green, 0.09, 0.8));
  g.add(keep(many(keep(leafGeometry(0.24, 0.55, few ? 6 : 10, 0.35)), ribbed, broad, true)));
  g.add(keep(many(keep(frondGeometry(few ? 9 : 15, 0.3, 0.62)), tall, frond, true)));
  g.add(keep(many(keep(leafGeometry(0.34, 0.3, 4)), low, small)));
  const trunks = new Mesh(keep(wood.build()), keep(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
  trunks.castShadow = true;
  g.add(trunks);
  return g;
}

/** Low cover round a bed's rim, crop or none. */
export function fringe(keep: Keep, green: Green, seed: number, few: boolean): InstancedMesh {
  const r = rng(seed * 57 + 3);
  const spots: Spot[] = [];
  const E = new Euler();
  const n = few ? 60 : 190;
  for (let k = 0; k < n; k++) {
    const a = r() * 6.283;
    const d = 0.98 + Math.sqrt(r()) * 0.46;
    const s = 0.1 + r() * 0.15;
    spots.push({ at: V(Math.cos(a) * d, -0.02, Math.sin(a) * d), turn: new Quaternion().setFromEuler(E.set(-0.35 - r() * 0.9, r() * 6.28, 0, "YXZ")), size: V(s, s, s), col: new Color().setHSL(0.25 + r() * 0.12, 0.5, 0.07 + r() * 0.1) });
  }
  return keep(many(keep(leafGeometry(0.36, 0.25, 4)), keep(leafMaterial(green, 0.05, 0.7)), spots, true));
}

/** A fir's needles, and the snow lying on its boughs when there is snow outside. */
function firMaterial(out: Outside): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, vertexColors: true, side: DoubleSide });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSnow: out.snow, uMurk: out.murk, uVeil: out.veil });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vFir;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFir = position;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uSnow, uMurk; uniform vec3 uVeil; varying vec3 vFir;")
      .replace("#include <fog_fragment>", VEILED)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float needle = .5 + .5 * sin(atan(vFir.z, vFir.x) * 60. + vFir.y * 190.);
        diffuseColor.rgb *= .72 + .5 * needle;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .85, .95), uSnow * smoothstep(.25, .75, needle * .35 + .4 + .5 * fract(vFir.y * 11.)) * .85);`);
  };
  m.customProgramCacheKey = () => "fir";
  return m;
}

/** Dark firs standing out past the glass. */
export function firs(keep: Keep, few: boolean, out: Outside, clear: (a: number) => boolean): InstancedMesh {
  const r = rng(91);
  const spots: Spot[] = [];
  const m = new Mould();
  const dark = new Color(0.34, 0.4, 0.42);
  const pale = new Color(1.25, 1.3, 1.2);
  const TIERS = few ? 6 : 11;
  const POINTS = few ? 10 : 16;
  // Boughs in tiers, each a ragged skirt: long and short points in turn, hanging lower at their ends, lighter there.
  for (let tier = 0; tier < TIERS; tier++) {
    const u = tier / TIERS;
    const y = 0.08 + u * 0.88;
    const rad = 0.21 * Math.pow(1 - u, 0.85) + 0.012;
    const tip = m.vert(0, y + 0.5 / TIERS + 0.1 * (1 - u), 0, 0, 1, 0, dark);
    const ring = Array.from({ length: POINTS }, (_, k) => {
      const a = ((k + r() * 0.5) / POINTS) * 6.283 + tier * 1.3;
      const long = k % 2 === 1;
      const q = rad * (long ? 0.85 + r() * 0.35 : 0.5);
      return m.vert(Math.cos(a) * q, y - (long ? 0.05 * (1 - u) + r() * 0.02 : -0.02), Math.sin(a) * q, Math.cos(a), 0.6, Math.sin(a), long ? pale : dark);
    });
    ring.forEach((v, k) => m.i.push(tip, ring[(k + 1) % POINTS]!, v));
  }
  const n = few ? 80 : 260;
  for (let k = 0; k < n; k++) {
    const a = r() * 6.283;
    const d = 25 + r() * r() * 70;
    if (clear(a) && d < 34) continue;
    const s = 4.5 + r() * 6;
    spots.push({ at: V(Math.cos(a) * d, -0.2, Math.sin(a) * d), turn: new Quaternion().setFromEuler(new Euler(0, r() * 6, 0)), size: V(s, s * (0.9 + r() * 0.4), s), col: new Color().setHSL(0.38 + r() * 0.06, 0.34, 0.07 + r() * 0.05) });
  }
  return keep(many(keep(m.build()), keep(firMaterial(out)), spots));
}

/** Soft round motes with their own tint and alpha: pollen in the light and fireflies. */
export function moteMaterial(px: IUniform<number>, size: number): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { px, t: { value: 0 } },
    vertexShader: `attribute vec3 tint; attribute vec4 way; uniform float px, t; varying vec3 vC; varying float vA;
      void main(){ vec3 p = position; float q = t * way.x + way.y;
        p += vec3(sin(q) * way.z, sin(q * .7 + way.y) * .5, cos(q * .8) * way.z);
        vC = tint; vA = way.w * (.35 + .65 * pow(.5 + .5 * sin(t * (.5 + way.x) + way.y * 5.), 2.));
        vec4 mv = modelViewMatrix * vec4(p, 1.); gl_PointSize = ${size.toFixed(1)} * px * (8. / -mv.z); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard; float a = pow(1. - d, 2.2); gl_FragColor = vec4(vC, a * vA); }`,
  });
}

export function motes(keep: Keep, px: IUniform<number>, n: number, R: number): { points: Points; mat: ShaderMaterial } {
  const r = rng(12);
  const p = new Float32Array(n * 3);
  const c = new Float32Array(n * 3);
  const w = new Float32Array(n * 4);
  const cols = [new Color(0xffd58a), new Color(0xfff0cc), new Color(0xbfe8c0)];
  for (let i = 0; i < n; i++) {
    const a = r() * 6.283;
    const rr = Math.sqrt(r()) * (R - 1);
    p.set([Math.cos(a) * rr, 0.5 + r() * 7.5, Math.sin(a) * rr], i * 3);
    cols[Math.floor(r() * 3)]!.toArray(c, i * 3);
    w.set([0.12 + r() * 0.3, r() * 6.28, 0.3 + r() * 0.9, 0.25 + r() * 0.6], i * 4);
  }
  const g = keep(new BufferGeometry());
  g.setAttribute("position", new BufferAttribute(p, 3));
  g.setAttribute("tint", new BufferAttribute(c, 3));
  g.setAttribute("way", new BufferAttribute(w, 4));
  const mat = keep(moteMaterial(px, 5));
  const points = new Points(g, mat);
  points.frustumCulled = false;
  return { points, mat };
}
