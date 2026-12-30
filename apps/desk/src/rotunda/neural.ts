import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DataTexture,
  Float32BufferAttribute,
  FloatType,
  Group,
  LineBasicMaterial,
  LineSegments,
  LinearMipmapLinearFilter,
  MeshBasicMaterial,
  SkinnedMesh,
  Matrix4,
  Points,
  RGBAFormat,
  Raycaster,
  ShaderMaterial,
  Vector2,
  Vector3,
  type PerspectiveCamera,
  type Scene,
} from "three";

/**
 * The Senate's neural layer (concept, Nikita 2026-12-11: the Senate "pretty much exactly how it is now in structure" with the
 * Boiler Overview's neural network, its animations and visual style added). The floor's inlaid lines and the edge wires
 * give way to a living network of gold neurons: a wavy web over the floor, a knot of neurons in each member's room colour
 * under its pod with a stalk rising to it, aisles running in to the chair, and a sparser web climbing the bowl's wall
 * into the haze. Sigil nanites sit in the knots and ride the filaments; packets of light run along them.
 * The cursor is the Boiler's lightning: now and then the neuron nearest it fires and the charge forks outward along real
 * edges, weaker at each hop; a fast swipe scatters them. When a member takes the floor its knot fires and lightning
 * carries its words to the chair (or to whoever it answers).
 */

export interface NeuralSeat {
  id: string;
  colour: string;
  alive: boolean;
  working: boolean;
  home: Vector3;
}

export interface NeuralOpts {
  scene: Scene;
  cam: PerspectiveCamera;
  host: HTMLElement;
  reduce: boolean;
  phone: boolean;
  seats: NeuralSeat[];
  atlas: CanvasTexture;
  glyphs: number;
}

export interface Neural {
  step: (dt: number, T: number, speaker: { id: string; at: Vector3 } | null, chair: Vector3) => void;
  dispose: () => void;
}

const GOLD = new Color("#c99a52");

/** The longest the build holds the page before it gives it back, in ms. */
const SLICE_MS = 10;

/**
 * Lays the web, in short pieces: about 25,000 neurons and their filaments, which in one go held the page for 1.9 s on
 * every open on Nikita's PC (timed 2026-12-30). The draws from `rnd` keep their order, so the web is the same one.
 */
