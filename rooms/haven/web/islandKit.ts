import * as THREE from "three";
import { live } from "./finish.ts";
import type { GymGeo } from "./gymKit.ts";
import type { HomeMats } from "./homeKit.ts";
import type { RigSpot } from "./islandPlan.ts";
import { STAND, traveller } from "./islandPieces.ts";
import { chart, tableMaterial } from "./tideTable.ts";

/**
 * The interactive island in the 3D house (#1367), after Nikita's own drawing of it: the projector hung upside down under
 * one straight white arm (no brace, his correction), a mirror at the arm's end that turns its picture down onto the
 * countertop, and under it the Kinect on its own small bracket, which does have the triangle. Kept small: he found the
 * drawing's too big. The picture is the Tide's chart (tideTable.ts), pale by day, as a projector's is.
 *
 * Built with the wall at its back (local +Z) and the room in front (-Z). The rig joins the house's other still pieces;
 * the picture and its beam are two draws, and no light of its own.
 */

export interface IslandRig {
  group: THREE.Group;
  /** The island, for a tap on it. */
  box: THREE.Box3;
  /** Whether the picture is on. */
  show(on: boolean): void;
  step(t: number, day: number): void;
  dispose(): void;
}

const ARM_Y = 1.335, MIRROR = new THREE.Vector3(0, 1.235, -0.55), KINECT = new THREE.Vector3(0, 0.985, -0.45);

/** `s`: plan units to a world unit; `at`: a plan point in the world; `top`: how high the countertop's top is. */
export function islandRig(renderer: THREE.WebGLRenderer, G: GymGeo, M: HomeMats, spot: RigSpot, at: (x: number, y: number) => [number, number], s: number, top: number, rich: boolean): IslandRig {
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

  // The picture, a hand's width in from the countertop's edges.
  const across = spot.out[0] === 0 ? spot.island.w : spot.island.h, deep = spot.out[0] === 0 ? spot.island.h : spot.island.w;
  const W = across / s + 0.02, D = deep / s + 0.02, aspect = W / D;
  // The island's own middle, along the wall from the rig's.
  const [ix, iz] = at(spot.island.x + spot.island.w / 2, spot.island.y + spot.island.h / 2);
  const c = Math.cos(g.rotation.y), n = Math.sin(g.rotation.y);
  const off = (ix - x) * c - (iz - z) * n;
  const picture = chart(renderer, aspect, rich ? 512 : 256);
  const mat = tableMaterial(picture.texture, aspect, null);
  const geo = new THREE.PlaneGeometry(W, D);
  const lit = live(new THREE.Mesh(geo, mat));
  lit.rotation.x = -Math.PI / 2;
  lit.position.set(off, top + 0.003, -spot.reach / s);
  lit.renderOrder = 3;
  g.add(lit);
  STAND.forEach((p, i) => mat.uniforms.pieces.value[i]!.set(p.u, p.v, 0.075));
  // The pieces standing on it.
  const men = STAND.map((p) => {
    const shape = traveller(p.kind, 0.075, false), m = new THREE.Mesh(shape, M.grey);
    m.position.set(off + (p.u - 0.5) * W, top + 0.003, -spot.reach / s + (0.5 - p.v) * D);
    m.rotation.y = p.face;
    // Its shape has no texture coordinates, and the house's joiner wants them.
    shape.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(shape.attributes.position!.count * 2), 2));
    g.add(m);
    return shape;
  });

  // The beam, mirror to countertop: four faint sheets of light that thin out as they fall.
  const r = 0.04, z0 = -spot.reach / s;
  const a = [[-r, r * 0.7], [r, r * 0.7], [r, -r * 0.7], [-r, -r * 0.7]].map(([bx, by]) => new THREE.Vector3(MIRROR.x + bx!, MIRROR.y + by! * 0.7, MIRROR.z + by! * 0.5));
  const b = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([bx, bz]) => new THREE.Vector3(off + (bx! * W) / 2, top + 0.004, z0 + (bz! * D) / 2));
  const pos: number[] = [], far: number[] = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    for (const [v, k] of [[a[i]!, 0], [b[i]!, 1], [b[j]!, 1], [a[i]!, 0], [b[j]!, 1], [a[j]!, 0]] as const) {
      pos.push(v.x, v.y, v.z);
      far.push(k);
    }
  }
  const beamGeo = new THREE.BufferGeometry();
  beamGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  beamGeo.setAttribute("far", new THREE.Float32BufferAttribute(far, 1));
  const beamMat = new THREE.ShaderMaterial({
    uniforms: { dim: { value: 1 } },
    vertexShader: "attribute float far; varying float f; void main(){ f = far; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: "varying float f; uniform float dim; void main(){ gl_FragColor = vec4(vec3(.8, .88, 1.) * dim * (.012 + .1 * pow(1. - f, 2.2)), 1.); }",
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    forceSinglePass: true,
  });
  const beam = live(new THREE.Mesh(beamGeo, beamMat));
  beam.renderOrder = 7;
  g.add(beam);

  g.updateMatrixWorld(true);
  const half = new THREE.Vector3(spot.island.w / s / 2 + 0.04, 0, spot.island.h / s / 2 + 0.04);
  const box = new THREE.Box3(new THREE.Vector3(ix - half.x, top - 0.08, iz - half.z), new THREE.Vector3(ix + half.x, top + 0.03, iz + half.z));
  return {
    group: g,
    box,
    show(on) {
      lit.visible = beam.visible = on;
    },
    step(t, day) {
      mat.uniforms.t.value = t;
      mat.uniforms.dim.value = 1.25 - 0.45 * day;
      beamMat.uniforms.dim!.value = 1 - 0.85 * day;
    },
    dispose() {
      picture.dispose();
      mat.dispose();
      geo.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      men.forEach((m) => m.dispose());
    },
  };
}
