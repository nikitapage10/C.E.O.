import * as THREE from "three";
import type { PetMode } from "../../../apps/world/src/pets/types.ts";
import { dayLevel, glowLevel, sunAt } from "./daylight.ts";
import { V, clamp, lerp, picture, rnd } from "./plantLeaves.ts";

/**
 * The two rooms the plants stand in (#1352), as Nikita described them: the greenhouse in its corner, a door on one side
 * and the glazed wall with the balcony door hard against the other, a cat's bed in front; and the 3D printer's bench
 * under the office windows, the computer one side of it and a wall the other. Both are generic sets drawn in code:
 * no plan, no address and no photo of the home is in the repo. A wall steps aside when the camera goes behind it.
 */

/** The office is a room of its own, far enough along that neither ever shows in the other. */
export const OFFICE_X = 14;
/** The top of the printer's bench. */
export const BENCH = { top: 0.8, w: 1.42, d: 1.0, z: 0.1 } as const;
/** The printer stands on the right of it. */
export const PRINTER = { x: 0.41, z: 0.02 } as const;

export interface RoomKit {
  add: (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x?: number, y?: number, z?: number, shadow?: boolean) => THREE.Mesh;
  rod: (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, shadow?: boolean) => THREE.Mesh;
  black: THREE.Material;
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
const BACK = -0.42, TALL = 2.75;

/** What is outside: a sky by the hour over a made-up low town, its windows lit after dark. */
function outside(day: number, dusk: number): THREE.MeshBasicMaterial {
  const mix = (n: number[], d: number[], g: number[]) => `rgb(${n.map((v, i) => Math.round(lerp(lerp(v, d[i]!, day), g[i]!, dusk * 0.6))).join(",")})`;
  const map = picture(2048, 1024, (x, w, h) => {
    const s = x.createLinearGradient(0, 0, 0, h * 0.8);
    s.addColorStop(0, mix([9, 13, 30], [92, 148, 208], [52, 58, 108]));
    s.addColorStop(0.7, mix([24, 30, 56], [176, 206, 230], [232, 142, 96]));
    s.addColorStop(1, mix([44, 44, 68], [214, 226, 234], [250, 186, 120]));
    x.fillStyle = s; x.fillRect(0, 0, w, h);
    if (day < 0.3) for (let i = 0; i < 90; i++) { x.fillStyle = `rgba(230,236,255,${rnd(0.1, 0.7) * (1 - day * 3)})`; x.fillRect(rnd(0, w), rnd(0, h * 0.5), 1.6, 1.6); }
    // Seen from a few floors up, over a low town: hills far off, trees, flat roofs below the eye, and only a couple of blocks that come up level with it.
    const eye = h * 0.7;
    x.fillStyle = mix([26, 30, 50], [150, 170, 194], [112, 92, 122]); x.beginPath(); x.moveTo(0, h);
    for (let px = 0; px <= w; px += 8) x.lineTo(px, eye - 26 - 20 * Math.sin(px * 0.0047 + 1) - 12 * Math.sin(px * 0.013) - 5 * Math.sin(px * 0.041));
    x.lineTo(w, h); x.fill();
    const trees = (y: number, r: number, n: number) => { for (let i = 0; i < n; i++) { const px = rnd(-10, w + 10); x.fillStyle = mix([13, 17, 22], [92 + rnd(-10, 12), 104 + rnd(-10, 12), 82], [52, 44, 50]); x.beginPath(); x.ellipse(px, y + rnd(0, r * 0.7), r * rnd(0.7, 1.4), r * rnd(0.6, 1), 0, 0, 7); x.fill(); } };
    const lights = (px: number, y: number, bw: number, bh: number, on: number) => {
      for (let yy = y + 9; yy < y + bh - 8; yy += 15) for (let xx = px + 8; xx < px + bw - 10; xx += 14) {
        x.fillStyle = rnd() < on ? `rgba(255,${204 + rnd(0, 30)},${140 + rnd(0, 50)},${lerp(0.7, 0.18, day)})` : `rgba(${day > 0.4 ? "44,56,70,.32" : "0,0,0,.25"})`;
        x.fillRect(xx, yy, 6, 8);
      }
    };
    const block = (px: number, y: number, bw: number, tone: number, on: number) => {
      const c = (n: number, d: number, g: number) => mix([n, n + 1, n + 9], [d + tone, d - 8 + tone * 0.8, d - 20 + tone * 0.6], [g, g * 0.8, g * 0.86]);
      x.fillStyle = c(17, 148, 74); x.fillRect(px, y, bw, h - y);
      x.fillStyle = c(24, 172, 96); x.fillRect(px - 2, y - 4, bw + 4, 6);
      if (bw > 90) { x.fillStyle = c(20, 138, 66); x.fillRect(px + bw * 0.3, y - 14, 26, 11); x.fillRect(px + bw * 0.62, y - 10, 15, 7); }
      lights(px, y, bw, h - y, on);
    };
    trees(eye - 4, 9, 260);
    for (let px = -20; px < w; ) { const bw = rnd(60, 150); block(px, eye + rnd(4, 26), bw, rnd(-22, 18), lerp(0.2, 0.04, day)); px += bw + rnd(4, 60); }
    // The two that stand a little higher.
    block(w * 0.27, eye - 40, 118, 6, lerp(0.26, 0.05, day)); block(w * 0.71, eye - 26, 150, -14, lerp(0.26, 0.05, day));
    trees(eye + 46, 17, 150);
    for (let px = -40; px < w; ) { const bw = rnd(150, 300); block(px, eye + rnd(66, 110), bw, rnd(-26, 14), lerp(0.16, 0.03, day)); px += bw + rnd(20, 110); }
    trees(eye + 150, 30, 110);
    // Street lamps, once it is dark.
    if (day < 0.4) for (let i = 0; i < 44; i++) { const px = rnd(0, w), y = eye + rnd(40, 200), g = x.createRadialGradient(px, y, 0, px, y, 15); g.addColorStop(0, "rgba(255,206,130,.75)"); g.addColorStop(1, "rgba(255,190,110,0)"); x.fillStyle = g; x.fillRect(px - 15, y - 15, 30, 30); }
  });
  return new THREE.MeshBasicMaterial({ map, fog: false, color: new THREE.Color().setScalar(lerp(0.9, 0.62, day)) });
}

/** A black-framed window or glazed door in the plane x/y, its foot at y0. */
function glazing({ add, black }: RoomKit, g: THREE.Object3D, w: number, y0: number, y1: number, bars: number[], cross?: number) {
  const h = y1 - y0, f = 0.05;
  for (const x of [-w / 2 + f / 2, w / 2 - f / 2, ...bars]) add(g, new THREE.BoxGeometry(f * (Math.abs(x) > w / 2 - f ? 1 : 0.7), h, 0.06), black, x, y0 + h / 2, 0);
  for (const y of [y0 + f / 2, y1 - f / 2, ...(cross ? [cross] : [])]) add(g, new THREE.BoxGeometry(w, f, 0.06), black, 0, y, 0);
  const pane = add(g, new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: 0xdfeaf2, transparent: true, opacity: 0.09, roughness: 0.04, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide }), 0, y0 + h / 2, 0, false);
  pane.receiveShadow = false;
}

