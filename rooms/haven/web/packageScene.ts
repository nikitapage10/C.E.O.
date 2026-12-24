import { carrierOf, paintCarrier } from "./carriers.ts";
import { canvasDpr } from "@ceo/engine/web/phone.ts";
import * as THREE from "three";
import { readyFirst } from "./readyFirst.ts";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { barsOf, spaced } from "./barcode.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import { lobby } from "./packageLobby.ts";
import { blank, sheet, sheetsReady } from "./packageSheets.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * The package lockers (#1353), after the building's own (Nikita, 2026-12-23): gray wood-grain doors with black locks,
 * standing in its lobby (packageLobby.ts). Kiosk A is the big bank along one wall, Kiosk B a shorter one round the corner,
 * and the package room its own little room full of parcels. The camera walks to whichever has the chosen one. A locker with something in it stands
 * open with its light on; the chosen parcel comes out, up to the glass, and turns in the hand; its shipping label carries
 * the real barcode and code. Picked up, it leaves and the door shuts behind it.
 *
 * Drawn, not surveyed: no number is painted on a door, and the other parcels in the package room are only dressing, with
 * no label on them. Plain three.js, no React. The page (PackagesTab.tsx) owns the words and the controls.
 */

export interface SceneParcel {
  id: string;
  /** "A" is the big bank; any other kiosk the shorter one round the corner. */
  kiosk: string;
  /** The box number, or null for the package room. */
  box: string | null;
  size: string;
  code: string | null;
  /** The label's lines: where it is, who brought it, when. */
  place: string;
  carrier: string;
  when: string;
}

export interface SceneInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const COL = 1.02;
/** Kiosk A's columns and Kiosk B's, bottom to top: door heights by size letter. */
const STACKS: Record<string, string[][]> = {
  A: [["L", "M", "S", "M"], ["XL", "M", "M"], ["M", "M", "S", "L"], ["L", "S", "S", "L"], ["M", "L", "M", "S"], ["XL", "S", "L"], ["L", "M", "S", "M"], ["M", "S", "M", "L"]],
  B: [["L", "M", "S", "M"], ["XL", "M", "M"], ["M", "S", "M", "L"], ["L", "S", "S", "L"], ["M", "M", "S", "L"], ["XL", "S", "L"]],
};
/** The columns that hold the touch screens. */
const SCREEN_AT: Record<string, number> = { A: 4, B: 2 };
const TALL: Record<string, number> = { S: 0.42, M: 0.66, L: 1.02, XL: 1.5 };
const WALL_H = 3.1;
const PLINTH = 0.16;
const TOP = PLINTH + WALL_H;
const CEIL = 4.5;
/** The faces of the walls behind A and behind B, and the one at the far end. */
const WALL_Z = -0.85;
const END_Z = -10.4;
/** Kiosk A runs left from the corner along z = 0; Kiosk B runs back from it along x = SIDE, facing right. */
const SIDE = 0.34;
const B_START = -1.1;
const WALL_X = SIDE - 0.62;
/** The package room's doorway, left of Kiosk A, and how deep the room goes. */
const ROOM = { x: -9.95, w: 2.3, h: 3.05, d: 2.5 };
const NIGHT = 0x1d1c1c;
const FOV = 30;
/** Nothing chosen: far enough back, and `wide` enough across the free part of the page, for the package room and both kiosks, the lounge just at the edge. */
const ALL = { x: -2.8, z: -1, turn: 0.52, back: 11, wide: (57 * Math.PI) / 180 };

interface Slot {
  bank: "A" | "B";
  size: string;
  /** The door's middle, on its bank's face, and the way it faces. */
  x: number;
  y: number;
  z: number;
  ry: number;
  h: number;
  /** The bank's touch screen is here, not a door. */
  kiosk?: boolean;
}

/** Every door, from the stacks: Kiosk A's, then Kiosk B's. */
export function slotsOf(): Slot[] {
  const out: Slot[] = [];
  for (const bank of ["A", "B"] as const)
    STACKS[bank]!.forEach((stack, c) => {
      const fit = WALL_H / stack.reduce((s, k) => s + TALL[k]!, 0);
      const at = bank === "A" ? { x: -COL * (c + 0.5), z: 0, ry: 0 } : { x: SIDE, z: B_START - COL * (c + 0.5), ry: Math.PI / 2 };
      const col: Slot[] = [];
      let y = PLINTH;
      for (const size of stack) {
        const h = TALL[size]! * fit;
        col.push({ bank, size, ...at, y: y + h / 2, h });
        y += h;
      }
      // The screen sits at chest height.
      if (c === SCREEN_AT[bank]) col.reduce((a, b) => (Math.abs(b.y - 1.8) < Math.abs(a.y - 1.8) ? b : a)).kiosk = true;
      out.push(...col);
    });
  return out;
}

/** Which door each boxed parcel stands behind: its own bank, its own size when one is free, the same door every time. */
export function doorsFor(parcels: readonly SceneParcel[], slots = slotsOf()): Map<string, number> {
  const taken = new Set<number>();
  const out = new Map<string, number>();
  for (const p of parcels) {
    if (p.box === null) continue;
    const bank = p.kiosk === "A" ? "A" : "B";
    const free = slots.map((s, i) => ({ s, i })).filter(({ s, i }) => s.bank === bank && !s.kiosk && !taken.has(i));
    // Eye level first, so an open door is on screen; then by the box's number, so it keeps its place.
    const eye = (s: Slot) => s.y > 0.9 && s.y < 2.9;
    const same = free.filter(({ s }) => s.size === p.size && eye(s));
    const from = same.length ? same : free.filter(({ s }) => eye(s));
    const pool = from.length ? from : free;
    if (!pool.length) continue;
    const n = Number(p.box.replace(/\D/g, "")) || 0;
    const at = pool[n % pool.length]!.i;
    taken.add(at);
    out.set(p.id, at);
  }
  return out;
}

/** The same on a tall page (a phone): closer, and further round, so the lockers fill more of it than the floor and ceiling do. */
const ALL_TALL = { x: -3.25, z: -1.3, turn: 0.64, back: 10.6, wide: (54 * Math.PI) / 180 };

