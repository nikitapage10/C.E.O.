import * as THREE from "three";
import { basin, curtain, cushion } from "./bedding.ts";
import { Foliage, leafMat } from "./leafKit.ts";
import { ramp, softSheet } from "./finish.ts";
import type { Kind, Spot } from "./data.ts";
import type { GymGeo } from "./gymKit.ts";
import { RISE } from "./style.ts";

/**
 * The home's furniture and pet devices in 3D (#747), the way gymKit.ts models the Gym: a few primitives each, in the
 * night-interior look (black flat-front cabinets, white stone tops, stainless appliances, white sanitaryware, glass).
 * Each model is built along its local X (the run along the wall it stands against), its back at local +Z (the wall),
 * its front at -Z (the room), on the floor at its middle, and sized to the plan's footprint. house.ts turns it so its
 * back meets the nearest wall.
 */

export const HOME_MODELS = new Set<Kind>([
  "counter", "range", "fridge", "island", "sofa", "cattree", "lamp", "shower", "tub", "wc", "vanity",
  "towelbar", "litterbox", "coatrack", "tunnel", "greenhouse", "bowls", "sideboard", "upper", "dj", "art", "espresso",
  // #1022: no more plain boxes for these.
  "minifridge", "projector", "rail", "coffeebar", "cupshelf", "bin", "accent",
  // #1044: the Studio's workstation and the small desk beside it.
  "desk", "monitor", "tower", "speaker", "printer", "potplant",
  // #1060: the coffee things, the balcony's patio set, the bedroom's dresser with its mirror.
  "coffeekit", "patiochair", "patiotable", "dresser",
  // 2026-12-23: the kitchen and the laundry off his photo and floor plan.
  "sink", "pantry", "toaster", "washer", "heater",
]);

export interface HomeMats {
  black: THREE.MeshStandardMaterial;
  /** The kitchen's flat cabinet doors: charcoal, light enough that the gaps between them show at night. */
  door: THREE.MeshStandardMaterial;
  soft: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  marble: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  /** Brushed silver that reads light even with nothing to reflect (#1044: the kitchen bin). */
  silver: THREE.MeshStandardMaterial;
  /** Warm brown wood (#1044: the Studio's desks). */
  wood: THREE.MeshStandardMaterial;
  chrome: THREE.MeshStandardMaterial;
  glass: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
  green: THREE.MeshBasicMaterial;
  /**
   * The kitchen island's under-light (#1085, #1122): the green strip tucked under the countertop's lip, the light it
   * washes down the island's sides, and the soft spill on the floor round it. The house turns it on and off with the
   * real light and colours it the Studio lamps' green (house.ts `setLights`); lit until the lights are read.
   */
  underglow: THREE.MeshBasicMaterial;
  underwash: THREE.MeshBasicMaterial;
  underhalo: THREE.MeshBasicMaterial;
  warm: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  grey: THREE.MeshStandardMaterial;
  leaf: THREE.MeshStandardMaterial;
  /** A mirror's glass (#1060: the dresser's): pale and bright, so it reads as a mirror with nothing to reflect. */
  mirror: THREE.MeshStandardMaterial;
  /** White outdoor cushions (#1060: the patio chairs), a touch of their own light so they read white out in the dark. */
  cushion: THREE.MeshStandardMaterial;
  /** Syrup bottles (#1060): caramel and vanilla. */
  caramel: THREE.MeshStandardMaterial;
  vanilla: THREE.MeshStandardMaterial;
  /** The canvases' picture (#764): black-and-white trees and mountains, drawn here, no image file. */
  art: THREE.MeshStandardMaterial;
}

/**
 * One black-and-white picture of trees and mountains (#764), drawn on a canvas: a pale sky, three ranges of peaks
 * fading into mist, snow on the far ones, and a dark line of pines along the bottom. Seeded, so it is the same each time.
 */
export function drawArt(c: HTMLCanvasElement) {
  const W = (c.width = 1000), H = (c.height = 600);
  const x = c.getContext("2d");
  if (!x) return;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const sky = x.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#f4f4f2");
  sky.addColorStop(0.55, "#d9d9d6");
  sky.addColorStop(1, "#bdbdba");
  x.fillStyle = sky;
  x.fillRect(0, 0, W, H);
  const range = (base: number, amp: number, step: number, tone: string, snow: boolean) => {
    const pts: [number, number][] = [];
    for (let px = -step; px <= W + step; px += step * (0.6 + rnd() * 0.8)) pts.push([px, base - amp * (0.35 + rnd() * 0.65)]);
    x.beginPath();
    x.moveTo(-step, H);
    for (const [px, py] of pts) x.lineTo(px, py);
    x.lineTo(W + step, H);
    x.closePath();
    x.fillStyle = tone;
    x.fill();
    if (snow)
      for (const [px, py] of pts)
        if (py < base - amp * 0.6) {
          x.beginPath();
          x.moveTo(px, py);
          x.lineTo(px - 18, py + 26);
          x.lineTo(px - 4, py + 20);
          x.lineTo(px + 6, py + 30);
          x.lineTo(px + 20, py + 24);
          x.closePath();
          x.fillStyle = "rgba(250,250,248,0.9)";
          x.fill();
        }
    const mist = x.createLinearGradient(0, base - 30, 0, base + 60);
    mist.addColorStop(0, "rgba(235,235,232,0)");
    mist.addColorStop(1, "rgba(235,235,232,0.55)");
    x.fillStyle = mist;
    x.fillRect(0, base - 30, W, 90);
  };
  range(300, 210, 90, "#9a9a98", true);
  range(380, 150, 70, "#6c6c6b", true);
  range(460, 110, 55, "#3e3e3e", false);
  // The pines: stacked triangles on a dark bank.
  x.fillStyle = "#121212";
  x.fillRect(0, 540, W, 60);
  for (let px = -10; px < W + 20; px += 14 + rnd() * 22) {
    const h = 70 + rnd() * 120, w = h * (0.28 + rnd() * 0.08), base = 548 + rnd() * 20;
    x.fillStyle = rnd() > 0.5 ? "#0c0c0c" : "#1c1c1c";
    for (let k = 0; k < 4; k++) {
      const top = base - h + (k * h) / 5, bot = base - h + ((k + 1.6) * h) / 5, ww = w * (0.45 + k * 0.2);
      x.beginPath();
      x.moveTo(px, top);
      x.lineTo(px - ww / 2, bot);
      x.lineTo(px + ww / 2, bot);
      x.closePath();
      x.fill();
    }
    x.fillRect(px - 1.5, base - 6, 3, 10);
  }
  // A fine grain, like a print.
  for (let i = 0; i < 9000; i++) {
    const v = Math.floor(rnd() * 255);
    x.fillStyle = `rgba(${v},${v},${v},0.05)`;
    x.fillRect(rnd() * W, rnd() * H, 1.4, 1.4);
  }
}

/**
 * The island's floor glow (#1085): a canvas the size of the island plus `pad` on every side, white where the island
 * stands and fading smoothly to clear at the pad's edge, so the additive green reads as diffused light on the floor.
 */
export function islandGlow(L: number, D: number, pad: number, px = 128): THREE.DataTexture {
  const W = L + pad * 2, H = D + pad * 2;
  return softSheet(px, Math.max(16, Math.round((px * H) / W)), (u, v) => {
    const dx = Math.max(0, Math.abs(u - 0.5) * W - L / 2), dy = Math.max(0, Math.abs(v - 0.5) * H - D / 2);
    return Math.pow(1 - Math.min(1, Math.hypot(dx, dy) / pad), 2.2);
  });
}

/**
 * The Studio's floor lamps' green (#1122), the island's under-light's colour until the lamps say their own: Nikita,
 * 2026-11-13, the island read paler than the Studio's green; it should be the same saturated green.
 */
export const STUDIO_GREEN = 0x00ff3c;

/** A side's wash (#1122): bright at the top, under the lip, fading to nothing towards the floor. */
export const islandWash = (px = 64): THREE.DataTexture => softSheet(4, px, (_, v) => ramp([[0, 0.95], [0.18, 0.55], [0.55, 0.14], [1, 0]], v));

