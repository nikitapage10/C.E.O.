import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { IdeaStage } from "../../../api/_spire/shape.ts";
import { canvas, rand, type Kit } from "@ceo/engine/web/kit3d.ts";
import type { Floor } from "../data/floors.ts";
import { D, FH, SLAB, W, type Stuff } from "./towerShell.ts";

/**
 * The Spire's four floors (#1374), bottom to top: the engine room (running costs), the counting house (invoices), the
 * theatre (the show) and the model room (ideas). `furnish` builds what is always there; `fill` stands the real things
 * on it: a gauge for each limit, a folder for each invoice, a column for each post, a model for each idea. Nothing on a
 * floor is made up, and a floor with no answer stands empty.
 */

export type Room = Exclude<Floor, "tower">;
export const BASE: Record<Room, number> = { costs: 0, invoices: FH, show: FH * 2, ideas: FH * 3 };
export const PILE_MAX = 14;
export const MODELS_MAX = 10;

export interface TowerFacts {
  /** What each floor's sign says beside its name; empty for nothing. */
  signs: Record<Room, string>;
  needs: Record<Room, boolean>;
  /** Not the ones set aside; the ones furthest along first. */
  ideas: { id: string; title: string; stage: Exclude<IdeaStage, "shelf">; answered: number }[];
  /** Oldest first. */
  posts: { id: string; title: string; views: number; platform: string }[];
  followers: number | null;
  piles: { drafts: number; open: number; overdue: number; paid: number } | null;
  gauges: { id: string; label: string; says: string; used: number }[];
  hide: boolean;
}

const SANS = '"Jost Variable", Jost, Futura, "Century Gothic", sans-serif';
export const PILES = ["drafts", "open", "overdue", "paid"] as const;
const PILE_X = [-4.05, -1.35, 1.35, 4.05];
const COUNTER_Z = -2.2;
const STAGE_Z = -4.1;

function clip(x: CanvasRenderingContext2D, s: string, w: number): string {
  if (x.measureText(s).width <= w) return s;
  while (s && x.measureText(`${s}…`).width > w) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
function lines(x: CanvasRenderingContext2D, s: string, w: number, most = 2): string[] {
  const out: string[] = [];
  let cur = "";
  for (const word of s.split(" ")) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && x.measureText(next).width > w) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  out.push(cur);
  const kept = out.slice(0, most);
  if (out.length > most) kept[most - 1] = `${kept[most - 1]!}…`;
  return kept.map((l) => clip(x, l, w));
}

/** A panel wall in the floor's own colour: fluted piers with a deco fan over each bay. */
function wallpaper(base: string, line: string, bays: number): HTMLCanvasElement {
  const [c, x] = canvas(1536, 768), w = 1536 / bays;
  x.fillStyle = base;
  x.fillRect(0, 0, 1536, 768);
  const r = rand(19);
  for (let i = 0; i < 260; i++) {
    x.strokeStyle = r() < 0.5 ? "rgba(255,255,255,.028)" : "rgba(0,0,0,.09)";
    x.lineWidth = 1 + r() * 5;
    x.beginPath();
    let px = r() * 1536, py = r() * 768;
    x.moveTo(px, py);
    for (let q = 0; q < 5; q++) x.lineTo((px += (r() - 0.35) * 160), (py += (r() - 0.5) * 150));
    x.stroke();
  }
  x.strokeStyle = line;
  for (let b = 0; b < bays; b++) {
    const l = b * w, mid = l + w / 2;
    for (const d of [8, 18, 28]) {
      x.lineWidth = d === 8 ? 5 : 2;
      x.beginPath();
      x.moveTo(l + d, 768);
      x.lineTo(l + d, 0);
      x.moveTo(l + w - d, 768);
      x.lineTo(l + w - d, 0);
      x.stroke();
    }
    x.lineWidth = 3;
    for (let q = 0; q <= 10; q++) {
      const a = Math.PI + (q / 10) * Math.PI;
      x.beginPath();
      x.moveTo(mid + Math.cos(a) * 18, 210 + Math.sin(a) * 18);
      x.lineTo(mid + Math.cos(a) * (w / 2 - 36), 210 + Math.sin(a) * 150);
      x.stroke();
    }
    x.beginPath();
    x.ellipse(mid, 210, w / 2 - 36, 150, 0, Math.PI, 0);
    x.moveTo(l + 36, 210);
    x.lineTo(l + w - 36, 210);
    x.stroke();
    x.lineWidth = 2;
    x.strokeRect(l + 44, 236, w - 88, 480);
  }
  return c;
}
function marble(a: string, b: string, line: string): HTMLCanvasElement {
  const [c, x] = canvas(512, 512), r = rand(43);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    x.fillStyle = (i + j) % 2 ? a : b;
    x.fillRect(i * 256, j * 256, 256, 256);
  }
  for (let i = 0; i < 70; i++) {
    x.strokeStyle = `rgba(255,255,255,${0.02 + r() * 0.07})`;
    x.lineWidth = r() * 2.4;
    x.beginPath();
    let px = r() * 512, py = r() * 512;
    x.moveTo(px, py);
    for (let q = 0; q < 6; q++) x.lineTo((px += (r() - 0.4) * 90), (py += (r() - 0.5) * 90));
    x.stroke();
  }
  x.strokeStyle = line;
  x.lineWidth = 3;
  x.strokeRect(0, 0, 256, 256);
  x.strokeRect(256, 256, 256, 256);
  return c;
}

