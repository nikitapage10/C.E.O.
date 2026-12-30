import * as THREE from "three";
import { KEPT } from "./cutout.ts";
import type { Element } from "./element.ts";
import { KIT } from "./kit.ts";
import type { Pace, Scene, Worn } from "./scene.ts";
import { OWN_WORLDS, SOLIDS, WORM, type Own } from "./own.ts";

/**
 * The little world that stands on an open book (#1393): real ground with the sun's shadows laid on it, and real cloud above,
 * both walked through ray by ray inside a box as wide as the spread. One picture for each element (element.ts): a wall of
 * sand rolling over dunes, a storm with a funnel under it, a whirlpool going down into the page. All ours, from noise.
 */

/** The box: half its width, its top, its foot (below the page, for the whirlpool) and half its depth, in metres. */
const BOX = { x: 0.195, top: 0.335, foot: -0.07, z: 0.15 }, GX = 256, GZ = 192;

/* ── noise ── */
const hash = (x: number, y: number, z = 0) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 ^ 0x5bd1e995)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (a: number, b: number, x: number) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const value = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
};
const fbm = (x: number, y: number, n: number) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i++) { s += a * value(x, y); t += a; a *= 0.5; [x, y] = [x * 1.62 - y * 1.18 + 5.3, x * 1.18 + y * 1.62 + 1.7]; } return s / t; };
const ridge = (n: number) => 1 - Math.abs(2 * n - 1);

/** How high the ground stands at a place on the spread, in metres. */
export const heightAt = (e: Element, x: number, z: number, own: Scene["ground"] | null = null): number => (own ? shaped(own, x, z) : rawAt(e, x, z)) * rim(x, z);
function shaped(o: Scene["ground"], x: number, z: number): number {
  const s = (o.seed ?? 0) * 3.7, k = o.high ?? 1, r = Math.hypot(x, z * 1.15);
  switch (o.kind) {
    case "dunes": {
      const wx = x * 13 + s + 1.3 * value(x * 9 + s, z * 9) + 0.4 * value(x * 26, z * 26), a = ridge(value(wx + 3, z * 6 + x * 5)), b = ridge(value(wx * 2.1 + 9, z * 15 + 4));
      return k * (0.004 + 0.046 * a ** 1.5 + 0.009 * b * a);
    }
    case "peaks": {
      let q = 0, a = 0.5, w = 1, u = x * 15 + 2.2 + s, v = z * 15 + 3.1;
      for (let i = 0; i < 6; i++) { const c = ridge(value(u, v)) ** 2 * w; q += a * c; w = Math.min(1, c * 1.7); a *= 0.52; [u, v] = [u * 1.64 - v * 1.2 + 3.7, u * 1.2 + v * 1.64 + 9.2]; }
      // Low where the players stand, high behind them.
      return 0.004 + k * q * (0.02 + 0.13 * smooth(0.05, -0.08, z));
    }
    case "cone": {
      const cone = Math.exp(-r * 21), n = fbm(x * 34 + s, z * 34, 5), gully = ridge(value(Math.atan2(z, x) * 3.2 + n * 1.6, r * 20));
      return 0.006 + k * (0.125 * Math.min(cone, 0.62) - 0.05 * smooth(0.024, 0.004, r) + 0.016 * (gully - 0.5) * smooth(0.02, 0.05, r) * cone * 1.6) + 0.022 * n * (1 - cone);
    }
    case "flat": return 0.005 + k * 0.004 * fbm(x * 30 + s, z * 30, 3);
    case "globe": return 0.004 + k * 0.062 * Math.max(0, 1 - (x / 0.2) ** 2 - (z / 0.16) ** 2);
    case "stones": return 0.004 + k * (0.012 * fbm(x * 22 + s, z * 22, 4) + 0.02 * smooth(0.075, 0.03, Math.hypot(x, (z + 0.07) * 1.2)));
    // Broad worn steps going up to the back.
    case "steps": { const q = Math.max(0, (0.07 - z) / 0.036), i = Math.floor(q); return 0.005 + k * 0.012 * Math.min(5, i + smooth(0.8, 1, q - i)) + 0.002 * fbm(x * 60, z * 60, 3); }
    default: return 0.006 + k * 0.05 * fbm(x * 13 + 4 + s, z * 13, 3) + 0.004 * fbm(x * 70, z * 70, 3);
  }
}
function rawAt(e: Element, x: number, z: number): number {
  const r = Math.hypot(x, z * 1.15);
  if (e === "sand") {
    // Long crests across the wind, each with a sharp edge, and smaller ones riding on them.
    const wx = x * 13 + 1.3 * value(x * 9, z * 9) + 0.4 * value(x * 26, z * 26), a = ridge(value(wx + 3, z * 6 + x * 5)), b = ridge(value(wx * 2.1 + 9, z * 15 + 4));
    return 0.004 + 0.046 * a ** 1.5 + 0.009 * b * a;
  }
  if (e === "fire") {
    const cone = Math.exp(-r * 21), n = fbm(x * 34, z * 34, 5), gully = ridge(value(Math.atan2(z, x) * 3.2 + n * 1.6, r * 20));
    return 0.006 + 0.125 * Math.min(cone, 0.62) - 0.05 * smooth(0.024, 0.004, r) + 0.022 * n * (1 - cone) + 0.016 * (gully - 0.5) * smooth(0.02, 0.05, r) * cone * 1.6;
  }
  if (e === "stars") return 0.002;
  if (e === "sea") return 0.02 * fbm(x * 30, z * 30, 4);
  // The curve of a planet, and worn paving.
  if (e === "fleet") return 0.004 + 0.062 * Math.max(0, 1 - (x / 0.2) ** 2 - (z / 0.16) ** 2);
  if (e === "beast") return 0.004 + 0.012 * fbm(x * 22, z * 22, 4) + 0.02 * smooth(0.075, 0.03, Math.hypot(x, (z + 0.07) * 1.2));
  if (e === "wild") return 0.006 + 0.04 * fbm(x * 15 + 4, z * 15, 3) + 0.006 * fbm(x * 70, z * 70, 3);
  // Peaks: ridges within ridges, tallest at the back.
  let s = 0, a = 0.5, w = 1, u = x * 15 + (e === "storm" ? 2.2 : e === "frost" ? 7.4 : 12.9), v = z * 15 + 3.1;
  for (let i = 0; i < 6; i++) { const q = ridge(value(u, v)) ** 2 * w; s += a * q; w = Math.min(1, q * 1.7); a *= 0.52; [u, v] = [u * 1.64 - v * 1.2 + 3.7, u * 1.2 + v * 1.64 + 9.2]; }
  const back = smooth(0.09, -0.07, z);
  return 0.004 + s * (e === "frost" ? 0.05 + 0.13 * back : e === "arcane" ? 0.03 + 0.06 * smooth(0.02, 0.13, r) : 0.035 + 0.05 * back);
}
/** Where the ground gives way to bare paper. */
const rim = (x: number, z: number) => 1 - smooth(0.55, 0.92, (Math.abs(x / BOX.x) ** 3 + Math.abs(z / BOX.z) ** 3) ** (1 / 3) + 0.34 * (fbm(x * 26 + 40, z * 26, 3) - 0.5));

