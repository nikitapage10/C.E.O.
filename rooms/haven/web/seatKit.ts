import * as THREE from "three";
import { drape, pillow } from "./bedding.ts";
import type { Kind, PlanItem } from "./data.ts";
import type { GymGeo } from "./gymKit.ts";
import type { HomeMats } from "./homeKit.ts";
import { HOMEPOD, RISE, TV } from "./style.ts";

/** Real inches, across a model and up it: the house stretches heights to match (house.ts). */
const ACROSS = RISE / 100, UP = 1 / 100;

/**
 * The bed, the tables and the seats round them, modelled (Nikita, 2026-12-23: the house "more high fidelity"): they were
 * the last plain blocks. Built like homeKit.ts: L along the wall, D into the room with the back at local +Z, H the
 * height its kind stands at, so Myshka still sits on top of what he jumps on.
 */
export const SEAT_MODELS = new Set<Kind>(["bed", "night", "stool", "chair", "ochair", "table", "ctable", "console", "tv", "homepod", "loveseat", "armchair", "tubchair"]);

/** Kinds that turn to the nearest table instead of the wall behind them. */
export const FACES_TABLE: Partial<Record<Kind, readonly Kind[]>> = { chair: ["table"], ochair: ["desk"], stool: ["island", "counter"] };

export interface SeatMats {
  duvet: THREE.MeshStandardMaterial;
  linen: THREE.MeshStandardMaterial;
  gloss: THREE.MeshStandardMaterial;
}

export const seatMats = (): SeatMats => ({
  duvet: new THREE.MeshStandardMaterial({ color: 0x4a4b54, roughness: 0.95 }),
  linen: new THREE.MeshStandardMaterial({ color: 0xc9c8c6, roughness: 0.95 }),
  gloss: new THREE.MeshStandardMaterial({ color: 0x141417, roughness: 0.16 }),
});

/** The way a bed's head points: toward its nightstands, else none to say. */
export function headOf(bed: PlanItem, items: readonly PlanItem[]): number | null {
  const cx = bed.x + bed.w / 2, cy = bed.y + bed.h / 2, near = Math.max(bed.w, bed.h);
  let dx = 0, dy = 0, n = 0;
  for (const it of items) {
    if (it.k !== "night") continue;
    const x = it.round ? it.x : it.x + it.w / 2, y = it.round ? it.y : it.y + it.h / 2;
    if (Math.hypot(x - cx, y - cy) > near) continue;
    dx += x - cx;
    dy += y - cy;
    n++;
  }
  // Two stands either side cancel out across the bed and add up along it.
  if (!n || Math.max(Math.abs(dx), Math.abs(dy)) / n < near * 0.15) return null;
  if (n === 1) return bed.w > bed.h ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : dy > 0 ? 0 : Math.PI;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? Math.PI / 2 : -Math.PI / 2) : dy > 0 ? 0 : Math.PI;
}

