import * as THREE from "three";
import type { HavenPlan, PlanRoom } from "./data.ts";
import { live } from "./finish.ts";
import type { GymGeo } from "./gymKit.ts";
import { gymRoom } from "./gymFill.ts";
import { PACKAGE_ROOM } from "./packageRoomId.ts";

/**
 * The building's package room on the 3D house (#1353, Nikita: "near the gym", "its own standalone thing"): a small
 * place of its own beside the Gym, with Kiosk A's lockers along the back, Kiosk B's shorter bank round the corner, and the
 * little package room with its shelves (the page's own scene is packageScene.ts). It is in no stored plan, so the drawing
 * adds it, and only where the plan has a detached Gym to stand by. While packages wait its lamp is up, that many lockers stand open and as many parcels sit out.
 */

export { PACKAGE_ROOM };
const W = 380;
const D = 260;
const GAP = 110;

/** The plan as the house draws it, with the package room beside the Gym: left of it if that fits, else to its right. */
export function withPackageRoom(plan: HavenPlan): HavenPlan {
  const gym = gymRoom(plan);
  if (!gym?.detached || plan.rooms.some((r) => r.id === PACKAGE_ROOM)) return plan;
  const x0 = Math.min(...gym.parts.map(([x]) => x)), x1 = Math.max(...gym.parts.map(([x, , w]) => x + w)), y1 = Math.max(...gym.parts.map(([, y, , h]) => y + h));
  const y = Math.max(0, y1 - D);
  const free = (x: number) => x >= 0 && !plan.rooms.some((r) => r.parts.some(([px, py, pw, ph]) => x < px + pw + 20 && x + W + 20 > px && y < py + ph + 20 && y + D + 20 > py));
  const x = free(x0 - GAP - W) ? x0 - GAP - W : x1 + GAP;
  if (!free(x)) return plan;
  const room: PlanRoom = { id: PACKAGE_ROOM, name: "Packages", parts: [[x, y, W, D]], floor: "wood", tab: "packages", vacuum: null, detached: true };
  return { ...plan, w: Math.max(plan.w, x + W), rooms: [...plan.rooms, room], doors: [...plan.doors, [x + W / 2 - 45, y + D, x + W / 2 + 45, y + D]] };
}

export interface PackageBlock {
  group: THREE.Group;
  /** How many wait, and how light the day is (0 to 1). */
  set(waiting: number, day: number): void;
  dispose(): void;
}

