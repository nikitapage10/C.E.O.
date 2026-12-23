import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { softSheet } from "./finish.ts";
import { blank, sheet } from "./packageSheets.ts";

/**
 * The lobby the package lockers stand in (#1353), after the building's own (Nikita, 2026-12-23: white walls were "lame and
 * boring"): charcoal panelled walls, an oak parquet of framed squares, a pressed-tin ceiling in a lit tray, white globes
 * in black wire, black steel glass, a wall of painted planks behind a velvet sofa, plants. Everything is drawn here, the
 * planks' ink included: nothing is copied from a photo.
 */

export interface Stage {
  scene: THREE.Scene;
  tex: (c: HTMLCanvasElement | HTMLImageElement) => THREE.Texture;
  mat: (o: THREE.MeshStandardMaterialParameters) => THREE.MeshStandardMaterial;
  geo: <T extends THREE.BufferGeometry>(g: T) => T;
  box: (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, into?: THREE.Object3D) => THREE.Mesh;
}

export interface Plan {
  ceil: number;
  /** The wall behind Kiosk A (its face), and the one behind Kiosk B. */
  wallZ: number;
  wallX: number;
  /** The far wall's face, past Kiosk B. */
  endZ: number;
  /** Where the lockers stop: A runs from 0 left to `aEnd`, B from `bStart` back to `bEnd`, its doors at `side`. */
  aEnd: number;
  bStart: number;
  bEnd: number;
  side: number;
  room: { x: number; w: number; h: number; d: number };
}

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

/** A round leafy plant in a pot. */
function plant(s: Stage, pot: THREE.Material, leaf: THREE.Material, x: number, y: number, z: number, k: number, seed: number) {
  const r = rand(seed), g = new THREE.Group();
  const jar = new THREE.Mesh(s.geo(new THREE.CylinderGeometry(0.25, 0.19, 0.5, 28)), pot);
  jar.position.y = 0.25;
  const stem = new THREE.Mesh(s.geo(new THREE.CylinderGeometry(0.018, 0.03, 0.9, 8)), s.mat({ color: 0x4a3826, roughness: 0.9 }));
  stem.position.y = 0.85;
  // A leaf, cupped along its middle and drooping to the tip.
  const blade = s.geo(new THREE.PlaneGeometry(0.2, 0.42, 4, 6));
  const p = blade.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i) / 0.42 + 0.5, w = Math.sin(Math.min(1, u * 0.92 + 0.06) * Math.PI) ** 0.7, a = p.getX(i) * w;
    p.setXYZ(i, a, u * 0.42, Math.abs(a) * 0.5 - u * u * 0.13);
  }
  blade.computeVertexNormals();
  const n = 54, leaves = new THREE.InstancedMesh(blade, leaf, n), o = new THREE.Object3D();
  o.rotation.order = "YXZ";
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + r() * 0.5, up = i / n;
    o.position.set(Math.cos(a) * 0.05, 0.62 + up * 0.72, -Math.sin(a) * 0.05);
    o.rotation.set(1.25 - up * 1.05 + r() * 0.35, a + Math.PI / 2, (r() - 0.5) * 0.5);
    o.scale.setScalar(0.85 + r() * 0.5 - up * 0.25);
    o.updateMatrix();
    leaves.setMatrixAt(i, o.matrix);
    leaves.setColorAt(i, new THREE.Color().setHSL(0.3 + r() * 0.05, 0.38, 0.75 + r() * 0.25));
  }
  for (const m of [jar, stem, leaves]) {
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  g.position.set(x, y, z);
  g.scale.setScalar(k);
  s.scene.add(g);
}

