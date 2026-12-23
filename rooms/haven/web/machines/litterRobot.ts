import * as THREE from "three";
import { add, clamp, drawn, Ease, freeShapes, loft, plate, roundRect, rr, TAU, turned, type Machine, type Mats } from "./kit.ts";

/**
 * The Litter-Robot 5 Pro: 56 cm wide, 76 high and 69 deep. A big round drum with a thick rounded rim, a screen set in
 * the rim's top, a lip across the bottom of the opening, a camera under it, and a waste drawer that carries a ribbed
 * step. The globe inside turns when it cleans; the litter stays at the bottom, as it does. Opened, the drawer slides out.
 */
export interface LitterState {
  /** 0 to 100, or null when it didn't say. */
  drawer: number | null;
  litter: number | null;
  cycling: boolean;
  online: boolean;
  /** Its drawer is full or something needs a hand. */
  alert: boolean;
}

const R = 2.82;
/** The drum's middle, off the floor, and its front face. */
const CY = 4.72;
const FRONT = 3.1;
const BACK = -3.3;
/** The seam above the drawer. */
const SEAM = 1.62;

/** The base's outline seen from the front, from the floor to where it meets the drum. */
function baseShape(from: number, to: number): THREE.Shape {
  const half = (y: number) => 2.06 + (y / 3.4) * 0.32;
  const s = new THREE.Shape();
  if (from <= 0.01) {
    s.moveTo(-half(0) + 0.62, 0);
    s.lineTo(half(0) - 0.62, 0).quadraticCurveTo(half(0) - 0.06, 0, half(0.62), 0.62);
  } else {
    s.moveTo(-half(from), from);
    s.lineTo(half(from), from);
  }
  if (to > 3) {
    // Its top cradles the drum, so nothing of it shows through the opening.
    const x = half(to), a = Math.acos(x / 2.72);
    s.lineTo(x, CY - Math.sin(a) * 2.72);
    s.absarc(0, CY, 2.72, -a, Math.PI + a, true);
  } else {
    s.lineTo(half(to), to);
    s.lineTo(-half(to), to);
  }
  if (from <= 0.01) s.lineTo(-half(0.62), 0.62).quadraticCurveTo(-half(0) + 0.06, 0, -half(0) + 0.62, 0);
  else s.lineTo(-half(from), from);
  return s;
}

