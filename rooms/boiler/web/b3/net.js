/* Boiler Room 2.0 > Overview (#1341): the neural boiler network, in three.js. Ported from the concept Nikita approved
   on 2026-12-10 22:56Z ("that's perfect"): a wide wavy plane of gold plexus, seven regions tinted by their live health,
   sigil nanites, fog, lightning strikes from the cursor, WASD to fly. The regions, their sizes, faults and tags come in
   from the live feeds (B3.tsx); nothing in here is sample data. Behind an inner page it idles at half resolution. */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { isLite } from "@ceo/engine/web/lite.ts";
import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { readyFirst } from "@ceo/engine/web/readyFirst.ts";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

export function mountNet(host, canvas, tagsBox, regions, opts = {}) {
const OFF = []; const on = (t, ev, f, o) => { t.addEventListener(ev, f, o); OFF.push(() => t.removeEventListener(ev, f, o)); };
let dead = false, W = 1, H0 = 1, OX = 0, OY = 0;
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647), (seed - 1) / 2147483646);
const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
const C = (h) => new THREE.Color(h);

// seven regions spread along one wide, wavy network; health tints each one
const AT = { controls: [-4.4, 0, 0.9], map: [-2.0, 0, -1.4], security: [0.6, 0, -2.6], governance: [0.0, 0, 1.3], compliance: [2.9, 0, -0.6], tokenomics: [4.8, 0, 1.4], cortex: [-2.6, 0, 2.15] };
const R = regions.map((r) => ({ ...r, at: AT[r.id] }));
const H = (x, z) => 0.55 * Math.sin(0.55 * x + 0.35 * z + 0.4) + 0.3 * Math.cos(0.6 * z - 0.3 * x) + 0.12 * Math.sin(1.3 * x - 0.9 * z); R.forEach((r) => { r.v = new THREE.Vector3(r.at[0], H(r.at[0], r.at[2]), r.at[2]); r.c = C(r.col); });
// the plane: a wide, gently waving sheet; points sit on it, a little above or below
function onPlane(spreadY) { const x = (rnd() - 0.5) * 18, z = -5.5 + rnd() * 8; return new THREE.Vector3(x, H(x, z) + gauss() * spreadY, z); }

// ---------- renderer, camera: still, a slow sway, drag within limits ----------

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(canvasDpr());
const scene = new THREE.Scene();
// What isn't built yet joins the picture when it is, so the page never stands still for it.
readyFirst(renderer, scene, () => { drawnLow = false; touched = performance.now(); });
const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
const HOME = { pos: new THREE.Vector3(0.5, 5.4, 6.2), tgt: new THREE.Vector3(0.5, -0.5, -0.8) };
camera.position.copy(HOME.pos);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false; controls.minDistance = 2.4; controls.maxDistance = 11; controls.rotateSpeed = 0.55;
controls.minAzimuthAngle = -0.75; controls.maxAzimuthAngle = 0.75; controls.minPolarAngle = 0.45; controls.maxPolarAngle = 1.5;
controls.target.copy(HOME.tgt);
on(canvas, "pointerdown", () => canvas.classList.add("drag")); on(window, "pointerup", () => canvas.classList.remove("drag"));
const uni = { time: { value: 0 }, hover: { value: -1 }, pr: { value: renderer.getPixelRatio() }, pop: { value: 0 }, focus: { value: 8 }, mouseW: { value: new THREE.Vector3(0, -9, 0) }, mouseN: { value: new THREE.Vector2(9, 9) }, mouseVel: { value: new THREE.Vector2() }, offTex: { value: null }, offW: { value: 256 }, offH: { value: 1 }, rippleR: { value: 60 }, rippleA: { value: 1 }, aspect: { value: 1.6 }, mouseOn: { value: 0 }, rippleO: { value: new THREE.Vector3() }, rippleT: { value: -99 }, beat: { value: 0 }, hoverC: { value: new THREE.Vector3() }, hoverOn: { value: 0 } };
const WAVE = `uniform vec3 mouseW, rippleO, hoverC; uniform float mouseOn, rippleT, beat, hoverOn, rippleR, rippleA;
  float onW(vec3 p) { vec2 d = p.xz - hoverC.xz; return mix(1.0, mix(0.13, 1.25, exp(-dot(d, d) / 2.4)), hoverOn); }
  float sweep(vec3 p) { float a = atan(p.z + 0.8, p.x - 0.4); float d = mod(time * 0.12 - a, 6.2832); return exp(-d * 1.6) * 0.35 * smoothstep(0.5, 2.5, length(p.xz)); }
  float fxB(vec3 p) { float age = time - rippleT; float d = length(p.xz - rippleO.xz); float r = age > 0.0 ? exp(-pow(d - age * 1.3, 2.0) * 1.6) * exp(-age * 0.35) * smoothstep(0.0, 0.8, age) * exp(-d * d / rippleR) * rippleA : 0.0; return r * 0.9 + sweep(p); }
  uniform vec2 mouseN, mouseVel; uniform float aspect, offW, offH; uniform sampler2D offTex;
  float excAt(float i) { if (i < 0.0) return 0.0; return texture2D(offTex, vec2((mod(i, offW) + 0.5) / offW, (floor(i / offW) + 0.5) / offH)).w; }
  vec3 offAt(float i) { if (i < 0.0) return vec3(0.0); return texture2D(offTex, vec2((mod(i, offW) + 0.5) / offW, (floor(i / offW) + 0.5) / offH)).xyz; }
  vec4 shove(vec4 mv) { return mv; }
  vec3 push(vec3 p) { return p; }
  vec3 wv(vec3 p) { p.y += 0.07 * sin(p.x * 0.9 + time * 0.16) + 0.035 * sin(p.z * 1.7 + time * 0.23); return p; }`;
const DOF = `float dof(float z) { return clamp((abs(z - focus) - 1.2) / 5.0, 0.0, 1.0); }`;

