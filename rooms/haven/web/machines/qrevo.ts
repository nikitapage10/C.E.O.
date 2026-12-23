import * as THREE from "three";
import { add, dice, freeShapes, loft, plate, roundRect, rr, TAU, turned, type Mats, type XZ } from "./kit.ts";

/**
 * Roborock's Qrevo and its dock. The robot is 35 cm across and just under 10 high: a flat lid, the laser turret with a
 * bright crescent beside it, the bumper round its nose, a side brush, and two round mops under its tail. The dock is a
 * tower 34 cm wide and 52 high: fluted front, two lift-out tanks, a glossy apron, and a ribbed ramp. +z is forward for
 * both, so a docked robot faces out.
 */
export interface Robot {
  group: THREE.Group;
  /** Spins the brush, the mops and the turret's laser. */
  spin(dt: number, k: number): void;
  setLamp(tone: "ok" | "busy" | "warn" | "off"): void;
  dispose(): void;
}
const R = 1.765;

export function qrevo(M: Mats): Robot {
  const g = new THREE.Group();
  // Belly, bumper line and lid, turned.
  add(g, turned([[0, 0.12], [1.5, 0.12], [1.66, 0.17], [R - 0.03, 0.28], [R, 0.36], [R, 0.66], [R - 0.012, 0.7]], 120), M.satin);
  add(g, turned([[R - 0.045, 0.69], [R - 0.02, 0.715], [R - 0.012, 0.75], [R - 0.05, 0.79], [R - 0.12, 0.806], [1.52, 0.81]], 120), M.shell);
  add(g, turned([[1.515, 0.796], [1.5, 0.815], [1.46, 0.82], [0, 0.822]], 120), M.shell);
  // The bumper: a skin round the front half, standing a hair proud.
  const nose = new THREE.LatheGeometry([[R + 0.004, 0.3], [R + 0.026, 0.36], [R + 0.026, 0.64], [R + 0.004, 0.68]].map(([x, y]) => new THREE.Vector2(x, y)), 90, -Math.PI * 0.46, Math.PI * 0.92);
  add(g, nose, M.shell);
  // Its eye, and the vents on the flanks.
  const eye = new THREE.LatheGeometry([[R + 0.03, 0.42], [R + 0.036, 0.44], [R + 0.036, 0.57], [R + 0.03, 0.59]].map(([x, y]) => new THREE.Vector2(x, y)), 24, -0.2, 0.4);
  add(g, eye, M.rubber);
  const vents = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.022, 0.3), M.rubber, 12);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  let n = 0;
  for (const side of [-1, 1]) for (let i = 0; i < 6; i++) {
    const a = side * (Math.PI / 2 + 0.34);
    vents.setMatrixAt(n++, m4.compose(new THREE.Vector3(Math.sin(a) * (R - 0.002), 0.36 + i * 0.05, Math.cos(a) * (R - 0.002)), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a + Math.PI / 2 - Math.PI / 2), one));
  }
  g.add(vents);

  /* the turret, toward the tail, and the crescent */
  const turret = new THREE.Group();
  turret.position.set(0, 0.82, -0.52);
  g.add(turret);
  add(turret, turned([[0.6, -0.004], [0.56, 0.012], [0.5, 0.016]], 64), M.satin);
  add(turret, turned([[0.4, 0], [0.4, 0.05]], 48), M.rubber);
  const laser = add(turret, new THREE.BoxGeometry(0.34, 0.07, 0.3), M.rubber, 0, 0.06, 0.12);
  add(turret, turned([[0.38, 0.1], [0.45, 0.1], [0.462, 0.115], [0.462, 0.2], [0.44, 0.226], [0.4, 0.232], [0, 0.234]], 64), M.shell);
  for (let i = 0; i < 6; i++) add(turret, new THREE.CylinderGeometry(0.016, 0.016, 0.1, 8), M.satin, Math.cos((i / 6) * TAU) * 0.42, 0.055, Math.sin((i / 6) * TAU) * 0.42);
  const moon = new THREE.Shape();
  moon.absarc(0, 0, 0.66, -0.15, 1.75, false);
  moon.absarc(-0.08, -0.06, 0.6, 1.72, -0.08, true);
  const crescent = add(g, new THREE.ShapeGeometry(moon, 40).rotateX(-Math.PI / 2), M.bronze, 0, 0.8245, -0.52);
  crescent.rotation.y = -0.6;
  crescent.castShadow = false;
  // Two buttons on the lid.
  const tones = { ok: M.lamp(0xeef4f7, 1.3), busy: M.lamp(0x72c2ff, 1.6), warn: M.lamp(0xff9d3c, 1.8), off: M.lamp(0x30363a) };
  const lamp = add(g, new THREE.RingGeometry(0.06, 0.074, 32).rotateX(-Math.PI / 2), tones.off, -0.14, 0.8255, 1.08);
  const lamp2 = add(g, new THREE.RingGeometry(0.04, 0.05, 28).rotateX(-Math.PI / 2), tones.off, 0.14, 0.8255, 1.08);
  lamp.castShadow = lamp2.castShadow = false;
  // The lid's seam, across behind the buttons.
  const seam = add(g, new THREE.TorusGeometry(1.35, 0.006, 4, 60, 1.5), M.rubber, 0, 0.822, 0);
  seam.rotation.set(Math.PI / 2, 0, Math.PI / 2 - 0.75);

  /* under it: wheels, the side brush at the front corner, the mops at the tail */
  for (const x of [-1, 1]) add(g, new THREE.CylinderGeometry(0.34, 0.34, 0.22, 28).rotateZ(Math.PI / 2), M.rubber, x * 1.12, 0.33, 0);
  const brush = new THREE.Group();
  brush.position.set(1.08, 0.07, 1.12);
  g.add(brush);
  add(brush, new THREE.CylinderGeometry(0.1, 0.13, 0.07, 16), M.satin);
  const hair = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.004, 0.007, 0.72, 4).rotateZ(Math.PI / 2).translate(0.42, 0, 0), M.rubber, 36);
  const roll = dice(3);
  for (let i = 0; i < 36; i++) hair.setMatrixAt(i, m4.compose(new THREE.Vector3(0, -0.02, 0), q.setFromEuler(new THREE.Euler(0, (i % 3) * (TAU / 3) + roll(-0.16, 0.16), roll(-0.1, 0.02))), one));
  brush.add(hair);
  const mops = [-1, 1].map((x) => {
    const m = new THREE.Group();
    m.position.set(x * 0.78, 0.07, -1.02);
    g.add(m);
    add(m, turned([[0, -0.06], [0.68, -0.06], [0.72, -0.02], [0.7, 0.05], [0, 0.06]], 40), M.rubber);
    const tuft = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.03, 0.05, 2, 6), M.inside, 40);
    for (let i = 0; i < 40; i++) tuft.setMatrixAt(i, m4.compose(new THREE.Vector3(Math.cos((i / 40) * TAU) * 0.71, -0.03, Math.sin((i / 40) * TAU) * 0.71), q.identity(), one));
    m.add(tuft);
    return m;
  });
  return {
    group: g,
    spin(dt, k) {
      brush.rotation.y -= dt * 11 * k;
      mops.forEach((m, i) => (m.rotation.y += dt * 9 * k * (i ? 1 : -1)));
      laser.parent!.children[2]!.rotation.y += dt * 14 * k;
    },
    setLamp: (t) => void (lamp.material = lamp2.material = tones[t]),
    dispose: () => freeShapes(g),
  };
}