export interface Rooms {
  cabinet: THREE.Group;
  office: THREE.Group;
  /** The bed, for the cat. */
  bed: THREE.Vector3;
  /** 0 at night, 1 in the day. */
  day: number;
  step(cam: THREE.Vector3): void;
  /** Turns down what lights itself (the sky, the screens): 1 as it is, 0 dark. */
  dim(k: number): void;
}

export function buildRooms(kit: RoomKit, { plaster, boards, now = new Date() }: { plaster: THREE.Texture; boards: THREE.Texture; now?: Date }): Rooms {
  const { add, rod, black } = kit;
  const alt = sunAt(now).alt, day = dayLevel(alt), sky = outside(day, glowLevel(alt));
  const paint = std({ color: 0x8f8272, roughness: 0.96, bumpMap: plaster, bumpScale: 1.6 }), white = std({ color: 0xd8d2c8, roughness: 0.6 }), chrome = std({ color: 0xb9bcc2, roughness: 0.25, metalness: 0.9 });
  const floorMat = std({ map: boards, roughness: 0.5 });
  const sides: { g: THREE.Object3D; x: number; out: 1 | -1 }[] = [];
  /** A wall across z = 0 from x0 to x1, with holes cut in it, and its skirting. */
  const wall = (g: THREE.Object3D, x0: number, x1: number, holes: [number, number, number, number][], mat: THREE.Material = paint) => {
    const s = new THREE.Shape([[x0, 0], [x1, 0], [x1, TALL], [x0, TALL]].map(([x, y]) => new THREE.Vector2(x, y)));
    for (const [a, b, lo, hi] of holes) s.holes.push(new THREE.Path([[a, lo], [a, hi], [b, hi], [b, lo]].map(([x, y]) => new THREE.Vector2(x, y))));
    const geo = new THREE.ShapeGeometry(s), uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 14, uv.getY(i) / 6);
    add(g, geo, mat, 0, 0, 0, false);
    const doors = holes.filter((q) => q[2] < 0.1).sort((p, q) => p[0] - q[0]);
    let from = x0;
    for (const [a, b] of [...doors, [x1, x1]] as [number, number][]) {
      if (a - from > 0.02) add(g, new THREE.BoxGeometry(a - from, 0.11, 0.02), white, (from + a) / 2, 0.055, 0.01, false);
      from = b;
    }
  };
  const floor = (g: THREE.Object3D, x0: number, x1: number) => {
    const m = add(g, new THREE.PlaneGeometry(x1 - x0, 9), floorMat, (x0 + x1) / 2, 0, BACK + 4.5, false), uv = m.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (uv.getX(i) * (x1 - x0)) / 14);
    m.rotation.x = -Math.PI / 2;
  };
  /** A wall at right angles to the back one, facing in. `out` is the way its back looks. */
  const flank = (g: THREE.Object3D, x: number, out: 1 | -1) => {
    const s = new THREE.Group();
    s.position.set(x, 0, BACK);
    s.rotation.y = -out * (Math.PI / 2);
    g.add(s);
    sides.push({ g: s, x: x + g.position.x, out });
    // Along it, `at(d)` is d metres out from the back wall.
    return { s, at: (d: number) => out * d };
  };

  /* ── the greenhouse's corner ── */
  const cabinet = new THREE.Group();
  const LEFT = -1.95, RIGHT = 0.78;
  floor(cabinet, LEFT, RIGHT);
  {
    const back = new THREE.Group();
    back.position.z = BACK;
    cabinet.add(back);
    // The way to the next room, just left of the cabinet, its door standing shut.
    const a = -1.78, b = -0.92, hi = 2.1;
    wall(back, LEFT, RIGHT, [[a, b, 0, hi]]);
    const door = std({ color: 0xcfc8bc, roughness: 0.55 }), panel = std({ color: 0xc4bcaf, roughness: 0.6 });
    add(back, new THREE.BoxGeometry(b - a, hi, 0.04), door, (a + b) / 2, hi / 2, -0.03, false);
    for (const [y, h] of [[0.52, 0.72], [1.46, 0.98]] as const) add(back, new THREE.BoxGeometry(b - a - 0.24, h, 0.012), panel, (a + b) / 2, y, -0.008, false);
    for (const x of [a - 0.035, b + 0.035]) add(back, new THREE.BoxGeometry(0.075, hi + 0.075, 0.03), white, x, (hi + 0.075) / 2, 0.012, false);
    add(back, new THREE.BoxGeometry(b - a + 0.145, 0.075, 0.03), white, (a + b) / 2, hi + 0.0375, 0.012, false);
    rod(back, V(b - 0.09, 1.0, 0), V(b - 0.09, 1.0, 0.05), 0.012, black, false);
    rod(back, V(b - 0.09, 1.0, 0.05), V(b - 0.21, 1.0, 0.05), 0.009, black, false);
  }
  {
    const { s, at } = flank(cabinet, LEFT, -1);
    wall(s, Math.min(at(0), at(9)), Math.max(at(0), at(9)), []);
  }
  {
    // The glazed wall, close by the cabinet: the balcony door first, then the windows, and the balcony past them.
    const { s, at } = flank(cabinet, RIGHT, 1);
    const near = 0.12, wide = 0.92, open = [[near, near + wide, 0, 2.3], [near + wide + 0.16, near + wide + 1.96, 0.42, 2.3], [near + wide + 2.12, near + wide + 3.92, 0.42, 2.3]] as [number, number, number, number][];
    wall(s, 0, 9, open.map(([a, b, lo, hi]) => [at(a), at(b), lo, hi]));
    for (const [a, b, lo, hi] of open) {
      const w = new THREE.Group();
      w.position.set(at((a + b) / 2), 0, -0.03);
      s.add(w);
      glazing(kit, w, b - a, lo, hi, lo > 0 ? [0] : [], lo > 0 ? undefined : 0.36);
      if (lo > 0) add(w, new THREE.BoxGeometry(b - a + 0.06, 0.03, 0.12), white, 0, lo - 0.01, 0.06, false);
    }
    rod(s, V(at(near + wide - 0.1), 1.0, 0.03), V(at(near + wide - 0.1), 1.16, 0.03), 0.011, chrome, false);
    const slab = add(s, new THREE.PlaneGeometry(9, 1.5), std({ color: 0x55565a, roughness: 0.95 }), at(4.5), -0.02, -0.8, false);
    slab.rotation.x = -Math.PI / 2;
    for (const y of [0.12, 1.04]) add(s, new THREE.BoxGeometry(9, 0.035, 0.035), black, at(4.5), y, -1.45, false);
    const bars = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.007, 0.007, 0.92, 6), black, 80), m4 = new THREE.Matrix4();
    for (let i = 0; i < 80; i++) bars.setMatrixAt(i, m4.makeTranslation(at(i * 0.112), 0.58, -1.45));
    s.add(bars);
    add(s, new THREE.PlaneGeometry(22, 9), sky, at(6), 2.6, -5, false);
  }
  // A small black bed in front, for whoever comes to look.
  const bed = V(0.14, 0, 0.66);
  {
    const g = new THREE.Group(), plush = std({ color: 0x17171a, roughness: 1 }), pad = std({ color: 0x26262b, roughness: 1 });
    g.position.copy(bed);
    cabinet.add(g);
    add(g, new THREE.CylinderGeometry(0.225, 0.235, 0.045, 40), pad, 0, 0.0225, 0);
    const rim = new THREE.TorusGeometry(0.225, 0.052, 14, 60), p = rim.attributes.position as THREE.BufferAttribute;
    // Lower at the front, and a little lumpy, the way a stuffed rim sits.
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)); p.setZ(i, p.getZ(i) * (1 + 0.1 * Math.sin(a * 9)) * (a < -0.9 && a > -2.2 ? 0.62 : 1)); }
    rim.computeVertexNormals();
    add(g, rim, plush, 0, 0.058, 0).rotation.x = -Math.PI / 2;
  }

  /* ── the office ── */
  const office = new THREE.Group();
  office.position.x = OFFICE_X;
  const WALL = BENCH.w / 2 + 0.1;
  floor(office, -4.2, WALL);
  {
    const back = new THREE.Group();
    back.position.z = BACK;
    office.add(back);
    const open = [[-3.9, -2.1], [-1.94, -0.72], [-0.62, 0.6]] as const;
    wall(back, -4.2, WALL, open.map(([a, b]) => [a, b, 0.92, 2.4]));
    for (const [a, b] of open) {
      const w = new THREE.Group();
      w.position.set((a + b) / 2, 0, -0.03);
      back.add(w);
      glazing(kit, w, b - a, 0.92, 2.4, b - a > 1.5 ? [0] : []);
      add(w, new THREE.BoxGeometry(b - a + 0.06, 0.03, 0.12), white, 0, 0.91, 0.06, false);
    }
    add(back, new THREE.PlaneGeometry(18, 7.4), sky, -1.6, 2.35, -4.2, false);
  }
  {
    // The closet's side: a plain wall with its flush door further out.
    const { s, at } = flank(office, WALL, 1);
    wall(s, 0, 9, []);
    const d = std({ color: 0xcfc8bc, roughness: 0.55 });
    for (const k of [0, 1]) add(s, new THREE.BoxGeometry(0.78, 2.2, 0.03), d, at(1.75 + k * 0.8), 1.1, 0.012, false);
    for (const k of [0, 1]) add(s, new THREE.BoxGeometry(0.02, 0.3, 0.02), black, at(2.06 + k * 0.18), 1.05, 0.035, false);
  }
  buildBench(kit, office);
  buildPrinter(kit, office);
  buildComputer(kit, office);

  let own: [THREE.MeshBasicMaterial, THREE.Color][] | null = null;
  const lit = () => {
    if (own) return own;
    own = [];
    for (const g of [cabinet, office]) g.traverse((o) => { const m = (o as THREE.Mesh).material; if (m instanceof THREE.MeshBasicMaterial && !own!.some((q) => q[0] === m)) own!.push([m, m.color.clone()]); });
    return own;
  };
  return {
    cabinet, office, bed, day,
    dim(k) {
      for (const [m, c] of lit()) m.color.copy(c).multiplyScalar(k);
    },
    step(cam) {
      for (const w of sides) w.g.visible = w.out > 0 ? cam.x < w.x - 0.03 : cam.x > w.x + 0.03;
    },
  };
}