// ---------- nodes: clusters per region, plus a ribbon of network threading them together ----------
const regionOf = (p) => { let b = 0, bd = 1e9; R.forEach((r, i) => { const d = p.distanceToSquared(r.v); if (d < bd) { bd = d; b = i; } }); return b; };
const blendCol = (p) => { const col = new THREE.Color(0, 0, 0); let s = 0; R.forEach((r) => { const w = Math.exp(-p.distanceToSquared(r.v) / 0.9); s += w; col.r += r.c.r * w; col.g += r.c.g * w; col.b += r.c.b * w; }); return s < 1e-3 ? C("#c99a52") : col.multiplyScalar(1 / s); };
const NODES = [];
for (const r of R) { const k = 220 + r.n * 4; const s = 0.8 + r.n * 0.006; for (let i = 0; i < k; i++) { const x = r.v.x + gauss() * s * 1.5, z = r.v.z + gauss() * s * 1.3; NODES.push({ p: new THREE.Vector3(x, H(x, z) + gauss() * 0.35, z) }); } }
for (let i = 0; i < 9000; i++) NODES.push({ p: onPlane(0.18) });
for (let i = 0; i < 4200; i++) { const side = rnd(); const x = side < 0.35 ? -9.5 + rnd() * 4 : side < 0.7 ? 5.5 + rnd() * 4 : (rnd() - 0.5) * 19, z = side < 0.7 ? -5.5 + rnd() * 8 : 1 + rnd() * 2.2; NODES.push({ p: new THREE.Vector3(x, H(x, z) + gauss() * 0.2, z) }); }
// bridges: denser bands of network between neighbouring regions, so the space between them fills in
for (const [a, b] of [[0, 1], [1, 2], [1, 3], [2, 4], [3, 4], [4, 5], [3, 5], [0, 3], [3, 6], [0, 6]].filter(([a, b]) => R[a] && R[b])) for (let i = 0; i < 520; i++) { const t = rnd(); const x = R[a].v.x + (R[b].v.x - R[a].v.x) * t + gauss() * 0.7, z = R[a].v.z + (R[b].v.z - R[a].v.z) * t + gauss() * 0.7; NODES.push({ p: new THREE.Vector3(x, H(x, z) + gauss() * 0.22, z) }); }
NODES.forEach((n, i) => { n.i = i; n.li = regionOf(n.p); n.col = blendCol(n.p); n.hub = 0; n.flag = 0; n.far = n.p.z < -4.2 ? 1 : 0; });
for (const [li, r] of R.entries()) {
  const mine = NODES.filter((n) => n.li === li && !n.far).sort((a, b) => a.p.distanceToSquared(r.v) - b.p.distanceToSquared(r.v));
  const flags = []; for (const [k, f] of r.flags) for (let j = 0; j < k; j++) flags.push(f);
  mine.slice(0, r.n).forEach((n, j) => { n.real = 1; n.flag = flags[j] || 0; });
  for (let j = 0; j < 12; j++) mine[Math.floor(rnd() * Math.min(mine.length, 260))].hub = 1;
}
// filaments, gently bent; hubs throw long bursts
const SEG = 6; const LIA = [], LIB = []; const LP = [], LS = [], LPh = [], LL = [], LCol = [], LBad = [];
const ctrl = new THREE.Vector3(), q = new THREE.Vector3();
const FIL = [], EDGES = [];
function filament(a, b, bright) {
  const len = a.p.distanceTo(b.p); ctrl.copy(a.p).add(b.p).multiplyScalar(0.5).add(new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(len * 0.4)); if (!a.far) FIL.push([a.p, ctrl.clone(), b.p, a.col, a.li === b.li ? a.li : -1, a.i ?? -1, b.i ?? -1]); const ia = a.i ?? -1, ib = b.i ?? -1; if (ia >= 0 && ib >= 0) EDGES.push(ia, ib);
  const ph = rnd(); const c = a.col.clone().lerp(b.col, 0.5).multiplyScalar(bright * (a.far ? 0.45 : 1)); const bad = a.flag === 2 || b.flag === 2 ? 1 : 0; const lo = a.li === b.li ? a.li : -1;
  for (let k = 0; k < SEG; k++) for (const t of [k / SEG, (k + 1) / SEG]) { const u = 1 - t; q.set(u * u * a.p.x + 2 * u * t * ctrl.x + t * t * b.p.x, u * u * a.p.y + 2 * u * t * ctrl.y + t * t * b.p.y, u * u * a.p.z + 2 * u * t * ctrl.z + t * t * b.p.z); LP.push(q.x, q.y, q.z); LS.push(t); LPh.push(ph); LL.push(lo); LCol.push(c.r, c.g, c.b); LBad.push(bad); LIA.push(ia); LIB.push(ib); }
}
// a grid keeps the neighbour search quick
const cell = 0.7, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
NODES.forEach((n, i) => { const k = key(n.p.x, n.p.y, n.p.z); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
function around(p, rad) { const out = [], c = Math.ceil(rad / cell); const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell), cz = Math.floor(p.z / cell); for (let x = -c; x <= c; x++) for (let y = -c; y <= c; y++) for (let z = -c; z <= c; z++) { const g = grid.get(`${cx + x},${cy + y},${cz + z}`); if (g) out.push(...g); } return out; }
for (const [i, a] of NODES.entries()) {
  const rad = a.hub ? 1.15 : a.far ? 0.75 : 0.42; const near = [];
  for (const j of around(a.p, rad)) { if (j === i) continue; const d = a.p.distanceToSquared(NODES[j].p); if (d < rad * rad) near.push([j, d]); }
  near.sort((x, y) => x[1] - y[1]);
  const take = a.hub ? near.filter((_, k) => k % 3 === 0).slice(0, 26) : near.slice(0, 3);
  for (const [j] of take) { if (!a.hub && j < i) continue; filament(a, NODES[j], a.hub ? 1.1 : 0.8); }
}
// long tracts between neighbouring regions: the pipes the pages feed each other along
for (let r = 0; r < R.length - 1; r++) for (let k = 0; k < 10; k++) { const A = { p: R[r].v.clone().add(new THREE.Vector3(gauss() * 0.4, gauss() * 0.4, gauss() * 0.4)), col: R[r].c, li: -1, flag: 0, far: 0 }; const B = { p: R[r + 1].v.clone().add(new THREE.Vector3(gauss() * 0.4, gauss() * 0.4, gauss() * 0.4)), col: R[r + 1].c, li: -1, flag: 0, far: 0 }; filament(A, B, 0.9); }
const lgeo = new THREE.BufferGeometry();
lgeo.setAttribute("position", new THREE.Float32BufferAttribute(LP, 3)); lgeo.setAttribute("ia", new THREE.Float32BufferAttribute(LIA, 1)); lgeo.setAttribute("ib", new THREE.Float32BufferAttribute(LIB, 1)); lgeo.setAttribute("s", new THREE.Float32BufferAttribute(LS, 1)); lgeo.setAttribute("ph", new THREE.Float32BufferAttribute(LPh, 1)); lgeo.setAttribute("lobe", new THREE.Float32BufferAttribute(LL, 1)); lgeo.setAttribute("bad", new THREE.Float32BufferAttribute(LBad, 1)); lgeo.setAttribute("color", new THREE.Float32BufferAttribute(LCol, 3));
const net = new THREE.Group(); scene.add(net);
net.add(new THREE.LineSegments(lgeo, new THREE.ShaderMaterial({
  uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute float s, ph, lobe, bad, ia, ib; attribute vec3 color; uniform float hover, focus, time; varying float vS, vPh, vOn, vF, vBad; varying vec3 vC; ${DOF} ${WAVE}
    void main() { vS = s; vPh = ph; vC = color; vBad = bad; vec3 pw = wv(position) + mix(offAt(ia), offAt(ib), s); vOn = onW(pw); float fb = fxB(pw) + max(excAt(ia), excAt(ib)) * 2.2; pw.y += fb * 0.06 + fxB(pw) * 0.12; vOn *= 1.0 + fb * 1.6; vec4 mv = shove(modelViewMatrix * vec4(pw, 1.0)); vF = smoothstep(16.0, 1.5, -mv.z) * (1.0 - 0.55 * dof(-mv.z)); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform float time; varying float vS, vPh, vOn, vF, vBad; varying vec3 vC;
    void main() { float head = fract(time * (0.06 + vPh * 0.1) + vPh); float pulse = smoothstep(0.09, 0.0, abs(vS - head)) * step(0.5, vPh);
      vec3 c = mix(vC, vec3(1.0, 0.27, 0.18), vBad); float a = (0.26 + pulse * 1.0 + vBad * 0.15 * (0.6 + 0.4 * sin(time * 5.0))) * vOn * vF; gl_FragColor = vec4(c * (0.8 + pulse * 1.4), a); }`,
})));
const NP = [], NC = [], NL = [], NF = [], NR = [], NS = [], NH = [];
for (const n of NODES) { NP.push(n.p.x, n.p.y, n.p.z); const c = n.real ? n.col.clone().lerp(C("#fff1d0"), 0.35) : n.col; NC.push(c.r, c.g, c.b); NL.push(n.far ? -1 : n.li); NF.push(n.flag); NR.push(rnd()); NS.push(n.hub ? 8 : n.real ? 3.8 : n.far ? 1.4 : 1.6 + rnd() * 1.8); NH.push(n.hub); }
const ngeo = new THREE.BufferGeometry();
[["nid", NODES.map((n) => n.i), 1], ["position", NP, 3], ["color", NC, 3], ["lobe", NL, 1], ["flag", NF, 1], ["rnd", NR, 1], ["size", NS, 1], ["hub", NH, 1]].forEach(([k, a, s]) => ngeo.setAttribute(k, new THREE.Float32BufferAttribute(a, s)));
const nodes = new THREE.Points(ngeo, new THREE.ShaderMaterial({
  uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec3 color; attribute float lobe, flag, rnd, size, hub, nid; uniform float time, hover, pr, pop, focus; varying vec3 vC; varying float vA, vB, vHub; ${DOF} ${WAVE}
    void main() { vec3 p = wv(position) + offAt(nid); float ex = excAt(nid); float fb = fxB(p) + ex * 1.6; p.y += fb * 0.06 + fxB(p) * 0.12; float ow = onW(p); bool on = ow > 0.6;
      vec4 mv = shove(modelViewMatrix * vec4(p, 1.0)); float tw = 0.7 + 0.3 * sin(time * (0.3 + rnd * 0.7) + rnd * 40.0);
      vC = mix(color, vec3(1.0, 0.95, 0.8), ex * 0.6); vA = tw; vHub = hub;
      if (flag > 1.5 && flag < 2.5) { vC = vec3(1.0, 0.25, 0.18); vA = 0.55 + 0.45 * abs(sin(time * 3.5 + rnd * 9.0)); }
      if (flag > 0.5 && flag < 1.5) vC = vec3(1.0, 0.6, 0.18);
      if (flag > 2.5) { vC *= 0.3; vA *= 0.5; }
      vB = dof(-mv.z);
      float lift = (hover >= 0.0 && on) ? 1.0 + 0.35 * pop : 1.0;
      vA *= (1.0 + fb * 1.4) * smoothstep(16.0, 1.5, -mv.z) * ow / (1.0 + vB * 2.2);
      gl_PointSize = size * pr * lift * (1.0 + vB * 2.4) * (flag > 1.5 && flag < 2.5 ? 1.7 : 1.0) * 40.0 / -mv.z; gl_PointSize = min(gl_PointSize, 34.0 * pr); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vC; varying float vA, vB, vHub;
    void main() { vec2 d = gl_PointCoord - 0.5; float r = dot(d, d); float core = exp(-r * mix(70.0, 9.0, vB)); float halo = exp(-r * 8.0) * 0.5;
      float star = vHub * (1.0 - vB) * (exp(-abs(d.x) * 60.0) * exp(-abs(d.y) * 5.0) + exp(-abs(d.y) * 60.0) * exp(-abs(d.x) * 5.0)) * 0.9;
      float a = (core + halo + star) * vA; vec3 c = mix(vC, vec3(1.0, 0.96, 0.86), core * 0.6 * (1.0 - vB)); gl_FragColor = vec4(c * a, a); }`,
}));
net.add(nodes);

// ---------- atmosphere over the whole page: motes, bokeh, fog banks, rising steam ----------
const DN = 90000, DP = new Float32Array(DN * 3), DC = new Float32Array(DN * 3), DL = new Float32Array(DN), DR = new Float32Array(DN);
for (let i = 0; i < DN; i++) { let p; if (i < 50000) { p = onPlane(0.6); } else p = new THREE.Vector3((rnd() - 0.5) * 22, (rnd() - 0.5) * 11, -6 + rnd() * 11); const c = i < 50000 ? blendCol(p) : C(rnd() < 0.68 ? "#c99a52" : "#4a6aa8"); DP.set([p.x, p.y, p.z], i * 3); DC.set([c.r, c.g, c.b], i * 3); DL[i] = i < 50000 ? regionOf(p) : -1; DR[i] = rnd(); }
const dgeo = new THREE.BufferGeometry(); dgeo.setAttribute("position", new THREE.BufferAttribute(DP, 3)); dgeo.setAttribute("color", new THREE.BufferAttribute(DC, 3)); dgeo.setAttribute("lobe", new THREE.BufferAttribute(DL, 1)); dgeo.setAttribute("rnd", new THREE.BufferAttribute(DR, 1));
scene.add(new THREE.Points(dgeo, new THREE.ShaderMaterial({
  uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec3 color; attribute float lobe, rnd; uniform float time, hover, pr, focus; varying vec3 vC; varying float vA; ${DOF} ${WAVE}
    void main() { vec3 p = position + vec3(sin(time * 0.2 + rnd * 30.0) * 0.06, mod(time * 0.03 * rnd + rnd * 9.0, 1.0) * 0.3, cos(time * 0.17 + rnd * 10.0) * 0.06);
      vec4 mv = modelViewMatrix * vec4(p, 1.0); float b = dof(-mv.z);
      vC = color; vA = (0.35 + 0.35 * sin(time * 1.3 + rnd * 50.0)) * smoothstep(20.0, 1.0, -mv.z) * mix(1.0, 0.35 + 0.65 * onW(p), 0.8) / (1.0 + b * 1.5);
      gl_PointSize = (0.8 + rnd * 1.2) * pr * (1.0 + b * 1.6) * 12.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vC; varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 18.0) * vA; gl_FragColor = vec4(vC * a, a); }`,
})));
const BN = 420, BP = [], BC = [], BR = [];
for (let i = 0; i < BN; i++) { BP.push((rnd() - 0.5) * 20, (rnd() - 0.5) * 10, -7 + rnd() * 13); const c = C(rnd() < 0.7 ? (rnd() < 0.5 ? "#e0a44e" : "#b8823e") : "#3b5c9e"); BC.push(c.r, c.g, c.b); BR.push(rnd()); }
const bgeo = new THREE.BufferGeometry(); bgeo.setAttribute("position", new THREE.Float32BufferAttribute(BP, 3)); bgeo.setAttribute("color", new THREE.Float32BufferAttribute(BC, 3)); bgeo.setAttribute("rnd", new THREE.Float32BufferAttribute(BR, 1));
scene.add(new THREE.Points(bgeo, new THREE.ShaderMaterial({
  uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec3 color; attribute float rnd; uniform float time, pr, focus, hover; varying vec3 vC; varying float vA;
    void main() { vec3 p = position + vec3(sin(time * 0.07 + rnd * 9.0) * 0.3, sin(time * 0.12 + rnd * 20.0) * 0.2, 0.0); vec4 mv = modelViewMatrix * vec4(p, 1.0); float b = clamp(abs(-mv.z - focus) / 4.0, 0.2, 1.0);
      vC = color; vA = (0.1 + 0.18 * rnd) * (hover >= 0.0 ? 0.6 : 1.0) * smoothstep(0.4, 1.5, -mv.z); gl_PointSize = (40.0 + rnd * 110.0) * b * pr * 4.5 / -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec3 vC; varying float vA; void main() { float r = length(gl_PointCoord - 0.5); float disc = smoothstep(0.5, 0.44, r); float rim = smoothstep(0.5, 0.45, r) - smoothstep(0.45, 0.38, r); float a = (disc * 0.7 + rim * 0.6) * vA; gl_FragColor = vec4(vC * a, a); }`,
})));
const glowTex = (() => { const c = document.createElement("canvas"); c.width = c.height = 128; const g = c.getContext("2d"); const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.3, "rgba(255,255,255,.4)"); r.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const fogs = []; for (let i = 0; i < 70; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: C(i % 3 ? "#1b2238" : "#2e2416"), transparent: true, opacity: 0.05 + rnd() * 0.06, depthWrite: false })); s.position.set((rnd() - 0.5) * 20, -3 + rnd() * 6, -6 + rnd() * 8); const k = 3 + rnd() * 6; s.scale.set(k * 1.4, k * 0.6, 1); s.userData = { x: s.position.x, v: 0.05 + rnd() * 0.12, ph: rnd() * 6 }; scene.add(s); fogs.push(s); }
// steam: soft plumes rising from vents along the floor of the hall
const SN = 160, steam = []; for (let i = 0; i < SN; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: C("#8a7660"), transparent: true, opacity: 0, depthWrite: false })); const vent = Math.floor(rnd() * 7); s.userData = { x: -8 + vent * 2.6 + gauss() * 0.3, z: -2 + (vent % 3) * 1.2, t: rnd(), v: 0.05 + rnd() * 0.05 }; scene.add(s); steam.push(s); }
// the furnace: a warm glow under the middle of the network, feeding it
const furnace = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: C("#ff8a3a"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.35 })); furnace.position.set(-0.3, -2.4, -0.5); furnace.scale.set(9, 3, 1); scene.add(furnace);

