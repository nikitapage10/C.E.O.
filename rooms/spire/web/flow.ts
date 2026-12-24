import * as THREE from "three";
import { rand } from "@ceo/engine/web/kit3d.ts";
import type { Floor } from "../data/floors.ts";
import { stand } from "./live.ts";
import { STOP_Z } from "./places.ts";

/**
 * The Spire's nerves (#1374): nanites that drift along the lines of light already in each picture, and hair-thin threads
 * with a pulse going down them now and then. Quiet on purpose: they follow the room, and never stand in front of it.
 * Every way is a row of points in one small texture, and the graphics card moves everything along it.
 */

type P3 = [number, number, number];
type Inside = Exclude<Floor, "tower">;
export interface Way {
  at: P3[];
  /** How many nanites ride it, how far they stray in metres, and how bright they are. */
  n: number;
  stray: number;
  glow: number;
  /** How bright its thread is; 0 leaves the nanites on their own. */
  thread: number;
  /** Seconds from end to end. */
  takes: number;
  color?: string;
  /** Soft light along it: how far it reaches in metres, and how bright. */
  haze?: [number, number];
  /** How far it comes apart, in metres: from a line it loosens into a drifting cloud and gathers again. */
  wild?: number;
}

const GOLD = "#ffd591", IVORY = "#fff1dc", MIST = "#a9c2ff", EMBER = "#ff8d64";
/** Points kept for each way. */
export const STEPS = 48;
/** Soft puffs of light on a way with haze, close enough to read as one glow. */
const PUFFS = 72;
const TAU = Math.PI * 2;

const run = (n: number, f: (k: number) => P3): P3[] => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
/** A hanging arc from a to b, its middle moved by `lift`. */
const arc = (a: P3, b: P3, lift: P3): P3[] => run(18, (k) => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * k + lift[i]! * 4 * k * (1 - k)) as P3);
const oval = (rx: number, ry: number, y: number, z: number, from: number, to: number): P3[] => run(48, (k) => [rx * Math.cos(from + (to - from) * k), y + ry * Math.sin(from + (to - from) * k), z]);

/** The tower's own outline, as in art/scenes.py: how far round `t`, at a share of its height, `off` metres clear of it. */
function skin(t: number, h: number, off: number): P3 {
  const w = 1 - 0.5 * h ** 1.25, c = Math.cos(t), s = Math.sin(t), b = 0.62 + 4.119 * h;
  const x = (37 * w + off) * Math.sign(c) * Math.abs(c) ** 1.12, y = (18.5 * w + off) * Math.sign(s) * Math.abs(s) ** 1.02;
  return [x * Math.cos(b) - y * Math.sin(b), x * Math.sin(b) + y * Math.cos(b), -190 + 560 * h];
}

type Spot = readonly [number, number];
/**
 * A web of neurons: `n` spots scattered over a unit square with no two close, each joined to its nearest few. Returns the
 * spots and the pairs, each pair once.
 */
