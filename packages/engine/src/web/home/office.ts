import * as THREE from "three";
import { dayLevel, glowLevel, sunAt } from "./daylight.ts";
import { SIDE_WALL } from "./officePlan.ts";
import { Leaves, V, clamp, leafGeo, lerp, picture, rnd, veins, type LeafShape } from "./leaves.ts";

/**
 * The office at home as Nikita described it (#1352, #1366), shared by the pages that stand in it: the 3D printer's bench
 * under the windows, wood on a black frame, with rails of spools under the top and black drawers down the right; a wall
 * hard against it on that side; the computer and its speakers to the left. The plants page and the Workshop both build
 * it from here, so it is one room. In metres. A generic set drawn in code: no plan, no address and no photo of the home
 * is in the repo. A wall steps aside when the camera goes behind it.
 */

/** The top of the printer's bench. */
export const BENCH = { top: 0.8, w: 1.42, d: 1.0, z: 0.1 } as const;
/** The printer stands on the right of it. */
export const PRINTER = { x: 0.41, z: 0.02 } as const;
/** The plants beside it, and how big they stand there next to how they are drawn on their own. */
export const BESIDE_PRINTER = { snake: { x: -0.47, z: 0.12, scale: 0.83 }, zz: { x: -0.06, z: 0.2, scale: 0.72 } } as const;
/** The two pairs of rails under the top: where a spool's middle goes, and how far they run. */
export const RAILS = { x0: -0.66, x1: 0.216, z: BENCH.z + BENCH.d / 2 - 0.135, y: [BENCH.top - 0.215, BENCH.top - 0.475] } as const;
/** The wall on the right, and the back one the windows are in. */
export { SIDE_WALL } from "./officePlan.ts";
export const BACK = -0.42;
export const TALL = 3.66;

export interface RoomKit {
  add: (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x?: number, y?: number, z?: number, shadow?: boolean) => THREE.Mesh;
  rod: (parent: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, shadow?: boolean) => THREE.Mesh;
  black: THREE.Material;
}

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);

/** The plaster on the walls and the boards on the floor. */
export function finishes(): { plaster: THREE.Texture; boards: THREE.Texture } {
  const plaster = picture(512, 512, (x, w, h) => {
    x.fillStyle = "#808080"; x.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) { const v = rnd() > 0.5 ? 255 : 0; x.fillStyle = `rgba(${v},${v},${v},.07)`; x.beginPath(); x.ellipse(rnd(0, w), rnd(0, h), rnd(2, 11), rnd(1, 5), rnd(0, 3), 0, 7); x.fill(); }
  }, false);
  plaster.wrapS = plaster.wrapT = THREE.RepeatWrapping; plaster.repeat.set(9, 5);
  const boards = picture(1024, 1024, (x, w, h) => {
    for (let r = 0; r < 8; r++) {
      const off = rnd(0, w);
      for (let k = -1; k < 2; k++) {
        const t = rnd(74, 98), y = (r * h) / 8;
        x.fillStyle = `rgb(${t + 6},${t - 2},${t - 5})`; x.fillRect(off + (k * w) / 1.4, y, w / 1.4, h / 8);
        for (let i = 0; i < 46; i++) { x.fillStyle = `rgba(${rnd() > 0.5 ? "20,16,16" : "150,138,132"},.12)`; x.fillRect(off + (k * w) / 1.4 + rnd(0, 500), y + rnd(0, h / 8), rnd(60, 380), rnd(1, 3)); }
        x.fillStyle = "rgba(0,0,0,.55)"; x.fillRect(off + (k * w) / 1.4, y, 2, h / 8);
      }
      x.fillStyle = "rgba(0,0,0,.5)"; x.fillRect(0, (r * h) / 8, w, 2);
    }
  });
  boards.wrapS = boards.wrapT = THREE.RepeatWrapping; boards.repeat.set(4, 4);
  return { plaster, boards };
}

/** Where the garage across the way stands in the picture below, in shares of it from the left and from the foot. */
export const GARAGE = { left: 0.26, right: 0.78, top: 0.395 };
/**
 * Straight across: a made-up parking garage whose upper decks are level with the windows. Open
 * concrete decks with parked cars behind the rails, tubes along the ceilings that carry it after dark. Its own dice, so
 * nothing drawn after it changes.
 */