/** A spool lying on its side along x: two flanges, and the filament wound between them. */
function spool({ add, black }: RoomKit, g: THREE.Object3D, x: number, y: number, z: number, r: number, w: number, color: number, clear = false) {
  const disc = clear ? std({ color: 0xc9ced3, roughness: 0.4, transparent: true, opacity: 0.55 }) : black;
  for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(r, r, 0.004, 36), disc, x + (s * w) / 2, y, z).rotation.z = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(r * 0.84, r * 0.84, w - 0.004, 36), std({ color, roughness: 0.42 }), x, y, z).rotation.z = Math.PI / 2;
  // The lines of the winding, seen when it catches the light.
  for (let i = 1; i < 6; i++) add(g, new THREE.TorusGeometry(r * 0.842, 0.0012, 5, 36), std({ color, roughness: 0.3 }), x - w / 2 + (i * w) / 6, y, z, false).rotation.y = Math.PI / 2;
}

/** A printer's bench: a wood top on a black frame, rails of spools under it, black drawers down the right. */
function buildBench(kit: RoomKit, room: THREE.Object3D) {
  const { add, rod } = kit, g = new THREE.Group(), { w, d, top } = BENCH;
  g.position.z = BENCH.z;
  room.add(g);
  const grain = picture(1024, 512, (x, W, H) => {
    x.fillStyle = "#a9764a"; x.fillRect(0, 0, W, H);
    for (let p = 0; p < 5; p++) {
      x.fillStyle = `rgba(${p % 2 ? "70,38,16" : "226,172,116"},${rnd(0.06, 0.18)})`; x.fillRect(0, (p * H) / 5, W, H / 5);
      for (let i = 0; i < 46; i++) { const y = (p * H) / 5 + rnd(0, H / 5), a = rnd(-5, 5); x.strokeStyle = `rgba(${rnd() > 0.4 ? "72,38,16" : "222,170,116"},${rnd(0.08, 0.3)})`; x.lineWidth = rnd(0.6, 2.4); x.beginPath(); x.moveTo(0, y); x.bezierCurveTo(W * 0.3, y + a, W * 0.6, y - a, W, y + a * 0.4); x.stroke(); }
      x.fillStyle = "rgba(40,20,8,.55)"; x.fillRect(0, (p * H) / 5, W, 1.5);
    }
  });
  const wood = std({ map: grain, roughness: 0.48 }), steel = std({ color: 0x17181b, roughness: 0.5, metalness: 0.5 }), front = std({ color: 0x1e1f23, roughness: 0.62 });
  add(g, new THREE.BoxGeometry(w, 0.032, d), wood, 0, top - 0.016, 0);
  const lx = w / 2 - 0.03, lz = d / 2 - 0.03, post = (x: number, z: number) => add(g, new THREE.BoxGeometry(0.036, top - 0.032, 0.036), steel, x, (top - 0.032) / 2, z);
  for (const x of [-lx, lx]) for (const z of [-lz, lz]) post(x, z);
  for (const y of [top - 0.05, 0.12]) { for (const z of [-lz, lz]) add(g, new THREE.BoxGeometry(w - 0.06, 0.034, 0.03), steel, 0, y, z); for (const x of [-lx, lx]) add(g, new THREE.BoxGeometry(0.03, 0.034, d - 0.06), steel, x, y, 0); }
  // Down the right: a black chest of four drawers.
  const cw = 0.44, cx = lx - cw / 2 - 0.012, y0 = 0.14, y1 = top - 0.075, n = 4, dh = (y1 - y0) / n;
  add(g, new THREE.BoxGeometry(cw, y1 - y0, d - 0.12), steel, cx, (y0 + y1) / 2, -0.01);
  for (let i = 0; i < n; i++) {
    const y = y0 + dh * (i + 0.5);
    add(g, new THREE.BoxGeometry(cw - 0.03, dh - 0.016, 0.018), front, cx, y, d / 2 - 0.062);
    rod(g, V(cx - 0.07, y + dh * 0.18, d / 2 - 0.036), V(cx + 0.07, y + dh * 0.18, d / 2 - 0.036), 0.005, std({ color: 0x8d9096, roughness: 0.3, metalness: 0.8 }), false);
    for (const s of [-1, 1]) rod(g, V(cx + s * 0.07, y + dh * 0.18, d / 2 - 0.055), V(cx + s * 0.07, y + dh * 0.18, d / 2 - 0.036), 0.004, steel, false);
  }
  // Under the top on the left: two pairs of rails, and the spools that lie across them.
  const x0 = -lx + 0.02, x1 = cx - cw / 2 - 0.012, sw = 0.066, r = 0.1;
  add(g, new THREE.BoxGeometry(0.02, y1 - 0.1, d - 0.12), steel, x1 + 0.004, (y1 + 0.1) / 2, -0.01);
  for (const [y, colors] of [[top - 0.3, [0x2f9e58, null, 0xe8e6e1, 0xd9622b, null, 0x23262c, null]], [top - 0.56, [null, 0x3b6fd1, 0x9a9da3, null, 0xe2b93b, null, null]]] as [number, (number | null)[]][]) {
    for (const z of [d / 2 - 0.07, d / 2 - 0.2]) rod(g, V(x0, y, z), V(x1, y, z), 0.009, std({ color: 0x8d9096, roughness: 0.3, metalness: 0.8 }));
    colors.forEach((c, i) => c !== null && spool(kit, g, x0 + 0.06 + i * ((x1 - x0 - 0.12) / (colors.length - 1)), y + 0.085, d / 2 - 0.135, r, sw, c, c === 0x23262c));
  }
  add(g, new THREE.BoxGeometry(x1 - x0, 0.014, d - 0.12), steel, (x0 + x1) / 2, 0.135, -0.01);
}