// ---------- sigil nanites: living glyphs swarming each region and streaming along the arms ----------
const GLYPHS = [..."ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ{}<>/=;∴"];
const atlas = (() => { const c = document.createElement("canvas"); c.width = 512; c.height = 256; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.textAlign = "center"; g.textBaseline = "middle"; g.font = `bold 48px "Noto Sans Runic","Segoe UI Historic","Segoe UI Symbol","GMR",monospace`; g.shadowColor = "rgba(255,255,255,.8)"; g.shadowBlur = 6; GLYPHS.forEach((ch, i) => g.fillText(ch, (i % 8) * 64 + 32, Math.floor(i / 8) * 64 + 34)); const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; return t; })();
const GIA = [], GIB = []; const GN = 22000, GA = [], GB = [], GC = [], GK = [], GG = [], GCol = [], GL = [], GR = [];
for (let i = 0; i < GN; i++) {
  if (i < 11000) { const n = NODES[Math.floor(rnd() * NODES.length)]; const dc = n.p.distanceToSquared(R[n.li].v); if (n.far || rnd() > 0.12 + Math.exp(-dc / 1.6)) { i--; continue; } GA.push(n.p.x, n.p.y, n.p.z); GB.push(0, 0, 0); GC.push(0, 0, 0); GK.push(0); GIA.push(n.i); GIB.push(-1); GL.push(n.li); const c = n.col.clone().lerp(C("#fff3d6"), 0.25); GCol.push(c.r, c.g, c.b); }
  else { let f = FIL[Math.floor(rnd() * FIL.length)]; for (let tries = 0; tries < 6 && f[0].distanceToSquared(R[Math.max(0, f[4])].v) > 2.2; tries++) f = FIL[Math.floor(rnd() * FIL.length)]; GA.push(f[0].x, f[0].y, f[0].z); GB.push(f[2].x, f[2].y, f[2].z); GC.push(f[1].x, f[1].y, f[1].z); GK.push(1); GIA.push(f[5]); GIB.push(f[6]); GL.push(f[4]); const c = f[3].clone().lerp(C("#fff3d6"), 0.3); GCol.push(c.r, c.g, c.b); }
  GG.push(Math.floor(rnd() * GLYPHS.length)); GR.push(rnd());
}
const ggeo = new THREE.BufferGeometry();
[["ia", GIA, 1], ["ib", GIB, 1], ["position", GA, 3], ["b", GB, 3], ["c", GC, 3], ["kind", GK, 1], ["g", GG, 1], ["color", GCol, 3], ["lobe", GL, 1], ["rnd", GR, 1]].forEach(([k, a, s]) => ggeo.setAttribute(k, new THREE.Float32BufferAttribute(a, s)));
const nanites = new THREE.Points(ggeo, new THREE.ShaderMaterial({
  uniforms: { ...uni, atlas: { value: atlas } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute vec3 b, c, color; attribute float kind, g, lobe, rnd, ia, ib; uniform float time, hover, pr, focus; varying vec3 vC; varying float vA, vG; ${DOF} ${WAVE}
    void main() { vec3 p;
      vec3 o; if (kind < 0.5) { p = position; o = offAt(ia); }
      else { float t = fract(time * (0.025 + rnd * 0.05) + rnd); float u = 1.0 - t; p = u * u * position + 2.0 * u * t * c + t * t * b; o = mix(offAt(ia), offAt(ib), t); }
      p = wv(p) + o; float fb = fxB(p) + (kind < 0.5 ? excAt(ia) : max(excAt(ia), excAt(ib)) * 0.6) * 1.5; p.y += fb * 0.06 + fxB(p) * 0.12; vec4 mv = shove(modelViewMatrix * vec4(p, 1.0));
      float bl = dof(-mv.z); vC = color; vG = mod(g + floor(time * (0.12 + rnd * 0.4)), ${GLYPHS.length}.0);
      vA = (1.0 + fb * 1.8) * (0.55 + 0.45 * rnd) * (0.6 + 0.4 * sin(time * 2.0 + rnd * 30.0)) * smoothstep(16.0, 1.5, -mv.z) * onW(p) / (1.0 + bl * 2.5);
      gl_PointSize = min((0.85 + rnd * 0.45) * pr * 58.0 / -mv.z, 18.0 * pr); gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `uniform sampler2D atlas; varying vec3 vC; varying float vA, vG;
    void main() { vec2 cell = vec2(mod(vG, 8.0), floor(vG / 8.0)); vec2 uv = vec2((cell.x + gl_PointCoord.x) / 8.0, 1.0 - (cell.y + gl_PointCoord.y) / 4.0); float a = texture2D(atlas, uv).a * vA; gl_FragColor = vec4(vC * a, a); }`,
}));
net.add(nanites);

// ---------- more atmosphere: light shafts from above, sparks rising off the furnace ----------
const shaftTex = (() => { const c = document.createElement("canvas"); c.width = 64; c.height = 256; const g = c.getContext("2d"); const lg = g.createLinearGradient(0, 0, 0, 256); lg.addColorStop(0, "rgba(255,255,255,.9)"); lg.addColorStop(1, "rgba(255,255,255,0)"); g.fillStyle = lg; g.fillRect(0, 0, 64, 256); const id = g.getImageData(0, 0, 64, 256); for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) { const e = Math.sin((x / 63) * Math.PI); id.data[(y * 64 + x) * 4 + 3] *= e * e; } g.putImageData(id, 0, 0); return new THREE.CanvasTexture(c); })();
const shafts = []; for (let i = 0; i < 9; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8 + rnd() * 1.6, 12), new THREE.MeshBasicMaterial({ map: shaftTex, color: C(i % 3 ? "#d8a560" : "#6f86b8"), transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.position.set(-9 + i * 2.3 + rnd(), 3.4, -4.5 + rnd() * 2); m.rotation.z = -0.32 + rnd() * 0.08; m.userData = { ph: rnd() * 6, o: 0.04 + rnd() * 0.05 }; scene.add(m); shafts.push(m); }
const SPN = 1400, spGeo = new THREE.BufferGeometry(), spP = new Float32Array(SPN * 3), spR = new Float32Array(SPN);
for (let i = 0; i < SPN; i++) { spP.set([(rnd() - 0.5) * 18, 0, -3 + rnd() * 6], i * 3); spR[i] = rnd(); }
spGeo.setAttribute("position", new THREE.BufferAttribute(spP, 3)); spGeo.setAttribute("rnd", new THREE.BufferAttribute(spR, 1));
scene.add(new THREE.Points(spGeo, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `attribute float rnd; uniform float time, pr; varying float vA; void main() { float t = fract(time * (0.04 + rnd * 0.07) + rnd * 7.0); vec3 p = position; p.y = -4.0 + t * 9.0; p.x += sin(t * 9.0 + rnd * 30.0) * 0.4; vec4 mv = modelViewMatrix * vec4(p, 1.0); vA = sin(t * 3.1416) * (0.5 + 0.5 * sin(time * 9.0 + rnd * 60.0)) * (0.4 + rnd * 0.6); gl_PointSize = (1.0 + rnd * 2.0) * pr * 14.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying float vA; void main() { vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 20.0) * vA; gl_FragColor = vec4(vec3(1.0, 0.62, 0.28) * a, a); }` })));