/** Builds the lobby round the lockers. Returns what the caller must dispose of; the rest goes through the stage. */
export function lobby(s: Stage, p: Plan) {
  const { ceil: H, wallZ, wallX, endZ, room } = p;
  const wrap = (c: HTMLCanvasElement | HTMLImageElement, u: number, v: number) => {
    const t = s.tex(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(u, v);
    return t;
  };
  const wall = s.mat({ color: 0x3f4146, roughness: 0.82 });
  const trim = s.mat({ color: 0x35373b, roughness: 0.7 });
  const steel = s.mat({ color: 0x121314, roughness: 0.45, metalness: 0.4 });
  const soffit = s.mat({ color: 0x77746f, roughness: 0.95 });
  const lit = new THREE.MeshBasicMaterial({ color: 0xffdfae });
  const plane = (w: number, d: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const f = new THREE.Mesh(s.geo(new THREE.PlaneGeometry(w, d)), m);
    f.rotation.set(rx, ry, 0);
    f.position.set(x, y, z);
    f.receiveShadow = true;
    s.scene.add(f);
    return f;
  };
  const DOWN = Math.PI / 2, UP = -Math.PI / 2;

  /* the floor, and the tile border at the lockers' feet */
  const oak = wrap(sheet("pk-oak"), 18, 18);
  plane(44, 44, s.mat({ map: oak, bumpMap: oak, bumpScale: 0.25, roughness: 0.6, envMapIntensity: 0.8 }), -2, 0, 0, UP);
  const edge = (len: number) => s.mat({ map: wrap(sheet("pk-edge"), Math.round(len / 0.36), 1), roughness: 0.35 });
  const aLen = p.side + 0.45 - p.aEnd, bLen = p.bStart + 1.45 - p.bEnd;
  plane(aLen, 0.36, edge(aLen), p.aEnd + aLen / 2, 0.006, 0.3, UP);
  const run = plane(bLen, 0.36, edge(bLen), p.side + 0.27, 0.006, p.bEnd + bLen / 2 - 0.35);
  run.rotation.set(UP, 0, DOWN);

  /* the dark at the lockers' feet, where the room's light doesn't reach */
  const foot = softSheet(4, 32, (_, v) => (1 - v) ** 2 * 0.62, 0);
  const shade = new THREE.MeshBasicMaterial({ map: foot, transparent: true, depthWrite: false });
  plane(p.side - p.aEnd, 0.9, shade, (p.side + p.aEnd) / 2, 0.012, 0.45, UP);
  plane(p.bStart - p.bEnd + 1, 0.9, shade, p.side + 0.45, 0.012, (p.bStart + p.bEnd + 1) / 2).rotation.set(UP, 0, DOWN);
  plane(24, 0.9, shade, wallX + 11.8, 0.012, endZ + 0.45, UP);

  /* the ceiling: a plain drop round the edge, a lit cove, pressed tin in the tray */
  const tinMat = s.mat({ map: wrap(sheet("pk-tin"), 20, 20), bumpMap: wrap(sheet("pk-tinUp"), 20, 20), bumpScale: 1.4, metalness: 0.7, roughness: 0.42, envMapIntensity: 1.9 });
  plane(30, 30, tinMat, -4, H + 0.3, 4, DOWN);
  const x1 = p.side + 1.3, z1 = 1.1, x2 = 9.5, z2 = endZ + 1.3;
  for (const [a, b, c, d] of [[-24, x1, room.d * -1 - 2, z1], [wallX, x1, endZ - 1, -room.d - 2], [x1, x2, endZ - 1, z2], [x2, 24, endZ - 1, 20], [-24, x2, 7.5, 20]] as const) s.box(b - a, 0.3, d - c, soffit, (a + b) / 2, H + 0.15, (c + d) / 2).castShadow = false;
  const cove = (w: number, d: number, x: number, z: number) => {
    const m = new THREE.Mesh(s.geo(new THREE.BoxGeometry(w, 0.07, d)), lit);
    m.position.set(x, H + 0.05, z);
    s.scene.add(m);
  };
  cove(24 + x1, 0.05, (x1 - 24) / 2, z1);
  cove(0.05, z1 - z2, x1, (z1 + z2) / 2);
  cove(x2 - x1, 0.05, (x1 + x2) / 2, z2);
  cove(0.05, 7.5 - z2, x2, (7.5 + z2) / 2);

  /* the walls: charcoal, panelled where they are bare, papered over the lockers */
  const panels = (w: number, x: number, z: number, ry: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = ry;
    s.scene.add(g);
    s.box(w, 0.16, 0.04, trim, 0, 0.08, 0.02, g);
    const n = Math.max(1, Math.round(w / 1.5)), each = w / n;
    for (let i = 0; i < n; i++)
      for (const [y, h] of [[0.72, 0.8], [2.72, 2.8]] as const) {
        const cx = -w / 2 + each * (i + 0.5), pw = each - 0.26;
        if (pw < 0.2) continue;
        for (const q of [-1, 1]) {
          s.box(pw, 0.03, 0.03, trim, cx, y + (q * h) / 2, 0.015, g);
          s.box(0.03, h, 0.03, trim, cx + (q * pw) / 2, y, 0.015, g);
        }
      }
  };
  const rx0 = room.x - room.w / 2, rx1 = room.x + room.w / 2;
  const solid = (w: number, h: number, x: number, y: number) => s.box(w, h, 0.2, wall, x, y, wallZ - 0.1);
  solid(wallX - rx1, H, (wallX + rx1) / 2, H / 2);
  solid(14, H, rx0 - 7, H / 2);
  solid(room.w, H - room.h - 0.62, room.x, (H + room.h + 0.62) / 2);
  s.box(0.2, H, 16, wall, wallX - 0.1, H / 2, wallZ - 8);
  s.box(24, H, 0.2, wall, wallX + 11.8, H / 2, endZ - 0.1);
  panels(p.aEnd - rx1 - 0.3, (p.aEnd + rx1) / 2, wallZ, 0);
  panels(9, rx0 - 4.7, wallZ, 0);
  const band = 3.2;
  const damask = (w: number) => s.mat({ map: wrap(sheet("pk-paper"), w / 0.42, (H - band) / 0.63), roughness: 0.6, metalness: 0.15 });
  plane(wallX - p.aEnd, H - band, damask(wallX - p.aEnd), (wallX + p.aEnd) / 2, (H + band) / 2, wallZ + 0.004);
  plane(wallZ - p.bEnd, H - band, damask(wallZ - p.bEnd), wallX + 0.004, (H + band) / 2, (wallZ + p.bEnd) / 2, 0, DOWN);

  /* black steel glass */
  const glow = (() => {
    const [c, x] = blank(256, 256);
    const g = x.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, "#20262b");
    g.addColorStop(0.45, "#3a3f42");
    g.addColorStop(0.5, "#5b5a55");
    g.addColorStop(0.56, "#33383b");
    g.addColorStop(1, "#181c20");
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    for (const [a, b, r0] of [[70, 74, 40], [190, 56, 26], [150, 170, 60]] as const) {
      const q = x.createRadialGradient(a, b, 0, a, b, r0);
      q.addColorStop(0, "rgba(255,214,150,.75)");
      q.addColorStop(1, "rgba(255,190,110,0)");
      x.fillStyle = q;
      x.fillRect(0, 0, 256, 256);
    }
    return s.mat({ map: s.tex(c), emissiveMap: s.tex(c), emissive: 0xffffff, emissiveIntensity: 0.4, roughness: 0.08, metalness: 0.3, envMapIntensity: 1.6 });
  })();
  const grid = (w: number, y0: number, h: number, x: number, z: number, cols: number, rows: number, glass?: THREE.Material) => {
    if (glass) plane(w, h, glass, x, y0 + h / 2, z);
    for (let i = 0; i <= cols; i++) s.box(i % 3 && i !== cols ? 0.028 : 0.06, h, 0.06, steel, x - w / 2 + (w * i) / cols, y0 + h / 2, z + 0.03);
    for (let i = 0; i <= rows; i++) s.box(w, i % rows ? 0.028 : 0.06, 0.06, steel, x, y0 + (h * i) / rows, z + 0.03);
  };
  // Over the package room's door, clear; along the far wall, with the light of the room behind it.
  grid(room.w, room.h, 0.62, room.x, wallZ - 0.03, 6, 1, s.mat({ color: 0xffe9c4, transparent: true, opacity: 0.12, roughness: 0.05 }));
  grid(6.4, 0, 3.7, 11.2, endZ + 0.02, 9, 7, glow);

  /* the painted planks, a velvet sofa before them, a rug, a barrel chair */
  const art = s.tex(sheet("pk-ink"));
  const planks = 10, pw = 0.48, ax = 2.5;
  const artMat = s.mat({ map: art, roughness: 0.7 }), side = s.mat({ color: 0xa67e55, roughness: 0.8 });
  for (let i = 0; i < planks; i++) {
    const x = ax + pw * (i + 0.5);
    s.box(pw - 0.05, 3.2, 0.07, side, x, 2.3, endZ + 0.12);
    const f = plane(pw - 0.05, 3.2, artMat, x, 2.3, endZ + 0.157);
    const uv = f.geometry.attributes.uv!;
    for (let v = 0; v < 4; v++) uv.setX(v, (i + 0.05 + uv.getX(v) * 0.9) / planks);
  }
  const velvet = s.mat({ color: 0x1d4650, roughness: 0.75 }), rust = s.mat({ color: 0xa3472a, roughness: 0.75 }), walnut = s.mat({ color: 0x4a3324, roughness: 0.5 });
  const soft = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const b = new THREE.Mesh(s.geo(new RoundedBoxGeometry(w, h, d, 4, 0.07)), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    s.scene.add(b);
  };
  const sx = ax + (planks * pw) / 2, sz = endZ + 0.95;
  soft(3.7, 0.3, 1, velvet, sx, 0.27, sz);
  soft(3.7, 0.72, 0.26, velvet, sx, 0.58, sz - 0.4);
  for (const q of [-1, 1]) soft(0.24, 0.58, 1, velvet, sx + q * 1.76, 0.42, sz);
  for (const q of [-1, 0, 1]) soft(1.06, 0.2, 0.72, velvet, sx + q * 1.08, 0.5, sz + 0.1);
  soft(0.44, 0.34, 0.16, rust, sx - 1.25, 0.76, sz - 0.12);
  soft(0.44, 0.34, 0.16, side, sx + 1.2, 0.76, sz - 0.12);
  const rug = (() => {
    const [c, x] = blank(512, 340);
    const r = rand(9);
    x.fillStyle = "#8f5a4a";
    x.fillRect(0, 0, 512, 340);
    for (const [m, col] of [[14, "#c9a48a"], [22, "#6d3f39"], [58, "#c39c86"], [64, "#97604f"]] as const) {
      x.fillStyle = col;
      x.fillRect(m, m, 512 - 2 * m, 340 - 2 * m);
    }
    for (let i = 0; i < 3800; i++) {
      x.fillStyle = `rgba(${r() < 0.5 ? "232,204,184" : "74,44,48"},${r() * 0.3})`;
      x.fillRect(r() * 512, r() * 340, 1 + r() * 7, 1 + r() * 3);
    }
    return s.mat({ map: s.tex(c), roughness: 0.98 });
  })();
  plane(4.6, 3, rug, sx, 0.012, sz + 1.3, UP);
  s.box(1.5, 0.07, 0.75, walnut, sx, 0.4, sz + 1.35);
  for (const q of [-1, 1]) s.box(0.3, 0.36, 0.5, walnut, sx + q * 0.45, 0.18, sz + 1.35);
  const tub = new THREE.Mesh(s.geo(new THREE.CylinderGeometry(0.5, 0.42, 0.78, 36, 1, true, Math.PI * 0.32, Math.PI * 1.36)), s.mat({ color: 0xa3472a, roughness: 0.75, side: THREE.DoubleSide }));
  tub.position.set(sx + 2.1, 0.45, sz + 2);
  tub.rotation.y = 2.5;
  const seat = new THREE.Mesh(s.geo(new THREE.CylinderGeometry(0.45, 0.42, 0.36, 36)), rust);
  seat.position.set(sx + 2.1, 0.26, sz + 2);
  for (const m of [tub, seat]) {
    m.castShadow = m.receiveShadow = true;
    s.scene.add(m);
  }

  /* globes in black wire, hung in twos and threes */
  const ball = s.geo(new THREE.SphereGeometry(1, 32, 20));
  const milk = s.mat({ color: 0xfff6e6, emissive: 0xffedd0, emissiveIntensity: 0.95, roughness: 0.5 });
  const wires = s.geo(new THREE.EdgesGeometry(new THREE.SphereGeometry(1.012, 22, 16), 1));
  const wire = new THREE.LineBasicMaterial({ color: 0x2a2520, transparent: true, opacity: 0.75 });
  for (const [x, y, z, k] of [[-0.1, 3.62, 2.1, 0.36], [-0.9, 3.86, 1.75, 0.27], [-5, 3.7, 1.9, 0.34], [-13.2, 3.75, 1.5, 0.3], [3.3, 3.55, -2.6, 0.36], [3.9, 3.85, -3.3, 0.27], [4.2, 3.5, -6.6, 0.38], [5.1, 3.8, -7.1, 0.3], [5, 3.3, -6, 0.27]] as const) {
    const b = new THREE.Mesh(ball, milk), w = new THREE.LineSegments(wires, wire);
    for (const m of [b, w]) {
      m.position.set(x, y, z);
      m.scale.setScalar(k);
      s.scene.add(m);
    }
    s.box(0.015, H + 0.3 - y - k, 0.015, steel, x, (H + 0.3 + y + k) / 2, z).castShadow = false;
  }

  /* plants */
  const leaf = s.mat({ color: 0x3c5a34, roughness: 0.6, side: THREE.DoubleSide }), pot = s.mat({ color: 0x1c1d1f, roughness: 0.5 }), gold = s.mat({ color: 0xa88a55, roughness: 0.35, metalness: 0.7 });
  plant(s, pot, leaf, rx0 - 2.6, 0, wallZ + 0.7, 1.35, 3);
  plant(s, gold, leaf, ax - 0.75, 0, endZ + 0.75, 1.4, 8);
  plant(s, pot, leaf, sx + 2.9, 0, endZ + 0.7, 1.3, 21);
  plant(s, gold, leaf, rx0 - 0.75, 0, wallZ + 0.65, 1.15, 34);
  return { dispose: () => [lit, wire, shade, foot].forEach((m) => m.dispose()) };
}