function garage(x: CanvasRenderingContext2D, w: number, h: number, mix: (n: number[], d: number[], g: number[]) => string, night: number) {
  const x0 = GARAGE.left * w, x1 = GARAGE.right * w, top = (1 - GARAGE.top) * h, DECK = 86, RAIL = 29, BAY = 124;
  let seed = 7;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const concrete = (k: number) => mix([30 * k, 31 * k, 38 * k], [172 * k, 168 * k, 160 * k], [112 * k, 92 * k, 92 * k]);
  const paint = [[196, 200, 204], [58, 62, 70], [128, 34, 34], [44, 74, 112], [150, 152, 154], [226, 226, 222], [70, 84, 72]];
  x.fillStyle = concrete(0.92);
  x.fillRect(x0, top, x1 - x0, h - top);
  for (let y = top + RAIL; y < h; y += DECK) {
    // The deck behind the rail: dark by day, lit from its own ceiling at night.
    const open = DECK - RAIL, g = x.createLinearGradient(0, y, 0, y + open);
    g.addColorStop(0, mix([150, 144, 122], [66, 68, 72], [128, 112, 98])); g.addColorStop(0.35, mix([104, 99, 86], [50, 52, 56], [84, 74, 72])); g.addColorStop(1, mix([62, 60, 58], [36, 38, 42], [48, 44, 48]));
    x.fillStyle = g; x.fillRect(x0, y, x1 - x0, open);
    for (let bx = x0 + 12; bx < x1 - 50; bx += BAY / 2) {
      x.fillStyle = `rgba(255,250,232,${lerp(0.34, 0.95, night)})`; x.fillRect(bx + 12, y + 6, 28, 2.5);
      if (dice() < 0.3) continue;
      // A car nosed up to the rail: the roof, the glass, and what shows of the hood.
      const c = paint[(dice() * paint.length) | 0]!, k = lerp(0.62, 0.5, night), tall = dice() < 0.4 ? 7 : 0, cx = bx + dice() * 9, foot = y + open, body = `rgb(${c.map((v) => Math.round(v * k)).join(",")})`;
      x.fillStyle = body; x.beginPath(); x.roundRect(cx, foot - 17, 48, 19, 5); x.fill(); x.beginPath(); x.roundRect(cx + 6, foot - 31 - tall, 36, 20 + tall, 6); x.fill();
      x.fillStyle = mix([24, 26, 32], [40, 48, 58], [36, 34, 42]); x.beginPath(); x.roundRect(cx + 10, foot - 27 - tall, 28, 11 + tall * 0.5, 3); x.fill();
      x.fillStyle = "rgba(255,255,255,.12)"; x.fillRect(cx + 11, foot - 30 - tall, 26, 1.5);
    }
    for (let bx = x0; bx <= x1; bx += BAY) { x.fillStyle = concrete(0.8); x.fillRect(bx - 5, y, 10, open); x.fillStyle = concrete(0.66); x.fillRect(bx + 3, y, 2, open); }
    x.fillStyle = "rgba(0,0,0,.28)"; x.fillRect(x0, y, x1 - x0, 5);
  }
  // Two lamps and a stair tower on the open top deck.
  x.fillStyle = concrete(0.86); x.fillRect(x1 - 96, top - 58, 74, 60); x.fillStyle = concrete(1.05); x.fillRect(x1 - 100, top - 62, 82, 6);
  x.fillStyle = mix([150, 142, 116], [92, 108, 122], [140, 120, 104]); x.fillRect(x1 - 82, top - 46, 46, 30);
  for (const u of [0.24, 0.62]) {
    const px = lerp(x0, x1, u);
    x.fillStyle = mix([20, 21, 26], [70, 72, 76], [48, 44, 50]); x.fillRect(px - 2, top - 74, 4, 76); x.fillRect(px - 20, top - 75, 40, 4);
    x.fillStyle = `rgba(255,246,222,${lerp(0.2, 1, night)})`; x.fillRect(px - 20, top - 71, 14, 3); x.fillRect(px + 6, top - 71, 14, 3);
  }
  for (let y = top; y < h; y += DECK) {
    x.fillStyle = concrete(1); x.fillRect(x0 - 5, y, x1 - x0 + 10, RAIL);
    x.fillStyle = concrete(1.12); x.fillRect(x0 - 5, y, x1 - x0 + 10, 4);
    x.fillStyle = concrete(0.8); x.fillRect(x0 - 5, y + RAIL - 4, x1 - x0 + 10, 4);
    for (let bx = x0 + BAY; bx < x1; bx += BAY) x.fillRect(bx - 1, y + 4, 2, RAIL - 8);
  }
}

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
    garage(x, w, h, mix, clamp(1 - day - dusk * 0.4, 0, 1));
    trees(eye + 150, 30, 110);
    // Street lamps, once it is dark.
    if (day < 0.4) for (let i = 0; i < 44; i++) { const px = rnd(0, w), y = eye + rnd(40, 200), g = x.createRadialGradient(px, y, 0, px, y, 15); g.addColorStop(0, "rgba(255,206,130,.75)"); g.addColorStop(1, "rgba(255,190,110,0)"); x.fillStyle = g; x.fillRect(px - 15, y - 15, 30, 30); }
  });
  return new THREE.MeshBasicMaterial({ map, fog: false, color: new THREE.Color().setScalar(lerp(0.9, 0.62, day)) });
}