export function web(n: number, seed: number): { spots: Spot[]; pairs: Spot[] } {
  const r = rand(seed), spots: Spot[] = [], far = (a: Spot, b: Spot) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  while (spots.length < n) {
    const tries = Array.from({ length: 9 }, () => [r(), r()] as const), room = (q: Spot) => Math.min(9, ...spots.map((s) => far(s, q)));
    spots.push(tries.reduce((a, b) => (room(b) > room(a) ? b : a)));
  }
  const pairs = new Map<number, Spot>();
  spots.forEach((s, i) => {
    const near = spots.map((_, j) => j).filter((j) => j !== i).sort((a, b) => far(spots[a]!, s) - far(spots[b]!, s));
    for (const j of near.slice(0, i % 3 ? 2 : 3)) pairs.set(Math.min(i, j) * n + Math.max(i, j), [Math.min(i, j), Math.max(i, j)]);
  });
  return { spots, pairs: [...pairs.values()] };
}
/** That web as ways: `lay` puts a spot in the room, `dim` fades it, `bend` curves its threads in metres. */
function nerves(out: Way[], n: number, seed: number, lay: (u: number, v: number) => P3, dim: (u: number, v: number) => number, bend: number, size: number, thread: number) {
  const { spots, pairs } = web(n, seed), r = rand(seed + 1), at = spots.map(([u, v]) => lay(u, v));
  pairs.forEach(([i, j]) => {
    const k = Math.min(dim(...spots[i]!), dim(...spots[j]!)), b = () => (r() - 0.5) * bend;
    out.push({ at: arc(at[i]!, at[j]!, [b(), 0, b()]), n: r() < 0.6 ? 1 : 2, stray: size * 0.4, glow: 0.8 * k, thread: thread * k, takes: 9 + r() * 12, color: r() < 0.2 ? MIST : GOLD });
  });
  spots.forEach((q, i) => out.push({ at: [at[i]!, at[i]!.map((v) => v + 1e-3) as P3], n: 2, stray: size * 0.25, glow: 0.9 * dim(...q), thread: 0, takes: 1e6 }));
  return at;
}
/** A soft current winding round a line: `turns` times, its width going from r0 to r1. */
const wind = (turns: number, from: number, f: (k: number) => { c: P3; a: P3; b: P3; r: number }): P3[] =>
  run(120, (k) => {
    const { c, a, b, r } = f(k), t = from + turns * TAU * k;
    return [0, 1, 2].map((i) => c[i]! + (a[i]! * Math.cos(t) + b[i]! * Math.sin(t)) * r) as P3;
  });

