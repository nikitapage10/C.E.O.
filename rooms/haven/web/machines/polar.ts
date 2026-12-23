import * as THREE from "three";
import { add, dice, Ease, freeShapes, loft, plate, roundRect, TAU, turned, type Machine, type Mats, type XZ } from "./kit.ts";

/**
 * Petlibro's Polar, the wet feeder: a low chilled drum 32 cm across, round in front and square behind, with a ring of
 * a button, a sloping lid with a glossy dish in it, and an oval door in the dish over whichever bowl is in front.
 * Opened, the lid tips back and shows the cream tray with its three bowls, turned the way the real one is.
 */
export interface PolarState {
  /** The bowl in front, or null when it didn't say. */
  front: 1 | 2 | 3 | null;
  lidOpen: boolean;
  online: boolean;
  /** Which bowls still have a meal to come. */
  full: readonly [boolean, boolean, boolean];
}

const HALF = 1.6;
/** Round in front, squarer at the back. */
function outline(by = 0): XZ[] {
  const n = 96, out: XZ[] = [], R = HALF - by;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a);
    if (s >= 0) out.push([c * R, s * R]);
    else {
      // A squircle behind.
      const p = 4.2, k = (Math.abs(c) ** p + Math.abs(s) ** p) ** (-1 / p);
      const back = R * 1.04;
      out.push([c * k * R, s * k * back]);
    }
  }
  return out;
}
/** The lid's top slopes up from front to back. */
const slope = (z: number) => 1.2 + ((1.6 - z) / 3.3) * 0.5;
/** The dish in the lid: where it is and how wide. */
const DISH = { z: 0.41, rx: 1.33, rz: 1.0 };
const TRAY_Y = 1.0;