/**
 * The printer, a Bambu Lab P2S (392 by 406 by 478 mm) with its AMS on top: a grey shell round a dark glass door, the
 * screen on its corner, a lit chamber with the bed and the gantry in it, and four spools under a smoked lid.
 */
function buildPrinter(kit: RoomKit, room: THREE.Object3D) {
  const { add, rod } = kit, g = new THREE.Group(), W = 0.392, D = 0.406, H = 0.478, t = 0.026;
  g.position.set(PRINTER.x, BENCH.top, PRINTER.z);
  room.add(g);
  const grey = std({ color: 0x74767a, roughness: 0.5, metalness: 0.35 }), dark = std({ color: 0x0d0e10, roughness: 0.5 }), steel = std({ color: 0xaeb1b7, roughness: 0.25, metalness: 0.9 });
  const smoke = new THREE.MeshPhysicalMaterial({ color: 0x14161a, transparent: true, opacity: 0.36, roughness: 0.06, clearcoat: 1, depthWrite: false, side: THREE.DoubleSide });
  // The shell, open at the front: a rounded frame, two sides, a floor, a roof and a back.
  const f = new THREE.Shape(), R = 0.022, x = W / 2;
  f.moveTo(-x + R, 0).lineTo(x - R, 0).quadraticCurveTo(x, 0, x, R).lineTo(x, H - R).quadraticCurveTo(x, H, x - R, H).lineTo(-x + R, H).quadraticCurveTo(-x, H, -x, H - R).lineTo(-x, R).quadraticCurveTo(-x, 0, -x + R, 0);
  const iw = x - t, top = H - 0.07;
  f.holes.push(new THREE.Path([[-iw, 0.034], [-iw, top], [iw, top], [iw, 0.034]].map(([a, b]) => new THREE.Vector2(a, b))));
  add(g, new THREE.ExtrudeGeometry(f, { depth: D - 0.02, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2, curveSegments: 8 }), grey, 0, 0.004, -D / 2);
  add(g, new THREE.BoxGeometry(iw * 2, top - 0.034, 0.01), dark, 0, (top + 0.034) / 2, -D / 2 + 0.02, false);
  for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.004, top - 0.034, D - 0.04), dark, s * (iw - 0.002), (top + 0.034) / 2, 0, false);
  // Inside: the bed on its screws, a print half done, the gantry and the head, and the chamber's light.
  add(g, new THREE.BoxGeometry(0.27, 0.012, 0.27), std({ color: 0xc09a4e, roughness: 0.55, metalness: 0.3 }), 0, 0.17, 0);
  for (const [a, b] of [[-0.14, -0.13], [0.14, -0.13], [0, 0.14]] as const) rod(g, V(a, 0.04, b), V(a, top, b), 0.0045, steel, false);
  const print = std({ color: 0x35b56a, roughness: 0.45 });
  add(g, new THREE.CylinderGeometry(0.034, 0.046, 0.075, 6), print, -0.02, 0.213, 0.03);
  add(g, new THREE.TorusGeometry(0.036, 0.004, 6, 6), print, -0.02, 0.25, 0.03, false).rotation.x = Math.PI / 2;
  for (const z of [-0.01, 0.025]) rod(g, V(-iw, 0.345, z), V(iw, 0.345, z), 0.005, steel, false);
  add(g, new THREE.BoxGeometry(0.075, 0.095, 0.07), std({ color: 0x3a3c41, roughness: 0.5 }), 0.03, 0.34, 0.045, false);
  add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.008, 28), dark, 0.03, 0.352, 0.081, false).rotation.x = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(0.006, 0.0025, 0.02, 12), steel, 0.03, 0.284, 0.045, false);
  add(g, new THREE.BoxGeometry(iw * 1.5, 0.006, 0.008), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2, 2.2) }), 0, top - 0.008, D / 2 - 0.045, false);
  const lamp = new THREE.PointLight(0xdfe9ff, 0.12, 0.55, 1.6);
  lamp.position.set(0, top - 0.05, 0.1);
  g.add(lamp);
  // The door, its handle, and the screen standing on the left corner.
  const door = add(g, new THREE.PlaneGeometry(iw * 2 + 0.012, top - 0.026), smoke, 0, (top + 0.034) / 2, D / 2 - 0.012, false);
  door.renderOrder = 3;
  add(g, new THREE.BoxGeometry(0.036, 0.012, 0.014), steel, iw - 0.02, top * 0.63, D / 2 - 0.004);
  const face = picture(320, 190, (c, w, h) => {
    c.fillStyle = "#101216"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#1c2026"; for (const [a, b, p, q] of [[34, 14, 124, 74], [34, 98, 124, 78], [170, 14, 136, 162]] as const) { c.beginPath(); c.roundRect(a, b, p, q, 9); c.fill(); }
    c.fillStyle = "#3fd07b"; c.fillRect(48, 66, 78, 7); c.beginPath(); c.moveTo(238, 62); c.lineTo(276, 126); c.lineTo(200, 126); c.fill();
    c.fillStyle = "#dfe6ee"; c.font = "600 26px sans-serif"; c.fillText("64%", 48, 50); c.font = "18px sans-serif"; c.fillText("220 °C", 48, 130); c.fillText("55 °C", 48, 158);
    c.fillStyle = "#59616c"; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(17, 24 + i * 35, 5, 0, 7); c.fill(); }
  });
  const scr = new THREE.Group();
  scr.position.set(-x + 0.066, H + 0.012, D / 2 + 0.012);
  scr.rotation.x = -0.2;
  g.add(scr);
  add(scr, new THREE.BoxGeometry(0.125, 0.077, 0.011), dark);
  add(scr, new THREE.PlaneGeometry(0.115, 0.067), new THREE.MeshBasicMaterial({ map: face }), 0, 0, 0.0062, false);
  // The AMS: a dark tub, four spools in it, and the smoked lid curved over them.
  const aw = 0.372, ad = 0.28, ah = 0.112, a = new THREE.Group();
  a.position.set(0, H + 0.008, -0.03);
  g.add(a);
  const tub = std({ color: 0x24262a, roughness: 0.45 });
  add(a, new THREE.BoxGeometry(aw, 0.03, ad), tub, 0, 0.015, 0);
  for (const s of [-1, 1]) { add(a, new THREE.BoxGeometry(0.014, ah, ad), tub, s * (aw / 2 - 0.007), ah / 2, 0); const end = add(a, new THREE.CylinderGeometry(ad * 0.42, ad * 0.42, 0.014, 40, 1, false, 0, Math.PI), tub, s * (aw / 2 - 0.007), ah, 0); end.rotation.set(0, 0, Math.PI / 2); }
  add(a, new THREE.BoxGeometry(aw, ah, 0.012), tub, 0, ah / 2, -ad / 2 + 0.006);
  add(a, new THREE.BoxGeometry(aw - 0.02, ah - 0.03, 0.006), smoke, 0, ah / 2 + 0.015, ad / 2 - 0.004, false).renderOrder = 4;
  [0xf0efec, 0x2f5fd0, 0x56b948, 0xe5562c].forEach((c, i) => {
    const sx = -0.128 + i * 0.0855;
    spool(kit, a, sx, 0.122, -0.004, 0.096, 0.062, c, true);
    add(a, new THREE.CylinderGeometry(0.018, 0.026, 0.05, 16), dark, sx, 0.05, ad / 2 - 0.036, false);
  });
  const lid = add(a, new THREE.CylinderGeometry(ad * 0.425, ad * 0.425, aw - 0.028, 48, 1, true, 0, Math.PI), smoke, 0, ah, 0, false);
  lid.rotation.z = Math.PI / 2;
  lid.renderOrder = 4;
  // The filament's white tube, looped from the back of one to the other.
  add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0.12, H + 0.1, -0.17), V(0.2, H + 0.12, -0.24), V(0.225, H - 0.06, -0.25), V(0.17, H - 0.12, -0.2)]), 30, 0.003, 6), std({ color: 0xe9ecef, roughness: 0.4 }));
}