/** Where a place's nanites and threads go. `needs` turns a floor's own thread the colour of what waits there. */
export function ways(id: Floor, needs: Partial<Record<Floor, boolean>>, ideas: number, tall: boolean): Way[] {
  const out: Way[] = [];
  if (id === "tower") {
    // Three soft strands wind up round the tower the way it twists itself, lines at the foot that come apart as they climb.
    const strand = (from: number, off: number) =>
      run(120, (k) => {
        const h = 0.33 + 0.7 * k, a = from + 0.62 + (4.119 + 5.6) * k, r = (off + 37 * (1 - 0.5 * h ** 1.25)) * (1 - 0.72 * k ** 2.6);
        return [r * Math.cos(a), r * 0.8 * Math.sin(a), -190 + 560 * h];
      });
    [GOLD, IVORY, MIST].forEach((color, i) => {
      const at = strand((i / 3) * TAU, 15 + i * 2);
      out.push({ at, n: 320, stray: 5, glow: 0.62, thread: 0.07, takes: 80, color, haze: [16, 0.075], wild: 32 });
    });
    // A floor that needs him wears a slow ring of its own. No haze: seen from the side, a band has nothing to show.
    for (const f of Object.keys(STOP_Z) as Inside[])
      if (needs[f]) out.push({ at: run(60, (k) => skin(TAU * k, (STOP_Z[f] + 190) / 560, 7)), n: 64, stray: 3, glow: 0.42, thread: 0, takes: 34, color: EMBER });
  }
  if (id === "boardroom") {
    // Each seat on the agenda is wired to the tower over the table.
    for (const [i, [x, y, z]] of ([[-2.45, -4.3, 1.2], [2.3, -4, 1.25], [-2.7, -1.6, 2.1], [2.7, -1.3, 2.2], [-3, 1.7, 3.1], [3.05, 2, 3.2]] as P3[]).entries())
      out.push({ at: arc([x * (tall ? 0.84 : 1) - Math.sign(x) * 0.5, y, z], [0, 1.4, 1.5 + i * 0.42], [0, 0, 0.28]), n: 8, stray: 0.05, glow: 0.7, thread: 0.3, takes: 11 + i * 1.7 });
    // A current comes down out of the rings of light, round the tower and into the table.
    out.push({ at: wind(2.6, 0.4, (k) => ({ c: [0, 1.4, 4.3 - 3.4 * k], a: [1, 0, 0], b: [0, 1, 0], r: 2.3 - 1.75 * k })), n: 260, stray: 0.3, glow: 0.8, thread: 0, takes: 60, color: IVORY });
    out.push({ at: run(24, (k) => [0, -4.4 + 8.8 * k, 0.8]), n: 50, stray: 0.16, glow: 0.8, thread: 0, takes: 34 });
  }
  if (id === "ideas") {
    // Along the arcs the ideas stand on, and from one idea to the next.
    for (const r of [5.2, 7.6, 10]) out.push({ at: run(48, (k) => [r * Math.cos(2.62 - 2.1 * k), -4.2 + r * Math.sin(2.62 - 2.1 * k), 0.07]), n: 60, stray: 0.16, glow: 0.8, thread: 0, takes: 40 });
    // A current in from the sky, under the ceiling's wave and down behind the ideas.
    out.push({ at: run(60, (k) => [9.5 - 17 * k, 6.2 - 3 * Math.sin(k * 3.1), 3 + 0.9 * Math.sin(k * 5.2 + 0.6) - 0.9 * k]), n: 260, stray: 0.75, glow: 0.8, thread: 0, takes: 70, color: IVORY });
    const at = stand(ideas), z = (i: number) => (i >= 7 ? 5.1 : i >= 3 ? 4.05 : 1.95);
    for (let i = 0; i + 1 < at.length; i++) out.push({ at: arc([at[i]!.x, at[i]!.y + 0.06, z(i)], [at[i + 1]!.x, at[i + 1]!.y + 0.06, z(i + 1)], [0, 0, 0.5]), n: 7, stray: 0.06, glow: 0.6, thread: 0.3, takes: 12 + (i % 4) * 2, color: i % 3 ? GOLD : MIST });
  }
  if (id === "show") {
    // Round the ceiling's rings, along the foot of the screen, and up its sides.
    for (const [r, n] of [[3.2, 50], [5.4, 80]] as const) out.push({ at: oval(r * 1.2 - 0.7, r - 0.7, -1.6, 6.24, 0, TAU), n, stray: 0.2, glow: 0.55, thread: 0, takes: 80, color: IVORY });
    out.push({ at: run(48, (k) => [9 * Math.cos(2.37 - 1.6 * k), -2.6 + 9 * Math.sin(2.37 - 1.6 * k), 0.56]), n: 70, stray: 0.12, glow: 0.7, thread: 0, takes: 44 });
    // A web in the dark of the ceiling, and a current over the top of the screen.
    nerves(out, 26, 5, (u, v) => [3 * (u * 2 - 1), -1.6 + 2.3 * (v * 2 - 1), 6.2], (u, v) => Math.max(0, 1.1 - Math.hypot(u * 2 - 1, v * 2 - 1)), 0.5, 0.09, 0.34);
    out.push({ at: run(60, (k) => [8.4 * Math.cos(2.7 - 2.26 * k), -2.6 + 8.4 * Math.sin(2.7 - 2.26 * k), 5.25 + 0.3 * Math.sin(k * 6.3)]), n: 240, stray: 0.42, glow: 0.8, thread: 0, takes: 66, color: IVORY });
  }
  if (id === "invoices") {
    // The way an invoice goes: to send, open, paid. What is late runs back to where it's asked for again.
    const X = (i: number) => (tall ? 0.95 - i * 1.4 : 1.15 - i * 1.52), top = (i: number): P3 => [X(i), -4.5 + i * 0.7, 2.34];
    for (const [a, b, c] of [[1, 2, MIST], [2, 3, GOLD], [2, 0, EMBER]] as const) out.push({ at: arc(top(a), top(b), [0, 0, b === 0 ? 0.72 : 0.36]), n: 10, stray: 0.04, glow: 0.75, thread: 0.36, takes: 10 + a, color: c });
    // A current winding down the arches to the sky, and along the room's lines of light.
    out.push({ at: wind(2.2, 2.4, (k) => ({ c: [0, -8.5 + 21 * k, 3.1], a: [1, 0, 0], b: [0, 0, 0.62], r: 4.2 - 0.9 * k })), n: 380, stray: 0.4, glow: 0.8, thread: 0, takes: 64, color: IVORY });
    for (const x of [-4.35, -0.36, 0.36, 4.35]) out.push({ at: run(24, (k) => [x, -10 + 21 * k, Math.abs(x) < 1 ? 0.72 : 0.06]), n: 44, stray: 0.09, glow: 0.7, thread: 0, takes: 36 });
  }
  if (id === "costs") {
    // Round the edge of the pool, a web lying on the water, and a current up out of it past the dial.
    out.push({ at: oval(7.36, 7.36, 0, 0.2, 0, TAU), n: 120, stray: 0.12, glow: 0.6, thread: 0, takes: 90 });
    nerves(out, 44, 23, (u, v) => [7 * Math.sqrt(u) * Math.cos(v * TAU), 7 * Math.sqrt(u) * Math.sin(v * TAU), 0.13], (u) => 1 - 0.5 * u, 0, 0.07, 0.3);
    out.push({ at: wind(2.4, 0.2, (k) => ({ c: [0, 0.8, 0.2 + 5.9 * k], a: [1, 0, 0], b: [0, 0.8, 0], r: 5.6 - 2.2 * Math.sin(k * 3.1) })), n: 380, stray: 0.4, glow: 0.8, thread: 0, takes: 70, color: IVORY });
  }
  return out;
}