/** A black-framed window or glazed door in the plane x/y, its foot at y0. */
export function glazing({ add, black }: RoomKit, g: THREE.Object3D, w: number, y0: number, y1: number, bars: number[], cross?: number) {
  const h = y1 - y0, f = 0.05;
  for (const x of [-w / 2 + f / 2, w / 2 - f / 2, ...bars]) add(g, new THREE.BoxGeometry(f * (Math.abs(x) > w / 2 - f ? 1 : 0.7), h, 0.06), black, x, y0 + h / 2, 0);
  for (const y of [y0 + f / 2, y1 - f / 2, ...(cross ? [cross] : [])]) add(g, new THREE.BoxGeometry(w, f, 0.06), black, 0, y, 0);
  const pane = add(g, new THREE.PlaneGeometry(w, h), new THREE.MeshPhysicalMaterial({ color: 0xdfeaf2, transparent: true, opacity: 0.09, roughness: 0.04, metalness: 0.2, depthWrite: false, side: THREE.DoubleSide }), 0, y0 + h / 2, 0, false);
  pane.receiveShadow = false;
}

export interface Shell {
  day: number;
  sky: THREE.MeshBasicMaterial;
  white: THREE.Material;
  wall(g: THREE.Object3D, x0: number, x1: number, holes: [number, number, number, number][], mat?: THREE.Material): void;
  floor(g: THREE.Object3D, x0: number, x1: number): void;
  flank(g: THREE.Object3D, x: number, out: 1 | -1): { s: THREE.Group; at: (d: number) => number };
  /** Puts away the walls the camera has gone behind; `x` in the set's own metres. */
  step(x: number): void;
}
/** His walls are white (Nikita, 2026-12-23): the same plain warm white as the 3D house. */
export const WALL_WHITE = 0xf4f2ee;
/** What every room of the set is put up with: walls with holes in them, floors, and the hour outside (`over` a place, else where he is). */
export function shell({ add }: RoomKit, { plaster, boards, now = new Date(), over }: { plaster: THREE.Texture; boards: THREE.Texture; now?: Date; over?: { lat: number; lon: number } }): Shell {
  const alt = sunAt(now, over?.lat, over?.lon).alt, day = dayLevel(alt), sky = outside(day, glowLevel(alt));
  const paint = std({ color: WALL_WHITE, roughness: 0.9, bumpMap: plaster, bumpScale: 0.7 }), white = std({ color: 0xfbfaf7, roughness: 0.6 });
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
    s.userData.side = true;
    g.add(s);
    sides.push({ g: s, x: x + g.position.x, out });
    // Along it, `at(d)` is d metres out from the back wall.
    return { s, at: (d: number) => out * d };
  };
  return {
    day, sky, white, wall, floor, flank,
    step(x) {
      for (const w of sides) w.g.visible = w.out > 0 ? x < w.x - 0.03 : x > w.x + 0.03;
    },
  };
}