export interface Rooms {
  wheel: THREE.Group;
  /** The parts to tap, by floor. */
  picks: { o: THREE.Object3D; go: Room }[];
  screen: { c: HTMLCanvasElement; x: CanvasRenderingContext2D; tex: THREE.CanvasTexture };
}

export function furnish(k: Kit, s: Stuff, into: THREE.Object3D): Rooms {
  const picks: Rooms["picks"] = [];
  const floor = (id: Room, wall: [string, string, number] | null, tile: [string, string, string], lamp: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.y = BASE[id];
    into.add(g);
    picks.push({ o: g, go: id });
    const t = k.tex(marble(...tile), true);
    t.repeat.set(5, 2.8);
    k.box(W, 0.06, D, k.mat({ map: t, roughness: 0.16, metalness: 0.12 }), 0, -0.02, -D / 2, g).castShadow = false;
    if (wall) {
      const p = k.tex(wallpaper(...wall), true);
      k.box(W, FH - SLAB, 0.1, k.mat({ map: p, roughness: 0.5, metalness: 0.15 }), 0, (FH - SLAB) / 2, -D, g, false);
      const q = k.tex(wallpaper(wall[0], wall[1], 3), true);
      for (const d of [-1, 1]) k.box(0.1, FH - SLAB, D, k.mat({ map: q, roughness: 0.5, metalness: 0.15 }), d * (W / 2), (FH - SLAB) / 2, -D / 2, g, false);
    }
    // A stepped cornice with a strip of light behind it.
    const strip = k.keep(new THREE.MeshBasicMaterial({ color: lamp }));
    for (const [i, y] of [[0, 0.12], [1, 0.3]] as const) k.box(W - i * 0.5, 0.16, 0.5 - i * 0.18, s.gold, 0, FH - SLAB - y, -D + 0.3 - i * 0.05, g, false);
    k.box(W - 0.8, 0.05, 0.08, strip, 0, FH - SLAB - 0.44, -D + 0.24, g, false);
    k.box(W - 0.6, 0.06, 0.12, strip, 0, FH - SLAB - 0.04, -0.7, g, false);
    k.box(W, 0.14, 0.16, s.gold, 0, 0.08, -D + 0.1, g, false);
    return g;
  };

  /* ── the engine room ── */
  const engine = floor("costs", ["#21150f", "#8a5a33", 5], ["#1c1512", "#2a1f19", "#6b4a2a"], 0xff9a4d);
  const wheel = new THREE.Group();
  wheel.position.set(0, 2.55, -5.75);
  engine.add(wheel);
  k.mesh(new THREE.TorusGeometry(2.15, 0.17, 12, 72), s.dull, 0, 0, 0, wheel);
  k.mesh(new THREE.TorusGeometry(1.2, 0.07, 8, 60), s.gold, 0, 0, 0, wheel);
  k.rod(0.36, 0.7, s.gold, "z", 0, 0, 0.1, wheel, 24);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    k.box(0.13, 1.95, 0.12, s.dull, Math.cos(a) * 1.08, Math.sin(a) * 1.08, 0, wheel).rotation.z = a - Math.PI / 2;
  }
  const cogs = k.keep(new THREE.InstancedMesh(k.keep(new THREE.BoxGeometry(0.2, 0.3, 0.34)), s.dull, 40)), m = new THREE.Matrix4();
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    cogs.setMatrixAt(i, m.makeRotationZ(a - Math.PI / 2).setPosition(Math.cos(a) * 2.38, Math.sin(a) * 2.38, 0));
  }
  wheel.add(cogs);
  for (const q of [-1, 1]) {
    k.rod(0.14, W / 2 - 1, s.dull, "x", q * (W / 4 + 0.5), 4.55, -5.9, engine);
    k.rod(0.09, W - 1, s.gold, "x", 0, 4.2 - q * 0.17, -6.2, engine);
    k.box(1.3, 3.4, 0.9, s.black, q * 5.6, 1.7, -6.2, engine);
    for (let i = 0; i < 3; i++) k.box(1.34, 0.06, 0.94, s.gold, q * 5.6, 0.9 + i * 0.9, -6.2, engine, false);
  }

  /* ── the counting house ── */
  const house = floor("invoices", ["#0c2a22", "#b8923f", 5], ["#0d2019", "#e3dac6", "#a88743"], 0xffd28a);
  const vault = new THREE.Group();
  vault.position.set(0, 2.55, -6.75);
  house.add(vault);
  const steel = k.mat({ color: 0x565c62, roughness: 0.38, metalness: 1 });
  k.mesh(new THREE.TorusGeometry(2.2, 0.24, 16, 80), s.gold, 0, 0, 0.1, vault);
  k.rod(2.05, 0.4, steel, "z", 0, 0, 0.1, vault, 72);
  for (const [r, w] of [[1.75, 0.05], [1.05, 0.07]] as const) k.mesh(new THREE.TorusGeometry(r, w, 10, 72), s.gold, 0, 0, 0.32, vault, false);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    k.rod(0.09, 0.14, s.gold, "z", Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0.34, vault, 12);
    if (i % 4 === 0) k.rod(0.055, 1.5, s.gold, "x", Math.cos(a + 0.4) * 0.44, Math.sin(a + 0.4) * 0.44, 0.62, vault, 10).rotation.z = a + 0.4;
  }
  k.mesh(new THREE.TorusGeometry(0.72, 0.055, 10, 48), s.gold, 0, 0, 0.62, vault);
  k.rod(0.22, 0.5, s.gold, "z", 0, 0, 0.5, vault, 24);
  // The counter, inlaid, with a green lamp between each pair of trays.
  k.box(11.4, 1.15, 1.5, s.black, 0, 0.58, COUNTER_Z, house);
  k.box(11.7, 0.12, 1.75, k.mat({ color: 0x4a2414, roughness: 0.25 }), 0, 1.2, COUNTER_Z, house);
  for (const y of [0.1, 1.08]) k.box(11.45, 0.06, 1.56, s.gold, 0, y, COUNTER_Z, house, false);
  for (let i = 0; i < 24; i++) if (PILE_X.every((x) => Math.abs(x + 5.5 - i * (11 / 23)) > 0.82)) k.box(0.05, 0.86, 0.05, s.gold, -5.5 + i * (11 / 23), 0.6, COUNTER_Z + 0.76, house, false);
  const shade = k.mat({ color: 0x0f7a4f, emissive: 0x11a066, emissiveIntensity: 0.7, roughness: 0.2, side: THREE.DoubleSide });
  for (const x of [-2.7, 0, 2.7]) {
    k.rod(0.2, 0.06, s.gold, "y", x, 1.29, COUNTER_Z - 0.3, house, 24);
    k.rod(0.035, 0.8, s.gold, "y", x, 1.68, COUNTER_Z - 0.3, house, 8);
    k.mesh(new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.48, 0.24, 0.24), shade, x, 1.98, COUNTER_Z - 0.2, house, false);
  }
  for (const x of PILE_X) {
    k.box(1.35, 0.05, 1.15, s.gold, x, 1.285, COUNTER_Z, house);
    for (const d of [-1, 1]) k.box(0.05, 0.2, 1.15, s.gold, x + d * 0.66, 1.36, COUNTER_Z, house);
  }

  /* ── the theatre ── */
  const hall = floor("show", ["#2b0c14", "#a37a3a", 5], ["#1b0c10", "#26121a", "#7a5630"], 0xffc48a);
  k.box(10.4, 0.55, 2.7, k.mat({ color: 0x3c2114, roughness: 0.4 }), 0, 0.27, STAGE_Z - 0.55, hall);
  k.box(10.5, 0.1, 0.1, s.gold, 0, 0.52, STAGE_Z + 0.82, hall, false);
  const foot = k.keep(new THREE.MeshBasicMaterial({ color: 0xffdf9e }));
  for (let i = 0; i < 15; i++) k.mesh(new THREE.SphereGeometry(0.06, 10, 8), foot, -4.9 + i * 0.7, 0.62, STAGE_Z + 0.76, hall, false);
  const [sc, sx] = canvas(1280, 640), tex = k.tex(sc);
  k.box(8, 4, 0.14, s.black, 0, 3.02, -6.7, hall);
  k.mesh(new THREE.PlaneGeometry(7.7, 3.85), k.keep(new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })), 0, 3.02, -6.61, hall, false);
  // Velvet, drawn back to each side, and a swag along the top.
  const velvet = k.mat({ color: 0x8c1322, roughness: 0.75, side: THREE.DoubleSide });
  for (const q of [-1, 1]) {
    const c = new THREE.PlaneGeometry(2.6, 4.9, 60, 20), p = c.getAttribute("position");
    for (let i = 0; i < p.count; i++) {
      const v = p.getY(i) / 4.9 + 0.5, tie = 1 - 0.42 * Math.exp(-Math.pow((v - 0.34) * 4.2, 2)), u = (p.getX(i) / 2.6 + 0.5) * tie;
      p.setXYZ(i, u * 2.6 * -q, p.getY(i), Math.sin(u * 42) * 0.13 * (0.7 + v * 0.3));
    }
    c.computeVertexNormals();
    k.mesh(c, velvet, q * (W / 2 - 0.05), 2.55, -5.7, hall);
    k.mesh(new THREE.TorusGeometry(0.5, 0.06, 8, 30), s.gold, q * (W / 2 - 0.75), 1.75, -5.7, hall, false).rotation.x = Math.PI / 2;
  }
  const swag = new THREE.PlaneGeometry(W, 1, 160, 8), sp = swag.getAttribute("position");
  for (let i = 0; i < sp.count; i++) {
    const u = sp.getX(i), v = 0.5 - sp.getY(i), dip = Math.abs(Math.sin((u / W + 0.5) * Math.PI * 5));
    sp.setXYZ(i, u, -v * (0.34 + dip * 0.42), Math.sin(v * 14 + dip * 5) * 0.05 + dip * 0.12);
  }
  swag.computeVertexNormals();
  k.mesh(swag, velvet, 0, FH - SLAB - 0.32, -5.4, hall);
  // Two rows of seats, their backs to us.
  const seat = k.keep(new RoundedBoxGeometry(0.66, 0.74, 0.2, 4, 0.1).rotateX(0.14)), plush = k.mat({ color: 0x6e1420, roughness: 0.7 });
  const seats = k.keep(new THREE.InstancedMesh(seat, plush, 27)), cushions = k.keep(new THREE.InstancedMesh(k.keep(new RoundedBoxGeometry(0.62, 0.16, 0.5, 3, 0.07)), plush, 27));
  const arms = k.keep(new THREE.InstancedMesh(k.keep(new RoundedBoxGeometry(0.07, 0.46, 0.5, 2, 0.03)), s.dull, 29));
  for (let i = 0; i < 27; i++) {
    const back = i < 14;
    const x = (back ? i - 6.5 : i - 20) * 0.84, y = back ? 0.36 : 0.26, z = back ? -1.6 : -0.6;
    seats.setMatrixAt(i, m.identity().setPosition(x, y, z));
    cushions.setMatrixAt(i, m.identity().setPosition(x, y - 0.1, z - 0.3));
    arms.setMatrixAt(back ? i : i + 1, m.identity().setPosition(x - 0.42, y - 0.08, z - 0.2));
    if (i === 13 || i === 26) arms.setMatrixAt(back ? 14 : 28, m.identity().setPosition(x + 0.42, y - 0.08, z - 0.2));
  }
  for (const q of [seats, cushions, arms]) {
    q.castShadow = q.receiveShadow = true;
    hall.add(q);
  }
  // A chandelier to each side of the house: gold hoops of small lamps, one inside the other.
  const bulb = k.keep(new THREE.MeshBasicMaterial({ color: 0xffe3ae })), drop = k.keep(new THREE.InstancedMesh(k.keep(new THREE.SphereGeometry(0.045, 8, 6)), bulb, 96));
  let lamp = 0;
  for (const x of [-3.9, 3.9]) {
    for (const [r, y, n] of [[0.85, 4.5, 24], [0.55, 4.26, 16], [0.26, 4.05, 8]] as const) {
      k.mesh(new THREE.TorusGeometry(r, 0.03, 8, 48).rotateX(Math.PI / 2), s.gold, x, y, -2.8, hall, false);
      for (let i = 0; i < n; i++) drop.setMatrixAt(lamp++, m.identity().setPosition(x + Math.cos((i / n) * Math.PI * 2) * r, y - 0.09, -2.8 + Math.sin((i / n) * Math.PI * 2) * r));
    }
    k.rod(0.025, 1.3, s.gold, "y", x, 4.65, -2.8, hall, 8);
  }
  hall.add(drop);

  /* ── the model room ── */
  const room = floor("ideas", null, ["#0f1420", "#1c2434", "#80683a"], 0xffd9a0);
  // Its back wall is one great window: dark mullions, a rising sun of glazing bars.
  const back = -D;
  k.box(W, 0.5, 0.35, s.black, 0, 0.25, back, room);
  k.box(W, 0.35, 0.35, s.black, 0, FH - SLAB - 0.16, back, room);
  for (let i = 0; i <= 6; i++) k.box(i % 6 ? 0.12 : 0.6, FH - SLAB, 0.3, i % 6 ? s.gold : s.black, -W / 2 + i * (W / 6), (FH - SLAB) / 2, back, room);
  k.box(W, 0.07, 0.16, s.gold, 0, 3.4, back, room);
  for (let i = 1; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    k.box(0.05, 2, 0.08, s.gold, Math.cos(a) * 2.25, 3.4 + Math.sin(a) * 0.98, back, room, false).rotation.z = a - Math.PI / 2;
  }
  for (const r of [1.2, 3.1]) k.mesh(new THREE.TorusGeometry(r, 0.045, 8, 60, Math.PI).scale(1, 1.85 / 3.1, 1), s.gold, 0, 3.4, back, room, false);
  for (const d of [-1, 1]) k.box(0.1, FH - SLAB, D, k.mat({ map: k.tex(wallpaper("#121a2b", "#a98a4d", 3)), roughness: 0.5 }), d * (W / 2), (FH - SLAB) / 2, -D / 2, room, false);
  k.box(W - 1.4, 0.34, 2.1, s.black, 0, 0.17, -4.9, room);
  k.box(W - 1.4, 0.05, 0.06, s.gold, 0, 0.34, -3.86, room, false);
  return { wheel, picks, screen: { c: sc, x: sx, tex } };
}