export function polar(M: Mats): Machine<PolarState> {
  const g = new THREE.Group();
  const own: { dispose(): void }[] = [];

  /* the drum */
  add(g, loft([{ pts: outline(0.2), y: 0 }, { pts: outline(0.07), y: 0.08 }, { pts: outline(0.02), y: 0.2 }, { pts: outline(0), y: 0.34 }, { pts: outline(0), y: 0.98 }, { pts: outline(0.03), y: 1.02 }, { pts: outline(0.16), y: 1.03 }], { bottom: true }), M.shell);
  // The well under the lid.
  add(g, loft([{ pts: outline(0.16), y: 1.03 }, { pts: outline(0.2), y: 0.72 }, { pts: outline(1.3), y: 0.7 }], { top: true }), M.rubber);
  // Its ring button and the lamp under it.
  const ring = M.lamp(0xf4f8fb, 1.5), off = M.lamp(0x3c4246), run = M.lamp(0x5fb2ff, 1.6);
  const button = add(g, new THREE.TorusGeometry(0.13, 0.013, 10, 48), ring, 0, 0.7, HALF + 0.004);
  add(g, new THREE.CircleGeometry(0.115, 40), M.satin, 0, 0.7, HALF + 0.003);
  const pip = add(g, new THREE.CapsuleGeometry(0.012, 0.045, 3, 8), ring, 0, 0.4, HALF + 0.004);
  button.castShadow = pip.castShadow = false;
  // The vents on both sides, toward the back.
  const slits = new THREE.InstancedMesh(new THREE.BoxGeometry(0.02, 0.035, 0.05), M.rubber, 2 * 9 * 13);
  const m4 = new THREE.Matrix4();
  let n = 0;
  for (const side of [-1, 1]) for (let j = 0; j < 9; j++) for (let i = 0; i < 13; i++) slits.setMatrixAt(n++, m4.makeTranslation(side * (HALF * 1.0 + 0.002 - Math.max(0, i - 10) * 0.012), 0.3 + j * 0.062, -0.35 - i * 0.066));
  g.add(slits);

  /* the tray: three bowls sunk in a cream disc */
  const tray = new THREE.Group();
  tray.position.set(0, TRAY_Y, 0.04);
  g.add(tray);
  const RIM = 1.32, BR = 0.5, OUT = 0.7;
  const disc = new THREE.Shape().absarc(0, 0, RIM, 0, TAU, false);
  const spots = [1, 2, 3].map((b) => Math.PI / 2 - ((b - 1) * TAU) / 3);
  for (const a of spots) {
    const hole = new THREE.Path();
    hole.absellipse(Math.cos(a) * OUT, Math.sin(a) * OUT, BR, BR * 1.08, 0, TAU, true, a);
    disc.holes.push(hole);
  }
  const top = plate(disc, 0.07, 0.025, 64).rotateX(-Math.PI / 2);
  top.scale(1, 1, -1);
  // Turned over by the mirror: put the faces back outward.
  const ix = top.index;
  if (ix) for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 2)); ix.setX(i + 2, a); }
  else {
    const p = top.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 3) { v.fromBufferAttribute(p, i); w.fromBufferAttribute(p, i + 2); p.setXYZ(i, w.x, w.y, w.z); p.setXYZ(i + 2, v.x, v.y, v.z); }
  }
  top.computeVertexNormals();
  add(tray, top, M.cream);
  add(tray, turned([[0, 0.065], [0.15, 0.068], [0.17, 0.085], [0.15, 0.1], [0, 0.102]], 32), M.satin);
  const roll = dice(23);
  const food = spots.map((a, i) => {
    const b = new THREE.Group();
    b.position.set(Math.cos(a) * OUT, 0, Math.sin(a) * OUT);
    b.rotation.y = -a;
    tray.add(b);
    const w = add(b, turned([[BR + 0.015, 0.055], [BR - 0.01, 0.03], [BR * 0.93, -0.08], [BR * 0.7, -0.2], [BR * 0.36, -0.25], [0, -0.255]], 48), M.cream);
    w.scale.z = 1.08;
    // The bowl's number, pressed into the rim.
    const num = drawn64(String(i + 1));
    own.push(num);
    const mat = new THREE.MeshBasicMaterial({ map: num, transparent: true, depthWrite: false });
    own.push(mat);
    const tag = add(b, new THREE.PlaneGeometry(0.2, 0.2).rotateX(-Math.PI / 2), mat, -OUT + 0.31, 0.073, 0);
    tag.rotation.y = Math.PI / 2;
    // Chunks in gravy.
    const c = new THREE.Group();
    b.add(c);
    add(c, new THREE.CircleGeometry(BR * 0.82, 40).rotateX(-Math.PI / 2), M.wet, 0, -0.12, 0);
    const chunk = new THREE.IcosahedronGeometry(0.1, 1);
    const lumps = new THREE.InstancedMesh(chunk, M.wet, 34);
    lumps.castShadow = lumps.receiveShadow = true;
    for (let k = 0; k < 34; k++) {
      const t = roll(0, TAU), r = Math.sqrt(roll()) * BR * 0.74;
      lumps.setMatrixAt(k, new THREE.Matrix4().compose(new THREE.Vector3(Math.cos(t) * r, -0.09 + (1 - r / BR) * 0.07 + roll(0, 0.03), Math.sin(t) * r), new THREE.Quaternion().setFromEuler(new THREE.Euler(roll(0, 6), roll(0, 6), roll(0, 6))), new THREE.Vector3(roll(0.7, 1.15), roll(0.5, 0.8), roll(0.7, 1.15))));
    }
    c.add(lumps);
    return c;
  });

  /* the lid, on a hinge at the back */
  const HY = 1.1, HZ = -1.5;
  const hinge = new THREE.Group();
  hinge.position.set(0, HY, HZ);
  g.add(hinge);
  const lid = new THREE.Group();
  lid.position.set(0, -HY, -HZ);
  hinge.add(lid);
  const lidMat = M.shell.clone(), dishMat = M.gloss.clone();
  lidMat.side = dishMat.side = THREE.DoubleSide;
  own.push(lidMat, dishMat);
  const y = (d: number) => (_x: number, z: number) => slope(z) + d;
  add(lid, loft([{ pts: outline(0.1), y: 1.05 }, { pts: outline(0.02), y: 1.07 }, { pts: outline(-0.012), y: 1.1 }, { pts: outline(-0.012), y: (_x, z) => Math.max(1.12, slope(z) - 0.16) }, { pts: outline(-0.004), y: y(-0.09) }, { pts: outline(0.02), y: y(-0.035) }, { pts: outline(0.06), y: y(-0.008) }, { pts: outline(0.1), y: y(0) }]), lidMat);
  // Its top, with the dish cut out.
  const cap = new THREE.Shape(outline(0.1).map(([x, z]) => new THREE.Vector2(x, z)));
  const cut = new THREE.Path();
  cut.absellipse(0, DISH.z, DISH.rx, DISH.rz, 0, TAU, true);
  cap.holes.push(cut);
  const capGeo = new THREE.ShapeGeometry(cap, 72), cp = capGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) cp.setXYZ(i, cp.getX(i), slope(cp.getY(i)), cp.getY(i));
  const ci = capGeo.index!;
  for (let i = 0; i < ci.count; i += 3) { const a = ci.getX(i); ci.setX(i, ci.getX(i + 2)); ci.setX(i + 2, a); }
  capGeo.computeVertexNormals();
  add(lid, capGeo, lidMat);
  // The dish: glossy, sinking toward an oval door.
  const oval = (k: number, dz = 0): XZ[] => Array.from({ length: 80 }, (_, i) => { const a = (i / 80) * TAU; return [Math.cos(a) * DISH.rx * k, DISH.z + dz + Math.sin(a) * DISH.rz * k] as XZ; });
  const dish = loft([{ pts: oval(0.5, 0.12), y: 1.1 }, { pts: oval(0.54, 0.11), y: 1.13 }, { pts: oval(0.72, 0.06), y: (_x, z) => 1.17 + (slope(z) - 1.17) * 0.42 }, { pts: oval(0.9, 0.02), y: (_x, z) => 1.17 + (slope(z) - 1.17) * 0.86 }, { pts: oval(0.985), y: y(-0.004) }, { pts: oval(1.012), y: y(0.006) }]);
  add(lid, dish, dishMat);
  const door = new THREE.Group();
  lid.add(door);
  add(door, loft([{ pts: oval(0.5, 0.12), y: 1.085 }, { pts: oval(0.5, 0.12), y: 1.115 }], { top: true, bottom: true }), M.satin);
  add(lid, plate(roundRect(2.4, 0.05, 0.02), 0.05, 0), M.rubber, 0, 1.1, -1.55);

  const turnTo = new Ease(0, 2.6), lift = new Ease(0, 3.6), slide = new Ease(0, 4);
  let s: PolarState = { front: null, lidOpen: false, online: false, full: [false, false, false] }, opened = false, want = 0;
  return {
    group: g,
    size: [3.2, 1.72, 3.3],
    set(st) {
      s = st;
      button.material = pip.material = !st.online ? off : st.lidOpen ? run : ring;
      food.forEach((f, i) => (f.visible = st.full[i]!));
      if (st.front) {
        // The shortest way round to that bowl.
        const to = -((st.front - 1) * TAU) / 3;
        want += ((((to - want) % TAU) + TAU * 1.5) % TAU) - Math.PI;
      }
    },
    open: (on) => void (opened = on),
    step(dt, _t, still) {
      const r = turnTo.to(want, dt, still);
      tray.rotation.y = r;
      const l = lift.to(opened ? 1 : 0, dt, still);
      hinge.rotation.x = -l * 1.42;
      const d = slide.to(s.lidOpen ? 1 : 0, dt, still);
      // The door slides back under the lid.
      door.position.set(0, -0.03 * d, -0.95 * d);
      door.visible = d < 0.97;
      return Math.abs(r - want) > 0.003 || Math.abs(l - (opened ? 1 : 0)) > 0.003 || Math.abs(d - (s.lidOpen ? 1 : 0)) > 0.003;
    },
    dispose() {
      freeShapes(g);
      own.forEach((o) => o.dispose());
    },
  };
}

function drawn64(word: string): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const c = cv.getContext("2d");
  if (c) {
    c.fillStyle = "rgba(92,84,68,.85)";
    c.font = "600 46px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(word, 32, 34);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
