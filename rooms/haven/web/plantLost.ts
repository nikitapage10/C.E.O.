import * as THREE from "three";
import { Leaves, V, clamp, leafGeo, lerp, picture, rnd, veins, type Ctx, type LeafShape } from "@ceo/engine/web/home/leaves.ts";

/**
 * The plants who aren't in the apartment (#1352), drawn from their species alone: a white bird of paradise and a young
 * Monstera on the mend, with someone clearly fussing over them, and a majesty palm past saving. Their names and
 * stories are private and never here (`Absent` in api/_haven/plantShape.ts).
 */
export type LostKind = "strelitzia" | "monstera" | "palm";

/** Which of the three a species is, if any: "White bird of paradise, Strelitzia nicolai" is a strelitzia. */
export function lostKind(species: string): LostKind | null {
  return /bird of paradise|strelitzia/i.test(species) ? "strelitzia" : /monstera/i.test(species) ? "monstera" : /majesty palm|ravenea/i.test(species) ? "palm" : null;
}

/** What the scene lends: its own pot and mesh makers. */
export interface LostKit {
  add: (to: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x?: number, y?: number, z?: number, shadow?: boolean) => THREE.Mesh;
  tube: (to: THREE.Object3D, pts: THREE.Vector3[], r: number, mat: THREE.Material, n?: number) => THREE.Mesh;
  rod: (to: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material) => THREE.Mesh;
  pot: (to: THREE.Object3D, o: { r: number; h: number; color: number; taper?: number; rough?: number }) => unknown;
  leafMat: (map: THREE.Texture, opt?: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
}
export interface Lost {
  /** Its origin is the pot's foot. */
  group: THREE.Group;
  /** `t` seconds since the light came up; `time` runs on, and stays 0 for someone who asked for less motion. */
  step: (t: number, time: number) => void;
}

/* ── skins ── */
const base = (x: Ctx, w: number, h: number, edge: string, mid: string) => {
  const g = x.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, edge); g.addColorStop(0.5, mid); g.addColorStop(1, edge);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
};
/** Dry brown creeping in from the edges and the tip. */
const scorch = (x: Ctx, w: number, h: number, n: number) => {
  for (let i = 0; i < n; i++) {
    const side = rnd() > 0.5 ? 1 : 0, tip = rnd() < 0.3;
    x.fillStyle = `rgba(${rnd(95, 140)},${rnd(60, 84)},${rnd(22, 40)},${rnd(0.25, 0.7)})`;
    x.beginPath(); x.ellipse(tip ? rnd(0, w) : side * w, tip ? rnd(0, h * 0.06) : rnd(0, h), rnd(3, w * 0.09), rnd(6, h * 0.06), 0, 0, 7); x.fill();
  }
};
const paddle = (sick: boolean, tears: readonly [number, number, number][]) => picture(320, 640, (x, w, h) => {
  base(x, w, h, sick ? "#a78f2e" : "#27633a", sick ? "#c5b04a" : "#357a47");
  // Fine side veins, close together, the way a banana leaf has them.
  x.lineWidth = 1.2;
  for (let y = -40; y < h + 40; y += 9) for (const s of [-1, 1]) {
    x.strokeStyle = y % 2 ? "rgba(255,255,230,.10)" : "rgba(0,20,10,.14)";
    x.beginPath(); x.moveTo(w / 2, y); x.quadraticCurveTo(w / 2 + s * w * 0.3, y - 14, w / 2 + s * w * 0.52, y - 44); x.stroke();
  }
  x.strokeStyle = sick ? "#e6d88e" : "#b9d58e"; x.lineWidth = 9; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 0); x.stroke();
  scorch(x, w, h, sick ? 80 : 9);
  // It tears along those veins.
  x.globalCompositeOperation = "destination-out"; x.fillStyle = "#000";
  for (const [s, at, deep] of tears) {
    const y = h * (1 - at), edge = w / 2 + s * w * 0.56, inn = w / 2 + s * w * (0.5 - deep);
    x.beginPath(); x.moveTo(edge, y - 54); x.quadraticCurveTo(w / 2 + s * w * 0.32, y - 16, inn, y); x.quadraticCurveTo(w / 2 + s * w * 0.34, y + 4, edge, y - 14); x.fill();
  }
});
/** A split leaf's skin. */
export const swiss = (sick: boolean) => picture(512, 512, (x, w, h) => {
  base(x, w, h, sick ? "#a98a26" : "#154a26", sick ? "#c9b244" : "#1f6231");
  veins(x, w, h, 7, sick ? "rgba(250,240,170,.5)" : "rgba(170,215,130,.4)", 3, 0.16);
  scorch(x, w, h, sick ? 60 : 4);
  // The splits run in from the edge between the veins, and small windows sit by the midrib.
  x.globalCompositeOperation = "destination-out"; x.fillStyle = "#000";
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) {
    const y = h * (0.8 - i * 0.145), inn = w / 2 + s * w * (0.17 + (i % 2) * 0.03), out = w / 2 + s * w * 0.56;
    x.beginPath(); x.moveTo(out, y - 74); x.bezierCurveTo(w / 2 + s * w * 0.36, y - 40, inn, y - 26, inn, y - 8);
    x.bezierCurveTo(inn, y + 8, w / 2 + s * w * 0.36, y - 8, out, y - 34); x.fill();
    if (i > 0 && i < 4) { x.save(); x.translate(w / 2 + s * w * 0.085, y + 16); x.rotate(-s * 0.5); x.beginPath(); x.ellipse(0, 0, 9, 19, 0, 0, 7); x.fill(); x.restore(); }
  }
});
const frond = () => picture(64, 256, (x, w, h) => {
  base(x, w, h, "#cfc6b4", "#f0e8d6");
  for (let i = 0; i < 9; i++) { x.fillStyle = "rgba(60,40,20,.16)"; x.fillRect(rnd(0, w), 0, rnd(1, 3), h); }
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "rgba(60,36,16,.75)"); g.addColorStop(0.35, "rgba(60,36,16,0)");
  x.fillStyle = g; x.fillRect(0, 0, w, h);
});
const PADDLE = { w: (t: number) => 0.19 * Math.pow(Math.sin(Math.PI * clamp(0.09 + t * 0.91, 0, 1)), 0.55), lobe: 0.02, fold: 0.42, curl: 0.3, wave: 0.02 };
const SPLIT = { w: (t: number) => 0.5 * Math.pow(Math.sin(Math.PI * (0.24 + 0.76 * t)), 0.72) * (1 - 0.18 * Math.pow(t, 5)), lobe: 0.24, fold: 0.1, curl: 0.26 };
const LEAFLET = { w: (t: number) => 0.05 * Math.pow(Math.sin(Math.PI * clamp(0.08 + t * 0.92, 0, 1)), 0.6), lobe: 0, fold: 0.6, curl: 0.12 };