export async function createNeural(o: NeuralOpts): Promise<Neural> {
  let since = performance.now();
  /** Between two pieces of the build: gives the page back once this slice is used up. */
  const breathe = async () => {
    if (performance.now() - since < SLICE_MS) return;
    await yieldNow();
    since = performance.now();
  };
  const { scene, cam, host, reduce, phone, seats } = o;
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647), (seed - 1) / 2147483646);
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
  const wave = (x: number, z: number) => 0.06 * Math.sin(0.55 * x + 0.35 * z + 0.4) + 0.04 * Math.cos(0.6 * z - 0.3 * x);
  const k = phone ? 0.55 : 1;
  const cols = seats.map((s) => new Color(s.colour).multiplyScalar(s.alive ? 1 : 0.4));

  interface N { p: Vector3; li: number; col: Color; hub: number; i: number; real: number; wall: number }
  const NODES: N[] = [];
  const add = (p: Vector3, wall = 0) => NODES.push({ p, li: -1, col: GOLD, hub: 0, i: NODES.length, real: 0, wall });
  const onFloor = (x: number, z: number, lift = 0.06) => new Vector3(x, 0.04 + wave(x, z) + Math.abs(gauss()) * lift, z);
  // the floor's web: from the podium's foot out past the members, thinning with distance
  for (let j = 0; j < 11000 * k; j++) { const a = rnd() * 6.283; const r = 2.05 + Math.pow(rnd(), 1.15) * 11; add(onFloor(Math.cos(a) * r, Math.sin(a) * r)); }
  // a bright ring of neurons round the podium's foot
  for (let j = 0; j < 700 * k; j++) { const a = rnd() * 6.283; const r = 2.0 + Math.abs(gauss()) * 0.35; add(onFloor(Math.cos(a) * r, Math.sin(a) * r, 0.03)); }
  // the podium's steps: their gold lines become rings of neurons
  for (const [r, h] of [[1.9, 0.35], [1.45, 0.75], [1.05, 1.2]] as const) for (let j = 0; j < 300 * k; j++) { const a = rnd() * 6.283; add(new Vector3(Math.cos(a) * (r + gauss() * 0.015), h + 0.01 + Math.abs(gauss()) * 0.01, Math.sin(a) * (r + gauss() * 0.015))); }
  // each member: a knot under its pod in its room's colour, a stalk rising to it, an aisle in to the chair
  seats.forEach((s) => {
    const h = s.home;
    const n = (s.working ? 360 : s.alive ? 260 : 150) * k;
    for (let j = 0; j < n; j++) add(onFloor(h.x + gauss() * 1.0, h.z + gauss() * 1.0, 0.12));
    for (let j = 0; j < 70 * k; j++) { const t = rnd(); add(new Vector3(h.x + gauss() * 0.18 * (1 - t), 0.05 + t * (h.y - 0.45), h.z + gauss() * 0.18 * (1 - t))); }
    const r0 = Math.hypot(h.x, h.z);
    for (let j = 0; j < 160 * k; j++) { const t = rnd(); const f = (2.05 + t * (r0 - 2.05)) / r0; add(onFloor(h.x * f + gauss() * 0.12, h.z * f + gauss() * 0.12, 0.03)); }
  });
  // the wall's web, climbing into the haze (it takes the place of the edge wires)
  const wallR = (y: number) => 13 + ((y + 0.5) / 22) * 11;
  for (let j = 0; j < 2600 * k; j++) { const y = 0.4 + Math.pow(rnd(), 1.3) * 11; const a = rnd() * 6.283; const r = wallR(y) - 0.4; add(new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), 1); }

  await breathe();
  // the background: the web climbs the gallery's tiers behind the members, in segments of each member's colour (the
  // Boiler Overview's regions), dense knots behind each seat, sparse bridges between, woven through the tiers' podiums
  const BG: [number, Color][] = [];
  const tierAt = (r: number) => 0.75 + ((r - 23) / 1.05) * 1.2;
  const bgNode = (a: number, r: number, c: Color) => { const y = Math.max(0.5, tierAt(r) + gauss() * 0.35); BG.push([NODES.length, c]); add(new Vector3(Math.cos(a) * r, y, Math.sin(a) * r), 1); };
  seats.forEach((s, li) => {
    const a0 = Math.atan2(s.home.z, s.home.x); const c = cols[li]!.clone().lerp(new Color("#fff1d0"), 0.12);
    const knots = 2 + (s.working ? 2 : s.alive ? 1 : 0);
    for (let kk2 = 0; kk2 < knots; kk2++) { const ka = a0 + gauss() * 0.16, kr = 24 + rnd() * 11; const nn = (s.working ? 340 : s.alive ? 240 : 120) * k;
      for (let j = 0; j < nn; j++) bgNode(ka + gauss() * 0.07, kr + gauss() * 1.3, c); }
  });
  for (let j = 0; j < 3600 * k; j++) { const a = Math.PI / 2 + Math.PI * 0.2 + rnd() * Math.PI * 1.6; const r = 22.5 + Math.pow(rnd(), 0.8) * 15;
    let best = 0, bd = 9; seats.forEach((s, li) => { const d = Math.abs(Math.atan2(Math.sin(a - Math.atan2(s.home.z, s.home.x)), Math.cos(a - Math.atan2(s.home.z, s.home.x)))); if (d < bd) { bd = d; best = li; } });
    bgNode(a, r, GOLD.clone().lerp(cols[best]!, Math.exp(-bd * bd / 0.03) * 0.8).multiplyScalar(0.8)); }

  await breathe();
  // round 6: the Senate's dome drawn in neurons, ribs rising from the gallery's rim to the oculus, rings at its courses
  { const RIBS = phone ? 16 : 28; for (let rb = 0; rb < RIBS; rb++) { const a = (rb / RIBS) * 6.283 + 0.06; const n = 150 * k;
      for (let j = 0; j < n; j++) { const t = Math.pow(rnd(), 0.9); const ph = t * Math.PI / 2; const r = 2.6 + (21 - 2.6) * Math.cos(ph), y = 2 + 17 * Math.sin(ph);
        BG.push([NODES.length, GOLD.clone().multiplyScalar(0.2)]); add(new Vector3(Math.cos(a + gauss() * 0.012) * r, y + gauss() * 0.08, Math.sin(a + gauss() * 0.012) * r), 1); } }
    for (const ph of [0.35, 0.7, 1.05, 1.32]) { const r = 2.6 + 18.4 * Math.cos(ph), y = 2 + 17 * Math.sin(ph); const n = Math.round(r * 22 * k);
      for (let j = 0; j < n; j++) { const a = rnd() * 6.283; BG.push([NODES.length, GOLD.clone().multiplyScalar(0.17)]); add(new Vector3(Math.cos(a) * r, y + gauss() * 0.05, Math.sin(a) * r), 1); } } }

  await breathe();
  // which member each neuron belongs to, and its colour: gold that warms into the room's colour near its pod
  const flat = seats.map((s) => new Vector2(s.home.x, s.home.z));
  for (const n of NODES) {
    if (n.i % 512 === 0) await breathe();
    let best = -1, bd = 1e9; const q = new Vector2(n.p.x, n.p.z);
    flat.forEach((f, i) => { const d = q.distanceToSquared(f); if (d < bd) { bd = d; best = i; } });
    const w = n.wall ? 0 : Math.exp(-bd / 1.4);
    n.li = w > 0.25 ? best : -1;
    n.col = GOLD.clone().lerp(cols[best]!, Math.min(1, w * 1.3)).multiplyScalar(n.wall ? 0.55 : 1);
  }
  await breathe();
  for (const [i, c] of BG) { NODES[i]!.col = c.clone().multiplyScalar(2.2); NODES[i]!.li = -1; }
  seats.forEach((s, li) => {
    const mine = NODES.filter((n) => n.li === li).sort((a, b) => a.p.distanceToSquared(s.home) - b.p.distanceToSquared(s.home));
    mine.slice(0, 14).forEach((n) => (n.real = 1));
    const hubs = s.working ? 9 : s.alive ? 6 : 2;
    for (let j = 0; j < hubs; j++) { const m = mine[Math.floor(rnd() * Math.min(mine.length, 160))]; if (m) m.hub = 1; }
  });
  for (let j = 0; j < 10; j++) { const a = (j / 10) * 6.283; let best: N | null = null, bd = 9; for (const n of NODES) { const d = (n.p.x - Math.cos(a) * 2.1) ** 2 + (n.p.z - Math.sin(a) * 2.1) ** 2; if (d < bd) { bd = d; best = n; } } if (best) best.hub = 1; }

  await breathe();
  // filaments, gently bent, to the nearest few; hubs throw long bursts
  const SEG = 6; const LP: number[] = [], LS: number[] = [], LPh: number[] = [], LCol: number[] = [], LIA: number[] = [], LIB: number[] = [];
  const FIL: [Vector3, Vector3, Vector3, Color, number, number][] = []; const EDGES: number[] = [];
  const ctrl = new Vector3(), q = new Vector3();
  const filament = (a: N, b: N, bright: number) => {
    const len = a.p.distanceTo(b.p);
    ctrl.copy(a.p).add(b.p).multiplyScalar(0.5).add(new Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.5, rnd() - 0.5).multiplyScalar(len * 0.4));
    FIL.push([a.p, ctrl.clone(), b.p, a.col, a.i, b.i]); EDGES.push(a.i, b.i);
    const ph = rnd(); const c = a.col.clone().lerp(b.col, 0.5).multiplyScalar(bright);
    for (let s = 0; s < SEG; s++) for (const t of [s / SEG, (s + 1) / SEG]) { const u = 1 - t; q.set(u * u * a.p.x + 2 * u * t * ctrl.x + t * t * b.p.x, Math.max(0.01, u * u * a.p.y + 2 * u * t * ctrl.y + t * t * b.p.y), u * u * a.p.z + 2 * u * t * ctrl.z + t * t * b.p.z); LP.push(q.x, q.y, q.z); LS.push(t); LPh.push(ph); LCol.push(c.r, c.g, c.b); LIA.push(a.i); LIB.push(b.i); }
  };
  // Neurons in boxes of 0.7, found by number: every neuron asks the boxes its reach touches.
  await breathe();
  const cell = 0.7, grid = new Map<number, number[]>();
  const box = (v: number) => Math.floor(v / cell) + 512;
  NODES.forEach((n, i) => { const kk = (box(n.p.x) * 1024 + box(n.p.y)) * 1024 + box(n.p.z); const g = grid.get(kk); if (g) g.push(i); else grid.set(kk, [i]); });
  for (const a of NODES) {
    if (a.i % 64 === 0) await breathe();
    const { x: px, y: py, z: pz } = a.p; const far = px * px + pz * pz > 400;
    const rad = a.hub ? 1.3 : a.wall ? (far ? 1.5 : 1.0) : 0.5; const near: [number, number][] = [];
    const x1 = box(px + rad), y1 = box(py + rad), z1 = box(pz + rad);
    for (let x = box(px - rad); x <= x1; x++) for (let y = box(py - rad); y <= y1; y++) for (let z = box(pz - rad); z <= z1; z++) {
      const g = grid.get((x * 1024 + y) * 1024 + z); if (!g) continue;
      for (const j of g) { if (j === a.i) continue; const d = a.p.distanceToSquared(NODES[j]!.p); if (d < rad * rad) near.push([j, d]); }
    }
    near.sort((x, y) => x[1] - y[1]);
    const take = a.hub ? near.filter((_, kk) => kk % 3 === 0).slice(0, 22) : near.slice(0, 3);
    for (const [j] of take) { if (!a.hub && j < a.i) continue; filament(a, NODES[j]!, a.hub ? 1.05 : a.wall ? (far ? 0.9 : 0.55) : 0.8); }
  }
  await breathe();

  const PN = NODES.length, PW = 256, PH = Math.ceil(PN / PW);
  const offData = new Float32Array(PW * PH * 4), velP = new Float32Array(PN * 3);
  const offTex = new DataTexture(offData, PW, PH, RGBAFormat, FloatType); offTex.needsUpdate = true;
  const uni = { time: { value: 0 }, pr: { value: 1 }, offTex: { value: offTex }, offW: { value: PW }, offH: { value: PH }, spkC: { value: new Vector3(0, -99, 0) }, spkOn: { value: 0 } };
  const LIB_GL = `uniform float time, offW, offH, spkOn; uniform vec3 spkC; uniform sampler2D offTex;
    float excAt(float i) { if (i < 0.0) return 0.0; return texture2D(offTex, vec2((mod(i, offW) + 0.5) / offW, (floor(i / offW) + 0.5) / offH)).w; }
    vec3 offAt(float i) { if (i < 0.0) return vec3(0.0); return texture2D(offTex, vec2((mod(i, offW) + 0.5) / offW, (floor(i / offW) + 0.5) / offH)).xyz; }
    vec3 wv(vec3 p) { p.y += (0.025 * sin(p.x * 0.9 + time * 0.16) + 0.015 * sin(p.z * 1.7 + time * 0.23)) * smoothstep(0.6, 0.0, p.y); return p; }
    float spk(vec3 p) { vec2 d = p.xz - spkC.xz; return 1.0 + spkOn * 1.3 * exp(-dot(d, d) / 1.6); }
    float fade(float z) { return exp(-z * 0.03) * smoothstep(1.0, 3.0, z); }`;

  const group = new Group(); scene.add(group);
  const lgeo = new BufferGeometry();
  lgeo.setAttribute("position", new Float32BufferAttribute(LP, 3)); await breathe();
  lgeo.setAttribute("s", new Float32BufferAttribute(LS, 1)); await breathe();
  lgeo.setAttribute("ph", new Float32BufferAttribute(LPh, 1)); await breathe();
  lgeo.setAttribute("color", new Float32BufferAttribute(LCol, 3)); await breathe();
  lgeo.setAttribute("ia", new Float32BufferAttribute(LIA, 1)); await breathe();
  lgeo.setAttribute("ib", new Float32BufferAttribute(LIB, 1)); await breathe();
  const lineMat = new ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute float s, ph, ia, ib; attribute vec3 color; varying float vS, vPh, vF; varying vec3 vC; ${LIB_GL}
      void main() { vS = s; vPh = ph; vec3 p = wv(position) + mix(offAt(ia), offAt(ib), s); float ex = max(excAt(ia), excAt(ib)); p.y += ex * 0.05; vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vC = mix(color, vec3(1.0, 0.95, 0.8), min(1.0, ex * 0.9)); vF = fade(-mv.z) * spk(p) * (1.0 + ex * 5.5); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float time; varying float vS, vPh, vF; varying vec3 vC;
      void main() { float head = fract(time * (0.06 + vPh * 0.1) + vPh); float pulse = smoothstep(0.09, 0.0, abs(vS - head)) * step(0.55, vPh);
        float a = (0.32 + pulse * 1.0) * vF; gl_FragColor = vec4(vC * (0.75 + pulse * 1.3) * a, a); }` });
  group.add(new LineSegments(lgeo, lineMat));
  await breathe();

  const NP: number[] = [], NC: number[] = [], NR: number[] = [], NS: number[] = [], NH: number[] = [], NI: number[] = [];
  for (const n of NODES) { NP.push(n.p.x, n.p.y, n.p.z); const c = n.real ? n.col.clone().lerp(new Color("#fff1d0"), 0.35) : n.col; NC.push(c.r, c.g, c.b); NR.push(rnd()); NS.push(n.hub ? 7 : n.real ? 3.6 : n.wall ? (n.p.x * n.p.x + n.p.z * n.p.z > 400 ? 2.8 + rnd() * 1.2 : 2.0) : 1.5 + rnd() * 1.6); NH.push(n.hub); NI.push(n.i); }
  const ngeo = new BufferGeometry();
  ngeo.setAttribute("position", new Float32BufferAttribute(NP, 3)); ngeo.setAttribute("color", new Float32BufferAttribute(NC, 3)); ngeo.setAttribute("rnd", new Float32BufferAttribute(NR, 1)); ngeo.setAttribute("size", new Float32BufferAttribute(NS, 1)); ngeo.setAttribute("hub", new Float32BufferAttribute(NH, 1)); ngeo.setAttribute("nid", new Float32BufferAttribute(NI, 1));
  const nodeMat = new ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute vec3 color; attribute float rnd, size, hub, nid; uniform float pr; varying vec3 vC; varying float vA, vHub; ${LIB_GL}
      void main() { vec3 p = wv(position) + offAt(nid); float ex = excAt(nid); p.y += ex * 0.05; vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float tw = 0.7 + 0.3 * sin(time * (0.3 + rnd * 0.7) + rnd * 40.0); vC = mix(color, vec3(1.0, 0.95, 0.8), ex * 0.6); vHub = hub;
        vA = 1.5 * tw * (1.0 + ex * 3.2) * fade(-mv.z) * spk(p);
        gl_PointSize = min(size * pr * (1.0 + ex * 0.35) * 70.0 / -mv.z, 14.0 * pr); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA, vHub;
      void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); float core = exp(-r * 60.0); float halo = exp(-r * 8.0) * 0.45;
        float star = vHub * (exp(-abs(d.x) * 60.0) * exp(-abs(d.y) * 5.0) + exp(-abs(d.y) * 60.0) * exp(-abs(d.x) * 5.0)) * 0.9;
        float a = (core + halo + star) * vA; vec3 c = mix(vC, vec3(1.0, 0.96, 0.86), core * 0.55); gl_FragColor = vec4(c * a, a); }` });
  group.add(new Points(ngeo, nodeMat));

  await breathe();
  // sigil nanites: ingrained in the knots (centre-weighted) and riding the filaments
  {
    const GN = Math.round(9000 * k), A: number[] = [], B: number[] = [], Cc: number[] = [], K: number[] = [], G: number[] = [], Col: number[] = [], Rr: number[] = [], IA: number[] = [], IB: number[] = [];
    for (let i = 0; i < GN; i++) {
      if (i < GN * 0.5) { const n = NODES[Math.floor(rnd() * PN)]!; if (n.wall || (n.li < 0 && rnd() > 0.12)) { i--; continue; } A.push(n.p.x, n.p.y, n.p.z); B.push(0, 0, 0); Cc.push(0, 0, 0); K.push(0); IA.push(n.i); IB.push(-1); const c = n.col.clone().lerp(new Color("#fff3d6"), 0.25); Col.push(c.r, c.g, c.b); }
      else { const f = FIL[Math.floor(rnd() * FIL.length)]!; A.push(f[0].x, f[0].y, f[0].z); B.push(f[2].x, f[2].y, f[2].z); Cc.push(f[1].x, f[1].y, f[1].z); K.push(1); IA.push(f[4]); IB.push(f[5]); const c = f[3].clone().lerp(new Color("#fff3d6"), 0.3); Col.push(c.r, c.g, c.b); }
      G.push(Math.floor(rnd() * o.glyphs)); Rr.push(rnd());
    }
    const g = new BufferGeometry();
    ([["position", A, 3], ["b", B, 3], ["c", Cc, 3], ["kind", K, 1], ["g", G, 1], ["color", Col, 3], ["rnd", Rr, 1], ["ia", IA, 1], ["ib", IB, 1]] as const).forEach(([n, a, s]) => g.setAttribute(n, new Float32BufferAttribute(a as number[], s)));
    const cols8 = 8, rows = 8;
    group.add(new Points(g, new ShaderMaterial({ uniforms: { ...uni, atlas: { value: o.atlas } }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `attribute vec3 b, c, color; attribute float kind, g, rnd, ia, ib; uniform float pr; varying vec3 vC; varying float vA, vG; ${LIB_GL}
        void main() { vec3 p; vec3 of; if (kind < 0.5) { p = position; of = offAt(ia); } else { float t = fract(time * (0.025 + rnd * 0.05) + rnd); float u = 1.0 - t; p = u * u * position + 2.0 * u * t * c + t * t * b; of = mix(offAt(ia), offAt(ib), t); }
          p = wv(p) + of; float ex = kind < 0.5 ? excAt(ia) : max(excAt(ia), excAt(ib)); vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vC = color; vG = mod(g + floor(time * (0.12 + rnd * 0.4)), ${o.glyphs}.0);
          vA = (1.0 + ex * 2.0) * (0.5 + 0.5 * rnd) * (0.6 + 0.4 * sin(time * 2.0 + rnd * 30.0)) * fade(-mv.z) * spk(p);
          gl_PointSize = min((0.8 + rnd * 0.4) * pr * 75.0 / -mv.z, 16.0 * pr); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform sampler2D atlas; varying vec3 vC; varying float vA, vG;
        void main() { vec2 cell = vec2(mod(vG, ${cols8}.0), floor(vG / ${cols8}.0)); vec2 uv = vec2((cell.x + gl_PointCoord.x) / ${cols8}.0, 1.0 - (cell.y + gl_PointCoord.y) / ${rows}.0); float a = texture2D(atlas, uv).a * vA; gl_FragColor = vec4(vC * a, a); }` })));
  }

  await breathe();
  // packets: bright comets with short tails racing along the filaments
  {
    const PK = Math.round(90 * k), TAIL = 7, P: number[] = [], B: number[] = [], Cc: number[] = [], Ph: number[] = [], Tl: number[] = [], Col: number[] = [];
    for (let i = 0; i < PK; i++) { const f = FIL[Math.floor(rnd() * FIL.length)]!; const ph = rnd(); const c = f[3].clone().lerp(new Color("#fff6e0"), 0.55); for (let t = 0; t < TAIL; t++) { P.push(f[0].x, f[0].y, f[0].z); B.push(f[2].x, f[2].y, f[2].z); Cc.push(f[1].x, f[1].y, f[1].z); Ph.push(ph); Tl.push(t); Col.push(c.r, c.g, c.b); } }
    const g = new BufferGeometry();
    ([["position", P, 3], ["b", B, 3], ["c", Cc, 3], ["ph", Ph, 1], ["tl", Tl, 1], ["color", Col, 3]] as const).forEach(([n, a, s]) => g.setAttribute(n, new Float32BufferAttribute(a as number[], s)));
    group.add(new Points(g, new ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `attribute vec3 b, c, color; attribute float ph, tl; uniform float pr; varying float vA; varying vec3 vC; ${LIB_GL}
        void main() { float run = fract(time * (0.08 + ph * 0.08) + ph * 13.0) * 3.0; float t = clamp(run - tl * 0.012, 0.0, 1.0); float u = 1.0 - t; vec3 p = wv(u * u * position + 2.0 * u * t * c + t * t * b);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = (run < 1.0 ? 1.0 : 0.0) * (1.0 - tl / 7.0) * sin(min(run, 1.0) * 3.1416) * fade(-mv.z); vC = color;
          gl_PointSize = (tl < 0.5 ? 5.0 : 3.2 - tl * 0.3) * pr * 34.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying float vA; varying vec3 vC; void main() { vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 16.0) * vA; gl_FragColor = vec4(vC * a * 1.8, a); }` })));
  }

  // bokeh: a few soft discs of out-of-focus gold and blue hanging in the air
  {
    const BN = phone ? 60 : 140, P: number[] = [], Cc: number[] = [], Rr: number[] = [];
    for (let i = 0; i < BN; i++) { const a = rnd() * 6.283, r = 3 + rnd() * 14; P.push(Math.cos(a) * r, 0.5 + rnd() * 9, Math.sin(a) * r); const c = new Color(rnd() < 0.72 ? (rnd() < 0.5 ? "#e0a44e" : "#b8823e") : "#3b5c9e"); Cc.push(c.r, c.g, c.b); Rr.push(rnd()); }
    const g = new BufferGeometry(); g.setAttribute("position", new Float32BufferAttribute(P, 3)); g.setAttribute("color", new Float32BufferAttribute(Cc, 3)); g.setAttribute("rnd", new Float32BufferAttribute(Rr, 1));
    group.add(new Points(g, new ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: `attribute vec3 color; attribute float rnd; uniform float pr, time; varying vec3 vC; varying float vA;
        void main() { vec3 p = position + vec3(sin(time * 0.07 + rnd * 9.0) * 0.3, sin(time * 0.12 + rnd * 20.0) * 0.2, 0.0); vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vC = color; vA = (0.05 + 0.08 * rnd) * smoothstep(1.0, 4.0, -mv.z); gl_PointSize = (60.0 + rnd * 120.0) * pr * 4.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; void main() { float r = length(gl_PointCoord - 0.5); float disc = smoothstep(0.5, 0.44, r); float rim = smoothstep(0.5, 0.45, r) - smoothstep(0.45, 0.38, r); float a = (disc * 0.7 + rim * 0.6) * vA; gl_FragColor = vec4(vC * a, a); }` })));
  }

  // lightning: words carried from the speaker to whoever it addresses
  const BOLT = 3, SEGS = 30, boltPos = new Float32Array(BOLT * SEGS * 2 * 3), boltGeo = new BufferGeometry();
  boltGeo.setAttribute("position", new BufferAttribute(boltPos, 3));
  const boltMat = new LineBasicMaterial({ color: new Color("#ffd88f"), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false });
  group.add(new LineSegments(boltGeo, boltMat));
  let bolt: { a: Vector3; b: Vector3; at: number } | null = null;
  const drawBolt = () => { if (!bolt) return; let off = 0; for (let b = 0; b < BOLT; b++) { const bend = new Vector3(gauss() * 0.5, Math.abs(gauss()) * 0.8 + 0.6, gauss() * 0.5); let prev = bolt.a.clone();
    for (let s = 1; s <= SEGS; s++) { const t = s / SEGS; const p = bolt.a.clone().lerp(bolt.b, t).addScaledVector(bend, Math.sin(t * Math.PI)); if (s < SEGS) p.add(new Vector3(gauss(), gauss(), gauss()).multiplyScalar(0.1 * (b ? 0.7 : 1))); boltPos.set([prev.x, prev.y, prev.z, p.x, p.y, p.z], off); off += 6; prev = p; } }
    boltGeo.attributes.position!.needsUpdate = true; };

  await breathe();
  // ---- physics: each neuron a little mass on a spring; the cursor and the speakers fire them ----
  const HOMEP = new Float32Array(PN * 3); NODES.forEach((n, i) => HOMEP.set([n.p.x, n.p.y, n.p.z], i * 3));
  const NE = EDGES.length / 2, MASS = new Float32Array(PN), REFR = new Float32Array(PN), ACC = new Float32Array(PN * 3);
  for (let i = 0; i < PN; i++) MASS[i] = 0.5 + rnd() * 1.3;
  const DEG = new Int32Array(PN + 1); for (let e = 0; e < NE * 2; e++) DEG[EDGES[e]! + 1]!++; for (let i = 0; i < PN; i++) DEG[i + 1]! += DEG[i]!;
  const ADJ = new Int32Array(NE * 2), fillA = DEG.slice(0, PN); for (let e = 0; e < NE; e++) { const a = EDGES[e * 2]!, b = EDGES[e * 2 + 1]!; ADJ[fillA[a]!++] = b; ADJ[fillA[b]!++] = a; }
  type Q = [number, number, number, number, number, number, number, Vector3 | null];
  let QUEUE: Q[] = []; let restless = 0;
  // only the neurons in motion are simulated: the rest of the web costs nothing until something touches it
  const ACT = new Uint8Array(PN); let LIST: number[] = [];
  const wake = (i: number) => { if (!ACT[i]) { ACT[i] = 1; LIST.push(i); } };
  const fire = (i: number, e: number, ix: number, iy: number, iz: number, oi = i, aim: Vector3 | null = null) => {
    const kk = i * 4, j = i * 3; offData[kk + 3] = Math.max(offData[kk + 3]!, e); REFR[i] = 2.2; wake(i); velP[j]! += ix * e; velP[j + 1]! += iy * e; velP[j + 2]! += iz * e; restless = 1;
    const n = DEG[i + 1]! - DEG[i]!; if (!n || e < 0.2) return; const ox0 = HOMEP[oi * 3]!, oz0 = HOMEP[oi * 3 + 2]!;
    const score = aim ? (m: number) => -((HOMEP[m * 3]! - aim.x) ** 2 + (HOMEP[m * 3 + 2]! - aim.z) ** 2) : (m: number) => (HOMEP[m * 3]! - ox0) ** 2 + (HOMEP[m * 3 + 2]! - oz0) ** 2;
    const forks = Math.random() < 0.22 ? 2 + (Math.random() < 0.25 ? 1 : 0) : 1;
    for (let f = 0; f < forks; f++) { let nb = ADJ[DEG[i]! + Math.floor(Math.random() * n)]!; for (let c = 0; c < 2; c++) { const alt = ADJ[DEG[i]! + Math.floor(Math.random() * n)]!; if (score(alt) > score(nb)) nb = alt; } if (REFR[nb]! > 0) continue; REFR[nb] = 0.05; QUEUE.push([nb, e * (aim ? 0.955 : 0.915 + Math.random() * 0.05), 0.025 + Math.random() * 0.05, ix * 0.7 + (Math.random() - 0.5) * 0.3 * e, iy * 0.7, iz * 0.7 + (Math.random() - 0.5) * 0.3 * e, oi, aim]); }
  };
  await breathe();
  const seatNodes = seats.map((_, li) => NODES.filter((n) => n.li === li && n.real).map((n) => n.i));
  const strike = (li: number, aim: Vector3) => { const m = seatNodes[li]!; for (let s = 0; s < 4; s++) { const i = m[Math.floor(Math.random() * m.length)]; if (i !== undefined) fire(i, 1.1, 0, 0.04, 0, i, s < 2 ? aim : null); } };

  // the cursor, in the scene's space
  const mouse = new Vector2(); let over = false, moved = false;
  const onMove = (e: PointerEvent) => { const r = host.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); over = true; moved = true; };
  const onLeave = () => (over = false);
  let tap = false; const onDown = (e: PointerEvent) => { if (e.button === 0) { onMove(e); tap = true; restless = 1; } };
  host.addEventListener("pointerdown", onDown);
  // the Boiler's spotlight borders: each panel's edge lights where the cursor is
  const SPOT = ".rt-sound, .rt-docket > .td-ni";
  const onDoc = (e: PointerEvent) => { for (const el of document.querySelectorAll<HTMLElement>(SPOT)) { const r = el.getBoundingClientRect(); el.style.setProperty("--mx", `${e.clientX - r.left}px`); el.style.setProperty("--my", `${e.clientY - r.top}px`); } };
  document.addEventListener("pointermove", onDoc, { passive: true });
  host.addEventListener("pointermove", onMove); host.addEventListener("pointerleave", onLeave);
  const ray = new Raycaster(); const rO = new Vector3(), rD = new Vector3(), lastAim = new Vector3(), cVel = new Vector3(), tmpA = new Vector3(); let haveAim = false, sinceStrike = 0;
  const physics = (dt: number) => {
    if (reduce || dt <= 0) return;
    let moving = false;
    if (over) { ray.setFromCamera(mouse, cam); rO.copy(ray.ray.origin); rD.copy(ray.ray.direction); const tHit = (0.1 - rO.y) / (rD.y || -1e-4); tmpA.copy(rO).addScaledVector(rD, tHit);
      if (haveAim && moved) cVel.lerp(tmpA.clone().sub(lastAim).multiplyScalar(1 / dt), 0.35); else cVel.multiplyScalar(0.85); lastAim.copy(tmpA); haveAim = true; moved = false; moving = cVel.lengthSq() > 0.004; }
    else { haveAim = false; cVel.multiplyScalar(0.8); }
    if (tap && haveAim) { tap = false; const cand: number[] = [];
      for (let i = 0; i < PN; i++) { const ddx = HOMEP[i * 3]! - lastAim.x, ddz = HOMEP[i * 3 + 2]! - lastAim.z; if (ddx * ddx + ddz * ddz < 0.5 && HOMEP[i * 3 + 1]! < 0.6) cand.push(i); }
      for (let s = 0; s < Math.min(12, cand.length); s++) { const i = cand[Math.floor(Math.random() * cand.length)]!; const ddx = HOMEP[i * 3]! - lastAim.x, ddz = HOMEP[i * 3 + 2]! - lastAim.z, l = Math.hypot(ddx, ddz) + 1e-3; REFR[i] = 0; fire(i, 1.6, (ddx / l) * 0.5, 0.25, (ddz / l) * 0.5); } }
    if (!moving && restless <= 0 && !QUEUE.length) return;
    const sp = Math.min(cVel.length(), 14), ox = rO.x, oy = rO.y, oz = rO.z, dx = rD.x, dy = rD.y, dz = rD.z; let energy = 0;
    const g = Math.pow(Math.min(sp / 11, 1), 3), blast = 0.03 + 14 * g;
    for (const i of LIST) { ACC[i * 3] = 0; ACC[i * 3 + 1] = 0; ACC[i * 3 + 2] = 0; } sinceStrike += dt;
    if (moving) { let best = -1, bd = 0.09; const fast = g > 0.05;
      for (let i = 0; i < PN; i++) { const j = i * 3, kk = i * 4; const wx = HOMEP[j]! + offData[kk]! - ox, wy = HOMEP[j + 1]! + offData[kk + 1]! - oy, wz = HOMEP[j + 2]! + offData[kk + 2]! - oz; const al = wx * dx + wy * dy + wz * dz; const qx = wx - dx * al, qy = wy - dy * al, qz = wz - dz * al; const d2 = qx * qx + qy * qy + qz * qz;
        if (d2 < bd && REFR[i]! <= 0) { bd = d2; best = i; }
        if (fast && d2 < 0.04 + 0.1 * g) { const f = Math.exp(-d2 / (0.016 + 0.08 * g)) * (0.5 + Math.random()); const inv2 = 1 / Math.sqrt(d2 + 1e-4), im = f / MASS[i]!; if (!ACT[i]) { wake(i); ACC[j] = 0; ACC[j + 1] = 0; ACC[j + 2] = 0; } ACC[j]! += (cVel.x * 0.8 * g + qx * inv2 * blast) * im; ACC[j + 1]! += (qy * inv2 * blast * 0.4 + blast * 0.15) * im; ACC[j + 2]! += (cVel.z * 0.8 * g + qz * inv2 * blast) * im; } }
      const every = 0.1 - Math.min(sp, 9) * 0.008;
      if (best >= 0 && sinceStrike > every * (0.5 + Math.random())) { sinceStrike = 0; const u = 0.05 + 0.2 * g; fire(best, 1.5, (cVel.x * u) / Math.max(sp, 0.3), 0.03, (cVel.z * u) / Math.max(sp, 0.3)); } }
    if (QUEUE.length) { const next: Q[] = []; for (const qq of QUEUE) { qq[2] -= dt; if (qq[2] <= 0) fire(qq[0], qq[1], qq[3], qq[4], qq[5], qq[6], qq[7]); else next.push(qq); } QUEUE = next.length > 4000 ? next.slice(-4000) : next; }
    const Kc = 6, L0 = LIST.length;
    for (let li = 0; li < L0; li++) { const a = LIST[li]!, ka = a * 4, ja = a * 3;
      for (let q2 = DEG[a]!; q2 < DEG[a + 1]!; q2++) { const b = ADJ[q2]!, kb = b * 4; const ddx = offData[kb]! - offData[ka]!, ddy = offData[kb + 1]! - offData[ka + 1]!, ddz = offData[kb + 2]! - offData[ka + 2]!;
        ACC[ja]! += (ddx * Kc) / MASS[a]!; ACC[ja + 1]! += (ddy * Kc) / MASS[a]!; ACC[ja + 2]! += (ddz * Kc) / MASS[a]!;
        if (!ACT[b] && ddx * ddx + ddy * ddy + ddz * ddz > 4e-4) { wake(b); ACC[b * 3] = 0; ACC[b * 3 + 1] = 0; ACC[b * 3 + 2] = 0; } } }
    const K = 1.4, damp = Math.exp(-2.4 * dt), fadeE = Math.exp(-3.2 * dt); const keep: number[] = [];
    for (const i of LIST) { const j = i * 3, kk = i * 4;
      const ax = ACC[j]! - (K * offData[kk]!) / MASS[i]!, ay = ACC[j + 1]! - (K * offData[kk + 1]!) / MASS[i]!, az = ACC[j + 2]! - (K * offData[kk + 2]!) / MASS[i]!;
      const vx = (velP[j]! + ax * dt) * damp, vy = (velP[j + 1]! + ay * dt) * damp, vz = (velP[j + 2]! + az * dt) * damp; velP[j] = vx; velP[j + 1] = vy; velP[j + 2] = vz;
      let nx = offData[kk]! + vx * dt, ny = offData[kk + 1]! + vy * dt, nz = offData[kk + 2]! + vz * dt; const m = nx * nx + ny * ny + nz * nz; if (m > 1.0) { const sc = 1 / Math.sqrt(m); nx *= sc; ny *= sc; nz *= sc; }
      const ex0 = offData[kk + 3]! * fadeE, ex = ex0 < 0.01 ? 0 : ex0; if (REFR[i]! > 0) REFR[i]! -= dt;
      const en = m + vx * vx + vy * vy + vz * vz + ex; energy += en;
      if (en < 2e-6 && REFR[i]! <= 0) { offData[kk] = 0; offData[kk + 1] = 0; offData[kk + 2] = 0; offData[kk + 3] = 0; velP[j] = 0; velP[j + 1] = 0; velP[j + 2] = 0; ACT[i] = 0; }
      else { offData[kk] = nx; offData[kk + 1] = ny; offData[kk + 2] = nz; offData[kk + 3] = ex; keep.push(i); } }
    LIST = keep;
    offTex.needsUpdate = true; void energy; restless = LIST.length || QUEUE.length ? 1 : 0;
  };

  let lastSpeaker: string | null = null; let spkT = -9; let T0 = 0;
  const inv = new Matrix4();
  void inv;
  return {
    step(dt, T, speaker, chair) {
      T0 = T; uni.time.value = reduce ? 0 : T; uni.pr.value = canvasDpr();
      const id = speaker?.id ?? null;
      if (id && id !== lastSpeaker) {
        spkT = T; const li = seats.findIndex((s) => s.id === id);
        const from = speaker!.at.clone(); from.y -= 0.3;
        const to = id === "kernel" ? new Vector3(0, 0.2, 2.2) : chair.clone();
        if (!reduce) { bolt = { a: from, b: id === "kernel" ? from.clone().setY(0.1) : to, at: T }; drawBolt(); }
        if (li >= 0) strike(li, new Vector3(0, 0, 0)); else { const ring = NODES.filter((n) => !n.wall && Math.hypot(n.p.x, n.p.z) < 2.6); for (let s = 0; s < 6; s++) { const n = ring[Math.floor(Math.random() * ring.length)]; if (n) fire(n.i, 1.1, 0, 0.04, 0); } }
        uni.spkC.value.copy(li >= 0 ? seats[li]!.home : new Vector3(0, 0, 0));
      }
      lastSpeaker = id;
      const age = T - spkT; uni.spkOn.value = id ? Math.min(1, age * 3) * Math.exp(-Math.max(0, age - 3) * 0.4) : uni.spkOn.value * 0.97;
      if (bolt) { const a = T0 - bolt.at; const f = a < 0.5 ? (a < 0.08 || (a > 0.16 && a < 0.24) || (a > 0.32 && a < 0.38) ? 1 : 0.25) * (1 - a / 0.5) : 0; boltMat.opacity = f * 0.8; if (a > 0.14 && a < 0.18) drawBolt(); if (a > 0.6) bolt = null; }
      else boltMat.opacity = 0;
      physics(dt);
    },
    dispose() {
      host.removeEventListener("pointermove", onMove); host.removeEventListener("pointerleave", onLeave); host.removeEventListener("pointerdown", onDown); document.removeEventListener("pointermove", onDoc);
      scene.remove(group); group.traverse((x) => { const m = x as unknown as { geometry?: { dispose: () => void }; material?: { dispose: () => void } }; m.geometry?.dispose(); m.material?.dispose(); }); offTex.dispose();
    },
  };
}