export function litterRobot(M: Mats): Machine<LitterState> {
  const g = new THREE.Group();
  const own: { dispose(): void }[] = [];

  /* the housing, one turned skin from the opening's edge round to the back */
  const skin = turned([[R, FRONT - 0.95], [R, FRONT - 0.64], [2.78, FRONT - 0.38], [2.68, FRONT - 0.17], [2.52, FRONT - 0.03], [2.34, FRONT + 0.02], [2.16, FRONT - 0.02], [2.04, FRONT - 0.12], [1.98, FRONT - 0.3], [1.96, FRONT - 0.62]], 128);
  const drum = turned([[0, BACK], [0.8, BACK], [1.5, -3.18], [2.1, -2.85], [2.5, -2.2], [R - 0.12, -1.2], [R - 0.05, 0], [R - 0.05, FRONT - 1.02], [R - 0.02, FRONT - 0.97]], 96);
  for (const geo of [skin, drum]) {
    geo.rotateX(Math.PI / 2);
    // Turned about y; laid down so its axis runs front to back.
    const m = add(g, geo, M.shell, 0, CY, 0);
    m.material = M.shell;
  }

  /* the base: a tapering block under the drum, then the drawer's own front below the seam */
  const base = add(g, plate(baseShape(SEAM, 3.42), 3.75, 0.1), M.shell, 0, 0, -1.1);
  base.name = "base";
  const under = add(g, plate(baseShape(0, SEAM - 0.02), 2.55, 0.14), M.shell, 0, 0, -1.2);
  under.name = "under";

  /* the opening's lower lip */
  const lip = new THREE.Shape(), lr = 2.1, ly = -1.16;
  const a0 = Math.asin(ly / lr);
  lip.absarc(0, 0, lr, Math.PI - a0, TAU + a0, false);
  lip.quadraticCurveTo(0, ly - 0.42, -Math.cos(a0) * lr, ly);
  const lipMesh = add(g, plate(lip, 0.3, 0.08, 48), M.shell, 0, CY, FRONT - 0.42);
  lipMesh.scale.z = 1;
  // The seam round it, a hair of shadow.
  const seam = add(g, new THREE.TorusGeometry(2.115, 0.012, 6, 72, Math.PI * 0.98), M.rubber, 0, CY, FRONT - 0.075);
  seam.rotation.z = Math.PI * 1.01;

  /* the screen in the rim */
  const face = drawn(256, 128, () => undefined);
  own.push(face);
  const paint = (s: LitterState | null) => {
    const c = (face.image as HTMLCanvasElement).getContext("2d");
    if (!c) return;
    c.fillStyle = "#050607";
    c.fillRect(0, 0, 256, 128);
    if (s?.online) {
      const tone = s.alert ? "#ffb14a" : s.cycling ? "#6fc3ff" : "#46e07a";
      c.fillStyle = tone;
      c.beginPath();
      c.roundRect(24, 30, 13, 68, 6);
      c.fill();
      c.strokeStyle = tone;
      c.lineWidth = 7;
      c.beginPath();
      if (s.cycling) c.arc(98, 64, 21, 0.4, 5.4);
      else c.arc(98, 64, 21, 0, TAU);
      c.stroke();
      c.fillStyle = "#e9eef0";
      c.fillRect(138, 50, 78, 9);
      c.fillStyle = "#7c8488";
      c.fillRect(138, 71, 52, 6);
    }
    face.needsUpdate = true;
  };
  const screen = new THREE.Group();
  add(screen, plate(roundRect(1.08, 0.52, 0.12), 0.16, 0.05), M.gloss, 0, 0, 0);
  const glassMat = new THREE.MeshBasicMaterial({ map: face });
  own.push(glassMat);
  add(screen, new THREE.PlaneGeometry(0.84, 0.38), glassMat, 0.02, 0, 0.165);
  screen.position.set(0, CY + 2.42, FRONT - 0.13);
  screen.rotation.x = -0.12;
  g.add(screen);
  // Sensors under the opening's top edge.
  for (const [x, r] of [[-0.5, 0.05], [-0.3, 0.06], [0, 0.1], [0.3, 0.06], [0.52, 0.05]] as const) {
    const s = add(g, new THREE.SphereGeometry(r, 16, 10), M.gloss, x, CY + Math.sqrt(1.97 ** 2 - x * x) - 0.05, FRONT - 0.42);
    s.scale.y = 0.5;
  }

  /* the camera under the rim */
  const camera = add(g, plate(roundRect(0.94, 0.32, 0.1), 0.24, 0.04), M.gloss, 0, 1.8, 2.56);
  camera.rotation.x = 0.06;
  add(g, new THREE.TorusGeometry(0.1, 0.018, 8, 28), M.rubber, 0, 1.81, 2.805);
  add(g, new THREE.SphereGeometry(0.07, 18, 12), M.gloss, 0, 1.81, 2.78);

  /* inside: the globe that turns, with its sieve and its ridge */
  const globe = new THREE.Group();
  globe.position.set(0, CY, -0.15);
  g.add(globe);
  const bowl = new THREE.SphereGeometry(2.62, 56, 36, 0, TAU, 0, Math.PI * 0.76).rotateX(-Math.PI / 2);
  add(globe, bowl, M.inside).castShadow = false;
  // The collar between the globe and the opening.
  const collar = turned([[1.72, -0.9], [1.88, -0.5], [2.0, 0]], 64).rotateX(Math.PI / 2);
  add(g, collar, M.inside, 0, CY, FRONT - 0.55).castShadow = false;
  const mesh = drawn(256, 256, (c) => {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, 256, 256);
    c.fillStyle = "#000";
    for (let j = 0; j < 13; j++)
      for (let i = 0; i < 13; i++) {
        c.save();
        c.translate(i * 21 + (j % 2 ? 10 : 0), j * 20);
        c.rotate(Math.PI / 4);
        c.fillRect(-6.5, -6.5, 13, 13);
        c.restore();
      }
  }, false);
  const sieveMat = new THREE.MeshStandardMaterial({ color: 0x3a3b3f, roughness: 0.62, side: THREE.DoubleSide, alphaMap: mesh, alphaTest: 0.5 });
  own.push(mesh, sieveMat);
  // The sieve: a slice standing off the globe's left side.
  const sieve = add(globe, new THREE.SphereGeometry(2.3, 24, 18, -0.55, 1.05, Math.PI * 0.26, 1.15), sieveMat);
  sieve.rotation.set(0.1, 0.1, -0.1);
  const wedge = add(globe, new THREE.SphereGeometry(2.36, 24, 12, -0.62, 1.2, Math.PI * 0.6, 0.55), M.inside);
  wedge.rotation.set(0.1, 0.1, -0.1);
  // The ridge up the back.
  const ridge = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -2.2, 0.9), new THREE.Vector3(0, -1.75, -0.6), new THREE.Vector3(0, -0.6, -1.9), new THREE.Vector3(0.05, 0.9, -2.2), new THREE.Vector3(0.1, 2.0, -1.4)]);
  const rib = add(globe, new THREE.TubeGeometry(ridge, 40, 0.42, 14), M.inside);
  rib.scale.x = 1.15;

  /* the litter: a flat bed at the bottom of the globe, which never turns with it */
  const bed = new THREE.Group();
  bed.position.set(0, CY, -0.15);
  g.add(bed);
  const sand = new THREE.CircleGeometry(1, 72, 0, TAU).rotateX(-Math.PI / 2);
  const uv = sand.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 5);
  const litter = add(bed, sand, M.litter);
  litter.castShadow = false;

  /* the drawer: its front with the step and the pull, and the box behind it */
  const drawer = new THREE.Group();
  g.add(drawer);
  const fz = 1.34;
  add(drawer, plate(baseShape(0, SEAM - 0.02), 1.42, 0.16), M.shell, 0, 0, fz);
  // The step juts out over the pull.
  const stepBody = add(drawer, loft([{ pts: rr(3.3, 0.9, 0.3), y: 0 }, { pts: rr(3.44, 1.05, 0.34), y: 0.1 }, { pts: rr(3.46, 1.07, 0.34), y: 0.42 }, { pts: rr(3.36, 0.97, 0.3), y: 0.5 }], { bottom: true, top: true }), M.shell, 0, 0.98, fz + 1.36);
  stepBody.name = "step";
  add(drawer, loft([{ pts: rr(3.14, 0.8, 0.26), y: 0 }, { pts: rr(3.14, 0.8, 0.26), y: 0.05 }], { top: true }), M.rubber, 0, 1.47, fz + 1.38);
  for (let i = 0; i < 9; i++) add(drawer, new THREE.CapsuleGeometry(0.022, 2.8 - Math.abs(i - 4) * 0.02, 3, 6).rotateZ(Math.PI / 2), M.rubber, 0, 1.525, fz + 1.06 + i * 0.08);
  add(drawer, plate(roundRect(3.1, 0.34, 0.12), 0.05, 0.02), M.rubber, 0, 1.24, fz + 1.88);
  add(drawer, plate(roundRect(1.26, 0.28, 0.08), 0.08, 0.02), M.gloss, 0, 0.68, fz + 1.38);
  // The box, open at the top, a thin wall round it.
  const bin = loft([{ pts: rr(3.2, 3.5, 0.3), y: 0.25 }, { pts: rr(3.5, 3.7, 0.34), y: 1.5, crease: true }, { pts: rr(3.36, 3.56, 0.3), y: 1.5, crease: true }, { pts: rr(3.06, 3.36, 0.26), y: 0.32 }], { bottom: true, top: true });
  add(drawer, bin, M.inside, 0, 0, fz - 1.72);
  const waste = add(drawer, loft([{ pts: rr(3.04, 3.34, 0.26), y: 0 }, { pts: rr(3.28, 3.5, 0.28), y: 1 }], { top: true }), M.litter, 0, 0.33, fz - 1.72);
  waste.castShadow = false;
  add(g, plate(roundRect(3.7, 1.42, 0.12, 0, 0.88), 0.02, 0), M.rubber, 0, 0, 1.36);

  // Feet.
  for (const x of [-1, 1]) add(g, new THREE.CylinderGeometry(0.24, 0.24, 0.08, 20), M.rubber, x * 1.4, 0.02, 1.6);

  const out = new Ease(0, 4.2), level = new Ease(0, 3), fill = new Ease(0.6, 3), turn = new Ease(0, 2.2);
  let s: LitterState = { drawer: null, litter: null, cycling: false, online: false, alert: false }, opened = false;
  paint(null);
  return {
    group: g,
    size: [5.64, 7.59, 6.92],
    set(n) {
      if (n.online !== s.online || n.cycling !== s.cycling || n.alert !== s.alert) paint(n);
      s = n;
    },
    open: (on) => void (opened = on),
    step(dt, _t, still) {
      drawer.position.z = out.to(opened ? 2.2 : 0, dt, still);
      const w = level.to(s.drawer === null ? 0 : clamp(s.drawer / 100, 0, 1), dt, still);
      waste.visible = w > 0.004;
      waste.scale.y = Math.max(0.01, w * 1.12);
      // The litter's surface: from a scrape at the bottom to the line it is filled to.
      const f = fill.to(s.litter === null ? 0.6 : clamp(s.litter / 100, 0, 1), dt, still);
      const y = -2.42 + f * 0.86, r = Math.sqrt(Math.max(0.05, 2.6 ** 2 - y * y));
      litter.position.y = y;
      litter.scale.set(r, 1, r);
      // Turning only while it cycles, and it eases to a stop the right way up.
      const want = s.cycling ? 1 : 0;
      const k = turn.to(want, dt, still);
      if (still) globe.rotation.z = 0;
      else if (s.cycling || k > 0.02) globe.rotation.z -= dt * 0.55 * Math.max(k, 0.2);
      else if (globe.rotation.z) {
        const near = Math.round(globe.rotation.z / TAU) * TAU;
        globe.rotation.z += (near - globe.rotation.z) * (1 - Math.exp(-1.6 * dt));
        if (Math.abs(near - globe.rotation.z) < 0.004) globe.rotation.z = 0;
      }
      return s.cycling || globe.rotation.z !== 0 || Math.abs(drawer.position.z - (opened ? 2.2 : 0)) > 0.002 || Math.abs(w - (s.drawer ?? 0) / 100) > 0.002;
    },
    dispose() {
      freeShapes(g);
      own.forEach((o) => o.dispose());
    },
  };
}