// ---------- fault sparks ----------
{ const src2 = NODES.filter((n) => n.flag === 2 || n.flag === 1); const SN2 = 900, P2 = [], D2 = [], F2 = [], Q2 = [];
  for (let i = 0; i < SN2; i++) { const n = src2[i % src2.length]; P2.push(n.p.x, n.p.y, n.p.z); const d = new THREE.Vector3(gauss(), Math.abs(gauss()) * 1.4 + 0.3, gauss()).normalize().multiplyScalar(0.25 + rnd() * 0.5); D2.push(d.x, d.y, d.z); F2.push(n.flag); Q2.push(Math.floor(i / src2.length) / Math.ceil(SN2 / src2.length) * 0.3 + rnd() * 0.08 + (i % src2.length) * 0.37); }
  const g2 = new THREE.BufferGeometry(); [["position", P2, 3], ["dir", D2, 3], ["flag", F2, 1], ["ph", Q2, 1]].forEach(([k, a, s]) => g2.setAttribute(k, new THREE.Float32BufferAttribute(a, s)));
  net.add(new THREE.Points(g2, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 dir; attribute float flag, ph; uniform float time, pr, hover; varying float vA; varying vec3 vC; ${WAVE}
      void main() { float rate = flag > 1.5 ? 0.55 : 0.18; float cyc = time * rate + ph; float t = fract(cyc) * (flag > 1.5 ? 2.2 : 3.0); vec3 p = wv(position) + dir * t + vec3(0.0, -0.35 * t * t, 0.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float live = t < 1.0 ? (1.0 - t) * (1.0 - t) : 0.0; vA = live * (flag > 1.5 ? 1.0 : 0.6) * (hover >= 0.0 ? 0.6 : 1.0); vC = flag > 1.5 ? vec3(1.0, 0.35, 0.2) : vec3(1.0, 0.68, 0.3);
        gl_PointSize = (flag > 1.5 ? 2.6 : 2.0) * pr * 22.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main() { vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 24.0) * vA; gl_FragColor = vec4(vC * a * 1.6, a); }` }))); }

// ---------- glyph mist: a faint drifting haze of sigils in the air above and below the plane ----------
{ const MN = 7000, P = [], G = [], Rr = [];
  for (let i = 0; i < MN; i++) { const x = (rnd() - 0.5) * 20, z = -6 + rnd() * 9; P.push(x, H(x, z) + gauss() * 1.3, z); G.push(Math.floor(rnd() * GLYPHS.length)); Rr.push(rnd()); }
  const g = new THREE.BufferGeometry(); [["position", P, 3], ["g", G, 1], ["rnd", Rr, 1]].forEach(([k, a, s]) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)));
  scene.add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: { ...uni, atlas: { value: atlas } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute float g, rnd; uniform float time, pr, focus; varying float vA, vG; ${DOF} ${WAVE}
      void main() { vec3 p = position + vec3(sin(time * 0.03 + rnd * 20.0) * 0.4, sin(time * 0.05 + rnd * 9.0) * 0.25, cos(time * 0.025 + rnd * 14.0) * 0.4);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); float b = dof(-mv.z); vG = mod(g + floor(time * (0.05 + rnd * 0.15)), ${GLYPHS.length}.0);
        vA = (0.12 + 0.18 * rnd) * (0.5 + 0.5 * sin(time * 0.4 + rnd * 30.0)) * smoothstep(18.0, 2.0, -mv.z) * mix(1.0, 0.35 + 0.65 * onW(p), 0.7) / (1.0 + b * 2.0);
        gl_PointSize = min((0.8 + rnd * 0.5) * pr * 58.0 / -mv.z, 16.0 * pr); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D atlas; varying float vA, vG; void main() { vec2 cell = vec2(mod(vG, 8.0), floor(vG / 8.0)); vec2 uv = vec2((cell.x + gl_PointCoord.x) / 8.0, 1.0 - (cell.y + gl_PointCoord.y) / 4.0); float a = texture2D(atlas, uv).a * vA; gl_FragColor = vec4(vec3(0.95, 0.78, 0.5) * a, a); }` }))); }