export function seatModel(G: GymGeo, M: HomeMats, S: SeatMats, k: Kind, L: number, D: number, H: number, lift = 0): THREE.Group | null {
  const g = new THREE.Group();
  const b = (mat: THREE.Material, sx: number, sy: number, sz: number, x: number, y: number, z: number) => G.b(g, mat, sx, sy, sz, x, y, z);
  const c = (mat: THREE.Material, r: number, len: number, x: number, y: number, z: number, axis: "x" | "y" | "z" = "y") => G.c(g, mat, r, len, x, y, z, axis);
  /** A padded back curved round the rear of a round seat. */
  const wrapBack = (r: number, y0: number, y1: number, thick: number) => {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.24 + (0.52 * i) / 5);
      b(M.soft, r * 0.44, y1 - y0, thick, Math.cos(a) * (r - thick / 2), (y0 + y1) / 2, Math.sin(a) * (r - thick / 2)).rotation.y = -a + Math.PI / 2;
    }
  };
  switch (k) {
    case "bed": {
      // A low black platform and headboard, the mattress, the duvet turned back at the top, two pairs of pillows.
      const base = H * 0.42, top = H, made: THREE.BufferGeometry[] = [];
      const lay = (mat: THREE.Material, geo: THREE.BufferGeometry, x: number, y: number, z: number, tip = 0) => {
        const o = new THREE.Mesh(geo, mat);
        o.position.set(x, y, z);
        o.rotation.x = tip;
        made.push(geo);
        g.add(o);
      };
      b(M.black, L, base, D - 0.05, 0, base / 2, -0.025);
      b(M.soft, L + 0.04, H * 2.3, 0.07, 0, H * 1.15, D / 2 - 0.035);
      // The headboard's upright panels.
      const n = Math.max(3, Math.round(L / 0.24)), panel = (L + 0.04) / n;
      for (let i = 0; i < n; i++) b(M.soft, panel - 0.008, H * 1.5, 0.035, -(L + 0.04) / 2 + panel * (i + 0.5), H * 1.5, D / 2 - 0.08);
      b(S.linen, L - 0.03, top - base, D - 0.13, 0, base + (top - base) / 2 - 0.01, -0.03);
      const foot = -D / 2 + 0.035, back = foot + (D - 0.1) * 0.64, drop = (top - base * 0.55) * RISE;
      lay(S.duvet, drape(L - 0.01, foot, back, drop, 0.045), 0, top - 0.01, 0);
      // Turned back at the top: the white underside, lying double over the rest.
      lay(S.linen, drape(L + 0.012, back - 0.14, back + 0.05, drop * 0.92, 0.075, false), 0, top - 0.008, 0);
      for (const s of [-1, 1]) {
        for (const geo of pillow(L * 0.43, 0.27, 0.17)) lay(S.duvet, geo, s * L * 0.235, top + 0.1, D / 2 - 0.19, 0.5);
        for (const geo of pillow(L * 0.41, 0.29, 0.17)) lay(S.linen, geo, s * L * 0.23, top + 0.062, D / 2 - 0.37, 0.2);
      }
      g.userData.dispose = () => made.forEach((x) => x.dispose());
      return g;
    }
    case "night": {
      const r = Math.min(L, D) / 2;
      c(M.black, r, H - 0.05, 0, (H - 0.05) / 2 + 0.03, 0);
      c(S.gloss, r + 0.008, 0.018, 0, H - 0.009, 0);
      return g;
    }
    case "stool": {
      // A round padded seat with a low back on a black stem.
      const r = Math.min(L, D) / 2;
      c(M.black, r * 0.85, 0.014, 0, 0.007, 0);
      c(M.black, 0.018, H - 0.06, 0, (H - 0.06) / 2, 0);
      c(M.steel, r * 0.6, 0.01, 0, H * 0.36, 0);
      c(M.soft, r, 0.07, 0, H - 0.035, 0);
      wrapBack(r, H - 0.02, H + 0.08, 0.026);
      return g;
    }
    case "chair": {
      const r = Math.min(L, D) / 2 + 0.03, seat = H * 0.62;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) c(M.black, 0.01, seat, sx * r * 0.66, seat / 2, sz * r * 0.66);
      b(M.soft, r * 2, 0.06, r * 2, 0, seat, 0);
      // A high back in ribs, as his are.
      const up = (H * 1.3 - seat - 0.02) / 6;
      b(M.black, r * 1.9, H * 1.3 - seat, 0.026, 0, (seat + H * 1.3) / 2, r - 0.02);
      for (let i = 0; i < 6; i++) b(M.soft, r * 2, up * 0.9, 0.05, 0, seat + 0.02 + up * (i + 0.5), r - 0.025);
      return g;
    }
    case "ochair": {
      // An office chair: a five-star foot, the stem, a padded seat, arms and a tall back.
      const r = Math.min(L, D) / 2, seat = H * 0.55;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const arm = b(M.black, r * 0.9, 0.018, 0.03, Math.cos(a) * r * 0.45, 0.035, Math.sin(a) * r * 0.45);
        arm.rotation.y = -a;
        G.s(g, M.dark, 0.017, Math.cos(a) * r * 0.9, 0.017, Math.sin(a) * r * 0.9);
      }
      c(M.steel, 0.014, seat - 0.05, 0, seat / 2, 0);
      b(M.soft, r * 1.7, 0.07, r * 1.6, 0, seat, 0);
      b(M.soft, r * 1.5, H * 1.15, 0.06, 0, seat + 0.06 + H * 0.57, r * 0.78);
      for (const s of [-1, 1]) {
        b(M.black, 0.035, 0.018, r * 1.1, s * r * 0.92, seat + 0.16, 0.02);
        b(M.black, 0.018, 0.16, 0.03, s * r * 0.92, seat + 0.08, 0.05);
      }
      return g;
    }
    case "table": {
      // A black glass top on two black frames.
      b(S.gloss, L, 0.025, D, 0, H - 0.0125, 0);
      for (const s of [-1, 1]) {
        b(M.black, 0.04, H - 0.025, 0.04, s * (L / 2 - 0.09), (H - 0.025) / 2, -D / 2 + 0.08);
        b(M.black, 0.04, H - 0.025, 0.04, s * (L / 2 - 0.09), (H - 0.025) / 2, D / 2 - 0.08);
        b(M.black, 0.04, 0.03, D - 0.12, s * (L / 2 - 0.09), 0.015, 0);
      }
      return g;
    }
    case "ctable": {
      // A low square coffee table: a dark plinth, its top held off it by a shadow line.
      b(M.dark, L * 0.9, H * 0.55, D * 0.9, 0, H * 0.275, 0);
      b(M.black, L, H * 0.4, D, 0, H * 0.8 - 0.004, 0);
      b(S.gloss, L - 0.03, 0.006, D - 0.03, 0, H - 0.001, 0);
      return g;
    }
    case "console": {
      // The low media console: a glossy black top standing proud of flat push doors, a real gap round each, and a foot
      // set back in shadow so it does not read as one block.
      const foot = 0.03, top = 0.02, n = Math.max(2, Math.round(L / 0.55)), w = L / n;
      b(M.dark, L - 0.08, foot, D - 0.07, 0, foot / 2, 0.02);
      b(M.dark, L - 0.004, H - foot - top, D - 0.03, 0, foot + (H - foot - top) / 2, 0.015);
      for (let i = 0; i < n; i++) b(M.black, w - 0.012, H - foot - top - 0.012, 0.016, -L / 2 + w * (i + 0.5), foot + (H - foot - top) / 2, -D / 2 + 0.01);
      b(S.gloss, L, top, D, 0, H - top / 2, 0);
      return g;
    }
    case "tv": {
      // A 65 in LG C5 on its own stand (Nikita, 2026-12-23), at its real size whatever its footprint: a panel as thin as
      // glass, the thicker case across the lower half of its back, a hair of bezel, one low wide foot in the middle.
      const w = TV.wide * ACROSS, h = TV.high * UP, foot = lift + (TV.onStand - TV.high) * UP, cy = foot + h / 2;
      const [sw, sd] = TV.stand, thin = 0.3 * ACROSS, deep = TV.deep * ACROSS;
      b(M.black, w, h, thin, 0, cy, 0);
      b(M.dark, w * 0.88, h * 0.56, deep - thin, 0, foot + h * 0.31, deep / 2);
      b(S.gloss, w - 0.7 * ACROSS, h - 0.8 * UP, 0.003, 0, cy + 0.1 * UP, -thin / 2 - 0.001);
      b(M.dark, sw * ACROSS, 0.45 * UP, sd * ACROSS, 0, lift + 0.25 * UP, 0);
      b(M.dark, sw * 0.7 * ACROSS, foot - lift + 6 * UP, 1.2 * ACROSS, 0, lift + (foot - lift + 6 * UP) / 2, deep * 0.6);
      return g;
    }
    case "homepod": {
      // An Apple HomePod: a mesh-wrapped barrel with round shoulders and a dark glass touch top.
      const r = (HOMEPOD.wide / 2) * ACROSS, h = HOMEPOD.high * UP, rx = r * 0.5, ry = h * 0.24, pts = [new THREE.Vector2(0, 0)];
      for (let i = 0; i <= 5; i++) pts.push(new THREE.Vector2(r - rx + rx * Math.sin((i / 5) * (Math.PI / 2)), ry - ry * Math.cos((i / 5) * (Math.PI / 2))));
      for (let i = 0; i <= 5; i++) pts.push(new THREE.Vector2(r - rx + rx * Math.cos((i / 5) * (Math.PI / 2)), h - ry + ry * Math.sin((i / 5) * (Math.PI / 2))));
      pts.push(new THREE.Vector2(0, h));
      const geo = new THREE.LatheGeometry(pts, 24), pod = new THREE.Mesh(geo, M.soft);
      pod.position.y = lift;
      g.add(pod);
      G.c(g, S.gloss, r * 0.46, 0.0015, 0, lift + h + 0.0006, 0);
      g.userData.dispose = () => geo.dispose();
      return g;
    }
    case "loveseat":
    case "armchair":
    case "tubchair": {
      const arm = Math.min(0.13, L * 0.16), back = Math.min(0.18, D * 0.28), seat = H * 0.62;
      b(M.soft, L, seat - 0.06, D, 0, (seat - 0.06) / 2 + 0.02, 0);
      b(M.soft, L, H * 1.2, back, 0, H * 0.6, D / 2 - back / 2);
      for (const s of [-1, 1]) b(M.soft, arm, H * 0.92, D, s * (L / 2 - arm / 2), H * 0.46, 0);
      const inner = L - arm * 2, n = Math.max(1, Math.round(inner / 0.65));
      for (let i = 0; i < n; i++) {
        const x = -inner / 2 + (inner / n) * (i + 0.5);
        b(M.soft, inner / n - 0.012, 0.09, D - back - 0.02, x, seat - 0.02, -back / 2);
        b(M.soft, inner / n - 0.02, H * 0.6, 0.1, x, seat + H * 0.28, D / 2 - back - 0.03).rotation.x = 0.16;
      }
      return g;
    }
  }
  return null;
}