const SUN: Record<Element, [number, number, number]> = { sand: [-0.72, 0.4, -0.5], storm: [-0.5, 0.6, 0.5], sea: [-0.4, 0.5, -0.7], stars: [0, 1, 0], fire: [0.5, 0.5, 0.5], frost: [-0.75, 0.42, -0.1], wild: [-0.7, 0.4, -0.5], arcane: [-0.5, 0.6, 0.4], beast: [-0.62, 0.6, 0.42], fleet: [-0.7, 0.5, 0.45] };

/** The ground as a picture: height, the sun's shadow, and how open to the sky each place is. */
async function ground({ e, scene }: Worn, pace: Pace): Promise<THREE.DataTexture> {
  const h = new Float32Array(GX * GZ), out = new Uint16Array(GX * GZ * 4), dx = (2 * BOX.x) / GX, dz = (2 * BOX.z) / GZ, half = THREE.DataUtils.toHalfFloat, at = (i: number, j: number) => h[Math.min(GZ - 1, Math.max(0, j)) * GX + Math.min(GX - 1, Math.max(0, i))]!;
  for (let j = 0; j < GZ; j++) {
    for (let i = 0; i < GX; i++) h[j * GX + i] = heightAt(e, (i + 0.5) * dx - BOX.x, (j + 0.5) * dz - BOX.z, scene?.ground);
    await pace();
  }
  const s = scene?.sun ?? SUN[e], flat = Math.hypot(s[0], s[2]) || 1, climb = s[1] / flat;
  for (let j = 0; j < GZ; j++) {
   await pace();
   for (let i = 0; i < GX; i++) {
    const y = at(i, j);
    let lit = 1, open = 0;
    for (let k = 1; k < 40; k++) {
      const d = k * 1.6, gap = y + d * dx * climb - at(Math.round(i + (s[0] / flat) * d), Math.round(j + (s[2] / flat) * d * (dx / dz)));
      lit = Math.min(lit, 0.5 + gap / (0.0016 + d * dx * 0.09));
    }
    for (let k = 0; k < 8; k++) { const a = k * 0.785, q = at(Math.round(i + Math.cos(a) * 6), Math.round(j + Math.sin(a) * 6)); open += Math.min(1, Math.max(0, 1 - (q - y) / 0.012)) / 8; }
    const o = (j * GX + i) * 4;
    out[o] = half(y * 10);
    out[o + 1] = half(Math.max(0, lit));
    out[o + 2] = half(open);
    out[o + 3] = half(1);
   }
  }
  const t = new THREE.DataTexture(out, GX, GZ, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping;
  t.needsUpdate = true;
  return t;
}

/** Noise that repeats, in a block: soft drifts in one channel, and the round heads of clouds in the other. */
let block: Promise<THREE.Data3DTexture> | null = null;
export const noise = (pace: Pace): Promise<THREE.Data3DTexture> => (block ??= cloth(pace));
async function cloth(pace: Pace): Promise<THREE.Data3DTexture> {
  const N = 48, out = new Uint8Array(N * N * N * 2);
  const soft = (x: number, y: number, z: number, n: number) => {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = ease(x - i), v = ease(y - j), w = ease(z - k), g = (a: number, b: number, c: number) => hash((i + a) % n, (j + b) % n, (k + c) % n + n * 31);
    return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v), lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w);
  };
  const heads = (n: number) => {
    const p = Array.from({ length: n * n * n }, (_, i) => [hash(i, n), hash(i, n, 5), hash(i, n, 9)] as const);
    return (x: number, y: number, z: number) => {
      const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
      let d = 9;
      for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
        const q = p[((i + a + n) % n) + ((j + b + n) % n) * n + ((k + c + n) % n) * n * n]!, X = i + a + q[0] - x, Y = j + b + q[1] - y, Z = k + c + q[2] - z;
        d = Math.min(d, X * X + Y * Y + Z * Z);
      }
      return Math.max(0, 1 - Math.sqrt(d));
    };
  };
  const big = heads(4), small = heads(9);
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (!x) await pace();
    const a = x / N, b = y / N, c = z / N;
    out[o++] = 255 * (0.55 * soft(a * 4, b * 4, c * 4, 4) + 0.29 * soft(a * 8, b * 8, c * 8, 8) + 0.16 * soft(a * 16, b * 16, c * 16, 16));
    out[o++] = 255 * (0.68 * big(a * 4, b * 4, c * 4) + 0.32 * small(a * 9, b * 9, c * 9));
  }
  const made = new THREE.Data3DTexture(out, N, N, N);
  made.format = THREE.RGFormat;
  made.minFilter = made.magFilter = THREE.LinearFilter;
  made.wrapS = made.wrapT = made.wrapR = THREE.RepeatWrapping;
  made.unpackAlignment = 1;
  made.needsUpdate = true;
  return made;
}

/* ── the walk ── */

/**
 * What each one is made of. `air(p, glow)` answers how thick the cloud is and adds the light it gives off itself; `land` colours
 * the ground from its height, its slope and a second noise. SKY is the shade side of the cloud, SUNC the lit side.
 */