// ---------- refresh packets: bright comets with short tails racing along the filaments ----------
{ const IA = [], IB = []; const PK = 70, TAIL = 7, P = [], B = [], Cc = [], Ph = [], Tl = [], Col = [];
  for (let i = 0; i < PK; i++) { const f = FIL[Math.floor(rnd() * FIL.length)]; const ph = rnd(); const c = f[3].clone().lerp(C("#fff6e0"), 0.55);
    for (let k = 0; k < TAIL; k++) { P.push(f[0].x, f[0].y, f[0].z); B.push(f[2].x, f[2].y, f[2].z); Cc.push(f[1].x, f[1].y, f[1].z); Ph.push(ph); Tl.push(k); Col.push(c.r, c.g, c.b); IA.push(f[5]); IB.push(f[6]); } }
  const g = new THREE.BufferGeometry(); [["ia", IA, 1], ["ib", IB, 1], ["position", P, 3], ["b", B, 3], ["c", Cc, 3], ["ph", Ph, 1], ["tl", Tl, 1], ["color", Col, 3]].forEach(([k, a, s]) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, s)));
  net.add(new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `attribute vec3 b, c, color; attribute float ph, tl, ia, ib; uniform float time, pr, hover, focus; varying float vA; varying vec3 vC; ${WAVE}
      void main() { float cyc = time * (0.08 + ph * 0.08) + ph * 13.0; float run = fract(cyc) * 3.0; float t = clamp(run - tl * 0.012, 0.0, 1.0); float u = 1.0 - t; vec3 p = wv(u * u * position + 2.0 * u * t * c + t * t * b) + mix(offAt(ia), offAt(ib), t);
        vec4 mv = shove(modelViewMatrix * vec4(p, 1.0)); vA = (run < 1.0 ? 1.0 : 0.0) * (1.0 - tl / 7.0) * sin(min(run, 1.0) * 3.1416) * onW(p); vC = color;
        gl_PointSize = (tl < 0.5 ? 5.0 : 3.2 - tl * 0.3) * pr * 22.0 / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying float vA; varying vec3 vC; void main() { vec2 d = gl_PointCoord - 0.5; float a = exp(-dot(d, d) * 16.0) * vA; gl_FragColor = vec4(vC * a * 1.8, a); }` }))); }

