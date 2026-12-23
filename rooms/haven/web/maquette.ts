import * as THREE from "three";
import type { HavenPlan } from "./data.ts";
import { mergeStill } from "./finish.ts";
import { GymGeo, gymMats } from "./gymKit.ts";
import { disposeHomeMats, HOME_MODELS, homeMats, homeModel } from "./homeKit.ts";
import { nearestOn } from "./house.ts";
import { backing } from "./placed.ts";
import { KIND_STYLE, ON_TOP, RISE } from "./style.ts";
import { FACES_TABLE, headOf, SEAT_MODELS, seatMats, seatModel } from "./seatKit.ts";

/** The house's plan units to its world unit; the models are drawn in those. */
const HU = 100;
/** Low things on the floor or things over it: nothing here to stand in the picture. */
const FLAT = new Set(["rug", "mat", "art", "island-light"]);

/** Whether a piece of furniture is stood in the casting at all. */
export const cast = (kind: HavenPlan["items"][number]["k"]) => (SEAT_MODELS.has(kind) || HOME_MODELS.has(kind)) && !FLAT.has(kind);

/**
 * The home's real furniture (the same models the 3D house has, in the same places) cast in bronze, the way an architect's
 * model shows it: three patinas, dark, middle and pale, by how light each part really is. `scale`: this floor's units to a plan unit; nothing stands taller than `tall`.
 */
export function maquette(plan: HavenPlan, at: (x: number, y: number) => [number, number], scale: number, tall: number, tones: readonly [THREE.Material, THREE.Material, THREE.Material]): { group: THREE.Group; dispose(): void } {
  const gm = gymMats(), G = new GymGeo(gm), M = homeMats(), S = seatMats(), all = new THREE.Group(), drop: (() => void)[] = [], k = HU * scale;
  for (const it of plan.items) {
    const seat = SEAT_MODELS.has(it.k);
    if (!cast(it.k)) continue;
    const st = KIND_STYLE[it.k];
    const [x0, y0, x1, y1] = it.round ? [it.x - it.w / 2, it.y - it.w / 2, it.x + it.w / 2, it.y + it.w / 2] : [it.x, it.y, it.x + it.w, it.y + it.h];
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    if (!plan.rooms.some((r) => !r.detached && r.parts.some(([x, y, w, h]) => cx >= x && cx <= x + w && cy >= y && cy <= y + h))) continue;
    let { rot, along, into } = backing(plan, x0, y0, x1, y1);
    const head = it.k === "bed" ? headOf(it, plan.items) : null;
    if (head !== null) [rot, along, into] = Math.abs(Math.sin(head)) > 0.5 ? [head, it.h, it.w] : [head, it.w, it.h];
    const m = seat ? seatModel(G, M, S, it.k, along / HU, into / HU, st.height / HU, st.lift / HU) : homeModel(G, M, it.k, along / HU, into / HU, st.height / HU, st.lift / HU);
    if (!m) continue;
    if (m.userData.dispose) drop.push(m.userData.dispose as () => void);
    const to: readonly string[] | undefined = it.k === "accent" ? ["ctable"] : FACES_TABLE[it.k];
    const face = to ? nearestOn(plan.items.filter((t) => to.includes(t.k)), cx, cy, it.k === "accent") : null;
    m.rotation.y = face ? Math.atan2(cx - face[0], cy - face[1]) : rot;
    // What stands on another piece keeps its height: pressed down, the TV sank into its stand.
    // An inch of the plan is RISE of its units long, and the models are drawn a unit to the inch upward.
    const high = new THREE.Box3().setFromObject(m).max.y * k * RISE, [px, pz] = at(cx, cy);
    m.scale.set(k, k * RISE * (ON_TOP.has(it.k) ? 1 : Math.min(1, tall / Math.max(0.01, high))), k);
    m.position.set(px, 0, pz);
    // Glows, glass and pictures say nothing in a casting.
    m.traverse((o) => {
      const one = o as THREE.Mesh, was = one.material as THREE.Material | undefined;
      if (!one.isMesh || !was) return void (o.type.includes("Light") && (o.visible = false));
      if (was.transparent || was.type === "MeshBasicMaterial") one.visible = false;
      else {
        const c = (was as THREE.MeshStandardMaterial).color, l = was === M.leaf ? 0.1 : c ? c.r * 0.3 + c.g * 0.59 + c.b * 0.11 : 0.1;
        one.material = tones[l < 0.035 ? 0 : l < 0.3 ? 1 : 2];
      }
    });
    all.add(m);
  }
  const gone: THREE.Object3D[] = [];
  all.traverse((o) => void (!o.visible && gone.push(o)));
  gone.forEach((o) => o.removeFromParent());
  const { group } = mergeStill(all);
  group.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return {
    group,
    dispose() {
      group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
      drop.forEach((f) => f());
      G.dispose();
      disposeHomeMats(M);
      Object.values(S).forEach((x) => x.dispose());
      Object.values(gm).forEach((x) => (x as THREE.Material).dispose?.());
    },
  };
}
