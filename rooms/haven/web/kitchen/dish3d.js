import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { mergeVertices, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { createActs } from "./acts3d.js";
import { readyFirst } from "../readyFirst.ts";

/*
 * A bowl of food built from its ingredients, so it can change while you cook: another protein, no kimchi, two bowls.
 * createDish(canvas) -> { set(config), act(scenes), insets(l, t, r, b) } (typed in dish3d.d.ts)
 * act() shows one step: up to three scenes at once, each in its own part of the canvas (acts3d.js). A scene that stands
 * for more than one line plays them in turn, so no line of the step goes without its picture.
 * config: { base, prot, glaze, sides[], egg, gar[], heat, size, bowls, show[], steam }
 * Each ingredient is a layer of instanced pieces that drop in one after another and shrink away when they leave.
 */

const T = THREE, { lerp, clamp, smoothstep } = T.MathUtils;
let seed = 11;
export const rnd = (a = 0, b = 1) => ((seed = (seed * 16807) % 2147483647), a + ((seed - 1) / 2147483646) * (b - a));
export const pick = (a) => a[(rnd() * a.length) | 0];
const UP = new T.Vector3(0, 1, 0);

export function picture(w, h, draw) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t;
}
export const mat = (color, roughness = 0.5, more = {}) => new T.MeshPhysicalMaterial({ color, roughness, ...more });
export const lump = (r, detail, rough, s) => {
  let g = new T.IcosahedronGeometry(r, detail); if (rough) { g.deleteAttribute("uv"); g.deleteAttribute("normal"); g = mergeVertices(g, 1e-5); }
  const p = g.attributes.position, v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 31 / r * 0.09 + s) * Math.cos(v.y * 27 / r * 0.1 + s * 2) + 0.6 * Math.sin(v.z * 47 / r * 0.1 + s * 3) + 0.4 * Math.sin((v.x + v.z) * 83 / r * 0.1 + s);
    v.multiplyScalar(1 + n * rough); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
};
/* A cut slice: its two faces show the inside, its edge the crust. */
export const sliceGeo = (w, h, d) => {
  const s = new T.Shape(), n = 64;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2, x = Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.62) * w * (1 + 0.05 * Math.sin(a * 3)), y = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.75) * h * (1 + 0.1 * Math.cos(a * 2 + 0.6));
    i ? s.lineTo(x, y) : s.moveTo(x, y);
  }
  const g = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 6 });
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / (w * 2.2) + 0.5, p.getY(i) / (h * 2.3) + 0.5);
  g.translate(0, 0, -d / 2); return toCreasedNormals(g, 0.7);
};
export const cutFace = (mid, ring, edge, grain) => picture(256, 128, (x, w, h) => {
  x.fillStyle = edge; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) {
    const k = i / 15; x.fillStyle = `#${new T.Color(edge).lerp(new T.Color(ring), Math.min(1, k * 2.4)).lerp(new T.Color(mid), clamp((k - 0.35) * 1.7, 0, 1)).getHexString()}`;
    x.beginPath(); x.ellipse(w / 2, h / 2, w * (0.485 - k * 0.2), h * (0.47 - k * 0.27), 0, 0, 7); x.fill();
  }
  x.globalAlpha = 0.2;
  for (let i = 0; i < 420; i++) { x.strokeStyle = pick(grain); x.lineWidth = rnd(0.6, 2); const a = rnd(0, w), b = rnd(0, h); x.beginPath(); x.moveTo(a, b); x.lineTo(a + rnd(-5, 5), b + rnd(5, 18)); x.stroke(); }
});
export const leafGeo = (l, w, ruffle, curl) => {
  const g = new T.PlaneGeometry(1, 1, 12, 22), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) * 2, t = p.getY(i) + 0.5, half = w * Math.pow(Math.sin(Math.PI * (0.1 + t * 0.87)), 0.6), e = Math.abs(s);
    p.setXYZ(i, s * half, curl * Math.sin(t * 3) + e * e * half * 0.35 + ruffle * e * e * Math.sin(t * 13 + s * 4), (t - 0.5) * l);
  }
  g.computeVertexNormals(); return g;
};