// ---------- lightning: Map's broken lines and Security's failing check are the same fault, so now and then it arcs between them ----------
const BOLT = 3, SEGS = 26, boltPos = new Float32Array(BOLT * SEGS * 2 * 3), boltGeo = new THREE.BufferGeometry(); boltGeo.setAttribute("position", new THREE.BufferAttribute(boltPos, 3));
const boltMat = new THREE.LineBasicMaterial({ color: C("#ff8a6a"), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
net.add(new THREE.LineSegments(boltGeo, boltMat));
const boltGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: C("#ff6a4a"), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 })); boltGlow.scale.set(1.6, 1.6, 1); net.add(boltGlow);
let nextStrike = 2.5, strikeAt = -9;
function strike() { const a = R[1].v, b = R[2].v; let o = 0; for (let k = 0; k < BOLT; k++) { const bend = new THREE.Vector3(gauss(), Math.abs(gauss()) + 0.6, gauss()).multiplyScalar(0.5); let prev = a.clone();
    for (let s = 1; s <= SEGS; s++) { const t = s / SEGS; const p = a.clone().lerp(b, t).addScaledVector(bend, Math.sin(t * Math.PI)); if (s < SEGS) p.add(new THREE.Vector3(gauss(), gauss(), gauss()).multiplyScalar(0.09 * (k ? 0.7 : 1))); boltPos.set([prev.x, prev.y, prev.z, p.x, p.y, p.z], o); o += 6; prev = p; } }
  boltGeo.attributes.position.needsUpdate = true; boltGlow.position.copy(a.clone().lerp(b, 0.5)).y += 0.4; }
function bolts(t) { if (reduce) return; if (t > nextStrike) { strike(); strikeAt = t; nextStrike = t + 3 + rnd() * 4; } const age = t - strikeAt; const f = age < 0.45 ? (age < 0.08 || (age > 0.16 && age < 0.24) || (age > 0.3 && age < 0.36) ? 1 : 0.25) * (1 - age / 0.45) : 0; boltMat.opacity = f * (hover >= 0 && hover !== 1 && hover !== 2 ? 0.2 : 0.9); boltGlow.material.opacity = f * 0.35; if (age > 0.12 && age < 0.2) strike(); }

// ---------- physics: each node is a little mass on a soft spring ----------
const PN = NODES.length, PW = 256, PH = Math.ceil(PN / PW); const offData = new Float32Array(PW * PH * 4), velP = new Float32Array(PN * 3);
const offTex = new THREE.DataTexture(offData, PW, PH, THREE.RGBAFormat, THREE.FloatType); offTex.needsUpdate = true;
uni.offTex.value = offTex; uni.offW.value = PW; uni.offH.value = PH;
const HOMEP = new Float32Array(PN * 3); NODES.forEach((n, i) => HOMEP.set([n.p.x, n.p.y, n.p.z], i * 3));
const inv = new THREE.Matrix4(), rO = new THREE.Vector3(), rD = new THREE.Vector3(), lastAim = new THREE.Vector3(), cVel = new THREE.Vector3(), tmpA = new THREE.Vector3(); let haveAim = false, restless = 0;
const NE = EDGES.length / 2, MASS = new Float32Array(PN), REFR = new Float32Array(PN), ACC = new Float32Array(PN * 3);
for (let i = 0; i < PN; i++) MASS[i] = 0.5 + rnd() * 1.3;
const DEG = new Int32Array(PN + 1); for (let e = 0; e < NE * 2; e++) DEG[EDGES[e] + 1]++; for (let i = 0; i < PN; i++) DEG[i + 1] += DEG[i];
const ADJ = new Int32Array(NE * 2), fillA = DEG.slice(0, PN); for (let e = 0; e < NE; e++) { const a = EDGES[e * 2], b = EDGES[e * 2 + 1]; ADJ[fillA[a]++] = b; ADJ[fillA[b]++] = a; }
let QUEUE = [], sinceStrike = 0;
function fire(i, e, ix, iy, iz, oi = i) { const k = i * 4, j = i * 3; offData[k + 3] = Math.max(offData[k + 3], e); REFR[i] = 2.2; velP[j] += ix * e; velP[j + 1] += iy * e; velP[j + 2] += iz * e;
  // fork: one path usually, sometimes two or three, each a little weaker, after a flicker of delay
  const n = DEG[i + 1] - DEG[i]; if (!n || e < 0.2) return; const ox0 = HOMEP[oi * 3], oz0 = HOMEP[oi * 3 + 2]; const far = (m) => (HOMEP[m * 3] - ox0) ** 2 + (HOMEP[m * 3 + 2] - oz0) ** 2; const forks = Math.random() < 0.22 ? 2 + (Math.random() < 0.25 ? 1 : 0) : 1;
  for (let f = 0; f < forks; f++) { let nb = ADJ[DEG[i] + Math.floor(Math.random() * n)]; for (let c = 0; c < 2; c++) { const alt = ADJ[DEG[i] + Math.floor(Math.random() * n)]; if (far(alt) > far(nb)) nb = alt; } if (REFR[nb] > 0) continue; REFR[nb] = 0.05; QUEUE.push([nb, e * (0.89 + Math.random() * 0.07), 0.025 + Math.random() * 0.06, ix * 0.7 + (Math.random() - 0.5) * 0.3 * e, iy * 0.7, iz * 0.7 + (Math.random() - 0.5) * 0.3 * e, oi]); } }
function physics(dt) {
  if (reduce || dt <= 0) return;
  // the cursor's motion, in the network's own space
  let moving = false;
  if (mouseTarget && cur < 0 && overCanvas) { ray.setFromCamera(mouse, camera); inv.copy(net.matrixWorld).invert(); rO.copy(ray.ray.origin).applyMatrix4(inv); rD.copy(ray.ray.direction).transformDirection(inv);
    const tHit = (-0.1 - rO.y) / (rD.y || -1e-4); tmpA.copy(rO).addScaledVector(rD, tHit);
    if (haveAim) { cVel.lerp(tmpA.clone().sub(lastAim).multiplyScalar(1 / dt), 0.35); } lastAim.copy(tmpA); haveAim = true; moving = cVel.lengthSq() > 0.004; }
  else { haveAim = false; cVel.multiplyScalar(0.8); }
  if (!moving && restless <= 0) return;
  const sp = Math.min(cVel.length(), 9), ox = rO.x, oy = rO.y, oz = rO.z, dx = rD.x, dy = rD.y, dz = rD.z; let energy = 0;
  const g = Math.pow(Math.min(sp / 7, 1), 3); const blast = 0.03 + 14 * g;
  ACC.fill(0);
  // 1. the cursor strikes: now and then the neuron nearest it fires, hard, and the charge forks outward along the web
  sinceStrike += dt;
  if (moving) { let best = -1, bd = 0.02; const fast = g > 0.05;
    for (let i = 0; i < PN; i++) {
      const j = i * 3, k = i * 4; const wx = HOMEP[j] + offData[k] - ox, wy = HOMEP[j + 1] + offData[k + 1] - oy, wz = HOMEP[j + 2] + offData[k + 2] - oz; const al = wx * dx + wy * dy + wz * dz; const qx = wx - dx * al, qy = wy - dy * al, qz = wz - dz * al; const d2 = qx * qx + qy * qy + qz * qz;
      if (d2 < bd && REFR[i] <= 0) { bd = d2; best = i; }
      if (fast && d2 < 0.02 + 0.05 * g) { const f = Math.exp(-d2 / (0.008 + 0.04 * g)) * (0.5 + Math.random()); const inv2 = 1 / Math.sqrt(d2 + 1e-4), im = f / MASS[i]; ACC[j] += (cVel.x * 1.2 * g + qx * inv2 * blast) * im; ACC[j + 1] += (qy * inv2 * blast * 0.5 + blast * 0.2) * im; ACC[j + 2] += (cVel.z * 1.2 * g + qz * inv2 * blast) * im; }
    }
    const every = 0.16 - Math.min(sp, 6) * 0.02; // quicker hands strike more often
    if (best >= 0 && sinceStrike > every * (0.5 + Math.random())) { sinceStrike = 0; const u = 0.06 + 0.25 * g; fire(best, 1, cVel.x * u / Math.max(sp, 0.3), 0.04, cVel.z * u / Math.max(sp, 0.3)); }
  }
  if (QUEUE.length) { const next = []; for (const q of QUEUE) { q[2] -= dt; if (q[2] <= 0) fire(q[0], q[1], q[3], q[4], q[5], q[6]); else next.push(q); } QUEUE = next.length > 4000 ? next.slice(-4000) : next; }
  // 2. strands: connected nodes tug on each other, and a firing neuron can set off its neighbours
  const Kc = 6;
  for (let e = 0; e < NE; e++) {
    const a = EDGES[e * 2], b = EDGES[e * 2 + 1], ka = a * 4, kb = b * 4, ja = a * 3, jb = b * 3;
    const ddx = offData[kb] - offData[ka], ddy = offData[kb + 1] - offData[ka + 1], ddz = offData[kb + 2] - offData[ka + 2];
    if (ddx || ddy || ddz) { ACC[ja] += ddx * Kc / MASS[a]; ACC[ja + 1] += ddy * Kc / MASS[a]; ACC[ja + 2] += ddz * Kc / MASS[a]; ACC[jb] -= ddx * Kc / MASS[b]; ACC[jb + 1] -= ddy * Kc / MASS[b]; ACC[jb + 2] -= ddz * Kc / MASS[b]; }
  }
  // 3. integrate: a soft spring home, damping, each node with its own weight
  const K = 1.4, damp = Math.exp(-2.4 * dt), fade = Math.exp(-3.2 * dt);
  for (let i = 0; i < PN; i++) {
    const j = i * 3, k = i * 4;
    const ax = ACC[j] - K * offData[k] / MASS[i], ay = ACC[j + 1] - K * offData[k + 1] / MASS[i], az = ACC[j + 2] - K * offData[k + 2] / MASS[i];
    const vx = (velP[j] + ax * dt) * damp, vy = (velP[j + 1] + ay * dt) * damp, vz = (velP[j + 2] + az * dt) * damp; velP[j] = vx; velP[j + 1] = vy; velP[j + 2] = vz;
    let nx = offData[k] + vx * dt, ny = offData[k + 1] + vy * dt, nz = offData[k + 2] + vz * dt; const m = nx * nx + ny * ny + nz * nz; if (m > 1.44) { const s = 1.2 / Math.sqrt(m); nx *= s; ny *= s; nz *= s; }
    offData[k] = nx; offData[k + 1] = ny; offData[k + 2] = nz; const ex = offData[k + 3] * fade; offData[k + 3] = ex < 0.01 ? 0 : ex; if (REFR[i] > 0) REFR[i] -= dt;
    energy += m + vx * vx + vy * vy + vz * vz + ex;
  }
  offTex.needsUpdate = true; restless = energy > 1e-4 || QUEUE.length ? 1 : 0;
}