export function homeMats(): HomeMats {
  const m = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o);
  return {
    black: m({ color: 0x111113, roughness: 0.45 }),
    door: m({ color: 0x6a6a72, roughness: 0.46 }),
    soft: m({ color: 0x18181b, roughness: 0.95 }),
    stone: m({ color: 0xeeece8, roughness: 0.3 }),
    marble: m({ color: 0xe4e3e0, roughness: 0.22, emissive: 0x101012, emissiveIntensity: 0.2 }),
    white: m({ color: 0xf3f3f1, roughness: 0.28 }),
    steel: m({ color: 0xb9bcc0, roughness: 0.28, metalness: 0.85 }),
    silver: m({ color: 0xd2d5da, roughness: 0.32, metalness: 0.25, emissive: 0x2a2c30, emissiveIntensity: 0.35 }),
    wood: m({ color: 0x7a5232, roughness: 0.62 }),
    chrome: m({ color: 0xdfe3e8, roughness: 0.12, metalness: 0.95 }),
    glass: m({ color: 0xd8e6f0, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    screen: m({ color: 0x08090c, roughness: 0.2, emissive: 0x0c1a2e, emissiveIntensity: 1 }),
    green: new THREE.MeshBasicMaterial({ color: 0x39ff7a, transparent: true, opacity: 0.85 }),
    underglow: new THREE.MeshBasicMaterial({ color: STUDIO_GREEN, toneMapped: false }),
    underwash: new THREE.MeshBasicMaterial({ color: STUDIO_GREEN, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide }),
    underhalo: new THREE.MeshBasicMaterial({ color: STUDIO_GREEN, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    warm: m({ color: 0xfff1d6, roughness: 0.4, emissive: 0xffd29a, emissiveIntensity: 1.2 }),
    dark: m({ color: 0x050506, roughness: 0.6 }),
    grey: m({ color: 0x8a8d92, roughness: 0.6 }),
    leaf: leafMat(),
    mirror: m({ color: 0xc9d3e2, roughness: 0.05, metalness: 0.9, emissive: 0x5a6578, emissiveIntensity: 0.45 }),
    cushion: m({ color: 0xf4f4f2, roughness: 0.85, emissive: 0x9a9a98, emissiveIntensity: 0.35 }),
    caramel: m({ color: 0xa8641e, roughness: 0.25, emissive: 0x3a1e06, emissiveIntensity: 0.4 }),
    vanilla: m({ color: 0xf1e3c0, roughness: 0.3, emissive: 0x3a3424, emissiveIntensity: 0.3 }),
    art: artMat(),
  };
}

function artMat(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, emissive: 0xffffff, emissiveIntensity: 0.12 });
  if (typeof document === "undefined") return mat;
  const c = document.createElement("canvas");
  drawArt(c);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  mat.map = tex;
  mat.emissiveMap = tex;
  return mat;
}

export function disposeHomeMats(m: HomeMats) {
  m.art.map?.dispose();
  m.leaf.map?.dispose();
  m.underhalo.map?.dispose();
  m.underwash.map?.dispose();
  for (const v of Object.values(m)) v.dispose();
}

/** A furniture model: L along the wall, D into the room, H tall, lifted `lift` off the floor. Null: draw it as a box. */
export function homeModel(G: GymGeo, M: HomeMats, k: Kind, L: number, D: number, H: number, lift: number): THREE.Group | null {
  const g = new THREE.Group();
  const b = (mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => G.b(g, mat, sx, sy, sz, x, y, z);
  const c = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axis: "x" | "y" | "z" = "y") => G.c(g, mat, r, len, x, y, z, axis);
  const fz = -D / 2;
  // Shapes made for this one piece, not shared: let go of with it.
  const made: THREE.BufferGeometry[] = [];
  g.userData.dispose = () => made.forEach((x) => x.dispose());
  /** A turned shape squeezed to an oval: `rx` by `rz`, its profile as [how far out of 1, height]. */
  const oval = (mat: THREE.Material, rx: number, rz: number, profile: readonly (readonly [number, number])[], x: number, y: number, z: number) => {
    const geo = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), 28), o = new THREE.Mesh(geo, mat);
    made.push(geo);
    o.scale.set(rx, 1, rz);
    o.position.set(x, y, z);
    g.add(o);
  };
  // Flat doors across a cabinet's front, a dark gap round each: from `y0` to `y1`, about `wide` each.
  const doors = (y0: number, y1: number, wide: number, z = fz, gap = 0.013) => {
    const n = Math.max(1, Math.round(L / wide));
    for (let i = 0; i < n; i++) b(M.door, L / n - gap, y1 - y0 - gap * 0.6, 0.012, -L / 2 + (L / n) * (i + 0.5), (y0 + y1) / 2, z - 0.004);
  };
  /** Cloth and other shapes that are not blocks (bedding.ts). */
  const lay = (mat: THREE.Material, geos: THREE.BufferGeometry[], x: number, y: number, z: number, tip = 0) => {
    for (const geo of geos) {
      const o = new THREE.Mesh(geo, mat);
      made.push(geo);
      o.position.set(x, y, z);
      o.rotation.x = tip;
      g.add(o);
    }
  };
  /** Plants, built in metres round the model's middle and turned to face the room. */
  const plants = (squash: number, fill: (f: Foliage) => void) => {
    const f = new Foliage(squash);
    fill(f);
    const o = f.mesh(M.leaf);
    made.push(o.geometry);
    o.rotation.y = Math.PI;
    g.add(o);
    return o;
  };
  switch (k) {
    case "counter": {
      // Flat charcoal doors with a drawer over each, set back at the foot, a white stone top, a marble backsplash up to
      // the uppers.
      const foot = 0.04, top = 0.022;
      b(M.dark, L - 0.02, foot, D - 0.08, 0, foot / 2, 0.03);
      b(M.dark, L, H - foot - top, D - 0.03, 0, foot + (H - foot - top) / 2, 0.015);
      doors(foot, H - top - 0.075, 0.42, fz + 0.012);
      doors(H - top - 0.075, H - top - 0.006, 0.42, fz + 0.012);
      b(M.stone, L + 0.004, top, D + 0.01, 0, H - top / 2, -0.005);
      b(M.marble, L, 0.27, 0.012, 0, H + 0.135, D / 2 - 0.006);
      return g;
    }
    case "upper": {
      // Floating charcoal cabinets above the counter, their doors to the top.
      b(M.dark, L, H, D - 0.012, 0, lift + H / 2, 0.006);
      doors(lift, lift + H, 0.3, fz + 0.012);
      return g;
    }
    case "pantry": {
      // The tall cabinet at the run's end: a low door and a high one.
      b(M.dark, L, H, D - 0.012, 0, H / 2, 0.006);
      doors(0.04, H * 0.66, L, fz + 0.012);
      doors(H * 0.66, H, L, fz + 0.012);
      return g;
    }
    case "sink": {
      // An undermount steel sink in the stone, a black gooseneck tap behind it.
      const y = lift + 0.001;
      const bowl = D - 0.09;
      b(M.steel, L, 0.004, bowl, 0, y, fz + bowl / 2);
      b(M.dark, L - 0.04, 0.005, bowl - 0.04, 0, y + 0.001, fz + bowl / 2);
      c(M.steel, 0.02, 0.004, 0, y + 0.004, fz + bowl / 2);
      const z = D / 2 - 0.035;
      c(M.black, 0.016, 0.012, 0, lift + 0.006, z);
      c(M.black, 0.008, 0.17, 0, lift + 0.085, z);
      b(M.black, 0.016, 0.01, 0.14, 0, lift + 0.17, z - 0.064);
      c(M.black, 0.009, 0.04, 0, lift + 0.152, z - 0.13);
      b(M.black, 0.05, 0.007, 0.01, 0.03, lift + 0.04, z);
      return g;
    }
    case "toaster": {
      // A steel toaster oven: its glass door, the handle over it, a column of knobs.
      b(M.steel, L, H, D, 0, lift + H / 2, 0);
      b(M.dark, L * 0.68, H * 0.7, 0.006, -L * 0.1, lift + H * 0.46, fz - 0.002);
      b(M.warm, L * 0.6, 0.004, 0.004, -L * 0.1, lift + H * 0.26, fz - 0.005);
      c(M.chrome, 0.006, L * 0.56, -L * 0.1, lift + H * 0.88, fz - 0.018, "x");
      for (const y of [0.25, 0.5, 0.75]) c(M.black, 0.014, 0.016, L * 0.37, lift + H * y, fz - 0.006, "z");
      return g;
    }
    case "washer": {
      // A dryer stacked on a washer: two round glass doors in chrome rings, a panel over each.
      b(M.white, L, H - 0.02, D, 0, 0.02 + (H - 0.02) / 2, 0);
      b(M.dark, L - 0.04, 0.02, D - 0.06, 0, 0.01, 0);
      b(M.grey, L, 0.005, 0.004, 0, H / 2, fz - 0.001);
      // The house stretches heights: a ring of the same across and up is squashed to match.
      for (const y of [0.24, 0.72]) {
        for (const [mat, r, z] of [[M.chrome, 0.34, 0.006], [M.dark, 0.28, 0.012], [M.glass, 0.24, 0.018]] as const) c(mat, L * r, 0.012, 0, H * y * 0.98, fz - z, "z").scale.z /= RISE;
        b(M.grey, L * 0.86, H * 0.05, 0.004, 0, H * (y + 0.215), fz - 0.002);
        c(M.chrome, 0.018, 0.014, L * 0.26, H * (y + 0.215), fz - 0.008, "z").scale.z /= RISE;
        b(M.screen, L * 0.24, H * 0.024, 0.004, -L * 0.1, H * (y + 0.215), fz - 0.005);
      }
      return g;
    }
    case "heater": {
      // A water heater: a grey tank on its pan, two seams, copper-topped pipes and its small control box.
      const r = Math.min(L, D) / 2;
      c(M.dark, r * 1.08, 0.02, 0, 0.01, 0);
      c(M.grey, r, H - 0.04, 0, 0.02 + (H - 0.04) / 2, 0);
      for (const y of [0.12, 0.9]) c(M.silver, r * 1.01, 0.008, 0, H * y, 0);
      c(M.silver, r * 0.96, 0.016, 0, H - 0.01, 0);
      for (const x of [-1, 1]) c(M.caramel, 0.014, 0.12, x * r * 0.5, H + 0.05, 0);
      b(M.black, 0.09, 0.07, 0.03, 0, H * 0.2, -r - 0.008);
      return g;
    }
    case "range": {
      // A stainless gas range set into the run: the oven's window under a long handle, five knobs, black grates over
      // the burners with a pan on one, and the over-the-range microwave with its curved handle.
      const top = 0.37, z = fz - 0.012;
      b(M.steel, L, top - 0.04, D + 0.02, 0, 0.04 + (top - 0.04) / 2, -0.002);
      b(M.dark, L - 0.03, 0.04, D - 0.06, 0, 0.02, 0.02);
      b(M.dark, L, 0.003, 0.004, 0, 0.095, z - 0.001);
      b(M.dark, L * 0.72, 0.1, 0.004, 0, 0.19, z - 0.001);
      c(M.chrome, 0.009, L * 0.84, 0, 0.283, z - 0.028, "x");
      for (const s of [-1, 1]) b(M.chrome, 0.012, 0.008, 0.028, s * L * 0.38, 0.283, z - 0.014);
      for (let i = 0; i < 5; i++) c(M.black, 0.018, 0.022, (i - 2) * L * 0.18, 0.335, z - 0.01, "z").scale.z /= RISE;
      b(M.dark, L * 0.94, 0.008, D * 0.86, 0, top + 0.004, 0);
      for (const x of [-1, 0, 1])
        for (const [dx, dz, sx, sz] of [[0, 0, 0.012, D * 0.78], [0, -D * 0.2, L * 0.27, 0.012], [0, D * 0.2, L * 0.27, 0.012], [-L * 0.135, 0, 0.01, D * 0.78], [L * 0.135, 0, 0.01, D * 0.78]] as const) b(M.black, sx, 0.012, sz, x * L * 0.3 + dx, top + 0.02, dz);
      c(M.black, 0.085, 0.024, L * 0.27, top + 0.038, -D * 0.18);
      c(M.grey, 0.077, 0.002, L * 0.27, top + 0.0505, -D * 0.18);
      b(M.black, 0.018, 0.01, 0.16, L * 0.27, top + 0.044, -D * 0.18 - 0.15);
      const md = Math.max(0.2, D * 0.72), mz = D / 2 - md;
      b(M.steel, L, 0.17, md, 0, 0.555, D / 2 - md / 2);
      b(M.dark, L * 0.66, 0.115, 0.004, -L * 0.13, 0.558, mz - 0.002);
      b(M.dark, L * 0.17, 0.14, 0.004, L * 0.38, 0.556, mz - 0.002);
      b(M.screen, L * 0.12, 0.014, 0.004, L * 0.38, 0.61, mz - 0.005);
      c(M.chrome, 0.009, 0.12, L * 0.25, 0.556, mz - 0.026);
      return g;
    }
    case "fridge": {
      // A stainless French-door fridge, its freezer drawer below, set into floor-to-ceiling charcoal cabinets.
      const h = Math.max(H, 0.8), tall = 1.04, z = fz - 0.022;
      b(M.dark, L + 0.05, tall, D - 0.012, 0, tall / 2, 0.006);
      for (const s of [-1, 1]) b(M.door, 0.022, tall, D, s * (L / 2 + 0.014), tall / 2, 0);
      for (const s of [-1, 1]) b(M.door, L / 2 - 0.006, tall - h - 0.012, 0.012, (s * L) / 4, (tall + h) / 2 + 0.004, fz - 0.002);
      b(M.dark, L, h, D * 0.96, 0, h / 2, -0.01);
      for (const s of [-1, 1]) b(M.steel, L / 2 - 0.007, h * 0.61 - 0.006, 0.05, (s * L) / 4, h * 0.695, fz - 0.002);
      b(M.steel, L - 0.006, h * 0.36, 0.05, 0, h * 0.2, fz - 0.002);
      for (const s of [-1, 1]) {
        c(M.chrome, 0.011, h * 0.42, s * 0.045, h * 0.66, z - 0.032);
        for (const y of [0.47, 0.85]) b(M.chrome, 0.014, 0.01, 0.034, s * 0.045, h * y, z - 0.016);
      }
      c(M.chrome, 0.011, L * 0.72, 0, h * 0.335, z - 0.032, "x");
      return g;
    }
    case "island": {
      // A white island under a stone top with a real lip (#1122): the green under-light is tucked under the lip's
      // overhang on every side, so you see the glow, not the strip, washing down the island's sides from the top and
      // spilling a little onto the floor round its foot. On and off with the real light.
      const kick = 0.06, lip = 0.035, top = 0.035;
      b(M.white, L, H - kick - top, D, 0, kick + (H - kick - top) / 2, 0);
      b(M.stone, L + lip * 2, top, D + lip * 2, 0, H - top / 2, 0);
      b(M.dark, L - 0.06, kick, D - 0.06, 0, kick / 2, 0);
      // The strip itself, just under the lip, just off the island's face.
      const t = 0.01, y = H - top - t / 2 - 0.002, off = 0.012;
      for (const s of [-1, 1]) {
        b(M.underglow, L + off * 2, t, t, 0, y, s * (D / 2 + off));
        b(M.underglow, t, t, D + off * 2, s * (L / 2 + off), y, 0);
      }
      if (typeof document !== "undefined") {
        M.underwash.map?.dispose();
        M.underwash.map = islandWash();
        M.underwash.needsUpdate = true;
      }
      // The wash down each side, from under the lip to the kick.
      const wh = H - top - kick;
      for (const s of [-1, 1]) {
        const front = new THREE.Mesh(new THREE.PlaneGeometry(L, wh), M.underwash);
        front.position.set(0, kick + wh / 2, s * (D / 2 + 0.003));
        g.add(front);
        const side = new THREE.Mesh(new THREE.PlaneGeometry(D, wh), M.underwash);
        side.rotation.y = Math.PI / 2;
        side.position.set(s * (L / 2 + 0.003), kick + wh / 2, 0);
        g.add(side);
      }
      // What reaches the floor (#1085: diffused, not a green rectangle): fainter now the light is up under the lip.
      const pad = 0.4;
      if (typeof document !== "undefined") {
        M.underhalo.map?.dispose();
        M.underhalo.map = islandGlow(L, D, pad);
        M.underhalo.needsUpdate = true;
      }
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(L + pad * 2, D + pad * 2), M.underhalo);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.004;
      halo.renderOrder = 2;
      g.add(halo);
      return g;
    }
    case "espresso": {
      // The silver Breville (Nikita 2026-11-05): a brushed-steel body, the bean hopper in smoked glass on top, the
      // group head and portafilter at the front with its black handle, a pressure dial, the steam wand at the side,
      // and the drip tray at the foot. It stands on whatever it sits on (lift).
      const W = Math.max(L, 0.3), d = Math.max(D, 0.28), h = Math.max(H, 0.4), y = lift;
      b(M.steel, W, h * 0.78, d, 0, y + (h * 0.78) / 2, 0);
      b(M.chrome, W * 1.01, 0.012, d * 1.01, 0, y + h * 0.78, 0);
      c(M.glass, W * 0.22, h * 0.22, -W * 0.18, y + h * 0.78 + h * 0.11, d * 0.08);
      c(M.black, W * 0.23, 0.02, -W * 0.18, y + h - 0.01, d * 0.08);
      b(M.dark, W * 0.86, 0.035, d * 0.42, 0, y + 0.018, -d / 2 - d * 0.18);
      b(M.chrome, W * 0.84, 0.004, d * 0.4, 0, y + 0.037, -d / 2 - d * 0.18);
      c(M.chrome, 0.035, 0.03, -W * 0.05, y + h * 0.42, -d / 2 - 0.012, "z");
      c(M.steel, 0.032, 0.03, -W * 0.05, y + h * 0.36, -d / 2 - 0.03);
      b(M.black, 0.03, 0.025, 0.13, -W * 0.05, y + h * 0.36, -d / 2 - 0.11);
      c(M.white, 0.03, 0.006, W * 0.22, y + h * 0.6, -d / 2 - 0.004, "z");
      c(M.chrome, 0.006, h * 0.32, W * 0.42, y + h * 0.35, -d / 2 - 0.03);
      b(M.warm, 0.02, 0.006, 0.004, W * 0.22, y + h * 0.3, -d / 2 - 0.003);
      return g;
    }
    case "sofa": {
      // A low black sofa: a slim base standing off the floor in shadow, deep seat cushions, a padded back along the wall
      // side with a loose cushion leaning on it for each seat.
      const back = Math.min(0.16, D * 0.24), base = H * 0.36, seat = H * 0.62, n = Math.max(1, Math.round(L / 0.62)), w = L / n, deep = D - back - 0.01;
      b(M.dark, L - 0.06, 0.03, D - 0.06, 0, 0.015, 0);
      b(M.soft, L, base - 0.025, D, 0, 0.025 + (base - 0.025) / 2, 0);
      b(M.soft, L, H * 0.86 - base, back, 0, base + (H * 0.86 - base) / 2, D / 2 - back / 2);
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + w * (i + 0.5);
        lay(M.soft, cushion(w - 0.006, deep + 0.012, (seat - base) * RISE + 0.03), x, base + (seat - base) / 2 + 0.004, -back / 2 - 0.01);
        lay(M.soft, cushion(w - 0.02, (H - seat) * RISE + 0.05, 0.13, 0.3, true), x, seat + (H - seat) * 0.56, D / 2 - back - 0.05);
      }
      return g;
    }
    case "cattree": {
      // A flat cat tower against the wall (#1022): a tall back board, steps up it side to side, a post and a perch.
      const h = Math.max(H, 1.1);
      b(M.black, L, h, 0.03, 0, h / 2, D / 2 - 0.015);
      b(M.soft, L, 0.03, D, 0, 0.015, 0);
      for (const [y, x] of [[0.3, -0.25], [0.55, 0.22], [0.8, -0.2], [h - 0.03, 0.1]] as const) b(M.soft, L * 0.5, 0.03, D, x * L, y, 0);
      c(M.dark, 0.035, 0.5, L * 0.3, 0.27, 0);
      return g;
    }
    case "lamp": {
      // An arc floor lamp: a heavy base, a pole, an arm over, a lit shade.
      const h = Math.max(H, 0.8);
      c(M.black, Math.min(L, D) * 0.4, 0.03, 0, 0.015, 0);
      c(M.steel, 0.01, h, 0, h / 2, 0);
      c(M.steel, 0.01, 0.4, 0, h, -0.2, "z");
      G.s(g, M.warm, 0.07, 0, h - 0.05, -0.4).scale.y /= RISE;
      return g;
    }
    case "shower": {
      // A frameless glass walk-in shower: marble-look tile behind, a low tray with a steel drain along the back, a glass
      // front with a steel handle, a rain head on its arm over a mixer.
      b(M.marble, L, 1.08, 0.02, 0, 0.54, D / 2 - 0.01);
      b(M.stone, L, 0.02, D, 0, 0.01, 0);
      for (const sx of [-1, 1]) b(M.white, 0.035, 0.034, D, sx * (L / 2 - 0.0175), 0.017, 0);
      b(M.white, L, 0.034, 0.035, 0, 0.017, fz + 0.0175);
      b(M.steel, L * 0.55, 0.004, 0.05, 0, 0.022, D / 2 - 0.1);
      b(M.glass, L, 1.0, 0.012, 0, 0.52, fz);
      b(M.glass, 0.012, 1.0, D, L / 2, 0.52, 0);
      c(M.steel, 0.008, 0.18, L * 0.1, 0.55, fz - 0.03);
      const reach = Math.min(0.26, D * 0.4);
      c(M.chrome, 0.009, reach, 0, 0.88, D / 2 - reach / 2, "z");
      c(M.chrome, 0.085, 0.012, 0, 0.862, D / 2 - reach);
      b(M.chrome, 0.07, 0.07, 0.014, 0, 0.44, D / 2 - 0.026);
      b(M.steel, 0.012, 0.012, 0.06, 0, 0.44, D / 2 - 0.06);
      return g;
    }
    case "tub": {
      // An alcove tub: the white tub, marble-look tile on the wall, a chrome head, a steel rod and a black curtain,
      // two black wire caddies.
      lay(M.white, [basin(L, D, 0.24)], 0, 0, 0);
      c(M.chrome, 0.022, 0.003, 0.05, 0.0385, 0);
      // The spout and its lever on the tiled wall.
      c(M.chrome, 0.015, 0.1, -L * 0.3, 0.32, D / 2 - 0.07, "z").scale.z /= RISE;
      c(M.chrome, 0.05, 0.012, -L * 0.3, 0.5, D / 2 - 0.026, "z").scale.z /= RISE;
      b(M.chrome, 0.014, 0.012, 0.05, -L * 0.3, 0.5, D / 2 - 0.05);
      b(M.marble, L, 0.84, 0.02, 0, 0.66, D / 2 - 0.01);
      c(M.chrome, 0.04, 0.01, -L * 0.3, 0.88, D / 2 - 0.1);
      c(M.steel, 0.008, L, 0, 0.98, fz + 0.02, "x");
      lay(M.soft, curtain(L * 0.42, 0.74 * RISE, 9), -L * 0.27, 0.975, fz + 0.02);
      for (const y of [0.55, 0.75]) b(M.black, 0.2, 0.06, 0.06, L * 0.22, y, D / 2 - 0.05);
      return g;
    }
    case "wc": {
      // A white two-piece toilet: an oval bowl narrowing to its foot, the closed lid, the tank and its button. Drawn in
      // true inches (its kind keeps its shape), and standing off the wall by the tank's depth.
      const q = RISE / 100, back = D / 2 - 0.5 * q, mid = back - 17.5 * q;
      oval(M.white, 7.2 * q, 9.6 * q, [[0.68, 0], [0.7, 0.02], [0.62, 0.1], [0.69, 0.17], [0.93, 0.235], [1, 0.262], [0.98, 0.268], [0, 0.268]], 0, 0, mid);
      oval(M.white, 7.6 * q, 10 * q, [[0.96, 0], [1, 0.006], [1, 0.016], [0.95, 0.024], [0, 0.026]], 0, 0.274, mid);
      b(M.white, 9 * q, 0.262, 9 * q, 0, 0.131, back - 5 * q);
      b(M.white, 16 * q, 0.24, 7.5 * q, 0, 0.385, back - 3.75 * q);
      b(M.white, 17 * q, 0.022, 8.3 * q, 0, 0.516, back - 3.9 * q);
      c(M.chrome, 0.8 * q, 0.006, 0, 0.53, back - 3.9 * q);
      c(M.chrome, 0.01, 0.1, 14 * q, 0.4, back - 2 * q, "x");
      return g;
    }
    case "vanity": {
      // A long black vanity with steel bar pulls, a white top and an undermount sink, a chrome faucet, a black soap
      // pump; a wide frameless mirror over it with a bar light above.
      b(M.dark, L - 0.004, H - 0.03, D - 0.03, 0, (H - 0.03) / 2, 0.015);
      b(M.stone, L + 0.01, 0.03, D + 0.01, 0, H - 0.015, 0);
      const n = Math.max(2, Math.round(L / 0.45));
      for (let i = 0; i < n; i++) b(M.black, L / n - 0.01, H - 0.07, 0.016, -L / 2 + (L / n) * (i + 0.5), 0.03 + (H - 0.07) / 2, fz + 0.008);
      for (let i = 0; i < n; i++) b(M.steel, Math.min(0.18, L / n - 0.08), 0.012, 0.012, -L / 2 + (L / n) * (i + 0.5), H * 0.72, fz - 0.012);
      // The basin under its cut edge, its drain, and a tall tap reaching over it.
      b(M.dark, 0.37, 0.003, D * 0.52, 0, H + 0.0015, -0.01);
      b(M.white, 0.35, 0.004, D * 0.48, 0, H + 0.002, -0.014);
      c(M.chrome, 0.016, 0.003, 0, H + 0.005, -0.01);
      c(M.chrome, 0.012, 0.12, 0, H + 0.06, D / 2 - 0.08);
      c(M.chrome, 0.009, 0.13, 0, H + 0.114, D / 2 - 0.145, "z");
      c(M.chrome, 0.009, 0.018, 0, H + 0.105, D / 2 - 0.205);
      c(M.black, 0.014, 0.08, 0.26, H + 0.04, D / 2 - 0.08);
      b(M.chrome, Math.min(L, L * 0.92), 0.4, 0.01, 0, H + 0.38, D / 2 - 0.005);
      b(M.warm, Math.min(L * 0.6, 1.0), 0.03, 0.04, 0, H + 0.62, D / 2 - 0.03);
      return g;
    }
    case "towelbar": {
      // A steel bar on the wall with two black towels over it.
      c(M.steel, 0.008, L, 0, lift + H, -0.01, "x");
      for (const s of [-1, 1]) b(M.soft, L * 0.4, H * 0.9, 0.02, s * L * 0.22, lift + H * 0.55, -0.01);
      return g;
    }
    case "litterbox": {
      // A small grey covered litter box: the tub, a domed lid over its rim with a grip, the way in at the front.
      b(M.grey, L * 0.94, H * 0.5, D * 0.94, 0, H * 0.25, 0);
      b(M.dark, L * 0.97, 0.008, D * 0.97, 0, H * 0.5, 0);
      b(M.grey, L, H * 0.3, D, 0, H * 0.66, 0);
      b(M.grey, L * 0.84, H * 0.16, D * 0.84, 0, H * 0.88, 0);
      b(M.dark, L * 0.3, 0.014, 0.035, 0, H * 0.96 + 0.007, 0);
      b(M.dark, L * 0.5, H * 0.42, 0.006, 0, H * 0.5, fz - 0.002);
      return g;
    }
    case "coatrack": {
      // A wide black coat and shoe rack (#1035): two uprights, a hat shelf on top, a rail of coats under it, and two
      // low shelves of shoes.
      for (const sx of [-1, 1]) b(M.black, 0.025, H, 0.025, sx * (L / 2 - 0.0125), H / 2, 0);
      b(M.black, L, 0.02, D, 0, H - 0.01, 0);
      c(M.steel, 0.008, L - 0.04, 0, H - 0.1, 0, "x");
      const coats = Math.max(2, Math.floor(L / 0.22));
      for (let i = 0; i < coats; i++) b(i % 2 ? M.black : M.soft, 0.14, 0.5, 0.08, -L / 2 + (i + 0.5) * (L / coats), H - 0.38, 0.01);
      for (const y of [0.05, 0.2]) {
        b(M.black, L - 0.03, 0.018, D, 0, y, 0);
        const pairs = Math.max(2, Math.floor(L / 0.16));
        for (let i = 0; i < pairs; i++) b(i % 3 === 1 ? M.white : M.dark, 0.09, 0.05, D * 0.75, -L / 2 + (i + 0.5) * (L / pairs), y + 0.034, 0);
      }
      return g;
    }
    case "tunnel": {
      // The white cat tunnel: two plush donuts side by side.
      const r = Math.min(D, L / 2) * 0.42;
      const tor = new THREE.TorusGeometry(r, r * 0.45, 12, 24);
      for (const s of [-1, 1]) {
        const o = new THREE.Mesh(tor, M.white);
        o.position.set(s * (L / 4), r * 0.45, 0);
        o.rotation.x = Math.PI / 2;
        o.scale.y = 1;
        g.add(o);
      }
      g.userData.dispose = () => tor.dispose();
      return g;
    }
    case "greenhouse": {
      // The plant cabinet (#1352; its own page draws it in full, plantScene.ts, and this is the same cabinet): black wire
      // shelves on wheels under a grow light, open enough to see in from above; the pothos hanging top left with the clip
      // fan over it, the philodendron top right, the fig alone at the bottom with the humidifier behind it.
      const h = Math.max(H, 0.6), Y = (m: number) => (m / 1.82) * h, w = L / 2.1, d = D / 2.1;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        c(M.dark, 0.021, 0.014, sx * w, 0.012, sz * d, "x").scale.x /= RISE;
        c(M.black, 0.009, h - 0.02, sx * w, 0.02 + (h - 0.02) / 2, sz * d);
      }
      for (const y of [0.13, 0.42, 1.8]) {
        for (const e of [0, -0.034]) {
          for (const s of [-1, 1]) b(M.black, w * 2, 0.0035, 0.006, 0, Y(y + e), s * d);
          for (const s of [-1, 1]) b(M.black, 0.006, 0.0035, d * 2, s * w, Y(y + e), 0);
        }
        if (y !== 0.42) for (let i = 1; i < 16; i++) b(M.black, 0.003, 0.002, d * 2, -w + (w * 2 * i) / 16, Y(y), 0);
      }
      b(M.white, L - 0.04, 0.004, D - 0.04, 0, Y(0.424), 0);
      b(M.black, L * 0.82, Y(0.045), 0.07, 0, Y(1.73), 0.015);
      b(M.warm, L * 0.78, 0.005, 0.035, 0, Y(1.7), 0.015);
      const ring = new THREE.TorusGeometry(0.06, 0.006, 6, 24);
      made.push(ring);
      const fan = new THREE.Mesh(ring, M.black);
      fan.position.set(w - 0.085, Y(1.55), 0.07);
      fan.scale.y = 1 / RISE;
      g.add(fan);
      for (const t of [0.4, 1.45, 2.5]) b(M.grey, 0.1, 0.018 / RISE, 0.004, w - 0.085, Y(1.55), 0.07).rotation.z = t;
      b(M.dark, 0.145, Y(0.385), 0.117, -0.2, Y(0.427 + 0.1925), 0.07);
      b(M.silver, 0.012, Y(0.2), 0.003, -0.2, Y(0.68), 0.01);
      c(M.steel, 0.08, 0.008, -0.187, Y(1.193), 0);
      plants(RISE, (f) => {
        f.pot([-0.27, 1.16, 0.02], 0.088, 0.15, "clay");
        for (let i = 0; i < 4; i++) {
          const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a), z = Math.sin(a);
          f.stem([[x * 0.09, 0.02, z * 0.09], [x * 0.098, 0.14, z * 0.098], [x * 0.05, 0.36, z * 0.05], [0, 0.62, 0]].map(([p, q, r]) => new THREE.Vector3(p! - 0.27, q! + 1.16, r! + 0.02)), 0.0026, "cord", 6);
        }
        f.trailing("pothos", [-0.27, 1.16, 0.02], 0.088, 0.15, 22, 0.1, [
          [[-0.07, 0.14, 0.04], [-0.12, 0.13, 0.08], [-0.14, 0.02, 0.1], [-0.125, -0.12, 0.1], [-0.15, -0.26, 0.09]],
          [[0.05, 0.14, 0.06], [0.09, 0.15, 0.1], [0.105, 0.05, 0.12], [0.085, -0.08, 0.12]],
          [[0.02, 0.15, 0], [0.03, 0.27, 0.03], [0.1, 0.37, 0.03], [0.21, 0.4, 0.02], [0.3, 0.36, 0.03]],
        ]);
        f.pot([0.27, 1.2, 0], 0.094, 0.14, "pale");
        f.trailing("philodendron", [0.27, 1.2, 0], 0.094, 0.14, 26, 0.106, [
          [[0.06, 0.13, 0.06], [0.1, 0.13, 0.1], [0.115, 0.03, 0.12], [0.095, -0.09, 0.12], [0.11, -0.2, 0.11], [0.1, -0.27, 0.11]],
          [[-0.06, 0.13, 0.07], [-0.1, 0.12, 0.12], [-0.105, 0.02, 0.13], [-0.085, -0.1, 0.13]],
          [[0, 0.15, 0.02], [-0.03, 0.29, 0.02], [-0.1, 0.37, 0.05], [-0.17, 0.33, 0.07]],
        ]);
        f.pot([-0.02, 0.427, 0.03], 0.142, 0.235, "coal");
        f.fig([-0.02, 0.427, 0.03]);
      });
      return g;
    }
    case "bowls": {
      // Two raised steel bowls on a low black stand.
      b(M.black, L, H * 0.7, D, 0, (H * 0.7) / 2, 0);
      for (const s of [-1, 1]) c(M.steel, Math.min(L / 4.4, D / 2.2), H * 0.35, s * L * 0.24, H * 0.7 + H * 0.17, 0);
      return g;
    }
    case "dj": {
      // A DJ setup against the wall (#1022): a black stand, two decks (players with their platters and pitch faders),
      // the mixer between with its knobs and faders, a laptop on a stand behind, a monitor speaker at each end.
      const top = H * 0.85, deck = Math.min(L * 0.3, 0.36), dz = D * 0.12;
      b(M.black, L, 0.03, D, 0, top, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(M.black, 0.03, top, 0.03, sx * (L / 2 - 0.03), top / 2, sz * (D / 2 - 0.03));
      b(M.black, L - 0.06, 0.02, D - 0.08, 0, 0.12, 0);
      for (const sx of [-1, 1]) {
        const x = sx * (L / 2 - deck / 2 - 0.1);
        b(M.dark, deck, 0.06, D * 0.62, x, top + 0.045, -dz);
        c(M.grey, deck * 0.36, 0.012, x, top + 0.081, -dz - D * 0.04);
        c(M.chrome, deck * 0.07, 0.016, x, top + 0.086, -dz - D * 0.04);
        b(M.chrome, 0.012, 0.01, deck * 0.4, x + deck * 0.38, top + 0.082, -dz - D * 0.02);
        b(M.grey, 0.02, 0.006, D * 0.22, x + deck * 0.4, top + 0.079, -dz + D * 0.16);
        // The monitor speaker at this end, against the wall.
        b(M.black, 0.1, 0.18, 0.12, sx * (L / 2 - 0.06), top + 0.105, D / 2 - 0.08);
        c(M.grey, 0.03, 0.005, sx * (L / 2 - 0.06), top + 0.07, D / 2 - 0.142, "z");
      }
      const mw = Math.min(L * 0.2, 0.22);
      b(M.dark, mw, 0.07, D * 0.62, 0, top + 0.05, -dz);
      for (let i = 0; i < 3; i++) for (const sx of [-1, 1]) c(M.grey, 0.008, 0.012, sx * mw * 0.25, top + 0.09, -dz - D * 0.2 + i * D * 0.1);
      for (const sx of [-1, 1]) b(M.chrome, 0.008, 0.006, D * 0.12, sx * mw * 0.25, top + 0.087, -dz + D * 0.18);
      b(M.chrome, mw * 0.5, 0.006, 0.008, 0, top + 0.087, -dz + D * 0.27);
      b(M.green, L * 0.9, 0.006, 0.006, 0, top + 0.012, -D / 2 - 0.004);
      // The laptop on its stand, behind the mixer.
      b(M.black, 0.02, 0.1, 0.02, 0, top + 0.065, D * 0.3);
      b(M.steel, 0.3, 0.012, 0.2, 0, top + 0.12, D * 0.3);
      b(M.screen, 0.3, 0.18, 0.008, 0, top + 0.21, D * 0.3 + 0.1);
      return g;
    }
    case "minifridge": {
      // A black bar fridge (#1022): its glass door, a cool light inside on the shelves, a steel handle.
      b(M.black, L, H, D, 0, H / 2, 0);
      b(M.glass, L * 0.86, H * 0.82, 0.01, 0, H * 0.48, fz - 0.006);
      for (const y of [0.3, 0.55, 0.8]) b(M.white, L * 0.8, 0.006, D * 0.7, 0, H * y, 0);
      b(M.steel, 0.012, H * 0.5, 0.02, L * 0.38, H * 0.5, fz - 0.016);
      return g;
    }
    case "projector": {
      // A small projector hung from the ceiling on a drop rod (#1022): a grey body, its lens toward the TV.
      const y = lift + H / 2;
      b(M.grey, Math.min(L, 0.3), H, Math.min(D, 0.24), 0, y, 0);
      c(M.dark, 0.035, 0.03, 0, y, fz - 0.01, "z");
      c(M.black, 0.012, 1.4 - lift - H, 0, (1.4 + lift + H) / 2, 0);
      return g;
    }
    case "rail": {
      // A clothes rail (#1022): two uprights, the bar, a shelf over it, and clothes hanging along it.
      const top = Math.max(H, 0.6);
      for (const sx of [-1, 1]) b(M.chrome, 0.02, top, 0.02, sx * (L / 2 - 0.02), top / 2, 0);
      c(M.chrome, 0.008, L, 0, top * 0.86, 0, "x");
      b(M.black, L, 0.02, D, 0, top + 0.01, 0);
      // Each piece is cut to a shirt's or a coat's outline seen end on: sloped shoulders, sleeves hanging clear of the
      // body, its own length; long things together at one end, as anyone hangs them.
      const n = Math.max(3, Math.floor(L / 0.06)), step = (L - 0.1) / n, half = Math.min(D * 0.42, 0.19);
      const tones = [M.dark, M.grey, M.white, M.soft, M.black, M.door];
      for (let i = 0; i < n; i++) {
        const long = i > n * 0.7, len = top * (long ? 0.56 + (i % 3) * 0.03 : 0.38 + ((i * 7) % 4) * 0.02), w = half * (0.9 + ((i * 5) % 3) * 0.05);
        const cuff = Math.min(len * 0.86, top * 0.36), right: [number, number][] = [[0.16, 0], [0.66, 0.035], [1, cuff], [0.8, cuff + 0.01], [0.62, 0.13], [0.66, len]];
        const cut = new THREE.Shape();
        right.forEach(([x, y], k) => (k ? cut.lineTo(x * w, -y) : cut.moveTo(x * w, -y)));
        [...right].reverse().forEach(([x, y]) => cut.lineTo(-x * w, -y));
        const geo = new THREE.ExtrudeGeometry(cut, { depth: 0.026, bevelEnabled: false }), piece = new THREE.Mesh(geo, tones[(i * 5 + (i >> 2)) % tones.length]!);
        made.push(geo);
        const x = -L / 2 + 0.05 + (i + 0.5) * step;
        piece.rotation.y = Math.PI / 2;
        piece.position.set(x - 0.013, top * 0.835, 0);
        g.add(piece);
        b(M.chrome, 0.004, 0.035, 0.004, x, top * 0.848, 0);
      }
      return g;
    }
    case "coffeebar": {
      // The coffee station (#1022): a charcoal cabinet with drawers and a white stone top.
      b(M.dark, L, H - 0.022, D - 0.03, 0, (H - 0.022) / 2, 0.015);
      b(M.stone, L + 0.01, 0.022, D + 0.01, 0, H - 0.011, 0);
      for (const y of [0, 1, 2]) b(M.door, L - 0.008, (H - 0.062) / 3 - 0.006, 0.012, 0, 0.04 + ((H - 0.062) / 3) * (y + 0.5), fz + 0.008);
      for (const y of [0.2, 0.5, 0.81]) b(M.steel, L * 0.3, 0.01, 0.012, 0, H * y, fz - 0.008);
      return g;
    }
    case "cupshelf": {
      // The black wall shelf over the coffee station (#1060): one tall open rectangular frame on the wall, three flat
      // shelves passing through it, staggered (the top and bottom ones reaching out to the left, the middle one to the
      // right); cups and mugs on them, a little plant on the top one.
      const fw = L * 0.2, bar = 0.022, back = D / 2 - bar / 2;
      for (const sx of [-1, 1]) b(M.black, bar, H, bar, (sx * (fw - bar)) / 2, lift + H / 2, back);
      for (const y of [lift + bar / 2, lift + H - bar / 2]) b(M.black, fw, bar, bar, 0, y, back);
      // Turned to face the room, local +X is the left-hand side looking at it.
      const shelves: [number, number, number][] = [
        [lift + H * 0.78, -fw / 2 - L * 0.13, L / 2],
        [lift + H * 0.47, -L / 2, fw / 2 + L * 0.12],
        [lift + H * 0.14, -fw / 2 - L * 0.14, L / 2 - L * 0.04],
      ];
      for (const [i, [y, x0, x1]] of shelves.entries()) {
        b(M.black, x1 - x0, 0.016, D, (x0 + x1) / 2, y, 0);
        // Cups along the part of the shelf clear of the frame (the top one's plant at its left-hand end).
        const spots = i === 1 ? [-fw / 2 - 0.05, -fw / 2 - 0.12, x1 - 0.04] : i === 0 ? [x1 - 0.12, -fw / 2 - 0.04] : [x1 - 0.05, x1 - 0.12, -fw / 2 - 0.04];
        for (const [j, x] of spots.entries()) c(j === 1 ? M.black : M.white, 0.024, 0.055, x, y + 0.036, -0.005);
      }
      c(M.white, 0.03, 0.05, L / 2 - 0.04, shelves[0]![0] + 0.033, 0);
      plants(1, (f) => f.tuft([0, 0, 0], 0.11)).position.set(L / 2 - 0.04, shelves[0]![0] + 0.055, 0);
      return g;
    }
    case "coffeekit": {
      // The coffee things beside the espresso machine (#1060), on a black mat on the cabinet's top: two syrup bottles
      // with pumps at the back (caramel, vanilla), a tamping station with the tamper and a distribution tool in front,
      // and a knock box for the spent pucks at the end.
      const y = lift;
      b(M.dark, L, 0.008, D, 0, y + 0.004, 0);
      for (const [i, mat] of [M.caramel, M.vanilla].entries()) {
        const x = -L / 2 + 0.05 + i * 0.075, z = D / 2 - 0.06;
        c(mat, 0.026, 0.15, x, y + 0.083, z);
        c(M.black, 0.009, 0.05, x, y + 0.183, z);
        b(M.black, 0.045, 0.01, 0.01, x - 0.02, y + 0.205, z);
      }
      // The tamping station: a black block with the tamper standing in its cut-out, the distributor beside it.
      const tx = -L / 2 + 0.07;
      b(M.black, 0.12, 0.035, 0.1, tx + 0.02, y + 0.026, -D / 2 + 0.07);
      c(M.steel, 0.026, 0.022, tx, y + 0.055, -D / 2 + 0.07);
      c(M.black, 0.014, 0.06, tx, y + 0.096, -D / 2 + 0.07);
      c(M.steel, 0.028, 0.024, tx + 0.055, y + 0.056, -D / 2 + 0.07);
      // The knock box: a black tub with a bar across its top, a puck knocked out in it.
      const kx = L / 2 - 0.07;
      b(M.black, 0.11, 0.09, 0.1, kx, y + 0.053, 0);
      c(M.steel, 0.007, 0.1, kx, y + 0.092, 0, "x");
      c(M.dark, 0.028, 0.02, kx, y + 0.095, 0.02);
      return g;
    }
    case "patiochair": {
      // A black patio chair with white cushions (#1060): a slim black frame, four legs and arms, a white seat cushion
      // and a white back cushion against its back.
      const seat = H * 0.48;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(M.black, 0.025, seat, 0.025, sx * (L / 2 - 0.02), seat / 2, sz * (D / 2 - 0.02));
      b(M.black, L, 0.03, D, 0, seat, 0);
      for (const sx of [-1, 1]) {
        b(M.black, 0.03, 0.025, D, sx * (L / 2 - 0.015), seat + 0.13, 0);
        b(M.black, 0.025, 0.13, 0.025, sx * (L / 2 - 0.015), seat + 0.065, -D / 2 + 0.03);
      }
      b(M.black, L, H * 1.3 - seat, 0.03, 0, (seat + H * 1.3) / 2, D / 2 - 0.015);
      b(M.cushion, L - 0.07, 0.07, D - 0.08, 0, seat + 0.05, -0.02);
      b(M.cushion, L - 0.07, H * 1.3 - seat - 0.1, 0.07, 0, (seat + 0.08 + H * 1.3 - 0.02) / 2, D / 2 - 0.065);
      return g;
    }
    case "patiotable": {
      // A small round black patio table on one pedestal (#1060).
      const r = Math.min(L, D) / 2;
      c(M.black, r, 0.02, 0, H - 0.01, 0);
      c(M.black, 0.018, H - 0.02, 0, (H - 0.02) / 2, 0);
      c(M.black, r * 0.55, 0.015, 0, 0.008, 0);
      return g;
    }
    case "dresser": {
      // The bedroom's dresser (#1060): a dark chest of drawers in two columns with steel pulls, and a large mirror in a
      // slim black frame standing on it against the wall.
      b(M.black, L, H - 0.03, D, 0, 0.03 + (H - 0.03) / 2, 0);
      b(M.dark, L + 0.01, 0.015, D + 0.01, 0, H - 0.0075, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) b(M.dark, 0.03, 0.03, 0.03, sx * (L / 2 - 0.03), 0.015, sz * (D / 2 - 0.03));
      for (let row = 0; row < 3; row++) {
        const y = 0.03 + ((H - 0.03) * (row + 0.5)) / 3;
        b(M.dark, L - 0.02, 0.004, 0.004, 0, 0.03 + ((H - 0.03) * row) / 3, fz - 0.002);
        for (const sx of [-1, 1]) b(M.steel, Math.min(0.12, L * 0.12), 0.01, 0.012, (sx * L) / 4, y, fz - 0.008);
      }
      b(M.dark, 0.004, H - 0.04, 0.004, 0, 0.03 + (H - 0.03) / 2, fz - 0.002);
      const mw = L * 0.82, mh = Math.min(0.82, 1.32 - H);
      b(M.black, mw + 0.04, mh + 0.04, 0.02, 0, H + 0.02 + mh / 2, D / 2 - 0.02);
      b(M.mirror, mw, mh, 0.006, 0, H + 0.02 + mh / 2, D / 2 - 0.033);
      return g;
    }
    case "bin": {
      // A silver rectangular bin (#1022, #1044), its lid and the pedal.
      b(M.silver, L, H, D, 0, H / 2, 0);
      b(M.chrome, L + 0.004, 0.02, D + 0.004, 0, H + 0.01, 0);
      b(M.black, L * 0.4, 0.015, 0.03, 0, 0.02, fz - 0.015);
      return g;
    }
    case "desk": {
      // A wooden desk (#1044): a brown top on two dark side frames.
      b(M.wood, L, 0.03, D, 0, H - 0.015, 0);
      for (const sx of [-1, 1]) b(M.black, 0.03, H - 0.03, D - 0.06, sx * (L / 2 - 0.04), (H - 0.03) / 2, 0);
      b(M.black, L - 0.1, 0.06, 0.02, 0, H - 0.06, D / 2 - 0.04);
      return g;
    }
    case "monitor": {
      // A widescreen monitor on its stand (#1044), facing the room.
      const sw = L, sh = Math.min(H, sw * 0.42);
      b(M.dark, sw, sh, 0.02, 0, lift + 0.06 + sh / 2, 0);
      b(M.screen, sw - 0.02, sh - 0.02, 0.004, 0, lift + 0.06 + sh / 2, -0.012);
      b(M.black, 0.03, 0.08, 0.03, 0, lift + 0.04, 0.02);
      b(M.black, Math.min(0.18, sw * 0.4), 0.01, 0.1, 0, lift + 0.005, 0.01);
      return g;
    }
    case "tower": {
      // The desktop computer (#1044): a black tower on the desk, a lit strip down its front.
      b(M.black, L, H, D, 0, lift + H / 2, 0);
      b(M.green, 0.006, H * 0.8, 0.004, L * 0.3, lift + H / 2, fz - 0.003);
      return g;
    }
    case "speaker": {
      // A studio monitor speaker built into the wall (#1044): its face flush with the wall, a woofer and a tweeter.
      b(M.black, L, H, D, 0, lift + H / 2, 0);
      c(M.white, L * 0.34, 0.006, 0, lift + H * 0.36, fz - 0.003, "z");
      c(M.dark, L * 0.13, 0.006, 0, lift + H * 0.36, fz - 0.006, "z");
      c(M.grey, L * 0.12, 0.006, 0, lift + H * 0.78, fz - 0.003, "z");
      return g;
    }
    case "printer": {
      // The 3D printer (#1044): his Bambu Lab P2S at its real size, an open-fronted grey shell with the bed, the gantry
      // and the head behind its glass door, a small screen on its front corner, and the AMS on top with its four spools
      // under a clear drum lid.
      const u = (mm: number) => (mm / 25.4) * (RISE / 100), w = u(392), d = u(406), h = u(478), t = u(26), y = lift, a = u(372), ad = u(280);
      for (const s of [-1, 1]) b(M.door, t, h, d, s * (w / 2 - t / 2), y + h / 2, 0);
      b(M.door, w, u(34), d, 0, y + u(17), 0);
      b(M.door, w, u(66), d, 0, y + h - u(33), 0);
      b(M.dark, w - t, h - u(80), 0.008, 0, y + h / 2, d / 2 - 0.008);
      b(M.warm, w * 0.62, 0.004, 0.006, 0, y + h - u(72), -d / 2 + 0.03);
      b(M.caramel, u(262), u(10), u(262), 0, y + u(170), 0);
      for (const x of [-1, 1]) c(M.steel, u(5), h - u(110), x * u(140), y + h / 2 - u(16), u(120));
      c(M.steel, u(5), w - t * 2, 0, y + u(345), 0, "x");
      b(M.grey, u(76), u(92), u(66), -u(40), y + u(340), -u(32));
      c(M.green, u(30), u(46), u(18), y + u(198), -u(20));
      b(M.glass, w - t * 1.4, h - u(98), 0.003, 0, y + h / 2 - u(16), -d / 2 + 0.004);
      b(M.steel, u(10), u(60), u(14), -w / 2 + t * 1.2, y + h * 0.52, -d / 2 - 0.004);
      b(M.dark, u(125), u(77), u(11), w / 2 - u(68), y + h + u(14), -d / 2 - 0.004).rotation.x = 0.2;
      b(M.screen, u(114), u(66), 0.002, w / 2 - u(68), y + h + u(14), -d / 2 - 0.01).rotation.x = 0.2;
      const up = y + h + u(8);
      b(M.dark, a, u(34), ad, 0, up + u(17), u(24));
      for (const s of [-1, 1]) b(M.dark, a, u(100), u(10), 0, up + u(50), u(24) + s * (ad / 2 - u(5)));
      for (const s of [-1, 1]) {
        b(M.dark, u(14), u(112), ad, s * (a / 2 - u(7)), up + u(56), u(24));
        c(M.dark, ad * 0.42, u(14), s * (a / 2 - u(7)), up + u(112), u(24), "x");
      }
      for (const [i, m] of [M.white, M.grey, M.caramel, M.vanilla].entries()) {
        const x = u(-128 + i * 85.5);
        c(m, u(80), u(50), x, up + u(122), u(24), "x");
        for (const s of [-1, 1]) c(M.silver, u(96), u(5), x + s * u(29), up + u(122), u(24), "x");
      }
      const lid = new THREE.CylinderGeometry(ad * 0.425, ad * 0.425, a - u(28), 24, 1, true, 0, Math.PI);
      made.push(lid);
      const cover = new THREE.Mesh(lid, M.glass);
      cover.rotation.z = Math.PI / 2;
      cover.position.set(0, up + u(112), u(24));
      g.add(cover);
      return g;
    }
    case "potplant": {
      // The office pair (#1352) on the desk by the printer: a snake plant's upright blades and a ZZ's arching stems.
      // In their own pots, as big as the desk has room for.
      const x = 0.1;
      plants(1, (f) => {
        f.pot([-x, 0, 0], 0.076, 0.125, "navy", 0.93);
        f.snake([-x, 0, 0], 0.83);
        f.pot([x, 0, 0], 0.081, 0.119, "coal", 0.9);
        f.zz([x, 0, 0], 0.72);
      }).position.y = lift;
      return g;
    }
    case "accent": {
      // A round accent chair (#1022): a soft barrel seat with a curved back round its rear half.
      const r = Math.min(L, D) / 2;
      c(M.soft, r, H * 0.55, 0, (H * 0.55) / 2, 0);
      for (let i = 0; i < 7; i++) {
        const an = Math.PI * (0.15 + (0.7 * i) / 6);
        b(M.soft, r * 0.5, H, 0.08, Math.cos(an) * r * 0.82, H / 2, Math.sin(an) * r * 0.82).rotation.y = -an + Math.PI / 2;
      }
      return g;
    }
    case "art": {
      // Five tall gallery-wrapped canvases side by side, the one picture split across them: white edges, the picture
      // on the faces (local -Z, into the room). The plane is turned to face the room, so the picture's left is +X.
      const n = 5, gap = Math.min(0.06, L * 0.03), pw = (L - gap * (n - 1)) / n, dep = Math.max(0.025, Math.min(D, 0.04));
      const planes: THREE.BufferGeometry[] = [];
      for (let i = 0; i < n; i++) {
        const cx = -L / 2 + pw / 2 + i * (pw + gap);
        b(M.white, pw, H, dep, cx, lift + H / 2, D / 2 - dep / 2);
        // On the back too: the walls inside the home are glass here, and from the far side five blank white boards
        // stood in the air (2026-12-23).
        for (const front of [true, false]) {
          const geo = new THREE.PlaneGeometry(pw, H);
          const j = front ? n - 1 - i : i, uv = geo.attributes.uv as THREE.BufferAttribute;
          for (let v = 0; v < uv.count; v++) uv.setX(v, (j + uv.getX(v)) / n);
          planes.push(geo);
          const face = new THREE.Mesh(geo, M.art);
          if (front) face.rotation.y = Math.PI;
          face.position.set(cx, lift + H / 2, front ? D / 2 - dep - 0.002 : D / 2 + 0.002);
          g.add(face);
        }
      }
      g.userData.dispose = () => planes.forEach((p) => p.dispose());
      return g;
    }
    case "sideboard": {
      // A black sideboard, its doors drawn in, under floating shelves.
      b(M.black, L, H, D, 0, H / 2, 0);
      b(M.dark, 0.004, H * 0.8, 0.004, 0, H / 2, fz - 0.002);
      for (const y of [H + 0.58, H + 0.82]) b(M.black, L, 0.025, Math.min(D, 0.24), 0, y, D / 2 - Math.min(D, 0.24) / 2);
      return g;
    }
  }
  return null;
}

