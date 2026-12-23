import * as THREE from "three";
import { add, biscuit, dice, Ease, freeShapes, inset, loft, plate, roundRect, rr, turned, type Machine, type Mats, type XZ } from "./kit.ts";

/**
 * Petlibro's Granary, the dry feeder: a tall rounded tower 19 cm across and 38 high, a slot of a window in the hopper,
 * a glossy waist with its touch panel, a mouth over a steel bowl. Petlibro only says whether the food is low, never how
 * much is left, so the window is either full or down to its last fifth. Opened, the hopper turns to glass.
 */
export interface GranaryState {
  low: boolean;
  online: boolean;
  /** Something was served today, so there is food in the bowl. */
  served: boolean;
}

const W = 1.9;
const D = 1.9;
const C = 0.9;
const at = (y: number, by = 0, crease = false): { pts: XZ[]; y: number; crease: boolean } => ({ pts: inset(W, D, C, by), y, crease });
/** The hopper's window. */
const WIN = { y: 2.42, h: 1.02, w: 0.17 };

export function granary(M: Mats): Machine<GranaryState> & { feed(): void } {
  const g = new THREE.Group();
  const roll = dice(5);
  const nib = biscuit(0.085);
  const kibble = (n: number) => {
    const m = new THREE.InstancedMesh(nib, M.kibble, n);
    m.receiveShadow = true;
    const tone = new THREE.Color();
    for (let i = 0; i < n; i++) m.setColorAt(i, tone.setHSL(0.07 + roll(0, 0.02), 0.52, roll(0.14, 0.27)));
    m.frustumCulled = false;
    return m;
  };
  const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, k = 1) => m.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(roll(0, 6), roll(0, 6), roll(0, 6))), new THREE.Vector3(k, k, k)));

  /* foot */
  add(g, loft([at(0, 0.05), at(0.04, 0.01), at(0.08), at(1.12), at(1.2, 0.03), at(1.24, 0.09)], { top: true }), M.shell);
  add(g, loft([at(0.0, 0.03), at(0.05, 0.0)], { bottom: true }), M.rubber);
  // The mouth the food falls out of.
  add(g, plate(roundRect(0.86, 0.36, 0.08), 0.06, 0.03), M.satin, 0, 0.9, D / 2 - 0.04);
  add(g, plate(roundRect(0.72, 0.25, 0.05), 0.02, 0), M.rubber, 0, 0.89, D / 2 + 0.022);

  /* waist: narrower, glossy, its panel leaning back */
  add(g, loft([at(1.22, 0.12), at(1.32, 0.17), at(1.46, 0.17), at(1.56, 0.12)]), M.gloss);
  add(g, loft([at(1.235, 0.03), at(1.33, 0.14)]), M.gloss);
  const icon = M.lamp(0xdfe8ee, 0.9), dim = M.lamp(0x4a5258);
  const lamps = [-0.3, -0.1, 0.1, 0.3].map((x, i) => {
    const m = add(g, new THREE.CircleGeometry(i === 0 ? 0.032 : 0.02, 18), icon, x, 1.285, D / 2 - 0.075);
    m.rotation.x = -0.85;
    m.castShadow = false;
    return m;
  });

  /* hopper and lid */
  const hopperMat = M.shell.clone();
  const hopper = add(g, loft([at(1.54, 0.09), at(1.57, 0.02), at(1.62), at(3.4), at(3.44, 0.015)]), hopperMat);
  add(g, loft([at(3.45, 0.02), at(3.47, 0.0), at(3.56, 0.0), at(3.64, 0.03), at(3.71, 0.1), at(3.76, 0.22), at(3.78, 0.4)], { top: true }), M.shell);
  add(g, turned([[0.84, 3.3], [0.84, 3.6]], 40), M.rubber);
  // The slot, its food behind it, and the glass.
  const slot = new THREE.Group();
  slot.position.set(0, WIN.y, D / 2);
  g.add(slot);
  add(slot, plate(roundRect(WIN.w + 0.07, WIN.h + 0.07, 0.115), 0.03, 0.012), M.satin, 0, 0, -0.012);
  add(slot, plate(roundRect(WIN.w, WIN.h, 0.084), 0.012, 0), M.rubber, 0, 0, 0.012);
  const seen = kibble(46);
  for (let i = 0; i < 46; i++) put(seen, i, roll(-0.05, 0.05), -WIN.h / 2 + 0.06 + (i / 46) * (WIN.h - 0.1), 0.002, 0.62);
  slot.add(seen);
  const pane = add(slot, plate(roundRect(WIN.w, WIN.h, 0.084), 0.02, 0.008), M.clear, 0, 0, 0.045);
  pane.renderOrder = 3;

  /* what the hopper holds, seen when it opens */
  const store = kibble(700);
  for (let i = 0; i < 700; i++) {
    const a = roll(0, 6.283), r = Math.sqrt(roll()) * 0.78;
    put(store, i, Math.cos(a) * r, 1.68 + (i / 700) * 1.6, Math.sin(a) * r, 1.25);
  }
  g.add(store);
  store.visible = false;

  /* the bowl and its holder */
  const bowl = new THREE.Group();
  bowl.position.set(0, 0, D / 2 + 0.86);
  g.add(bowl);
  add(bowl, turned([[0.84, 0], [0.92, 0.03], [0.95, 0.1], [0.95, 0.5], [0.93, 0.55], [0.88, 0.56], [0.86, 0.52]], 80), M.shell);
  add(bowl, turned([[0.89, 0.555], [0.87, 0.575], [0.84, 0.57], [0.8, 0.44], [0.68, 0.24], [0.5, 0.15], [0, 0.14]], 80), M.steel);
  add(g, loft([{ pts: rr(1.2, 0.5, 0.1), y: 0 }, { pts: rr(1.2, 0.5, 0.1), y: 0.44 }, { pts: rr(1.14, 0.46, 0.1), y: 0.47 }], { top: true }), M.shell, 0, 0, D / 2 + 0.06);
  const meal = kibble(110);
  for (let i = 0; i < 110; i++) {
    const a = roll(0, 6.283), r = Math.sqrt(roll()) * 0.58;
    put(meal, i, Math.cos(a) * r, 0.2 + (1 - r / 0.6) * roll(0.02, 0.17) + r * 0.05, Math.sin(a) * r);
  }
  bowl.add(meal);

  /* the fall of a portion */
  const N = 26, drop = kibble(N), born = Array.from({ length: N }, () => roll(0, 1.5)), side = Array.from({ length: N }, () => roll(-0.24, 0.24));
  drop.visible = false;
  g.add(drop);
  let fallen = Infinity;

  let s: GranaryState = { low: false, online: false, served: false }, opened = false;
  const level = new Ease(1, 3), glass = new Ease(0, 5);
  return {
    group: g,
    size: [1.9, 3.78, 3.7],
    set(n) {
      s = n;
      for (const l of lamps) l.material = n.online ? icon : dim;
      meal.visible = n.served;
    },
    open: (on) => void (opened = on),
    feed: () => void (fallen = 0),
    step(dt, _t, still) {
      const want = s.low ? 0.2 : 1, l = level.to(want, dt, still);
      seen.count = Math.round(46 * l);
      const o = glass.to(opened ? 1 : 0, dt, still), on = o > 0.01;
      if (hopperMat.transparent !== on) {
        hopperMat.transparent = on;
        hopperMat.depthWrite = !on;
        hopperMat.needsUpdate = true;
        hopper.castShadow = !on;
      }
      hopperMat.opacity = 1 - o * 0.78;
      store.visible = on;
      store.count = Math.round(700 * l);
      if (fallen < 4) {
        fallen += dt;
        drop.visible = !still;
        for (let i = 0; i < N; i++) {
          const u = fallen - born[i]!;
          const y = u < 0 ? 0.9 : Math.max(0.26, 0.9 - 4.2 * u * u), z = D / 2 + (u < 0 ? -0.2 : Math.min(1, u / 0.36) * 0.7);
          put(drop, i, side[i]!, y, z);
        }
        drop.instanceMatrix.needsUpdate = true;
        if (fallen > 0.7) meal.visible = true;
        if (fallen >= 3) drop.visible = false;
      }
      return fallen < 4 || Math.abs(l - want) > 0.004 || Math.abs(o - (opened ? 1 : 0)) > 0.004;
    },
    dispose() {
      freeShapes(g);
      nib.dispose();
      hopperMat.dispose();
    },
  };
}