// ---------- tags, hover, going in ----------
for (const [i, r] of R.entries()) {
  const tot = r.parts.reduce((s, p) => s + p[0], 0) || 1;
  const d = document.createElement("button"); d.type = "button"; d.className = "b3-tag"; d.style.setProperty("--c", r.col);
  d.innerHTML = `<div class="k">${esc(r.name)}</div><b>${esc(r.big)}${r.of ? `<small> / ${esc(r.of)}</small>` : ""}</b><div class="n">${esc(r.k)}<br>${esc(r.note)}</div><div class="meter">${r.parts.map(([v, c]) => `<span style="width:${(v / tot) * 100}%;background:${c}"></span>`).join("")}</div>`;
  on(d, "mouseenter", () => setHover(i)); on(d, "mouseleave", () => setHover(-1)); on(d, "click", () => opts.onGo?.(r.id)); tagsBox.append(d); r.tag = d;
}
let hover = -1, popT = 0, cur = -1;
function ripple(i) { uni.rippleO.value.copy(R[i].v); uni.rippleT.value = uni.time.value; uni.rippleR.value = 60; uni.rippleA.value = 1; }
function setHover(i) { if (cur >= 0) i = cur; if (i === hover) return; if (i >= 0 && cur < 0) ripple(i); hover = i; uni.hover.value = i; popT = performance.now(); canvas.classList.toggle("hot", i >= 0 && cur < 0); R.forEach((r, j) => { r.tag.classList.toggle("hot", j === i); r.tag.classList.toggle("dim", i >= 0 && j !== i); }); opts.onHover?.(i >= 0 && cur < 0 ? R[i].id : null); }
const goal = { pos: HOME.pos.clone(), tgt: HOME.tgt.clone() }, vel = { pos: new THREE.Vector3(), tgt: new THREE.Vector3() }; let springing = false;
function go(id) {
  const i = R.findIndex((r) => r.id === id); if (i >= 0 && i !== cur) ripple(i); cur = i;
  hover = -2; setHover(i);
  if (i >= 0) { const v = R[i].v; goal.tgt.set(v.x - 1.9, v.y - 0.2, v.z - 0.2); goal.pos.set(v.x - 1.5, v.y + 3.4, v.z + 3.6); } else { goal.pos.copy(HOME.pos); goal.tgt.copy(HOME.tgt); }
  springing = true; controls.enabled = i < 0;
}
const ray = new THREE.Raycaster(); ray.params.Points.threshold = 0.08; const mouse = new THREE.Vector2(); let moved = false, downAt = null;
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.1); let mouseTarget = 0; const mouseAim = new THREE.Vector3(0, -9, 0), mouseLive = new THREE.Vector3(0, -9, 0);
on(canvas, "pointermove", (e) => { mouse.set(((e.clientX - OX) / W) * 2 - 1, -((e.clientY - OY) / H0) * 2 + 1); moved = true; if (uni.mouseOn.value < 0.02) uni.mouseN.value.copy(mouse); ray.setFromCamera(mouse, camera); if (ray.ray.intersectPlane(groundPlane, mouseAim)) { if (mouseTarget === 0 && uni.mouseOn.value < 0.05) mouseLive.copy(mouseAim); mouseTarget = 1; } });
let overCanvas = false; on(canvas, "pointerenter", () => (overCanvas = true));
on(canvas, "pointerleave", () => { mouseTarget = 0; overCanvas = false; cand = -1; });
on(canvas, "pointerdown", (e) => (downAt = [e.clientX, e.clientY]));
on(canvas, "click", (e) => { if (cur >= 0 || (downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5)) return; if (hover >= 0) opts.onGo?.(R[hover].id); else if (mouseTarget) { uni.rippleO.value.copy(mouseAim); uni.rippleT.value = uni.time.value; uni.rippleR.value = 5.5; uni.rippleA.value = 1.1; } });
on(canvas, "pointerleave", () => setHover(-1));
let cand = -1, candAt = 0;
function pick() { if (cur >= 0 || !overCanvas) return; const mx = ((mouse.x + 1) / 2) * W, my = ((1 - mouse.y) / 2) * H0; let best = -1, bd = 1e9;
  R.forEach((r, i) => { v.copy(r.v).applyMatrix4(net.matrixWorld).project(camera); const d = Math.hypot(((v.x + 1) / 2) * W - mx, ((1 - v.y) / 2) * H0 - my); if (d < bd) { bd = d; best = i; } });
  const reach = Math.min(W, 1600) * 0.05; let want = bd < reach ? best : -1;
  if (hover >= 0 && want !== hover) { v.copy(R[hover].v).applyMatrix4(net.matrixWorld).project(camera); const dh = Math.hypot(((v.x + 1) / 2) * W - mx, ((1 - v.y) / 2) * H0 - my); if (dh < reach * 1.35 && (want < 0 || dh < bd * 1.25)) want = hover; }
  if (want !== cand) { cand = want; candAt = performance.now(); }
  if (want !== hover && performance.now() - candAt > (want < 0 ? 260 : 280)) setHover(want); }

