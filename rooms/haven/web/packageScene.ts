import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { barsOf, spaced } from "./barcode.ts";

/**
 * The package room (#1353): the building's mailroom painted one deep green, a bank of lockers either side of the arch
 * into the package room. A locker with something in it stands open with its light on. The chosen parcel comes out of its
 * own locker, up to the glass, and turns in the hand; its shipping label carries the real barcode and code. Picked up,
 * it leaves and the door shuts behind it.
 *
 * The lockers are drawn, not surveyed, so no number is painted on a door; the label says which box it is. Plain three.js, no React. The
 * page (PackagesTab.tsx) owns the words and the controls.
 */

export interface SceneParcel {
  id: string;
  /** "A" is the left bank; any other kiosk the right one. */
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
const COLS = 4;
/** Each bank's columns, bottom to top: door heights by size letter. */
const STACKS: string[][] = [
  ["L", "S", "M", "S", "S", "M"],
  ["XL", "S", "S", "M", "S"],
  ["M", "M", "S", "L", "S"],
  ["S", "L", "M", "S", "M"],
];
const TALL: Record<string, number> = { S: 0.42, M: 0.66, L: 1.02, XL: 1.5 };
const WALL_H = 3.6;
const ARCH_W = 2.5;
const PLINTH = 0.28;
const GREEN = 0x1d5a48;
const FOV = 30;

interface Slot {
  bank: 0 | 1;
  size: string;
  x: number;
  y: number;
  h: number;
}

/** Every door on the wall, from the stacks: left bank first. */
export function slotsOf(): Slot[] {
  const out: Slot[] = [];
  for (const bank of [0, 1] as const)
    for (let c = 0; c < COLS; c++) {
      const stack = STACKS[bank ? COLS - 1 - c : c]!;
      const total = stack.reduce((s, k) => s + TALL[k]!, 0);
      const fit = WALL_H / total;
      const x = bank ? ARCH_W / 2 + COL * (c + 0.5) : -ARCH_W / 2 - COL * (COLS - c - 0.5);
      let y = PLINTH;
      for (const size of stack) {
        const h = TALL[size]! * fit;
        out.push({ bank, size, x, y: y + h / 2, h });
        y += h;
      }
    }
  return out;
}

/** Which door each boxed parcel stands behind: its own bank, its own size when one is free, the same door every time. */
export function doorsFor(parcels: readonly SceneParcel[], slots = slotsOf()): Map<string, number> {
  const taken = new Set<number>();
  const out = new Map<string, number>();
  for (const p of parcels) {
    if (p.box === null) continue;
    const bank = p.kiosk === "A" ? 0 : 1;
    const free = slots.map((s, i) => ({ s, i })).filter(({ s, i }) => s.bank === bank && !taken.has(i));
    // Eye level first, so an open door is on screen; then by the box's number, so it keeps its place.
    const same = free.filter(({ s }) => s.size === p.size && s.y > 1 && s.y < 3.2);
    const from = same.length ? same : free.filter(({ s }) => s.y > 1 && s.y < 3.2);
    const pool = from.length ? from : free;
    if (!pool.length) continue;
    const n = Number(p.box.replace(/\D/g, "")) || 0;
    const at = pool[n % pool.length]!.i;
    taken.add(at);
    out.set(p.id, at);
  }
  return out;
}

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!];
}