/** The robot vacuum (#1022, #1358): round, its laser turret toward the back, a light on its nose (-Z, the way it drives). */
export function robotModel(G: GymGeo, M: HomeMats, s: number): THREE.Group {
  const g = new THREE.Group();
  G.c(g, M.white, 17 * s, 9 * s, 0, 5.5 * s, 0);
  G.c(g, M.dark, 16.5 * s, 0.6 * s, 0, 10.2 * s, 0);
  G.c(g, M.white, 4 * s, 3 * s, 0, 11.5 * s, 3 * s);
  G.b(g, M.green, 5 * s, 0.5 * s, 1 * s, 0, 10.6 * s, -12 * s);
  return g;
}

/** Where the robot sits on its dock, in plan units out from the dock's middle. */
export const DOCKED_AT = 4;

/**
 * The pets' devices (#747), modelled after what is actually there: the Petlibro fountain (square, black base, steel
 * top), the dry feeder (tall, round, black, its bowl at the front), the wet feeder (round, black, a steel bowl), and the
 * Litter-Robot (a round dark drum with its opening at the front, a step, the waste-drawer base) on a black mat. Built
 * with the front at local -Z; null for the other devices (house.ts keeps their simple shapes).
 */
export function deviceModel(G: GymGeo, M: HomeMats, kind: Spot, s: number): THREE.Group | null {
  const g = new THREE.Group();
  const b = (mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => G.b(g, mat, sx * s, sy * s, sz * s, x * s, y * s, z * s);
  const c = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axis: "x" | "y" | "z" = "y") => G.c(g, mat, r * s, len * s, x * s, y * s, z * s, axis);
  switch (kind) {
    case "fountain":
      b(M.black, 22, 10, 22, 0, 5, 0);
      b(M.steel, 20, 4, 20, 0, 12, 0);
      c(M.glass, 3, 4, 0, 15, 0);
      return g;
    case "dry-feeder":
      c(M.black, 11, 38, 0, 19, 2);
      c(M.dark, 11.5, 2, 0, 38, 2);
      b(M.black, 16, 8, 10, 0, 4, -10);
      c(M.steel, 5, 3, 0, 9, -11);
      return g;
    case "wet-feeder":
      c(M.black, 14, 10, 0, 5, 0);
      c(M.steel, 9, 3, 0, 10.5, 0);
      return g;
    case "vacuum":
      // The robot vacuum's dock (#1022): its back against the wall, a green charging light. The robot itself is its own
      // piece (robotModel), as it drives off (#1358).
      b(M.white, 30, 10, 8, 0, 5, 14);
      b(M.soft, 26, 1, 14, 0, 0.5, 6);
      c(M.green, 0.8, 1, 0, 8, 10.5, "z");
      return g;
    case "litter":
      // The black mat under it, the drawer base, the step, the drum and its front opening.
      b(M.soft, 64, 1, 70, 0, 0.5, -6);
      b(M.dark, 50, 16, 50, 0, 8, 0);
      b(M.black, 32, 4, 12, 0, 18, -27);
      G.s(g, M.dark, 24 * s, 0, 40 * s, 0);
      b(M.black, 48, 6, 48, 0, 19, 0);
      c(M.grey, 13, 2, 0, 40, -22, "z");
      c(M.green, 1.2, 1, 0, 58, -18, "z");
      return g;
  }
  return null;
}
