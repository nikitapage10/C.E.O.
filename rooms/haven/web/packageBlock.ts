import * as THREE from "three";
import type { HavenPlan, PlanRoom } from "./data.ts";
import type { GymGeo } from "./gymKit.ts";
import { gymRoom } from "./gymFill.ts";
import { PACKAGE_ROOM } from "./packageRoomId.ts";

/**
 * The building's package room on the 3D house (#1353, Nikita: "near the gym, as its own standalone thing"): a small
 * green mailroom of its own beside the Gym. It is in no stored plan, so the drawing adds it, and only where the plan has
 * a detached Gym to stand by. While packages wait its lamp is up, that many lockers stand open and as many parcels sit out.
 */

export { PACKAGE_ROOM };
const W = 300;
const D = 200;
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
  const room: PlanRoom = { id: PACKAGE_ROOM, name: "Packages", parts: [[x, y, W, D]], floor: "tile", tab: "packages", vacuum: null, detached: true };
  return { ...plan, w: Math.max(plan.w, x + W), rooms: [...plan.rooms, room], doors: [...plan.doors, [x + W / 2 - 45, y + D, x + W / 2 + 45, y + D]] };
}

export interface PackageBlock {
  group: THREE.Group;
  /** How many wait, and how light the day is (0 to 1). */
  set(waiting: number, day: number): void;
  dispose(): void;
}

/** The mailroom's inside, its middle at the origin: lockers along the back wall, parcels on the bench before them. */
export function packageBlock(G: GymGeo, w: number, d: number, tall: number): PackageBlock {
  const m = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  const mats = {
    green: m({ color: 0x23705a, roughness: 0.45, metalness: 0.2, emissive: 0x0f3a2d, emissiveIntensity: 0.6 }),
    frame: m({ color: 0x123c30, roughness: 0.6 }),
    brass: m({ color: 0xe0b055, roughness: 0.3, metalness: 0.8, emissive: 0x6b4512, emissiveIntensity: 0.5 }),
    glow: m({ color: 0xffe2b0, roughness: 0.8, emissive: 0xffbe74, emissiveIntensity: 1.1 }),
    card: m({ color: 0xc79c68, roughness: 0.85 }),
    label: m({ color: 0xfbfaf5, roughness: 0.6, emissive: 0xffffff, emissiveIntensity: 0.2 }),
  };
  const g = new THREE.Group();
  const back = -d / 2 + 0.05, deep = 0.3, high = tall * 0.8, wide = w - 0.16;
  G.b(g, mats.frame, wide, high, deep, 0, high / 2, back + deep / 2);
  G.b(g, mats.brass, wide, 0.02, deep + 0.03, 0, high + 0.01, back + deep / 2);
  const cols = 8, cw = wide / cols, face = back + deep;
  const spots: { shut: THREE.Object3D[]; open: THREE.Object3D[] }[] = [];
  const cuts = [[0.42, 0.2, 0.38], [0.24, 0.46, 0.3], [0.34, 0.34, 0.32]];
  for (let c = 0; c < cols; c++) {
    let y = 0.04;
    const x = -wide / 2 + cw * (c + 0.5);
    cuts[c % 3]!.forEach((f, r) => {
      const h = f * (high - 0.06), mid = y + h / 2;
      const door = G.b(g, mats.green, cw - 0.02, h - 0.02, 0.025, x, mid, face + 0.012);
      const knob = G.b(g, mats.brass, 0.02, 0.02, 0.02, x + cw / 2 - 0.05, mid, face + 0.03);
      // The upper doors by the middle are the ones that can stand open: they show over the parcels.
      if (r === 2 && c % 2 === 1) {
        const lit = G.b(g, mats.glow, cw - 0.03, h - 0.03, 0.01, x, mid, face + 0.004);
        const leaf = G.b(g, mats.green, 0.025, h - 0.02, cw - 0.04, x - cw / 2 + 0.012, mid, face + cw / 2);
        spots.push({ shut: [door, knob], open: [lit, leaf] });
      }
      y += h;
    });
  }
  // A bench down the room for the ones too big for a locker.
  G.b(g, mats.frame, w * 0.62, 0.03, 0.34, 0, 0.26, d * 0.14);
  for (const s of [-1, 1]) G.b(g, mats.brass, 0.03, 0.25, 0.3, s * w * 0.28, 0.125, d * 0.14);
  const parcels = [[-0.62, 0.34, 0.26], [0.02, 0.44, 0.34], [0.62, 0.3, 0.2], [0.08, 0.26, 0.18]].map(([x, pw, ph], i) => {
    const p = new THREE.Group(), y = i === 3 ? 0.275 + 0.34 : 0.275;
    G.b(p, mats.card, pw!, ph!, 0.26, 0, ph! / 2, 0);
    G.b(p, mats.label, pw! * 0.5, 0.004, 0.15, 0, ph! + 0.002, 0);
    G.b(p, mats.label, pw! * 0.6, ph! * 0.6, 0.004, 0, ph! / 2, 0.132);
    p.position.set(x! * (w / 3), y, d * 0.14);
    p.rotation.y = [0.16, -0.1, 0.22, 0.3][i]!;
    g.add(p);
    return p;
  });
  const lamp = new THREE.PointLight(0xffd9a0, 1, 4, 1.4);
  lamp.position.set(0, tall * 0.92, 0.2);
  g.add(lamp);
  const set = (n: number, day: number) => {
    spots.forEach((s, i) => {
      const on = i < n;
      for (const o of s.shut) o.visible = !on;
      for (const o of s.open) o.visible = on;
    });
    parcels.forEach((p, i) => (p.visible = i < n));
    lamp.intensity = (n ? 3.4 : 1.2) * (1 - 0.6 * day);
  };
  set(0, 0);
  return { group: g, set, dispose: () => Object.values(mats).forEach((x) => x.dispose()) };
}