/** A disc shaded as if it were a hollow bowl. */
function dished(r: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(0.001, r, 56, 8).rotateX(-Math.PI / 2), p = g.attributes.position!, n = g.attributes.normal as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.set(-p.getX(i) / r, 0.75, -p.getZ(i) / r).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

export interface Dock {
  group: THREE.Group;
  setLamp(on: boolean): void;
  dispose(): void;
}
/** Where a docked robot's middle sits, in front of the dock's own origin (the back of the tower is at z = 0). */
export const DOCKED_Z = 2.75;

export function qrevoDock(M: Mats): Dock {
  const g = new THREE.Group(), W = 3.4, H = 5.21, D = 3.0;
  /** The tower's outline with a softly fluted front. */
  const fluted = (by = 0): XZ[] => rr(W - by * 2, D - by * 2, 0.22 - by * 0.6, 0.12, 12).map(([x, z]) => [x, z + D / 2] as XZ);
  // Upper block: the tanks' housing.
  add(g, loft([{ pts: fluted(0.02), y: 3.02 }, { pts: fluted(0), y: 3.05 }, { pts: fluted(0), y: H - 0.24 }, { pts: fluted(0.025), y: H - 0.21 }], { top: true }), M.shell);
  const ribs = 11, rw = (W - 0.36) / ribs;
  const fl = new THREE.Shape();
  fl.moveTo(-rw / 2, 0);
  fl.quadraticCurveTo(0, 0.05, rw / 2, 0);
  const rib = new THREE.ExtrudeGeometry(fl, { depth: H - 3.4, bevelEnabled: false, curveSegments: 10 }).rotateX(-Math.PI / 2);
  rib.scale(1, 1, -1);
  // Mirrored, so its faces are turned back outward.
  const rp = rib.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rp.count; i += 3) { const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i); rp.setXYZ(i, rp.getX(i + 2), rp.getY(i + 2), rp.getZ(i + 2)); rp.setXYZ(i + 2, x, y, z); }
  rib.computeVertexNormals();
  const flutes = new THREE.InstancedMesh(rib, M.shell, ribs), m4 = new THREE.Matrix4();
  for (let i = 0; i < ribs; i++) flutes.setMatrixAt(i, m4.makeTranslation((i - (ribs - 1) / 2) * rw, 3.1, D - 0.004));
  flutes.castShadow = flutes.receiveShadow = true;
  g.add(flutes);
  // The two tanks' lids, each with a dished round handle.
  for (const s of [-1, 1]) {
    const x = s * (W / 4 - 0.02);
    add(g, loft([{ pts: rr(W / 2 - 0.12, D - 0.36, 0.14), y: H - 0.24 }, { pts: rr(W / 2 - 0.1, D - 0.34, 0.15), y: H - 0.2 }, { pts: rr(W / 2 - 0.1, D - 0.34, 0.15), y: H - 0.04 }, { pts: rr(W / 2 - 0.15, D - 0.39, 0.13), y: H }], { top: true }), M.satin, x, 0, D / 2);
    add(g, turned([[0.6, 0.008], [0.57, 0.02], [0.53, 0.006], [0.45, -0.0]], 56), M.satin, x, H, D / 2);
    add(g, dished(0.56), M.inside, x, H + 0.004, D / 2);
    add(g, plate(roundRect(0.26, 1.04, 0.08), 0.07, 0.03).rotateX(-Math.PI / 2), M.satin, x, H + 0.004, D / 2);
  }
  /* the glossy apron, and the garage under it */
  add(g, plate(roundRect(W, 1.1, 0.1, 0, 2.48), 0.22, 0.05), M.gloss, 0, 0, D - 0.24);
  add(g, plate(roundRect(0.44, 0.03, 0.014), 0.01, 0), M.bronze, -1.2, 2.86, D - 0.015);
  const lampOn = M.lamp(0xf2f7fa, 1.6), lampOff = M.lamp(0x343a3e);
  const pip = add(g, plate(roundRect(0.028, 0.16, 0.013), 0.012, 0), lampOff, -1.34, 4.6, D + 0.02);
  for (const s of [-1, 1]) add(g, loft([{ pts: rr(0.2, D, 0.05), y: 0.1 }, { pts: rr(0.2, D, 0.05), y: 3.04 }]), M.shell, s * (W / 2 - 0.1), 0, D / 2);
  add(g, new THREE.BoxGeometry(W - 0.3, 2.9, 0.1), M.rubber, 0, 1.55, 0.1);
  add(g, new THREE.BoxGeometry(W - 0.3, 0.05, D - 0.3), M.rubber, 0, 3, D / 2);
  // The washboard the mops rest on, grey and wet-looking.
  add(g, loft([{ pts: rr(W - 0.42, 1.7, 0.2), y: 0 }, { pts: rr(W - 0.5, 1.62, 0.18), y: 0.08 }], { top: true }), M.inside, 0, 0.16, 1.2);
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const r = add(g, new THREE.CapsuleGeometry(0.018, 1.05, 3, 6).rotateZ(Math.PI / 2), M.satin, s * 0.78, 0.255, 1.2);
    r.rotation.y = (i / 6) * Math.PI;
  }
  /* the tray and its ramp */
  const ramp = new THREE.Shape(rr(3.36, 2.3, 0.5, 0.06).map(([x, z]) => new THREE.Vector2(x, z)));
  const rg = plate(ramp, 0.12, 0.03).rotateX(Math.PI / 2).translate(0, 0.14, D + 0.75);
  add(g, rg, M.satin);
  add(g, loft([{ pts: rr(W, D, 0.12), y: 0 }, { pts: rr(W, D, 0.12), y: 0.16 }], { top: true }), M.shell, 0, 0, D / 2);
  for (const s of [-1, 1]) {
    const t = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.02, 0.62, 2, 6).rotateZ(Math.PI / 2), M.rubber, 20);
    for (let i = 0; i < 20; i++) t.setMatrixAt(i, m4.makeTranslation(s * 1.12, 0.15, D + 0.02 + i * 0.09));
    g.add(t);
  }
  add(g, plate(roundRect(0.4, 0.1, 0.03), 0.05, 0.015), M.steel, 0, 0.3, D - 0.62);
  return { group: g, setLamp: (on) => void (pip.material = on ? lampOn : lampOff), dispose: () => freeShapes(g) };
}
