import { Mesh, type BufferGeometry, type Material, type Object3D } from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Everything under `root` that never moves, joined into one mesh for each material (#1375): the frame of the house is
 * a hundred and some shapes, and each one drawn alone is a call a frame, again in the mirror and again in the shadows.
 * A shape is left as it is when it is drawn many at a time, answers a touch, or has children or a `userData.own`.
 */
export function bakeStill(root: Object3D, keep: <T extends { dispose: () => void }>(x: T) => T, skip: (o: Object3D) => boolean): void {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const sets = new Map<string, Mesh[]>();
  const walk = (o: Object3D) => {
    if (o !== root && (skip(o) || o.userData.own)) return;
    // Only a plain mesh: an instanced one, a mirror or anything that hooks its own drawing keeps itself.
    if (o.type === "Mesh" && !("isInstancedMesh" in o) && !("isReflector" in o) && !o.children.length) {
      const m = o as Mesh;
      const attrs = Object.keys(m.geometry.attributes).sort().join();
      const key = [(m.material as Material).uuid, m.castShadow, m.receiveShadow, m.renderOrder, !!m.geometry.index, attrs].join("|");
      sets.set(key, [...(sets.get(key) ?? []), m]);
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  for (const set of sets.values()) {
    if (set.length < 2) continue;
    const parts: BufferGeometry[] = set.map((m) => m.geometry.clone().applyMatrix4(inv.clone().multiply(m.matrixWorld)));
    const all = mergeGeometries(parts);
    for (const p of parts) p.dispose();
    if (!all) continue;
    const one = new Mesh(keep(all), set[0]!.material);
    one.castShadow = set[0]!.castShadow;
    one.receiveShadow = set[0]!.receiveShadow;
    one.renderOrder = set[0]!.renderOrder;
    root.add(one);
    for (const m of set) m.removeFromParent();
  }
}
