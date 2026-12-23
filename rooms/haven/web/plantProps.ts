import * as THREE from "three";
import { Leaves, V, clamp, leafGeo, lerp, picture, rnd, type LeafShape } from "@ceo/engine/web/home/leaves.ts";

/**
 * The toy theatre the tales are acted out with (#1352): small painted things that rise on the ring round a noble's
 * plinth, do their part and are carried off. Each is drawn in code, stands on y = 0, faces +Z and is about 0.2 tall.
 * A toy moves only by the tale's own clock, so pausing or going back in the recording pauses and rewinds the play.
 */
export interface Toy {
  g: THREE.Group;
  /** `s` seconds of the tale since it came on; `time` runs on by itself for flicker and breath. */
  step?: (s: number, time: number) => void;
}
export type Skin = "marble" | "gold" | "sword" | "split" | "frond" | "plain";
export interface PropKit {
  env: THREE.Texture | null;
  /** A leaf material of its own, so one toy can wither without the rest. */
  leaf: (skin: Skin) => THREE.MeshStandardMaterial;
}

export const smooth = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };
const GREEN = new THREE.Color(1, 1, 1), DRY = new THREE.Color(1.25, 0.74, 0.26);
/** Dries a leaf material out, 0 green to 1 brown, and hangs it. */
export function wither(m: THREE.Material, dry: number, droop: number) {
  const s = m as THREE.MeshStandardMaterial;
  s.color?.lerpColors(GREEN, DRY, dry).multiplyScalar(1 - 0.35 * dry);
  s.emissive?.setScalar(1 - 0.8 * dry);
  const d = m.userData.droop as { value: number } | undefined;
  if (d) d.value = droop;
}

const HEART: LeafShape = { w: (t) => 0.47 * Math.pow(Math.sin(Math.PI * (0.27 + 0.73 * t)), 0.82) * (1 - 0.3 * Math.pow(t, 6)), lobe: 0.2, fold: 0.2, curl: 0.34 };
const SWORD: LeafShape = { w: (t) => 0.075 * (0.62 + 1.1 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.12))) * Math.pow(1 - t, 0.42), lobe: 0, fold: 0.7, curl: 0.03 };
const BLADE: LeafShape = { w: (t) => 0.06 * Math.pow(Math.sin(Math.PI * clamp(0.08 + t * 0.92, 0, 1)), 0.6), lobe: 0, fold: 0.6, curl: 0.14 };
const SPLIT: LeafShape = { w: (t) => 0.5 * Math.pow(Math.sin(Math.PI * (0.24 + 0.76 * t)), 0.72) * (1 - 0.18 * Math.pow(t, 5)), lobe: 0.24, fold: 0.1, curl: 0.26 };