/** The package room's shelves, low to high; the middle one is where his parcels stand. */
const SHELVES = [0.62, 1.4, 2.2];

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

const FACE = '"Geist Variable", "Geist", system-ui, sans-serif';
const MONO = '"Geist Mono Variable", ui-monospace, monospace';

/** The shipping label. Hidden (the bar's Hide), it keeps its form and none of its facts. */
function paintLabel(c: HTMLCanvasElement, p: SceneParcel, hide: boolean) {
  const x = c.getContext("2d")!;
  const W = c.width, H = c.height;
  x.fillStyle = "#fbfaf5";
  x.fillRect(0, 0, W, H);
  x.strokeStyle = "#16181a";
  x.fillStyle = "#16181a";
  x.lineWidth = 6;
  x.strokeRect(22, 22, W - 44, H - 44);
  x.textBaseline = "alphabetic";
  const fit = (t: string, max: number, px: number, w = 700, f = FACE) => {
    let s = px;
    do x.font = `${w} ${s}px ${f}`;
    while (x.measureText(t).width > max && (s -= 4) > 20);
  };
  const place = hide ? "Hidden" : p.place;
  fit(place, W - 120, 104);
  x.fillText(place, 58, 146);
  x.beginPath();
  x.moveTo(22, 186);
  x.lineTo(W - 22, 186);
  x.stroke();
  const mark = hide ? null : carrierOf(p.carrier);
  if (mark) paintCarrier(x, mark, 58, 196, 78);
  else {
    fit(hide ? "" : p.carrier || "Parcel", W * 0.42, 50, 600);
    x.fillText(hide ? "" : p.carrier || "Parcel", 58, 246);
  }
  x.textAlign = "right";
  fit(hide ? "" : p.when, W * 0.46, 40, 400);
  x.fillText(hide ? "" : p.when, W - 58, 243);
  x.textAlign = "left";
  const code = hide ? "" : (p.code ?? "");
  const { bars, width } = barsOf(code);
  if (width) {
    const u = Math.floor((W - 150) / width), x0 = (W - u * width) / 2;
    for (const [at, w] of bars) x.fillRect(x0 + at * u, 284, w * u, H - 284 - 176);
    x.textAlign = "center";
    x.font = `600 104px ${MONO}`;
    x.fillText(spaced(code), W / 2, H - 62);
    x.textAlign = "left";
  } else {
    x.fillStyle = "#d8d4c8";
    x.fillRect(58, 284, W - 116, H - 284 - 60);
    if (!hide) {
      x.fillStyle = "#16181a";
      x.textAlign = "center";
      fit("The code is in the email", W - 180, 56, 600);
      x.fillText("The code is in the email", W / 2, H / 2 + 130);
      x.textAlign = "left";
    }
  }
}

/** A number that eases to where it's told, quick off the mark and soft at the end. */
class Ease {
  v = 0;
  constructor(
    public x: number,
    private k: number,
  ) {}
  to(want: number, dt: number, still: boolean): number {
    if (still) return (this.v = 0), (this.x = want);
    // Critically damped, stepped exactly, so a slow frame never overshoots.
    const w = this.k, d = this.x - want, e = Math.exp(-w * dt), t = (this.v + w * d) * dt;
    this.x = want + (d + t) * e;
    this.v = (this.v - w * t) * e;
    return this.x;
  }
}

/** A locker's inside, unwrapped the same on every wall: bright under the strip along its top, dark into its corners. */
function cabin(): THREE.DataTexture {
  const n = 64, d = new Uint8Array(n * n * 4);
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k += 4) {
      const u = (i + 0.5) / n, v = (j + 0.5) / n;
      const corner = (1 - Math.exp(-Math.min(u, 1 - u) * 11) * 0.6) * (1 - Math.exp(-Math.min(v, 1 - v) * 14) * 0.45);
      const l = Math.round(255 * (0.3 + 0.7 * v * v) * corner);
      d.set([l, l, Math.round(l * 0.97), 255], k);
    }
  const t = new THREE.DataTexture(d, n, n);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Joins every still mesh and line under `root` into one a material, so a phone draws dozens of things and not hundreds. */
function join(root: THREE.Object3D, keep: (g: THREE.BufferGeometry) => void) {
  root.updateMatrixWorld(true);
  const sets = new Map<string, (THREE.Mesh | THREE.LineSegments)[]>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!(m.isMesh || (o as THREE.LineSegments).isLineSegments) || (o as THREE.InstancedMesh).isInstancedMesh || Array.isArray(m.material)) return;
    const k = [m.material.uuid, m.castShadow, m.receiveShadow, o.type].join();
    sets.set(k, [...(sets.get(k) ?? []), m]);
  });
  for (const list of sets.values()) {
    if (list.length < 2) continue;
    const parts = list.map((m) => {
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld);
      for (const n of Object.keys(g.attributes)) if (!["position", "normal", "uv"].includes(n)) g.deleteAttribute(n);
      g.clearGroups();
      return g;
    });
    const g = mergeGeometries(parts);
    for (const q of parts) q.dispose();
    if (!g) continue;
    keep(g);
    const a = list[0]!, one = (a as THREE.Mesh).isMesh ? new THREE.Mesh(g, a.material) : new THREE.LineSegments(g, a.material);
    one.castShadow = a.castShadow;
    one.receiveShadow = a.receiveShadow;
    for (const m of list) m.removeFromParent();
    root.add(one);
  }
}

const SIZE: Record<string, [number, number, number]> = { S: [0.62, 0.3, 0.42], M: [0.66, 0.46, 0.46], L: [0.7, 0.66, 0.5], XL: [0.72, 0.86, 0.52] };
/** Room parcels are the ones too big for a box. */
const ROOM_SIZE: [number, number, number] = [0.84, 0.6, 0.56];

interface Kept {
  p: SceneParcel;
  body: THREE.Group;
  label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  tex: THREE.CanvasTexture;
  /** Where it stands when it isn't out, the way it faces there, and its door's place on the wall. */
  rest: THREE.Vector3;
  ry: number;
  slot: number | null;
  wide: number;
  door: { hinge: THREE.Group; bar: THREE.Mesh; glow: THREE.MeshStandardMaterial; open: Ease; parts: THREE.Object3D } | null;
  /** 0 on its shelf, 1 in the hand. */
  out: Ease;
  leaving: number | null;
  born: number;
}