const WORLDS: Record<Element, string> = {
  ...OWN_WORLDS,
  sand: `
    const vec3 SKY = vec3(.085, .052, .030), SUNC = vec3(.72, .49, .29), LIT = vec3(2.3, 1.62, 1.0), DARK = vec3(.13, .078, .056);
    float air(vec3 p, inout vec3 glow) {
      // The wall leans over its own foot as it comes on.
      float lean = .035 * smoothstep(.02, .2, p.y), bend = .05 * cos(p.x * 13. + .6) - .02;
      vec2 n = N(p * 4.6 + vec3(uT * .030, -uT * .045, -uT * .085)), m = N(p * 15. + vec3(uT * .05, -uT * .09, -uT * .16));
      float into = (bend + lean - .030 - .045 * smoothstep(5., 8.5, uT) - p.z) / .034, top = (.285 * (1. - 11. * p.x * p.x) * uUp - p.y) / .05;
      float d = clamp(min(into, top) + (n.y - .50) * 2.5 + (m.y - .5) * 1.0 - .1, 0., 1.) * 1.0;
      // Sand smoking off the crests.
      float since = uT - ${WORM.at.toFixed(1)}, up1 = smoothstep(0., 1.2, since) * uUp; d *= mix(1., .62, up1);
      // Sand thrown up as it breaks out, and pouring off its flanks after.
      vec3 b0 = p - vec3(-.115, .0, -.045); float R0 = .042 + .11 * smoothstep(0., 1.6, since), burst = smoothstep(-.15, .25, since) * exp(-max(since, 0.) * .55) + .10 * up1; d += clamp((R0 - length(b0 * vec3(1., .62, 1.1))) / .035 + (n.y - .5) * 3. + (m.y - .5) * 1.6, 0., 1.) * burst;
      float s0 = clamp((p.x + .122) / .20, 0., 1.); s0 = sqrt(s0 * 1.33 + .028) - .167; float y0 = -.060 + .278 * sin(1.98 * s0), z0 = -.040 + .145 * s0 * s0 * s0; d += .20 * up1 * step(p.x, .08) * exp(-pow((p.z - z0) * 26., 2.)) * smoothstep(y0 + .01, y0 - .03, p.y) * smoothstep(.52, .78, N(vec3(p.x * 14., p.y * 3.2 + uT * .75, p.z * 14.)).x);
      float low = p.y - land0(p.xz); d += .30 * smoothstep(.024, .0, low) * smoothstep(.45, .75, N(vec3(p.x * 5. - uT * .9, p.y * 22., p.z * 16.)).x);
      glow += .6 * vec3(3.0, 2.15, 1.25) * exp(-dot(p - vec3(-.052, .185, -.10), p - vec3(-.052, .185, -.10)) * 520.) * (.35 + d);
      return d;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) { return vec3(.80, .56, .34) * (.86 + .22 * g); }`,
  storm: `
    const vec3 SKY = vec3(.012, .018, .031), SUNC = vec3(.070, .105, .165), LIT = vec3(.42, .56, .8), DARK = vec3(.035, .055, .09);
    float air(vec3 p, inout vec3 glow) {
      vec2 c = vec2(.016 * sin(p.y * 24. + uT * .8), .010 * cos(p.y * 19. + uT * .6)) * smoothstep(.2, .05, p.y); vec3 q = p; q.xz -= c;
      float r = length(q.xz * vec2(1., 1.2)), turn = uT * mix(1.6, .16, smoothstep(.05, .2, p.y)) - r * 9.; float s = sin(turn), k = cos(turn); q.xz = mat2(k, -s, s, k) * q.xz;
      vec2 n = N(q * vec3(6.4, 7.5, 6.4) + vec3(0., uT * .02, 0.)), m = N(q * 17. - vec3(0., uT * .05, 0.));
      float funnel = .0075 + .040 * pow(smoothstep(.0, .19, p.y), 3.), cap = .150 * smoothstep(.148, .205, p.y) * (1. - .75 * smoothstep(.225, .32, p.y));
      float R = max(funnel, cap) * uUp; float d = clamp((R - r) / (.010 + R * .22) + (n.y - .5) * 2.7 * smoothstep(.10, .2, p.y) + (m.y - .5) * 1.2, 0., 1.);
      // What it tears up at its foot, and rain under the cloud.
      d += .55 * smoothstep(.055, .015, length(vec3(p.x - c.x, (p.y - .03) * 1.5, p.z - c.y))) * n.x;
      d += .035 * smoothstep(.17, .1, p.y) * smoothstep(.15, .06, length(p.xz)) * smoothstep(.45, .7, N(vec3(p.x * 11., p.y * .8 + uT * .7, p.z * 11.)).x);
      glow += vec3(.5, .75, 1.6) * uFlash * d * (.5 + 2.4 * exp(-dot(p - uBolt, p - uBolt) * 190.));
      return d;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) { return mix(vec3(.13, .15, .17), vec3(.36, .42, .47), smoothstep(.5, .85, n.y) * g); }`,
  sea: `
    const vec3 SKY = vec3(.03, .07, .085), SUNC = vec3(.17, .26, .29), LIT = vec3(1.0, 1.25, 1.25), DARK = vec3(.03, .10, .12);
    float air(vec3 p, inout vec3 glow) {
      float r = length(p.xz * vec2(1., 1.25)); vec2 n = N(p * 7. + vec3(uT * .03, 0., 0.)), m = N(vec3(p.x * 14. - uT * .3, p.y * 14. - uT * .25, p.z * 14.));
      float ceil = clamp((.155 - abs(r - .02)) / .05, 0., 1.) * clamp(1. - abs(p.y - .262) / .05, 0., 1.);
      float d = clamp(ceil * 1.5 + (n.y - .62) * 2.6 * step(.01, ceil) - .25, 0., 1.) * uUp;
      d += .40 * smoothstep(.030, .0, p.y - land0(p.xz)) * smoothstep(.55, .85, m.x) * smoothstep(.03, .09, r);
      // Light coming up out of the hole.
      glow += vec3(.10, .95, .85) * (exp(-r * r * 1500.) * smoothstep(.2, -.05, p.y) * .30 + uFlash * d * .8);
      return d;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) {
      float r = length(p.xz * vec2(1., 1.25)), a = atan(p.z * 1.25, p.x), arm = .5 + .5 * sin(a * 3. - log(r + .012) * 7.5 - uT * 1.5);
      float foam = smoothstep(.62, .95, arm * .6 + g * .62) * smoothstep(.012, .05, r); return mix(mix(vec3(.01, .13, .16), vec3(.03, .38, .40), smoothstep(-.045, .03, p.y)), vec3(.88, 1., .98), foam * .85);
    }`,
  stars: `
    const vec3 SKY = vec3(.02, .015, .06), SUNC = vec3(.3, .3, .7), LIT = vec3(.2, .2, .5), DARK = vec3(.01, .01, .03);
    float air(vec3 p, inout vec3 glow) {
      // A wheel of stars, tipped towards him, with a dark heart.
      vec3 q = p - vec3(0., .168, 0.); q.yz = mat2(.82, -.57, .57, .82) * q.yz; float r = length(q.xz), a = atan(q.z, q.x);
      float arm = pow(.5 + .5 * cos(2. * a - log(r + .008) * 5.2 - uT * .35), 2.2), turn = uT * .10 / (r + .06); mat2 R = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
      vec2 n = N(vec3(R * q.xz, q.y) * 9.); float thin = exp(-pow(q.y / (.006 + .018 * exp(-r * 26.)), 2.)), disc = thin * smoothstep(.155 * uUp, .03, r);
      float gas = disc * (arm * .95 + .12) * smoothstep(.28, .72, n.x + .12);
      vec3 hue = mix(vec3(2.6, 1.75, 1.05), mix(vec3(.45, .62, 2.1), vec3(1.7, .42, 1.25), smoothstep(.42, .62, n.y)), smoothstep(.012, .075, r));
      glow += hue * gas * 1.9 + vec3(3., 2.2, 1.4) * exp(-dot(q, q) * 2600.) * 1.3;
      // Lanes of dust between the arms.
      return disc * smoothstep(.55, .8, n.y + .12) * (1. - arm) * .5;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) { float s = smoothstep(.985, 1., hash(floor(p.xz * 900.))); return vec3(.010, .010, .022) * (.5 + 1.4 * N(vec3(p.xz * 4., .3 + uT * .01)).y) + vec3(.8, .85, 1.3) * s * 1.2 + vec3(.07, .06, .16) * exp(-dot(p.xz, p.xz) * 90.); }`,
  fire: `
    const vec3 SKY = vec3(.030, .020, .020), SUNC = vec3(.30, .20, .17), LIT = vec3(.55, .42, .38), DARK = vec3(.05, .025, .02);
    float air(vec3 p, inout vec3 glow) {
      float y = p.y - .035; vec2 c = vec2(.03 * y / .3 * sin(uT * .3 + y * 9.) + .10 * y * y / .09 * .4, 0.); float r = length((p.xz - c) * vec2(1., 1.15));
      float R = (.013 + .105 * pow(clamp(y / .26, 0., 1.), 1.25)) * uUp; vec2 n = N(vec3(p.x * 7., p.y * 6. - uT * .16, p.z * 7.)), m = N(vec3(p.x * 17., p.y * 15. - uT * .42, p.z * 17.));
      float d = clamp((R - r) / (.006 + R * .32) + (n.y - .5) * 2.8 + (m.y - .5) * 1.3, 0., 1.) * step(0., y) * smoothstep(.33, .27, p.y);
      // Fire inside the smoke, less of it the higher it goes.
      float hot = smoothstep(.62, .12, y / .26 + (n.x - .5) * 1.1) * smoothstep(1.05, .1, r / (R + .004)) * smoothstep(.36, .66, m.x + .10);
      glow += vec3(4.2, 1.05, .13) * hot * d * 1.7 + vec3(3.6, 1.7, .5) * exp(-dot(p.xz, p.xz) * 5200.) * smoothstep(.13, .03, abs(p.y - .07)) * .7 + vec3(1.6, .5, .3) * uFlash * d * n.y;
      return d * (1. - .55 * hot);
    }
    vec3 land(vec3 p, vec3 n, float h, float g) {
      float r = length(p.xz), a = atan(p.z, p.x); float run = smoothstep(.13, .0, abs(fract(a * .95 + (N(vec3(p.xz * 6., .3)).x - .5) * 1.7) - .5)) * smoothstep(.13, .02, r);
      float pulse = .75 + .25 * sin(uT * 2. - r * 90.); gOwn = vec3(3.4, .62, .06) * (pow(run, 3.) * pulse * 1.3 + smoothstep(.026, .008, r) * 2. + .55 * smoothstep(.90, .985, 1. - abs(2. * N(vec3(p.xz * 5.5, .7)).x - 1.)) * pulse);
      return vec3(.085, .060, .055) * (.6 + g);
    }`,
  frost: `
    const vec3 SKY = vec3(.10, .15, .24), SUNC = vec3(1.0, 1.05, 1.15), LIT = vec3(1.35, 1.28, 1.2), DARK = vec3(.07, .12, .23);
    float air(vec3 p, inout vec3 glow) {
      vec2 n = N(vec3(p.x * 6. - uT * .05, p.y * 9., p.z * 6.)), m = N(vec3(p.x * 8. - uT * .5, p.y * 30., p.z * 14.));
      float d = clamp((.045 - abs(p.y - .035)) / .04 + (n.y - .72) * 3., 0., 1.) * .5 * smoothstep(-.03, .10, p.z) + .30 * smoothstep(.028, 0., p.y - land0(p.xz)) * smoothstep(.5, .8, m.x);
      // Curtains of light over the peaks.
      float w = p.z + .035 + .038 * sin(p.x * 17. + uT * .22) + .014 * sin(p.x * 43. - uT * .3), up = clamp((p.y - .16) / .14, 0., 1.), ray = .45 + .55 * N(vec3(p.x * 9. + uT * .03, .2, uT * .02)).x;
      glow += mix(vec3(.12, 1.9, .85), vec3(.75, .28, 1.7), up) * exp(-w * w * 5200.) * smoothstep(.0, .12, up) * pow(1. - up, 1.1) * smoothstep(.40, .78, ray + .25 * (N(vec3(p.x * 26., .4, uT * .05)).x - .5)) * .85 * uUp;
      return d;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) { return mix(vec3(.10, .11, .14), vec3(.86, .92, 1.), smoothstep(.36, .58, n.y + (g - .5) * .5)); }`,
  wild: `
    const vec3 SKY = vec3(.05, .085, .06), SUNC = vec3(1.1, 1.05, .62), LIT = vec3(1.75, 1.5, .85), DARK = vec3(.035, .07, .05);
    float air(vec3 p, inout vec3 glow) {
      vec2 n = N(vec3(p.x * 5. - uT * .04, p.y * 9., p.z * 6. + uT * .01)); float d = clamp((.06 - p.y) / .05 + (n.y - .66) * 2.6, 0., 1.) * .42;
      // Sun coming down through leaves that are out of the picture.
      float a = p.x + p.y * .62, beam = smoothstep(.55, .8, N(vec3(a * 7.5, uT * .012, p.z * 3.)).x + .08);
      glow += vec3(1.3, 1.15, .5) * beam * smoothstep(.31, .1, p.y) * .085 * uUp;
      return d;
    }
    vec3 land(vec3 p, vec3 n, float h, float g) { return mix(vec3(.05, .12, .035), vec3(.20, .33, .08), g); }`,
  arcane: `
    const vec3 SKY = vec3(.05, .022, .10), SUNC = vec3(.52, .34, .92), LIT = vec3(.85, .62, 1.4), DARK = vec3(.05, .025, .11);
    float air(vec3 p, inout vec3 glow) {
      float r = length(p.xz * vec2(1., 1.1)), a = atan(p.z, p.x), y = p.y / .31, R = (.016 + .10 * y * y) * uUp; vec3 q = p; float t = uT * .5 + (1. - y) * 4.; q.xz = mat2(cos(t), -sin(t), sin(t), cos(t)) * q.xz;
      vec2 n = N(q * vec3(8., 6., 8.)); float shell = exp(-pow((r - R) / (.006 + .012 * y), 2.)), band = pow(.5 + .5 * sin(a * 3. - y * 15. + uT * 1.7 + n.x * 2.6), 5.);
      glow += mix(vec3(2.6, .9, 2.9), vec3(.5, .8, 3.1), smoothstep(.2, .9, y)) * shell * band * smoothstep(1., .55, y) * 1.05 + vec3(1.5, .8, 2.6) * exp(-r * r * 5200.) * smoothstep(.9, 0., y) * .35 + vec3(.7, .5, 1.7) * uFlash * .10 * shell;
      return clamp((R * 1.25 - r) / (.02 + R * .4) + (n.y - .62) * 2.9 - .3, 0., 1.) * .5 * smoothstep(1.05, .8, y);
    }
    vec3 land(vec3 p, vec3 n, float h, float g) { float r = length(p.xz), ring = exp(-pow((r - .046) * 420., 2.)) + .6 * exp(-pow((r - .056) * 700., 2.)); gOwn = vec3(1.9, .75, 2.9) * ring * (.7 + .3 * sin(atan(p.z, p.x) * 12. + uT)); return vec3(.12, .085, .18) * (.6 + g * .8); }`,
};

