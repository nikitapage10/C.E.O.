import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * Nikita's printer in 3D (#1366): a Bambu Lab P2S with an AMS 2 on its lid, built in code at its real size, one unit to
 * 100 mm. A gray shell round a black chamber, a smoked door on the front, the touch screen on the top left corner, a
 * plate that sinks as the print grows under a head on two rods. Plain three.js; benchScene.ts moves it.
 */

/** Makes and keeps track of what has to be thrown away. */
export class Kit {
  private readonly bin: { dispose(): void }[] = [];
  keep<T extends { dispose(): void }>(t: T): T {
    this.bin.push(t);
    return t;
  }
  mat(o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
    return this.keep(new THREE.MeshStandardMaterial(o));
  }
  tex(c: HTMLCanvasElement, repeat = false): THREE.CanvasTexture {
    const t = this.keep(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  }
  mesh(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D, shadow = true): THREE.Mesh {
    const o = new THREE.Mesh(this.keep(g), m);
    o.position.set(x, y, z);
    o.castShadow = shadow;
    o.receiveShadow = true;
    into.add(o);
    return o;
  }
  box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D, shadow = true): THREE.Mesh {
    return this.mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, into, shadow);
  }
  round(w: number, h: number, d: number, r: number, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D, shadow = true): THREE.Mesh {
    return this.mesh(new RoundedBoxGeometry(w, h, d, 3, r), m, x, y, z, into, shadow);
  }
  rod(r: number, l: number, m: THREE.Material, axis: "x" | "y" | "z", x: number, y: number, z: number, into: THREE.Object3D, sides = 16): THREE.Mesh {
    const g = new THREE.CylinderGeometry(r, r, l, sides);
    if (axis === "x") g.rotateZ(Math.PI / 2);
    if (axis === "z") g.rotateX(Math.PI / 2);
    return this.mesh(g, m, x, y, z, into);
  }
  dispose() {
    for (const t of this.bin) t.dispose();
  }
}

export function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}
export const FACE = '"Geist Variable", "Geist", system-ui, sans-serif';

/* ── spools ── */

const SPOOL_R = 1;
const HUB_R = 0.42;
/** How far out the filament reaches: by area, as it does on a real spool. */
export const woundTo = (left: number) => Math.sqrt(HUB_R ** 2 + (0.93 ** 2 - HUB_R ** 2) * Math.max(0.02, Math.min(1, left)));

export interface SpoolParts {
  flange: THREE.MeshStandardMaterial;
  rim: THREE.BufferGeometry;
  hub: THREE.BufferGeometry;
  bump: THREE.Texture;
}
/** What every spool shares: the two rims with their windows, the hub, the lines of the windings. */
export function spoolParts(k: Kit): SpoolParts {
  const s = new THREE.Shape();
  s.absarc(0, 0, SPOOL_R, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.27, 0, Math.PI * 2, true);
  s.holes.push(hole);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, w = 0.34, p = new THREE.Path();
    p.absarc(0, 0, 0.8, a - w, a + w, false);
    p.absarc(0, 0, 0.5, a + w * 0.8, a - w * 0.8, true);
    p.closePath();
    s.holes.push(p);
  }
  const rim = k.keep(new THREE.ExtrudeGeometry(s, { depth: 0.035, bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 40 }));
  const hub = k.keep(new THREE.CylinderGeometry(HUB_R, HUB_R, 0.56, 32, 1, true).rotateX(Math.PI / 2));
  const [c, x] = canvas(8, 256);
  for (let i = 0; i < 256; i++) {
    const v = 128 + Math.sin((i / 256) * Math.PI * 2 * 22) * 110;
    x.fillStyle = `rgb(${v},${v},${v})`;
    x.fillRect(0, i, 8, 1);
  }
  const bump = k.tex(c, true);
  return { flange: k.mat({ color: 0x1b1c1f, roughness: 0.5, side: THREE.DoubleSide }), rim, hub, bump };
}
/** A spool lying on the z axis, one unit in radius, `left` from 0 to 1. */
export function spool(p: SpoolParts, color: string, left: number): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  const r = woundTo(left);
  const g = new THREE.CylinderGeometry(r, r, 0.52, 56, 1).rotateX(Math.PI / 2);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.38, bumpMap: p.bump, bumpScale: 1.6 });
  const wound = new THREE.Mesh(g, m);
  wound.castShadow = wound.receiveShadow = true;
  const hub = new THREE.Mesh(p.hub, p.flange);
  group.add(wound, hub);
  for (const z of [0.27, -0.305]) {
    const f = new THREE.Mesh(p.rim, p.flange);
    f.position.z = z;
    f.castShadow = f.receiveShadow = true;
    group.add(f);
  }
  return { group, dispose: () => (g.dispose(), m.dispose()) };
}

