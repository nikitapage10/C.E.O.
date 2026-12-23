import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Traveller } from "./islandStand.ts";

/**
 * The pieces on the island (#1367): three travellers of the Tide as painted miniatures: a dark coat with a
 * silver hem, a pale hood, and what each carries bright, over a round base. The paint is in the shape's own colours. One figure is one shape, `size` tall, standing on the table at its own middle.
 */

/** The paint, linear. */
const COAT = [0.05, 0.058, 0.078], HEM = [0.62, 0.66, 0.73], HOOD = [0.3, 0.33, 0.39], BRIGHT = [0.95, 0.97, 1], BASE = [0.11, 0.12, 0.145];

export function traveller(kind: Traveller, size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, paint: number[] | ((x: number, y: number) => number[]) = COAT) => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    flat.deleteAttribute("uv");
    const at = flat.attributes.position!, col = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) col.set(typeof paint === "function" ? paint(at.getX(i), at.getY(i)) : paint, i * 3);
    flat.setAttribute("color", new THREE.BufferAttribute(col, 3));
    flat.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    parts.push(flat);
  };
  const turn = (pts: [number, number][], n: number) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  const n = 40;
  put(turn([[0, 0], [0.25, 0], [0.255, 0.02], [0.235, 0.055], [0, 0.055]], n), 0, 0, 0, 0, 0, 0, (_, y) => (y > 0.01 && y < 0.04 ? HEM : BASE));
  // The coat: a turned body with its folds pressed in, leaning a little into its walk.
  const coat = turn([[0.19, 0.055], [0.189, 0.082], [0.189, 0.084], [0.185, 0.12], [0.15, 0.3], [0.115, 0.46], [0.105, 0.54], [0.135, 0.63], [0.125, 0.69], [0.055, 0.74], [0, 0.745]], n);
  const p = coat.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), low = Math.max(0, 1 - (y - 0.05) / 0.5);
    const fold = 1 + low * (0.11 * Math.sin(a * 7 + y * 5) + 0.05 * Math.sin(a * 13));
    // Wider across the shoulders than it is deep, its tail blown back.
    p.setXYZ(i, x * fold * 1.12, y, z * fold * 0.86 + low * low * (z > 0 ? 0.09 : 0.015) - y * 0.05);
  }
  coat.computeVertexNormals();
  put(coat, 0, 0, 0, 0, 0, 0, (_, y) => (y < 0.083 ? HEM : COAT));
  // The hood, its peak back, the face a hollow in it.
  const hood = new THREE.SphereGeometry(0.093, 28, 20);
  const h = hood.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < h.count; i++) {
    const x = h.getX(i), y = h.getY(i), z = h.getZ(i);
    const face = z < -0.03 && y < 0.055 ? Math.max(0, 1 - Math.hypot(x / 0.055, (y + 0.012) / 0.068)) : 0;
    h.setXYZ(i, x * 0.92, y * 1.12, z + face * 0.075 + (y > 0.04 ? (y - 0.04) * 0.75 : 0));
  }
  hood.computeVertexNormals();
  put(hood, 0, 0.815, -0.045, 0, 0, 0, HOOD);
  const limb = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, paint = COAT) => {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    put(new THREE.CapsuleGeometry(r, d.length(), 3, 12), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, e.x, e.y, e.z, paint);
  };
  if (kind === "staff") {
    limb(0.14, 0.64, -0.03, 0.2, 0.52, -0.12, 0.032);
    limb(0.21, 0.06, -0.14, 0.2, 1.0, -0.12, 0.011, BRIGHT);
    put(new THREE.TorusGeometry(0.042, 0.009, 8, 24), 0.2, 1.05, -0.12, 0, 0, 0, BRIGHT);
    put(new THREE.OctahedronGeometry(0.02), 0.2, 1.05, -0.12, 0, 0, 0, BRIGHT);
    limb(-0.14, 0.64, -0.03, -0.12, 0.48, -0.12, 0.032, HOOD);
  } else if (kind === "bow") {
    limb(-0.13, 0.65, -0.04, -0.25, 0.63, -0.17, 0.03);
    limb(0.13, 0.65, -0.04, 0.12, 0.61, -0.16, 0.03);
    put(new THREE.TorusGeometry(0.25, 0.011, 8, 30, Math.PI * 0.86), -0.12, 0.63, -0.17, 0, 0, Math.PI * 0.57, BRIGHT);
    limb(-0.27, 0.63, -0.18, 0.12, 0.61, -0.17, 0.006, BRIGHT);
    limb(0.06, 0.52, 0.1, -0.05, 0.8, 0.12, 0.032, HOOD);
  } else {
    limb(0.14, 0.64, -0.03, 0.21, 0.47, -0.09, 0.034);
    put(new THREE.BoxGeometry(0.03, 0.42, 0.009), 0.265, 0.27, -0.16, -0.22, 0, 0.2, BRIGHT);
    put(new THREE.BoxGeometry(0.1, 0.016, 0.026), 0.222, 0.475, -0.112, -0.22, 0, 0.2, HEM);
    limb(-0.14, 0.64, -0.03, -0.16, 0.5, -0.14, 0.034);
    put(new THREE.CylinderGeometry(0.115, 0.115, 0.02, 28), -0.17, 0.5, -0.18, Math.PI / 2 - 0.12, 0, 0.1, HOOD);
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((x) => x.dispose());
  g.scale(size, size, size);
  return g;
}