const V3 = (v: readonly number[]) => `vec3(${v.map((n) => n.toFixed(4)).join()})`;
/** The places a scene moves things to, as the shader knows them. */
export const PLACES = 12;
const own3 = ({ tone, tracks, air, land, more }: Scene) => `const vec3 SKY = ${V3(tone.sky)}, SUNC = ${V3(tone.cloud)}, LIT = ${V3(tone.lit)}, DARK = ${V3(tone.dark)}; uniform vec3 uK[${PLACES}];
  ${Object.keys(tracks ?? {}).slice(0, PLACES).map((k, i) => `#define ${k} uK[${i}]`).join("\n  ")}
  ${KIT}
  ${more ?? ""}
  float air(vec3 p, inout vec3 glow) { ${air} }
  vec3 land(vec3 p, vec3 n, float h, float g) { ${land} }`;

/**
 * The world is walked twice: once for what has an edge, once for the air (`uAir`). Both are one program, because a graphics card
 * holds the page for a third of a second the first time it draws with any new one.
 */
const FRAG = ({ e, scene }: Worn, steps: number) => {
  const s = new THREE.Vector3(...(scene?.sun ?? SUN[e])).normalize(), wet = scene ? scene.ground.water : e === "sea";
  const own = scene ? (scene.solid ? { solid: `float solid(vec3 p) { ${scene.solid} } void ready() {}`, skin: `vec3 skin(vec3 p, vec3 n) { ${scene.skin ?? "return vec3(.3);"} }` } : null) : e in SOLIDS ? SOLIDS[e as Own] : null;
  return `precision highp float; precision highp sampler3D;
  uniform sampler3D uN; uniform sampler2D uG; uniform float uT, uUp, uFlash; uniform vec3 uBolt; uniform bool uAir; varying vec3 vAt; varying vec3 vEye;
  const vec3 LO = vec3(${-BOX.x}, ${BOX.foot}, ${-BOX.z}), HI = vec3(${BOX.x}, ${BOX.top}, ${BOX.z}), L = vec3(${s.toArray().map((v) => v.toFixed(4)).join()}); vec3 gOwn = vec3(0.);
  vec2 N(vec3 p) { return texture(uN, p).rg; }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec4 G(vec2 q) { return texture2D(uG, (q - LO.xz) / (HI.xz - LO.xz)); }
  // Nothing here ends in a straight line: the land runs out raggedly over the edge of the paper, and the air frays.
  float edge(vec2 q) { vec2 k = abs(q) / HI.xz; return pow(k.x * k.x * k.x + k.y * k.y * k.y, .3333) + (N(vec3(q * 6., .13)).x - .5) * .50 + (N(vec3(q * 23., .61)).x - .5) * .20; }
  float land0(vec2 q) {
    ${scene
      ? scene.ground.water
        ? "float w = G(q + vec2(uT * .012, uT * .006)).x + G(q * 1.7 - vec2(uT * .017, -uT * .008)).x * .6 + .06 * sin(q.x * 60. + uT * 1.3 + 9. * N(vec3(q * 5., .2)).x); return (.004 + w * .05) * smoothstep(1., .75, edge(q)) * uUp;"
        : "return G(q).x * .1 * uUp;"
      : e === "sea"
      ? `float r = length(q * vec2(1., 1.25)), a = atan(q.y * 1.25, q.x), edge = G(q).z * smoothstep(.165, .12, abs(q.x)) * smoothstep(.122, .09, abs(q.y));
         float w = G(q * 1.0 + vec2(uT * .012, uT * .006)).x + G(q * 1.7 - vec2(uT * .017, -uT * .008)).x * .6; float arm = sin(a * 3. - log(r + .012) * 7.5 - uT * 1.5);
         return (.010 + w * .10 * smoothstep(.0, .08, r) + .0055 * arm * smoothstep(.01, .05, r) - .078 * exp(-r * r * 620.)) * edge * uUp;`
      : e === "sand"
        ? `// It comes in under the sand, the dunes lifting over its back, and leaves a crater where it broke out.
         float k0 = smoothstep(2.6, ${WORM.at.toFixed(1)}, uT), out0 = smoothstep(${WORM.at.toFixed(1)}, ${(WORM.at + 1.2).toFixed(1)}, uT); vec2 c = mix(vec2(.150, .035), vec2(-.115, -.040), k0) + vec2(0., .035 * sin(k0 * 6.3)), v = normalize(vec2(-.262, -.109 + .22 * cos(k0 * 6.3))), k = q - c; float f = dot(k, v), s = dot(k, vec2(-v.y, v.x)), back = f > 0. ? f * f * 1900. : f * f * 130.;
         float swell = exp(-back - s * s * 2300.) * (1. + .22 * sin(f * 190. + uT * 2.) * smoothstep(.01, -.03, f)) * smoothstep(2.4, 3.4, uT) * (1. - out0), r = length((q - vec2(-.118, -.040)) * vec2(1., 1.15));
         float rim = (.034 * exp(-pow((r - .058) * 60., 2.)) - .02 * exp(-r * r * 900.)) * out0; return (G(q).x * .1 * (1. - .45 * out0 * exp(-r * r * 60.)) + (.058 * swell + rim) * smoothstep(1., .75, edge(q))) * uUp;`
        : "return G(q).x * .1 * uUp;"}
  }
  // Paint: strokes that follow the slope, a dry brush over a wet one.
  float brush(vec3 p, vec3 n) { vec2 d = normalize(vec2(-n.z, n.x) + (N(vec3(p.xz * 3., .2)) - .5) * 1.1 + vec2(.2, .05)), s = vec2(-d.y, d.x); float a = N(vec3(dot(p.xz, d) * 3.2, dot(p.xz, s) * 34., p.y * 9.)).x, b = N(vec3(dot(p.xz, d) * 8., dot(p.xz, s) * 74., p.y * 20. + .4)).x; return smoothstep(.30, .70, a * .6 + b * .4); }
  ${own && !scene ? own.solid : ""}
  ${scene ? own3(scene) : WORLDS[e]}
  ${own && scene ? own.solid : ""}
  ${own ? own.skin : ""}
  layout(location = 0) out highp vec4 oA; layout(location = 1) out highp vec4 oB;
  /** Where the ray meets the box. */
  void box(vec3 ro, vec3 rd, out float t0, out float t1) { vec3 a = (LO - ro) / rd, b = (HI - ro) / rd; t0 = max(max(max(min(a.x, b.x), min(a.y, b.y)), min(a.z, b.z)), 0.); t1 = min(min(max(a.x, b.x), max(a.y, b.y)), max(a.z, b.z)); }
  // Everything with an edge: the ground, and what stands on it. Colour, how much of it covers, and how far off it is.
  void walkHard() {
    vec3 ro = vEye, rd = normalize(vAt - vEye); float t0, t1; box(ro, rd, t0, t1); oA = vec4(0.); oB = vec4(9., 0., 0., 1.);
    if (t1 <= t0 || uUp < .01) return;
    float tS = 1e3, tG = 1e3;
    ${own ? "ready(); if (uUp > .05) { float u = t0; for (int i = 0; i < 64; i++) { float d = solid(ro + rd * u); if (d < .0005) { tS = u; break; } u += d; if (u > t1) break; } }" : ""}
    float t = rd.y < 0. ? max(t0, (.11 - ro.y) / rd.y) : ro.y > .11 ? 1e3 : t0, was = t, end = min(t1, tS);
    for (int i = 0; i < 52; i++) { if (t > end) break; vec3 p = ro + rd * t; float h = p.y - land0(p.xz); if (h < 0.) { tG = t; break; } was = t; t += max(h * .55, .0026); }
    if (tG > 1e2 && t > end && end < 1e2) { vec3 p = ro + rd * end; if (p.y < .11 && p.y < land0(p.xz)) tG = end; }
    vec3 col = vec3(0.); float T = 1., far = 9.;
    if (tG < 1e2) {
      float lo = was, hi = tG; for (int k = 0; k < 6; k++) { float mid = (lo + hi) * .5; vec3 q = ro + rd * mid; if (q.y - land0(q.xz) < 0.) hi = mid; else lo = mid; }
      vec3 p = ro + rd * hi; float du = .0011, c = land0(p.xz); vec3 n = normalize(vec3(c - land0(p.xz + vec2(du, 0.)), du, c - land0(p.xz + vec2(0., du)))); vec4 g = G(p.xz);
      float grain = hash(floor(p.xz * 2600.)) * .35 + N(vec3(p.xz * 11., .5)).x * .65, sun = clamp(dot(n, L), 0., 1.) * ${wet || (!scene && e === "stars") ? "1." : "clamp(g.y, 0., 1.)"}; vec3 base = land(p, n, c, grain);
      // Cloud above keeps the sun off here and there.
      vec3 none = vec3(0.); float over = air(p + L * .05, none), wet = pow(clamp(dot(reflect(rd, n), L), 0., 1.), 26.);
      float dab = brush(p, n); sun = clamp(mix(sun, floor(sun * 4. + dab) / 4., .4), 0., 1.); base *= .74 + .48 * dab;
      vec3 lit = base * (LIT * sun * (1. - .8 * over) + DARK * (.5 + g.z) * (.6 + .6 * n.y)) + gOwn + base * vec3(.55, .7, 1.) * uFlash * clamp(dot(n, normalize(uBolt - p)), 0., 1.) * (.25 + 1.1 * exp(-dot(p - uBolt, p - uBolt) * 26.)) * dab ${wet ? "+ LIT * wet * .7" : ""};
      float bare = smoothstep(.93, .80, edge(p.xz)) * smoothstep(0., .25, uUp);
      col = lit * bare; T = 1. - bare; far = hi;
    }
    ${own ? `else if (tS < 1e2) {
      // What stands in the air: painted like the ground, with a rim of light on it.
      vec3 p = ro + rd * tS, n = normalize(vec3(solid(p + vec3(.0009, 0., 0.)) - solid(p - vec3(.0009, 0., 0.)), solid(p + vec3(0., .0009, 0.)) - solid(p - vec3(0., .0009, 0.)), solid(p + vec3(0., 0., .0009)) - solid(p - vec3(0., 0., .0009)))); float dab = brush(p, n), sun = clamp(dot(n, L), 0., 1.); sun = clamp(mix(sun, floor(sun * 4. + dab) / 4., .35), 0., 1.);
      gOwn = vec3(0.); vec3 base = skin(p, n) * (.72 + .5 * dab); col = base * (LIT * sun + DARK * (.8 + .8 * n.y)) + LIT * (base * .7 + .012) * pow(1. - clamp(-dot(n, rd), 0., 1.), 3.) + base * vec3(.6, .8, 1.2) * uFlash * .6 + gOwn; T = 0.; far = tS;
    }` : ""}
    oA = vec4(min(col, vec3(40.)), 1. - T); oB = vec4(far, 0., 0., 1.);
  }
  // The air in front of it: soft, so a much smaller picture will do. Its own light, and how much it lets through; beside it, the two together.
  uniform sampler2D uFirm, uDeep; uniform vec2 uWhole;
  void walkSoft() {
    vec3 ro = vEye, rd = normalize(vAt - vEye); float t0, t1; box(ro, rd, t0, t1); vec2 at = gl_FragCoord.xy / uWhole; vec4 firm = texture2D(uFirm, at); float tS = texture2D(uDeep, at).r;
    const int STEPS = ${steps}; float dt = .52 / float(STEPS), t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(floor(uT * 60.), 16.), vec2(.06711056, .00583715)))); vec3 col = vec3(0.); float T = 1.;
    for (int i = 0; i < STEPS; i++) {
      if (t > t1 || t >= tS || T < .02 || uUp < .01) break;
      vec3 p = ro + rd * t; vec2 e2 = p.xz / HI.xz; float soft = smoothstep(.98, .58, length(e2) + (N(p * 5.).x - .5) * .55) * smoothstep(HI.y, HI.y - .05, p.y);
      if (soft > .003) {
        vec3 glow = vec3(0.); float d = air(p, glow) * soft; glow *= soft;
        if (d > .004) {
          vec3 none = vec3(0.); float shade = clamp(.34 + (d - air(p + L * .022, none)) * 1.7, 0., 1.) * mix(.55, 1., smoothstep(0., .24, p.y)); vec2 w = N(p * 4.) - .5; float stroke = N(vec3(p.x * 9. + w.x * 2.2, p.y * 40. + w.y * 5., p.z * 9.)).x; shade = clamp(shade * (.55 + .95 * smoothstep(.32, .68, stroke)), 0., 1.); float k = 1. - exp(-d * dt * 105.);
          col += T * k * (SKY + SUNC * shade * shade); T *= 1. - k;
        }
        col += T * glow * dt * 26.;
      }
      t += dt;
    }
    col = min(col, vec3(40.)); oA = vec4(col, T); oB = vec4(col + T * firm.rgb, 1. - T * (1. - firm.a));
  }
  void main() { if (uAir) walkSoft(); else walkHard(); }`;
};

/** The shared settings every part of a tale reads. */
export type Shared = { uT: THREE.IUniform; uUp: THREE.IUniform; uFlash: THREE.IUniform; uBolt: THREE.IUniform };

/**
 * The walk is far too much work for a phone to do whole in every frame. So the ground and the creatures are drawn sharp but a slice
 * at a time, the soft air on a much smaller canvas, and the finished pictures melt into each other in between. A machine that can't keep
 * up takes more slices (`slower`), never fewer dots: the puppets are cut from clean felt, and what they fight must not look
 * like a mosaic beside them (Nikita, 2026-12-30).
 */
const MOST = 9;
interface Take { firm: THREE.WebGLRenderTarget; air: THREE.WebGLRenderTarget; view: THREE.Matrix4; t: number }
interface Made { walk: THREE.ShaderMaterial; own: { uT: { value: number }; uUp: { value: number }; uFlash: { value: number }; uBolt: { value: THREE.Vector3 } }; uK: { value: THREE.Vector3[] }; live: THREE.Vector3[] }

export class World {
  readonly mesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  /** How many frames one picture of the world is spread over; how large it is against the page; and the air against that. */
  slices = 3;
  scale = 1;
  thin = 0.4;
  /** Draw all of it at once, for a still picture. */
  whole = false;
  private takes: [Take, Take, Take];
  /** The slice that comes next, and how far the newest picture has melted in. */
  private at = 0;
  private fresh = true;
  private from = 0;
  private made = new Map<string, Made>();
  private on: Made | null = null;
  private inside = new THREE.Scene();
  private lens = new THREE.PerspectiveCamera();
  private walk: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  private rows: [number, number] = [0, 1];
  /** One dot, for the first draw of a new program. */
  private spare = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, count: 2 });
  constructor(private steps: number, private shared: Shared) {
    const g = new THREE.BoxGeometry(BOX.x * 2, BOX.top - BOX.foot, BOX.z * 2).translate(0, (BOX.top + BOX.foot) / 2, 0);
    const over = { transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const take = (): Take => ({ firm: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, count: 2 }), air: new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, count: 2 }), view: new THREE.Matrix4(), t: 0 });
    this.takes = [take(), take(), take()];
    for (const k of this.takes) k.firm.textures[1]!.minFilter = k.firm.textures[1]!.magFilter = THREE.NearestFilter;
    const pic = () => ({ value: null as THREE.Texture | null }), view = () => ({ value: new THREE.Matrix4() });
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...over, uniforms: { uF0: pic(), uD0: pic(), uA0: pic(), uV0: view(), uF1: pic(), uD1: pic(), uA1: pic(), uV1: view(), uMix: { value: 1 }, uUp: shared.uUp },
      vertexShader: "varying vec3 vAt, vEye; void main() { vAt = position; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      // Whatever stands clear of what is behind it gets the dark cut edge the puppets have. Both pictures are laid where the world has since moved to, as if they stood upright in the middle of the box. The air is spread from its
      // few dots without running over the edge of anything nearer or farther. Dots outside the box were never drawn: counted, they made black dashes along its edges.
      fragmentShader: `precision highp float; uniform sampler2D uF0, uD0, uA0, uF1, uD1, uA1; uniform mat4 uV0, uV1; uniform float uMix, uUp; varying vec3 vAt, vEye;
        vec4 lay(sampler2D F, sampler2D D, sampler2D A, mat4 V, vec3 mid) {
          vec4 c = V * vec4(mid, 1.); vec2 q = c.xy / c.w * .5 + .5; vec4 s = texture2D(F, q); float d = texture2D(D, q).r; vec2 px = 1.1 / vec2(textureSize(D, 0)); float off = max(max(texture2D(D, q + vec2(px.x, 0.)).r, texture2D(D, q - vec2(px.x, 0.)).r), max(texture2D(D, q + vec2(0., px.y)).r, texture2D(D, q - vec2(0., px.y)).r)) - d; s.rgb *= 1. - .62 * smoothstep(.010, .022, off); vec2 n = vec2(textureSize(A, 0)), g = q * n - .5, f = fract(g), o = floor(g) + .5; vec4 a = vec4(0.); float w = 0.;
          for (int i = 0; i < 4; i++) { vec2 e = vec2(i & 1, i >> 1), at = (o + e) / n; float k = (e.x > .5 ? f.x : 1. - f.x) * (e.y > .5 ? f.y : 1. - f.y) + .002; k /= .004 + min(abs(texture2D(D, at).r - d), 1.); vec4 z = texelFetch(A, clamp(ivec2(o + e), ivec2(0), ivec2(n) - 1), 0); if (z.a > 0.) { a += z * k; w += k; } }
          a = w > 0. ? a / w : vec4(0., 0., 0., 1.); return vec4(a.rgb + a.a * s.rgb, 1. - a.a * (1. - s.a));
        }
        void main() { vec3 rd = vAt - vEye, k = normalize(vec3(vEye.x, 0., vEye.z)); vec3 mid = vEye + rd * dot(vec3(0., .1, .03) - vEye, k) / dot(rd, k);
          vec4 c = lay(uF1, uD1, uA1, uV1, mid); if (uMix < .999) c = mix(lay(uF0, uD0, uA0, uV0, mid), c, uMix); if (c.a < .002 && c.r + c.g + c.b < .002) discard; gl_FragColor = vec4(c.rgb, clamp(c.a, 0., 1.)) * smoothstep(.004, .14, uUp);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }));
    this.mesh.position.y = 0.0175;
    this.mesh.renderOrder = 3;
    this.mesh.frustumCulled = false;
    this.walk = new THREE.Mesh(g);
    this.walk.frustumCulled = false;
    this.walk.matrixAutoUpdate = false;
    this.inside.add(this.walk);
    this.inside.matrixWorldAutoUpdate = this.lens.matrixWorldAutoUpdate = false;
  }
  /** Makes what a book needs, a slice at a time; done when the graphics card is ready to draw it without a pause. */
  async make(w: Worn, pace: Pace, gl: THREE.WebGLRenderer | null, camera: THREE.Camera): Promise<void> {
    if (this.made.has(w.key)) return;
    const [uN, uG] = [await noise(pace), await ground(w, pace)];
    if (this.made.has(w.key)) return uG.dispose();
    // The world's own clock: it stands still while one picture is being drawn.
    const spots = () => Array.from({ length: PLACES }, () => new THREE.Vector3()), own = { uT: { value: 0 }, uUp: { value: 0 }, uFlash: { value: 0 }, uBolt: { value: new THREE.Vector3() } }, uK = { value: spots() };
    const walk = new THREE.ShaderMaterial({
      uniforms: { ...own, uK, uN: { value: uN }, uG: { value: uG }, uFirm: { value: null }, uDeep: { value: null }, uWhole: { value: new THREE.Vector2(1, 1) }, uAir: { value: false } }, transparent: true, depthWrite: false, depthTest: false, blending: THREE.NoBlending, glslVersion: THREE.GLSL3,
      vertexShader: "varying vec3 vAt, vEye; void main() { vAt = position; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: FRAG(w, this.steps),
    });
    const m: Made = { walk, own, uK, live: spots() };
    if (gl) {
      const probe = new THREE.Scene(), box = new THREE.Mesh(this.walk.geometry, walk), on = (f: () => void) => {
        const was = gl.getRenderTarget(), shade = gl.shadowMap.needsUpdate;
        gl.shadowMap.needsUpdate = false;
        gl.setRenderTarget(this.spare);
        f();
        gl.setRenderTarget(was);
        gl.shadowMap.needsUpdate = shade;
      };
      box.frustumCulled = false;
      probe.add(box);
      let ready: Promise<unknown> = Promise.resolve();
      on(() => (ready = gl.compileAsync(probe, camera)));
      await ready.catch(() => undefined);
      // The card finishes a program only when it first draws with it, so it draws one dot nobody sees, long before the world is due.
      on(() => gl.render(probe, camera));
      await pace();
    }
    this.made.set(w.key, m);
    for (const [key, old] of this.made) {
      if (this.made.size <= KEPT) break;
      if (old === this.on || old === m) continue;
      drop(old);
      this.made.delete(key);
    }
  }
  wear(key: string) {
    const m = this.made.get(key);
    if (!m) return;
    this.on = m;
    this.fresh = true;
    this.at = 0;
  }
  /** Where the scene's own moving places are now. */
  get places(): THREE.Vector3[] | null {
    return this.on?.live ?? null;
  }
  /** The moment the picture on the page shows, which is a little behind: whoever rides on it keeps to this. */
  get clock(): number {
    const [a, b] = this.takes;
    return this.whole || this.fresh ? (this.shared.uT.value as number) : a.t + (b.t - a.t) * this.from;
  }
  /** Both the air and what stands in it, small. */
  get small(): THREE.Texture {
    return this.takes[1].air.textures[1]!;
  }
  /** Asks less of the machine, one step. False when there is nothing left to give up. */
  slower(much: boolean): boolean {
    if (this.slices < MOST) this.slices = Math.min(MOST, this.slices + (much ? 3 : 1));
    else if (this.thin > 0.24) this.thin *= 0.8;
    else if (this.scale > 0.5) this.scale *= 0.88;
    else return false;
    return true;
  }
  draw(gl: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, w: number, h: number) {
    if (!this.on) return;
    const u = this.mesh.material.uniforms, W = Math.max(8, Math.round(w * this.scale)), H = Math.max(8, Math.round(h * this.scale)), first = this.fresh || this.whole;
    const was = gl.getRenderTarget(), shade = gl.shadowMap.needsUpdate, clear = gl.autoClear;
    gl.shadowMap.needsUpdate = gl.autoClear = false;
    gl.setClearColor(0, 0);
    if (first) this.at = 0;
    // One slice a frame, the air last. A first picture is drawn whole, since there is nothing to show till then.
    const n = first ? 1 : this.slices;
    do {
      if (!this.at) this.sit(camera, W, H);
      this.part(gl, n);
    } while (n === 1 && this.at);
    if (first) {
      // Nothing older to melt from.
      const [, b, c] = this.takes;
      this.takes = [c, b, this.takes[0]];
      this.fresh = false;
      this.from = 1;
    } else this.from = Math.min(1, this.at / Math.max(1, n === 1 ? 1 : n) + (n === 1 ? 1 : 0));
    gl.setRenderTarget(was);
    gl.shadowMap.needsUpdate = shade;
    gl.autoClear = clear;
    const [a, b] = this.takes;
    for (const [i, k] of [a, b].entries()) {
      u[`uF${i}`]!.value = k.firm.textures[0];
      u[`uD${i}`]!.value = k.firm.textures[1];
      u[`uA${i}`]!.value = k.air.textures[0];
      (u[`uV${i}`]!.value as THREE.Matrix4).copy(k.view);
    }
    u.uMix!.value = this.from;
  }
  /** Everybody holds still for a new picture. */
  private sit(camera: THREE.PerspectiveCamera, W: number, H: number) {
    const m = this.on!, s = this.shared, k = this.takes[2], l = this.lens, w1 = Math.max(8, Math.round(W * this.thin)), h1 = Math.max(8, Math.round(H * this.thin));
    if (k.firm.width !== W || k.firm.height !== H) k.firm.setSize(W, H);
    if (k.air.width !== w1 || k.air.height !== h1) k.air.setSize(w1, h1);
    m.own.uT.value = k.t = s.uT.value as number;
    m.own.uUp.value = s.uUp.value as number;
    m.own.uFlash.value = s.uFlash.value as number;
    m.own.uBolt.value.copy(s.uBolt.value as THREE.Vector3);
    m.live.forEach((v, i) => m.uK.value[i]!.copy(v));
    this.mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld();
    this.walk.matrixWorld.copy(this.mesh.matrixWorld);
    l.matrixWorld.copy(camera.matrixWorld);
    l.matrixWorldInverse.copy(camera.matrixWorldInverse);
    l.projectionMatrix.copy(camera.projectionMatrix);
    l.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    k.view.multiplyMatrices(l.projectionMatrix, l.matrixWorldInverse).multiply(this.walk.matrixWorld);
    // Only the rows it stands in are worth slicing.
    let lo = 1, hi = 0;
    for (let i = 0; i < 8; i++) {
      const y = CORNER.set(i & 1 ? BOX.x : -BOX.x, i & 2 ? BOX.top : BOX.foot, i & 4 ? BOX.z : -BOX.z).applyMatrix4(k.view).y * 0.5 + 0.5;
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    this.rows = [Math.max(0, lo), Math.min(1, hi)];
  }
  /** The next slice of the picture being drawn, and the change to it once it is done. */
  private part(gl: THREE.WebGLRenderer, n: number) {
    const m = this.on!, k = this.takes[2], air = this.at >= n - 1, both = n === 1, [lo, hi] = this.rows, u = m.walk.uniforms;
    const lay = (to: THREE.WebGLRenderTarget, a: number, b: number) => {
      const y0 = Math.floor(to.height * a), y1 = Math.ceil(to.height * b);
      gl.setRenderTarget(to);
      if (a <= lo) {
        to.scissorTest = false;
        gl.setRenderTarget(to);
        gl.clear();
      }
      to.scissorTest = true;
      to.scissor.set(0, y0, to.width, Math.max(1, y1 - y0));
      gl.setRenderTarget(to);
      this.walk.material = m.walk;
      gl.render(this.inside, this.lens);
      to.scissorTest = false;
    };
    if (!air || both) {
      // The middle rows hold the most, so they are cut thinner.
      const of = Math.max(1, n - 1), cut = (i: number) => { const v = (i / of) * 2 - 1; return lo + (hi - lo) * (0.5 + 0.5 * Math.sign(v) * Math.abs(v) ** 1.25); };
      // The air's own pictures are put away first: nothing may read what it is painting.
      u.uAir!.value = false;
      u.uFirm!.value = u.uDeep!.value = null;
      lay(k.firm, cut(this.at), cut(this.at + 1));
    }
    if (air || both) {
      u.uFirm!.value = k.firm.textures[0];
      u.uDeep!.value = k.firm.textures[1];
      (u.uWhole!.value as THREE.Vector2).set(k.air.width, k.air.height);
      u.uAir!.value = true;
      lay(k.air, lo, hi);
      const [a, b, c] = this.takes;
      this.takes = [b, c, a];
      this.at = 0;
    } else this.at++;
  }
  dispose() {
    for (const m of this.made.values()) drop(m);
    this.made.clear();
    this.spare.dispose();
    for (const k of this.takes) { k.firm.dispose(); k.air.dispose(); }
    this.mesh.material.dispose();
    void block?.then((b) => b.dispose());
    block = null;
  }
}
const CORNER = new THREE.Vector3();
const drop = (m: Made) => { (m.walk.uniforms.uG!.value as THREE.Texture).dispose(); m.walk.dispose(); };