/* ── the printer ── */

const BODY = { w: 3.9, d: 4.06, h: 4.75 };
/** The nozzle's tip never moves up or down: the plate does. */
export const NOZZLE_Y = 3.3;
export const PARKED_Y = 1.55;
const FRONT = BODY.d / 2;

export interface PrinterModel {
  group: THREE.Group;
  /** Rises and sinks; the print stands on its top, y = 0. */
  plate: THREE.Group;
  /** Slides along x on rods that slide along z. */
  head: THREE.Group;
  rods: THREE.Group;
  lamp: THREE.PointLight;
  strip: THREE.MeshStandardMaterial;
  screen: { draw: (f: (x: CanvasRenderingContext2D, w: number, h: number) => void) => void };
  /** The feeder's four bays, left to right. */
  bays: THREE.Group[];
}

function footprint(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape(), x = w / 2, y = d / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2, false);
  s.lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
/** Extruded upwards from y0 to y1. The shape's own y runs to the front. */
function raised(s: THREE.Shape, y0: number, y1: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false, curveSegments: 10 });
  g.rotateX(Math.PI / 2);
  g.translate(0, y1, 0);
  return g;
}

export function buildPrinter(k: Kit): PrinterModel {
  const group = new THREE.Group();
  const shell = k.mat({ color: 0x8b8e91, roughness: 0.52, metalness: 0.35 });
  const dark = k.mat({ color: 0x121315, roughness: 0.62 });
  const steel = k.mat({ color: 0xc3c7cb, roughness: 0.24, metalness: 0.95 });
  const trim = k.mat({ color: 0xd5d8da, roughness: 0.35, metalness: 0.4 });
  const cave = k.mat({ color: 0x1c1e21, roughness: 0.8, side: THREE.BackSide });

  // The shell: a ring at the foot, a C round the door, a ring at the top, all one footprint.
  const inner = () => {
    const p = footprint(3.5, 3.66, 0.1);
    return new THREE.Path(p.getPoints(6).reverse());
  };
  for (const [a, b] of [[0.1, 0.32], [4.05, BODY.h]] as const) {
    const s = footprint(BODY.w, BODY.d, 0.3);
    s.holes.push(inner());
    k.mesh(raised(s, a, b), shell, 0, 0, 0, group);
  }
  const c = new THREE.Shape(), x = BODY.w / 2, r = 0.3, door = 1.6;
  c.moveTo(-door, FRONT);
  c.lineTo(-x + r, FRONT).absarc(-x + r, FRONT - r, r, Math.PI / 2, Math.PI, false);
  c.lineTo(-x, -FRONT + r).absarc(-x + r, -FRONT + r, r, Math.PI, Math.PI * 1.5, false);
  c.lineTo(x - r, -FRONT).absarc(x - r, -FRONT + r, r, -Math.PI / 2, 0, false);
  c.lineTo(x, FRONT - r).absarc(x - r, FRONT - r, r, 0, Math.PI / 2, false);
  c.lineTo(door, FRONT);
  c.lineTo(door, 1.83);
  c.lineTo(1.75, 1.83);
  c.lineTo(1.75, -1.83);
  c.lineTo(-1.75, -1.83);
  c.lineTo(-1.75, 1.83);
  c.lineTo(-door, 1.83);
  k.mesh(raised(c, 0.32, 4.05), shell, 0, 0, 0, group);
  k.box(3.6, 0.1, 3.8, dark, 0, 0.06, 0, group);
  k.box(3.46, 4.2, 3.6, cave, 0, 2.4, 0, group, false);
  // The lid's dark glass, and the seam round it.
  k.box(3.5, 0.05, 3.62, k.mat({ color: 0x0b0c0e, roughness: 0.12, metalness: 0.2 }), 0, BODY.h - 0.015, 0, group);

  // Inside: the back wall's ribs and fan, the corner posts, the belts' rails.
  for (let i = 0; i < 9; i++) k.box(0.05, 2.6, 0.04, dark, -1.35 + i * 0.3375, 2.2, -1.78, group, false);
  k.rod(0.34, 0.05, dark, "z", 1.05, 3.45, -1.74, group, 28);
  k.mesh(new THREE.TorusGeometry(0.3, 0.02, 8, 32), steel, 1.05, 3.45, -1.7, group, false);
  for (const s of [-1, 1]) {
    k.rod(0.05, 3.2, steel, "y", s * 1.52, 1.95, 1.15, group);
    k.rod(0.055, 3.5, steel, "z", s * 1.56, 3.86, 0, group);
    k.box(0.12, 0.2, 3.5, dark, s * 1.67, 3.86, 0, group);
  }
  k.rod(0.05, 3.2, steel, "y", 0, 1.95, -1.6, group);
  // The chamber's light bar, down the left side by the door.
  const strip = k.mat({ color: 0x3a3b3d, emissive: 0xfff3df, emissiveIntensity: 0 });
  k.box(0.05, 0.05, 1.8, strip, -1.62, 3.68, 0.5, group, false);
  const lamp = new THREE.PointLight(0xfff0dc, 0, 5.4, 1.35);
  lamp.position.set(-1.15, 3.25, 1.05);
  group.add(lamp);

  // The head on its rods.
  const rods = new THREE.Group();
  rods.position.y = 3.86;
  group.add(rods);
  for (const z of [-0.12, 0.12]) k.rod(0.032, 3.2, steel, "x", 0, 0.06, z, rods);
  for (const s of [-1, 1]) k.round(0.22, 0.26, 0.46, 0.04, dark, s * 1.5, 0, 0, rods);
  const head = new THREE.Group();
  rods.add(head);
  k.round(0.62, 0.68, 0.46, 0.07, trim, 0, -0.02, 0.12, head);
  k.round(0.5, 0.14, 0.4, 0.03, dark, 0, -0.38, 0.1, head);
  k.rod(0.2, 0.03, dark, "z", 0, 0.05, 0.355, head, 32);
  k.mesh(new THREE.TorusGeometry(0.2, 0.024, 10, 40), dark, 0, 0.05, 0.36, head, false);
  for (let i = 0; i < 7; i++) {
    const b = k.box(0.03, 0.15, 0.012, steel, 0, 0.05, 0.374, head, false);
    b.rotation.z = (i / 7) * Math.PI;
    b.scale.set(0.5, 1.9, 1);
  }
  k.mesh(new THREE.ConeGeometry(0.06, 0.14, 12).rotateX(Math.PI), k.mat({ color: 0xb98a3c, roughness: 0.3, metalness: 1 }), 0, -0.49, 0.1, head);

  // The plate: gold-flecked steel on a black carrier.
  const plate = new THREE.Group();
  plate.position.y = PARKED_Y;
  group.add(plate);
  const [pc, px] = canvas(256, 256);
  px.fillStyle = "#4d4330";
  px.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    px.fillStyle = i % 3 ? `rgba(196,158,86,${Math.random() * 0.5})` : `rgba(20,16,10,${Math.random() * 0.5})`;
    px.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4);
  }
  k.round(2.62, 0.03, 2.62, 0.012, k.mat({ map: k.tex(pc), roughness: 0.55, metalness: 0.5 }), 0, -0.015, 0, plate);
  k.box(2.56, 0.09, 2.56, dark, 0, -0.08, 0, plate);
  k.box(3.02, 0.1, 0.3, dark, 0, -0.17, 1.15, plate);
  k.box(0.3, 0.1, 2.9, dark, 0, -0.17, -0.15, plate);
  k.box(0.7, 0.03, 0.2, k.mat({ map: k.tex(pc), roughness: 0.55, metalness: 0.5 }), 0, -0.015, 1.38, plate);

  // The door, its hinges, its handle.
  const glass = k.keep(new THREE.MeshPhysicalMaterial({ color: 0x07080a, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 0.9, depthWrite: false }));
  const pane = k.box(3.2, 3.73, 0.05, glass, 0, 2.185, FRONT - 0.03, group, false);
  pane.renderOrder = 3;
  const edge = k.mat({ color: 0x08090a, roughness: 0.3 });
  for (const s of [-1, 1]) {
    k.box(0.05, 3.73, 0.055, edge, s * 1.575, 2.185, FRONT - 0.028, group, false);
    k.box(3.2, 0.05, 0.055, edge, 0, 2.185 + s * 1.84, FRONT - 0.028, group, false);
  }
  for (const y of [0.52, 3.86]) for (const dx of [0, 0.2]) k.rod(0.05, 0.03, edge, "z", -1.42 + dx, y, FRONT + 0.005, group);
  k.round(0.34, 0.12, 0.1, 0.05, trim, 1.6, 2.35, FRONT + 0.05, group);

  // The touch screen, leaning back on the top left corner.
  const [sc, sx] = canvas(640, 400);
  const st = k.tex(sc);
  const tab = new THREE.Group();
  tab.position.set(-1.28, BODY.h + 0.02, FRONT + 0.06);
  tab.rotation.x = -0.24;
  group.add(tab);
  k.round(1.3, 0.84, 0.1, 0.05, dark, 0, 0, 0, tab);
  const lit = k.keep(new THREE.MeshBasicMaterial({ map: st, toneMapped: false }));
  k.mesh(new THREE.PlaneGeometry(1.2, 0.75), lit, 0, 0, 0.054, tab, false).receiveShadow = false;
  // Its name on the band, at the right.
  const [nc, nx] = canvas(256, 64);
  nx.fillStyle = "#1a1b1d";
  nx.font = `700 44px ${FACE}`;
  nx.textAlign = "right";
  nx.fillText("P2S", 250, 46);
  k.mesh(new THREE.PlaneGeometry(0.72, 0.18), k.keep(new THREE.MeshBasicMaterial({ map: k.tex(nc), transparent: true })), 1.2, 4.42, FRONT + 0.004, group, false);

  return { group, plate, head, rods, lamp, strip, bays: buildFeeder(k, group), screen: { draw: (f) => (f(sx, 640, 400), (st.needsUpdate = true)) } };
}