export class PackageScene {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  private readonly slots = slotsOf();
  private readonly doors: THREE.InstancedMesh[] = [];
  private readonly env: THREE.Texture;
  private readonly trash: { dispose(): void }[] = [];
  private readonly mat: Record<"door" | "steel" | "frame" | "latch" | "lip" | "card" | "tape" | "inside" | "wall" | "screen", THREE.MeshStandardMaterial>;
  private readonly bar = new THREE.MeshBasicMaterial({ color: 0xfff6e4 });
  private readonly kept = new Map<string, Kept>();
  private readonly key = new THREE.SpotLight(0xfffaf2, 95, 18, 0.62, 0.7, 1.7);
  /** The open locker's light, the chosen one's. One, always there: a light more or less makes every surface compile again. */
  private readonly strip = new THREE.PointLight(0xfff0d6, 0, 2.6, 1.7);
  private readonly aisle = new THREE.PointLight(0xf6f8ff, 7, 7, 1.6);
  private pick: string | null = null;
  private hide = false;
  private ins: SceneInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private W = 1;
  private H = 1;
  private raf = 0;
  private last = 0;
  private t = 0;
  private slow = 0;
  /** Something to draw: a frame where nothing moved is not drawn, and one where only the parcel sways is drawn every other time. */
  private fresh = true;
  private readonly was: number[] = [];
  private odd = false;
  /** When a hand or a change last touched the room; the sway dies down after it. */
  private touched = 0;
  private shown = true;
  private dead = false;
  private ready = false;
  private placed = false;
  private drawn = false;
  /** The camera: what it looks at, how far back, and which way round the corner it stands. */
  private readonly camX = new Ease(ALL.x, 3);
  private readonly camZ = new Ease(ALL.z, 3);
  private readonly turn = new Ease(ALL.turn, 2.6);
  private readonly back = new Ease(ALL.back, 2.6);
  private readonly fov = new Ease(FOV, 2.6);
  private readonly look = { x: 0, y: 0 };
  /** The keys (and a drag with nothing in the hand) swing the view a little round what it looks at; it comes back by itself. */
  private readonly swing = { turn: 0, zoom: 0, at: -99 };
  private readonly turnBy = new Ease(0, 6);
  private readonly zoomBy = new Ease(0, 6);
  private keys: WasdPan | null = null;
  private readonly spin = { yaw: 0, pitch: 0, vy: 0, vp: 0, held: false, x: 0, y: 0, moved: 0, at: 0 };
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly hooks: { onPick: (id: string) => void; onDrawn?: () => void },
    private readonly still: boolean,
    private readonly from = false,
  ) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(canvasDpr());
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.12;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    const pm = new THREE.PMREMGenerator(this.gl);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.background = new THREE.Color(NIGHT);
    this.scene.fog = new THREE.Fog(NIGHT, 15, 34);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.32;

    const S = (o: THREE.MeshStandardMaterialParameters) => {
      const m = new THREE.MeshStandardMaterial(o);
      this.trash.push(m);
      return m;
    };
    const board = this.texture(sheet("pk-kraft"));
    board.wrapS = board.wrapT = THREE.RepeatWrapping;
    const cave = cabin();
    this.trash.push(cave);
    this.mat = {
      door: S({ map: this.texture(sheet("pk-door")), roughness: 0.62, metalness: 0.02 }),
      steel: S({ color: 0xa4a7a9, roughness: 0.45, metalness: 0.5 }),
      frame: S({ color: 0x1b1c1e, roughness: 0.7 }),
      latch: S({ color: 0x17181a, roughness: 0.4, metalness: 0.3 }),
      lip: S({ color: 0xb9babb, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.8 }),
      card: S({ map: board, bumpMap: board, bumpScale: 0.6, roughness: 0.86 }),
      tape: S({ color: 0xd8b680, roughness: 0.3, transparent: true, opacity: 0.72 }),
      inside: S({ color: 0xc9cdd0, map: cave, emissiveMap: cave, roughness: 0.8, side: THREE.BackSide }),
      wall: S({ color: 0x7d776e, roughness: 0.9 }),
      screen: S({ color: 0x0b0d10, roughness: 0.18, emissive: 0xbfd6e8, emissiveIntensity: 0.0 }),
    };
    this.room();
    join(this.scene, (g) => this.trash.push(g));
    this.closed();
    this.lamps();
    this.bind();
    this.resize();
    const go = () => {
      if (this.dead) return;
      this.ready = true;
      if (this.shown) this.raf = requestAnimationFrame(this.tick);
    };
    const looks = readyFirst(this.gl, this.scene, () => (this.fresh = true));
    void looks.first(this.cam).then(go);
  }

  /** Builds the room once its surfaces have come. `from` a picture of this same view, it starts there and doesn't walk in. */
  static async open(el: HTMLCanvasElement, hooks: { onPick: (id: string) => void; onDrawn?: () => void }, still: boolean, from: boolean, wanted: () => boolean): Promise<PackageScene | null> {
    await sheetsReady();
    return wanted() ? new PackageScene(el, hooks, still, from) : null;
  }

  private texture(c: HTMLCanvasElement | HTMLImageElement): THREE.CanvasTexture<HTMLCanvasElement | HTMLImageElement> {
    const t = new THREE.CanvasTexture<HTMLCanvasElement | HTMLImageElement>(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    this.trash.push(t);
    return t;
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.trash.push(g);
    return g;
  }

  private box(w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D = this.scene): THREE.Mesh {
    const b = new THREE.Mesh(this.geo(new THREE.BoxGeometry(w, h, d)), m);
    b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = true;
    into.add(b);
    return b;
  }

  /** The place: the floor, Kiosk A on its wall, Kiosk B round the corner, and the package room. */
  private room() {
    const { door, steel, frame, latch, lip, wall, screen, card, tape } = this.mat;
    const L = COL * STACKS.A!.length, LB = COL * STACKS.B!.length;
    const mat = (o: THREE.MeshStandardMaterialParameters) => {
      const m = new THREE.MeshStandardMaterial(o);
      this.trash.push(m);
      return m;
    };
    this.trash.push(
      lobby(
        { scene: this.scene, tex: (c) => this.texture(c), mat, geo: (g) => this.geo(g), box: (w, h, d, m, x, y, z, into) => this.box(w, h, d, m, x, y, z, into) },
        { ceil: CEIL, wallZ: WALL_Z, wallX: WALL_X, endZ: END_Z, aEnd: -L, bStart: B_START, bEnd: B_START - LB, side: SIDE, room: ROOM },
      ),
    );

    // The banks' bodies: gray grain on the ends, black in the seams, a black kick below.
    const body = (w: number, x: number, z: number, ry: number) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = ry;
      this.scene.add(g);
      this.box(w, WALL_H, 0.8, frame, 0, PLINTH + WALL_H / 2, -0.45, g);
      this.box(w - 0.08, PLINTH, 0.7, frame, 0, PLINTH / 2, -0.45, g);
      for (const s of [-1, 1]) this.box(0.05, WALL_H, 0.9, door, s * (w / 2 + 0.025), PLINTH + WALL_H / 2, -0.415, g);
      this.box(w + 0.1, 0.04, 0.9, door, 0, TOP + 0.02, -0.415, g);
    };
    body(L, -L / 2, 0, 0);
    body(LB, SIDE, B_START - LB / 2, Math.PI / 2);

    // The doors, one instanced mesh a height; each a hair out of true and of colour, as real ones hang.
    const r = rand(29);
    const o = new THREE.Object3D();
    const keep = (m: THREE.InstancedMesh, slots: number[]) => {
      m.userData.slots = slots;
      m.userData.home = slots.map((_, k) => {
        const at = new THREE.Matrix4();
        m.getMatrixAt(k, at);
        return at;
      });
      m.receiveShadow = true;
      this.doors.push(m);
      this.scene.add(m);
    };
    for (const h of new Set(this.slots.map((s) => s.h.toFixed(4)))) {
      const list = this.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.h.toFixed(4) === h);
      const m = new THREE.InstancedMesh(this.geo(new RoundedBoxGeometry(COL - 0.018, Number(h) - 0.018, 0.05, 2, 0.006)), door, list.length);
      list.forEach(({ s }, k) => {
        o.position.set(s.x, s.y, s.z);
        o.rotation.set(0, s.ry + (r() - 0.5) * 0.007, 0);
        o.updateMatrix();
        m.setMatrixAt(k, o.matrix);
        m.setColorAt(k, new THREE.Color().setHSL(0.08, 0.02, 0.86 + r() * 0.16));
      });
      m.castShadow = true;
      keep(m, list.map(({ i }) => i));
    }
    // A black lock on every door, with its bright lip.
    const all = this.slots.map((_, i) => i);
    const stud = (g: THREE.BufferGeometry, m: THREE.Material, dy: number, out: number) => {
      const k = new THREE.InstancedMesh(this.geo(g), m, this.slots.length);
      this.slots.forEach((s, i) => {
        const side = -(COL / 2 - 0.1);
        o.position.set(s.x + Math.cos(s.ry) * side + Math.sin(s.ry) * out, s.y + dy, s.z - Math.sin(s.ry) * side + Math.cos(s.ry) * out);
        o.rotation.set(0, s.ry, 0);
        o.updateMatrix();
        k.setMatrixAt(i, o.matrix);
      });
      keep(k, all);
    };
    stud(new THREE.BoxGeometry(0.07, 0.19, 0.03), latch, 0, 0.035);
    stud(new THREE.BoxGeometry(0.075, 0.025, 0.055), lip, -0.1, 0.045);

    // Each bank's kiosk: a touch screen, a scanner under it.
    for (const s of this.slots.filter((q) => q.kiosk)) {
      const g = new THREE.Group();
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = s.ry;
      this.scene.add(g);
      this.box(COL - 0.018, s.h - 0.018, 0.05, latch, 0, 0, 0, g);
      this.box(0.66, 0.46, 0.03, screen, 0, 0.04, 0.04, g);
      const face = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(0.6, 0.4)), this.face());
      face.position.set(0, 0.04, 0.057);
      g.add(face);
    }

    // The package room, through its doorway: metal shelves and a floor full of other people's parcels.
    const back = -0.95 - ROOM.d, mid = -0.95 - ROOM.d / 2, W = ROOM.w + 1.1;
    this.box(W, CEIL, 0.1, wall, ROOM.x, CEIL / 2, back);
    for (const s of [-1, 1]) this.box(0.1, CEIL, ROOM.d, wall, ROOM.x + (s * W) / 2, CEIL / 2, mid);
    for (const s of [-1, 1]) this.box(0.08, ROOM.h, 0.28, frame, ROOM.x + s * (ROOM.w / 2 - 0.04), ROOM.h / 2, -0.95);
    this.box(ROOM.w, 0.08, 0.28, frame, ROOM.x, ROOM.h, -0.95);
    for (const y of SHELVES) this.box(W - 0.2, 0.04, 0.9, steel, ROOM.x, y, back + 0.55);
    for (const s of [-1, 1]) for (const z of [0.14, 0.97]) this.box(0.05, 2.75, 0.05, steel, ROOM.x + s * (W / 2 - 0.12), 1.375, back + z);
    const heap = rand(41);
    // Boxes from everywhere: three browns, and a white one now and then.
    const cards = [card, ...[0xc4ae98, 0xe6d8c6].map((color) => mat({ map: card.map, color, roughness: 0.9 })), mat({ color: 0xc9c6bf, roughness: 0.8 })];
    const tapes = [tape, tape, tape, mat({ color: 0x8e8b84, roughness: 0.4 })];
    const put = (x: number, y: number, z: number, w: number, h: number, d: number) => {
      const c = heap() < 0.07 ? 3 : Math.floor(heap() * 3);
      const b = this.box(w, h, d, cards[c]!, x, y + h / 2, z);
      b.rotation.y = (heap() - 0.5) * 0.24;
      this.box(w + 0.004, 0.004, 0.07, tapes[c]!, x, y + h + 0.001, z).rotation.y = b.rotation.y;
      // The tape's end, folded down the front.
      const end = this.box(0.07, h * 0.3, 0.004, tapes[c]!, x + Math.sin(b.rotation.y) * (d / 2 + 0.001), y + h * 0.85, z + Math.cos(b.rotation.y) * (d / 2 + 0.001));
      end.rotation.y = b.rotation.y;
    };
    for (const [n, y] of [0, ...SHELVES].entries())
      for (let x = ROOM.x - W / 2 + 0.3; x < ROOM.x + W / 2 - 0.3; ) {
        const w = 0.32 + heap() * 0.36, h = 0.2 + heap() * 0.34;
        // His own shelf, the middle one, keeps its middle free.
        if (!(n === 2 && x + w > ROOM.x - 1 && x < ROOM.x + 1)) {
          put(x + w / 2, y + 0.02, back + 0.55, w, h, 0.4 + heap() * 0.2);
          if (heap() < 0.4 && n !== 1) put(x + w / 2, y + 0.02 + h, back + 0.55, w * 0.7, 0.14 + heap() * 0.1, 0.34);
        }
        x += w + 0.05;
      }
    for (const [x, z, w, h] of [[-0.85, 1.35, 0.6, 0.5], [-0.8, 1.35, 0.42, 0.3], [0.95, 1.3, 0.5, 0.72], [0.4, 1.45, 0.4, 0.26]] as const) put(ROOM.x + x, x === -0.8 ? 0.5 : 0, back + z, w, h, 0.45);

    this.sign("Kiosk A", -COL * 4.5, TOP + 0.4, WALL_Z + 0.03, 0);
    this.sign("Kiosk B", WALL_X + 0.03, TOP + 0.4, B_START - COL * 3, Math.PI / 2);
    this.sign("Package room", ROOM.x, ROOM.h + 0.31, WALL_Z + 0.09, 0);
  }

  /** The kiosk's screen: a scan box and a line under it, no words to be wrong about. */
  private face(): THREE.MeshBasicMaterial {
    const [c, g] = blank(280, 170);
    g.fillStyle = "#e9eef2";
    g.fillRect(0, 0, 280, 170);
    g.fillStyle = "#3d4a55";
    for (const [x, w] of [[92, 6], [102, 3], [110, 9], [124, 3], [131, 6], [142, 3], [150, 9], [164, 3], [172, 6], [182, 4]] as const) g.fillRect(x, 40, w, 58);
    g.fillStyle = "#9aa7b1";
    g.fillRect(70, 120, 140, 10);
    const m = new THREE.MeshBasicMaterial({ map: this.texture(c), color: 0xd5dade });
    this.trash.push(m);
    return m;
  }

  /** A small black plate on the wall, lettered in cream. */
  private sign(text: string, x: number, y: number, z: number, ry: number) {
    const [c, g] = blank(1024, 160);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const tex = this.texture(c);
    const draw = () => {
      g.fillStyle = "#151617";
      g.fillRect(0, 0, 1024, 160);
      g.fillStyle = "#f1e6d2";
      g.font = `600 100px ${FACE}`;
      g.fillText(text, 512, 84);
      tex.needsUpdate = true;
      this.fresh = true;
    };
    draw();
    void document.fonts?.ready.then(() => !this.dead && draw());
    const m = new THREE.MeshStandardMaterial({ roughness: 0.6, map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 });
    this.trash.push(m);
    const p = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(1.92, 0.3)), m);
    p.position.set(x, y, z);
    p.rotation.y = ry;
    this.scene.add(p);
  }

  private lamps() {
    this.scene.add(new THREE.HemisphereLight(0xfffaf2, 0x55504a, 0.75));
    this.key.position.set(-2.4, 6.4, 7.2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 5;
    this.scene.add(this.key, this.key.target);
    this.aisle.position.set(ROOM.x, 3.4, -1.75);
    this.scene.add(this.aisle, this.strip);
    const fill = new THREE.DirectionalLight(0xfff4e4, 0.5);
    fill.position.set(6, 4, 5);
    this.scene.add(fill);
    // The globes' own light, in the lounge at the far end.
    const lounge = new THREE.PointLight(0xffe2b4, 26, 11, 1.5);
    lounge.position.set(4.6, 3, -6.8);
    this.scene.add(lounge);
  }

  /* ── what waits ── */

  /** The parcels now on the shelf. One that is gone leaves, and its door shuts. */
  set(parcels: readonly SceneParcel[], pick: string | null, hide: boolean) {
    this.fresh = true;
    this.touched = this.t;
    const now = new Set(parcels.map((p) => p.id));
    for (const k of this.kept.values()) if (!now.has(k.p.id) && k.leaving === null) k.leaving = this.t;
    const at = doorsFor(parcels, this.slots);
    let shelf = 0;
    for (const p of parcels) {
      const spot = p.box === null ? shelf++ : 0;
      let k = this.kept.get(p.id);
      if (k && k.leaving !== null) {
        this.drop(k);
        k = undefined;
      }
      if (!k) {
        const slot = at.get(p.id);
        if (p.box !== null && slot === undefined) continue;
        if (p.box === null && spot >= 6) continue;
        k = this.make(p, slot, spot);
        this.kept.set(p.id, k);
      } else if (hide !== this.hide || JSON.stringify(k.p) !== JSON.stringify(p)) {
        k.p = p;
        this.paint(k, hide);
      }
    }
    if (hide !== this.hide) for (const k of this.kept.values()) this.paint(k, hide);
    this.hide = hide;
    this.closed();
    if (pick !== this.pick) {
      this.pick = pick;
      Object.assign(this.spin, { yaw: this.still ? 0 : -Math.PI * 1.5, pitch: 0, vy: 0, vp: 0 });
    }
  }

  private paint(k: Kept, hide: boolean) {
    paintLabel(k.tex.image as HTMLCanvasElement, k.p, hide);
    k.tex.needsUpdate = true;
    this.fresh = true;
  }

  private make(p: SceneParcel, slot: number | undefined, shelf: number): Kept {
    const { card, tape, door: skin, latch, lip, inside } = this.mat;
    const s = slot === undefined ? null : this.slots[slot]!;
    const [w, h0, d] = s ? (SIZE[s.size] ?? SIZE.M!) : ROOM_SIZE;
    const h = s ? Math.min(h0, s.h - 0.12) : h0;
    const body = new THREE.Group();
    // Turned to face the way the camera stands first, tipped after.
    body.rotation.order = "YXZ";
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => {
      const b = new THREE.Mesh(g, m);
      b.position.set(x, y, z);
      b.castShadow = b.receiveShadow = true;
      body.add(b);
      return b;
    };
    add(new RoundedBoxGeometry(w, h, d, 3, 0.012), card);
    // The seam across the top, and the tape over it, down both ends.
    add(new THREE.BoxGeometry(w * 0.996, 0.002, 0.006), this.mat.frame, 0, h / 2, 0);
    add(new THREE.BoxGeometry(w + 0.004, h * 0.32, 0.1), tape, 0, h / 2 - h * 0.16 + 0.002, 0);
    const [c] = blank(1024, 768);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    const lw = Math.min(w * 0.88, h * 0.88 * (4 / 3));
    // Lit by itself a little, so the barcode stays readable in any light.
    const label = new THREE.Mesh(new THREE.PlaneGeometry(lw, lw * 0.75), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.28 }));
    label.position.set(0, 0, d / 2 + 0.002);
    label.receiveShadow = true;
    body.add(label);
    body.traverse((m) => (m.userData.id = p.id));
    this.scene.add(body);

    let door: Kept["door"] = null;
    const rest = new THREE.Vector3();
    if (s) {
      const parts = new THREE.Group();
      parts.position.set(s.x, s.y, s.z);
      parts.rotation.y = s.ry;
      const dw = COL - 0.018, dh = s.h - 0.018;
      const cave = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.78), inside.clone());
      // In front of the bank's own body, whose face is just behind the doors.
      cave.position.z = -0.38;
      const glow = cave.material as THREE.MeshStandardMaterial;
      glow.emissive.set(0xfff0d6);
      const hinge = new THREE.Group();
      hinge.position.set(dw / 2, 0, 0);
      const leaf = new THREE.Mesh(new RoundedBoxGeometry(dw, dh, 0.05, 2, 0.006), skin);
      leaf.position.x = -dw / 2;
      leaf.castShadow = leaf.receiveShadow = true;
      const lock = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.19, 0.03), latch);
      lock.position.set(-dw + 0.09, 0, 0.035);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.025, 0.055), lip);
      edge.position.set(-dw + 0.09, -0.1, 0.045);
      hinge.add(leaf, lock, edge);
      // The strip under its top edge.
      const bar = new THREE.Mesh(new THREE.BoxGeometry(dw * 0.8, 0.014, 0.03), this.bar);
      bar.position.set(0, dh / 2 - 0.02, -0.06);
      bar.scale.x = 0.0001;
      parts.add(bar);
      parts.add(cave, hinge);
      parts.traverse((m) => (m.userData.id = p.id));
      this.scene.add(parts);
      door = { hinge, bar, glow, open: new Ease(0, 5), parts };
      rest.set(s.x - Math.sin(s.ry) * 0.34, s.y - dh / 2 + h / 2 + 0.01, s.z - Math.cos(s.ry) * 0.34);
    } else {
      // Two abreast on the middle shelf, and more in front of them on the floor.
      rest.set(ROOM.x + (shelf % 2 ? 0.48 : -0.48), (shelf < 2 ? SHELVES[1]! + 0.02 : 0) + h / 2, -0.95 - ROOM.d + (shelf < 2 ? 0.62 : 1.5 + Math.floor(shelf / 2 - 1) * 0.4));
    }
    body.position.copy(rest);
    body.rotation.y = s?.ry ?? 0;
    const k: Kept = { p, body, label, tex, rest, ry: s?.ry ?? 0, slot: slot ?? null, wide: w, door, out: new Ease(0, 4.4), leaving: null, born: this.t };
    this.paint(k, this.hide);
    // The label's fonts may still be on their way.
    void document.fonts?.ready.then(() => !this.dead && this.kept.get(p.id) === k && this.paint(k, this.hide));
    return k;
  }

  /** The wall's own doors and locks, less the ones standing open and the kiosks' screens. */
  private closed() {
    const open = new Set([...this.kept.values()].filter((k) => k.door).map((k) => k.slot));
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const m of this.doors) {
      (m.userData.slots as number[]).forEach((slot, i) => m.setMatrixAt(i, this.slots[slot]!.kiosk || open.has(slot) ? none : (m.userData.home as THREE.Matrix4[])[i]!));
      m.instanceMatrix.needsUpdate = true;
    }
  }

  private drop(k: Kept) {
    for (const g of [k.body, k.door?.parts]) {
      if (!g) continue;
      g.removeFromParent();
      g.traverse((m) => (m as THREE.Mesh).geometry?.dispose());
    }
    k.door?.glow.dispose();
    k.label.material.dispose();
    k.tex.dispose();
    this.kept.delete(k.p.id);
  }

  setInsets(i: SceneInsets) {
    this.ins = i;
    this.fresh = true;
  }

  setShown(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.last = 0;
    cancelAnimationFrame(this.raf);
    this.fresh = true;
    if (on && this.ready) this.raf = requestAnimationFrame(this.tick);
  }

  /* ── hands ── */

  private bind() {
    const el = this.el;
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(k, f as EventListener);
      this.off.push(() => el.removeEventListener(k, f as EventListener));
    };
    const g = this.swing;
    this.keys = wasdPan({
      el: el.parentElement ?? el,
      bounds: () => null,
      origin: () => [0, 0],
      forward: () => [0, -1],
      reduce: this.still,
      enabled: () => this.shown,
      orbit: { turn: (r) => this.nudge(r, 0), zoom: (z) => this.nudge(0, z), home: () => Object.assign(g, { turn: 0, zoom: 0 }) },
    });
    const s = this.spin;
    on("pointerdown", (e) => {
      Object.assign(s, { held: true, x: e.clientX, y: e.clientY, moved: 0, vy: 0, vp: 0, at: performance.now() });
      this.touched = this.t;
      el.setPointerCapture(e.pointerId);
    });
    on("pointermove", (e) => {
      const b = el.getBoundingClientRect();
      if (e.pointerType === "mouse") Object.assign(this.look, { x: ((e.clientX - b.left) / b.width) * 2 - 1, y: ((e.clientY - b.top) / b.height) * 2 - 1 });
      if (!s.held) return void (el.style.cursor = this.hit(e.clientX, e.clientY) ? "grab" : "");
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      s.moved += Math.abs(dx) + Math.abs(dy);
      s.x = e.clientX;
      s.y = e.clientY;
      if (!this.pick) return this.nudge(dx * 0.003, 0);
      s.yaw += dx * 0.011;
      s.pitch = Math.max(-0.9, Math.min(0.9, s.pitch + dy * 0.008));
      s.vy = dx * 0.011 * 60;
      s.vp = dy * 0.008 * 60;
      s.at = performance.now();
    });
    const up = (e: PointerEvent) => {
      if (!s.held) return;
      s.held = false;
      if (performance.now() - s.at > 90) s.vy = s.vp = 0;
      if (s.moved > 8 || e.type === "pointercancel") return;
      const id = this.hit(e.clientX, e.clientY);
      if (id) this.hooks.onPick(id);
    };
    on("pointerup", up);
    on("pointercancel", up);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(el);
    this.off.push(() => ro.disconnect());
  }

  /** Swings the view (radians) and draws it nearer (0 to 1), both inside the room. */
  private nudge(turn: number, zoom: number) {
    const g = this.swing;
    g.turn = Math.max(-0.34, Math.min(0.3, g.turn - turn));
    g.zoom = Math.max(-0.12, Math.min(0.4, g.zoom + zoom * 0.5));
    g.at = this.touched = this.t;
  }

  private hit(x: number, y: number): string | null {
    const b = this.el.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.cam);
    const live = [...this.kept.values()].filter((k) => k.leaving === null).flatMap((k) => [k.body, ...(k.door ? [k.door.parts] : [])]);
    return (ray.intersectObjects(live, true)[0]?.object.userData.id as string | undefined) ?? null;
  }

  private resize() {
    this.W = Math.max(1, this.el.clientWidth);
    this.H = Math.max(1, this.el.clientHeight);
    this.gl.setSize(this.W, this.H, false);
    this.cam.aspect = this.W / this.H;
    this.cam.updateProjectionMatrix();
    this.fresh = true;
  }

  /* ── the frame ── */

  private readonly tick = (now: number) => {
    if (this.dead || !this.shown) return;
    this.raf = requestAnimationFrame(this.tick);
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    // A machine that can't keep up gets fewer pixels, not fewer frames.
    this.slow = raw > 1 / 32 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.gl.getPixelRatio() > 1) {
      this.gl.setPixelRatio(Math.max(1, this.gl.getPixelRatio() - 0.5));
      this.resize();
      this.slow = 0;
    }
    this.step(Math.min(raw, 0.1));
    const moved = this.moved();
    this.odd = !this.odd;
    if (moved < 1e-5 && !this.fresh) return;
    // Only the sway: half the frames, and the shadows stay as they lie.
    const calm = moved < 0.004 && !this.fresh && !this.spin.held;
    if (calm && this.odd) return;
    this.draw(!calm);
  };

  private draw(shadows: boolean) {
    this.fresh = false;
    if (shadows) this.gl.shadowMap.needsUpdate = true;
    this.gl.render(this.scene, this.cam);
    if (!this.drawn) {
      this.drawn = true;
      this.hooks.onDrawn?.();
    }
  }

  /** How far anything has gone since this was last asked: the view, the parcels, the doors, the lights. */
  private moved(): number {
    const c = this.cam, now = [c.position.x, c.position.y, c.position.z, c.rotation.y, c.fov / 40, this.aisle.intensity / 10, this.strip.intensity / 5];
    for (const k of this.kept.values()) now.push(k.body.position.x, k.body.position.y, k.body.position.z, k.body.rotation.x, k.body.rotation.y, k.door ? k.door.hinge.rotation.y : 0);
    let most = now.length === this.was.length ? 0 : 1;
    now.forEach((v, i) => (most = Math.max(most, Math.abs(v - (this.was[i] ?? v)))));
    this.was.splice(0, Infinity, ...now);
    return most;
  }

  /** Draws the room `seconds` on, for tests and stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) this.step(1 / 30);
    this.draw(true);
  }

  private step(dt: number) {
    this.t += dt;
    const still = this.still;
    const chosen = this.pick ? this.kept.get(this.pick) : undefined;
    const lead = chosen && chosen.leaving === null ? chosen : undefined;

    // The camera walks to the chosen one's bank, or the package room's door; with nothing waiting it stands back from it all.
    const { top, right, bottom, left } = this.ins;
    const fw = Math.max(80, this.W - left - right), fh = Math.max(80, this.H - top - bottom);
    const narrow = fw / fh < 0.95;
    const px = still ? 0 : this.look.x * 0.03, py = still ? 0 : -this.look.y * 0.12;
    const slot = lead?.slot != null ? this.slots[lead.slot]! : null;
    const all = this.W < this.H ? ALL_TALL : ALL;
    const want = !lead
      ? all
      : slot?.bank === "B"
        ? { x: SIDE, z: slot.z + (narrow ? 0 : 0.5), turn: Math.PI / 2 - 0.52, back: narrow ? 9.6 : 9.8 }
        : slot
          ? { x: slot.x - (narrow ? 0 : slot.x * 0.12), z: 0, turn: 0.36, back: narrow ? 9.6 : 9.8 }
          : { x: ROOM.x, z: -1, turn: 0.2, back: 9 };
    const fov = lead ? FOV : Math.min(110, (Math.atan((Math.tan(all.wide / 2) * this.H) / fw) * 360) / Math.PI);
    this.keys?.step(dt);
    const g = this.swing;
    if (this.t - g.at > 6) g.turn = g.zoom = 0;
    if (!this.placed) {
      // The first frame stands where the view belongs; without a picture before it, a few steps short, and walks in.
      this.placed = true;
      const walk = still || this.from ? 0 : 1;
      this.camX.x = want.x;
      this.camZ.x = want.z;
      this.turn.x = want.turn - 0.2 * walk;
      this.back.x = want.back + 2.2 * walk;
      this.fov.x = fov;
    }
    const cx = this.camX.to(want.x, dt, still), cz = this.camZ.to(want.z, dt, still);
    const yaw = this.turn.to(want.turn, dt, still) + this.turnBy.to(g.turn, dt, still) + px, dist = this.back.to(want.back, dt, still) * (1 - this.zoomBy.to(g.zoom, dt, still));
    this.cam.fov = this.fov.to(fov, dt, still);
    this.cam.position.set(cx + Math.sin(yaw) * dist, 1.95 + py, cz + Math.cos(yaw) * dist);
    this.cam.lookAt(cx, 1.85, cz);
    // The room's middle sits in the part of the page the words leave free.
    this.cam.setViewOffset(this.W, this.H, (right - left) / 2, (bottom - top) / 2, this.W, this.H);
    this.cam.updateMatrixWorld();
    // The main light walks along, up over the left shoulder.
    this.key.position.set(cx + Math.sin(yaw - 0.36) * 7, 6.2, cz + Math.cos(yaw - 0.36) * 7);
    this.key.target.position.set(cx, 1.5, cz);

    // The hand: turning, coasting, and coming back round to the label.
    const s = this.spin;
    if (!s.held) {
      s.yaw += s.vy * dt;
      s.pitch += s.vp * dt;
      const drag = Math.exp(-3.2 * dt);
      s.vy *= drag;
      s.vp *= drag;
      const home = Math.round(s.yaw / (Math.PI * 2)) * Math.PI * 2;
      const pull = 1 - Math.exp(-(Math.abs(s.vy) < 1.2 ? 2.6 : 0.2) * dt);
      s.yaw += ((this.pick && s.yaw < -0.02 && Math.abs(s.vy) < 0.01 ? 0 : home) - s.yaw) * pull;
      s.pitch += (0 - s.pitch) * pull;
    }

    // Where the hand is: in front of the glass, filling the free part of the page.
    const hold = 4.1;
    const high = 2 * hold * Math.tan((this.cam.fov * Math.PI) / 360);
    const perPx = high / this.H;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion);
    const hand = this.cam.position.clone().addScaledVector(dir, hold);
    const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion);
    // A little low in the frame, so the place it came from shows over it.
    hand.addScaledVector(upv, -0.13 * fh * perPx);

    // The sway dies down when the room is left alone, and then nothing is drawn at all.
    const sway = still ? 0 : Math.max(0, Math.min(1, (14 - (this.t - this.touched)) / 4));
    for (const k of [...this.kept.values()]) {
      const age = this.t - k.born;
      const wait = still ? 0 : 0.35;
      const gone = k.leaving !== null ? this.t - k.leaving : 0;
      const isOut = k === chosen && (k.leaving !== null || age > wait + 0.5 || still);
      const o = k.leaving !== null ? k.out.x : k.out.to(isOut ? 1 : 0, dt, still);
      const [bw, bh] = [k.wide, k.label.geometry.parameters.height / 0.88];
      const grow = Math.min((fw * (narrow ? 0.7 : 0.5) * perPx) / bw, (fh * 0.5 * perPx) / bh);
      // Out through the door first, then up to the glass.
      const front = k.rest.clone().add(new THREE.Vector3(Math.sin(k.ry) * 1.1, 0, Math.cos(k.ry) * 1.1));
      const a = Math.min(1, o * 2.2), b = Math.max(0, (o - 0.3) / 0.7), e = b * b * (3 - 2 * b);
      k.body.position.lerpVectors(k.rest, front, a).lerp(hand, e);
      k.body.scale.setScalar(1 + (grow - 1) * e);
      const bob = Math.sin(this.t * 1.1) * 0.02 * e * sway;
      k.body.position.y += bob;
      k.body.rotation.set((0.1 + s.pitch) * e, k.ry * (1 - e) + yaw * e + (s.yaw - 0.16 + Math.sin(this.t * 0.7) * 0.05 * sway) * e, 0.012 * e);
      if (k.leaving !== null) {
        // Taken: a small lift, then past the camera with a turn.
        const g = Math.min(1, gone / 0.75), f = g * g * g;
        k.body.position.addScaledVector(upv, Math.sin(Math.min(1, g * 1.4) * Math.PI) * 0.12 - f * 2.6).addScaledVector(dir, -f * 1.4);
        k.body.rotation.z += f * 0.5;
        k.body.rotation.x += f * 0.7;
        k.body.visible = g < 1;
      }
      if (k.door) {
        const want = k.leaving !== null ? (gone > 0.3 || still ? 0 : 1) : age > wait + 0.24 || still ? 1 : age > wait ? 0.05 : 0;
        const op = k.door.open.to(want, dt, still);
        // The lock lets go first and the door springs a crack; then it swings, and rocks once on its hinge.
        const since = age - wait - 0.75;
        const rock = still || k.leaving !== null || since < 0 ? 0 : Math.sin(since * 9) * Math.exp(-since * 3.4) * 0.07;
        k.door.hinge.rotation.y = op * 1.95 + rock;
        k.door.glow.emissiveIntensity = op * 0.85;
        k.door.bar.scale.x = Math.max(0.0001, Math.min(1, op * 3));
      }
      if (k.leaving !== null && (still || (gone > 0.8 && (!k.door || k.door.open.x < 0.004)))) {
        this.drop(k);
        this.closed();
      }
    }
    const lit = lead?.door ? this.slots[lead.slot!]! : null;
    if (lit) this.strip.position.set(lit.x + Math.sin(lit.ry) * 0.16, lit.y + lit.h * 0.3, lit.z + Math.cos(lit.ry) * 0.16);
    this.strip.intensity = lit ? lead!.door!.open.x * 3.2 : 0;
    const inRoom = [...this.kept.values()].some((k) => !k.door && k.leaving === null);
    this.aisle.intensity += ((inRoom ? 8.5 : 5.5) - this.aisle.intensity) * (still ? 1 : 1 - Math.exp(-2 * dt));
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.keys?.dispose();
    for (const f of this.off) f();
    for (const k of [...this.kept.values()]) this.drop(k);
    for (const m of this.doors) m.dispose();
    for (const t of this.trash) t.dispose();
    this.env.dispose();
    this.bar.dispose();
    this.strip.dispose();
    this.key.shadow.dispose();
    this.gl.dispose();
  }
}
