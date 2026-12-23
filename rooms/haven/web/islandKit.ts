import * as THREE from "three";
import type { GymGeo } from "./gymKit.ts";
import type { HomeMats } from "./homeKit.ts";
import type { RigSpot } from "./islandPlan.ts";

/**
 * The interactive island in the 3D house (#1367), after Nikita's own drawing of it: the projector hung upside down under
 * one straight white arm (no brace, his correction), a mirror at the arm's end that turns its picture down onto the
 * countertop, and under it the Kinect on its own small bracket, which does have the triangle. Kept small: he found the
 * drawing's too big. Nothing lies on the countertop here (Nikita, 2026-12-23): the picture lives on the Island page.
 *
 * Built with the wall at its back (local +Z) and the room in front (-Z). The rig joins the house's other still pieces.
 */

export interface IslandRig {
  group: THREE.Group;
  /** The island, for a tap on it. */
  box: THREE.Box3;
}

const ARM_Y = 1.335, MIRROR = new THREE.Vector3(0, 1.235, -0.55), KINECT = new THREE.Vector3(0, 0.985, -0.45);

/** `s`: plan units to a world unit; `at`: a plan point in the world; `top`: how high the countertop's top is. */
export function islandRig(G: GymGeo, M: HomeMats, spot: RigSpot, at: (x: number, y: number) => [number, number], s: number, top: number): IslandRig {
  const g = new THREE.Group();
  const [x, z] = at(spot.x, spot.y);
  g.position.set(x, 0, z);
  g.rotation.y = Math.atan2(-spot.out[0], -spot.out[1]);
  /** A square bar between two points out from the wall (z, y). */
  const bar = (mat: THREE.Material, wide: number, thick: number, z0: number, y0: number, z1: number, y1: number, bx = 0) => {
    const o = G.b(g, mat, wide, thick, Math.hypot(z1 - z0, y1 - y0), bx, (y0 + y1) / 2, (z0 + z1) / 2);
    o.rotation.x = -Math.atan2(y1 - y0, z1 - z0);
    return o;
  };
  // The projector's plate and its one straight arm.
  G.b(g, M.white, 0.075, 0.1, 0.014, 0, ARM_Y - 0.012, -0.007);
  bar(M.white, 0.026, 0.024, 0, ARM_Y, -0.58, ARM_Y);
  G.c(g, M.white, 0.013, 0.05, 0, ARM_Y - 0.03, -0.29);
  G.b(g, M.white, 0.1, 0.008, 0.09, 0, ARM_Y - 0.052, -0.29);
  // The projector: a low white box, its lens ring in front, its grille on the side.
  const py = ARM_Y - 0.098;
  G.b(g, M.white, 0.225, 0.08, 0.2, 0, py, -0.29);
  G.b(g, M.grey, 0.227, 0.034, 0.085, 0, py, -0.27);
  G.c(g, M.black, 0.034, 0.02, 0, py, -0.395, "z");
  G.c(g, M.screen, 0.024, 0.024, 0, py, -0.396, "z");
  // The mirror's bracket off the arm's end, and the mirror tilted between its sides.
  G.b(g, M.white, 0.12, 0.01, 0.026, 0, ARM_Y - 0.016, MIRROR.z);
  for (const k of [-1, 1]) G.b(g, M.white, 0.008, 0.115, 0.024, k * 0.059, ARM_Y - 0.072, MIRROR.z);
  const mid = new THREE.Vector3(0, top, -spot.reach / s);
  const face = mid.clone().sub(MIRROR).normalize().add(new THREE.Vector3(0, 0, 1)).normalize();
  const plate = new THREE.Group();
  plate.position.copy(MIRROR);
  plate.lookAt(MIRROR.clone().add(face));
  G.b(plate, M.white, 0.108, 0.108, 0.01, 0, 0, -0.006);
  G.b(plate, M.mirror, 0.094, 0.094, 0.003, 0, 0, 0.0005);
  g.add(plate);
  // The Kinect's bracket: a plate, an arm and the brace that makes its triangle.
  const ky = KINECT.y - 0.03;
  G.b(g, M.white, 0.06, 0.17, 0.012, 0, ky + 0.045, -0.006);
  bar(M.white, 0.022, 0.018, 0, ky, KINECT.z, ky);
  bar(M.white, 0.016, 0.015, -0.01, ky + 0.115, KINECT.z * 0.78, ky + 0.004);
  const eye = new THREE.Group();
  eye.position.copy(KINECT);
  eye.lookAt(mid);
  G.b(eye, M.black, 0.19, 0.044, 0.045, 0, 0, 0);
  G.b(eye, M.dark, 0.182, 0.034, 0.003, 0, 0, 0.0235);
  G.c(eye, M.screen, 0.011, 0.004, -0.045, 0, 0.0255, "z");
  G.b(g, M.white, 0.05, 0.012, 0.03, 0, KINECT.y - 0.026, KINECT.z);
  g.add(eye);

  const [ix, iz] = at(spot.island.x + spot.island.w / 2, spot.island.y + spot.island.h / 2);
  g.updateMatrixWorld(true);
  const half = new THREE.Vector3(spot.island.w / s / 2 + 0.04, 0, spot.island.h / s / 2 + 0.04);
  const box = new THREE.Box3(new THREE.Vector3(ix - half.x, top - 0.08, iz - half.z), new THREE.Vector3(ix + half.x, top + 0.03, iz + half.z));
  return { group: g, box };
}