/** To the left: a desk with the computer, two screens and a pair of speakers, mostly out of the light. */
function buildComputer(kit: RoomKit, room: THREE.Object3D) {
  const { add, black } = kit, g = new THREE.Group(), top = 0.74;
  g.position.set(-2.02, 0, 0.0);
  room.add(g);
  const dark = std({ color: 0x15161a, roughness: 0.5 }), cone = std({ color: 0x2b2d33, roughness: 0.7 });
  add(g, new THREE.BoxGeometry(2.0, 0.035, 0.72), dark, 0, top - 0.018, 0);
  for (const x of [-0.95, 0.95]) add(g, new THREE.BoxGeometry(0.05, top - 0.035, 0.62), black, x, (top - 0.035) / 2, 0);
  const wall = picture(640, 270, (c, w, h) => {
    const s = c.createLinearGradient(0, 0, w, h); s.addColorStop(0, "#0b1230"); s.addColorStop(0.55, "#2a2358"); s.addColorStop(1, "#7a4a3a");
    c.fillStyle = s; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) { c.fillStyle = `rgba(255,226,170,${rnd(0.15, 0.9)})`; c.fillRect(rnd(0, w), rnd(0, h), 2, 2); }
    c.strokeStyle = "rgba(240,201,135,.75)"; c.lineWidth = 2.5; c.beginPath(); c.ellipse(w * 0.62, h * 0.48, 92, 34, -0.35, 0, 7); c.stroke();
    c.fillStyle = "#f0c987"; c.beginPath(); c.arc(w * 0.62, h * 0.48, 30, 0, 7); c.fill();
  });
  for (const [x, ry] of [[0.3, -0.14], [-0.42, 0.14]] as const) {
    const m = new THREE.Group();
    m.position.set(x, top + 0.3, -0.16);
    m.rotation.y = ry;
    g.add(m);
    add(m, new THREE.BoxGeometry(0.68, 0.39, 0.024), dark);
    add(m, new THREE.PlaneGeometry(0.66, 0.37), new THREE.MeshBasicMaterial({ map: wall, color: 0xb8b8b8 }), 0, 0, 0.0125, false);
    add(m, new THREE.BoxGeometry(0.05, 0.22, 0.03), dark, 0, -0.2, -0.03);
    add(m, new THREE.BoxGeometry(0.24, 0.012, 0.18), dark, 0, -0.294, 0);
  }
  for (const x of [0.83, -0.88]) {
    add(g, new THREE.BoxGeometry(0.19, 0.3, 0.22), dark, x, top + 0.15, -0.06);
    for (const [y, r] of [[0.105, 0.07], [0.235, 0.03]] as const) {
      add(g, new THREE.TorusGeometry(r, 0.006, 8, 36), black, x, top + y, 0.052, false);
      const c = add(g, new THREE.SphereGeometry(r, 28, 10, 0, Math.PI * 2, 0, 0.9), cone, x, top + y, 0.053 - r * 0.6, false);
      c.rotation.x = Math.PI / 2;
    }
    add(g, new THREE.SphereGeometry(0.003, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), x, top + 0.02, 0.052, false);
  }
  add(g, new THREE.BoxGeometry(0.42, 0.014, 0.14), std({ color: 0x24262c, roughness: 0.6 }), 0.0, top + 0.007, 0.2);
  // The tower on the floor, a little light in its side.
  add(g, new THREE.BoxGeometry(0.22, 0.48, 0.46), dark, 0.72, 0.24, 0.02);
  for (const y of [0.13, 0.26, 0.39]) add(g, new THREE.TorusGeometry(0.052, 0.004, 6, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 0.8, 1.4) }), 0.72, y, 0.253, false);
}