/**
 * The office's walls, windows, bench and computer, in `office`. `left` is how far the window wall runs, and `open` where its
 * windows are, when his own plan says (officePlan.ts); then there is a wall at that end too. `spools: false`
 * leaves the rails empty, for a page that knows what is really on them. Returns the two screens, left then right.
 */
export function buildOffice(kit: RoomKit, { wall, floor, flank, sky, white }: Shell, office: THREE.Object3D, { left = -4.2, open: own, spools = true }: { left?: number; open?: readonly (readonly [number, number])[]; spools?: boolean } = {}): THREE.Mesh[] {
  const { add, black } = kit, WALL = SIDE_WALL;
  floor(office, left, WALL);
  {
    const back = new THREE.Group();
    back.position.z = BACK;
    office.add(back);
    const open = own ?? ([[-3.9, -2.1], [-1.94, -0.72], [-0.62, 0.6]] as const);
    wall(back, left, WALL, open.map(([a, b]) => [a, b, 0.92, 2.4]));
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
    const d = std({ color: 0xeeebe5, roughness: 0.55 });
    for (const k of [0, 1]) add(s, new THREE.BoxGeometry(0.78, 2.2, 0.03), d, at(1.75 + k * 0.8), 1.1, 0.012, false);
    for (const k of [0, 1]) add(s, new THREE.BoxGeometry(0.02, 0.3, 0.02), black, at(2.06 + k * 0.18), 1.05, 0.035, false);
  }
  if (own) wall(flank(office, left, -1).s, -9, 0, []);
  buildBench(kit, office, spools);
  return buildComputer(kit, office);
}

/** A spool lying on its side along x: two flanges, and the filament wound between them. */
export function spool({ add, black }: RoomKit, g: THREE.Object3D, x: number, y: number, z: number, r: number, w: number, color: number, clear = false) {
  const disc = clear ? std({ color: 0xc9ced3, roughness: 0.4, transparent: true, opacity: 0.55 }) : black;
  for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(r, r, 0.004, 36), disc, x + (s * w) / 2, y, z).rotation.z = Math.PI / 2;
  add(g, new THREE.CylinderGeometry(r * 0.84, r * 0.84, w - 0.004, 36), std({ color, roughness: 0.42 }), x, y, z).rotation.z = Math.PI / 2;
  // The lines of the winding, seen when it catches the light.
  for (let i = 1; i < 6; i++) add(g, new THREE.TorusGeometry(r * 0.842, 0.0012, 5, 36), std({ color, roughness: 0.3 }), x - w / 2 + (i * w) / 6, y, z, false).rotation.y = Math.PI / 2;
}

/** A printer's bench: a wood top on a black frame, rails of spools under it, black drawers down the right. */
function buildBench(kit: RoomKit, room: THREE.Object3D, spools: boolean) {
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
    if (spools) colors.forEach((c, i) => c !== null && spool(kit, g, x0 + 0.06 + i * ((x1 - x0 - 0.12) / (colors.length - 1)), y + 0.085, d / 2 - 0.135, r, sw, c, c === 0x23262c));
  }
  add(g, new THREE.BoxGeometry(x1 - x0, 0.014, d - 0.12), steel, (x0 + x1) / 2, 0.135, -0.01);
}