export const NEURAL_ATLAS_FILTER = LinearMipmapLinearFilter;

/**
 * A member drawn in nanites (concept, Nikita 2026-12-11: "take that model and break it down into nanites and neural network
 * pieces ... look so much like the original model, just almost translucent and made of nanites, kind of almost wireframed,
 * but still pretty physical"). The can stays, glassy and faint, so it still reads as a body; over it a fine wireframe of its
 * own mesh in gold, a skin of sigil nanites and points sampled from its surface, and a web of filaments joining each point
 * to its nearest neighbours. All of it rides the skeleton, so every gesture, bob and turn the member makes, the nanites make.
 */
export interface NaniteBody { step: (T: number) => void; /** Its light, for a can that changes hands (the call's stage). */ tint: (colour: string | null) => void }
export function naniteBody(sk: SkinnedMesh, mat: import("three").MeshStandardMaterial, colour: string | null, atlas: CanvasTexture, scene: Scene, n: number, reduce: boolean, salt = 0): NaniteBody {
  let seed = 101 + n + salt * 977;
  const rnd = () => ((seed = (seed * 16807) % 2147483647), (seed - 1) / 2147483646);
  // the body: glass, so it keeps its shape and colours but you see the nanites through it
  mat.transparent = true;
  mat.opacity = 0.7;
  // round 9 (Nikita: "none of it's opaque"): glass with a fresnel, so where the can faces you (the head and face most of
  // all) you see through it to its nanites and the room, and only its silhouette keeps the colour and shape
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>",
      "{ float fr = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition))); diffuseColor.a *= mix(0.22, 1.0, pow(fr, 1.6)); }\n#include <opaque_fragment>");
  };
  mat.customProgramCacheKey = () => "nanite-glass";
  mat.needsUpdate = true;
  mat.depthWrite = true;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = 2;
  mat.polygonOffsetUnits = 2;
  // a fine wireframe of the mesh itself, in gold
  const wireMat = new MeshBasicMaterial({ color: new Color("#e7c58a"), wireframe: true, transparent: true, opacity: 0.06, blending: AdditiveBlending, depthWrite: false });
  const wire = new SkinnedMesh(sk.geometry, wireMat);
  // Its middle is the body's, already found (three would skin every vertex again to find it).
  wire.boundingSphere = sk.boundingSphere?.clone() ?? null;
  wire.bind(sk.skeleton, sk.bindMatrix);
  wire.position.copy(sk.position); wire.quaternion.copy(sk.quaternion); wire.scale.copy(sk.scale);
  wire.frustumCulled = false;
  sk.parent?.add(wire);
  // the points: sampled from the surface, spread evenly
  const pos = sk.geometry.getAttribute("position");
  const count = pos.count;
  const N = Math.min(count, n);
  const pick: number[] = []; const seen = new Set<number>();
  while (pick.length < N) { const i = Math.floor(rnd() * count); if (!seen.has(i)) { seen.add(i); pick.push(i); } }
  const P = new Float32Array(N * 3), G = new Float32Array(N), Rr = new Float32Array(N), K = new Float32Array(N);
  for (let j = 0; j < N; j++) { G[j] = Math.floor(rnd() * 32); Rr[j] = rnd(); K[j] = rnd() < 0.3 ? 1 : 0; }
  // neighbours at the bind pose: each point to its two nearest
  const bindP = pick.map((i) => new Vector3().fromBufferAttribute(pos, i));
  const pairs: number[] = [];
  for (let a = 0; a < N; a++) { let b1 = -1, b2 = -1, d1 = 1e9, d2 = 1e9; for (let b = 0; b < N; b++) { if (b === a) continue; const d = bindP[a]!.distanceToSquared(bindP[b]!); if (d < d1) { d2 = d1; b2 = b1; d1 = d; b1 = b; } else if (d < d2) { d2 = d; b2 = b; } } if (b1 > a) pairs.push(a, b1); if (b2 > a) pairs.push(a, b2); }
  const LPos = new Float32Array(pairs.length * 3);
  const g = new BufferGeometry(); const pa = new BufferAttribute(P, 3); g.setAttribute("position", pa); g.setAttribute("g", new BufferAttribute(G, 1)); g.setAttribute("rnd", new BufferAttribute(Rr, 1)); g.setAttribute("kind", new BufferAttribute(K, 1));
  const lit = (c: string | null) => new Color(c ?? "#f2cf8a").lerp(new Color("#f2cf8a"), 0.45);
  const tint = lit(colour);
  const uni = { time: { value: 0 }, atlas: { value: atlas }, tint: { value: tint }, pr: { value: canvasDpr() } };
  const pts = new Points(g, new ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `attribute float g, rnd, kind; uniform float time, pr; varying float vA, vG, vK;
      void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vK = kind; vG = mod(g + floor(time * (0.15 + rnd * 0.4)), 32.0);
        vA = (0.45 + 0.55 * step(0.25, fract(time * (0.3 + rnd * 0.9) + rnd * 7.0))) * (0.55 + 0.45 * rnd);
        gl_PointSize = (kind > 0.5 ? 0.13 : 0.065) * pr * 900.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D atlas; uniform vec3 tint; varying float vA, vG, vK;
      void main() { float a; if (vK > 0.5) { vec2 cell = vec2(mod(vG, 8.0), floor(vG / 8.0)); vec2 uv = vec2((cell.x + gl_PointCoord.x) / 8.0, 1.0 - (cell.y + gl_PointCoord.y) / 8.0); a = texture2D(atlas, uv).a; }
        else { vec2 d = gl_PointCoord - 0.5; a = exp(-dot(d, d) * 22.0); }
        a *= vA; gl_FragColor = vec4(mix(tint, vec3(1.0, 0.95, 0.85), 0.4) * a * 1.4, a); }` }));
  pts.frustumCulled = false;
  const lg = new BufferGeometry(); const la = new BufferAttribute(LPos, 3); lg.setAttribute("position", la);
  const links = new LineSegments(lg, new LineBasicMaterial({ color: tint, transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false }));
  links.frustumCulled = false;
  pts.renderOrder = links.renderOrder = 30;
  scene.add(pts, links);
  const v = new Vector3();
  let tick = 0;
  return {
    tint(c) {
      tint.copy(lit(c));
      links.material.color.copy(tint);
    },
    step(T) {
      uni.time.value = reduce ? 0 : T;
      if (!sk.visible || !sk.parent?.visible) { pts.visible = links.visible = false; return; }
      pts.visible = links.visible = true;
      if ((tick++ + salt) % 3 !== 0 && !reduce) return; // every third frame, staggered across the members, is plenty for the skin
      sk.updateMatrixWorld();
      for (let j = 0; j < N; j++) { v.fromBufferAttribute(pos, pick[j]!); sk.applyBoneTransform(pick[j]!, v); v.applyMatrix4(sk.matrixWorld); P[j * 3] = v.x; P[j * 3 + 1] = v.y; P[j * 3 + 2] = v.z; }
      for (let e = 0; e < pairs.length; e++) { const s = pairs[e]! * 3; LPos[e * 3] = P[s]!; LPos[e * 3 + 1] = P[s + 1]!; LPos[e * 3 + 2] = P[s + 2]!; }
      pa.needsUpdate = true; la.needsUpdate = true;
    },
  };
}