/* ── the cat ── */

export interface CatStep {
  x: number;
  z: number;
  heading: number;
  mode: PetMode;
  /** Metres a second. */
  speed: number;
  /** 0 to 1: how far the raised paw is out. */
  paw: number;
  /** 0 to 1: looking up at the plants. */
  up: number;
}
interface Beat { x: number; z: number; mode: PetMode; stay: number; paws?: number; face?: number; up?: number }
const PACE = 0.42;
/**
 * What Myshka does here, round and round: in by the hall, a look at the plants, now and then a paw at one, a nap in his
 * bed, and off again. `t` is seconds since the page opened; `first` puts him in his bed for a page that keeps still.
 */
export function catRounds(bed: { x: number; z: number }): (t: number) => CatStep {
  const beats: Beat[] = [
    { x: -1.5, z: 3.6, mode: "idle", stay: 1.5 },
    { x: -0.72, z: 1.1, mode: "idle", stay: 1.4, face: 2.75, up: 0.6 },
    { x: -0.36, z: 0.5, mode: "sit", stay: 9, face: 2.2, up: 1, paws: 2 },
    { x: bed.x, z: bed.z, mode: "nap", stay: 26, face: -0.7 },
    { x: -0.34, z: 0.86, mode: "groom", stay: 8, face: 0.5 },
    { x: -0.5, z: 0.52, mode: "sit", stay: 7, face: 2.3, up: 1, paws: 1 },
    { x: -0.62, z: 0.95, mode: "sit", stay: 7, face: 0.2 },
    { x: -1.5, z: 3.6, mode: "idle", stay: 16 },
  ];
  const legs = beats.map((b, i) => { const n = beats[(i + 1) % beats.length]!, d = Math.hypot(n.x - b.x, n.z - b.z); return { b, n, d, walk: d / PACE, turn: Math.atan2(n.x - b.x, n.z - b.z) }; });
  const round = legs.reduce((s, l) => s + l.b.stay + l.walk, 0), ease = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };
  const swing = (a: number, b: number, k: number) => a + (((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
  return (t) => {
    let at = ((t % round) + round) % round, i = 0;
    while (at >= legs[i]!.b.stay + legs[i]!.walk && i < legs.length - 1) at -= legs[i]!.b.stay + legs[i++]!.walk;
    const { b, n, walk, turn } = legs[i]!, came = legs[(i + legs.length - 1) % legs.length]!.turn, face = b.face ?? came;
    if (at < b.stay) {
      // He turns to what he came for, and back to the way out at the end.
      const heading = swing(swing(came, face, ease(at / 0.9)), turn, ease((at - b.stay + 0.6) / 0.6)), calm = ease((at - 1) / 0.8) * ease((b.stay - 0.8 - at) / 0.6);
      let paw = 0;
      for (let k = 0; k < (b.paws ?? 0); k++) { const s = at - 3.2 - k * 3; if (s > 0 && s < 1.5) paw = Math.sin((s / 1.5) * Math.PI) * (0.72 + 0.28 * Math.sin(s * 17)); }
      return { x: b.x, z: b.z, heading, mode: b.mode, speed: 0, paw, up: (b.up ?? 0) * calm };
    }
    const k = (at - b.stay) / walk;
    return { x: lerp(b.x, n.x, k), z: lerp(b.z, n.z, k), heading: turn, mode: "walk", speed: PACE, paw: 0, up: 0 };
  };
}