/** To the left: a desk with the computer, two screens and a pair of speakers, mostly out of the light. */
function buildComputer(kit: RoomKit, room: THREE.Object3D): THREE.Mesh[] {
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
  const screens: THREE.Mesh[] = [];
  for (const [x, ry] of [[0.3, -0.14], [-0.42, 0.14]] as const) {
    const m = new THREE.Group();
    m.position.set(x, top + 0.3, -0.16);
    m.rotation.y = ry;
    g.add(m);
    add(m, new THREE.BoxGeometry(0.68, 0.39, 0.024), dark);
    screens.unshift(add(m, new THREE.PlaneGeometry(0.66, 0.37), new THREE.MeshBasicMaterial({ map: wall, color: 0xb8b8b8 }), 0, 0, 0.0125, false));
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
  return screens;
}

/* ── the two plants beside the printer ── */

export const OFFICE_SKIN = {
  snake: () => picture(160, 640, (x, w, h) => {
    x.fillStyle = "#5f7f58"; x.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += rnd(12, 24)) {
      x.strokeStyle = `rgba(${22 + rnd(0, 14)},${56 + rnd(0, 14)},38,.92)`; x.lineWidth = rnd(5, 12);
      x.beginPath(); x.moveTo(0, y);
      for (let px = 0; px <= w; px += 7) x.lineTo(px, y + Math.sin(px * 0.09 + y) * 4 + rnd(-5, 5));
      x.stroke();
    }
    for (const e of [0, w - 9]) { x.fillStyle = "#a3b95a"; x.fillRect(e, 0, 9, h); }
  }),
  zz: () => picture(128, 256, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#174f22"); g.addColorStop(0.49, "#21652b"); g.addColorStop(0.51, "#13451d"); g.addColorStop(1, "#1a5524");
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    veins(x, w, h, 9, "rgba(120,185,90,.2)", 1, 0.2);
  }),
};
const SHAPE: Record<"sword" | "almond", LeafShape> = {
  sword: { w: (t: number) => 0.052 * (0.62 + 1.1 * Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.12))) * Math.pow(1 - t, 0.42), lobe: 0, fold: 0.7, curl: 0.03, wave: 0.004 },
  almond: { w: (t: number) => 0.235 * Math.pow(Math.sin(Math.PI * clamp(0.04 + t * 0.96, 0, 1)), 0.85), lobe: 0, fold: 0.35, curl: 0.16 },
};
/** Smaug: four tall blades. */
export function snakeLeaves(g: THREE.Object3D, mat: THREE.Material) {
  const L = new Leaves();
  for (const [a, lean, s, x] of [[0.2, 0.06, 0.74, 0.024], [2.9, 0.08, 0.7, -0.024], [3.4, 0.2, 0.57, -0.044], [0.1, 0.24, 0.5, 0.046]] as [number, number, number, number][]) {
    const out = V(Math.cos(a), 0, Math.sin(a) * 0.5);
    L.put(V(x, 0.125, out.z * 0.03), V(0, 1, 0).addScaledVector(out, lean), V(rnd(-0.35, 0.35), 0, 1), s, rnd(0.85, 1.15));
  }
  L.build(g, leafGeo(SHAPE.sword, 8, 34), mat);
}
/** Lady ZZ: arching stems, their leaves in pairs. */
export function zzLeaves({ add }: Pick<RoomKit, "add">, g: THREE.Object3D, mat: THREE.Material, stem: THREE.Material) {
  const L = new Leaves();
  for (const [a, reach, up] of [[2.7, 0.16, 0.36], [0.5, 0.15, 0.36], [1.6, 0.05, 0.3], [3.6, 0.17, 0.2], [5.8, 0.18, 0.22], [1.0, 0.12, 0.2], [4.7, 0.08, 0.33]] as [number, number, number][]) {
    const out = V(Math.cos(a), 0, Math.sin(a) * 0.8), c = new THREE.CatmullRomCurve3([out.clone().multiplyScalar(0.03).setY(0.14), out.clone().multiplyScalar(0.03 + reach * 0.3).setY(0.14 + up * 0.5), out.clone().multiplyScalar(0.03 + reach).setY(0.14 + up)]);
    add(g, new THREE.TubeGeometry(c, 24, 0.0046, 7), stem);
    const n = Math.round(up * 13) + 2;
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const t = 0.26 + (0.74 * i) / (n - 1), at = c.getPointAt(t), al = c.getTangentAt(t), sd = al.clone().cross(V(0, 0.2, 1)).normalize().multiplyScalar(s);
      L.put(at, al.clone().multiplyScalar(lerp(0.5, 1.5, t) * rnd(0.8, 1.25)).add(sd), V(rnd(-0.3, 0.3), rnd(0.2, 0.9), 1).addScaledVector(sd, -0.2), lerp(0.13, 0.105, t) * rnd(0.88, 1.12), i > n - 2 && up > 0.32 ? "#d9f0a0" : rnd(0.8, 1.15));
    }
  }
  L.build(g, leafGeo(SHAPE.almond, 6, 10), mat);
}
/** The tall green lamp in the corner behind the bench. */
export function greenLamp({ add }: Pick<RoomKit, "add">, office: THREE.Object3D): THREE.Mesh {
  return add(office, new THREE.CylinderGeometry(0.02, 0.02, 1.5, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.06, 0.5, 0.17) }), -0.86, 0.9, -0.3, false);
}