const keys = new Set(); const typing = (e) => e.target && e.target.closest && e.target.closest("input,textarea,select,[contenteditable]"); on(window, "keydown", (e) => { if (!typing(e) && !e.metaKey && !e.ctrlKey && !e.altKey && host.matches(":hover")) keys.add(e.key.toLowerCase()); }); on(window, "keyup", (e) => keys.delete(e.key.toLowerCase())); on(window, "blur", () => keys.clear());
function resize() { const rr = host.getBoundingClientRect(); W = Math.max(1, rr.width); H0 = Math.max(1, rr.height); OX = rr.left; OY = rr.top; renderer.setSize(W, H0, false); camera.aspect = W / H0; uni.aspect.value = camera.aspect; camera.updateProjectionMatrix(); }
const RO = new ResizeObserver(resize); RO.observe(host); OFF.push(() => RO.disconnect()); on(window, "scroll", resize, { passive: true }); resize();
const clock = new THREE.Clock(); const v = new THREE.Vector3(); let last = 0;
let drawnLow = false, litHover = -1, touched = 0; on(canvas, "pointermove", (e) => { if (e.buttons) touched = performance.now(); }); on(canvas, "wheel", () => { touched = performance.now(); }, { passive: true });
let bgLow = false, lastDraw = 0; const PR0 = canvasDpr();
function frame() { if (dead) return;
  // behind an inner page the network idles: half resolution, ~15 fps, no lightning or physics, no fog/steam/shafts
  const low = cur >= 0 && !springing;
  if (low !== bgLow) { bgLow = low; drawnLow = false; const pr = low ? PR0 * 0.5 : PR0; renderer.setPixelRatio(pr); uni.pr.value = pr; resize(); for (const o of [...fogs, ...steam, ...shafts]) o.visible = !low; }
  // the light version (lite.ts): a still picture. Behind an inner page it is drawn once and left; on the Overview, again
  // at once while something is touched or moves, else every four seconds (new numbers)
  const lite = isLite();
  if (lite) {
    if (hover !== litHover) { litHover = hover; touched = performance.now(); }
    const busy = springing || keys.size > 0 || moved || performance.now() - touched < 900;
    if (low ? drawnLow : !busy && performance.now() - lastDraw < 4000) { requestAnimationFrame(frame); return; }
    drawnLow = low;
  }
  if (low && !lite && performance.now() - lastDraw < 66) { requestAnimationFrame(frame); return; } lastDraw = performance.now();
  const t = clock.getElapsedTime(), dt = Math.min(0.05, t - last); last = t; uni.time.value = reduce ? 0 : t;
  const k = Math.min(1, (performance.now() - popT) / 450); uni.pop.value = hover >= 0 ? Math.sin(k * Math.PI) * (1 - k) * 2.4 : 0;
  // the network holds still and only breathes: a slow sway, never an orbit
  if (!reduce) { net.rotation.y = Math.sin(t * 0.21) * 0.035; net.rotation.x = Math.sin(t * 0.17 + 1) * 0.02; net.position.y = Math.sin(t * 0.3) * 0.04; }
  // WASD flies the camera through the network: W/S forward and back along where you look, A/D sideways, Q/E down and up; the view keeps its angle
  if (keys.size && cur < 0) { const f = new THREE.Vector3().subVectors(controls.target, camera.position); f.y = 0; f.normalize(); const r = new THREE.Vector3(-f.z, 0, f.x); const mv = new THREE.Vector3(); const spd = (keys.has("shift") ? 5 : 2.4) * dt;
    if (keys.has("w")) mv.addScaledVector(f, spd); if (keys.has("s")) mv.addScaledVector(f, -spd); if (keys.has("d")) mv.addScaledVector(r, spd); if (keys.has("a")) mv.addScaledVector(r, -spd); if (keys.has("e")) mv.y += spd * 0.7; if (keys.has("q")) mv.y -= spd * 0.7;
    const nt = controls.target.clone().add(mv); nt.x = Math.max(-9, Math.min(9, nt.x)); nt.z = Math.max(-6.5, Math.min(3.5, nt.z)); nt.y = Math.max(-2, Math.min(2.5, nt.y)); mv.subVectors(nt, controls.target); controls.target.add(mv); camera.position.add(mv); if (camera.position.y < -0.6) camera.position.y = -0.6; }
  if (keys.has("h") && cur < 0) { goal.pos.copy(HOME.pos); goal.tgt.copy(HOME.tgt); springing = true; }
  if (springing) { let rest = true; for (const w of ["pos", "tgt"]) { const x = w === "pos" ? camera.position : controls.target; const a = goal[w].clone().sub(x).multiplyScalar(170).sub(vel[w].clone().multiplyScalar(17)); vel[w].addScaledVector(a, dt); x.addScaledVector(vel[w], dt); if (goal[w].distanceTo(x) > 0.002 || vel[w].length() > 0.01) rest = false; } if (reduce) { camera.position.copy(goal.pos); controls.target.copy(goal.tgt); rest = true; } if (rest) springing = false; camera.lookAt(controls.target); }
  if (!springing) controls.update();
  uni.focus.value = cur >= 0 ? camera.position.distanceTo(R[cur].v) : camera.position.distanceTo(controls.target);
  if (!reduce) {
    for (const f of fogs) { f.position.x = f.userData.x + Math.sin(t * f.userData.v + f.userData.ph) * 1.6; }
    for (const s of steam) { const u = (s.userData.t + t * s.userData.v) % 1; s.position.set(s.userData.x + Math.sin(u * 5 + s.userData.t * 9) * 0.3, -3.2 + u * 4.2, s.userData.z); const sc = 0.6 + u * 2.6; s.scale.set(sc, sc, 1); s.material.opacity = Math.sin(u * Math.PI) * 0.045; }
    for (const s of shafts) s.material.opacity = s.userData.o * (0.55 + 0.45 * Math.sin(t * 0.35 + s.userData.ph));
    furnace.material.opacity = 0.3 + 0.05 * Math.sin(t * 6.1) + 0.03 * Math.sin(t * 13.7);
  }
  if (!low) { bolts(t); physics(dt); }
  uni.mouseOn.value += ((cur < 0 ? mouseTarget : 0) - uni.mouseOn.value) * 0.05; uni.hoverOn.value += ((hover >= 0 ? 1 : 0) - uni.hoverOn.value) * 0.035; if (hover >= 0) uni.hoverC.value.lerp(R[hover].v, uni.hoverOn.value < 0.05 ? 1 : 0.12); mouseLive.lerp(mouseAim, 0.07); { const prev = uni.mouseN.value.clone(); uni.mouseN.value.lerp(mouse, 0.1); const step = uni.mouseN.value.clone().sub(prev); uni.mouseVel.value.lerp(step.multiplyScalar(6), 0.05).clampLength(0, 0.05); } uni.mouseW.value.copy(mouseLive);
  if (overCanvas && (moved || cand !== hover)) { pick(); moved = false; }
  for (const r of R) { v.copy(r.v); v.y += 0.55; v.applyMatrix4(net.matrixWorld); v.project(camera); r.tag.style.transform = `translate(${Math.min(W - 320, ((v.x + 1) / 2) * W).toFixed(1)}px,${(((1 - v.y) / 2) * H0).toFixed(1)}px) translate(0,-100%)`; }
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

frame();
return {
  go,
  dispose() { dead = true; OFF.forEach((f) => f()); controls.dispose(); renderer.dispose(); scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { for (const k in m) { const v = m[k]; if (v && v.isTexture) v.dispose(); } m.dispose(); } } }); renderer.forceContextLoss(); tagsBox.textContent = ""; },
};
}
