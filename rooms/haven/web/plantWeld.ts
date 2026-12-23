import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** What a mesh, a group or its paint looked like at one moment of the play. */
const look = (o: THREE.Object3D) => {
  const p = o.position, r = o.quaternion, s = o.scale;
  return [p.x, p.y, p.z, r.x, r.y, r.z, r.w, s.x, s.y, s.z, o.visible ? 1 : 0];
};
const shape = (g: THREE.BufferGeometry) => Object.values(g.attributes).reduce((n, a) => n + ((a as THREE.BufferAttribute).version ?? 0), g.drawRange.start * 7 + (Number.isFinite(g.drawRange.count) ? g.drawRange.count + 1 : 0));
const paint = (m: THREE.Material) => { const s = m as THREE.MeshStandardMaterial; return `${s.color?.getHex()}|${s.emissive?.getHex()}|${s.emissiveIntensity}|${s.opacity}|${s.roughness}`; };

/** Runs a play through its moments and names everything that moved, hid, bent or changed colour on the way. */
export function movers(root: THREE.Object3D, play: Iterable<() => void>): Set<unknown> {
  const all: THREE.Object3D[] = [], first: number[][] = [], shapes = new Map<THREE.BufferGeometry, number>(), paints = new Map<THREE.Material, string>(), out = new Set<unknown>();
  root.traverse((o) => { all.push(o); });
  let begun = false;
  for (const moment of play) {
    moment();
    all.forEach((o, i) => {
      const m = o as THREE.Mesh, now = out.has(o) ? null : look(o);
      if (!begun) first.push(now!);
      else if (now && now.some((v, k) => Math.abs(v - first[i]![k]!) > 1e-6)) out.add(o);
      if (!m.isMesh) return;
      const v = shape(m.geometry);
      if (!shapes.has(m.geometry)) shapes.set(m.geometry, v);
      else if (shapes.get(m.geometry) !== v) out.add(m.geometry);
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        const c = paint(mat);
        if (!paints.has(mat)) paints.set(mat, c);
        else if (paints.get(mat) !== c) out.add(mat);
      }
    });
    begun = true;
  }
  return out;
}

/** Plain paint: nothing on it but a colour, so two pots of it can share one brush. */
const plain = (m: THREE.Material): m is THREE.MeshStandardMaterial => {
  const s = m as THREE.MeshStandardMaterial;
  return m.type === "MeshStandardMaterial" && !s.map && !s.normalMap && !s.roughnessMap && !s.emissiveMap && !s.bumpMap && !s.alphaMap && !s.transparent && !s.vertexColors && !Object.keys(m.userData).length && !Object.hasOwn(m, "onBeforeCompile");
};
const brush = (s: THREE.MeshStandardMaterial) => [s.roughness, s.metalness, s.side, s.flatShading, s.emissive.getHex(), s.emissive.getHex() ? s.emissiveIntensity : 0, s.envMap?.uuid, s.envMapIntensity, s.alphaTest].join();

/**
 * Joins everything under `root` that never moves against its neighbours (#1352). A toy or a crown is built of dozens of
 * small pieces, and a phone pays for each of them twice a frame, once for the light and once for the shadow. Each moving
 * part becomes one piece per kind of paint, and the picture stays the same. `moved` comes from `movers`; add to it
 * whatever is moved from outside the play.
 */
export function weld(root: THREE.Object3D, moved: ReadonlySet<unknown>): void {
  const heaps = new Map<string, { frame: THREE.Object3D; mixed: boolean; of: THREE.Mesh[] }>();
  const walk = (o: THREE.Object3D, frame: THREE.Object3D) => {
    if (o !== root && moved.has(o)) frame = o;
    else if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m.material instanceof THREE.ShaderMaterial) && o !== frame && !(m as THREE.InstancedMesh).isInstancedMesh && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Array.isArray(m.material) && !m.children.length && !m.customDepthMaterial && !moved.has(m.geometry) && m.geometry.drawRange.count === Infinity) {
      const mat = m.material, mixed = plain(mat) && !moved.has(mat);
      const key = [frame.uuid, mixed ? brush(mat) : `${mat.uuid}|${Object.keys(m.geometry.attributes).sort().join()}`, m.castShadow, m.receiveShadow, m.renderOrder, m.frustumCulled].join("|");
      const heap = heaps.get(key) ?? { frame, mixed, of: [] };
      heap.of.push(m);
      heaps.set(key, heap);
    }
    for (const c of o.children) walk(c, frame);
  };
  walk(root, root);
  for (const { frame, mixed, of } of heaps.values()) {
    if (of.length < 2) continue;
    const at = new THREE.Matrix4(), first = of[0]!;
    const parts = of.map((m) => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(), n = g.attributes.position!.count;
      // Up to the frame by hand: a part that is off stage may be shrunk to nothing just now.
      at.identity();
      for (let o: THREE.Object3D = m; o !== frame; o = o.parent!) { o.updateMatrix(); at.premultiply(o.matrix); }
      g.applyMatrix4(at);
      // A mirrored piece is wound the other way round.
      if (at.determinant() < 0) for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) for (let i = 0, w = a.itemSize, l = a.array; i < n; i += 3) for (let k = 0; k < w; k++) { const v = l[(i + 1) * w + k]!; l[(i + 1) * w + k] = l[(i + 2) * w + k]!; l[(i + 2) * w + k] = v; }
      if (mixed) {
        for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
        const c = (m.material as THREE.MeshStandardMaterial).color, rgb = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
        g.setAttribute("color", new THREE.BufferAttribute(rgb, 3));
      }
      g.morphAttributes = {};
      return g;
    });
    const g = mergeGeometries(parts);
    if (!g) continue;
    let mat = first.material as THREE.MeshStandardMaterial;
    if (mixed) {
      mat = mat.clone();
      mat.color.set(0xffffff);
      mat.vertexColors = true;
    }
    const one = new THREE.Mesh(g, mat);
    Object.assign(one, { castShadow: first.castShadow, receiveShadow: first.receiveShadow, renderOrder: first.renderOrder, frustumCulled: first.frustumCulled });
    for (const m of of) m.removeFromParent();
    frame.add(one);
  }
}