/** The room's inside, its middle at the origin: A along the back, B on the right wall, the package room at the left. */
export function packageBlock(G: GymGeo, w: number, d: number, tall: number): PackageBlock {
  const m = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const mats = {
    door: m({ color: 0x8a8783, roughness: 0.6, emissive: 0x3a3937, emissiveIntensity: 0.35 }),
    frame: m({ color: 0x1b1c1e, roughness: 0.7 }),
    wall: m({ color: 0x4a4c51, roughness: 0.85, transparent: true, opacity: 0.8 }),
    steel: m({ color: 0xa4a7a9, roughness: 0.45, metalness: 0.5 }),
    screen: m({ color: 0xe9eef2, roughness: 0.4, emissive: 0xcfe0ec, emissiveIntensity: 0.8 }),
    glow: m({ color: 0xffffff, roughness: 0.8, emissive: 0xfff0d6, emissiveIntensity: 0.9 }),
    card: m({ color: 0xc79c68, roughness: 0.85 }),
    label: m({ color: 0xfbfaf5, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.2 }),
  };
  const g = new THREE.Group();
  const deep = 0.28, high = tall * 0.76, room = 1.05;
  const open: { shut: THREE.Object3D; lit: THREE.Object3D[] }[] = [];
  /** A bank of lockers with its back to z = 0, facing +z, from x = 0 rightward. */
  const bank = (cols: number, cw: number, screen: number, can: readonly number[]) => {
    const b = new THREE.Group(), wide = cols * cw;
    G.b(b, mats.frame, wide, high, deep, wide / 2, high / 2, deep / 2);
    const cuts = [[0.4, 0.22, 0.38], [0.26, 0.44, 0.3], [0.34, 0.34, 0.32]];
    for (let c = 0; c < cols; c++) {
      let y = 0.05;
      const x = cw * (c + 0.5);
      cuts[c % 3]!.forEach((f, r) => {
        const h = f * (high - 0.06), mid = y + h / 2;
        y += h;
        const door = G.b(b, mats.door, cw - 0.012, h - 0.012, 0.02, x, mid, deep + 0.01);
        if (c === screen && r === 1) return void G.b(b, mats.screen, cw * 0.62, 0.14, 0.02, x, mid, deep + 0.02);
        G.b(b, mats.frame, 0.018, 0.06, 0.012, x - cw / 2 + 0.035, mid, deep + 0.026);
        if (r !== 2 || !can.includes(c)) return;
        live(door);
        open.push({ shut: door, lit: [G.b(b, mats.glow, cw - 0.02, h - 0.02, 0.01, x, mid, deep + 0.004), G.b(b, mats.door, 0.02, h - 0.012, cw - 0.03, x + cw / 2 - 0.01, mid, deep + cw / 2)].map(live) });
      });
    }
    g.add(b);
    return b;
  };
  const left = -w / 2 + 0.06, back = -d / 2 + 0.05;
  bank(7, 0.29, 3, [1, 5]).position.set(left + room + 0.12, 0, back);
  const b = bank(5, 0.29, 2, [0, 3]);
  b.position.set(w / 2 - 0.05, 0, back + deep + 0.22);
  b.rotation.y = -Math.PI / 2;

  // The package room: a wall of its own with the doorway in it, shelves and parcels inside.
  const far = d / 2 - 0.62;
  G.b(g, mats.wall, 0.05, tall * 0.9, far - back, left + room, tall * 0.45, (far + back) / 2);
  G.b(g, mats.wall, room * 0.28, tall * 0.9, 0.05, left + room * 0.86, tall * 0.45, far);
  const parcel = (x: number, y: number, z: number, pw: number, ph: number, turn: number, his: boolean) => {
    const p = new THREE.Group();
    G.b(p, mats.card, pw, ph, 0.2, 0, ph / 2, 0);
    if (his) {
      G.b(p, mats.label, pw * 0.6, ph * 0.6, 0.004, 0, ph / 2, 0.102);
      G.b(p, mats.label, pw * 0.5, 0.004, 0.12, 0, ph + 0.002, 0);
    }
    p.position.set(x, y, z);
    p.rotation.y = turn;
    g.add(p);
    return p;
  };
  for (const y of [0.3, 0.68]) G.b(g, mats.steel, room - 0.12, 0.02, 0.3, left + room / 2, y, back + 0.17);
  for (const [x, y, z, pw, ph, t] of [[0.2, 0.31, 0.17, 0.24, 0.2, 0.1], [0.52, 0.31, 0.17, 0.3, 0.26, -0.06], [0.83, 0.31, 0.17, 0.2, 0.16, 0.12], [0.24, 0.69, 0.17, 0.3, 0.18, -0.08], [0.62, 0.69, 0.17, 0.22, 0.26, 0.1], [0.86, 0.69, 0.17, 0.2, 0.14, 0], [0.2, 0, 0.55, 0.28, 0.3, 0.2], [0.2, 0.3, 0.55, 0.2, 0.14, -0.2]] as const) parcel(left + x, y, back + z, pw, ph, t, false);
  // His own, out on the floor before the lockers.
  const parcels = ([[-0.25, 0.34, 0.26], [0.22, 0.42, 0.34], [0.68, 0.3, 0.2], [0.26, 0.26, 0.16]] as const).map(([x, pw, ph], i) => parcel(x, i === 3 ? 0.34 : 0, d * 0.2, pw, ph, [0.16, -0.1, 0.22, 0.3][i]!, true)).map(live);
  const lamp = new THREE.PointLight(0xfff4e4, 1, 4.6, 1.4);
  lamp.position.set(0, tall * 0.94, 0.3);
  g.add(lamp);
  const set = (n: number, day: number) => {
    open.forEach((s, i) => {
      s.shut.visible = i >= n;
      for (const o of s.lit) o.visible = i < n;
    });
    parcels.forEach((p, i) => (p.visible = i < n));
    lamp.intensity = (n ? 3.4 : 1.4) * (1 - 0.6 * day);
  };
  set(0, 0);
  return { group: g, set, dispose: () => Object.values(mats).forEach((x) => x.dispose()) };
}