/** A way as STEPS points an even distance apart, so what rides it keeps one pace. */
export function even(at: readonly P3[]): P3[] {
  const far = [0];
  for (let i = 1; i < at.length; i++) far.push(far[i - 1]! + Math.hypot(at[i]![0] - at[i - 1]![0], at[i]![1] - at[i - 1]![1], at[i]![2] - at[i - 1]![2]));
  let j = 0;
  return Array.from({ length: STEPS }, (_, i) => {
    const d = (far[far.length - 1]! * i) / (STEPS - 1);
    while (j < at.length - 2 && far[j + 1]! < d) j++;
    const a = at[j]!, b = at[j + 1]!, k = Math.min(1, (d - far[j]!) / (far[j + 1]! - far[j]! || 1));
    return [0, 1, 2].map((q) => a[q]! + (b[q]! - a[q]!) * k) as P3;
  });
}

const ALONG = /* glsl */ `
uniform sampler2D uWays; uniform float uT, uSeen, uPx;
vec3 along(float w, float k) {
  float x = clamp(k, 0.0, 1.0) * ${(STEPS - 1).toFixed(1)}, i = min(floor(x), ${(STEPS - 2).toFixed(1)});
  return mix(texelFetch(uWays, ivec2(int(i), int(w)), 0).xyz, texelFetch(uWays, ivec2(int(i) + 1, int(w)), 0).xyz, x - i);
}
/** How far a way has come apart here and now, 0 a line to 1 a cloud: it travels, and no two do it alike. */
float loose(float w, float k) {
  float wave = 0.62 * sin(k * 8.5 - uT * 0.19 + w * 2.1) + 0.38 * sin(k * 21.0 + uT * 0.13 + w * 5.3);
  return smoothstep(0.02, 0.38, k) * smoothstep(-0.55, 0.75, wave + 0.35 * k);
}
/** Slow eddies in the air: near points are carried the same way. */
vec3 eddy(vec3 p, float w) {
  vec3 q = p * 0.024 + w * 3.1;
  float t = uT * 0.14;
  return vec3(sin(q.z * 1.9 + t * 1.7 + 1.6 * sin(q.y * 1.7 - t)), sin(q.z * 1.4 - t * 1.3 + 1.4 * sin(q.x * 2.1 + t)), sin(q.x * 1.8 + t * 1.1 + 1.5 * sin(q.z * 1.2 + t * 0.8)));
}
float wild(float w) { return texelFetch(uWays, ivec2(0, int(w)), 0).w; }
/** The middle of a way, carried by the eddies where it is loose. */
vec3 drift(float w, float k) {
  vec3 p = along(w, k);
  float far = wild(w);
  return far > 0.0 ? p + far * loose(w, k) * 0.42 * eddy(p, w) : p;
}`;
const FRONT = /* glsl */ `
#ifdef TOWER
  // Behind the tower it is hidden by the glass, and a little fainter where it shows on either side. None in the cloud.
  float h = (p.z + 190.0) / 560.0, w = 1.0 - 0.5 * pow(clamp(h, 0.0, 1.0), 1.25), b = 0.62 + 4.119 * h;
  float half_ = w * length(vec2(37.0 * cos(b), 18.5 * sin(b))) * step(h, 1.0);
  float side = p.y < 0.0 ? 1.0 : 0.6 * smoothstep(half_ - 1.0, half_ + 6.0, abs(p.x));
  side *= smoothstep(4.0, 80.0, p.z) * smoothstep(395.0, 340.0, p.z);
#else
  float side = 1.0;
#endif`;

