import * as THREE from "three";

/**
 * What every plant in the 3D is made of (#1352): leaves bent out of a sheet, their pictures drawn in code, and one
 * instanced mesh per species. Used by the cabinet (plantScene.ts) and by the plants who aren't here (plantLost.ts).
 */

export type Ctx = CanvasRenderingContext2D;
export interface LeafShape {
  w: (t: number) => number;
  lobe: number;
  fold: number;
  curl: number;
  wave?: number;
}

export const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export const lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
let seed = 7;
/** Every scene starts its rolls from the same place, so a plant looks the same each time. */
export const reseed = () => void (seed = 7);
export const rnd = (a = 0, b = 1) => ((seed = (seed * 16807) % 2147483647), a + ((seed - 1) / 2147483646) * (b - a));

/* ── pictures drawn in code ── */
export function picture(w: number, h: number, draw: (x: Ctx, w: number, h: number) => void, srgb = true) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/* A leaf's picture: x runs edge to edge, the tip is at the top, the midrib runs up the middle. */
export const veins = (x: Ctx, w: number, h: number, n: number, tone: string, width: number, rise: number) => {
  x.strokeStyle = tone; x.lineCap = "round";
  for (let i = 0; i < n; i++) {
    const y = h * (0.96 - (i / n) * 0.86);
    for (const s of [-1, 1]) {
      x.lineWidth = width * (1 - (i / n) * 0.5);
      x.beginPath(); x.moveTo(w / 2, y);
      x.quadraticCurveTo(w / 2 + s * w * 0.28, y - h * rise * 0.45, w / 2 + s * w * 0.52, y - h * rise); x.stroke();
    }
  }
  x.lineWidth = width * 2; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 0); x.stroke();
};
/* ── a leaf's body: a sheet with an outline, a fold along the midrib and a curl ── */
export function leafGeo({ w, lobe, fold, curl, wave = 0 }: LeafShape, nu = 10, nv = 16) {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv), p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i) * 2, t = p.getY(i) + 0.5, half = Math.max(0.001, w(t)), a = Math.abs(s);
    const y = t - lobe * Math.pow(a, 1.3) * Math.pow(1 - t, 3) * 1.6;
    const z = a * half * fold - curl * t * t + wave * Math.sin(t * 24 + s * 2.4) * a * a;
    p.setXYZ(i, s * half, y, z);
  }
  g.computeVertexNormals();
  return g;
}

/* ── its material: it sways in the shader, and `droop` hangs it ── */
export const leafMaker = (wind: { value: number }) => (map: THREE.Texture, opt: THREE.MeshStandardMaterialParameters = {}) => {
  const m = new THREE.MeshStandardMaterial({ map, side: THREE.DoubleSide, roughness: 0.46, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.1, ...opt });
  const droop = { value: 0 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = wind; s.uniforms.uDroop = droop;
    s.vertexShader = "uniform float uTime, uDroop;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
      float ph = instanceMatrix[3].x * 13.0 + instanceMatrix[3].y * 7.0 + instanceMatrix[3].z * 11.0;
      float reach = transformed.y * transformed.y;
      transformed.z -= reach * (uDroop * 0.95 + 0.035 * sin(uTime * 1.25 + ph));
      transformed.y *= 1.0 - uDroop * 0.22;
      transformed.x *= 1.0 - uDroop * 0.24;
      transformed.x += reach * 0.022 * sin(uTime * 0.9 + ph * 1.7);`);
  };
  m.userData.droop = droop;
  return m;
};

/** Leaves of one kind, gathered and then drawn as one mesh. */
export class Leaves {
  private list: Array<[THREE.Matrix4, number | string]> = [];
  /* A leaf from `at`, its tip toward `dir`, its face toward `face`. */
  put(at: THREE.Vector3, dir: THREE.Vector3, face: THREE.Vector3, size: number, tint: number | string = 1) {
    const y = dir.clone().normalize(), z = face.clone().addScaledVector(y, -face.dot(y)).normalize(), x = y.clone().cross(z);
    const m = new THREE.Matrix4().makeBasis(x, y, z);
    m.scale(V(size, size, size)); m.setPosition(at);
    this.list.push([m, tint]);
  }
  build(parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material) {
    const im = new THREE.InstancedMesh(geo, mat, this.list.length), c = new THREE.Color();
    this.list.forEach(([m, t], i) => { im.setMatrixAt(i, m); im.setColorAt(i, typeof t === "number" ? c.setScalar(t) : c.set(t)); });
    im.castShadow = im.receiveShadow = true; im.frustumCulled = false;
    parent.add(im);
    return im;
  }
}