/** The AMS 2: a smoked tub with four feeders in it, and a clear drum lid over four spools. */
function buildFeeder(k: Kit, into: THREE.Object3D): THREE.Group[] {
  const g = new THREE.Group();
  g.position.set(0, BODY.h + 0.02, -0.35);
  into.add(g);
  const dark = k.mat({ color: 0x151618, roughness: 0.55 });
  const smoke = k.keep(new THREE.MeshPhysicalMaterial({ color: 0x23262a, roughness: 0.18, transparent: true, opacity: 0.5, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false }));
  const clear = k.keep(new THREE.MeshPhysicalMaterial({ color: 0xaab2ba, roughness: 0.08, transparent: true, opacity: 0.2, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false }));
  const W = 3.72, D = 2.8;
  k.round(W - 0.1, 0.1, D - 0.1, 0.04, dark, 0, 0.05, 0, g);
  k.mesh(raised((() => { const s = footprint(W, D, 0.16); s.holes.push(new THREE.Path(footprint(W - 0.1, D - 0.1, 0.12).getPoints(6).reverse())); return s; })(), 0.08, 1.06), smoke, 0, 0, 0, g, false).renderOrder = 4;
  k.mesh(raised((() => { const s = footprint(W + 0.06, D + 0.06, 0.17); s.holes.push(new THREE.Path(footprint(W - 0.12, D - 0.12, 0.12).getPoints(6).reverse())); return s; })(), 1.04, 1.12), dark, 0, 0, 0, g);
  // The drum: half a cylinder over the spools, a ribbed cap at each end.
  const R = 1.2;
  const lid = new THREE.CylinderGeometry(R, R, W - 0.26, 48, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2);
  // The open half faces down.
  lid.rotateX(-Math.PI / 2);
  k.mesh(lid, clear, 0, 1.1, 0, g, false).renderOrder = 5;
  const cap = new THREE.Shape();
  cap.absarc(0, 0, R + 0.02, 0, Math.PI, false);
  for (const s of [-1, 1]) {
    const m = k.mesh(new THREE.ExtrudeGeometry(cap, { depth: 0.1, bevelEnabled: false, curveSegments: 40 }), dark, s * (W / 2 - 0.13) + (s < 0 ? 0 : -0.1) + 0.05, 1.1, 0, g);
    m.rotation.y = Math.PI / 2;
    m.position.x = s > 0 ? W / 2 - 0.2 : -W / 2 + 0.1;
    for (let i = 1; i < 6; i++) k.mesh(new THREE.TorusGeometry(i * 0.19, 0.008, 6, 40, Math.PI), k.mat({ color: 0x2a2c30, roughness: 0.5 }), s * (W / 2 - 0.095), 1.1, 0, g, false).rotation.y = Math.PI / 2;
  }
  k.round(0.5, 0.1, 0.09, 0.03, k.mat({ color: 0xb9bcbf, roughness: 0.4 }), 0, 1.16, R + 0.03, g);
  const amber = k.mat({ color: 0xc66a1c, emissive: 0xff7a18, emissiveIntensity: 0.25, roughness: 0.5 });
  const bays: THREE.Group[] = [];
  for (let i = 0; i < 4; i++) {
    const x = -1.23 + i * 0.82;
    k.round(0.46, 0.72, 0.4, 0.06, dark, x, 0.42, 0.98, g);
    k.box(0.3, 0.05, 0.02, amber, x, 0.7, 1.185, g, false);
    for (const z of [-0.45, 0.45]) k.rod(0.09, 0.6, dark, "x", x, 0.26, z, g);
    const b = new THREE.Group();
    b.position.set(x, 1.18, 0);
    b.rotation.y = Math.PI / 2;
    g.add(b);
    bays.push(b);
  }
  return bays;
}