/** Kraft board: a warm brown with fibres and the faint lines of the flutes under it. */
function kraft(): HTMLCanvasElement {
  const [c, x] = canvas(512, 512);
  x.fillStyle = "#c39a68";
  x.fillRect(0, 0, 512, 512);
  const r = rand(5);
  for (let i = 0; i < 512; i += 7) {
    x.fillStyle = `rgba(70,40,12,${0.03 + r() * 0.035})`;
    x.fillRect(0, i, 512, 2);
  }
  for (let i = 0; i < 5200; i++) {
    x.strokeStyle = r() < 0.5 ? `rgba(255,228,180,${r() * 0.2})` : `rgba(72,42,14,${r() * 0.2})`;
    const a = r() * Math.PI, px = r() * 512, py = r() * 512, l = 3 + r() * 9;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  return c;
}

/** The floor: green and cream tiles, worn a little differently each. */
function tiles(): HTMLCanvasElement {
  const [c, x] = canvas(512, 512);
  const r = rand(17);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      x.fillStyle = (i + j) % 2 ? `hsl(158,38%,${15 + r() * 3}%)` : `hsl(46,26%,${70 + r() * 5}%)`;
      x.fillRect(i * 128, j * 128, 128, 128);
      x.strokeStyle = "rgba(0,0,0,.28)";
      x.lineWidth = 2;
      x.strokeRect(i * 128, j * 128, 128, 128);
    }
  return c;
}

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
  fit(hide ? "" : p.carrier || "Parcel", W * 0.42, 50, 600);
  x.fillText(hide ? "" : p.carrier || "Parcel", 58, 246);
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

const SIZE: Record<string, [number, number, number]> = { S: [0.62, 0.3, 0.42], M: [0.66, 0.46, 0.46], L: [0.7, 0.66, 0.5], XL: [0.72, 0.86, 0.52] };
/** Room parcels are the ones too big for a box. */
const ROOM_SIZE: [number, number, number] = [0.84, 0.6, 0.56];