export class Flow {
  readonly group = new THREE.Group();
  private readonly u: Record<string, THREE.IUniform>;
  private readonly gone: { dispose(): void }[] = [];

  constructor(place: Floor, all: Way[], px: { value: number }, lite: boolean) {
    const r = rand(29 + place.length), tex = new THREE.DataTexture(new Float32Array(STEPS * Math.max(1, all.length) * 4), STEPS, Math.max(1, all.length), THREE.RGBAFormat, THREE.FloatType), data = tex.image.data as Float32Array;
    const ride: number[] = [], look: number[] = [], tint: number[] = [], line: number[] = [], lineTint: number[] = [], puff: number[] = [], puffLook: number[] = [], puffTint: number[] = [];
    all.forEach((w, i) => {
      even(w.at).forEach((p, j) => data.set([...p, w.wild ?? 0], (i * STEPS + j) * 4));
      const hex = w.color ?? GOLD, c = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
      // A slower machine carries half of them.
      for (let k = 0; k < (lite ? Math.ceil(w.n / 2) : w.n); k++) {
        ride.push(i, r(), (0.75 + r() * 0.5) / w.takes);
        look.push(w.stray * (0.25 + r() ** 2 * 0.75), r(), 0.55 + r() ** 3 * 0.9);
        tint.push(...c.map((v) => v * w.glow));
      }
      for (let k = 0; w.haze && k < PUFFS; k++) {
        puff.push(i, k / PUFFS, 0.6 / w.takes);
        puffLook.push(w.haze[0], r(), 0);
        puffTint.push(...c.map((v) => v * w.haze![1]));
      }
      if (w.thread)
        for (let k = 0; k < STEPS - 1; k++)
          for (const e of [k, k + 1]) {
            line.push(i, e / (STEPS - 1), 0.62 / w.takes);
            lineTint.push(...c.map((v) => v * w.thread));
          }
    });
    tex.needsUpdate = true;
    const tower = place === "tower";
    this.u = { uWays: { value: tex }, uT: { value: 0 }, uSeen: { value: 0 }, uPx: px };
    const base = { uniforms: this.u, defines: tower ? { TOWER: 1 } : {}, transparent: true, depthWrite: false, depthTest: !tower, toneMapped: false, blending: THREE.AdditiveBlending };
    const add = (o: THREE.Points | THREE.LineSegments, sets: Record<string, number[]>, m: THREE.ShaderMaterial) => {
      const g = o.geometry;
      for (const [k, v] of Object.entries(sets)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, 3));
      o.frustumCulled = false;
      o.renderOrder = -2;
      this.group.add(o);
      this.gone.push(g, m);
    };
    const dots = new THREE.ShaderMaterial({
      ...base,
      vertexShader: `${ALONG}
        attribute vec3 aLook, aTint; varying vec4 vC;
        void main() {
          float k = fract(position.y + uT * position.z), s = aLook.y * 6.2831853;
          vec3 p = along(position.x, k);
          // Each strays on a slow path of its own.
          p += aLook.x * vec3(sin(uT * 0.31 + s), sin(uT * 0.23 + s * 2.7), sin(uT * 0.27 + s * 4.3));
          float far = wild(position.x);
          if (far > 0.0) {
            // Loose ones are let go: each wanders round the strand its own way, and the eddies carry them all.
            float apart = loose(position.x, k), t = uT * (0.10 + 0.13 * aLook.y);
            vec3 air = eddy(p, position.x);
            float a1 = s * 3.0 + t + 1.3 * air.x, a2 = s * 5.0 - t * 0.7 + 1.1 * air.z;
            p += far * apart * (0.42 * air + (0.15 + 0.85 * fract(aLook.y * 41.7)) * vec3(cos(a1) * cos(a2), sin(a1) * cos(a2), 0.9 * sin(a2)));
          }
          ${FRONT}
          float a = smoothstep(0.0, 0.08, k) * smoothstep(1.0, 0.92, k) * (0.45 + 0.55 * sin(uT * (0.5 + aLook.y) + s * 7.0)) * side * uSeen;
          vC = vec4(aTint, max(a, 0.0));
          vec4 q = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * q;
          gl_PointSize = clamp(projectionMatrix[1][1] * aLook.z * uPx * ${tower ? "62.0" : "1.0"} / -q.z, 1.6, 9.0);
        }`,
      fragmentShader: `varying vec4 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb * (exp(-d * d * 5.0) + 0.5 * smoothstep(0.4, 0.1, d)), vC.a); }`,
    });
    add(new THREE.Points(new THREE.BufferGeometry(), dots), { position: ride, aLook: look, aTint: tint }, dots);
    if (puff.length) {
      // Round puffs, not a ribbon: a ribbon this wide folds into shards where the way turns toward the eye.
      const haze = new THREE.ShaderMaterial({
        ...base,
        vertexShader: `${ALONG}
          attribute vec3 aLook, aTint; varying vec4 vC;
          void main() {
            float k = fract(position.y + uT * position.z), apart = wild(position.x) > 0.0 ? loose(position.x, k) : 0.0;
            vec3 p = drift(position.x, k);
            ${FRONT}
            // The looser, the wider and fainter.
            float wide = aLook.x * (1.0 + 2.4 * apart) * (0.85 + 0.3 * sin(uT * 0.3 + aLook.y * 6.2831853));
            vC = vec4(aTint / (1.0 + 4.5 * apart), smoothstep(0.0, 0.16, k) * smoothstep(1.0, 0.8, k) * side * uSeen);
            vec4 q = viewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * q;
            gl_PointSize = min(projectionMatrix[1][1] * 42.0 * wide * uPx / -q.z, 250.0);
          }`,
        fragmentShader: `varying vec4 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb, vC.a * max(exp(-d * d * 4.0) - 0.0183, 0.0)); }`,
      });
      add(new THREE.Points(new THREE.BufferGeometry(), haze), { position: puff, aLook: puffLook, aTint: puffTint }, haze);
    }
    if (line.length) {
      const threads = new THREE.ShaderMaterial({
        ...base,
        vertexShader: `${ALONG}
          attribute vec3 aTint; varying vec3 vC; varying vec4 vK;
          void main() {
            vec3 p = drift(position.x, position.y);
            float apart = wild(position.x) > 0.0 ? loose(position.x, position.y) : 0.0;
            ${FRONT}
            vC = aTint * (1.0 - 0.9 * apart);
            vK = vec4(position.y, position.z, fract(position.x * 0.618), side * uSeen);
            gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `uniform float uT; varying vec3 vC; varying vec4 vK;
          void main() {
            // One pulse at a time, then a rest about as long as its run.
            float head = fract(uT * vK.y + vK.z) * 2.2 - 0.1, back = head - vK.x;
            float pulse = back > 0.0 ? exp(-back * 16.0) : exp(back * 90.0);
            float ends = smoothstep(0.0, 0.12, vK.x) * smoothstep(1.0, 0.94, vK.x);
            gl_FragColor = vec4(vC * (0.55 + 2.4 * pulse), ends * vK.w);
          }`,
      });
      add(new THREE.LineSegments(new THREE.BufferGeometry(), threads), { position: line, aTint: lineTint }, threads);
    }
    this.gone.push(tex);
  }
  step(t: number, seen: number) {
    this.u.uT!.value = t;
    this.u.uSeen!.value = seen;
    this.group.visible = seen > 0.004;
  }
  dispose() {
    this.group.removeFromParent();
    for (const g of this.gone) g.dispose();
  }
}
