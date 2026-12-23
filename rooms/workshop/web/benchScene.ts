import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { liteStep } from "@ceo/engine/web/lite.ts";
import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import { buildPrinter, canvas, FACE, Kit, NOZZLE_Y, PARKED_Y, spool, spoolParts, type PrinterModel, type SpoolParts } from "./printerModel.ts";

/**
 * The Workshop's bench (#1366): one long workbench at night, left to right the way a print goes. A corkboard of things
 * to print, the plate a model is checked on, the P2S with its AMS 2, the filament on the wall, the finished prints on
 * their shelves. One unit is 100 mm, so a checked model stands at its true size beside the printer. Everything on it is
 * real: no spool, card or print is made up, and an empty shelf is empty. Bambu Lab doesn't send a print's shape, so
 * the one on the plate is a stand-in unless it was checked here first; how high it has grown is the printer's own word.
 * Plain three.js, no React. The page (Workshop.tsx) owns the words and the controls.
 */

export type Station = "queue" | "check" | "printer" | "filament" | "prints";
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface SceneSpool {
  id: string;
  color: string;
  left: number;
  low: boolean;
}
export interface BenchFacts {
  busy: boolean;
  on: boolean;
  /** 0 to 1. */
  grown: number;
  color: string;
  /** What the touch screen says: a headline, a line under it, the heat. */
  screen: { big: string; line: string; foot: string };
  trays: { slot: string; color: string; left: number | null; now: boolean }[];
  spools: SceneSpool[];
  cards: { id: string; stage: number; title: string; picture: string | null }[];
  prints: { id: string; cover: string | null; title: string; colors: string[]; failed: boolean }[];
  plate: { x: number; y: number; z: number };
  hide: boolean;
}
export interface CheckedModel {
  /** Set down on the plate, millimetres, Z up; and what each triangle is (check.ts). */
  soup: Float32Array;
  kinds: Uint8Array;
  fits: boolean;
}

const FOV = 28;
const WALL_Z = -3.1;
const X = { queue: -14.5, check: -6.6, printer: 0, filament: 6.3, prints: 13.2 };
/** What each station keeps in frame: its middle, how much of it, and from which side. */
const VIEWS: Record<Station, { x: number; y: number; z: number; w: number; h: number; turn: number; tilt: number }> = {
  queue: { x: X.queue, y: 3.9, z: WALL_Z, w: 7.2, h: 5.7, turn: 0.1, tilt: 0.02 },
  check: { x: X.check, y: 1.4, z: 0.3, w: 4.5, h: 3.7, turn: 0.42, tilt: 0.3 },
  printer: { x: X.printer, y: 3.55, z: 0.4, w: 5.2, h: 7.7, turn: 0.3, tilt: 0.1 },
  filament: { x: X.filament, y: 4.3, z: WALL_Z, w: 5.8, h: 6.6, turn: -0.22, tilt: 0.03 },
  prints: { x: X.prints, y: 4, z: WALL_Z, w: 7, h: 5.9, turn: -0.12, tilt: 0.02 },
};
const NIGHT = 0x0c0b0d;
const GOLD = 0xe3c98d;

/** Eases to where it's told: critically damped, stepped exactly, so a slow frame never overshoots. */
class Ease {
  v = 0;
  constructor(public x: number, private readonly k: number) {}
  to(want: number, dt: number, still: boolean): number {
    if (still) return (this.v = 0), (this.x = want);
    const d = this.x - want, e = Math.exp(-this.k * dt), t = (this.v + this.k * d) * dt;
    this.x = want + (d + t) * e;
    this.v = (this.v - this.k * t) * e;
    return this.x;
  }
}
const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647), seed / 2147483647);

/** Boards running along x, with their grain and their joints. */
function planks(base: [number, number, number], rows: number, seed: number): HTMLCanvasElement {
  const [c, x] = canvas(1024, 512), r = rand(seed), h = 512 / rows;
  for (let i = 0; i < rows; i++) {
    const k = 0.84 + r() * 0.3;
    x.fillStyle = `rgb(${base.map((v) => Math.round(v * k)).join(",")})`;
    x.fillRect(0, i * h, 1024, h);
    for (let n = 0; n < 150; n++) {
      x.fillStyle = r() < 0.6 ? `rgba(24,12,4,${r() * 0.2})` : `rgba(255,214,150,${r() * 0.1})`;
      x.fillRect(r() * 1024 - 200, i * h + r() * h, 140 + r() * 560, 0.6 + r() * 1.6);
    }
    x.fillStyle = "rgba(8,4,2,.75)";
    x.fillRect(0, i * h, 1024, 1.6);
  }
  return c;
}
/** Eight courses of running bond: the paint, and how far each brick stands out. */
function bricks(): [HTMLCanvasElement, HTMLCanvasElement] {
  const [c, x] = canvas(1024, 768), [d, y] = canvas(1024, 768), r = rand(3);
  x.fillStyle = "#1b1a1a";
  x.fillRect(0, 0, 1024, 768);
  y.fillStyle = "#222";
  y.fillRect(0, 0, 1024, 768);
  for (let row = 0; row < 8; row++) for (let i = -1; i < 5; i++) {
    const l = i * 256 + (row % 2) * 128 + 4, t = row * 96 + 4, v = r();
    for (const at of i === -1 ? [l, l + 1280] : [l]) {
      const g = Math.round(38 + v * 15);
      x.fillStyle = `rgb(${g + 4},${g},${g - 2})`;
      y.fillStyle = `rgb(${190 + v * 50},${190 + v * 50},${190 + v * 50})`;
      for (const q of [x, y]) {
        q.beginPath();
        q.roundRect(at, t, 248, 88, 7);
        q.fill();
      }
    }
  }
  for (let i = 0; i < 9000; i++) {
    const px = r() * 1024, py = r() * 768, w = 1 + r() * 3;
    x.fillStyle = r() < 0.5 ? "rgba(0,0,0,.16)" : "rgba(255,236,210,.045)";
    x.fillRect(px, py, w, w);
    y.fillStyle = r() < 0.5 ? "rgba(0,0,0,.22)" : "rgba(255,255,255,.2)";
    y.fillRect(px, py, w, w);
  }
  return [c, d];
}
function speckled(base: string, spots: [string, number][], n: number, seed: number, size = 512): HTMLCanvasElement {
  const [c, x] = canvas(size, size), r = rand(seed);
  x.fillStyle = base;
  x.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) {
    const [col, w] = spots[Math.floor(r() * spots.length)]!;
    x.globalAlpha = r() * 0.4;
    x.fillStyle = col;
    x.beginPath();
    x.ellipse(r() * size, r() * size, w * (0.4 + r()), w * (0.3 + r() * 0.7), r() * 3, 0, 7);
    x.fill();
  }
  x.globalAlpha = 1;
  return c;
}