/* ── the real things ── */

/** A thing that grows into place when the numbers change. */
export interface Grower {
  o: THREE.Object3D;
  to: number;
}
export interface Filled {
  group: THREE.Group;
  /** Each real thing by its id, and how wide a ring round it is. */
  things: Map<string, { o: THREE.Object3D; r: number }>;
  growers: Grower[];
  picks: { o: THREE.Object3D; go: Room }[];
}

const hashOf = (id: string) => {
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  return n;
};
export const barHeight = (views: number, most: number) => (most > 0 ? 0.06 + 1.6 * Math.sqrt(views / most) : 0.06);

/** `k` is thrown away with the group, so a new set of facts leaves nothing behind. */
export function fill(k: Kit, s: Stuff, f: TowerFacts): Filled {
  const group = new THREE.Group(), growers: Grower[] = [], picks: Filled["picks"] = [], things: Filled["things"] = new Map();
  /** A thing to point at: what it is, and what it says. */
  const thing = (o: THREE.Object3D, id: string, r: number, name: string, says: string) => {
    Object.assign(o.userData, { pick: id, tip: { name: hid(name), says: hid(says) } });
    things.set(id, { o, r });
  };
  const at = (go: Room) => {
    const g = new THREE.Group();
    g.position.y = BASE[go];
    group.add(g);
    picks.push({ o: g, go });
    return g;
  };
  const text = (w: number, h: number, px: number, draw: (x: CanvasRenderingContext2D, W: number, H: number) => void): THREE.MeshBasicMaterial => {
    const [c, x] = canvas(Math.round(w * px), Math.round(h * px));
    draw(x, c.width, c.height);
    return k.keep(new THREE.MeshBasicMaterial({ map: k.tex(c), transparent: true, toneMapped: false }));
  };
  const plaque = (o: THREE.Object3D, w: number, h: number, x: number, y: number, z: number, rows: { t: string; size: number; color: string; lines?: number }[], tilt = 0) => {
    const p = k.mesh(new THREE.PlaneGeometry(w, h), text(w, h, 190, (q, cw, ch) => {
      q.fillStyle = "#0b0c10";
      q.fillRect(0, 0, cw, ch);
      q.strokeStyle = "#c79a4b";
      q.lineWidth = 4;
      q.strokeRect(5, 5, cw - 10, ch - 10);
      q.textAlign = "center";
      q.textBaseline = "middle";
      const all = rows.flatMap((r) => {
        q.font = `500 ${r.size}px ${SANS}`;
        return lines(q, r.t, cw - 34, r.lines ?? 1).map((l) => ({ ...r, t: l }));
      });
      const tall = all.reduce((n, r) => n + r.size * 1.14, 0);
      let y0 = (ch - tall) / 2;
      for (const r of all) {
        q.font = `500 ${r.size}px ${SANS}`;
        q.fillStyle = r.color;
        q.fillText(r.t, cw / 2, y0 + r.size * 0.6);
        y0 += r.size * 1.14;
      }
    }), x, y, z, o, false);
    p.rotation.x = tilt;
  };
  const hid = (t: string) => (f.hide ? "•••" : t);

  // The signs along the slabs, in raised-looking gold.
  for (const [id, name] of [["ideas", "IDEAS"], ["show", "THE SHOW"], ["invoices", "INVOICES"], ["costs", "COSTS"]] as const) {
    const w = W - 1;
    const sign = k.mesh(new THREE.PlaneGeometry(w, SLAB * 0.8), text(w, SLAB * 0.8, 110, (q, cw, ch) => {
      q.textBaseline = "middle";
      (q as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "14px";
      q.font = `500 ${ch * 0.74}px ${SANS}`;
      q.fillStyle = "#f2cd86";
      q.fillText(name, 8, ch * 0.55);
      if (!f.signs[id]) return;
      (q as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = "2px";
      q.textAlign = "right";
      q.fillStyle = f.needs[id] ? "#ff9d74" : "#fff3da";
      q.fillText(hid(f.signs[id]), cw - 8, ch * 0.55);
    }), 0, BASE[id] - SLAB / 2, 0.31, group, false);
    picks.push({ o: sign, go: id });
  }

  /* gauges */
  const engine = at("costs"), n = Math.min(8, f.gauges.length), gap = Math.min(1.9, 11.4 / Math.max(1, n));
  const tube = k.keep(new THREE.CylinderGeometry(0.46, 0.46, 2.7, 32, 1, true)), pour = k.keep(new THREE.CylinderGeometry(0.4, 0.4, 2.6, 32).translate(0, 1.3, 0));
  const glass = k.mat({ color: 0xffe2bd, roughness: 0.05, transparent: true, opacity: 0.17, side: THREE.DoubleSide, depthWrite: false });
  f.gauges.slice(0, 8).forEach((g, i) => {
    const x = (i - (n - 1) / 2) * gap, o = new THREE.Group(), hot = g.used >= 0.9;
    o.position.set(x, 0, -3.1);
    thing(o, g.id, 0.78, g.label, g.says);
    engine.add(o);
    k.rod(0.66, 0.24, s.black, "y", 0, 0.12, 0, o, 40);
    k.rod(0.58, 0.86, s.black, "y", 0, 0.62, 0, o, 40);
    for (const y of [0.25, 1.08, 3.86]) k.rod(0.6, 0.08, s.gold, "y", 0, y, 0, o, 40);
    k.rod(0.5, 0.28, s.dull, "y", 0, 4.02, 0, o, 32);
    k.rod(0.13, FH - SLAB - 4.1, s.dull, "y", 0, (FH - SLAB + 4.1) / 2, 0, o, 14);
    const col = hot ? 0xe01c08 : 0xe86a08;
    const level = k.mesh(pour, k.mat({ color: col, emissive: col, emissiveIntensity: 0.38, roughness: 0.3 }), 0, 1.14, 0, o, false);
    level.scale.y = 0.001;
    growers.push({ o: level, to: Math.max(0.012, Math.min(1, g.used)) });
    k.mesh(tube, glass, 0, 2.48, 0, o, false).renderOrder = 3;
    for (let t = 1; t < 4; t++) k.mesh(new THREE.TorusGeometry(0.47, 0.012, 6, 40).rotateX(Math.PI / 2), s.gold, 0, 1.14 + t * 0.65, 0, o, false);
    plaque(o, Math.min(1.5, gap - 0.12), 0.66, 0, 0.64, 0.68, [{ t: g.label, size: 31, color: "#f3e7cf" }, { t: hid(g.says), size: 29, color: hot ? "#ff9d74" : "#e7bd72" }]);
  });

  /* invoices */
  const house = at("invoices");
  const paper = { drafts: 0xe9dcc0, open: 0x5d86b5, overdue: 0xc8402c, paid: 0x4f9a66 } as const, named = { drafts: "Drafts", open: "Open", overdue: "Late", paid: "Paid" } as const;
  const folder = k.keep(new THREE.BoxGeometry(1.06, 0.075, 0.84)), sheet = k.mat({ color: 0xf6f0e2, roughness: 0.9 }), leaf = k.keep(new THREE.BoxGeometry(1, 0.035, 0.78));
  PILES.forEach((id, i) => {
    const o = new THREE.Group();
    o.position.set(PILE_X[i]!, 1.31, COUNTER_Z);
    house.add(o);
    // Open counts the late ones too, so they lie in one pile only.
    const count = f.piles ? (id === "open" ? f.piles.open - f.piles.overdue : f.piles[id]) : 0;
    thing(o, id, 0.84, named[id], f.piles ? `${count} ${count === 1 ? "invoice" : "invoices"}` : "");
    const r = rand(hashOf(id)), skin = k.mat({ color: paper[id], roughness: 0.65 });
    for (let q = 0; q < Math.min(PILE_MAX, count); q++) {
      const y = q * 0.115 + 0.045, turn = (r() - 0.5) * 0.24, dx = (r() - 0.5) * 0.1;
      k.mesh(folder, skin, dx, y, 0, o).rotation.y = turn;
      k.mesh(leaf, sheet, dx + 0.02, y + 0.052, 0.02, o, false).rotation.y = turn;
    }
    plaque(o, 1.5, 0.74, 0, -0.68, 0.83, [{ t: f.piles ? hid(String(id === "open" ? count : f.piles[id])) : "–", size: 62, color: id === "overdue" && count ? "#ff9d74" : "#fff3da" }, { t: named[id], size: 34, color: "#e7bd72" }]);
  });

  /* posts */
  const hall = at("show"), posts = f.posts.slice(-14), most = Math.max(0, ...posts.map((p) => p.views));
  posts.forEach((p, i) => {
    const o = new THREE.Group(), col = p.platform === "tiktok" ? 0x0f9a94 : 0xcc2464;
    o.position.set((i - (posts.length - 1) / 2) * 0.66, 0.55, STAGE_Z);
    thing(o, p.id, 0.36, p.title, `${p.views.toLocaleString("en-US")} ${p.views === 1 ? "view" : "views"}`);
    hall.add(o);
    k.box(0.5, 0.08, 0.5, s.gold, 0, 0.04, 0, o);
    const bar = k.mesh(new THREE.BoxGeometry(0.36, 1, 0.36).translate(0, 0.5, 0), k.mat({ color: col, emissive: col, emissiveIntensity: 0.2, roughness: 0.3 }), 0, 0.08, 0, o);
    bar.scale.y = 0.001;
    growers.push({ o: bar, to: f.hide ? 0.8 : barHeight(p.views, most) });
  });

  /* ideas */
  const room = at("ideas"), ideas = f.ideas.slice(0, MODELS_MAX), rear = ideas.length > 5 ? Math.min(5, ideas.length - 5) : 0;
  ideas.forEach((d, i) => {
    const back = i >= 5, inRow = back ? rear : Math.min(5, ideas.length), q = back ? i - 5 : i;
    const o = new THREE.Group();
    o.position.set((q - (inRow - 1) / 2) * 2.42 + (back && rear === 5 ? 0 : 0), back ? 0.34 : 0, back ? -4.9 : -1.75);
    thing(o, d.id, 0.9, d.title, d.stage === "run" ? "Running" : d.stage === "test" ? "Trying it" : `${d.answered} of 3 answered`);
    room.add(o);
    const ph = back ? 2.1 : 0.92;
    k.rod(0.74, 0.12, s.gold, "y", 0, 0.06, 0, o, 40);
    k.rod(0.66, ph - 0.1, s.black, "y", 0, ph / 2, 0, o, 40);
    k.rod(0.76, 0.1, s.gold, "y", 0, ph, 0, o, 40);
    plaque(o, 1.72, 0.56, 0, ph - 0.36, 0.78, [{ t: hid(d.title), size: 37, color: "#fff3da", lines: 2 }]);
    const model = new THREE.Group();
    model.position.y = ph + 0.05;
    o.add(model);
    building(k, s, model, d);
  });
  return { group, things, growers, picks };
}

/**
 * An idea as a small building of its own: three tiers, one for each question it has to answer. An answered one is solid,
 * the rest only gold wire. Being tried puts scaffolding round it; running lights its windows.
 */
function building(k: Kit, s: Stuff, into: THREE.Group, d: TowerFacts["ideas"][number]) {
  const n = hashOf(d.id + d.title), round = n % 3 === 0, lit = d.stage === "run", solid = lit ? 3 : d.answered;
  const skin = lit
    ? k.mat({ color: 0xe5bd6d, roughness: 0.25, metalness: 0.95, emissive: 0x7a4a10, emissiveIntensity: 0.5 })
    : k.mat({ color: d.stage === "test" ? 0xd8c9a6 : 0xb9ae98, roughness: 0.55 });
  const pane = k.keep(new THREE.MeshBasicMaterial({ color: lit ? 0xffdf9a : 0x1c2230 }));
  let y = 0;
  for (let t = 0; t < 3; t++) {
    const w = 0.86 - t * 0.24 - ((n >> (t * 2)) % 3) * 0.03, h = 0.52 + ((n >> (t * 3 + 2)) % 4) * 0.1, dw = w * (0.78 + ((n >> 5) % 3) * 0.1);
    const g = round ? new THREE.CylinderGeometry(w / 2, w / 2 + 0.03, h, t === 0 ? 10 : 8) : new THREE.BoxGeometry(w, h, dw);
    if (t < solid) {
      k.mesh(g, skin, 0, y + h / 2, 0, into);
      const cols = 4 - t;
      if (!round) for (let c = 0; c < cols; c++) k.box(0.055, h * 0.7, 0.012, pane, (c - (cols - 1) / 2) * (w / cols), y + h / 2, dw / 2 + 0.004, into, false);
      k.box(w + 0.05, 0.035, (round ? w : dw) + 0.05, s.gold, 0, y + h, 0, into, false);
    } else {
      const l = new THREE.LineSegments(k.keep(new THREE.EdgesGeometry(k.keep(g), 8)), s.wire);
      l.position.y = y + h / 2;
      into.add(l);
    }
    y += h;
  }
  const tip = new THREE.ConeGeometry(0.06, 0.5, 6);
  if (solid === 3) k.mesh(tip, s.gold, 0, y + 0.25, 0, into);
  else {
    const l = new THREE.LineSegments(k.keep(new THREE.EdgesGeometry(k.keep(tip))), s.wire);
    l.position.y = y + 0.25;
    into.add(l);
  }
  if (d.stage !== "test") return;
  const b = 0.55;
  for (const x of [-b, b]) for (const z of [-b, b]) k.rod(0.016, y, s.dull, "y", x, y / 2, z, into, 6);
  for (let q = 1; q <= 4; q++) for (const e of [-b, b]) {
    k.rod(0.013, b * 2, s.dull, "x", 0, (y * q) / 4, e, into, 6);
    k.rod(0.013, b * 2, s.dull, "z", e, (y * q) / 4, 0, into, 6);
  }
  // A crane over the top.
  k.rod(0.022, 0.7, s.gold, "y", b, y + 0.35, b, into, 6);
  k.rod(0.018, 1.1, s.gold, "x", b - 0.35, y + 0.68, b, into, 6);
  k.rod(0.006, 0.4, s.gold, "y", b - 0.75, y + 0.48, b, into, 4);
}

/** The theatre's screen: how many follow the show, and how big the tallest column is. */
export function paintScreen(q: Rooms["screen"], f: TowerFacts | null) {
  const { x, tex } = q, g = x.createLinearGradient(0, 0, 0, 640);
  g.addColorStop(0, "#1d1420");
  g.addColorStop(1, "#3a1c1f");
  x.fillStyle = g;
  x.fillRect(0, 0, 1280, 640);
  x.save();
  x.translate(640, 660);
  for (let i = 0; i < 26; i++) {
    x.rotate((Math.PI * 2) / 26);
    x.fillStyle = "rgba(240,190,110,.055)";
    x.beginPath();
    x.moveTo(0, 0);
    x.lineTo(-62, -1200);
    x.lineTo(62, -1200);
    x.fill();
  }
  x.restore();
  x.strokeStyle = "#c79a4b";
  x.lineWidth = 5;
  x.strokeRect(22, 22, 1236, 596);
  x.textAlign = "center";
  if (f && f.followers !== null) {
    x.fillStyle = "#fff3da";
    x.font = `400 176px ${SANS}`;
    x.fillText(f.hide ? "•••" : f.followers.toLocaleString("en-US"), 640, 268);
    x.fillStyle = "#f0c878";
    x.font = `400 50px ${SANS}`;
    x.fillText("followers", 640, 334);
  }
  tex.needsUpdate = true;
}
