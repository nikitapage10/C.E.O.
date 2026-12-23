import * as THREE from "three";

/**
 * What the Haven's machines are built from: lofted plastic shells, turned parts, and a photographer's studio to light
 * them. A unit is 10 cm and every machine stands on y = 0 with its front toward +z, at its real size
 * (docs/HOME-DEVICES.md, "The machines in 3D"). Shapes were taken from the makers' photos; no logo is drawn.
 */

export type XZ = readonly [number, number];
export const TAU = Math.PI * 2;
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;

/** A rounded rectangle's outline (w along x, d along z), `n` points to a corner. `rb` rounds the two back corners apart. */
export function rr(w: number, d: number, r: number, rb = r, n = 14): XZ[] {
  const out: XZ[] = [];
  const corner = (cx: number, cz: number, rad: number, from: number) => {
    for (let i = 0; i <= n; i++) {
      const a = from + (i / n) * (Math.PI / 2);
      out.push([cx + Math.cos(a) * rad, cz + Math.sin(a) * rad]);
    }
  };
  corner(w / 2 - r, d / 2 - r, r, 0);
  corner(-w / 2 + r, d / 2 - r, r, Math.PI / 2);
  corner(-w / 2 + rb, -d / 2 + rb, rb, Math.PI);
  corner(w / 2 - rb, -d / 2 + rb, rb, Math.PI * 1.5);
  return out;
}

export interface Ring {
  pts: readonly XZ[];
  /** A height for the whole ring, or one worked out from each point (a sloping lid). */
  y: number | ((x: number, z: number) => number);
  /** A hard edge here: the shading breaks across it. */
  crease?: boolean;
}

/** A skin through rings with the same number of points, bottom to top, closed at either end when asked. */
export function loft(rings: readonly Ring[], cap: { bottom?: boolean; top?: boolean } = {}): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const put = (r: Ring) => {
    const at = pos.length / 3;
    for (const [x, z] of r.pts) pos.push(x, typeof r.y === "number" ? r.y : r.y(x, z), z);
    return at;
  };
  let prev = -1;
  rings.forEach((r, k) => {
    const at = put(r), n = r.pts.length;
    if (prev >= 0)
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        idx.push(prev + i, at + i, prev + j, prev + j, at + i, at + j);
      }
    prev = r.crease && k < rings.length - 1 ? put(r) : at;
  });
  const close = (r: Ring, up: boolean) => {
    const n = r.pts.length, at = put(r), mid = pos.length / 3;
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < n; i++) {
      x += pos[(at + i) * 3]! / n;
      y += pos[(at + i) * 3 + 1]! / n;
      z += pos[(at + i) * 3 + 2]! / n;
    }
    pos.push(x, y, z);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (up) idx.push(at + i, mid, at + j);
      else idx.push(at + j, mid, at + i);
    }
  };
  if (cap.bottom) close(rings[0]!, false);
  if (cap.top) close(rings[rings.length - 1]!, true);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Outline points pushed in (or out) toward the middle by a real distance. */
export const inset = (w: number, d: number, r: number, by: number, rb = r): XZ[] => rr(w - by * 2, d - by * 2, Math.max(0.02, r - by), Math.max(0.02, rb - by));

/** A turned part from [radius, y] points; a repeated point makes a hard edge. */
export const turned = (pts: readonly (readonly [number, number])[], seg = 72): THREE.LatheGeometry => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(0, x), y)), seg);

/** A soft-edged plate cut from a drawn shape, `t` thick along +z. */
export function plate(shape: THREE.Shape, t: number, bevel = 0.03, seg = 24): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, t - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 4, curveSegments: seg }).translate(0, 0, bevel);
}

export function roundRect(w: number, h: number, r: number, x = 0, y = 0): THREE.Shape {
  const s = new THREE.Shape(), a = x - w / 2, b = y - h / 2;
  s.moveTo(a + r, b);
  s.lineTo(a + w - r, b).quadraticCurveTo(a + w, b, a + w, b + r);
  s.lineTo(a + w, b + h - r).quadraticCurveTo(a + w, b + h, a + w - r, b + h);
  s.lineTo(a + r, b + h).quadraticCurveTo(a, b + h, a, b + h - r);
  s.lineTo(a, b + r).quadraticCurveTo(a, b, a + r, b);
  return s;
}