const U = 144;
const V = 70;
/** The vase's outline every few layers, and its flutes. */
function contours(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const from = g.getAttribute("position"), p: number[] = [];
  const dot = (j: number, i: number) => { const n = j * (U + 1) + i; p.push(from.getX(n), from.getY(n), from.getZ(n)); };
  for (let j = 2; j <= V; j += 4) for (let i = 0; i < U; i++) { dot(j, i); dot(j, i + 1); }
  for (let i = 0; i < U; i += 12) for (let j = 0; j < V; j++) { dot(j, i); dot(j + 1, i); }
  const o = new THREE.BufferGeometry();
  o.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  return o;
}
/** The stand-in on the plate: a twisted, fluted vase, 0 to 1 high. */
function vase(): THREE.BufferGeometry {
  const p: number[] = [], ix: number[] = [];
  for (let j = 0; j <= V; j++) {
    const t = j / V, r = 0.46 + 0.17 * Math.sin(t * 4.1 + 0.4) + 0.05 * t;
    for (let i = 0; i <= U; i++) {
      const a = (i / U) * Math.PI * 2, q = r * (1 + 0.1 * Math.cos(6 * (a + t * 1.5)));
      p.push(Math.cos(a) * q, t, Math.sin(a) * q);
    }
  }
  for (let j = 0; j < V; j++) for (let i = 0; i < U; i++) {
    const a = j * (U + 1) + i;
    ix.push(a, a + U + 1, a + 1, a + 1, a + U + 1, a + U + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  g.computeVertexNormals();
  return g;
}

export class BenchScene {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 90);
  private readonly kit = new Kit();
  private readonly env: THREE.Texture;
  private readonly machine: PrinterModel;
  private readonly spools: SpoolParts;
  private readonly key = new THREE.SpotLight(0xffe7c4, 290, 34, 0.6, 0.75, 1.75);
  private readonly picks: THREE.Object3D[] = [];
  /** What was drawn from the last facts, thrown away with them. */
  private live: { group: THREE.Group; off: (() => void)[] } = { group: new THREE.Group(), off: [] };
  private facts: BenchFacts | null = null;
  private factsKey = "";
  private readonly covers = new Map<string, THREE.Texture>();
  private at: Station = "printer";
  private ins: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private W = 1;
  private H = 1;
  private raf = 0;
  private last = 0;
  private t = 0;
  private slow = 0;
  private shown = true;
  private dead = false;
  private shade = 8;
  private readonly cx = new Ease(0, 2.7);
  private readonly cy = new Ease(VIEWS.printer.y, 2.7);
  private readonly cz = new Ease(VIEWS.printer.z, 2.7);
  private readonly turn = new Ease(VIEWS.printer.turn, 2.4);
  private readonly tilt = new Ease(VIEWS.printer.tilt, 2.4);
  private readonly dist = new Ease(20, 2.7);
  private readonly swing = { turn: 0, tilt: 0, zoom: 0, at: -99 };
  private readonly turnBy = new Ease(0, 6);
  private readonly tiltBy = new Ease(0, 6);
  private readonly zoomBy = new Ease(0, 6);
  private readonly grab = { held: false, x: 0, y: 0, moved: 0 };
  private keys: WasdPan | null = null;
  private readonly off: (() => void)[] = [];
  /* The print on the plate. */
  private readonly grown = new Ease(0, 1.4);
  private readonly bedY = new Ease(PARKED_Y, 1.6);
  private readonly glow = new Ease(0, 2);
  private readonly printed: THREE.Group;
  private readonly solid: THREE.MeshStandardMaterial;
  private readonly wire: THREE.LineBasicMaterial;
  private readonly below = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  private readonly above = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private printH = 1.35;
  /* The model being checked. */
  private readonly table = new THREE.Group();
  private readonly spin = new Ease(0, 7);
  private spinTo = 0;
  private cage: THREE.LineSegments | null = null;
  private readonly cageMat: THREE.LineBasicMaterial;
  private readonly modelMat: THREE.MeshStandardMaterial;
  private readonly hangMat: THREE.MeshBasicMaterial;
  private model: THREE.Mesh | null = null;
  private born = -9;
  private readonly motes: THREE.Points;

  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly hooks: { onGo: (s: Station) => void; onPick: (kind: "spool" | "card" | "print", id: string) => void },
    private readonly still: boolean,
  ) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(canvasDpr());
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.12;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.localClippingEnabled = true;
    const pm = new THREE.PMREMGenerator(this.gl);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.background = new THREE.Color(NIGHT);
    this.scene.fog = new THREE.Fog(NIGHT, 24, 52);
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.24;

    const k = this.kit;
    this.solid = k.mat({ color: GOLD, roughness: 0.42, side: THREE.DoubleSide, clippingPlanes: [this.below] });
    this.wire = k.keep(new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.38, clippingPlanes: [this.above] }));
    this.cageMat = k.keep(new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.45 }));
    this.modelMat = k.mat({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
    this.hangMat = k.keep(new THREE.MeshBasicMaterial({ color: 0xf0301a, transparent: true, opacity: 0.55, toneMapped: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.spools = spoolParts(k);
    this.room();
    this.machine = buildPrinter(k);
    this.machine.group.position.x = X.printer;
    this.scene.add(this.machine.group);
    this.pickable(this.machine.group, "printer");
    this.printed = new THREE.Group();
    this.machine.plate.add(this.printed);
    this.standIn();
    this.checkPlate();
    this.motes = this.nanites();
    this.lamps();
    this.scene.add(this.live.group);
    this.bind();
    this.resize();
    this.raf = requestAnimationFrame(this.tick);
  }

  private pickable(o: THREE.Object3D, go: Station) {
    o.userData.go = go;
    this.picks.push(o);
  }

  /* ── the place ── */

  private room() {
    const k = this.kit, s = this.scene;
    const oak = k.tex(planks([134, 101, 68], 5, 7), true);
    oak.repeat.set(4, 1);
    const top = k.mat({ map: oak, bumpMap: oak, bumpScale: 0.5, roughness: 0.56 });
    const edge = k.mat({ color: 0x463122, roughness: 0.6 });
    const iron = k.mat({ color: 0x1c1d20, roughness: 0.5, metalness: 0.6 });
    k.box(42, 0.36, 6.6, top, 0, -0.18, 0.1, s);
    k.box(42, 0.44, 0.16, edge, 0, -0.24, 3.42, s);
    k.box(42, 0.7, 0.2, iron, 0, -0.8, 2.9, s);
    for (const x of [-16, -8, 0, 8, 16]) k.box(0.4, 6, 0.4, iron, x, -3.5, 2.7, s);
    // The wall: old brick, painted dark.
    const [brick, relief] = bricks();
    const wall = k.tex(brick, true), rise = k.tex(relief, true);
    for (const t of [wall, rise]) t.repeat.set(10, 4);
    k.box(48, 13, 0.3, k.mat({ map: wall, bumpMap: rise, bumpScale: 3, roughness: 0.82 }), 0, 5.4, WALL_Z - 0.35, s, false);
    k.box(48, 0.5, 0.1, edge, 0, 0.25, WALL_Z - 0.15, s);
    // A shelf runs the whole wall, over everything, with a warm strip under it.
    k.box(40, 0.16, 1, top, 0, 8.6, WALL_Z + 0.3, s);
    k.box(39.6, 0.04, 0.07, k.keep(new THREE.MeshBasicMaterial({ color: 0xffd9a0 })), 0, 8.5, WALL_Z + 0.62, s, false);
    const r = rand(17);
    for (let x = -18; x < 18; ) {
      const w = 0.6 + r() * 1.1, h = 0.45 + r() * 0.75;
      if (r() < 0.62) k.round(w, h, 0.62, 0.03, k.mat({ color: new THREE.Color().setHSL(0.07 + r() * 0.05, 0.12 + r() * 0.2, 0.1 + r() * 0.13), roughness: 0.75 }), x + w / 2, 8.68 + h / 2, WALL_Z + 0.28, s);
      x += w + 0.12 + r() * 0.5;
    }

    // Behind the check plate and the printer: a pegboard of hand tools.
    const [pc, px] = canvas(512, 512);
    px.fillStyle = "#3b2c1d";
    px.fillRect(0, 0, 512, 512);
    px.fillStyle = "#120c07";
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      px.beginPath();
      px.arc(32 + i * 64, 32 + j * 64, 7, 0, 7);
      px.fill();
    }
    const peg = k.tex(pc, true);
    peg.repeat.set(5.2, 3);
    k.box(7.6, 4.4, 0.08, k.mat({ map: peg, roughness: 0.8 }), X.check, 5, WALL_Z - 0.12, s);
    for (const y of [2.76, 7.24]) k.box(7.8, 0.12, 0.14, edge, X.check, y, WALL_Z - 0.1, s);
    for (const d of [-1, 1]) k.box(0.12, 4.6, 0.14, edge, X.check + d * 3.84, 5, WALL_Z - 0.1, s);
    this.tools(X.check, 5.1, WALL_Z + 0.06);

    // The corkboard, its four columns ruled in tape.
    const cork = k.tex(speckled("#8a6540", [["#5c3f22", 3], ["#b98d5c", 3], ["#2f1e0e", 1.6]], 7000, 23), true);
    cork.repeat.set(2, 1.5);
    const board = new THREE.Group();
    board.position.set(X.queue, 4, WALL_Z - 0.1);
    s.add(board);
    k.box(7, 5.2, 0.08, k.mat({ map: cork, bumpMap: cork, bumpScale: 1.2, roughness: 0.95 }), 0, 0, 0, board);
    for (const y of [-2.66, 2.66]) k.box(7.3, 0.16, 0.18, edge, 0, y, 0.02, board);
    for (const d of [-1, 1]) k.box(0.16, 5.4, 0.18, edge, d * 3.58, 0, 0.02, board);
    ["Idea", "Model", "Sliced", "Printed"].forEach((t, i) => {
      const [c, x] = canvas(384, 96);
      const tex = k.tex(c);
      const draw = () => {
        x.fillStyle = "#e9dcc0";
        x.fillRect(0, 0, 384, 96);
        x.fillStyle = "#33261a";
        x.font = `600 56px ${FACE}`;
        x.textAlign = "center";
        x.textBaseline = "middle";
        x.fillText(t, 192, 51);
        tex.needsUpdate = true;
      };
      draw();
      void document.fonts?.ready.then(() => !this.dead && draw());
      const m = k.mesh(new THREE.PlaneGeometry(1.4, 0.35), k.mat({ map: tex, roughness: 0.9 }), -2.58 + i * 1.72, 2.24, 0.05, board);
      m.rotation.z = [0.012, -0.018, 0.008, -0.01][i]!;
      if (i) k.box(0.025, 4.7, 0.01, k.mat({ color: 0xd8c08c, roughness: 0.7 }), -3.44 + i * 1.72, -0.05, 0.045, board, false);
    });
    this.pickable(board, "queue");

    // The filament's wall: three rails of pegs.
    const rack = new THREE.Group();
    rack.position.set(X.filament, 0, WALL_Z - 0.1);
    s.add(rack);
    k.box(5.5, 6.9, 0.08, k.mat({ map: peg, roughness: 0.8 }), 0, 4.45, 0, rack);
    for (const y of [1.55, 3.7, 5.85]) {
      k.box(5.3, 0.12, 0.12, edge, 0, y, 0.09, rack);
      for (let i = 0; i < 3; i++) k.rod(0.11, 0.9, edge, "z", (i - 1) * 1.76, y + 0.02, 0.5, rack);
    }
    this.pickable(rack, "filament");

    // The finished prints' two shelves.
    const shelves = new THREE.Group();
    shelves.position.set(X.prints, 0, WALL_Z);
    s.add(shelves);
    for (const y of [1.5, 4.35]) {
      k.box(7, 0.14, 1.1, top, 0, y, 0.35, shelves);
      k.box(6.8, 0.03, 0.05, k.keep(new THREE.MeshBasicMaterial({ color: 0xffcf8d })), 0, y - 0.085, 0.8, shelves, false);
      for (const d of [-1, 1]) k.box(0.08, 0.5, 0.8, iron, d * 2.9, y - 0.3, 0.2, shelves);
    }
    this.pickable(shelves, "prints");

    // On the bench: a cutting mat by the printer, a caliper on it, a jar of pens.
    const [mc, mx] = canvas(512, 384);
    mx.fillStyle = "#17352f";
    mx.fillRect(0, 0, 512, 384);
    mx.strokeStyle = "rgba(210,235,215,.28)";
    for (let i = 0; i <= 16; i++) mx.strokeRect(16, 16, i * 30, 352);
    for (let i = 0; i <= 11; i++) mx.strokeRect(16, 16, 480, i * 32);
    k.round(3.4, 0.04, 2.4, 0.015, k.mat({ map: k.tex(mc), roughness: 0.8 }), 4.6, 0.02, 1.5, s).rotation.y = -0.06;
    const steel = k.mat({ color: 0xb9bec3, roughness: 0.28, metalness: 0.95 });
    const cal = new THREE.Group();
    cal.position.set(4.5, 0.08, 1.6);
    cal.rotation.y = 0.5;
    s.add(cal);
    k.box(2.1, 0.05, 0.17, steel, 0, 0, 0, cal);
    k.box(0.12, 0.05, 0.62, steel, -0.98, 0, 0.2, cal);
    k.box(0.12, 0.05, 0.62, steel, -0.5, 0, 0.2, cal);
    k.round(0.72, 0.12, 0.4, 0.03, iron, -0.2, 0.02, 0, cal);
    const jar = new THREE.Group();
    jar.position.set(-10.3, 0, -1.7);
    s.add(jar);
    k.rod(0.4, 0.95, k.mat({ color: 0x35505a, roughness: 0.35 }), "y", 0, 0.48, 0, jar, 32);
    [0x20242a, 0xb0573a, 0xd9c08a, 0x31536b].forEach((c, i) => {
      const p = k.rod(0.04, 1.5, k.mat({ color: c, roughness: 0.5 }), "y", (i - 1.5) * 0.14, 1.05, (i % 2) * 0.12, jar, 8);
      p.rotation.set((i % 2) * 0.16 - 0.08, 0, (1.5 - i) * 0.1);
    });
    // The floor, far under the edge.
    k.box(60, 0.1, 30, k.mat({ color: 0x15120f, roughness: 0.9 }), 0, -6.5, 8, s, false);
  }

  /** Cutters, a scraper, hex keys, pliers, a brush: hung up. */
  private tools(x: number, y: number, z: number) {
    const k = this.kit, g = new THREE.Group();
    g.position.set(x, y, z);
    this.scene.add(g);
    const steel = k.mat({ color: 0xb4b9be, roughness: 0.3, metalness: 0.95 });
    const red = k.mat({ color: 0x8e2f22, roughness: 0.45 }), blue = k.mat({ color: 0x27465e, roughness: 0.45 }), wood = k.mat({ color: 0x8a5b31, roughness: 0.6 });
    const cutter = (dx: number, m: THREE.Material, nose: number) => {
      const c = new THREE.Group();
      c.position.set(dx, 0.2, 0);
      g.add(c);
      for (const s of [-1, 1]) {
        const a = k.mesh(new THREE.CapsuleGeometry(0.085, 1, 6, 12), m, s * 0.2, -0.75, 0.02, c);
        a.rotation.z = s * 0.2;
        const b = k.mesh(new THREE.ConeGeometry(0.13, nose, 4), steel, s * 0.07, 0.1 + nose / 2 - 0.2, 0, c);
        b.scale.z = 0.5;
      }
      k.rod(0.13, 0.12, steel, "z", 0, -0.12, 0.02, c, 24);
    };
    cutter(-2.9, red, 0.45);
    cutter(-1.9, blue, 0.8);
    // The scraper that lifts a print.
    k.round(0.72, 0.8, 0.03, 0.012, steel, -0.75, 0.05, 0, g);
    k.round(0.24, 0.95, 0.12, 0.05, wood, -0.75, -0.75, 0, g);
    // Hex keys, long to short.
    for (let i = 0; i < 6; i++) {
      const l = 1.5 - i * 0.17, r = 0.05 - i * 0.005;
      k.rod(r, l, steel, "y", 0.25 + i * 0.22, 0.45 - l / 2, 0, g, 6);
      k.rod(r, 0.28 - i * 0.02, steel, "z", 0.25 + i * 0.22, 0.45, 0.08, g, 6);
    }
    // A brass brush, and a roll of tape on a peg.
    k.round(0.2, 1.7, 0.1, 0.04, wood, 2.05, -0.35, 0, g);
    k.box(0.16, 0.6, 0.16, k.mat({ color: 0xb98c3e, roughness: 0.6, metalness: 0.5 }), 2.05, 0.1, 0.12, g);
    k.mesh(new THREE.TorusGeometry(0.4, 0.13, 14, 40), k.mat({ color: 0x3d73a0, roughness: 0.5 }), 3, -0.1, 0.06, g).scale.z = 1.3;
    // A steel rule along the foot.
    const [c, q] = canvas(1024, 48);
    q.fillStyle = "#b9bdc1";
    q.fillRect(0, 0, 1024, 48);
    q.fillStyle = "#222";
    for (let i = 0; i <= 100; i++) q.fillRect(10 + i * 10, 0, 1.4, i % 10 ? (i % 5 ? 12 : 18) : 28);
    k.box(5.2, 0.24, 0.02, k.mat({ map: k.tex(c), roughness: 0.35, metalness: 0.7 }), 0, -1.75, 0, g);
  }

  private lamps() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight(0xffe9cf, 0x2a2019, 0.42));
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.025;
    this.key.shadow.radius = 5;
    this.key.shadow.camera.near = 3;
    this.key.shadow.camera.far = 30;
    s.add(this.key, this.key.target);
    // The strip under the long shelf, washing down the wall.
    for (const x of [-14.5, -6.6, 1, 7.4, 13.6]) {
      const l = new THREE.PointLight(0xffc27a, 16, 11, 1.5);
      l.position.set(x, 8, WALL_Z + 1.5);
      s.add(l);
    }
    // A cool edge from the right, so the gray shell has a side.
    const rim = new THREE.DirectionalLight(0x9fc0e8, 0.65);
    rim.position.set(12, 7, 4);
    s.add(rim);
  }

  /** Gold sigils adrift, thickest where the bench runs out of the light. */
  private nanites(): THREE.Points {
    const [c, x] = canvas(64, 64);
    x.strokeStyle = "#ffe7b8";
    x.lineWidth = 4;
    x.strokeRect(20, 20, 24, 24);
    x.beginPath();
    x.moveTo(32, 4);
    x.lineTo(32, 60);
    x.stroke();
    const r = rand(91), n = 190, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const side = r() < 0.5 ? -1 : 1, out = Math.pow(r(), 0.5) * 21;
      p.set([side * out, -0.5 + r() * 9.5, WALL_Z + 0.6 + r() * 7.5], i * 3);
    }
    const g = this.kit.keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.userData.home = p.slice();
    const pts = new THREE.Points(g, this.kit.keep(new THREE.PointsMaterial({ map: this.kit.tex(c), color: GOLD, size: 0.075, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending })));
    this.scene.add(pts);
    return pts;
  }

  /* ── the print on the plate ── */

  /** `ghost`: the lines of what is still to come, in the shape's own space. */
  private shape(g: THREE.BufferGeometry, ghost: THREE.BufferGeometry, high: number, scale: THREE.Vector3) {
    for (const o of [...this.printed.children]) {
      (o as THREE.Mesh).geometry.dispose();
      o.removeFromParent();
    }
    this.printH = high;
    const m = new THREE.Mesh(g, this.solid);
    m.castShadow = m.receiveShadow = true;
    const w = new THREE.LineSegments(ghost, this.wire);
    for (const o of [m, w]) o.scale.copy(scale);
    this.printed.add(m, w);
  }
  private standIn() {
    const g = vase();
    this.shape(g, contours(g), 1.35, new THREE.Vector3(1, 1.35, 1));
  }
  /** The print has the shape of a model that was checked here; null for the stand-in. */
  setPrintShape(soup: Float32Array | null) {
    if (!soup) return this.standIn();
    const g = upright(soup);
    g.computeBoundingBox();
    this.shape(g, new THREE.EdgesGeometry(g, 24), g.boundingBox!.max.y, new THREE.Vector3(1, 1, 1));
    this.shade = 4;
  }

  /* ── the check plate ── */

  private checkPlate() {
    const k = this.kit, t = this.table;
    const base = new THREE.Group();
    base.position.set(X.check, 0, 0.55);
    this.scene.add(base);
    const wood = k.mat({ color: 0x6b4526, roughness: 0.5 });
    k.rod(2.05, 0.1, wood, "y", 0, 0.05, 0, base, 72);
    k.mesh(new THREE.TorusGeometry(2.05, 0.03, 8, 96).rotateX(Math.PI / 2), k.mat({ color: 0xb08a4a, roughness: 0.3, metalness: 0.9 }), 0, 0.1, 0, base, false);
    t.position.y = 0.11;
    base.add(t);
    this.pickable(base, "check");
  }
  private plateKey = "";
  /** The plate and the cage of the space it can print in, at the printer's own size. */
  private plateFor(p: { x: number; y: number; z: number }) {
    const key = `${p.x},${p.y},${p.z}`;
    if (key === this.plateKey) return;
    this.plateKey = key;
    this.table.getObjectByName("plate")?.removeFromParent();
    const k = this.kit, g = new THREE.Group(), w = p.x / 100, d = p.y / 100, h = p.z / 100;
    g.name = "plate";
    const [c, x] = canvas(1024, 1024), r = rand(5);
    x.fillStyle = "#26241f";
    x.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 12000; i++) {
      x.fillStyle = r() < 0.5 ? "rgba(214,176,104,.16)" : "rgba(0,0,0,.25)";
      x.fillRect(r() * 1024, r() * 1024, 2, 2);
    }
    x.strokeStyle = "rgba(227,201,141,.5)";
    for (let mm = 0; mm <= p.x; mm += 10) {
      x.globalAlpha = mm % 50 ? 0.25 : 0.8;
      const at = (mm / p.x) * 1024;
      x.strokeRect(at, 0, 0.01, 1024);
    }
    for (let mm = 0; mm <= p.y; mm += 10) {
      x.globalAlpha = mm % 50 ? 0.25 : 0.8;
      x.strokeRect(0, (mm / p.y) * 1024, 1024, 0.01);
    }
    x.globalAlpha = 1;
    k.round(w, 0.05, d, 0.02, k.mat({ map: k.tex(c), roughness: 0.6, metalness: 0.35 }), 0, 0.025, 0, g);
    const v: number[] = [], line = (...n: number[]) => v.push(...n), y0 = 0.05, y1 = y0 + h, a = w / 2, b = d / 2;
    for (const [i, j] of [[-a, -b], [a, -b], [a, b], [-a, b]] as const) line(i, y0, j, i, y1, j);
    for (const y of [y0, y1]) line(-a, y, -b, a, y, -b, a, y, -b, a, y, b, a, y, b, -a, y, b, -a, y, b, -a, y, -b);
    // A tick every ten millimetres up each post.
    for (let mm = 10; mm < p.z; mm += 10) for (const [i, j] of [[-a, -b], [a, -b], [a, b], [-a, b]] as const) line(i, y0 + mm / 100, j, i - Math.sign(i) * (mm % 50 ? 0.05 : 0.12), y0 + mm / 100, j);
    const lines = k.keep(new THREE.BufferGeometry());
    lines.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    this.cage = new THREE.LineSegments(lines, this.cageMat);
    g.add(this.cage);
    this.table.add(g);
  }

  setModel(m: CheckedModel | null) {
    if (this.model) {
      for (const o of this.model.children) (o as THREE.Mesh).geometry.dispose();
      this.model.geometry.dispose();
      this.model.removeFromParent();
      this.model = null;
    }
    this.cageMat.color.set(m && !m.fits ? 0xff6a4d : GOLD);
    this.shade = 4;
    if (!m) return;
    const g = upright(m.soup), n = m.kinds.length, c = new Float32Array(n * 9);
    const paint = [new THREE.Color(0xd9d3c6), new THREE.Color(0x4fae9f), new THREE.Color(0xe2462f)];
    for (let f = 0; f < n; f++) {
      const q = paint[m.kinds[f]!]!;
      for (let j = 0; j < 3; j++) c.set([q.r, q.g, q.b], f * 9 + j * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    this.model = new THREE.Mesh(g, this.modelMat);
    this.model.position.y = 0.052;
    this.model.castShadow = this.model.receiveShadow = true;
    // What hangs shows through the model too, faintly: it is always underneath.
    const red = m.kinds.reduce((q, v) => q + Number(v === 2), 0);
    if (red) {
      const p = g.getAttribute("position").array as Float32Array, under = new Float32Array(red * 9);
      let at = 0;
      for (let f = 0; f < n; f++) if (m.kinds[f] === 2) under.set(p.subarray(f * 9, f * 9 + 9), 9 * at++);
      const u = new THREE.BufferGeometry();
      u.setAttribute("position", new THREE.BufferAttribute(under, 3));
      const o = new THREE.Mesh(u, this.hangMat);
      o.renderOrder = 6;
      this.model.add(o);
    }
    this.table.add(this.model);
    this.born = this.t;
  }

  /* ── what's real ── */

  set(f: BenchFacts) {
    const key = JSON.stringify(f);
    if (key === this.factsKey) return;
    this.factsKey = key;
    this.facts = f;
    this.plateFor(f.plate);
    this.solid.color.set(f.color);
    this.wire.color.set(f.color).lerp(new THREE.Color(GOLD), 0.5);
    this.printed.visible = f.busy;
    this.paintScreen();
    void document.fonts?.ready.then(() => !this.dead && this.facts === f && this.paintScreen());

    const old = this.live, group = new THREE.Group(), off: (() => void)[] = [];
    this.live = { group, off };
    this.scene.add(group);
    // The feeder's own four spools.
    for (const b of this.machine.bays) b.clear();
    f.trays.filter((t) => /^A[1-4]$/.test(t.slot)).forEach((t) => {
      const s = spool(this.spools, t.color, (t.left ?? 100) / 100);
      s.group.scale.set(0.98, 0.98, 1.05);
      this.machine.bays[Number(t.slot[1]) - 1]!.add(s.group);
      off.push(s.dispose);
    });
    // Nine on the wall; the list has the rest.
    f.spools.slice(0, 9).forEach((q, i) => {
      const s = spool(this.spools, q.color, q.left);
      const g = s.group;
      g.position.set(X.filament + ((i % 3) - 1) * 1.76, [5.85, 3.7, 1.55][Math.floor(i / 3)]! - 0.13, WALL_Z + 0.5);
      g.scale.setScalar(0.84);
      g.rotation.z = i * 1.1;
      g.userData.pick = ["spool", q.id];
      g.userData.go = "filament";
      group.add(g);
      off.push(s.dispose);
    });
    this.cards(f, group, off);
    this.shelf(f, group, off);
    old.group.removeFromParent();
    for (const d of old.off) d();
    this.shade = 4;
  }

  private cards(f: BenchFacts, group: THREE.Group, off: (() => void)[]) {
    const r = rand(71), pins = [0xc4452e, 0xd9b55b, 0x3f7f9c, 0x5d8f57];
    for (let stage = 0; stage < 4; stage++) {
      f.cards.filter((c) => c.stage === stage).slice(0, 3).forEach((card, n) => {
        const [c, x] = canvas(360, 344), tex = new THREE.CanvasTexture(c);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 8;
        const draw = (img: HTMLImageElement | null) => {
          x.fillStyle = "#f4eddc";
          x.fillRect(0, 0, 360, 344);
          x.fillStyle = "#e2d8c0";
          x.fillRect(14, 14, 332, 224);
          if (img && !f.hide) cover(x, img, 14, 14, 332, 224);
          else pencil(x, card.id, 14, 14, 332, 224);
          x.fillStyle = "#2a2118";
          x.font = `600 31px ${FACE}`;
          wrap(x, f.hide ? "Hidden" : card.title, 332).forEach((l, i) => x.fillText(l, 16, 276 + i * 36));
          tex.needsUpdate = true;
        };
        draw(null);
        void document.fonts?.ready.then(() => !this.dead && draw(null));
        if (card.picture) {
          const img = new Image();
          img.onload = () => !this.dead && void (document.fonts?.ready ?? Promise.resolve()).then(() => draw(img));
          img.src = card.picture;
        }
        const g = new THREE.PlaneGeometry(1.5, 1.433), m = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 });
        const o = new THREE.Mesh(g, m);
        o.position.set(X.queue - 2.58 + stage * 1.72, 5.18 - n * 1.56, WALL_Z - 0.035 + n * 0.004);
        o.rotation.z = (r() - 0.5) * 0.07;
        o.castShadow = o.receiveShadow = true;
        o.userData.pick = ["card", card.id];
        o.userData.go = "queue";
        const pg = new THREE.SphereGeometry(0.055, 16, 12), pmat = new THREE.MeshStandardMaterial({ color: pins[stage]!, roughness: 0.25 });
        const pin = new THREE.Mesh(pg, pmat);
        pin.position.set(0, 0.66, 0.05);
        pin.castShadow = true;
        o.add(pin);
        group.add(o);
        off.push(() => (g.dispose(), m.dispose(), tex.dispose(), pg.dispose(), pmat.dispose()));
      });
    }
  }

  /** Each print as its own picture in a printed stand, its filament's colours along the foot. */
  private shelf(f: BenchFacts, group: THREE.Group, off: (() => void)[]) {
    f.prints.slice(0, 8).forEach((p, i) => {
      const g = new THREE.Group(), row = i < 4 ? 4.42 : 1.57;
      g.position.set(X.prints - 2.55 + (i % 4) * 1.7, row, WALL_Z + 0.42);
      g.rotation.y = (1.5 - (i % 4)) * 0.05;
      const box = new THREE.BoxGeometry(1.5, 0.16, 0.42), [c, x] = canvas(256, 24);
      const cols = p.colors.length ? p.colors : ["#8a8f98"];
      cols.forEach((q, n) => {
        x.fillStyle = q;
        x.fillRect((n / cols.length) * 256, 0, 256 / cols.length + 1, 24);
      });
      const ct = new THREE.CanvasTexture(c);
      ct.colorSpace = THREE.SRGBColorSpace;
      const cm = new THREE.MeshStandardMaterial({ map: ct, roughness: 0.45 });
      const foot = new THREE.Mesh(box, cm);
      foot.position.y = 0.08;
      const face = new THREE.PlaneGeometry(1.44, 1.44), back = new THREE.BoxGeometry(1.52, 1.52, 0.05);
      const bm = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.5 });
      const card = new THREE.Mesh(back, bm);
      card.position.set(0, 0.88, 0);
      card.rotation.x = -0.12;
      const [bc, bx] = canvas(256, 256);
      pencil(bx, p.id, 0, 0, 256, 256, "#2a2723", "#b89d68");
      const blank = new THREE.CanvasTexture(bc);
      blank.colorSpace = THREE.SRGBColorSpace;
      const fm = new THREE.MeshStandardMaterial({ map: blank, roughness: 0.6, color: p.failed ? 0x8d6a62 : 0xffffff });
      const front = new THREE.Mesh(face, fm);
      front.position.z = 0.027;
      card.add(front);
      if (p.cover && !f.hide) this.picture(p.cover, (t) => { fm.map = t; fm.needsUpdate = true; });
      for (const m of [foot, card]) m.castShadow = m.receiveShadow = true;
      g.add(foot, card);
      g.userData.pick = ["print", p.id];
      g.userData.go = "prints";
      group.add(g);
      off.push(() => { for (const d of [box, face, back, ct, cm, bm, fm, blank]) d.dispose(); });
    });
  }
  private picture(src: string, show: (t: THREE.Texture) => void) {
    const had = this.covers.get(src);
    if (had) return show(had);
    new THREE.TextureLoader().load(src, (t) => {
      if (this.dead) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      // Cropped square, from the middle.
      const { width: w, height: h } = t.image as { width: number; height: number };
      const c = Math.min(w, h);
      t.repeat.set(c / w, c / h);
      t.offset.set((1 - c / w) / 2, (1 - c / h) / 2);
      this.covers.set(src, t);
      show(t);
    }, undefined, () => undefined);
  }

  private paintScreen() {
    const f = this.facts;
    if (!f) return;
    this.machine.screen.draw((x, w, h) => {
      x.fillStyle = "#0b0d10";
      x.fillRect(0, 0, w, h);
      x.textAlign = "left";
      x.textBaseline = "alphabetic";
      x.fillStyle = f.on ? "#f4efe2" : "#8b8a85";
      let px = 118;
      do x.font = `600 ${px}px ${FACE}`; while (x.measureText(f.screen.big).width > w - 80 && (px -= 6) > 30);
      x.fillText(f.screen.big, 40, 168);
      x.fillStyle = "#b9b4a6";
      x.font = `500 38px ${FACE}`;
      x.fillText(f.hide && f.busy ? "" : clip(x, f.screen.line, w - 80), 40, 232);
      x.font = `500 34px ${FACE}`;
      x.fillStyle = "#e3c98d";
      x.fillText(clip(x, f.screen.foot, w - 80), 40, 346);
      if (f.busy) {
        x.fillStyle = "#2a2c30";
        x.fillRect(40, 268, w - 80, 14);
        x.fillStyle = "#e3c98d";
        x.fillRect(40, 268, (w - 80) * f.grown, 14);
      }
    });
  }

  /* ── hands ── */

  go(s: Station) {
    if (s === this.at) return;
    this.at = s;
    Object.assign(this.swing, { turn: 0, tilt: 0, zoom: 0 });
    this.shade = 90;
  }
  setInsets(i: Insets) {
    this.ins = i;
  }
  setShown(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.last = 0;
    cancelAnimationFrame(this.raf);
    if (on) this.raf = requestAnimationFrame(this.tick);
  }

  private bind() {
    const el = this.el, g = this.grab;
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(k, f as EventListener);
      this.off.push(() => el.removeEventListener(k, f as EventListener));
    };
    this.keys = wasdPan({
      el: el.parentElement ?? el,
      bounds: () => null,
      origin: () => [0, 0],
      forward: () => [0, -1],
      reduce: this.still,
      enabled: () => this.shown,
      orbit: { turn: (r) => this.nudge(r, 0, 0), zoom: (z) => this.nudge(0, 0, z), home: () => Object.assign(this.swing, { turn: 0, tilt: 0, zoom: 0 }) },
    });
    on("pointerdown", (e) => {
      Object.assign(g, { held: true, x: e.clientX, y: e.clientY, moved: 0 });
      el.setPointerCapture(e.pointerId);
    });
    on("pointermove", (e) => {
      if (!g.held) return void (e.pointerType === "mouse" && (el.style.cursor = this.hit(e.clientX, e.clientY) ? "pointer" : this.at === "check" ? "grab" : ""));
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      Object.assign(g, { x: e.clientX, y: e.clientY, moved: g.moved + Math.abs(dx) + Math.abs(dy) });
      if (g.moved > 5) this.nudge(-dx * 0.006, dy * 0.005, 0);
    });
    const up = (e: PointerEvent) => {
      if (!g.held) return;
      g.held = false;
      if (g.moved > 8 || e.type === "pointercancel") return;
      const h = this.hit(e.clientX, e.clientY);
      if (!h) return;
      this.hooks.onGo(h.go);
      if (h.pick) this.hooks.onPick(h.pick[0], h.pick[1]);
    };
    on("pointerup", up);
    on("pointercancel", up);
    on("wheel", (e) => {
      // Only the model being checked is worth leaning in on; elsewhere the wheel is the page's.
      if (this.at !== "check") return;
      e.preventDefault();
      this.nudge(0, 0, -e.deltaY * 0.0012);
    });
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(el);
    this.off.push(() => ro.disconnect());
  }

  /** The checked model turns on its plate, all the way round; anywhere else the view swings a little. */
  private nudge(turn: number, tilt: number, zoom: number) {
    const s = this.swing, check = this.at === "check";
    if (check) {
      this.spinTo -= turn * 1.4;
      this.shade = Math.max(this.shade, 40);
    } else s.turn = Math.max(-0.5, Math.min(0.5, s.turn + turn));
    s.tilt = Math.max(check ? -0.32 : -0.08, Math.min(check ? 0.75 : 0.3, s.tilt + tilt));
    s.zoom = Math.max(-0.12, Math.min(check ? 0.62 : 0.42, s.zoom + zoom * 0.5));
    s.at = this.t;
  }

  private hit(x: number, y: number): { go: Station; pick: ["spool" | "card" | "print", string] | null } | null {
    const b = this.el.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.cam);
    let o: THREE.Object3D | null = ray.intersectObjects([this.live.group, ...this.picks], true)[0]?.object ?? null;
    let pick: ["spool" | "card" | "print", string] | null = null;
    for (; o; o = o.parent) {
      pick ??= (o.userData.pick as typeof pick) ?? null;
      if (o.userData.go) return o.userData.go === this.at && !pick ? null : { go: o.userData.go as Station, pick };
    }
    return null;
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
    if (this.last && now - this.last < liteStep(this.moving())) return;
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
    this.draw();
  };
  private moving(): boolean {
    return this.grab.held || Math.abs(this.cx.v) + Math.abs(this.dist.v) + Math.abs(this.spin.v) > 0.05;
  }
  private draw() {
    if (this.shade > 0) {
      this.shade--;
      this.gl.shadowMap.needsUpdate = true;
    }
    this.gl.render(this.scene, this.cam);
  }
  /** Draws the bench `seconds` on, for tests and stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) this.step(1 / 30);
    this.shade = 1;
    this.draw();
  }

  private step(dt: number) {
    this.t += dt;
    const { still, facts: f } = this, v = VIEWS[this.at], s = this.swing;
    this.keys?.step(dt);
    if (this.at !== "check" && this.t - s.at > 7) s.turn = s.tilt = s.zoom = 0;

    // Stand back far enough that the station fills the part of the page the words leave free.
    const { top, right, bottom, left } = this.ins;
    const fw = Math.max(80, this.W - left - right), fh = Math.max(80, this.H - top - bottom);
    const half = Math.tan((FOV * Math.PI) / 360);
    const need = Math.max((v.h * this.H) / fh, (v.w * this.H) / fw) / (2 * half);
    const cx = this.cx.to(v.x, dt, still), cy = this.cy.to(v.y, dt, still), cz = this.cz.to(v.z, dt, still);
    const far = this.dist.to(need, dt, still) * (1 - this.zoomBy.to(s.zoom, dt, still));
    const yaw = this.turn.to(v.turn, dt, still) + this.turnBy.to(s.turn, dt, still), tilt = Math.min(1.35, this.tilt.to(v.tilt, dt, still) + this.tiltBy.to(s.tilt, dt, still));
    this.cam.position.set(cx + Math.sin(yaw) * Math.cos(tilt) * far, cy + Math.sin(tilt) * far, cz + Math.cos(yaw) * Math.cos(tilt) * far);
    this.cam.lookAt(cx, cy, cz);
    this.cam.setViewOffset(this.W, this.H, (right - left) / 2, (bottom - top) / 2, this.W, this.H);
    this.cam.updateMatrixWorld();
    this.scene.fog = Object.assign(this.scene.fog!, { near: far + 6, far: far + 34 });
    this.key.position.set(cx - 4.5, 13, 12.5);
    this.key.target.position.set(cx, 2.4, -0.8);

    // The checked model grows out of the plate once, then turns with the hand.
    this.table.rotation.y = this.spin.to(this.spinTo, dt, still);
    if (this.model) {
      const g = still ? 1 : Math.min(1, (this.t - this.born) / 0.7);
      this.model.scale.set(1, Math.max(0.001, 1 - Math.pow(1 - g, 3)), 1);
      if (g < 1) this.shade = 2;
    }

    // The printer: light, plate, head, and the print as far as it has come.
    const m = this.machine, busy = Boolean(f?.busy);
    const lit = this.glow.to(f?.on ? 1 : 0.16, dt, still);
    m.lamp.intensity = 21 * lit;
    m.strip.emissiveIntensity = 3.2 * lit;
    const grown = this.grown.to(busy ? Math.max(0.004, f!.grown) : 0, dt, still);
    const high = this.printH * grown;
    m.plate.position.y = this.bedY.to(busy ? NOZZLE_Y - high : PARKED_Y, dt, still);
    const cut = m.plate.position.y + high;
    this.below.constant = cut;
    this.above.constant = -cut;
    if (busy && !still) {
      const a = this.t * 1.7, r = 0.46 + 0.1 * Math.sin(this.t * 0.31);
      m.head.position.x = Math.cos(a) * r + Math.sin(this.t * 7) * 0.05;
      m.rods.position.z = Math.sin(a) * r - 0.1;
    } else {
      m.head.position.x = busy ? 0.4 : 1.02;
      m.rods.position.z = busy ? 0.1 : -1.2;
    }

    if (!still) {
      const p = this.motes.geometry.getAttribute("position") as THREE.BufferAttribute, home = this.motes.geometry.userData.home as Float32Array;
      for (let i = 0; i < p.count; i++) {
        const q = i * 1.7;
        p.setXYZ(i, home[i * 3]! + Math.sin(this.t * 0.11 + q) * 0.5, home[i * 3 + 1]! + Math.sin(this.t * 0.17 + q * 2) * 0.35, home[i * 3 + 2]! + Math.cos(this.t * 0.13 + q) * 0.3);
      }
      p.needsUpdate = true;
    }
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.keys?.dispose();
    for (const f of [...this.off, ...this.live.off]) f();
    for (const t of this.covers.values()) t.dispose();
    for (const o of this.model?.children ?? []) (o as THREE.Mesh).geometry.dispose();
    this.model?.geometry.dispose();
    for (const o of this.printed.children) (o as THREE.Mesh).geometry.dispose();
    this.kit.dispose();
    this.env.dispose();
    this.key.shadow.dispose();
    this.gl.dispose();
  }
}

/** A Z-up soup in millimetres as Y-up geometry in the scene's units, flat shaded. */
function upright(t: Float32Array): THREE.BufferGeometry {
  const p = new Float32Array(t.length);
  for (let i = 0; i < t.length; i += 3) {
    p[i] = t[i]! / 100;
    p[i + 1] = t[i + 2]! / 100;
    p[i + 2] = -t[i + 1]! / 100;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

function cover(x: CanvasRenderingContext2D, img: HTMLImageElement, l: number, t: number, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
  x.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, l, t, w, h);
}
/** With no picture, a pencilled box in its own proportions: plainly a blank, not a drawing of the thing. */
function pencil(x: CanvasRenderingContext2D, id: string, l: number, t: number, w: number, h: number, paper = "#e2d8c0", ink = "#8c7a5b") {
  let n = 7;
  for (const c of id) n = (n * 31 + c.charCodeAt(0)) >>> 0;
  const a = 40 + (n % 30), b = 34 + ((n >> 5) % 34), cx = l + w / 2, cy = t + h / 2 + b / 2;
  x.fillStyle = paper;
  x.fillRect(l, t, w, h);
  x.strokeStyle = ink;
  x.lineWidth = 3;
  x.lineJoin = "round";
  const p = (i: number, j: number, k: number): [number, number] => [cx + (i - j) * a * 0.87, cy + (i + j) * a * 0.5 - k * b * 1.4 - a * 0.25];
  for (const run of [[p(-1, 1, 0), p(1, 1, 0), p(1, -1, 0), p(1, -1, 1), p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, 0)], [p(-1, 1, 1), p(1, 1, 1), p(1, -1, 1)], [p(1, 1, 1), p(1, 1, 0)]]) {
    x.beginPath();
    run.forEach(([i, j], q) => (q ? x.lineTo(i, j) : x.moveTo(i, j)));
    x.stroke();
  }
}
function clip(x: CanvasRenderingContext2D, s: string, w: number): string {
  if (x.measureText(s).width <= w) return s;
  while (s && x.measureText(`${s}…`).width > w) s = s.slice(0, -1);
  return `${s.trimEnd()}…`;
}
function wrap(x: CanvasRenderingContext2D, s: string, w: number): string[] {
  const out = [""];
  for (const word of s.split(" ")) {
    const next = `${out[out.length - 1]} ${word}`.trim();
    if (x.measureText(next).width <= w || !out[out.length - 1]) out[out.length - 1] = next;
    else if (out.length < 2) out.push(word);
    else return [out[0]!, clip(x, `${out[1]} ${s.split(" ").slice(-1)}`, w)];
  }
  return out.map((l) => clip(x, l, w));
}