interface Kept {
  p: SceneParcel;
  body: THREE.Group;
  label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  tex: THREE.CanvasTexture;
  /** Where it stands when it isn't out. */
  rest: THREE.Vector3;
  wide: number;
  door: { hinge: THREE.Group; light: THREE.PointLight | null; glow: THREE.MeshStandardMaterial; open: Ease; parts: THREE.Object3D } | null;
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
  private readonly knobs: THREE.InstancedMesh;
  private readonly env: THREE.Texture;
  private readonly trash: { dispose(): void }[] = [];
  private readonly mat: Record<"steel" | "frame" | "brass" | "card" | "tape" | "inside" | "cream", THREE.MeshStandardMaterial>;
  private readonly kept = new Map<string, Kept>();
  private readonly key = new THREE.SpotLight(0xfff0d8, 95, 18, 0.62, 0.7, 1.7);
  private readonly aisle = new THREE.PointLight(0xffd9a0, 7, 7, 1.6);
  private pick: string | null = null;
  private hide = false;
  private ins: SceneInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private W = 1;
  private H = 1;
  private raf = 0;
  private last = 0;
  private t = 0;
  private slow = 0;
  private shown = true;
  private dead = false;
  private readonly camX = new Ease(0, 3.2);
  private readonly camY = new Ease(1.95, 3.2);
  private readonly camZ = new Ease(10.5, 2.6);
  private readonly look = { x: 0, y: 0 };
  private readonly spin = { yaw: 0, pitch: 0, vy: 0, vp: 0, held: false, x: 0, y: 0, moved: 0, at: 0 };
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly hooks: { onPick: (id: string) => void },
    private readonly still: boolean,
  ) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.12;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    const pm = new THREE.PMREMGenerator(this.gl);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.background = new THREE.Color(0x0d2a22);
    this.scene.fog = new THREE.Fog(0x0d2a22, 11, 22);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.32;

    const S = (o: THREE.MeshStandardMaterialParameters) => {
      const m = new THREE.MeshStandardMaterial(o);
      this.trash.push(m);
      return m;
    };
    const board = this.texture(kraft());
    board.wrapS = board.wrapT = THREE.RepeatWrapping;
    this.mat = {
      steel: S({ color: GREEN, roughness: 0.44, metalness: 0.18 }),
      frame: S({ color: 0x143f33, roughness: 0.6, metalness: 0.1 }),
      brass: S({ color: 0xd9a94e, roughness: 0.26, metalness: 1, envMapIntensity: 2.6 }),
      card: S({ map: board, bumpMap: board, bumpScale: 0.6, roughness: 0.86 }),
      tape: S({ color: 0xd8b680, roughness: 0.3, transparent: true, opacity: 0.72 }),
      inside: S({ color: 0xe9d9b8, roughness: 0.8, side: THREE.BackSide }),
      cream: S({ color: 0xf0e4c8, roughness: 0.7, emissive: 0xffd9a0, emissiveIntensity: 0.12 }),
    };
    this.knobs = this.room();
    this.lamps();
    this.bind();
    this.resize();
    this.raf = requestAnimationFrame(this.tick);
  }

  private texture(c: HTMLCanvasElement): THREE.CanvasTexture {
    const t = new THREE.CanvasTexture(c);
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

  /** The room: floor, the two banks, the arch with its shelves, the brass lettering. */
  private room(): THREE.InstancedMesh {
    const { steel, frame, brass, cream } = this.mat;
    const floorTex = this.texture(tiles());
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.repeat.set(14, 7);
    const floorMat = new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.28, metalness: 0.05, envMapIntensity: 1.4 });
    this.trash.push(floorMat);
    const floor = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(28, 14)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 6;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const bankW = COL * COLS, top = PLINTH + WALL_H, side = ARCH_W / 2 + bankW;
    // The wall above and beyond the lockers, a deep cornice, and the plinth they stand on.
    this.box(28, 3, 0.3, frame, 0, top + 1.5, -0.5);
    for (const s of [-1, 1]) this.box(8, top, 0.3, frame, s * (side + 4.03), top / 2, -0.5);
    this.box(28, 0.16, 0.5, steel, 0, top + 0.08, 0.06);
    this.box(28, 0.05, 0.62, brass, 0, top + 0.19, 0.06);
    for (const s of [-1, 1]) {
      this.box(bankW + 0.06, PLINTH, 0.86, frame, s * (ARCH_W / 2 + bankW / 2), PLINTH / 2, -0.4);
      this.box(0.08, top, 0.92, steel, s * (ARCH_W / 2 + 0.01), top / 2, -0.38);
    }

    // The closed doors, one instanced mesh a size, with a soft edge; each a hair out of true, as real ones hang.
    const r = rand(29);
    const o = new THREE.Object3D();
    const heights = [...new Set(this.slots.map((s) => s.h.toFixed(4)))];
    for (const h of heights) {
      const list = this.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.h.toFixed(4) === h);
      const m = new THREE.InstancedMesh(this.geo(new RoundedBoxGeometry(COL - 0.045, Number(h) - 0.045, 0.07, 3, 0.022)), steel, list.length);
      list.forEach(({ s }, k) => {
        o.position.set(s.x, s.y, (r() - 0.5) * 0.008);
        o.rotation.set((r() - 0.5) * 0.006, (r() - 0.5) * 0.008, 0);
        o.updateMatrix();
        m.setMatrixAt(k, o.matrix);
        m.setColorAt(k, new THREE.Color().setHSL(0, 0, 0.88 + r() * 0.2));
      });
      m.userData.slots = list.map(({ i }) => i);
      m.castShadow = m.receiveShadow = true;
      this.doors.push(m);
      this.scene.add(m);
    }
    for (const s of [-1, 1]) this.box(bankW, WALL_H, 0.04, frame, s * (ARCH_W / 2 + bankW / 2), PLINTH + WALL_H / 2, -0.055);

    // A brass latch on every door.
    const knobGeo = this.geo(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 20).rotateX(Math.PI / 2));
    const knobs = new THREE.InstancedMesh(knobGeo, brass, this.slots.length);
    this.slots.forEach((s, i) => {
      o.position.set(s.x + COL / 2 - 0.13, s.y, 0.05);
      o.rotation.set(0, 0, 0);
      o.updateMatrix();
      knobs.setMatrixAt(i, o.matrix);
    });
    this.scene.add(knobs);

    // The package room, through the arch: a warm alcove with three shelves.
    const D = 1.7;
    this.box(ARCH_W, top, 0.08, cream, 0, top / 2, -D);
    for (const s of [-1, 1]) this.box(0.08, top, D, cream, s * (ARCH_W / 2 - 0.03), top / 2, -D / 2 - 0.02);
    for (const y of [0.72, 1.62, 2.52]) {
      this.box(ARCH_W - 0.12, 0.06, 0.95, steel, 0, y, -D + 0.52);
      this.box(ARCH_W - 0.12, 0.02, 0.02, brass, 0, y + 0.025, -D + 1.0);
    }
    // The arch itself: the wall over the opening, cut to a curve.
    const cut = new THREE.Shape();
    const hw = ARCH_W / 2 - 0.04, spring = top - 0.86;
    cut.moveTo(-hw, spring);
    cut.absellipse(0, spring, hw, 0.82, Math.PI, 0, true);
    cut.lineTo(hw, top);
    cut.lineTo(-hw, top);
    cut.closePath();
    const lintel = new THREE.Mesh(this.geo(new THREE.ExtrudeGeometry(cut, { depth: 0.34, bevelEnabled: false, curveSegments: 48 })), steel);
    lintel.position.z = -0.3;
    lintel.castShadow = lintel.receiveShadow = true;
    this.scene.add(lintel);
    const rim = new THREE.Mesh(this.geo(new THREE.TorusGeometry(1, 0.018, 10, 72, Math.PI)), brass);
    rim.scale.set(hw, 0.82, 1);
    rim.position.set(0, spring, 0.06);
    this.scene.add(rim);

    this.sign("A", -ARCH_W / 2 - bankW / 2, 0.62);
    this.sign("B", ARCH_W / 2 + bankW / 2, 0.62);
    this.sign("PACKAGE ROOM", 0, 0.24);
    return knobs;
  }

  /** Brass letters over a bank: cut from their own shape and stood off the wall, so they catch the light. */
  private sign(text: string, x: number, tall: number) {
    const [c, g] = canvas(1024, 256);
    g.font = `600 ${text.length > 1 ? 92 : 236}px "Cormorant Garamond", Georgia, serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillStyle = "#fff";
    if ("letterSpacing" in g) g.letterSpacing = text.length > 1 ? "14px" : "0px";
    g.fillText(text, 512, 134);
    const tex = this.texture(c);
    const h = text.length > 1 ? tall * 2.1 : tall * 1.15;
    const geo = this.geo(new THREE.PlaneGeometry(h * 4, h));
    for (let i = 0; i < 4; i++) {
      const m = new THREE.MeshStandardMaterial({ color: i === 3 ? 0xe9bd63 : 0x7a5520, roughness: 0.32, metalness: 0.85, envMapIntensity: 2.4, alphaMap: tex, alphaTest: 0.5, transparent: false, emissive: 0x6b4512, emissiveIntensity: i === 3 ? 0.5 : 0.1 });
      this.trash.push(m);
      const p = new THREE.Mesh(geo, m);
      p.position.set(x, PLINTH + WALL_H + 0.24 + (text.length > 1 ? 0.24 : 0.36), -0.33 + i * 0.008);
      this.scene.add(p);
    }
  }

  private lamps() {
    this.scene.add(new THREE.HemisphereLight(0xcfeade, 0x20392f, 0.5));
    this.key.position.set(-2.4, 6.4, 7.2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.02;
    this.key.shadow.radius = 5;
    this.scene.add(this.key, this.key.target);
    this.aisle.position.set(0, 2.9, -0.55);
    this.scene.add(this.aisle);
    const fill = new THREE.DirectionalLight(0xbfe3ff, 0.35);
    fill.position.set(5, 3, 6);
    this.scene.add(fill);
  }

  /* ── what waits ── */

  /** The parcels now on the shelf. One that is gone leaves, and its door shuts. */
  set(parcels: readonly SceneParcel[], pick: string | null, hide: boolean) {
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
  }

  private make(p: SceneParcel, slot: number | undefined, shelf: number): Kept {
    const { card, tape, steel, brass, inside } = this.mat;
    const s = slot === undefined ? null : this.slots[slot]!;
    const [w, h0, d] = s ? (SIZE[s.size] ?? SIZE.M!) : ROOM_SIZE;
    const h = s ? Math.min(h0, s.h - 0.12) : h0;
    const body = new THREE.Group();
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
    const [c] = canvas(1024, 768);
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
      const dw = COL - 0.045, dh = s.h - 0.045;
      const cave = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.78), inside.clone());
      cave.position.set(s.x, s.y, -0.4);
      const glow = cave.material as THREE.MeshStandardMaterial;
      glow.emissive.set(0xffc37a);
      const hinge = new THREE.Group();
      hinge.position.set(s.x - dw / 2, s.y, 0.02);
      const leaf = new THREE.Mesh(new RoundedBoxGeometry(dw, dh, 0.07, 3, 0.022), steel);
      leaf.position.x = dw / 2;
      leaf.castShadow = leaf.receiveShadow = true;
      const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.04, 20).rotateX(Math.PI / 2), brass);
      knob.position.set(dw - 0.11, 0, 0.05);
      hinge.add(leaf, knob);
      const light = [...this.kept.values()].filter((k) => k.door?.light).length < 5 ? new THREE.PointLight(0xffbe74, 0, 2.4, 1.7) : null;
      if (light) {
        light.position.set(s.x, s.y + dh * 0.3, 0.12);
        parts.add(light);
      }
      parts.add(cave, hinge);
      parts.traverse((m) => (m.userData.id = p.id));
      this.scene.add(parts);
      door = { hinge, light, glow, open: new Ease(0, 5), parts };
      rest.set(s.x, s.y - dh / 2 + h / 2 + 0.01, -0.36);
    } else {
      const row = [1.62, 0.72, 2.52][Math.floor(shelf / 2)]!;
      rest.set(shelf % 2 ? 0.55 : -0.5, row + 0.03 + h / 2, -1.12);
    }
    body.position.copy(rest);
    const k: Kept = { p, body, label, tex, rest, wide: w, door, out: new Ease(0, 4.4), leaving: null, born: this.t };
    this.paint(k, this.hide);
    // The label's fonts may still be on their way.
    void document.fonts?.ready.then(() => !this.dead && this.kept.get(p.id) === k && this.paint(k, this.hide));
    return k;
  }

  /** The wall's own doors, less the ones standing open. */
  private closed() {
    const open = new Set<string>([...this.kept.values()].filter((k) => k.door).map((k) => `${k.rest.x.toFixed(3)}:${(k.door!.hinge.position.y).toFixed(3)}`));
    const o = new THREE.Matrix4();
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    const show = (m: THREE.InstancedMesh, i: number, slot: number) => {
      const s = this.slots[slot]!;
      m.getMatrixAt(i, o);
      o.decompose(p, q, sc);
      const gone = open.has(`${s.x.toFixed(3)}:${s.y.toFixed(3)}`);
      sc.setScalar(gone ? 0.0001 : 1);
      if (sc.x < 1) q.identity();
      m.setMatrixAt(i, o.compose(p, q, sc));
      m.instanceMatrix.needsUpdate = true;
    };
    for (const m of this.doors) (m.userData.slots as number[]).forEach((slot, i) => show(m, i, slot));
    this.slots.forEach((_, i) => show(this.knobs, i, i));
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
  }

  setShown(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.last = 0;
    cancelAnimationFrame(this.raf);
    if (on) this.raf = requestAnimationFrame(this.tick);
  }

  /* ── hands ── */

  private bind() {
    const el = this.el;
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(k, f as EventListener);
      this.off.push(() => el.removeEventListener(k, f as EventListener));
    };
    const s = this.spin;
    on("pointerdown", (e) => {
      Object.assign(s, { held: true, x: e.clientX, y: e.clientY, moved: 0, vy: 0, vp: 0, at: performance.now() });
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
    this.gl.render(this.scene, this.cam);
  };

  /** Draws the room `seconds` on, for tests and stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) this.step(1 / 30);
    this.gl.render(this.scene, this.cam);
  }

  private step(dt: number) {
    this.t += dt;
    const still = this.still;
    const chosen = this.pick ? this.kept.get(this.pick) : undefined;
    const lead = chosen && chosen.leaving === null ? chosen : undefined;

    // The camera leans to the chosen one's side of the room; with nothing waiting it stands back in the aisle.
    const { top, right, bottom, left } = this.ins;
    const fw = Math.max(80, this.W - left - right), fh = Math.max(80, this.H - top - bottom);
    const narrow = fw / fh < 0.95;
    const dist = lead ? (narrow ? 8.6 : 8.2) : narrow ? 11 : 9.6;
    const px = still ? 0 : this.look.x * 0.28, py = still ? 0 : -this.look.y * 0.12;
    const cx = this.camX.to(lead ? lead.rest.x * (narrow ? 0.94 : 0.62) : 0, dt, still);
    const cy = this.camY.to(lead ? 1.95 : 1.9, dt, still);
    const cz = this.camZ.to(dist, dt, still);
    this.cam.position.set(cx + px, cy + py, cz);
    this.cam.lookAt(cx * 0.96, 2.02, -0.4);
    // The room's middle sits in the part of the page the words leave free.
    this.cam.setViewOffset(this.W, this.H, (right - left) / 2, (bottom - top) / 2, this.W, this.H);
    this.cam.updateMatrixWorld();
    this.key.target.position.set(cx * 0.8, 1.6, 0);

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
    const high = 2 * hold * Math.tan((FOV * Math.PI) / 360);
    const perPx = high / this.H;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(this.cam.quaternion);
    const hand = this.cam.position.clone().addScaledVector(dir, hold);
    const upv = new THREE.Vector3(0, 1, 0).applyQuaternion(this.cam.quaternion);

    for (const k of [...this.kept.values()]) {
      const age = this.t - k.born;
      const wait = still ? 0 : 0.35;
      const gone = k.leaving !== null ? this.t - k.leaving : 0;
      const isOut = k === chosen && (k.leaving !== null || age > wait + 0.5 || still);
      const o = k.leaving !== null ? k.out.x : k.out.to(isOut ? 1 : 0, dt, still);
      const [bw, bh] = [k.wide, k.label.geometry.parameters.height / 0.88];
      const grow = Math.min((fw * (narrow ? 0.8 : 0.56) * perPx) / bw, (fh * 0.62 * perPx) / bh);
      // Out through the door first, then up to the glass.
      const front = k.rest.clone().setZ(0.75);
      const a = Math.min(1, o * 2.2), b = Math.max(0, (o - 0.3) / 0.7), e = b * b * (3 - 2 * b);
      k.body.position.lerpVectors(k.rest, front, a).lerp(hand, e);
      k.body.scale.setScalar(1 + (grow - 1) * e);
      const bob = still ? 0 : Math.sin(this.t * 1.1) * 0.02 * e;
      k.body.position.y += bob;
      k.body.rotation.set((0.1 + s.pitch) * e, (s.yaw - 0.16 + (still ? 0 : Math.sin(this.t * 0.7) * 0.05)) * e, 0.012 * e);
      if (k.leaving !== null) {
        // Taken: a small lift, then past the camera with a turn.
        const g = Math.min(1, gone / 0.75), f = g * g * g;
        k.body.position.addScaledVector(upv, Math.sin(Math.min(1, g * 1.4) * Math.PI) * 0.12 - f * 2.6).addScaledVector(dir, -f * 1.4);
        k.body.rotation.z += f * 0.5;
        k.body.rotation.x += f * 0.7;
        k.body.visible = g < 1;
      }
      if (k.door) {
        const want = k.leaving !== null ? (gone > 0.3 || still ? 0 : 1) : age > wait ? 1 : 0;
        const op = k.door.open.to(want, dt, still);
        k.door.hinge.rotation.y = -op * 1.95;
        k.door.glow.emissiveIntensity = op * 0.85;
        if (k.door.light) k.door.light.intensity = op * (k === lead ? 5 : 3.4);
      }
      if (k.leaving !== null && (still || (gone > 0.8 && (!k.door || k.door.open.x < 0.004)))) {
        this.drop(k);
        this.closed();
      }
    }
    const inRoom = [...this.kept.values()].some((k) => !k.door && k.leaving === null);
    this.aisle.intensity += ((inRoom ? 11 : 6.5) - this.aisle.intensity) * (still ? 1 : 1 - Math.exp(-2 * dt));
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    for (const f of this.off) f();
    for (const k of [...this.kept.values()]) this.drop(k);
    for (const m of [...this.doors, this.knobs]) m.dispose();
    for (const t of this.trash) t.dispose();
    this.env.dispose();
    this.key.shadow.dispose();
    this.gl.dispose();
  }
}
