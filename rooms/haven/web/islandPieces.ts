import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * The pieces on the island (#1367): three travellers of the Tide as printed miniatures, one plain material each, a
 * hooded coat over a round base. One figure is one shape, `size` tall, standing on the table at its own middle.
 */

export type Traveller = "staff" | "bow" | "blade";
export const TRAVELLERS: readonly Traveller[] = ["staff", "bow", "blade"];

export function traveller(kind: Traveller, size: number, fine = true): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const put = (g: THREE.BufferGeometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const flat = g.index ? g.toNonIndexed() : g;
    if (flat !== g) g.dispose();
    flat.deleteAttribute("uv");
    flat.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    parts.push(flat);
  };
  const turn = (pts: [number, number][], n: number) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  const n = fine ? 40 : 12;
  put(turn([[0, 0], [0.25, 0], [0.255, 0.02], [0.235, 0.055], [0, 0.055]], n));
  // The coat: a turned body with its folds pressed in, leaning a little into its walk.
  const coat = turn([[0.19, 0.055], [0.185, 0.12], [0.15, 0.3], [0.115, 0.46], [0.105, 0.54], [0.135, 0.63], [0.125, 0.69], [0.055, 0.74], [0, 0.745]], n);
  const p = coat.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), low = Math.max(0, 1 - (y - 0.05) / 0.5);
    const fold = 1 + low * (0.11 * Math.sin(a * 7 + y * 5) + 0.05 * Math.sin(a * 13));
    // Wider across the shoulders than it is deep, its tail blown back.
    p.setXYZ(i, x * fold * 1.12, y, z * fold * 0.86 + low * low * (z > 0 ? 0.09 : 0.015) - y * 0.05);
  }
  coat.computeVertexNormals();
  put(coat);
  // The hood, its peak back, the face a hollow in it.
  const hood = new THREE.SphereGeometry(0.093, fine ? 28 : 10, fine ? 20 : 8);
  const h = hood.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < h.count; i++) {
    const x = h.getX(i), y = h.getY(i), z = h.getZ(i);
    const face = z < -0.03 && y < 0.055 ? Math.max(0, 1 - Math.hypot(x / 0.055, (y + 0.012) / 0.068)) : 0;
    h.setXYZ(i, x * 0.92, y * 1.12, z + face * 0.075 + (y > 0.04 ? (y - 0.04) * 0.75 : 0));
  }
  hood.computeVertexNormals();
  put(hood, 0, 0.815, -0.045);
  const limb = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number) => {
    const a = new THREE.Vector3(x0, y0, z0), b = new THREE.Vector3(x1, y1, z1), d = b.clone().sub(a);
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    put(new THREE.CapsuleGeometry(r, d.length(), 3, fine ? 12 : 6), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, e.x, e.y, e.z);
  };
  if (kind === "staff") {
    limb(0.14, 0.64, -0.03, 0.2, 0.52, -0.12, 0.032);
    limb(0.21, 0.06, -0.14, 0.2, 1.0, -0.12, 0.011);
    put(new THREE.TorusGeometry(0.042, 0.009, 8, fine ? 24 : 10), 0.2, 1.05, -0.12);
    put(new THREE.OctahedronGeometry(0.02), 0.2, 1.05, -0.12);
    limb(-0.14, 0.64, -0.03, -0.12, 0.48, -0.12, 0.032);
  } else if (kind === "bow") {
    limb(-0.13, 0.65, -0.04, -0.25, 0.63, -0.17, 0.03);
    limb(0.13, 0.65, -0.04, 0.12, 0.61, -0.16, 0.03);
    put(new THREE.TorusGeometry(0.25, 0.011, 8, fine ? 30 : 12, Math.PI * 0.86), -0.12, 0.63, -0.17, 0, 0, Math.PI * 0.57);
    limb(-0.27, 0.63, -0.18, 0.12, 0.61, -0.17, 0.006);
    limb(0.06, 0.52, 0.1, -0.05, 0.8, 0.12, 0.032);
  } else {
    limb(0.14, 0.64, -0.03, 0.21, 0.47, -0.09, 0.034);
    put(new THREE.BoxGeometry(0.03, 0.42, 0.009), 0.265, 0.27, -0.16, -0.22, 0, 0.2);
    put(new THREE.BoxGeometry(0.1, 0.016, 0.026), 0.222, 0.475, -0.112, -0.22, 0, 0.2);
    limb(-0.14, 0.64, -0.03, -0.16, 0.5, -0.14, 0.034);
    put(new THREE.CylinderGeometry(0.115, 0.115, 0.02, fine ? 28 : 12), -0.17, 0.5, -0.18, Math.PI / 2 - 0.12, 0, 0.1);
  }
  const g = mergeGeometries(parts)!;
  parts.forEach((x) => x.dispose());
  g.scale(size, size, size);
  return g;
}

/** Where they stand when nobody has moved them: along the table, up it (0 to 1), and which way they face. */
export const STAND: readonly { kind: Traveller; u: number; v: number; face: number }[] = [
  { kind: "blade", u: 0.27, v: 0.36, face: -0.5 },
  { kind: "bow", u: 0.37, v: 0.6, face: -1.1 },
  { kind: "staff", u: 0.6, v: 0.7, face: 0.7 },
];