export function props({ env, leaf }: PropKit) {
  const std = (color: THREE.ColorRepresentation, roughness = 0.6, o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
  const lit = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) });
  const gold = std(0xf0bd5a, 0.26, { metalness: 1, envMap: env, envMapIntensity: 0.9 }), steel = std(0xd5dce3, 0.22, { metalness: 1, envMap: env, envMapIntensity: 0.9 });
  const black = std(0x17181c, 0.45), wood = std(0x8a5a33, 0.62), pale = std(0xc99a63, 0.6), stone = std(0x9a948c, 0.9), china = std(0xfbf7ef, 0.25), clay = std(0xb8623c, 0.75);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.05, roughness: 0.04, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
  const water = new THREE.MeshPhysicalMaterial({ color: 0x5cc4ff, emissive: 0x1e7fc4, emissiveIntensity: 0.5, transparent: true, opacity: 0.72, roughness: 0.05, clearcoat: 1, depthWrite: false });
  const halo = picture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,255,255,.95)"); g.addColorStop(0.3, "rgba(255,255,255,.3)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = !(mat instanceof THREE.MeshBasicMaterial) && !mat.transparent;
    to.add(m);
    return m;
  };
  const box = (to: THREE.Object3D, w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => add(to, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const rod = (to: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) => {
    const d = b.clone().sub(a), m = add(to, new THREE.CylinderGeometry(r, r, d.length(), 10), mat);
    m.position.copy(a).addScaledVector(d, 0.5);
    m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    return m;
  };
  const lathe = (to: THREE.Object3D, pts: [number, number][], mat: THREE.Material, n = 36) => add(to, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n), mat);
  const glow = (to: THREE.Object3D, size: number, color: number, o: number, x = 0, y = 0, z = 0) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color, opacity: o, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    to.add(s);
    return s;
  };
  const toy = (build: (g: THREE.Group) => Toy["step"] | void): Toy => { const g = new THREE.Group(), step = build(g); return step ? { g, step } : { g }; };
  const inside = (to: THREE.Object3D, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); to.add(g); return g; };
  const hearts = leafGeo(HEART, 8, 10), swords = leafGeo(SWORD, 6, 16), blades = leafGeo(BLADE, 4, 10), splits = leafGeo(SPLIT, 12, 16);

  const ring = (to: THREE.Object3D, r: number, t: number, mat: THREE.Material, y: number) => { const m = add(to, new THREE.TorusGeometry(r, t, 8, 40), mat, 0, y, 0); m.rotation.x = Math.PI / 2; return m; };
  const crownOn = (to: THREE.Object3D, r: number, y: number) => {
    const c = inside(to, 0, y);
    lathe(c, [[r * 0.94, 0], [r, 0], [r * 1.04, r * 0.4], [r * 0.98, r * 0.4], [r * 0.94, 0]], gold);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2, s = add(c, new THREE.ConeGeometry(r * 0.2, r * 0.8, 5), gold, Math.sin(a) * r, r * 0.75, Math.cos(a) * r); s.rotation.set(Math.cos(a) * 0.15, 0, -Math.sin(a) * 0.15); add(c, new THREE.SphereGeometry(r * 0.12, 8, 6), china, Math.sin(a) * r * 1.09, r * 1.2, Math.cos(a) * r * 1.09); }
    return c;
  };

  /** A small plant in a pot. `mat` is its own, to dry or hang. */
  const sprout = (skin: Skin, o: { crown?: boolean; trail?: number; pot?: number; tall?: number } = {}): Toy & { mat: THREE.MeshStandardMaterial; crown: THREE.Group | null; top: THREE.Group } => {
    const g = new THREE.Group(), mat = leaf(skin), L = new Leaves(), top = inside(g), stem = std(0x5f8a3f, 0.7), H = 0.06, tall = o.tall ?? 0.14;
    g.userData.alive = 2;
    lathe(g, [[0, 0], [0.034, 0], [0.043, H], [0.038, H], [0.036, H * 0.86], [0, H * 0.86]], std(o.pot ?? 0xcfb9a8, 0.55));
    if (skin === "sword") for (let i = 0; i < 7; i++) { const a = i * 2.4; L.put(V(Math.cos(a) * 0.014, H * 0.8, Math.sin(a) * 0.014), V(Math.cos(a) * 0.16, 1, Math.sin(a) * 0.12), V(rnd(-0.4, 0.4), 0, 1), tall * rnd(0.8, 1.35), rnd(0.9, 1.15)); }
    else if (skin === "frond") for (let i = 0; i < 9; i++) {
      const a = i * 2.4, out = V(Math.cos(a), 0, Math.sin(a)), c = new THREE.QuadraticBezierCurve3(V(0, H * 0.8, 0), out.clone().multiplyScalar(tall * 0.35).setY(H + tall * 1.15), out.clone().multiplyScalar(tall * 0.95).setY(H + tall * 0.75));
      add(top, new THREE.TubeGeometry(c, 14, 0.0015, 5), stem);
      for (let k = 0; k < 9; k++) for (const s of [-1, 1]) { const u = 0.3 + (0.7 * k) / 8, al = c.getTangentAt(u); L.put(c.getPointAt(u), al.clone().cross(V(0, 1, 0)).normalize().multiplyScalar(s).addScaledVector(al, 0.7).add(V(0, -0.25, 0)), V(0, 1, 0.2), tall * 0.42 * Math.sin(Math.PI * (0.2 + 0.7 * u)), rnd(0.85, 1.15)); }
    }
    else {
      const n = skin === "split" ? 9 : 17;
      for (let i = 0; i < n; i++) {
        const a = i * 2.4 + rnd(-0.3, 0.3), k = Math.sqrt((i + 0.5) / n), out = V(Math.cos(a), 0, Math.sin(a)), tip = out.clone().multiplyScalar(tall * (0.12 + 0.5 * k)).setY(H + lerp(tall * 0.95, tall * 0.3, k));
        add(top, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(0, H * 0.8, 0), V(tip.x * 0.4, tip.y, tip.z * 0.4), tip), 8, 0.0013, 5), stem);
        L.put(tip, out.clone().add(V(0, lerp(0.35, -0.55, k), 0)), out.clone().multiplyScalar(0.7).add(V(0, 0.9, 0.5)), tall * (skin === "split" ? 0.52 : 0.4) * rnd(0.8, 1.1), rnd(0.85, 1.2));
      }
      for (let v = 0; v < (o.trail ?? 0); v++) {
        const a = -0.9 + v * 0.9, c = new THREE.CatmullRomCurve3([V(0, H, 0), V(Math.sin(a) * 0.05, H + 0.02, Math.cos(a) * 0.05), V(Math.sin(a) * 0.062, -0.05, Math.cos(a) * 0.062), V(Math.sin(a + 0.3) * 0.07, -0.16, Math.cos(a + 0.3) * 0.07)]);
        add(top, new THREE.TubeGeometry(c, 24, 0.0014, 5), stem);
        for (let k = 1; k < 9; k++) L.put(c.getPointAt(k / 8), V(k % 2 ? 0.7 : -0.7, -0.8, 0.25), V(0, 0.35, 1), 0.04, rnd(0.85, 1.2));
      }
    }
    L.build(top, skin === "sword" ? swords : skin === "frond" ? blades : skin === "split" ? splits : hearts, mat);
    const crown = o.crown ? crownOn(top, 0.022, H + tall * (skin === "sword" ? 0.95 : skin === "frond" ? 0.76 : skin === "split" ? 0.84 : 0.94)) : null;
    return { g, mat, crown, top };
  };

  /** Beads of water from one place to another, `on` 0 to 1. */
  const stream = (to: THREE.Object3D, from: THREE.Vector3, down: THREE.Vector3) => {
    const N = 22, im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), water, N), m = new THREE.Matrix4();
    im.frustumCulled = false;
    to.add(im);
    return (s: number, on: number) => {
      im.visible = on > 0.02;
      for (let i = 0; i < N; i++) { const u = (s * 1.3 + i / N) % 1, r = 0.0052 * on * (0.7 + 0.3 * Math.sin(i * 5)); im.setMatrixAt(i, m.makeScale(r, r * 2, r).setPosition(lerp(from.x, down.x, u) + 0.004 * Math.sin(i * 9), lerp(from.y, down.y, u * u * 0.75 + u * 0.25), lerp(from.z, down.z, u))); }
      im.instanceMatrix.needsUpdate = true;
    };
  };

  const figure = (color: number, hat: "coronet" | "helm" | "hood"): THREE.Group => {
    const g = new THREE.Group(), cloth = std(color, 0.8), skin = std(0xe8b48c, 0.7);
    g.userData.alive = 1;
    lathe(g, [[0, 0], [0.024, 0], [0.021, 0.014], [0.012, 0.045], [0.009, 0.052], [0, 0.054]], cloth, 20);
    add(g, new THREE.SphereGeometry(0.0125, 18, 14), hat === "helm" ? steel : skin, 0, 0.064, 0);
    for (const s of [-1, 1]) rod(g, V(s * 0.01, 0.046, 0), V(s * 0.024, 0.056, 0.012), 0.0034, cloth);
    if (hat === "coronet") { const c = crownOn(g, 0.0098, 0.0705); c.rotation.x = -0.1; }
    if (hat === "helm") { box(g, 0.018, 0.0028, 0.004, black, 0, 0.065, 0.0112); const pl = add(g, new THREE.ConeGeometry(0.0045, 0.026, 8), std(0xc93b3b, 0.8), 0, 0.085, -0.004); pl.rotation.x = -0.5; rod(g, V(0.024, 0.01, 0.013), V(0.024, 0.105, 0.013), 0.0016, wood); add(g, new THREE.ConeGeometry(0.0045, 0.014, 6), steel, 0.024, 0.111, 0.013); }
    if (hat === "hood") add(g, new THREE.ConeGeometry(0.0155, 0.034, 14), cloth, 0, 0.077, -0.002).rotation.x = -0.18;
    return g;
  };

  const books = (to: THREE.Object3D, w: number, y: number, z: number, h: number) => {
    const cols = [0x7a2b2b, 0x2f4a6b, 0xb08a3c, 0x2e5a41, 0x5a3a63, 0xc8bda6, 0x8a4a26];
    for (let x = -w / 2, i = (rnd() * 7) | 0; x < w / 2 - 0.012; i++) { const t = rnd(0.008, 0.017), k = h * rnd(0.68, 0.95), b = box(to, t - 0.001, k, 0.04, std(cols[i % 7]!, 0.7), x + t / 2, y + k / 2, z); if (rnd() < 0.12) b.rotation.z = 0.16; x += t; }
  };

  return {
    sprout, figure, glow: (size: number, color: number, o: number) => toy((g) => { const s = glow(g, size, color, o); return (_s, time) => { s.material.opacity = o * (0.9 + 0.1 * Math.sin(time * 1.7)); }; }),

    /** A lady of old in a glass bowl: `level(s)` is how high the water has come, 0 to 1; past 1 she goes under. */
    drowning: (level: (s: number) => number, sink: (s: number) => number): Toy => toy((g) => {
      const p = sprout("marble", { trail: 0, tall: 0.15 }), bowl = inside(g), body = inside(g);
      body.add(p.g);
      p.g.scale.setScalar(1.35);
      // Her tiara: small, and set straight on.
      const t = inside(p.top, 0, 0.176, 0.016);
      const arc = add(t, new THREE.TorusGeometry(0.026, 0.0016, 6, 36, 2.6), gold);
      arc.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 1.3);
      for (let i = -3; i <= 3; i++) { const a = i * 0.36, up = 0.026 * Math.cos(a) ** 2 + 0.006; rod(t, V(Math.sin(a) * 0.026, 0, Math.cos(a) * 0.026), V(Math.sin(a) * 0.027, up, Math.cos(a) * 0.027), 0.0012, gold); add(t, new THREE.OctahedronGeometry(i ? 0.003 : 0.0058, 0), i % 2 ? china : std(0xff8fb8, 0.1, { emissive: 0xa02050, emissiveIntensity: 0.6 }), Math.sin(a) * 0.027, up + 0.003, Math.cos(a) * 0.027); }
      lathe(bowl, [[0, 0.002], [0.07, 0.002], [0.092, 0.05], [0.096, 0.13], [0.092, 0.15]], new THREE.MeshPhysicalMaterial({ color: 0xe6f5ff, transparent: true, opacity: 0.22, roughness: 0.03, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }), 48);
      const pool = lathe(bowl, [[0, 0], [0.066, 0], [0.088, 0.05], [0.092, 0.13], [0, 0.13]], water, 48);
      const spill = ring(bowl, 0.1, 0.006, water, 0.004), bubbles = Array.from({ length: 9 }, () => add(bowl, new THREE.SphereGeometry(0.004, 8, 6), glass));
      return (s, time) => {
        const k = clamp(level(s), 0, 1.25), d = clamp(sink(s), 0, 1);
        pool.scale.y = Math.max(0.01, Math.min(1, k)); pool.position.y = 0.003;
        spill.visible = k > 1; spill.scale.set(1 + (k - 1) * 0.8, 1 + (k - 1) * 0.8, 1);
        wither(p.mat, clamp(0.18 + k * 0.5 + d * 0.3, 0, 1), clamp(0.1 + k * 0.55 + d * 0.3, 0, 1));
        body.position.y = 0.006 + 0.004 * Math.sin(time * 1.4) * k - d * 0.2;
        body.rotation.z = 0.05 * Math.sin(time) * k + d * 0.35;
        body.scale.setScalar(1 - 0.5 * d);
        bubbles.forEach((b, i) => { const u = (time * 0.4 + i / 9) % 1; b.visible = d > 0.05 && d < 1; b.position.set(Math.sin(i * 7) * 0.05, u * 0.13, Math.cos(i * 5) * 0.05); });
      };
    }),

    /** A watering can that tips and pours; it stands to the left of what it waters when `side` is -1. */
    can: (side: 1 | -1, drop = 0.16): Toy => toy((g) => {
      const c = inside(g), tin = std([0x5f8f86, 0xc77b4a][side > 0 ? 1 : 0]!, 0.35, { metalness: 0.6, envMap: env, envMapIntensity: 0.6 });
      lathe(c, [[0, 0], [0.034, 0], [0.036, 0.004], [0.031, 0.058], [0.022, 0.066], [0, 0.066]], tin);
      rod(c, V(-side * 0.026, 0.014, 0), V(-side * 0.088, 0.07, 0), 0.0058, tin);
      const rose = add(c, new THREE.CylinderGeometry(0.013, 0.007, 0.012, 16), gold, -side * 0.093, 0.0745, 0);
      rose.rotation.z = side * 0.84;
      const h = add(c, new THREE.TorusGeometry(0.03, 0.0035, 8, 28, Math.PI * 1.1), tin, side * 0.018, 0.052, 0);
      h.rotation.z = side > 0 ? -1.1 : 1.1;
      const pour = stream(g, V(-side * 0.1, 0.035, 0), V(-side * 0.125, -drop, 0));
      return (s, time) => { const k = smooth((s - 0.7) / 0.8); c.rotation.z = side * 0.62 * k; c.position.y = 0.008 * Math.sin(time * 1.6 + side); pour(s, smooth((s - 1.2) / 0.4)); };
    }),

    /** A two-wheeled cart; whoever rides goes in `seat`. */
    cart: (rider?: THREE.Object3D): Toy => toy((g) => {
      const wheels: THREE.Group[] = [];
      box(g, 0.17, 0.01, 0.1, pale, 0, 0.056, 0);
      for (const z of [-0.05, 0.05]) for (const y of [0.074, 0.092]) box(g, 0.17, 0.011, 0.005, wood, 0, y, z);
      for (const x of [-0.083, 0.083]) box(g, 0.005, 0.03, 0.1, wood, x, 0.08, 0);
      for (const z of [-0.028, 0.028]) rod(g, V(0.07, 0.055, z), V(0.21, 0.035, z * 0.7), 0.0036, wood);
      for (const z of [-0.064, 0.064]) {
        const w = inside(g, -0.01, 0.05, z);
        add(w, new THREE.TorusGeometry(0.044, 0.005, 8, 36), wood);
        for (let i = 0; i < 4; i++) box(w, 0.086, 0.005, 0.005, pale).rotation.z = (i * Math.PI) / 4;
        add(w, new THREE.CylinderGeometry(0.008, 0.008, 0.012, 12), gold).rotation.x = Math.PI / 2;
        wheels.push(w);
      }
      if (rider) { rider.position.set(-0.01, 0.061, 0); g.add(rider); }
      return (s) => { const roll = Math.min(s, 2.6); for (const w of wheels) w.rotation.z = -roll * 5; g.position.y = 0.003 * Math.abs(Math.sin(roll * 11)); };
    }),

    /** Two doors in an arch that swing open and shut: `open(s)` 0 to 1. */
    gate: (open: (s: number) => number, k = 1, look: "stone" | "plain" = "stone"): Toy => toy((g) => {
      const frame = look === "stone" ? stone : china, w = 0.12, h = 0.26 * k, leaves: THREE.Group[] = [];
      for (const s of [-1, 1]) { box(g, 0.036, h, 0.044, frame, s * (w + 0.018), h / 2, 0); box(g, 0.05, 0.014, 0.056, frame, s * (w + 0.018), h, 0); }
      if (look === "stone") { const a = add(g, new THREE.TorusGeometry(w + 0.018, 0.018, 10, 40, Math.PI), frame, 0, h, 0); a.scale.set(1, 0.7, 1.2); } else box(g, w * 2 + 0.09, 0.03, 0.05, frame, 0, h + 0.015, 0);
      const light = add(g, new THREE.PlaneGeometry(w * 2, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.8, 1.65, 1.3), transparent: true, opacity: 0 }), 0, h / 2, -0.03), shine = glow(g, 0.7, 0xfff0c8, 0, 0, h * 0.5, 0);
      for (const s of [-1, 1]) {
        const d = inside(g, s * w, 0, 0);
        for (let i = 0; i < 4; i++) box(d, w / 4 - 0.002, h - 0.006, 0.012, look === "stone" ? wood : pale, -s * (w / 8 + (i * w) / 4), h / 2, 0);
        for (const y of [0.22, 0.78]) box(d, w * 0.92, 0.012, 0.018, black, (-s * w) / 2, h * y, 0);
        add(d, new THREE.TorusGeometry(0.011, 0.002, 6, 20), gold, -s * w * 0.86, h * 0.48, 0.013);
        leaves.push(d);
      }
      return (s) => { const o = clamp(open(s), 0, 1); leaves[0]!.rotation.y = -1.75 * o; leaves[1]!.rotation.y = 1.75 * o; (light.material as THREE.MeshBasicMaterial).opacity = 0.75 * o; shine.material.opacity = 0.5 * o; };
    }),

    sun: (r = 0.05, cold = false): Toy => toy((g) => {
      const c = new THREE.MeshBasicMaterial({ color: cold ? 0xf6f8ff : 0xffc24d, toneMapped: false }), rays = inside(g);
      add(g, new THREE.SphereGeometry(r, 28, 20), c);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, m = add(rays, new THREE.ConeGeometry(r * 0.17, r * (i % 2 ? 0.5 : 0.85), 4), gold, Math.sin(a) * r * 1.62, Math.cos(a) * r * 1.62, 0); m.rotation.z = -a; }
      glow(g, r * 11, cold ? 0xdfe8ff : 0xffb648, 0.55);
      return (_s, time) => { rays.rotation.z = time * 0.16; };
    }),
    moon: (r = 0.05): Toy => toy((g) => {
      const skin = picture(256, 128, (x, w, h) => { x.fillStyle = "#f4efff"; x.fillRect(0, 0, w, h); for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(150,140,185,${rnd(0.1, 0.3)})`; x.beginPath(); x.arc(rnd(0, w), rnd(0, h), rnd(4, 18), 0, 7); x.fill(); } });
      add(g, new THREE.SphereGeometry(r, 32, 24), new THREE.MeshBasicMaterial({ map: skin, toneMapped: false }));
      glow(g, r * 10, 0xd9ccff, 0.5);
      return (_s, time) => { g.children[0]!.rotation.y = time * 0.1; };
    }),
    heart: (): Toy => toy((g) => {
      const s = new THREE.Shape();
      s.moveTo(0, -0.02).bezierCurveTo(-0.034, 0.002, -0.022, 0.03, 0, 0.014).bezierCurveTo(0.022, 0.03, 0.034, 0.002, 0, -0.02);
      const m = add(g, new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 3 }), std(0xff5d86, 0.2, { emissive: 0xc01848, emissiveIntensity: 0.8 }));
      glow(g, 0.16, 0xff6a92, 0.5);
      return (_s, time) => { m.scale.setScalar(1 + 0.12 * Math.max(0, Math.sin(time * 4.4)) ** 3); m.rotation.y = 0.35 * Math.sin(time * 0.9); };
    }),

    bookcase: (): Toy => toy((g) => {
      for (const x of [-0.082, 0.082]) box(g, 0.008, 0.27, 0.055, wood, x, 0.135, 0);
      for (const y of [0.006, 0.071, 0.136, 0.201, 0.268]) box(g, 0.17, 0.007, 0.055, wood, 0, y, 0);
      box(g, 0.165, 0.265, 0.004, std(0x4a2f1b, 0.8), 0, 0.135, -0.026);
      for (const y of [0.01, 0.075, 0.14, 0.205]) books(g, 0.15, y, 0.002, 0.056);
    }),
    /** A great open book whose pages turn. */
    tome: (): Toy => toy((g) => {
      const b = inside(g, 0, 0.055, 0), leafs: THREE.Group[] = [], page = std(0xf4e9cf, 0.9, { side: THREE.DoubleSide });
      b.rotation.x = -0.62;
      const text = picture(256, 340, (x, w, h) => { x.fillStyle = "#f4e9cf"; x.fillRect(0, 0, w, h); x.fillStyle = "#8a1f2a"; x.fillRect(26, 30, 44, 50); x.fillStyle = "rgba(60,40,20,.62)"; for (let y = 36; y < h - 34; y += 17) x.fillRect(y < 90 ? 84 : 26, y, (y < 90 ? 140 : 200) * rnd(0.75, 1), 6); });
      const print = std(0xffffff, 0.9, { map: text, side: THREE.DoubleSide });
      for (const s of [-1, 1]) { box(b, 0.1, 0.136, 0.007, std(0x7a2230, 0.6), s * 0.051, 0, -0.008).rotation.y = -s * 0.1; add(b, new THREE.PlaneGeometry(0.094, 0.126), print, s * 0.049, 0, 0.006).rotation.y = -s * 0.12; box(b, 0.092, 0.124, 0.009, page, s * 0.048, 0, 0).rotation.y = -s * 0.1; }
      for (let i = 0; i < 2; i++) { const p = inside(b, 0, 0, 0.008); add(p, new THREE.PlaneGeometry(0.092, 0.122).translate(0.046, 0, 0), print); leafs.push(p); }
      glow(g, 0.34, 0xffdf9a, 0.22, 0, 0.07, 0.05);
      return (s, time) => { leafs.forEach((p, i) => { const u = (s * 0.28 + i * 0.5) % 1; p.rotation.y = -Math.PI * smooth(u * 1.5) - 0.04; }); b.position.y = 0.06 + 0.005 * Math.sin(time * 1.3); };
    }),
    /** A sofa; its cushions roll off toward the plant and are not seen again. */
    sofa: (eats = false): Toy => toy((g) => {
      const v = std(0x5b6f8f, 0.95), d = std(0x4b5d79, 0.95), soft = (w: number, h: number, dd: number, m: THREE.Material, x: number, y: number, z: number) => { const s = add(g, new THREE.SphereGeometry(0.5, 24, 16), m, x, y, z); const p = s.geometry.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) p.setXYZ(i, ...([p.getX(i), p.getY(i), p.getZ(i)].map((q) => Math.sign(q) * 0.5 * Math.abs(q * 2) ** 0.42) as [number, number, number])); s.geometry.computeVertexNormals(); s.scale.set(w, h, dd); return s; };
      soft(0.24, 0.05, 0.1, d, 0, 0.038, 0); soft(0.24, 0.1, 0.034, v, 0, 0.088, -0.046);
      for (const s of [-1, 1]) { soft(0.036, 0.074, 0.11, v, s * 0.12, 0.052, 0); soft(0.098, 0.03, 0.078, v, s * 0.05, 0.072, 0.008); for (const z of [-0.04, 0.04]) rod(g, V(s * 0.115, 0, z), V(s * 0.115, 0.02, z), 0.005, wood); }
      const pads = eats ? [0xe0a64a, 0xb9484f, 0xe7dcc5].map((c, i) => soft(0.052, 0.052, 0.022, std(c, 0.95), -0.06 + i * 0.05, 0.112, 0.01)) : [];
      return eats ? (s) => pads.forEach((p, i) => { const u = clamp((s - 3 - i * 1.9) / 1.7, 0, 1), k = smooth(u); p.position.set(lerp(-0.06 + i * 0.05, 0.3, k), 0.112 + 0.09 * Math.sin(k * Math.PI) - 0.05 * k, lerp(0.01, -0.1, k)); p.rotation.set(0.4, 0, -k * 7); p.scale.setScalar(1).multiply(V(0.052, 0.052, 0.022)).multiplyScalar(1 - smooth((u - 0.75) * 4)); }) : undefined;
    }),
    /** A glowing glass on a stand; `cinema` flickers like a film. */
    screen: (cinema = false): Toy => toy((g) => {
      const m = lit(1, 1, 1);
      m.map = picture(320, 200, (x, w, h) => { const s = x.createLinearGradient(0, 0, w, h); s.addColorStop(0, "#17305e"); s.addColorStop(1, "#4b7fc4"); x.fillStyle = s; x.fillRect(0, 0, w, h); for (const [a, b, c, d] of [[22, 22, 126, 76], [164, 22, 134, 34], [164, 66, 134, 112], [22, 110, 126, 68]] as const) { x.fillStyle = "rgba(225,238,255,.82)"; x.fillRect(a, b, c, d); x.fillStyle = "rgba(30,60,120,.55)"; for (let y = b + 12; y < b + d - 8; y += 14) x.fillRect(a + 8, y, (c - 16) * rnd(0.45, 1), 5); } });
      if (cinema) m.map = picture(320, 200, (x, w, h) => { x.fillStyle = "#0a1020"; x.fillRect(0, 0, w, h); x.fillStyle = "#ff9b52"; x.beginPath(); x.arc(w * 0.62, h * 0.5, 40, 0, 7); x.fill(); x.fillStyle = "#1c2b4a"; for (let i = 0; i < 6; i++) { x.beginPath(); x.moveTo(i * 60 - 30, h); x.lineTo(i * 60 + 30, h * 0.45); x.lineTo(i * 60 + 90, h); x.fill(); } });
      box(g, 0.21, 0.13, 0.012, black, 0, 0.12, 0); add(g, new THREE.PlaneGeometry(0.198, 0.118), m, 0, 0.12, 0.0066);
      box(g, 0.012, 0.06, 0.01, black, 0, 0.03, -0.008); box(g, 0.08, 0.005, 0.05, black, 0, 0.003, 0);
      const a = glow(g, 0.42, cinema ? 0xff9a5a : 0x7fb2ff, 0.3, 0, 0.12, 0.03);
      return (_s, time) => { const f = cinema ? 0.75 + 0.25 * Math.sin(time * 7) * Math.sin(time * 2.3) : 1; m.color.setScalar(f * 0.95); a.material.opacity = 0.3 * f; };
    }),
    /** The tiny white arrow. */
    arrow: (): Toy => toy((g) => {
      const s = new THREE.Shape(); s.moveTo(0, 0).lineTo(0, -0.05).lineTo(0.0115, -0.039).lineTo(0.0195, -0.057).lineTo(0.0275, -0.0535).lineTo(0.0195, -0.036).lineTo(0.035, -0.035).lineTo(0, 0);
      add(g, new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 2 }), lit(1.5, 1.5, 1.6)); glow(g, 0.2, 0xcfe2ff, 0.7, 0.012, -0.03, 0);
    }),
    /** The humming machine: it lights up and throws gold thread and coins. */
    machine: (): Toy => toy((g) => {
      const shell = std(0x74767a, 0.45, { metalness: 0.4 }), W = 0.15, H = 0.18;
      for (const x of [-W / 2, W / 2]) box(g, 0.012, H, 0.14, shell, x, H / 2, 0);
      for (const y of [0.008, H - 0.012]) box(g, W, y < 0.1 ? 0.016 : 0.03, 0.14, shell, 0, y, 0);
      box(g, W, H, 0.006, black, 0, H / 2, -0.067); box(g, 0.1, 0.004, 0.1, gold, 0, 0.05, 0);
      box(g, 0.15, 0.05, 0.1, shell, 0, H + 0.026, -0.01);
      [0xf0efec, 0x2f5fd0, 0x56b948, 0xe5562c].forEach((c, i) => { add(g, new THREE.CylinderGeometry(0.032, 0.032, 0.022, 26), std(c, 0.4), -0.049 + i * 0.0325, H + 0.05, -0.01).rotation.z = Math.PI / 2; });
      const head = box(g, 0.026, 0.03, 0.026, black, 0, 0.13, 0.01), hot = glow(g, 0.09, 0xffc45a, 0.8), light = glow(g, 0.34, 0xffd88a, 0.35, 0, 0.09, 0.06);
      const made = add(g, new THREE.CylinderGeometry(0.02, 0.026, 0.05, 6), gold, 0, 0.077, 0), coins = Array.from({ length: 9 }, () => add(g, new THREE.CylinderGeometry(0.0125, 0.0125, 0.003, 18), gold));
      return (s, time) => {
        const u = (s * 0.16) % 1, a = s * 5; made.scale.set(1, Math.max(0.03, u), 1); made.position.y = 0.052 + 0.025 * u;
        head.position.set(0.018 * Math.cos(a), 0.078 + 0.05 * u, 0.018 * Math.sin(a)); hot.position.set(head.position.x, 0.053 + 0.05 * u, head.position.z + 0.01); light.material.opacity = 0.3 + 0.06 * Math.sin(time * 9);
        coins.forEach((c, i) => { const v = (s * 0.42 + i / 9) % 1; c.visible = s > i * 0.26 + 1; c.position.set((i % 2 ? 1 : -1) * 0.03 - v * 0.2, 0.09 + 0.3 * v * (1 - v) * 2 - 0.085 * v, 0.07 + v * 0.12 * (0.4 + (i % 3) * 0.4)); c.rotation.set(s * 6 + i, 0, s * 4 + i * 2); });
      };
    }),
    well: (): Toy => toy((g) => {
      for (let y = 0; y < 4; y++) for (let i = 0; i < 13; i++) { const a = ((i + (y % 2) * 0.5) / 13) * Math.PI * 2, b = box(g, 0.028, 0.019, 0.02, std(new THREE.Color(0x8f8a83).multiplyScalar(rnd(0.7, 1.15)), 0.95), Math.sin(a) * 0.064, 0.01 + y * 0.0205, Math.cos(a) * 0.064); b.rotation.y = a; }
      const deep = add(g, new THREE.CircleGeometry(0.056, 30), lit(0.08, 0.6, 0.5), 0, 0.045, 0); deep.rotation.x = -Math.PI / 2;
      const up = glow(g, 0.3, 0x3fe0b4, 0.35, 0, 0.12, 0);
      for (const s of [-1, 1]) rod(g, V(s * 0.066, 0.07, 0), V(s * 0.066, 0.2, 0), 0.0055, wood);
      rod(g, V(-0.08, 0.17, 0), V(0.08, 0.17, 0), 0.0065, pale);
      for (const s of [-1, 1]) box(g, 0.17, 0.006, 0.07, clay, 0, 0.216, s * 0.028).rotation.x = s * 0.72;
      const rope = rod(g, V(0, 0, 0), V(0, 0.1, 0), 0.0016, pale), pail = inside(g); lathe(pail, [[0, 0], [0.014, 0], [0.019, 0.028], [0.017, 0.028], [0.012, 0.003], [0, 0.003]], wood); ring(pail, 0.0175, 0.0016, steel, 0.02);
      return (s, time) => { const y = 0.1 - 0.075 * (0.5 - 0.5 * Math.cos(s * 0.7)); pail.position.y = y; rope.scale.y = (0.17 - y - 0.03) / 0.1; rope.position.y = (0.17 + y + 0.03) / 2; up.material.opacity = 0.32 + 0.08 * Math.sin(time * 1.3); };
    }),
    suitcase: (): Toy => toy((g) => {
      box(g, 0.13, 0.085, 0.045, std(0x7b3f2a, 0.6), 0, 0.046, 0); for (const x of [-0.036, 0.036]) { box(g, 0.011, 0.087, 0.047, std(0xd2a566, 0.6), x, 0.046, 0); box(g, 0.012, 0.01, 0.004, gold, x, 0.07, 0.024); }
      const h = add(g, new THREE.TorusGeometry(0.018, 0.0036, 8, 22, Math.PI), std(0xd2a566, 0.6), 0, 0.089, 0); h.scale.y = 0.8;
      return (s) => { g.position.y = 0.05 * Math.max(0, 1 - s * 1.4) ** 2; };
    }),
    trumpet: (side: 1 | -1): Toy => toy((g) => {
      const t = inside(g, 0, 0.13, 0); t.rotation.set(0, 0, side * 1.25);
      lathe(t, [[0.0034, -0.12], [0.0034, 0.05], [0.006, 0.08], [0.014, 0.1], [0.03, 0.112], [0.028, 0.113], [0.004, 0.084]], gold);
      const flag = add(t, new THREE.PlaneGeometry(0.07, 0.06, 8, 4), std(0x7a1226, 0.8, { side: THREE.DoubleSide }), side * 0.038, 0, 0), f = flag.geometry.attributes.position as THREE.BufferAttribute, x0 = Array.from({ length: f.count }, (_, i) => f.getX(i));
      rod(g, V(0, 0, 0), V(0, 0.13, 0), 0.0035, wood);
      const puffs = [0, 1, 2].map(() => { const r = add(t, new THREE.TorusGeometry(0.02, 0.0012, 6, 30), lit(1.6, 1.2, 0.5)); r.rotation.x = Math.PI / 2; return r; });
      return (s, time) => { for (let i = 0; i < f.count; i++) f.setZ(i, 0.006 * Math.sin(time * 5 + x0[i]! * 90)); f.needsUpdate = true; puffs.forEach((p, i) => { const u = (s * 0.8 + i / 3) % 1; p.visible = s > 0.8 && s < 6; p.position.y = 0.115 + u * 0.1; p.scale.setScalar(0.9 + u * 1.8); }); t.rotation.z = side * (1.25 + 0.05 * Math.sin(s * 9) * (s < 6 ? 1 : 0)); };
    }),
    /** A striped rule to be measured against, `h` tall, with a gold mark most of the way up. */
    rule: (h: number): Toy => toy((g) => {
      for (let i = 0; i < 10; i++) box(g, 0.034, h / 10, 0.012, i % 2 ? china : std(0xc93b3b, 0.6), 0, (i + 0.5) * (h / 10), 0);
      for (let i = 1; i < 20; i++) box(g, i % 5 ? 0.012 : 0.022, 0.0025, 0.004, black, i % 5 ? 0.011 : 0.006, (i * h) / 20, 0.0068);
      box(g, 0.07, 0.014, 0.05, wood, 0, 0.007, 0); const mark = box(g, 0.11, 0.007, 0.016, gold, -0.045, h * 0.9, 0); add(g, new THREE.SphereGeometry(0.012, 14, 10), gold, 0, h + 0.008, 0);
      return (s) => { mark.position.y = h * (0.9 - 0.32 * smooth((s - 2) / 1.6) - 0.03 * smooth((s - 5.5) / 0.4)); };
    }),
    /** What falls on people: a boulder, an anvil. */
    boulder: (): Toy => toy((g) => {
      const geo = new THREE.IcosahedronGeometry(0.075, 2), p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i), p.getZ(i)), k = 1 + 0.16 * Math.sin(v.x * 60 + 1) * Math.sin(v.y * 47) + 0.1 * Math.sin(v.z * 83 + v.x * 31); p.setXYZ(i, v.x * k, v.y * k * 0.88, v.z * k); }
      geo.computeVertexNormals(); add(g, geo, std(0x8d8780, 0.95, { flatShading: true }), 0, 0.058, 0);
    }),
    anvil: (): Toy => toy((g) => {
      const iron = std(0x4a4e58, 0.38, { metalness: 0.85, envMap: env, envMapIntensity: 0.9 });
      box(g, 0.1, 0.022, 0.066, iron, 0, 0.011, 0); box(g, 0.05, 0.034, 0.04, iron, 0, 0.038, 0); box(g, 0.13, 0.034, 0.056, iron, 0.006, 0.072, 0);
      const horn = add(g, new THREE.ConeGeometry(0.026, 0.075, 18), iron, -0.095, 0.074, 0); horn.rotation.z = Math.PI / 2; horn.scale.z = 1;
    }),
    /** A stream that runs all the way round the plinth. */
    river: (r0: number, r1: number): Toy => toy((g) => {
      const tex = picture(1024, 64, (x, w, h) => { const s = x.createLinearGradient(0, 0, 0, h); s.addColorStop(0, "#2a7fb8"); s.addColorStop(0.5, "#4fb4dd"); s.addColorStop(1, "#1f5f96"); x.fillStyle = s; x.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { x.fillStyle = `rgba(235,250,255,${rnd(0.15, 0.6)})`; x.fillRect(rnd(0, w), rnd(0, h), rnd(14, 60), rnd(1, 3)); } });
      tex.wrapS = THREE.RepeatWrapping;
      const geo = new THREE.RingGeometry(r0, r1, 96, 1), uv = geo.attributes.uv as THREE.BufferAttribute; for (let i = 0; i < uv.count; i++) uv.setXY(i, (i % 97) / 96, i < 97 ? 0 : 1);
      const m = add(g, geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.12, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }), 0, 0.009, 0); m.rotation.x = -Math.PI / 2; m.castShadow = false;
      return (_s, time) => { tex.offset.x = time * 0.035; };
    }),
    candle: (): Toy => toy((g) => {
      lathe(g, [[0, 0], [0.03, 0], [0.032, 0.006], [0.012, 0.01], [0.012, 0.016], [0, 0.016]], gold); lathe(g, [[0, 0.014], [0.0115, 0.014], [0.0105, 0.088], [0, 0.09]], std(0xfff3dc, 0.6, { emissive: 0xffb45a, emissiveIntensity: 0.2 }));
      const f = add(g, new THREE.SphereGeometry(0.006, 12, 10), lit(3, 1.75, 0.6), 0, 0.104, 0), s = glow(g, 0.26, 0xffb45a, 0.7, 0, 0.104, 0);
      return (_s, time) => { f.scale.set(1, 2.1 + 0.3 * Math.sin(time * 9), 1); f.position.x = 0.001 * Math.sin(time * 6); s.material.opacity = 0.6 + 0.1 * Math.sin(time * 7) * Math.sin(time * 3.3); };
    }),
    teacup: (): Toy => toy((g) => {
      lathe(g, [[0, 0], [0.03, 0], [0.052, 0.009], [0.054, 0.012], [0.022, 0.007], [0, 0.007]], china); lathe(g, [[0, 0.007], [0.017, 0.007], [0.019, 0.013], [0.032, 0.03], [0.037, 0.058], [0.034, 0.058], [0.028, 0.03], [0, 0.018]], china); ring(g, 0.0355, 0.0014, gold, 0.058);
      add(g, new THREE.TorusGeometry(0.014, 0.0036, 8, 20), china, 0.043, 0.037, 0); add(g, new THREE.CircleGeometry(0.033, 24), std(0x8a4a1e, 0.15), 0, 0.05, 0).rotation.x = -Math.PI / 2;
      const puffs = [0, 1, 2, 3, 4].map(() => glow(g, 0.03, 0xfff4e6, 0));
      return (_s, time) => puffs.forEach((p, i) => { const u = (time * 0.2 + i / 5) % 1; p.position.set(0.012 * Math.sin(u * 7 + i), 0.06 + u * 0.12, 0); p.scale.setScalar(0.03 + u * 0.05); p.material.opacity = 0.2 * Math.sin(u * Math.PI); });
    }),
    /** A blue tonic. */
    bottle: (): Toy => toy((g) => {
      const blue = new THREE.MeshPhysicalMaterial({ color: 0x57c0ff, emissive: 0x2a86c8, emissiveIntensity: 0.6, roughness: 0.08, transparent: true, opacity: 0.8, clearcoat: 1 });
      lathe(g, [[0, 0], [0.03, 0], [0.034, 0.006], [0.034, 0.062], [0.012, 0.082], [0.011, 0.104], [0, 0.104]], blue); add(g, new THREE.CylinderGeometry(0.011, 0.0095, 0.02, 14), pale, 0, 0.112, 0);
      add(g, new THREE.CylinderGeometry(0.0348, 0.0348, 0.034, 28, 1, true, -0.9, 1.8), china, 0, 0.036, 0); glow(g, 0.2, 0x57c0ff, 0.35, 0, 0.05, 0.02);
    }),
    /** Bright scissors that hang in the air and snip. */
    scissors: (): Toy => toy((g) => {
      const h = inside(g, 0, 0.05, 0), arms = [-1, 1].map((s) => { const a = inside(h), b = add(a, new THREE.ConeGeometry(0.0085, 0.1, 4), steel, 0, 0.05, 0); b.scale.z = 0.25; b.rotation.y = Math.PI / 4; add(a, new THREE.TorusGeometry(0.015, 0.0036, 8, 24), std(0xc93b3b, 0.4), s * 0.01, -0.03, 0); rod(a, V(0, 0, 0), V(s * 0.006, -0.017, 0), 0.0035, steel); return a; });
      add(h, new THREE.SphereGeometry(0.0055, 10, 8), gold, 0, 0, 0.003);
      return (s, time) => { const o = 0.1 + 0.32 * Math.abs(Math.sin(s * 3.1)); arms[0]!.rotation.z = o; arms[1]!.rotation.z = -o; h.position.y = 0.05 + 0.01 * Math.sin(time * 1.2); };
    }),
    /** A small lamp, doing what it can. */
    lamp: (k = 1): Toy => toy((g) => {
      lathe(g, [[0, 0], [0.034, 0], [0.034, 0.006], [0.008, 0.012], [0, 0.012]], black); rod(g, V(0, 0.01, 0), V(0.02, 0.12, 0), 0.0034, black); rod(g, V(0.02, 0.12, 0), V(-0.03, 0.175, 0), 0.0034, black);
      const h = inside(g, -0.036, 0.172, 0); h.rotation.z = -0.75; lathe(h, [[0.01, 0.012], [0.014, 0], [0.034, -0.03], [0.032, -0.03], [0.011, 0]], std(0xd9a441, 0.4, { side: THREE.DoubleSide })); add(h, new THREE.SphereGeometry(0.0125, 14, 10), lit(3, 2.4, 1.5), 0, -0.014, 0);
      const s = glow(g, 0.34 * k, 0xffd890, 0.6, -0.05, 0.155, 0);
      return (_s, time) => { s.material.opacity = 0.55 + 0.08 * Math.sin(time * 11) * Math.sin(time * 2.1); };
    }),
    /** The palace of glass, going up round the plant: gold ribs and clear panes. */
    palace: (r: number, h: number): Toy => toy((g) => {
      const n = 8, body = inside(g), dome = r * 0.62;
      for (let i = 0; i < n; i++) {
        const a = ((i + 0.5) / n) * Math.PI * 2, p = V(Math.sin(a) * r, 0, Math.cos(a) * r), b = ((i + 1.5) / n) * Math.PI * 2, q = V(Math.sin(b) * r, 0, Math.cos(b) * r);
        rod(body, p, p.clone().setY(h), 0.0032, gold);
        add(body, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(p.clone().setY(h), p.clone().multiplyScalar(0.75).setY(h + dome * 0.92), V(0, h + dome, 0)), 16, 0.0028, 6), gold);
        for (const y of [0.004, h * 0.5, h]) rod(body, p.clone().setY(y), q.clone().setY(y), 0.0022, gold);
      }
      const pane = add(body, new THREE.CylinderGeometry(r * 0.985, r * 0.985, h, n, 1, true, Math.PI / n), glass, 0, h / 2, 0), top = add(body, new THREE.SphereGeometry(r * 0.96, 24, 12, 0, 6.3, 0, Math.PI / 2), glass, 0, h, 0);
      top.scale.y = 0.62; pane.renderOrder = top.renderOrder = 6; add(body, new THREE.SphereGeometry(0.012, 14, 10), gold, 0, h + dome + 0.01, 0);
      return (s) => { const k = smooth(s / 2.6); body.scale.set(1, Math.max(0.01, k), 1); };
    }),
    brush: (): Toy => toy((g) => {
      const b = inside(g); rod(b, V(0, 0.03, 0), V(0.05, 0.13, 0), 0.0055, wood); box(b, 0.05, 0.012, 0.02, pale, -0.006, 0.02, 0).rotation.z = -0.45; for (let i = 0; i < 16; i++) rod(b, V(-0.024 + (i % 8) * 0.0055, 0.022 - (i % 8) * 0.0026, i < 8 ? 0.005 : -0.005), V(-0.031 + (i % 8) * 0.0055, 0.0 - (i % 8) * 0.0026, i < 8 ? 0.006 : -0.006), 0.0012, china);
      return (s) => { b.position.set(0.028 * Math.sin(s * 7), 0.004 * Math.cos(s * 14), 0); b.rotation.z = 0.12 * Math.sin(s * 7); };
    }),
    /** A pot of spice, shaken. */
    shaker: (): Toy => toy((g) => {
      const c = inside(g, 0, 0.1, 0); lathe(c, [[0, -0.03], [0.019, -0.03], [0.021, 0.02], [0, 0.02]], std(0xa8501f, 0.5)); lathe(c, [[0.021, 0.02], [0.019, 0.034], [0, 0.038]], steel); const N = 40, im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0022, 5, 4), std(0xb4622a, 0.9), N), m = new THREE.Matrix4(); im.frustumCulled = false; g.add(im);
      return (s) => { c.rotation.z = 2.3 + 0.25 * Math.sin(s * 16); c.position.y = 0.13 + 0.008 * Math.sin(s * 16); for (let i = 0; i < N; i++) { const u = (s * 0.9 + i / N) % 1; im.setMatrixAt(i, m.makeTranslation(-0.03 + 0.05 * Math.sin(i * 7) * u, 0.1 - 0.1 * u * u, 0.05 * Math.cos(i * 5) * u)); } im.instanceMatrix.needsUpdate = true; };
    }),
    /** Gray mould, soft, spreading over a patch `r` wide; `on(s)` 0 to 1. */
    mould: (r0: number, r1: number, on: (s: number) => number): Toy => toy((g) => {
      const N = 420, im = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), std(0xb4b8bd, 1), N), m = new THREE.Matrix4(), at = Array.from({ length: N }, () => { const a = rnd(0, 6.283), r = lerp(r0, r1, rnd() ** 1.4); return { x: Math.cos(a) * r, z: Math.sin(a) * r, k: rnd(0.0035, 0.0095), w: (r - r0) / (r1 - r0) + 0.2 * Math.sin(a * 3) }; });
      im.frustumCulled = false; im.receiveShadow = true; g.add(im);
      return (s, time) => { const k = on(s); at.forEach((p, i) => { const v = p.k * smooth((k * 1.5 - p.w) * 3) * (1 + 0.08 * Math.sin(time * 1.5 + i)); im.setMatrixAt(i, m.makeScale(v, v * 0.7, v).setPosition(p.x, 0.002, p.z)); }); im.instanceMatrix.needsUpdate = true; };
    }),
    /** A bigger pot, waiting, with a light on it. */
    bigPot: (k = 1): Toy => toy((g) => {
      lathe(g, [[0, 0], [0.066 * k, 0], [0.088 * k, 0.13 * k], [0.094 * k, 0.13 * k], [0.094 * k, 0.152 * k], [0.08 * k, 0.152 * k], [0.078 * k, 0.125 * k], [0, 0.125 * k]], clay, 48); ring(g, 0.0915 * k, 0.003, gold, 0.141 * k); const s = glow(g, 0.5 * k, 0xffd27a, 0.35, 0, 0.12, 0);
      return (_s, time) => { s.material.opacity = 0.3 + 0.1 * Math.sin(time * 1.8); };
    }),
    chair: (): Toy => toy((g) => {
      box(g, 0.082, 0.009, 0.078, std(0x8c2f3b, 0.9), 0, 0.077, 0); for (const x of [-0.035, 0.035]) { rod(g, V(x, 0, 0.032), V(x, 0.075, 0.032), 0.0042, wood); rod(g, V(x, 0, -0.034), V(x, 0.18, -0.044), 0.0042, wood); } for (const y of [0.115, 0.14, 0.165]) box(g, 0.07, 0.013, 0.006, wood, 0, y, -0.041);
    }),
    column: (h = 0.4): Toy => toy((g) => {
      box(g, 0.07, 0.014, 0.07, china, 0, 0.007, 0); box(g, 0.07, 0.014, 0.07, china, 0, h - 0.007, 0); const geo = new THREE.CylinderGeometry(0.0235, 0.027, h - 0.028, 48, 1), p = geo.attributes.position as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.07 * Math.abs(Math.sin(a * 6)); p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k); } geo.computeVertexNormals(); add(g, geo, china, 0, h / 2, 0);
    }),
    /** A giant of its kind, rising behind. */
    giant: (h = 0.7): Toy => toy((g) => {
      const mat = leaf("split"), L = new Leaves(), stem = std(0x4f7a3a, 0.7);
      for (let i = 0; i < 7; i++) { const a = -1.3 + i * 0.43, tip = V(Math.sin(a) * h * 0.36, h * (0.72 + 0.28 * Math.cos(a * 1.3)) - (i % 2) * h * 0.16, 0.06 + 0.05 * Math.cos(a)); add(g, new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(V(0, 0, 0), V(tip.x * 0.2, h * 0.6, 0), tip), 20, 0.0045, 7), stem); L.put(tip, V(Math.sin(a) * 1.2, -0.5, 0.5), V(Math.sin(a) * 0.4, 0.6, 1), h * 0.42, rnd(0.8, 1.1)); }
      L.build(g, splits, mat); return (s, time) => { g.rotation.z = 0.012 * Math.sin(time * 0.6); g.scale.y = smooth(s / 3) * 0.97 + 0.03; };
    }),
    /** A palm as she was: green, tall and swaying. */
    palm: (dry: (s: number) => number): Toy => toy((g) => {
      const mat = leaf("frond"), L = new Leaves(), stem = std(0x6f8f45, 0.7), top = inside(g), tall = 0.62;
      lathe(g, [[0, 0], [0.118, 0], [0.135, 0.23], [0.124, 0.23], [0.12, 0.2], [0, 0.2]], std(0xb98d55, 0.6), 48);
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4, out = V(Math.cos(a), 0, Math.sin(a)), up = 0.7 + 0.5 * ((i * 5) % 13) / 13, c = new THREE.CubicBezierCurve3(out.clone().multiplyScalar(0.012).setY(0.2), out.clone().multiplyScalar(0.03).setY(0.2 + tall * 0.6), out.clone().multiplyScalar(0.17).setY(0.2 + tall * up * 1.15), out.clone().multiplyScalar(0.36).setY(0.2 + tall * (up - 0.32)));
        add(top, new THREE.TubeGeometry(c, 30, 0.0034, 6), stem);
        for (let k = 0; k < 19; k++) for (const s of [-1, 1]) { const u = 0.42 + (0.58 * k) / 18, al = c.getTangentAt(u); L.put(c.getPointAt(u), al.clone().cross(V(0, 1, 0)).normalize().multiplyScalar(s).addScaledVector(al, 0.75).add(V(0, -0.3, 0)), V(0, 1, 0.3), 0.19 * Math.sin(Math.PI * (0.2 + 0.72 * u)), rnd(0.8, 1.2)); }
      }
      L.build(top, blades, mat);
      return (s, time) => { const d = dry(s); wither(mat, d, 0.05 + d * 0.8); top.rotation.set(0.02 * Math.sin(time * 0.7), 0, 0.03 * Math.sin(time * 0.9) + d * 0.12); };
    }),
    crown: (): Toy => toy((g) => { crownOn(g, 0.032, 0); }),

    /** Things that drift down (or up) round the plinth, by the tale's clock. */
    fall: ({ n, color, size, r, top, speed, kind = "leaf", up = false, skin = "plain" }: { n: number; color: number; size: number; r: number; top: number; speed: number; kind?: "leaf" | "flake" | "crown"; up?: boolean; skin?: Skin }): Toy => toy((g) => {
      // A fallen leaf is a real one, veins and all, gone dry.
      const own = kind === "leaf" ? leaf(skin) : null, geo = own ? (skin === "split" ? splits : hearts) : new THREE.IcosahedronGeometry(0.12, 0), mat = own ?? new THREE.MeshBasicMaterial({ color });
      if (own) { wither(own, 0.75, 0.25); own.color.lerp(new THREE.Color(color).multiplyScalar(1.5), 0.45); }
      const im = new THREE.InstancedMesh(geo, mat, n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = V(1, 1, 1);
      im.frustumCulled = false; im.castShadow = kind === "leaf"; g.add(im);
      return (s) => { for (let i = 0; i < n; i++) { const born = (i / n) / speed, u = s < born ? 0 : ((s - born) * speed) % 1, a = i * 2.4, d = r * (0.35 + 0.65 * Math.sqrt(((i * 37) % n) / n)), y = up ? u : 1 - u, sw = 0.035 * Math.sin(u * 9 + i); e.set(u * 7 + i, i, u * 4 * (i % 2 ? 1 : -1)); im.setMatrixAt(i, m.compose(V(Math.cos(a) * d + sw, y * top, Math.sin(a) * d), q.setFromEuler(e), one.setScalar(s < born ? 0 : size * Math.min(1, u * 9, (1 - u) * 9)))); } im.instanceMatrix.needsUpdate = true; };
    }),
    /** Low mist rolling round. */
    mist: (r: number, h: number, color = 0xdfe9f5, o = 0.1): Toy => toy((g) => {
      const ps = Array.from({ length: 16 }, () => { const s = glow(g, 0.4, color, 0); s.material.blending = THREE.NormalBlending; return s; });
      return (s, time) => ps.forEach((p, i) => { const a = i * 0.79 + time * 0.07 * (i % 2 ? 1 : -0.7); p.position.set(Math.sin(a) * r * (0.7 + 0.3 * Math.sin(i)), h * (0.2 + 0.7 * ((i * 5) % 16) / 16), Math.cos(a) * r); p.scale.set(0.44, 0.2, 1); p.material.opacity = o * smooth(s / 2) * (0.7 + 0.3 * Math.sin(time * 0.5 + i)); });
    }),
    /** Wind you can see: pale streaks that race across. */
    wind: (h: number, dir: 1 | -1 = 1): Toy => toy((g) => {
      const m = Array.from({ length: 9 }, (_, i) => { const c = new THREE.CatmullRomCurve3([V(-0.16, 0, 0), V(-0.05, 0.014, 0.01), V(0.06, -0.01, 0), V(0.16, 0.012, 0), V(0.18, 0.034, 0), V(0.16, 0.04, 0)]); const w = add(g, new THREE.TubeGeometry(c, 30, 0.0013, 5), new THREE.MeshBasicMaterial({ color: 0xdfeeff, transparent: true, opacity: 0, depthWrite: false })); w.position.y = h * (0.1 + (i * 0.37) % 0.9); w.scale.x = dir * 1.3; return w; });
      return (s) => m.forEach((w, i) => { const u = (s * 0.55 + i * 0.29) % 1; w.position.x = dir * lerp(-0.7, 0.7, u); w.position.z = 0.24 * Math.sin(i * 4); (w.material as THREE.MeshBasicMaterial).opacity = 0.55 * Math.sin(u * Math.PI); });
    }),
    /** The dark that fights back: smoke that circles and leans in; `on(s)` 0 to 1. */
    dark: (r: number, h: number, on: (s: number) => number): Toy => toy((g) => {
      const ps = Array.from({ length: 30 }, () => { const s = glow(g, 0.3, 0x05060f, 0); s.material.blending = THREE.NormalBlending; return s; });
      return (s, time) => { const k = on(s); ps.forEach((p, i) => { const a = i * 1.7 + time * 0.35 + s * 0.05, d = r * (1.15 - 0.4 * k * (0.5 + 0.5 * Math.sin(time * 0.8 + i))); p.position.set(Math.sin(a) * d, h * (((i * 7) % 30) / 30), Math.cos(a) * d); p.scale.setScalar(0.26 + 0.12 * Math.sin(i)); p.material.opacity = 0.42 * k; }); };
    }),
    /** A new leaf at the very top, growing and shining. */
    newLeaf: (size: number): Toy => toy((g) => {
      const mat = std(0xb6ef6a, 0.25, { emissive: 0x6fc22a, emissiveIntensity: 0.55, side: THREE.DoubleSide }), l = add(g, hearts, mat), r = add(g, hearts, mat), h = glow(g, size * 5, 0xd8ff8a, 0.5, 0, size * 0.4, 0), rays = inside(g, 0, size * 0.4, -0.02);
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, m = add(rays, new THREE.PlaneGeometry(0.003, size * 1.1), new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), Math.sin(a) * size * 1.35, Math.cos(a) * size * 1.35, 0); m.rotation.z = -a; }
      return (s, time) => { const k = smooth(s / 3.2); l.scale.setScalar(size * k); l.rotation.set(-0.15, 0, 0.12); r.scale.setScalar(size * 0.55 * smooth((s - 1.2) / 2.6)); r.rotation.set(-0.3, 0.4, -0.9); h.material.opacity = 0.5 * k * (0.85 + 0.15 * Math.sin(time * 3)); rays.rotation.z = time * 0.2; rays.scale.setScalar(Math.max(0.001, smooth((s - 1.5) / 1.5))); };
    }),
    /** A vine laid along `pts` like a ribbon, growing as `on(s)` goes 0 to 1. */
    ribbon: (pts: THREE.Vector3[], on: (s: number) => number, skin: Skin = "gold", N = 34, wide = 0.052): Toy => toy((g) => {
      const c = new THREE.CatmullRomCurve3(pts), n = 160, t = add(g, new THREE.TubeGeometry(c, n, 0.0034, 7), std(skin === "gold" ? 0xa65a34 : 0x6f8f3e, 0.7)), im = new THREE.InstancedMesh(hearts, leaf(skin), N), m = new THREE.Matrix4(), x = V(0, 0, 0), y = V(0, 0, 0), z = V(0, 0, 0);
      im.frustumCulled = false; im.castShadow = true; g.add(im);
      return (s) => { const k = clamp(on(s), 0, 1); t.geometry.setDrawRange(0, Math.floor(k * n) * 42); for (let i = 0; i < N; i++) { const u = (i + 1) / N, v = smooth((k - u) * 12 + (k === 1 ? 1 : 0)) * wide; y.set(i % 2 ? 0.5 : -0.5, -0.8, 0.2).normalize(); z.set(0, 0.3, 1).addScaledVector(y, -z.dot(y)).normalize(); x.crossVectors(y, z); m.makeBasis(x, y, z).scale(V(1, 1, 1).setScalar(Math.max(0.0001, v))).setPosition(c.getPointAt(u)); im.setMatrixAt(i, m); } im.instanceMatrix.needsUpdate = true; };
    }),
    /* ── the bigger pieces ── */
    /** A rowing boat with two gardeners in it, still pouring. */
    boat: (): Toy => toy((g) => {
      const hull = inside(g), h = add(hull, new THREE.SphereGeometry(0.06, 28, 12, 0, 6.3, Math.PI / 2, Math.PI / 2), std(0xa8623a, 0.6, { side: THREE.DoubleSide })), rim = ring(hull, 0.06, 0.004, pale, 0);
      h.scale.set(1.5, 0.6, 0.72); rim.scale.set(1.5, 0.72, 1);
      const who = [0x2f7a5a, 0xc9803a].map((c, i) => { const f = figure(c, "hood"); f.position.set(i ? 0.034 : -0.034, -0.022, 0); f.rotation.y = i ? 0.5 : -0.4; f.scale.setScalar(1.15); hull.add(f); return f; });
      const oar = rod(hull, V(0, 0.03, 0.02), V(0.02, -0.03, 0.1), 0.0025, wood);
      return (s) => { hull.rotation.set(0.09 * Math.sin(s * 1.9), 0, 0.12 * Math.sin(s * 1.4)); hull.position.y = 0.012 * Math.sin(s * 2.2); oar.rotation.z += 0; oar.rotation.x = 1.9 + 0.4 * Math.sin(s * 3); who.forEach((f, i) => { f.rotation.z = 0.12 * Math.sin(s * 3 + i * 2); }); };
    }),
    /** Books that have learned to fly: they flap round the plinth. */
    flock: (n: number, r: number, kind: "books" | "birds" = "books"): Toy => toy((g) => {
      const cols = [0x8a2b33, 0x2f5a8a, 0xb08a3c, 0x2e6a48, 0x6a3f78], page = std(0xf6ecd4, 0.9, { side: THREE.DoubleSide }), wing = new THREE.MeshBasicMaterial({ color: 0x120c1a, side: THREE.DoubleSide });
      const all = Array.from({ length: n }, (_, i) => { const b = inside(g), sides = [-1, 1].map((w) => { const a = inside(b), birds = kind === "birds"; if (birds) { const t = new THREE.Shape(); t.moveTo(0, -0.006).quadraticCurveTo(w * 0.02, 0.008, w * 0.045, 0).quadraticCurveTo(w * 0.02, 0.0, 0, 0.01); add(a, new THREE.ShapeGeometry(t), wing).rotation.x = -Math.PI / 2; } else { box(a, 0.042, 0.003, 0.058, std(cols[i % 5]!, 0.6), w * 0.021, 0, 0); box(a, 0.037, 0.007, 0.052, page, w * 0.02, 0.005, 0); } return a; }); return { b, sides }; });
      return (s) => all.forEach(({ b, sides }, i) => {
        const f = (kind === "birds" ? 0.35 : 0.55) + 0.4 * Math.sin(s * (kind === "birds" ? 5 : 8) + i * 1.3); sides[0]!.rotation.z = -f; sides[1]!.rotation.z = f;
        if (kind === "birds") { const row = Math.ceil(i / 2), w = i % 2 ? 1 : -1; b.position.set(-1.05 + s * 0.17 - row * 0.055, 0.62 + row * 0.03 * w + 0.02 * Math.sin(s + i) + s * 0.012, -0.72); b.rotation.set(0.5, -Math.PI / 2, 0); b.scale.setScalar(1.15); return; }
        const a = s * 0.75 + (i / n) * Math.PI * 2, k = smooth((s - i * 0.22) / 1.6), d = lerp(0.1, r + 0.05 * Math.sin(i * 3), k); b.position.set(Math.sin(a) * d, lerp(-0.1, 0.12 + 0.34 * ((i * 5) % n) / n + 0.03 * Math.sin(s * 1.7 + i), k), Math.cos(a) * d); b.rotation.set(0.35, a + Math.PI / 2, 0.25); b.scale.setScalar(Math.max(0.001, k * 1.15));
      });
    }),
    /** A striped balloon with somebody in the basket. */
    balloon: (rider: THREE.Object3D): Toy => toy((g) => {
      const skin = picture(512, 64, (x, w, h) => { for (let i = 0; i < 16; i++) { x.fillStyle = ["#c0392f", "#f4e6c4", "#d9a441", "#f4e6c4"][i % 4]!; x.fillRect((i * w) / 16, 0, w / 16 + 1, h); } x.fillStyle = "rgba(120,30,30,.9)"; x.fillRect(0, h * 0.44, w, h * 0.1); });
      const pts: [number, number][] = [[0.022, 0]]; for (let i = 1; i <= 16; i++) { const u = i / 16; pts.push([0.13 * Math.sin(Math.PI * Math.min(1, 0.16 + u * 0.84)) ** 0.8, 0.02 + u * 0.27]); }
      const b = inside(g, 0, 0.19, 0); lathe(b, pts, std(0xffffff, 0.7, { map: skin, side: THREE.DoubleSide, emissive: 0xffa050, emissiveMap: skin, emissiveIntensity: 0.35 }), 48);
      lathe(g, [[0, 0], [0.036, 0], [0.045, 0.048], [0.041, 0.048], [0.034, 0.005], [0, 0.005]], pale, 20); ring(g, 0.044, 0.004, wood, 0.048);
      for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; rod(g, V(Math.sin(a) * 0.043, 0.048, Math.cos(a) * 0.043), V(Math.sin(a) * 0.05, 0.225, Math.cos(a) * 0.05), 0.0011, pale); }
      rider.position.y = 0.01; rider.scale.setScalar(0.72); g.add(rider);
      const f = glow(g, 0.16, 0xffa040, 0.8, 0, 0.19, 0);
      return (s) => { const burn = Math.max(0, Math.sin(s * 1.3)) ** 2; f.material.opacity = 0.35 + 0.6 * burn; f.scale.setScalar(0.1 + 0.12 * burn); g.rotation.z = 0.06 * Math.sin(s * 1.1); };
    }),
    /** A red carpet that runs round the ring to the front. */
    carpet: (r0: number, r1: number, a0: number, a1: number): Toy => toy((g) => {
      const m = add(g, new THREE.RingGeometry(r0, r1, 90, 1, 0, a0 - a1), std(0x9c1226, 0.95)), roll = add(g, new THREE.CylinderGeometry(0.02, 0.02, r1 - r0, 18), std(0x7c0e1e, 0.95));
      m.rotation.set(-Math.PI / 2, 0, -Math.PI / 2 + a1); const total = 90 * 6; roll.rotation.order = "YXZ";
      return (s) => { const k = smooth(s / 2.6), a = lerp(a0, a1, k), n = Math.floor(k * 90) * 6; m.geometry.setDrawRange(total - n, n); roll.visible = k < 0.995; roll.position.set((Math.sin(a) * (r0 + r1)) / 2, 0.018 * (1.1 - 0.5 * k), (Math.cos(a) * (r0 + r1)) / 2); roll.rotation.set(Math.PI / 2, a, 0); roll.scale.set(1.2 - 0.7 * k, 1, 1.2 - 0.7 * k); };
    }),
    /** A swarm of tiny white arrows, one after another down the same mad path. */
    arrows: (n: number, r: number): Toy => toy((g) => {
      const t = new THREE.Shape(); t.moveTo(0, 0).lineTo(0, -0.05).lineTo(0.0115, -0.039).lineTo(0.0195, -0.057).lineTo(0.0275, -0.0535).lineTo(0.0195, -0.036).lineTo(0.035, -0.035).lineTo(0, 0);
      const geo = new THREE.ExtrudeGeometry(t, { depth: 0.004, bevelSize: 0.0016, bevelThickness: 0.0016, bevelSegments: 1 }), im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95 }), n), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(0, 0, 0), k = V(1, 1, 1), c = new THREE.Color();
      for (let i = 0; i < n; i++) im.setColorAt(i, c.setHSL(0.58 + 0.1 * Math.sin(i), 0.8, 0.96 - 0.42 * (i / n)));
      im.frustumCulled = false; g.add(im);
      return (s) => { for (let i = 0; i < n; i++) { const u = s * 1.15 - i * 0.2, a = u + 0.9 * Math.sin(u * 0.7), d = r * (1 + 0.22 * Math.sin(u * 2.3)); p.set(Math.sin(a) * d, 0.3 + 0.26 * Math.sin(u * 1.37), Math.cos(a) * d + 0.04); e.set(0, 0, 0.5 * Math.sin(u * 2)); im.setMatrixAt(i, m.compose(p, q.setFromEuler(e), k.setScalar(u < 0 ? 0 : 1.35 * (1 - 0.6 * (i / n)) * smooth(u * 3)))); } im.instanceMatrix.needsUpdate = true; };
    }),
    /** One small cloud, raining on one person. */
    cloud: (): Toy => toy((g) => {
      const c = inside(g), fluff = std(0x7f8794, 1, { emissive: 0x2a3040, emissiveIntensity: 0.6 }); for (const [x, y, z, r] of [[0, 0, 0, 0.085], [-0.09, -0.012, 0.01, 0.06], [0.095, -0.01, 0, 0.066], [-0.045, 0.035, 0.02, 0.06], [0.05, 0.04, -0.01, 0.066], [0.15, -0.022, 0.01, 0.04], [-0.145, -0.024, 0, 0.038]] as const) add(c, new THREE.SphereGeometry(r, 20, 14), fluff, x, y, z).scale.y = 0.78;
      const N = 70, im = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), water, N), m = new THREE.Matrix4(); im.frustumCulled = false; g.add(im);
      return (s) => { c.position.x = 0.02 * Math.sin(s * 0.8); c.scale.set(1 + 0.03 * Math.sin(s * 2), 1 - 0.03 * Math.sin(s * 2), 1); for (let i = 0; i < N; i++) { const u = (s * 1.25 + i * 0.137) % 1, on = s > 1 + (i % 9) * 0.2 ? 1 : 0; im.setMatrixAt(i, m.makeScale(0.0022 * on, 0.012 * on, 0.0022 * on).setPosition(0.15 * Math.sin(i * 7.3), -0.05 - 0.8 * u, 0.07 * Math.cos(i * 4.1))); } im.instanceMatrix.needsUpdate = true; };
    }),
    /** Paper lanterns let go one by one, up and up. */
    lanterns: (n: number, r: number, y: number): Toy => toy((g) => {
      const paper = std(0xffd9a0, 0.8, { emissive: 0xff8a2a, emissiveIntensity: 1.5, side: THREE.DoubleSide }), all = Array.from({ length: n }, (_, i) => { const l = inside(g); lathe(l, [[0.016, 0], [0.024, 0.012], [0.027, 0.03], [0.022, 0.048], [0.004, 0.054]], paper, 14); glow(l, 0.17, 0xffa040, 0.55, 0, 0.022, 0); return { l, a: i * 2.4, d: r * (0.7 + 0.6 * ((i * 7) % n) / n), k: rnd(0.75, 1.25), v: rnd(0.045, 0.075) }; });
      return (s) => all.forEach(({ l, a, d, k, v }, i) => { const t = s - i * 0.28, w = a + t * 0.05; l.visible = t > 0; l.position.set(Math.sin(w) * d + 0.02 * Math.sin(t * 0.9 + i), y + Math.max(0, t) * v * 1.7, Math.cos(w) * d * 0.8 - 0.1); l.rotation.z = 0.09 * Math.sin(t * 1.2 + i); l.scale.setScalar(Math.max(0.001, k * smooth(t / 0.8))); });
    }),
    /** A crown among the stars, joined up star by star. */
    omen: (): Toy => toy((g) => {
      const pts = ([[-0.2, 0], [-0.24, 0.17], [-0.12, 0.08], [0, 0.22], [0.12, 0.08], [0.24, 0.17], [0.2, 0], [0, -0.025], [-0.2, 0]] as const).map(([x, y]) => V(x, y, 0)), line = new THREE.MeshBasicMaterial({ color: 0x9fb8ff, transparent: true, opacity: 0.6, depthWrite: false });
      const stars = pts.slice(0, 8).map((p, i) => glow(g, i % 2 ? 0.1 : 0.075, 0xf4f8ff, 0, p.x, p.y, 0)), rods = pts.slice(1).map((p, i) => rod(g, pts[i]!, p, 0.0011, line));
      return (s, time) => { stars.forEach((p, i) => { p.material.opacity = smooth((s - i * 0.45) / 0.5) * (0.85 + 0.15 * Math.sin(time * 3 + i)); }); rods.forEach((p, i) => { p.scale.y = Math.max(0.001, smooth((s - 0.4 - i * 0.45) / 0.5)); }); };
    }),
  };
}
export type Props = ReturnType<typeof props>;