/** A canvas picture as a texture. */
export function drawn(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d");
  if (c) draw(c);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A fixed run of made-up numbers, so a pile of kibble is the same pile every time. */
export function dice(seed = 7): (a?: number, b?: number) => number {
  let s = seed;
  return (a = 0, b = 1) => ((s = (s * 16807) % 2147483647), a + ((s - 1) / 2147483646) * (b - a));
}

/* ── what they are made of ── */

export interface Mats {
  /** Matte black shell, its satin and piano-black parts, and the dark inside of things. */
  shell: THREE.MeshPhysicalMaterial;
  satin: THREE.MeshPhysicalMaterial;
  gloss: THREE.MeshPhysicalMaterial;
  rubber: THREE.MeshStandardMaterial;
  inside: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  cream: THREE.MeshPhysicalMaterial;
  bronze: THREE.MeshStandardMaterial;
  clear: THREE.MeshPhysicalMaterial;
  water: THREE.MeshPhysicalMaterial;
  kibble: THREE.MeshStandardMaterial;
  wet: THREE.MeshPhysicalMaterial;
  litter: THREE.MeshStandardMaterial;
  /** Lamps on the machines, each its own so one can go dark. */
  lamp(color: number, k?: number): THREE.MeshBasicMaterial;
  /** Reflects `env` at its own strength, whatever the scene round it does. */
  reflect(env: THREE.Texture, k: number): void;
  dispose(): void;
}

/** `white`: the same plastics in white, for a machine that is (the vacuum and its dock). */
export function makeMats(white = false): Mats {
  const kept: (THREE.Material | THREE.Texture)[] = [];
  const keep = <T extends THREE.Material | THREE.Texture>(m: T): T => (kept.push(m), m);
  const phys = (o: THREE.MeshPhysicalMaterialParameters) => keep(new THREE.MeshPhysicalMaterial(o));
  const std = (o: THREE.MeshStandardMaterialParameters) => keep(new THREE.MeshStandardMaterial(o));
  const sand = keep(
    drawn(256, 256, (c) => {
      const r = dice(11);
      c.fillStyle = "#b9ac97";
      c.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 9000; i++) {
        const v = r(0.62, 1.12);
        c.fillStyle = `rgb(${190 * v},${178 * v},${156 * v})`;
        c.fillRect(r(0, 256), r(0, 256), r(1, 2.6), r(1, 2.6));
      }
    }),
  );
  sand.wrapS = sand.wrapT = THREE.RepeatWrapping;
  return {
    shell: phys({ color: white ? 0xefeeeb : 0x303236, roughness: 0.46, clearcoat: 0.18, clearcoatRoughness: 0.55 }),
    satin: phys({ color: white ? 0xd9d8d5 : 0x222427, roughness: 0.34, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
    gloss: phys({ color: white ? 0xf4f3f1 : 0x121315, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.04 }),
    rubber: std({ color: white ? 0x2b2c2f : 0x141517, roughness: 0.82 }),
    inside: std({ color: 0x5a5d62, roughness: 0.6, side: THREE.DoubleSide }),
    steel: std({ color: 0xcfd2d4, metalness: 1, roughness: 0.24, side: THREE.DoubleSide }),
    cream: phys({ color: 0xe9e3d3, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.3, side: THREE.DoubleSide }),
    bronze: std({ color: white ? 0xb4b6b9 : 0xb98a63, metalness: 0.85, roughness: 0.34 }),
    clear: phys({ color: 0xffffff, roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1, depthWrite: false }),
    water: phys({ color: 0x9fd3e6, roughness: 0.03, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.02, depthWrite: false }),
    kibble: std({ color: 0xffffff, roughness: 0.82 }),
    wet: phys({ color: 0x6f4a39, roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.25 }),
    litter: std({ color: 0xffffff, map: sand, bumpMap: sand, bumpScale: 1.4, roughness: 0.95 }),
    lamp: (color, k = 1) => {
      const m = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }));
      return m;
    },
    reflect: (env, k) => kept.forEach((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return;
      m.envMap = env;
      m.envMapIntensity = k;
    }),
    dispose: () => kept.forEach((m) => m.dispose()),
  };
}

/* ── light ── */

/** A studio: two long softboxes, a strip behind and a pale floor, baked once into what every surface reflects. */
export function studioLight(gl: THREE.WebGLRenderer, o: { sky?: number; floor?: number; key?: number; fill?: number } = {}): { texture: THREE.Texture; dispose(): void } {
  const s = new THREE.Scene();
  const box = (color: number, k: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.MeshBasicMaterial({ color: o.sky ?? 0x4a4d54, side: THREE.BackSide })));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(29, 32), new THREE.MeshBasicMaterial({ color: o.floor ?? 0x7c7872 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  s.add(floor);
  box(0xfff4e4, o.key ?? 26, 6, 12, -13, 8, 7);
  box(0xe6f0ff, o.fill ?? 16, 2.4, 14, 14, 6, 5);
  box(0xffffff, 8, 18, 5, 0, 15, -2);
  box(0xffffff, 8, 18, 2.4, 0, 7, -15);
  const p = new THREE.PMREMGenerator(gl);
  const rt = p.fromScene(s, 0.02);
  p.dispose();
  s.traverse((m) => {
    if (m instanceof THREE.Mesh) {
      (m.geometry as THREE.BufferGeometry).dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  return { texture: rt.texture, dispose: () => rt.dispose() };
}

/* ── small helpers every machine uses ── */

/** Adds a mesh; it casts and takes shadows unless it is see-through. */
export function add(g: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = !mat.transparent;
  g.add(m);
  return m;
}

/** A lumpy little biscuit. */
export function biscuit(r = 0.09): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 2), p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + Math.sin(x * 61 + y * 37) * 0.06 + Math.cos(z * 53) * 0.05;
    p.setXYZ(i, x * k, y * 0.62 * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Frees every shape under a machine (its materials belong to `Mats`). */
export function freeShapes(g: THREE.Object3D) {
  g.traverse((o) => {
    if (o instanceof THREE.InstancedMesh) o.dispose();
    if (o instanceof THREE.Mesh) (o.geometry as THREE.BufferGeometry).dispose();
  });
}

/** Eases a number toward another; `still` jumps there. */
export class Ease {
  constructor(public x: number, public rate = 5) {}
  to(v: number, dt: number, still = false): number {
    this.x = still || Math.abs(v - this.x) < 1e-4 ? v : this.x + (v - this.x) * (1 - Math.exp(-this.rate * dt));
    return this.x;
  }
}

/** What each machine is once built. `step` moves it on and says whether it is still moving. */
export interface Machine<S> {
  group: THREE.Group;
  /** Its rough size: width, height, depth. */
  size: [number, number, number];
  set(s: S): void;
  /** Opens it up to show what it holds. */
  open(on: boolean): void;
  step(dt: number, t: number, still: boolean): boolean;
  dispose(): void;
}