const ease = (t: number, from: number, long: number) => { const k = clamp((t - from) / long, 0, 1); return k * k * (3 - 2 * k); };

export function buildLost(kind: LostKind, { add, tube, rod, pot, leafMat }: LostKit): Lost {
  const group = new THREE.Group();
  const std = (color: number, roughness = 0.8, more: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const gauze = std(0xf4efe4, 0.95), wood = std(0xa9804f, 0.85), twine = std(0xc9a56a, 0.95);
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xdff2ff, transparent: true, opacity: 0.28, roughness: 0.05, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
  /** Bamboo slats round a pot. */
  const slats = (r: number, h: number, taper: number) => {
    const n = 40, m = new THREE.InstancedMesh(new THREE.CylinderGeometry(r * 0.083, r * 0.083, h * 0.95, 8), std(0xc79d63, 0.6), n), q = new THREE.Quaternion(), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, o = V(Math.cos(a), 0, Math.sin(a)), lean = o.clone().multiplyScalar((r * (1 - taper)) / h).add(V(0, 1, 0)).normalize();
      m.setMatrixAt(i, new THREE.Matrix4().compose(o.multiplyScalar((r * (1 + taper)) / 2 + 0.003).setY(h * 0.49), q.setFromUnitVectors(V(0, 1, 0), lean), V(1, 1, 1)));
      m.setColorAt(i, c.setScalar(rnd(0.78, 1.15)));
    }
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  };
  /** Turns of cloth round a stem between two places on it. */
  const wrap = (to: THREE.Object3D, c: THREE.Curve<THREE.Vector3>, from: number, till: number, r: number, turns = 6) => {
    for (let i = 0; i < turns; i++) {
      const u = lerp(from, till, i / (turns - 1)), m = add(to, new THREE.TorusGeometry(r, r * 0.42, 6, 18), gauze);
      m.position.copy(c.getPointAt(u));
      m.quaternion.setFromUnitVectors(V(0, 0, 1), c.getTangentAt(u).add(V(i % 2 ? 0.22 : -0.22, 0, 0.1)).normalize());
    }
  };
  /** A sticking plaster, laid on whatever faces `out`. */
  const plaster = (to: THREE.Object3D, at: THREE.Vector3, out: THREE.Vector3, turn: number, size: number) => {
    const g = new THREE.Group();
    g.position.copy(at); g.quaternion.setFromUnitVectors(V(0, 0, 1), out.clone().normalize()); g.rotateZ(turn);
    to.add(g);
    add(g, new THREE.CapsuleGeometry(size * 0.3, size, 4, 12), std(0xe8b48c, 0.8)).scale.z = 0.12;
    add(g, new THREE.BoxGeometry(size * 0.5, size * 0.42, size * 0.09), std(0xf6d9be, 0.9));
  };
  /** A point on a leaf that was `put` with these, `s` across (-1 to 1) and `u` up it, and the way out of its face. */
  const onLeaf = (at: THREE.Vector3, dir: THREE.Vector3, face: THREE.Vector3, size: number, { w, fold, curl }: LeafShape, s: number, u: number) => {
    const y = dir.clone().normalize(), z = face.clone().addScaledVector(y, -face.dot(y)).normalize(), x = y.clone().cross(z), half = w(u);
    return { at: at.clone().addScaledVector(x, s * half * size).addScaledVector(y, u * size).addScaledVector(z, (Math.abs(s) * half * fold - curl * u * u) * size + 0.004), out: z.clone().addScaledVector(x, -Math.sign(s) * fold).addScaledVector(y, 2 * curl * u) };
  };
  /** One big leaf on its stalk, in a group that turns at the soil, so the whole of it can sag and lift. */
  const lift: { g: THREE.Group; side: number; sag: number; sick: boolean; ph: number }[] = [];
  const steps: ((t: number, time: number) => void)[] = [];

  if (kind === "strelitzia") {
    const R = 0.15, H = 0.25;
    pot(group, { r: R, h: H, color: 0x585c62, taper: 0.86, rough: 0.5 });
    const geo = leafGeo(PADDLE, 14, 30), stalk = std(0x7fa257, 0.6), dry = std(0xb59a52, 0.8);
    const well = [leafMat(paddle(false, [[1, 0.42, 0.3], [-1, 0.63, 0.24]]), { alphaTest: 0.5, roughness: 0.4, emissiveIntensity: 0.07 }), leafMat(paddle(false, [[-1, 0.3, 0.2], [1, 0.7, 0.33], [1, 0.52, 0.2]]), { alphaTest: 0.5, roughness: 0.4, emissiveIntensity: 0.07 })];
    const ill = leafMat(paddle(true, [[1, 0.3, 0.36], [-1, 0.45, 0.4], [1, 0.6, 0.3], [-1, 0.74, 0.3], [1, 0.82, 0.22]]), { alphaTest: 0.5, emissiveIntensity: 0.06 });
    (ill.userData.droop as { value: number }).value = 0.55;
    // A fan: stalks rise from one place, turn about, and the blades hang out to the sides.
    for (const [x, top, z, size, sick] of [[-0.1, 0.92, 0.03, 0.44, 0], [0.13, 0.86, 0.05, 0.43, 0], [-0.25, 0.68, 0.09, 0.38, 0], [0.29, 0.62, 0.02, 0.36, 0], [0.24, 0.42, 0.15, 0.33, 1], [-0.3, 0.44, -0.04, 0.34, 1]] as const) {
      const g = new THREE.Group(), side = Math.sign(x), i = lift.length;
      g.position.set(x * 0.12, H * 0.88, z * 0.2);
      group.add(g);
      const c = new THREE.CatmullRomCurve3([V(0, 0, 0), V(x * 0.22, (top - H) * 0.5, z * 0.3), V(x * 0.75, top - H, z)]);
      add(g, new THREE.TubeGeometry(c, 30, sick ? 0.0062 : 0.0078, 8), sick ? dry : stalk);
      const at = c.getPointAt(1), dir = V(x * (sick ? 3.2 : 2.6), sick ? 0.15 : 1.0, z * 1.4 + 0.14), face = V(-side * 0.35, 0.45, 1), L = new Leaves();
      L.put(at, dir, face, size, rnd(0.9, 1.12));
      L.build(g, geo, sick ? ill : well[i % 2]!);
      if (i === 1) wrap(g, c, 0.42, 0.6, 0.0105, 8);
      if (i === 0) { const q = onLeaf(at, dir, face, size, PADDLE, -0.4, 0.4); plaster(g, q.at, q.out, 0.7, 0.036); }
      lift.push({ g, side, sag: sick ? 0.05 : 0.2, sick: !!sick, ph: i * 1.7 });
    }
    // The new one, still rolled up: he means to live.
    const spear = new THREE.Group();
    spear.position.set(0, H * 0.88, 0);
    group.add(spear);
    add(spear, new THREE.CylinderGeometry(0.0045, 0.0075, 0.52, 10), stalk, 0, 0.26, 0);
    add(spear, new THREE.ConeGeometry(0.0135, 0.3, 12), std(0xb7dc7a, 0.5, { emissive: 0x4a7a20, emissiveIntensity: 0.3 }), 0, 0.665, 0);
    steps.push((t) => spear.scale.setScalar(lerp(0.8, 1, ease(t, 1.2, 4.5))));
    // His dressing gown: velvet round the pot, ermine at the collar.
    add(group, new THREE.LatheGeometry([[R * 0.9, 0.0], [R * 0.99, 0.02], [R * 1.04, 0.12], [R * 1.08, 0.2], [R * 1.05, 0.215]].map(([a, b]) => new THREE.Vector2(a, b)), 64), new THREE.MeshPhysicalMaterial({ color: 0x7a1226, roughness: 0.9, sheen: 1, sheenRoughness: 0.4, sheenColor: 0xc0405a, side: THREE.DoubleSide }));
    const fur = std(0xf8f4ec, 1), collar = add(group, new THREE.TorusGeometry(R * 1.05, 0.017, 12, 64), fur, 0, 0.212, 0);
    collar.rotation.x = Math.PI / 2;
    for (let i = 0; i < 18; i++) { const a = (i / 18) * Math.PI * 2; add(group, new THREE.SphereGeometry(0.0034, 8, 6), std(0x1c1a1e), Math.cos(a) * R * 1.155, 0.212 + (i % 2 ? 0.004 : -0.005), Math.sin(a) * R * 1.155).scale.y = 1.9; }
    // The drip by his bed.
    const steel = std(0xc9d0d6, 0.3, { metalness: 0.9 }), foot = V(-0.62, -0.2, 0.0), hook = V(-0.62, 1.0, 0.0);
    rod(group, foot, hook, 0.0065, steel);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * 6.283 + 0.5; rod(group, foot.clone().add(V(0, 0.03, 0)), foot.clone().add(V(Math.cos(a) * 0.1, 0.008, Math.sin(a) * 0.1)), 0.005, steel); }
    tube(group, [hook, hook.clone().add(V(0.02, 0.025, 0)), hook.clone().add(V(0.06, 0.02, 0)), hook.clone().add(V(0.07, -0.01, 0))], 0.004, steel, 16);
    const bag = new THREE.Group();
    bag.position.copy(hook).add(V(0.07, -0.02, 0));
    group.add(bag);
    const bottle = (k: number, top: number) => new THREE.LatheGeometry([[0.008, -0.2], [0.014, -0.185], [0.036 * k, -0.16], [0.038 * k, top]].map(([a, b]) => new THREE.Vector2(a, b)), 28);
    add(bag, bottle(1, -0.02), glass); add(bag, new THREE.SphereGeometry(0.038, 24, 8, 0, 6.3, 0, 1.4), glass, 0, -0.03, 0).scale.y = 0.6;
    add(bag, bottle(0.92, -0.07), new THREE.MeshPhysicalMaterial({ color: 0x57c0ff, emissive: 0x2a86c8, emissiveIntensity: 0.5, roughness: 0.1, transparent: true, opacity: 0.75 }));
    const label = picture(256, 160, (x, w, h) => { x.fillStyle = "#fbf6e8"; x.fillRect(0, 0, w, h); x.strokeStyle = "#7a1226"; x.lineWidth = 8; x.strokeRect(8, 8, w - 16, h - 16); x.fillStyle = "#7a1226"; x.textAlign = "center"; x.font = "bold 52px Georgia, serif"; x.fillText("ROYAL", w / 2, 72); x.fillText("TONIC", w / 2, 126); });
    add(bag, new THREE.CylinderGeometry(0.0392, 0.0392, 0.05, 24, 1, true, -0.85, 1.7), new THREE.MeshStandardMaterial({ map: label, roughness: 0.9 }), 0, -0.11, 0);
    const line = new THREE.CatmullRomCurve3([V(-0.55, 0.78, 0.0), V(-0.53, 0.55, 0.08), V(-0.32, 0.33, 0.2), V(-0.17, 0.31, 0.16), V(-0.08, 0.225, 0.06)]);
    add(group, new THREE.TubeGeometry(line, 50, 0.0032, 7), std(0xbfe6ff, 0.2, { transparent: true, opacity: 0.6 }));
    const drops = [0, 1, 2].map(() => add(group, new THREE.SphereGeometry(0.0052, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9fe0ff }), 0, 0, 0, false));
    steps.push((_t, time) => drops.forEach((d, i) => d.position.copy(line.getPointAt((time * 0.12 + i / 3) % 1))));
  } else if (kind === "monstera") {
    const R = 0.125, H = 0.21;
    pot(group, { r: R, h: H, color: 0xb98d55, taper: 0.88, rough: 0.6 });
    slats(R, H, 0.88);
    const geo = leafGeo(SPLIT, 18, 26), stalk = std(0x6f9a4a, 0.6), dry = std(0xb79d4a, 0.8);
    const well = leafMat(swiss(false), { alphaTest: 0.5, roughness: 0.62, emissiveIntensity: 0.07 }), ill = leafMat(swiss(true), { alphaTest: 0.5, emissiveIntensity: 0.07 });
    (ill.userData.droop as { value: number }).value = 0.5;
    for (const [x, top, z, size, sick] of [[-0.09, 0.64, -0.03, 0.29, 0], [0.13, 0.6, 0.02, 0.3, 0], [-0.21, 0.47, 0.09, 0.26, 0], [0.09, 0.44, 0.17, 0.23, 0], [0.26, 0.38, 0.06, 0.22, 1], [-0.24, 0.3, 0.13, 0.2, 1]] as const) {
      const g = new THREE.Group(), side = Math.sign(x), i = lift.length;
      g.position.set(x * 0.15, H * 0.88, z * 0.2);
      group.add(g);
      const c = new THREE.CatmullRomCurve3([V(0, 0, 0), V(x * 0.3, (top - H) * 0.6, z * 0.3), V(x * 0.85, top - H, z)]);
      add(g, new THREE.TubeGeometry(c, 26, sick ? 0.0036 : 0.0044, 7), sick ? dry : stalk);
      const L = new Leaves(), at = c.getPointAt(1), dir = V(x * 2.6, sick ? -0.8 : -0.42, 0.3 + z), face = V(x * 0.9, sick ? 0.8 : 0.85, 1.15);
      L.put(at, dir, face, size, rnd(0.92, 1.12));
      L.build(g, geo, sick ? ill : well);
      // A lolly stick for a splint on the one that was bent.
      if (i === 1) { const a = c.getPointAt(0.4), b = c.getPointAt(0.86); rod(g, a.clone().add(V(0.007, 0, 0.006)), b.clone().add(V(0.007, 0, 0.006)), 0.0042, wood); wrap(g, c, 0.46, 0.54, 0.0105, 4); wrap(g, c, 0.7, 0.78, 0.0105, 4); }
      if (i === 3) { const q = onLeaf(at, dir, face, size, SPLIT, 0.12, 0.3); plaster(g, q.at, q.out, 0.6, 0.028); }
      lift.push({ g, side, sag: sick ? 0.05 : 0.24, sick: !!sick, ph: i * 1.3 });
    }
    const spear = new THREE.Group();
    spear.position.set(0.01, H * 0.88, 0.02);
    group.add(spear);
    add(spear, new THREE.CylinderGeometry(0.0032, 0.0045, 0.3, 8), stalk, 0, 0.15, 0);
    add(spear, new THREE.ConeGeometry(0.0095, 0.17, 10), std(0xc3e67f, 0.45, { emissive: 0x4a7a20, emissiveIntensity: 0.35 }), 0, 0.37, 0);
    steps.push((t) => spear.scale.setScalar(lerp(0.72, 1, ease(t, 1.2, 4.5))));
    // A knitted scarf round his pot.
    const wool = picture(512, 64, (x, w, h) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? "#e9dfc8" : "#b03a3a"; x.fillRect((i * w) / 16, 0, w / 16, h); } x.strokeStyle = "rgba(0,0,0,.2)"; x.lineWidth = 2; for (let i = 0; i < w; i += 8) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 5, h / 2); x.lineTo(i, h); x.stroke(); } });
    const knit = new THREE.MeshStandardMaterial({ map: wool, roughness: 1 }), scarf = add(group, new THREE.TorusGeometry(R * 1.04, 0.019, 12, 80), knit, 0, H * 0.84, 0);
    scarf.rotation.set(Math.PI / 2 + 0.05, 0, 0); scarf.scale.z = 1.35;
    for (const [x, long, lean] of [[0.045, 0.15, 0.1], [0.075, 0.115, -0.12]] as const) {
      const tail = new THREE.Group(), end = add(tail, new THREE.BoxGeometry(long, 0.036, 0.011), knit, 0, -long / 2, 0);
      end.rotation.z = Math.PI / 2;
      tail.position.set(x, H * 0.82, R * 1.1); tail.rotation.set(0.0, 0.3, lean);
      group.add(tail);
      for (let i = -2; i <= 2; i++) rod(tail, V(i * 0.0075, -long, 0), V(i * 0.0085, -long - 0.018, 0.002), 0.0017, gauze);
    }
    // A thermometer in the soil.
    const warm = V(-0.065, H * 0.9, 0.055), up = warm.clone().add(V(-0.045, 0.17, 0.02)), red = std(0xe0322e, 0.3, { emissive: 0x8a1010, emissiveIntensity: 0.5 });
    rod(group, warm, up, 0.0072, glass); rod(group, warm, warm.clone().lerp(up, 0.62), 0.0028, red); add(group, new THREE.SphereGeometry(0.0085, 14, 10), red, warm.x, warm.y, warm.z);
    // And tea, still hot.
    const cup = new THREE.Group(), china = std(0xfbf7ef, 0.25);
    cup.position.set(0.19, 0, 0.13);
    group.add(cup);
    add(cup, new THREE.LatheGeometry([[0, 0], [0.026, 0], [0.047, 0.008], [0.049, 0.011], [0.02, 0.006], [0, 0.006]].map(([a, b]) => new THREE.Vector2(a, b)), 36), china);
    add(cup, new THREE.LatheGeometry([[0, 0.006], [0.015, 0.006], [0.017, 0.011], [0.028, 0.026], [0.032, 0.05], [0.029, 0.05], [0.025, 0.027], [0, 0.016]].map(([a, b]) => new THREE.Vector2(a, b)), 36), china);
    add(cup, new THREE.TorusGeometry(0.012, 0.0032, 8, 20), china, 0.038, 0.032, 0);
    add(cup, new THREE.CircleGeometry(0.029, 24), std(0x8a4a1e, 0.15), 0, 0.043, 0).rotation.x = -Math.PI / 2;
    const N = 26, puff = new THREE.BufferGeometry();
    puff.setAttribute("position", new THREE.BufferAttribute(new Float32Array(Array.from({ length: N * 3 }, (_, i) => (i % 3 === 1 ? Math.floor(i / 3) / N : rnd(-1, 1)))), 3));
    const steam = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
      vertexShader: "uniform float uT; varying float vA; void main(){float a=fract(position.y+uT*.16);vec3 p=vec3(position.x*.012+.014*sin(a*7.+position.x*3.+uT*.6)*a,a*.16,position.z*.01);vA=smoothstep(0.,.15,a)*pow(1.-a,1.5);vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=(26.+a*50.)/-v.z;}",
      fragmentShader: "varying float vA; void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(1.,.97,.92,pow(max(0.,1.-d),2.)*vA*.22);}",
    });
    const cloud = new THREE.Points(puff, steam);
    cloud.position.y = 0.05; cloud.frustumCulled = false; cloud.renderOrder = 5;
    cup.add(cloud);
    steps.push((_t, time) => { steam.uniforms.uT!.value = time; });
  } else {
    // The palm: a sheaf of rubbery stems tied to a cane, and everything above the string has given up.
    const R = 0.135, H = 0.23, foot = V(0, 0, -0.08), knot = 0.56;
    const own = new THREE.Group();
    own.position.copy(foot);
    group.add(own);
    pot(own, { r: R, h: H, color: 0xb98d55, taper: 0.88, rough: 0.6 });
    slats(R, H, 0.88);
    group.children.at(-1)!.position.copy(foot);
    const geo = leafGeo(LEAFLET, 4, 12), mat = leafMat(frond(), { roughness: 0.85, emissiveIntensity: 0.02 }), stem = [std(0xa88b4a, 0.8), std(0x8d6b38, 0.85), std(0x94954e, 0.75)];
    const TINT = ["#b9903f", "#8f6230", "#a8a04a", "#7a5128", "#c9a552", "#8c9145"];
    rod(own, V(0.028, 0.18, -0.03), V(0.034, 0.86, -0.04), 0.006, wood);
    // Fibre at the bottom, where a trunk would have been.
    add(own, new THREE.ConeGeometry(0.034, 0.14, 12), std(0x6d4c2c, 1), 0, H * 0.9 + 0.06, 0);
    const limp: { g: THREE.Group; axis: THREE.Vector3; ph: number }[] = [];
    for (let i = 0; i < 10; i++) {
      const a = i * 2.39996 + 0.4, out = V(Math.cos(a), 0, Math.sin(a) * 0.8), near = out.clone().multiplyScalar(0.016), high = knot + rnd(-0.03, 0.05), far = rnd(0.24, 0.36), rise = i < 3 ? 0.2 : rnd(0.05, 0.13), fall = rnd(0.2, 0.44), m = stem[i % 3]!;
      tube(own, [out.clone().multiplyScalar(0.02).setY(H * 0.88), out.clone().multiplyScalar(0.034).setY(0.38), near.clone().setY(high)], 0.0048, m, 18);
      // It turns where it was tied. Three of them are kinked, where something small and heavy once sat.
      const g = new THREE.Group();
      g.position.copy(near).setY(high);
      own.add(g);
      const kink = i % 4 === 1, pts = kink
        ? [V(0, 0, 0), out.clone().multiplyScalar(far * 0.25).setY(rise * 1.1), out.clone().multiplyScalar(far * 0.5).setY(rise * 1.5), out.clone().multiplyScalar(far * 0.56).setY(rise * 0.9), out.clone().multiplyScalar(far * 0.6).setY(-fall * 0.5), out.clone().multiplyScalar(far * 0.55).setY(-fall)]
        : [V(0, 0, 0), out.clone().multiplyScalar(far * 0.28).setY(rise), out.clone().multiplyScalar(far * 0.68).setY(rise * 0.7), out.clone().multiplyScalar(far).setY(-fall * 0.4), out.clone().multiplyScalar(far * 1.04).setY(-fall)];
      const c = new THREE.CatmullRomCurve3(pts, false, "centripetal"), L = new Leaves(), n = 17;
      add(g, new THREE.TubeGeometry(c, 44, 0.0034, 6), m);
      for (let k = 0; k < n; k++) for (const s of [-1, 1]) {
        if (rnd() < 0.13) continue; // some have dropped off
        const u = 0.16 + (0.84 * k) / (n - 1), at = c.getPointAt(u), al = c.getTangentAt(u), sd = al.clone().cross(V(out.x, 0.5, out.z)).normalize().multiplyScalar(s);
        L.put(at, sd.multiplyScalar(0.55).addScaledVector(al, 0.55).add(V(0, -rnd(0.75, 1.5), 0)), out.clone().add(V(rnd(-0.5, 0.5), 0.2, 0.5)), 0.17 * Math.sin(Math.PI * (0.22 + 0.68 * u)) * rnd(0.8, 1.15), TINT[(rnd() * TINT.length) | 0]!);
      }
      L.build(g, geo, mat);
      limp.push({ g, axis: V(-out.z, 0, out.x).normalize(), ph: i });
    }
    steps.push((t, time) => {
      // She holds herself up for a moment when the light finds her, and then it all goes again.
      for (const { g, axis, ph } of limp) {
        const s = Math.max(0, t - 1.0 - ph * 0.09);
        g.quaternion.setFromAxisAngle(axis, 0.95 * Math.exp(-1.15 * s) * Math.cos(s * 4.2) + 0.012 * Math.sin(time * 0.7 + ph * 2));
      }
    });
    // String, three times round and tied in a bow.
    for (const [y, r] of [[0.34, 0.044], [0.45, 0.037], [knot - 0.02, 0.034]] as const) for (let k = 0; k < 3; k++) {
      const m = add(own, new THREE.TorusGeometry(r, 0.0026, 6, 30), twine, 0.008, y + k * 0.0055, -0.008);
      m.rotation.set(Math.PI / 2 + 0.06 * (k - 1), 0.05 * k, 0);
    }
    for (const s of [-1, 1]) {
      tube(own, [V(0.008, 0.545, 0.028), V(0.008 + s * 0.03, 0.572, 0.04), V(0.008 + s * 0.042, 0.55, 0.04), V(0.008, 0.543, 0.031)], 0.0026, twine, 20);
      tube(own, [V(0.008, 0.545, 0.03), V(0.008 + s * 0.012, 0.52, 0.04), V(0.008 + s * 0.022, 0.48, 0.038)], 0.0024, twine, 12);
    }
    // What has already fallen.
    const down = new Leaves();
    for (let i = 0; i < 46; i++) {
      const a = rnd(0, 6.28), low = i > 16, r = low ? rnd(0.42, 0.72) : rnd(0.17, 0.29), b = rnd(0, 6.28);
      down.put(V(Math.cos(a) * r, low ? -0.296 : 0.004, Math.sin(a) * r * 0.9), V(Math.cos(b), 0.02, Math.sin(b)), V(0, 1, 0), rnd(0.08, 0.15), TINT[(rnd() * TINT.length) | 0]!);
    }
    down.build(group, geo, mat);
    // Candles, for her.
    const wax = std(0xfff3dc, 0.6, { emissive: 0xffb45a, emissiveIntensity: 0.12 }), flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.75, 0.6) });
    const halo = picture(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(255,190,95,.9)"); g.addColorStop(1, "rgba(255,150,60,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
    const fires: THREE.Object3D[] = [];
    for (const [x, y, z, tall] of [[-0.23, 0, 0.12, 0.11], [-0.18, 0, 0.2, 0.065], [0.24, 0, 0.1, 0.13], [0.19, 0, 0.19, 0.08], [-0.47, -0.3, 0.2, 0.16], [0.49, -0.3, 0.17, 0.12], [0.42, -0.3, 0.27, 0.07]] as const) {
      add(group, new THREE.CylinderGeometry(0.0145, 0.0155, tall, 20), wax, x, y + tall / 2, z);
      const f = new THREE.Group();
      f.position.set(x, y + tall + 0.004, z);
      group.add(f);
      add(f, new THREE.SphereGeometry(0.006, 12, 10), flame, 0, 0.011, 0, false).scale.y = 2.1;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.6 }));
      s.scale.setScalar(0.13); s.position.y = 0.012;
      f.add(s);
      fires.push(f);
    }
    const shine = new THREE.PointLight(0xffa850, 0.35, 1.6, 1.6);
    shine.position.set(0, 0.22, 0.34);
    group.add(shine);
    steps.push((t, time) => {
      const on = ease(t, 0.3, 1.2);
      fires.forEach((f, i) => f.scale.set(on * (1 + 0.08 * Math.sin(time * 9 + i * 2)), on * (1 + 0.16 * Math.sin(time * 7.3 + i * 3) * Math.sin(time * 3.1 + i)), on));
      shine.intensity = on * (0.35 + 0.05 * Math.sin(time * 8) * Math.sin(time * 2.7));
    });
  }
  // On the mend: the good leaves start low and come up as the light does. The yellow ones aren't coming back.
  steps.push((t, time) => {
    for (const { g, side, sag, sick, ph } of lift) g.rotation.z = -side * (sag * (1 - ease(t, 0.9 + ph * 0.12, 3.6)) + (sick ? 0.004 : 0.009) * Math.sin(time * 0.8 + ph));
  });
  return { group, step: (t, time) => steps.forEach((f) => f(t, time)) };
}