export function createDish(canvas) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  gl.setPixelRatio(Math.min(devicePixelRatio, 2));
  gl.toneMapping = T.ACESFilmicToneMapping; gl.toneMappingExposure = 0.92;
  gl.autoClear = false; gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(), pm = new T.PMREMGenerator(gl);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.3; pm.dispose();
  const cam = new T.PerspectiveCamera(26, 1, 0.1, 40);
  const key = new T.DirectionalLight(0xffdfb8, 3.3); key.position.set(-2.6, 4.4, 1.2); key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0006; key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 0.5, far: 12 });
  const rim = new T.DirectionalLight(0xa9c8ff, 0.9); rim.position.set(3, 2, -3.4);
  scene.add(key, rim);
  const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.ShadowMaterial({ opacity: 0.62 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  /* the bowl */
  const glaze = picture(512, 512, (x, w, h) => {
    x.fillStyle = "#ddd2c0"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(92,70,48,${rnd(0.12, 0.6)})`; x.beginPath(); x.arc(rnd(0, w), rnd(0, h), rnd(0.4, 1.7), 0, 7); x.fill(); }
  });
  glaze.wrapS = glaze.wrapT = T.RepeatWrapping; glaze.repeat.set(5, 2);
  const prof = [[0, 0.03], [0.5, 0.03], [0.52, 0], [0.6, 0], [0.62, 0.05], [0.9, 0.24], [1.06, 0.47], [1.115, 0.635], [1.11, 0.66], [1.085, 0.668], [1.06, 0.65], [1.0, 0.48], [0.84, 0.28], [0.55, 0.13], [0, 0.1]];
  const bowlGeo = new T.LatheGeometry(new T.SplineCurve(prof.map(([x, y]) => new T.Vector2(x, y))).getPoints(70).map((p) => (p.x = Math.max(0, p.x), p)), 96);
  const bowlMat = mat(0xffffff, 0.42, { map: glaze, clearcoat: 0.35, clearcoatRoughness: 0.35, side: T.DoubleSide });

  /* what each piece is made of */
  const once = (f) => { let v; return () => (v ??= f()); };
  const grain = once(() => { const g = new T.SphereGeometry(1, 8, 6); g.scale(0.0155, 0.0155, 0.043); return g; });
  const lumps = once(() => [1, 2, 3, 4].map((s) => lump(0.047, 3, 0.34, s * 1.7)));
  const slab = once(() => sliceGeo(0.36, 0.135, 0.05));
  const leaf = once(() => leafGeo(0.62, 0.24, 0.05, 0.1)), kim = once(() => leafGeo(0.3, 0.13, 0.034, 0.07));
  const steakIn = once(() => cutFace("#a5474a", "#9a5a4c", "#3a1f14", ["#d98a80", "#6d1d22", "#f0b7a6"]));
  const chickIn = once(() => cutFace("#f1dfc4", "#ecd3b0", "#a5682f", ["#fff6e6", "#c9a57a", "#e2c39a"]));
  const GLAZE = {
    plain: { beef: ["#6d4327", "#7d5031", "#573319"], crust: "#5b3420", chick: "#b9773a", shr: "#f09468", r: 0.52, cc: 0.15 },
    gochujang: { beef: ["#7a2a14", "#8f3616", "#5a2012"], crust: "#5e2012", chick: "#a53d17", shr: "#e0542c", r: 0.42, cc: 0.4, cap: "#f0b48c" },
    soy: { beef: ["#5a3119", "#6b3d20", "#472411"], crust: "#3c1e10", chick: "#8c4d1f", shr: "#dc7f4a", r: 0.33, cc: 0.65 },
    teriyaki: { beef: ["#5c2a10", "#6e3614", "#431c0a"], crust: "#3e1b0b", chick: "#7b3a12", shr: "#c9683a", r: 0.22, cc: 0.95, cap: "#dca468" },
    basil: { beef: ["#6a3f22", "#7a4a29", "#533016"], crust: "#4a2a17", chick: "#a7672f", shr: "#e98556", r: 0.42, cc: 0.4 },
    vodka: { beef: ["#7c3f20", "#8d4a26", "#653018"], crust: "#5b3420", chick: "#b9773a", shr: "#f09468", r: 0.42, cc: 0.4 },
  };
  const mound = (r, s = 1) => 0.44 + 0.17 * s * (1 - Math.pow(r / 0.98, 2.2));
  const at = (a, r) => [Math.cos(a) * r, -Math.sin(a) * r];
  const facing = (x, z, y) => new T.Vector3(x * 0.42, 1, z * 0.42).normalize();
  const lie = (n, spin, tip = 0) => new T.Quaternion().setFromUnitVectors(UP, n).multiply(new T.Quaternion().setFromAxisAngle(UP, spin)).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), tip));
  const one = (p, q, s = 1, c = null) => ({ p: new T.Vector3(...p), q, s: s.isVector3 ? s : new T.Vector3(s, s, s), c: c && new T.Color(c) });
  /* a spot in a slice of the bowl, from the middle out */
  const spot = (z, rMax = 0.86, rMin = 0.06) => { const a = lerp(z.a, z.b, rnd()), r = Math.sqrt(lerp(rMin * rMin, rMax * rMax, rnd())); return [a, r, ...at(a, r)]; };
  const edgeFall = (z, a, r) => smoothstep(Math.min(a - z.a, z.b - a) * (r + 0.15), 0, 0.3) * (1 - smoothstep(r, 0.62, 0.95));
  const ALL = { a: 0, b: Math.PI * 2 };

  /* ── ingredients: each returns [geometry, material, pieces] lists ── */
  const KIT = {
    rice(z, s, tone = ["#efe6d2", "#e4d9c2", "#f7efdf"]) {
      const it = []; for (let i = 0; i < 3500; i++) { const [, r, x, zz] = spot(ALL, 0.955, 0); it.push(one([x, mound(r, s) + rnd(-0.014, 0.034), zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.6, 0.6)), rnd(0.85, 1.12), pick(tone))); }
      return [[grain(), mat(0xffffff, 0.38, { sheen: 0.3 }), it], bed(tone[2], s)];
    },
    brown: (z, s) => KIT.rice(z, s, ["#b98d5c", "#c79b69", "#a67a4b"]),
    noodles(z, s) {
      const geos = [0, 1, 2, 3, 4].map((k) => { const pts = [], r0 = 0.25 + k * 0.13, ph = rnd(0, 6); for (let i = 0; i < 26; i++) { const t = i / 25, r = clamp(r0 + 0.14 * Math.sin(t * 7 + ph), 0.04, 0.9), [x, zz] = at(ph + t * 4.4, r); pts.push(new T.Vector3(x, mound(r, s) - 0.02 + 0.03 * Math.sin(t * 19 + ph), zz)); } return new T.TubeGeometry(new T.CatmullRomCurve3(pts), 90, 0.024, 7); });
      return [...geos.map((g) => [g, mat(0xffffff, 0.3, { clearcoat: 0.4 }), Array.from({ length: 13 }, (_, i) => one([0, rnd(-0.03, 0.05), 0], new T.Quaternion().setFromEuler(new T.Euler(rnd(-0.05, 0.05), i * 0.49 + rnd(0, 0.3), rnd(-0.05, 0.05))), rnd(0.93, 1.03), pick(["#f0d9a6", "#ead09a", "#f5e2b6"])))]), bed("#e2c88f", s)];
    },
    romaine(z, s) {
      const it = []; for (let i = 0; i < 40; i++) { const [, r, x, zz] = spot(ALL, 0.8, 0); it.push(one([x, mound(r, s) + rnd(-0.06, 0.03), zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.4, 0.4)), rnd(0.7, 1.1), pick(["#6fae3c", "#88c04e", "#5b9a32", "#b8d77c"]))); }
      return [[leaf(), mat(0xffffff, 0.45, { side: T.DoubleSide }), it], bed("#5f9436", s * 0.8)];
    },
    rigatoni(z, s) {
      const g = new T.CylinderGeometry(0.092, 0.092, 0.27, 36, 1, true), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const k = (i % 37) % 2 ? 1 : 0.93; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals();
      const it = []; for (let i = 0; i < 95; i++) { const [, r, x, zz] = spot(ALL, 0.82, 0); it.push(one([x, mound(r, s) + rnd(-0.03, 0.1) * (1 - r * 0.6), zz], lie(facing(x, zz), rnd(0, 6.3), Math.PI / 2 + rnd(-0.6, 0.6)), rnd(0.9, 1.05), pick(["#e08a45", "#d97c38", "#e79a55", "#cf6f30"]))); }
      return [[g, mat(0xffffff, 0.33, { side: T.DoubleSide, clearcoat: 0.5, clearcoatRoughness: 0.3 }), it], bed("#c8622b", s)];
    },
    beef(z, s, k) {
      const G = GLAZE[k], sets = lumps().map((g) => [g, mat(0xffffff, G.r, { clearcoat: G.cc, clearcoatRoughness: 0.35 }), []]);
      for (let i = 0; i < (pastaOn ? 340 : 1150); i++) { const [a, r, x, zz] = spot(z, 0.88, 0.02), f = edgeFall(z, a, r); if (f < 0.06 && rnd() > 0.35) continue; sets[i % 4][2].push(one([x, mound(r, s) + rnd(0, 0.02) + f * 0.17 * s * Math.pow(rnd(), 0.5), zz], new T.Quaternion().setFromEuler(new T.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6))), new T.Vector3(rnd(0.55, 1.35), rnd(0.5, 1), rnd(0.55, 1.2)), pick(G.beef))); }
      return sets;
    },
    steak: (z, s, k) => slices(z, s, steakIn(), GLAZE[k].crust, GLAZE[k], 0.95),
    chicken: (z, s, k) => slices(z, s, chickIn(), GLAZE[k].chick, GLAZE[k], 1.08),
    shrimp(z, s, k) {
      const pts = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * 4.1; pts.push(new T.Vector3(Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13)); }
      const g = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 48, 0.062, 12), p = g.attributes.position, col = new Float32Array(p.count * 3), c = new T.Color(), v = new T.Vector3();
      for (let i = 0; i < p.count; i++) {
        const u = Math.floor(i / 13) / 48, o = new T.CatmullRomCurve3(pts).getPointAt(u), w = 1.12 - 0.72 * u + 0.05 * Math.sin(u * 46);
        v.fromBufferAttribute(p, i).sub(o).multiplyScalar(w).add(o); p.setXYZ(i, v.x, v.y, v.z);
        const out = clamp((Math.hypot(v.x, v.z) - 0.1) * 9, 0, 1), band = 0.5 + 0.5 * Math.sin(u * 46);
        c.set("#f3c9ae").lerp(new T.Color(GLAZE[k].shr), out * (0.45 + 0.55 * band)); if (u > 0.93) c.set("#e2562c"); col.set([c.r, c.g, c.b], i * 3);
      }
      g.setAttribute("color", new T.BufferAttribute(col, 3)); g.computeVertexNormals();
      const it = []; for (let i = 0; i < 13; i++) { const t = (i + 0.5) / 13, a = lerp(z.a, z.b, 0.12 + 0.76 * ((i * 0.618) % 1)), r = 0.2 + 0.52 * t, [x, zz] = at(a, r); it.push(one([x, mound(r, s) + 0.07 + 0.05 * (1 - r), zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.35, 0.35)), rnd(1.05, 1.25))); }
      return [[g, mat(0xffffff, 0.3, { vertexColors: true, clearcoat: 0.6 }), it]];
    },
    kimchi(z, s) {
      const it = []; for (let i = 0; i < 46; i++) { const [a, r, x, zz] = spot(z, 0.84, 0.3), f = edgeFall(z, a, r); it.push(one([x, mound(r, s) + 0.02 + f * 0.13 * rnd(), zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.7, 0.7)), rnd(0.7, 1.15), pick(["#d2421c", "#e05a24", "#c23414", "#eb8a4a", "#f0b070"]))); }
      return [[kim(), mat(0xffffff, 0.24, { side: T.DoubleSide, clearcoat: 0.9, clearcoatRoughness: 0.2 }), it]];
    },
    cucumber(z, s) {
      const face = picture(128, 128, (x, w) => { x.fillStyle = "#2f6b2c"; x.fillRect(0, 0, w, w); const g = x.createRadialGradient(64, 64, 6, 64, 64, 60); g.addColorStop(0, "#e9f2c4"); g.addColorStop(0.55, "#d8eaae"); g.addColorStop(1, "#a9d07e"); x.fillStyle = g; x.beginPath(); x.arc(64, 64, 59, 0, 7); x.fill(); for (let i = 0; i < 18; i++) { const a = (i / 18) * 6.283; x.fillStyle = "rgba(250,252,225,.85)"; x.beginPath(); x.ellipse(64 + Math.cos(a) * 27, 64 + Math.sin(a) * 27, 7, 2.6, a, 0, 7); x.fill(); } });
      const g = new T.CylinderGeometry(0.17, 0.17, 0.024, 32), m = [mat("#2f6b2c", 0.4), mat(0xffffff, 0.28, { map: face, clearcoat: 0.5 }), mat(0xffffff, 0.28, { map: face })], it = [];
      for (let i = 0; i < 13; i++) { const t = (i % 7) / 6, a = lerp(z.a + 0.14, z.b - 0.14, t), r = i < 7 ? 0.7 : 0.44, [x, zz] = at(a, r); it.push(one([x, mound(r, s) + 0.055 + (i % 7) * 0.004, zz], lie(facing(x, zz), a + rnd(-0.2, 0.2), 0.42), rnd(0.9, 1.05))); }
      return [[g, m, it]];
    },
    peas(z, s) {
      const g = new T.SphereGeometry(1, 28, 12), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setXYZ(i, x * 0.27, p.getY(i) * (0.026 + 0.012 * Math.cos(x * 15)), p.getZ(i) * 0.074 + 0.05 * x * x); } g.computeVertexNormals();
      const it = [], mid = (z.a + z.b) / 2; for (let i = 0; i < 17; i++) { const a = lerp(z.a + 0.12, z.b - 0.12, ((i * 0.618) % 1)), r = 0.42 + 0.34 * ((i * 0.37) % 1), [x, zz] = at(a, r); it.push(one([x, mound(r, s) + 0.035 + i * 0.006, zz], lie(facing(x, zz), mid + rnd(-0.4, 0.4), rnd(-0.12, 0.12)), rnd(0.9, 1.1), pick(["#5fae33", "#6fbf3d", "#4f9c2c", "#80c94c"]))); }
      return [[g, mat(0xffffff, 0.33, { clearcoat: 0.45 }), it]];
    },
    cabbage(z, s) {
      const pts = [0, 1, 2, 3, 4].map((i) => new T.Vector3((i - 2) * 0.075, 0.018 * Math.sin(i * 2), 0.03 * Math.cos(i * 1.7))), g = new T.TubeGeometry(new T.CatmullRomCurve3(pts), 16, 0.009, 5), it = [];
      for (let i = 0; i < 260; i++) { const [a, r, x, zz] = spot(z, 0.86, 0.15), f = edgeFall(z, a, r); it.push(one([x, mound(r, s) + 0.02 + f * 0.2 * rnd(), zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.5, 0.5)), rnd(0.8, 1.2), pick(["#eef4d2", "#dcebb2", "#cfe39c", "#f6f8e4"]))); }
      return [[g, mat(0xffffff, 0.4), it]];
    },
    beans(z, s) {
      const g = new T.SphereGeometry(1, 14, 10); g.scale(0.062, 0.04, 0.042); const it = [];
      for (let i = 0; i < 170; i++) { const [a, r, x, zz] = spot(z, 0.86, 0.2), f = edgeFall(z, a, r); it.push(one([x, mound(r, s) + 0.02 + f * 0.11 * rnd(), zz], new T.Quaternion().setFromEuler(new T.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6))), rnd(0.88, 1.08), pick(["#1d1216", "#26171b", "#150d10"]))); }
      return [[g, mat(0xffffff, 0.2, { clearcoat: 0.8 }), it]];
    },
    pico(z, s) {
      const g = lump(0.05, 0, 0, 1), it = [], b = new T.BoxGeometry(0.07, 0.06, 0.07);
      for (let i = 0; i < 130; i++) { const [a, r, x, zz] = spot(z, 0.84, 0.2), f = edgeFall(z, a, r); it.push(one([x, mound(r, s) + 0.02 + f * 0.12 * rnd(), zz], new T.Quaternion().setFromEuler(new T.Euler(rnd(0, 6), rnd(0, 6), rnd(0, 6))), rnd(0.65, 1.1), pick(["#d6301f", "#e04a2c", "#c4261a", "#f4efe9", "#ead9e2", "#3f8f34"]))); }
      return [[b, mat(0xffffff, 0.25, { clearcoat: 0.7 }), it.slice(0, 90)], [g, mat(0xffffff, 0.3, { clearcoat: 0.6 }), it.slice(90)]];
    },
    cheese(z, s) {
      const g = new T.BoxGeometry(0.2, 0.016, 0.022), it = [];
      for (let i = 0; i < 170; i++) { const [a, r, x, zz] = spot(z, 0.8, 0.12), f = edgeFall(z, a, r); it.push(one([x, mound(r, s) + 0.03 + f * 0.13 * rnd(), zz], lie(facing(x, zz), rnd(0, 6.3), 0).multiply(new T.Quaternion().setFromEuler(new T.Euler(rnd(-0.4, 0.4), 0, rnd(-0.4, 0.4)))), rnd(0.6, 1.1), pick(["#f7c95c", "#fbe3a0", "#f2b843", "#fff0c4"]))); }
      return [[g, mat(0xffffff, 0.45), it]];
    },
    jammy(z, s) {
      const shell = new T.SphereGeometry(1, 36, 18, 0, 6.2832, Math.PI / 2, Math.PI / 2), cap = new T.CircleGeometry(1, 48), yolk = new T.SphereGeometry(1, 32, 12, 0, 6.2832, 0, Math.PI / 2);
      cap.rotateX(-Math.PI / 2); shell.scale(0.21, 0.17, 0.275); cap.scale(0.21, 1, 0.275); yolk.scale(0.122, 0.032, 0.14); yolk.translate(0, 0.001, 0.02);
      const ytex = picture(128, 64, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "#f47a08"); g.addColorStop(0.55, "#f98a10"); g.addColorStop(1, "#ffc04a"); x.fillStyle = g; x.fillRect(0, 0, w, h); });
      const it = [-1, 1].map((k) => { const a = z.mid + k * 0.31, r = 0.56, [x, zz] = at(a, r); return one([x, mound(r, s) + 0.2, zz], new T.Quaternion().setFromEuler(new T.Euler(0.34, k * 0.28 + 0.1, k * -0.1)), 1); });
      return [[shell, mat("#fdfaf2", 0.3, { clearcoat: 0.3 }), it], [cap, mat("#fffdf6", 0.32), it], [yolk, mat(0xffffff, 0.16, { map: ytex, clearcoat: 1, clearcoatRoughness: 0.08 }), it]];
    },
    fried(z, s) {
      const n = 72, rings = 14, pos = [], uv = [], ix = [];
      for (let j = 0; j <= rings; j++) for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, e = 0.41 * (1 + 0.07 * Math.sin(a * 3 + 1) + 0.05 * Math.sin(a * 7) + 0.02 * Math.sin(a * 17)), k = j / rings, r = e * k; pos.push(Math.cos(a) * r, 0.05 * Math.exp(-k * k * 5) + 0.018 - 0.035 * Math.pow(k, 5) + 0.012 * k * k * Math.sin(a * 9), Math.sin(a) * r); uv.push(0.5 + Math.cos(a) * k * 0.5, 0.5 + Math.sin(a) * k * 0.5); if (j < rings) { const b = j * n + i, c = j * n + ((i + 1) % n); ix.push(b, c, b + n, c, c + n, b + n); } }
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals();
      const tex = picture(256, 256, (x, w) => { const q = x.createRadialGradient(128, 128, 60, 128, 128, 128); q.addColorStop(0, "#fffdf7"); q.addColorStop(0.72, "#fdf5e2"); q.addColorStop(0.9, "#dca35a"); q.addColorStop(1, "#8a4a18"); x.fillStyle = q; x.fillRect(0, 0, w, w); for (let i = 0; i < 160; i++) { const a = rnd(0, 6.3), r = rnd(98, 127); x.fillStyle = `rgba(120,60,18,${rnd(0.1, 0.5)})`; x.beginPath(); x.arc(128 + Math.cos(a) * r, 128 + Math.sin(a) * r, rnd(1, 4), 0, 7); x.fill(); } });
      const yolk = new T.SphereGeometry(0.135, 32, 16, 0, 6.2832, 0, Math.PI / 2); yolk.scale(1, 0.62, 1); yolk.translate(0.02, 0.05, 0.01);
      const [x, zz] = at(z.mid, 0.36), it = [one([x, mound(0.36, s) + 0.14, zz], new T.Quaternion().setFromEuler(new T.Euler(0.2, 0.3, -0.06)), 1.12)];
      return [[g, mat(0xffffff, 0.3, { map: tex, side: T.DoubleSide, clearcoat: 0.5 }), it], [yolk, mat("#fb9d14", 0.12, { clearcoat: 1 }), it]];
    },
    scallion(z, s, k, top) {
      const g = new T.CylinderGeometry(0.036, 0.036, 0.034, 18, 1, true), it = [];
      for (let i = 0; i < 74; i++) { const [, r, x, zz] = spot(rnd() > 0.2 ? top : ALL, 0.72, 0.03); it.push(one([x, mound(r, s) + rise(x, zz) + 0.035, zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.7, 0.7)), rnd(0.7, 1.15), pick(["#4f9d2e", "#69b53d", "#8ccb58", "#c4e49a"]))); }
      return [[g, mat(0xffffff, 0.4, { side: T.DoubleSide }), it]];
    },
    sesame(z, s, k, top) {
      const g = new T.SphereGeometry(1, 7, 5); g.scale(0.011, 0.008, 0.019); const it = [];
      for (let i = 0; i < 190; i++) { const [, r, x, zz] = spot(rnd() > 0.15 ? top : ALL, 0.8, 0.02); it.push(one([x, mound(r, s) + rise(x, zz) + 0.022, zz], lie(facing(x, zz), rnd(0, 6.3)), rnd(0.85, 1.2), pick(["#fbeccb", "#f3dba8", "#fff6df"]))); }
      return [[g, mat(0xffffff, 0.45), it]];
    },
    basil(z, s, k, top) {
      const g = leafGeo(0.27, 0.075, 0.006, 0.05), it = [];
      for (let i = 0; i < 26; i++) { const [, r, x, zz] = spot(top, 0.72, 0.05); it.push(one([x, mound(r, s) + rise(x, zz) + 0.04, zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.5, 0.5)), rnd(0.75, 1.2), pick(["#2f7a2c", "#3d8f35", "#256a28"]))); }
      return [[g, mat(0xffffff, 0.4, { side: T.DoubleSide }), it]];
    },
    parmesan(z, s) {
      const g = new T.BoxGeometry(0.075, 0.008, 0.012), it = [];
      for (let i = 0; i < 330; i++) { const [, r, x, zz] = spot(ALL, 0.6, 0); it.push(one([x, mound(r, s) + 0.15 * (1 - r * 0.6) + rnd(0, 0.03), zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.4, 0.4)), rnd(0.6, 1.2), pick(["#fff6dc", "#fdeec4", "#fffaf0"]))); }
      return [[g, mat(0xffffff, 0.55), it]];
    },
    chili(z, s, k, top, heat) {
      const g = new T.BoxGeometry(0.026, 0.006, 0.02), it = [];
      for (let i = 0; i < heat * 45; i++) { const [, r, x, zz] = spot(top, 0.78, 0.03); it.push(one([x, mound(r, s) + rise(x, zz) + 0.026, zz], lie(facing(x, zz), rnd(0, 6.3), rnd(-0.4, 0.4)), rnd(0.6, 1.3), pick(["#c61d10", "#e03418", "#8f130b"]))); }
      return [[g, mat(0xffffff, 0.35, { clearcoat: 0.4 }), it]];
    },
  };
  let Z = {}, protTall = 0, pastaOn = false;
  const rise = (x, z) => { const a = (Math.atan2(-z, x) + Math.PI * 2) % (Math.PI * 2), r = Math.hypot(x, z), q = Z.prot; if (!q) return 0; const b = a < q.a ? a + Math.PI * 2 : a; return b > q.a && b < q.b ? edgeFall(q, b, r) * protTall : 0; };
  function bed(color, s) {
    const pts = []; for (let i = 0; i <= 24; i++) { const r = (i / 24) * 0.985; pts.push(new T.Vector2(r, mound(r, s) - 0.018)); }
    const g = new T.LatheGeometry(pts, 60); return [g, mat(color, 0.6, { side: T.DoubleSide }), [one([0, 0, 0], new T.Quaternion(), 1)], true];
  }
  function slices(z, s, inside, crust, G, k) {
    const it = [], n = 9, mid = (z.a + z.b) / 2, f = Math.cos(mid) < 0 ? -1 : 1, dir = new T.Vector3(Math.sin(mid) * f, 0, Math.cos(mid) * f), out = new T.Vector3(Math.cos(mid), 0, -Math.sin(mid));
    for (let i = 0; i < n; i++) {
      const t = (i - (n - 1) / 2) * 0.138 + rnd(-0.012, 0.012), c = out.clone().multiplyScalar(0.44 - Math.abs(t) * 0.1 + rnd(-0.03, 0.03)).addScaledVector(dir, t), r = Math.hypot(c.x, c.z);
      const q = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 0, 1), dir).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), -1.08 + rnd(-0.07, 0.07))).multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 0, 1), rnd(-0.1, 0.1)));
      it.push(one([c.x, mound(r, s) + 0.115, c.z], q, new T.Vector3(k * (1 - Math.abs(t) * 0.28), k * 1.1, 1.05)));
    }
    return [[slab(), [mat(G.cap || 0xffffff, 0.34, { map: inside, clearcoat: 0.35 }), mat(crust, G.r, { clearcoat: G.cc, clearcoatRoughness: 0.3 })], it]];
  }

  /* ── bowls and layers ── */
  const SEAT = [[0, 0], [-1.75, -1.75], [1.75, -1.75], [0, -3.3]], bowls = SEAT.map(([x, z], i) => {
    const g = new T.Group(), b = new T.Mesh(bowlGeo, bowlMat); b.castShadow = b.receiveShadow = true; g.add(b); g.position.set(x, 0, z); g.rotation.y = i * 0.22; g.userData = { k: i ? 0 : 1, to: i ? 0 : 1 }; g.visible = !i; scene.add(g); return g;
  });
  const layers = new Map(), leaving = [];
  function make(name, zone, args) {
    seed = 11 + [...name].reduce((n, c) => n * 7 + c.charCodeAt(0), 3) % 9973;
    const parts = KIT[name](zone, ...args).filter((p) => p[2].length).map(([geo, material, items, whole]) => {
      const first = new T.InstancedMesh(geo, material, items.length);
      items.forEach((i, n) => { i.d = whole ? 0 : 0.55 * (n / items.length) + rnd(0, 0.12); i.m = new T.Matrix4().compose(i.p, i.q, i.s); first.setMatrixAt(n, i.m); if (i.c) first.setColorAt(n, i.c); });
      const all = bowls.map((b, k) => { const m = k ? new T.InstancedMesh(geo, material, items.length) : first; m.instanceMatrix = first.instanceMatrix; m.instanceColor = first.instanceColor; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; b.add(m); return m; });
      return { all, items, whole };
    });
    return { parts, t: still ? 1 : 0, to: 1, dirty: true };
  }
  const M4 = new T.Matrix4(), P = new T.Vector3(), S3 = new T.Vector3();
  function pose(l) {
    for (const { all, items, whole } of l.parts) {
      const im = all[0].instanceMatrix;
      items.forEach((i, n) => {
        if (l.t >= 1) { i.m.toArray(im.array, n * 16); return; }
        const k = l.to ? clamp((l.t - i.d) / 0.33, 0, 1) : clamp(l.t * 1.4 - i.d * 0.5, 0, 1), e = 1 - Math.pow(1 - k, 3), pop = l.to ? e * (1 + 0.16 * Math.sin(k * Math.PI)) : e;
        P.copy(i.p); if (!whole) P.y += l.to ? (1 - e) * 0.75 : (1 - e) * 0.25; else P.y -= (1 - e) * 0.2;
        M4.compose(P, i.q, S3.copy(i.s).multiplyScalar(Math.max(0.0001, whole ? lerp(0.5, 1, e) * (k > 0 ? 1 : 0.0001) : pop))).toArray(im.array, n * 16);
      });
      im.needsUpdate = true;
    }
  }
  const drop = (l) => l.parts.forEach(({ all }) => all.forEach((m) => { m.parent.remove(m); m.geometry.dispose(); [m.material].flat().forEach((x) => x.dispose()); }));

  let cfg = null, yaw = 0, yawV = 0, steamOn = 0;
  function set(c) {
    cfg = c; const s = 0.55 + 0.45 * c.size, sides = c.sides.filter(Boolean), pasta = c.base === "rigatoni"; pastaOn = pasta;
    // Share the bowl out: the protein gets the biggest slice, each side its own, and a little of the base shows at the front.
    const w = [["prot", c.prot ? 2.5 : 0], ...sides.map((x, i) => ["s" + i, 1.15])].filter((x) => x[1]), sum = w.reduce((n, x) => n + x[1], 0) + (c.egg ? 1.15 : 0.55);
    let a = pasta ? 0 : Math.PI * (c.egg ? 1.78 : 1.62) - 0; Z = {};
    a -= 0; let cur = a - Math.PI * 2 + (c.egg ? 0.1 : 0);
    const eggSpan = ((c.egg ? 1.15 : 0.55) / sum) * Math.PI * 2; cur += 0;
    // Sides run from the right round the back, the protein takes the left.
    for (const [k, v] of [...w.slice(c.prot ? 1 : 0), ...(c.prot ? [w[0]] : [])]) { const span = (v / sum) * Math.PI * 2; Z[k] = { a: cur, b: cur + span, mid: cur + span / 2 }; cur += span; }
    const egg = { mid: cur + eggSpan / 2, a: cur, b: cur + eggSpan };
    if (pasta) Z.prot = { a: 0, b: Math.PI * 2, mid: 0 };
    for (const k in Z) { const n = Math.floor(Z[k].a / (Math.PI * 2)) * Math.PI * 2; Z[k].a -= n; Z[k].b -= n; Z[k].mid -= n; }
    protTall = pasta ? 0.1 : c.prot === "beef" ? 0.13 * s : c.prot === "shrimp" ? 0.08 : 0.2;
    const top = Z.prot || ALL, want = new Map(), show = new Set(c.show), id = (z) => (z ? `${z.a.toFixed(2)}-${z.b.toFixed(2)}` : "");
    if (show.has("base")) want.set(`${c.base}|${s}`, [c.base, ALL, [s]]);
    if (c.prot && show.has("prot")) want.set(`${c.prot}|${s}|${c.glaze}|${id(Z.prot)}`, [c.prot, Z.prot, [s + (pasta ? 0.25 : 0), c.glaze]]);
    if (show.has("sides")) sides.forEach((x, i) => want.set(`${x}|${s}|${id(Z["s" + i])}`, [x, Z["s" + i], [s]]));
    if (c.egg && show.has("egg")) want.set(`${c.egg}|${s}|${id(egg)}`, [c.egg, egg, [s]]);
    if (show.has("gar")) { for (const g of c.gar) want.set(`${g}|${s}|${c.prot}|${id(top)}`, [g, top, [s, 0, top]]); if (c.heat) want.set(`chili${c.heat}|${s}|${c.prot}|${id(top)}`, ["chili", top, [s, 0, top, c.heat]]); }
    for (const [k, l] of layers) if (!want.has(k)) { layers.delete(k); l.to = 0; l.t = Math.min(l.t, 1); leaving.push(l); }
    let wait = leaving.length ? -0.16 : 0;
    for (const [k, [n, z, args]] of want) if (!layers.has(k)) { const l = make(n, z, args); if (!still) l.t = wait; wait -= 0.14; layers.set(k, l); }
    bowls.forEach((b, i) => { b.userData.to = i < c.bowls ? 1 : 0; });
    cold = true; wake();
  }

  /* steam, only over a finished bowl */
  const puff = picture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,.5)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const steam = Array.from({ length: 9 }, (_, i) => { const s = new T.Sprite(new T.SpriteMaterial({ map: puff, transparent: true, opacity: 0, depthWrite: false })); s.userData.o = i / 9; scene.add(s); return s; });

  /* The step being done: up to three small scenes layered over each other, all on this one canvas. A cell without an action shows the dish. */
  const dish = new T.Group(); dish.add(...bowls); scene.add(dish); let acts = null, cells = [], big = -1, told = null, slow = 0;
  const STAY = 5.5; // seconds a line has the scene before the next one it shares it with
  const free = (a) => { scene.remove(a.g); a.g.traverse((m) => { m.geometry?.dispose(); if (m.isInstancedMesh) m.dispose(); }); };
  function play(c, k) {
    if (c.g) free(c); const spec = c.specs[k]; Object.assign(c, { k, t: 0, g: null, tick: null, dish: !spec, in: still ? 1 : 0 }); if (!spec) return;
    acts ??= createActs(KIT); seed = 77; const a = acts(spec); c.g = a.g; c.tick = a.tick; a.g.visible = false; scene.add(a.g); a.tick(0);
  }
  function doing(list, tell) {
    told = tell || told; const old = cells; big = -1;
    cells = list.map((specs) => { const key = JSON.stringify(specs), had = old.findIndex((c) => c.key === key && c.g); if (had >= 0) return old.splice(had, 1)[0]; const c = { key, specs }; play(c, 0); return c; });
    cells.forEach((c, i) => { if (!still && c.t === 0) c.in = -0.12 * i; }); old.forEach((c) => c.g && free(c)); W = 0; cold = true; wake();
  }
  const tellAll = () => told?.(cells.map((c) => c.r), big, cells.map((c) => c.k));
  /* Where each scene goes, in pixels from the top left. They overlap like things crowded on a counter, later ones in front. [x, y, size] as shares of the stage. */
  const TALL = [[], [], [[-0.02, 0, 0.82], [0.17, 0.36, 0.88]], [[-0.02, -0.03, 0.76], [0.28, 0.18, 0.78], [-0.02, 0.43, 0.82]]], WIDE = [[], [], [[0.02, -0.04, 0.62], [0.38, 0.1, 0.64]], [[-0.01, -0.08, 0.52], [0.46, -0.05, 0.52], [0.21, 0.14, 0.58]]];
  function layout() {
    const w = W - inset.l - inset.r, h = H - inset.t - inset.b, n = cells.length, wide = w / h > 1.15, L = (wide ? WIDE : TALL)[n], one = big >= 0 || n < 2;
    // the cluster keeps its shape and sits in the middle of whatever room there is
    const u = wide ? Math.min(w, h * 1.75) : Math.min(w, h / 1.16), ox = (w - u) / 2, oy = (h - u * (wide ? 0.6 : 1.16)) / 2;
    cells.forEach((c, i) => { if (one) c.r = big < 0 || i === big ? [0, 0, w, h] : null; else { const [x, y, z] = L[i]; c.r = [ox + x * u, oy + y * u, z * u, z * u * 0.86]; } }); tellAll();
  }

  /* The graphics card prepares each new material once, and drawing before it has stops the page. So a picture waits for its materials, and the next one's are prepared while this one plays. */
  const looks = readyFirst(gl, scene, () => wake());
  let cold = false, preparing = false, first = null;
  const prepare = () => { cold = false; preparing = true; const go = () => { preparing = false; wake(); }; looks.all(cam).then(go, go); };
  function warm(scenes) {
    acts ??= createActs(KIT); const g = new T.Group(), was = seed; g.visible = false;
    for (const spec of scenes.flat()) if (spec) { seed = 77; const a = acts(spec); a.tick(0); g.add(a.g); }
    seed = was; scene.add(g); const done = () => free({ g });
    // Before the canvas is on the page, one small drawing nobody sees gets the shadows and the pictures onto the card as well.
    const once = () => { if (raf < 0 || canvas.isConnected) return; gl.setSize(64, 64, false); W = 0; cam.position.set(0, 4, 4); cam.lookAt(0, 0, 0); g.visible = true; gl.render(scene, cam); };
    return looks.all(cam).then(once).then(done, done);
  }

  const inset = { l: 0, t: 0, r: 0, b: 0 };
  let raf = 0, last = 0, W = 0, H = 0;
  function size() { if (!canvas.parentElement) { W = 0; return; } const z = canvas.offsetWidth, y = canvas.offsetHeight; if (!z || !y) return; if (z !== W || y !== H) { W = z; H = y; gl.setSize(W, H, false); layout(); } }
  function frame(now) {
    raf = 0; const dt = Math.max(0, Math.min(0.05, (now - last) / 1000 || 0.016)); last = now; let busy = drag;
    size(); if (!W || preparing) return; if (cold) return prepare();
    for (const l of layers.values()) { if (l.t < 1) { l.t = Math.min(1, l.t + dt * 0.95); l.dirty = true; } if (l.dirty) { pose(l); l.dirty = l.t < 1; busy ||= l.dirty; } }
    for (let i = leaving.length; i--;) { const l = leaving[i]; l.t -= dt * 3.2; if (l.t <= 0) { drop(l); leaving.splice(i, 1); } else pose(l); busy = true; }
    let n = 0; bowls.forEach((b, i) => { const u = b.userData; if (u.k !== u.to) { u.k = still ? u.to : u.k + (u.to - u.k) * Math.min(1, dt * 6); if (Math.abs(u.k - u.to) < 0.004) u.k = u.to; busy = true; } b.visible = u.k > 0.01; b.scale.setScalar(Math.max(0.01, lerp(0.6, 1, u.k))); b.position.y = (1 - u.k) * 1.4; b.position.z = SEAT[i][1] - (1 - u.k) * 0.6; n += u.to; });
    if (!drag) { yaw += yawV * dt; yawV *= Math.exp(-dt * 3.4); if (Math.abs(yawV) > 0.004) busy = true; }
    steamOn += ((cfg?.steam ? 1 : 0) - steamOn) * Math.min(1, dt * 2);
    if (steamOn > 0.01 && !still) { busy = true; steam.forEach((s, i) => { const t = (now / 5200 + s.userData.o) % 1, a = i * 2.4; s.position.set(Math.cos(a) * 0.35 + Math.sin(t * 5 + i) * 0.13, 0.55 + t * 1.5, Math.sin(a) * 0.3); s.scale.setScalar(0.5 + t * 0.95); s.material.opacity = 0.13 * Math.sin(t * Math.PI) * steamOn; }); } else steam.forEach((s) => (s.material.opacity = 0));
    for (const c of cells) if (c.r && c.specs.length > 1 && !still) { busy = true; if (c.t > STAY) { play(c, (c.k + 1) % c.specs.length); tellAll(); } }
    gl.setScissorTest(true); gl.setViewport(0, 0, W, H); gl.setScissor(0, 0, W, H); gl.clear();
    const live = cells.some((c) => c.g && c.r);
    cells.forEach((c, i) => {
      if (!c.r) return; if (c.in < 1) { c.in = Math.min(1, c.in + dt * 3.3); busy = true; } c.t += dt; const [x, y, w, h] = c.r, e = 1 - Math.pow(1 - Math.max(0, c.in), 3), one = big >= 0 || cells.length === 1;
      for (const o of cells) if (o.g) o.g.visible = o === c; dish.visible = !!c.dish; steam.forEach((s) => (s.visible = !!c.dish));
      if (c.g) { c.tick(still ? 2.6 : c.t); c.g.position.y = (1 - e) * -0.35; c.g.scale.setScalar(0.88 + 0.12 * e); }
      const as = w / h, act = !!c.g, spread = act ? (one ? 1.27 : 1.12) : [0, 1, 1.6, 1.92, 2.05][n], d = 5.95 * spread * Math.max(1, 1 / as), back = act ? 0.08 : [0, 0, -0.8, -0.8, -1.4][n], side = act ? 0.12 : n === 2 ? -0.85 : 0, pitch = act ? 0.74 : 0.84;
      c.d = !c.d || still || cells.length > 1 ? d : c.d + (d - c.d) * Math.min(1, dt * 5); if (Math.abs(c.d - d) > 0.004) busy = true;
      cam.position.set(Math.sin(yaw) * Math.cos(pitch) * c.d + side, Math.sin(pitch) * c.d, back + Math.cos(yaw) * Math.cos(pitch) * c.d); cam.lookAt(side, act ? 0.58 : 0.3, back);
      cam.aspect = as; cam.updateProjectionMatrix(); const X = x + inset.l, Y = H - inset.t - y - h;
      // each is drawn whole over the ones before it, so its shadow falls on them
      cam.setViewOffset(w, h, -X, -(H - Y - h), W, H); gl.clearDepth();
      gl.render(scene, cam);
    });
    if (first) { first(); first = null; }
    if (live && !still) busy = true;
    // a slow tablet gets a softer picture instead of a stuttering one
    if (live) { slow = slow * 0.95 + dt * 0.05; if (slow > 0.036 && gl.getPixelRatio() > 1) { gl.setPixelRatio(1); gl.setSize(W, H, false); slow = 0; } }
    if (busy) wake();
  }
  function wake() { if (!raf) { raf = requestAnimationFrame(frame); if (performance.now() - last > 80) last = performance.now(); } }

  let drag = false, px = 0;
  canvas.style.touchAction = "pan-y";
  canvas.addEventListener("pointerdown", (e) => { drag = true; px = e.clientX; yawV = 0; canvas.setPointerCapture(e.pointerId); wake(); });
  canvas.addEventListener("pointermove", (e) => { if (!drag) return; const d = -(e.clientX - px) * 0.006; px = e.clientX; yaw += d; yawV = d * 40; });
  for (const n of ["pointerup", "pointercancel"]) canvas.addEventListener(n, () => { drag = false; wake(); });
  const ro = new ResizeObserver(wake); let seen = null;
  return {
    set, wake, act: doing, focus(i) { big = big === i ? -1 : i; layout(); wake(); }, at(x, y) { let k = -1, m = 1; cells.forEach((c, i) => { if (!c.r) return; const d = Math.hypot((x - c.r[0] - c.r[2] / 2) / c.r[2], (y - c.r[1] - c.r[3] / 2) / c.r[3]) - i * 0.03; if (d < m) { m = d; k = i; } }); return k; },
    warm, peek(t) { cold = preparing = false; for (const c of cells) { c.t = t; c.in = 1; } cancelAnimationFrame(raf); raf = 0; frame(performance.now()); cancelAnimationFrame(raf); raf = 0; },
    watch(drawn) { first = drawn; cells.forEach((c) => c.g && free(c)); cells = [{ dish: true, specs: [null], k: 0, t: 0, in: 1, key: "" }]; big = -1; if (seen) ro.unobserve(seen); seen = canvas.parentElement; ro.observe(seen); W = 0; wake(); },
    insets(l, t, r, b) { Object.assign(inset, { l, t, r, b }); wake(); },
    dispose() { cancelAnimationFrame(raf); raf = -1; ro.disconnect(); cells.forEach((c) => c.g && free(c)); cells = []; for (const l of [...layers.values(), ...leaving]) drop(l); gl.dispose(); gl.forceContextLoss(); },
    settle() { cold = preparing = false; for (const l of layers.values()) { l.t = 1; l.dirty = true; } while (leaving.length) drop(leaving.pop()); bowls.forEach((b) => (b.userData.k = b.userData.to)); for (const c of cells) { c.d = 0; c.in = 1; } cancelAnimationFrame(raf); raf = 0; frame(performance.now()); },
  };
}
