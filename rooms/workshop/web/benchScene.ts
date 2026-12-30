import * as THREE from "three";
import { readyFirst } from "@ceo/engine/web/readyFirst.ts";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { BENCH, BESIDE_PRINTER, OFFICE_SKIN, PRINTER, RAILS, SIDE_WALL, buildOffice, finishes, greenLamp, shell, snakeLeaves, zzLeaves, type RoomKit, type Shell } from "@ceo/engine/web/home/office.ts";
import { weatherOn, type OfficeSky } from "@ceo/engine/web/home/officeSky.ts";
import type { SkyLook } from "@ceo/engine/web/home/outside.ts";
import type { OfficeWall } from "@ceo/engine/web/home/officePlan.ts";
import { leafMaker, reseed } from "@ceo/engine/web/home/leaves.ts";
import { liteStep } from "@ceo/engine/web/lite.ts";
import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import { fuse } from "@ceo/engine/web/kit3d.ts";
import { along, outlineAt } from "./outline.ts";
import { buildPrinter, canvas, FACE, Kit, NOZZLE_Y, PARKED_Y, spool, spoolParts, type PrinterModel, type SpoolParts } from "./printerModel.ts";

/**
 * The Workshop (#1366): the office where Nikita's printer really stands, the same room the plants page has
 * (@ceo/engine/web/home/office.ts). The P2S with its AMS 2 on the wood-topped bench under the windows, Smaug and Lady ZZ
 * beside it; his spools on the rails under the top; the list of what to print on the computer's two screens to the left;
 * the finished prints as pictures on the closet wall to the right. A model being checked stands on the clear front of the
 * bench, and is put away after. One unit is 100 mm, so it has its true size beside the printer. Everything on it is
 * real: no spool, card or print is made up, and an empty rail is empty. Bambu Lab doesn't send a print's shape, so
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
/** The office is drawn in metres round its own corner; here the printer's foot is the middle, and a unit is 100 mm. */
const M = 10;
const HERE = new THREE.Vector3(-PRINTER.x * M, -BENCH.top * M, -PRINTER.z * M);
const there = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).multiplyScalar(M).add(HERE);
const DESK = there(-2.08, 1.04, -0.16);
const RACK = there((RAILS.x0 + RAILS.x1) / 2, (RAILS.y[0] + RAILS.y[1]) / 2, RAILS.z);
const CLOSET = there(SIDE_WALL, 0, 0).x;
const PLATE = new THREE.Vector3(-6.7, 0, 3.9);
/** Seven spools to a rail, as they would sit. */
const PER_RAIL = 7;
/** What each station keeps in frame: its middle, how much of it, and from which side. */
const VIEWS: Record<Station, { x: number; y: number; z: number; w: number; h: number; turn: number; tilt: number }> = {
  queue: { x: DESK.x, y: DESK.y - 0.1, z: DESK.z, w: 14.6, h: 5.2, turn: 0.05, tilt: 0.05 },
  check: { x: PLATE.x, y: 1.35, z: PLATE.z, w: 4.5, h: 3.7, turn: 0.2, tilt: 0.26 },
  printer: { x: -0.7, y: 3.1, z: 0.4, w: 6.4, h: 9.3, turn: -0.26, tilt: 0.1 },
  filament: { x: RACK.x, y: RACK.y, z: RACK.z, w: 9.6, h: 5.6, turn: -0.34, tilt: 0.14 },
  prints: { x: CLOSET, y: 3.4, z: 4.7, w: 8.6, h: 5.6, turn: -0.98, tilt: 0.06 },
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

function softDot(): HTMLCanvasElement {
  const [c, x] = canvas(64, 64), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,.95)");
  g.addColorStop(0.3, "rgba(255,255,255,.28)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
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

/** The ridges a print has, one to a layer: far coarser than real ones, which nobody could see from here, and gone where they'd shimmer. */
function layered(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vLayer;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLayer = position.y * length(modelMatrix[1].xyz) * 34.0;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vLayer;")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz * cos(vLayer * 6.2832) * 0.3 * (1.0 - smoothstep(0.22, 0.5, fwidth(vLayer))));");
  };
  m.customProgramCacheKey = () => "layered";
  return m;
}

export class BenchScene {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 90);
  private readonly kit = new Kit();
  private env: THREE.Texture | null = null;
  /** Once the first picture can be drawn. */
  readonly ready: Promise<void>;
  private begun = false;
  private readonly machine: PrinterModel;
  private readonly spools: SpoolParts;
  private readonly key = new THREE.SpotLight(0xffe2be, 900, 60, 0.5, 0.95, 1.7);
  private readonly sun = new THREE.SpotLight(0xfff0da, 0, 60, 0.5, 1, 1.7);
  private readonly office = new THREE.Group();
  private readonly walls: Shell;
  private readonly weather: OfficeSky;
  private readonly screens: THREE.Mesh[];
  private readonly wind = { value: 0 };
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
  /** The layer being laid: its line, how far round the nozzle has come, and how high it was cut. */
  private readonly fresh = new THREE.Group();
  private readonly freshMat: THREE.LineBasicMaterial;
  private readonly hot: THREE.Sprite;
  private line: Float32Array = new Float32Array();
  private lineAt = -1;
  private gone = 0;
  /** The feeder's bay the print is drawing from. */
  private turning = -1;
  private readonly nib = { x: 0, z: 0 };
  /* The model being checked. */
  private readonly table = new THREE.Group();
  private readonly stand = new THREE.Group();
  private readonly out = new Ease(0.001, 5);
  private readonly spin = new Ease(0, 7);
  private spinTo = 0;
  private cage: THREE.LineSegments | null = null;
  private readonly cageMat: THREE.LineBasicMaterial;
  private readonly modelMat: THREE.MeshStandardMaterial;
  private readonly hangMat: THREE.MeshBasicMaterial;
  private model: THREE.Mesh | null = null;
  private readonly marks = new THREE.Group();
  private near: { w: number; h: number; y: number } | null = null;
  private born = -9;
  private readonly motes: THREE.Points;

  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly hooks: { onGo: (s: Station) => void; onPick: (kind: "spool" | "card" | "print", id: string) => void },
    private readonly still: boolean,
    /** His window wall, when the private plan could be read; else the set's own. */
    private readonly plan: OfficeWall | null = null,
  ) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(canvasDpr());
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.12;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.localClippingEnabled = true;
    const looks = readyFirst(this.gl, this.scene, () => (this.shade = Math.max(this.shade, 2)));
    this.scene.background = new THREE.Color(NIGHT);

    const k = this.kit;
    this.solid = layered(k.mat({ color: GOLD, roughness: 0.42, side: THREE.DoubleSide, clippingPlanes: [this.below] }));
    this.freshMat = k.keep(new THREE.LineBasicMaterial({ color: GOLD, toneMapped: false }));
    this.hot = new THREE.Sprite(k.keep(new THREE.SpriteMaterial({ map: k.tex(softDot()), color: 0xffc27a, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })));
    this.hot.scale.setScalar(0.34);
    this.wire = k.keep(new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.38, clippingPlanes: [this.above] }));
    this.cageMat = k.keep(new THREE.LineBasicMaterial({ color: GOLD, transparent: true, opacity: 0.8 }));
    this.modelMat = k.mat({ vertexColors: true, roughness: 0.5, side: THREE.DoubleSide });
    this.hangMat = k.keep(new THREE.MeshBasicMaterial({ color: 0xf0301a, transparent: true, opacity: 0.55, toneMapped: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
    this.spools = spoolParts(k);
    reseed();
    this.walls = shell(this.set3d(), finishes());
    this.weather = weatherOn([this.walls.view("courtyard")], this.walls.day);
    this.screens = this.room();
    this.machine = buildPrinter(k);
    this.scene.add(this.machine.group);
    this.pickable(this.machine.group, "printer");
    this.printed = new THREE.Group();
    this.machine.plate.add(this.printed, this.fresh);
    this.fresh.add(this.hot);
    this.standIn();
    this.checkPlate();
    this.motes = this.nanites();
    this.lamps();
    this.scene.add(this.live.group);
    this.bind();
    this.resize();
    const air = new RoomEnvironment();
    // Nothing is drawn before the reflection is there and the programs that show are built (readyFirst.ts).
    this.ready = looks.bake(air, 0.04).then(async (t) => {
      air.dispose();
      if (this.dead) return t.dispose();
      this.scene.environment = this.env = t.texture;
      await looks.first(this.cam);
      this.begun = true;
    });
    this.raf = requestAnimationFrame(this.tick);
  }

  private pickable(o: THREE.Object3D, go: Station) {
    o.userData.go = go;
    this.picks.push(o);
  }

  /* ── the place ── */

  private set3d(): RoomKit {
    const add: RoomKit["add"] = (parent, geo, mat, x = 0, y = 0, z = 0, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = shadow;
      m.receiveShadow = true;
      parent.add(m);
      return m;
    };
    const up = new THREE.Vector3(0, 1, 0);
    return {
      add,
      rod: (parent, a, b, r, mat, shadow = true) => {
        const m = add(parent, new THREE.CylinderGeometry(r, r, a.distanceTo(b), 10), mat, 0, 0, 0, shadow);
        m.position.copy(a).lerp(b, 0.5);
        m.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize());
        return m;
      },
      black: this.kit.mat({ color: 0x15161a, roughness: 0.42, metalness: 0.6 }),
    };
  }

  /** The office, with his two plants beside the printer. Returns the computer's screens. */
  private room(): THREE.Mesh[] {
    const kit = this.set3d(), o = this.office;
    const screens = buildOffice(kit, this.walls, o, { ...(this.plan ?? { left: -6.5 }), spools: false });
    greenLamp(kit, o).material = this.kit.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0.03, 0.78, 0.2), toneMapped: false }));
    const halo = new THREE.Sprite(this.kit.keep(new THREE.SpriteMaterial({ map: this.kit.tex(softDot()), color: 0x39ff7a, opacity: 0.2, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));
    halo.position.set(-0.86, 0.9, -0.29);
    halo.scale.set(0.5, 2.1, 1);
    o.add(halo);
    const leafMat = leafMaker(this.wind), soil = this.kit.mat({ color: 0x6b3f28, roughness: 1 }), stem = this.kit.mat({ color: 0x6f8f3e, roughness: 0.6 });
    const pot = (at: { x: number; z: number; scale: number }, r: number, h: number, taper: number, color: number) => {
      const g = new THREE.Group();
      g.position.set(at.x, BENCH.top, at.z);
      g.scale.setScalar(at.scale);
      o.add(g);
      const side = [[0, 0], [r * taper * 0.86, 0], [r * taper * 0.97, h * 0.05], [r * (taper * 0.55 + 0.45), h * 0.4], [r, h * 0.97], [r * 0.985, h], [r * 0.93, h], [r * 0.92, h * 0.9]].map(([x, y]) => new THREE.Vector2(x, y));
      kit.add(g, new THREE.LatheGeometry(side, 56), this.kit.mat({ color, roughness: 0.45, side: THREE.DoubleSide }));
      kit.add(g, new THREE.CircleGeometry(r * 0.925, 40), soil, 0, h * 0.9, 0).rotation.x = -Math.PI / 2;
      return g;
    };
    snakeLeaves(pot(BESIDE_PRINTER.snake, 0.092, 0.15, 0.93, 0x2b3f66), leafMat(OFFICE_SKIN.snake(), { roughness: 0.5, emissiveIntensity: 0.05 }));
    zzLeaves(kit, pot(BESIDE_PRINTER.zz, 0.112, 0.165, 0.9, 0x35373c), leafMat(OFFICE_SKIN.zz(), { roughness: 0.22, emissiveIntensity: 0.05 }), stem);
    // A wall that steps aside is joined up by itself, and so is each screen left alone.
    const sides = o.children.filter((q) => q.userData.side);
    for (const q of sides) fuse(q);
    fuse(o, [...sides, ...screens]);
    o.scale.setScalar(M);
    o.position.copy(HERE);
    this.scene.add(o);
    for (const m of screens) this.pickable(m, "queue");
    // The rails under the top, as one thing to tap.
    const reach = this.kit.keep(new THREE.BoxGeometry((RAILS.x1 - RAILS.x0) * M, 5.4, 1.6));
    const rack = new THREE.Mesh(reach, this.kit.keep(new THREE.MeshBasicMaterial({ visible: false })));
    rack.position.copy(RACK);
    this.scene.add(rack);
    this.pickable(rack, "filament");
    return screens;
  }

  /** The Desk's one sky (#1386), past these windows too. */
  setWeather(look: SkyLook) {
    this.weather.set(look);
  }

  /** By day the windows do most of it; after dark, the lamps and the green one in the corner. */
  private lamps() {
    const s = this.scene, day = this.walls.day;
    s.environmentIntensity = 0.17 + 0.2 * day;
    // Tungsten bulbs (Nikita, 2026-12-30): amber after dark, and by day only a little, so the walls stay white.
    this.key.color.set(day > 0.5 ? 0xffd9ab : 0xffbd7c);
    this.key.intensity = 720 + 330 * day;
    this.sun.color.set(day > 0.5 ? 0xfff0da : 0x8fa8e0);
    this.sun.intensity = 250 + 1300 * day;
    this.sun.position.copy(there(-1.5, 3, -2.4));
    this.sun.target.position.copy(there(-0.1, 0.6, 0.3));
    for (const l of [this.key, this.sun]) {
      l.castShadow = true;
      l.shadow.mapSize.set(2048, 2048);
      l.shadow.bias = -0.0005;
      l.shadow.normalBias = 0.03;
      l.shadow.radius = 5;
      l.shadow.camera.near = 6;
      l.shadow.camera.far = 60;
      s.add(l, l.target);
    }
    for (const [color, power, reach, x, y, z] of [
      [0xffc890, 46, 60, -1.7, 1.7, 2.2],
      [0x39ff7a, 30, 24, -0.8, 1.15, -0.12],
      // Low in front of the rails, so the colours under the top read.
      [0xffe3c2, 26, 22, -0.45, 0.62, 1.25],
    ] as const) {
      const l = new THREE.PointLight(color, power, reach, 1.7);
      l.position.copy(there(x, y, z));
      s.add(l);
    }
  }

  /** A few gold sigils adrift, over the bench and along to the computer. */
  private nanites(): THREE.Points {
    const [c, x] = canvas(64, 64);
    x.strokeStyle = "#ffe7b8";
    x.lineWidth = 4;
    x.strokeRect(20, 20, 24, 24);
    x.beginPath();
    x.moveTo(32, 4);
    x.lineTo(32, 60);
    x.stroke();
    const r = rand(91), n = 90, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) p.set([CLOSET - 0.8 - r() * 34, -1 + r() * 11, -2.6 + r() * 9], i * 3);
    const g = this.kit.keep(new THREE.BufferGeometry());
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.userData.home = p.slice();
    const pts = new THREE.Points(g, this.kit.keep(new THREE.PointsMaterial({ map: this.kit.tex(c), color: GOLD, size: 0.075, transparent: true, opacity: 0.32, depthWrite: false, blending: THREE.AdditiveBlending })));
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
    this.lineAt = -1;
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

  /** Cuts the shape where the nozzle is, when it has climbed enough to look different. */
  private layer(high: number) {
    const m = this.printed.children[0] as THREE.Mesh | undefined;
    if (!m || Math.abs(high - this.lineAt) < 0.012) return;
    this.lineAt = high;
    const cut = Math.min(high, this.printH - 0.004) / m.scale.y, p = m.geometry.getAttribute("position").array, ix = m.geometry.getIndex()?.array ?? null, l = outlineAt(p, ix, Math.max(0.003, cut));
    for (let i = 0; i < l.length; i++) l[i]! *= i % 2 ? m.scale.z : m.scale.x;
    this.line = l;
    const old = this.fresh.getObjectByName("line") as THREE.Line | undefined;
    old?.geometry.dispose();
    old?.removeFromParent();
    if (!l.length) return;
    const v = new Float32Array((l.length / 2) * 3);
    for (let i = 0; i < l.length / 2; i++) v.set([l[i * 2]!, 0.004, l[i * 2 + 1]!], i * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(v, 3));
    const o = new THREE.Line(g, this.freshMat);
    o.name = "line";
    this.fresh.add(o);
  }

  /* ── the check plate ── */

  /** Set down on the clear front of the bench while a model is checked, and put away after. */
  private checkPlate() {
    this.stand.position.copy(PLATE);
    this.stand.add(this.table);
    this.table.add(this.marks);
    this.scene.add(this.stand);
    this.pickable(this.stand, "check");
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

  /** How wide, deep and high it is, marked beside it; and how close to stand, so a cable clip isn't a speck. */
  private sizes(soup: Float32Array) {
    let w = 0, d = 0, h = 0;
    for (let i = 0; i < soup.length; i += 3) {
      w = Math.max(w, Math.abs(soup[i]!));
      d = Math.max(d, Math.abs(soup[i + 1]!));
      h = Math.max(h, soup[i + 2]!);
    }
    const mm = [w * 2, d * 2, h];
    [w, d, h] = [w / 100, d / 100, h / 100];
    const wide = Math.max(w, d) * 2, room = VIEWS.check, s = Math.min(1, Math.max(0.17, wide / 2.3, h / 2.3));
    this.near = { w: room.w * s, h: room.h * s, y: room.y * s * 0.86 };
    const gap = 0.16 * s, end = 0.05 * s, y = 0.07, x1 = w + gap, z1 = d + gap, v = [-w, y, z1, w, y, z1, -w, y, z1 - end, -w, y, z1 + end, w, y, z1 - end, w, y, z1 + end, x1, y, -d, x1, y, d, x1 - end, y, -d, x1 + end, y, -d, x1 - end, y, d, x1 + end, y, d, -w - gap, y, d, -w - gap, y + h, d, -w - gap - end, y + h, d, -w - gap + end, y + h, d];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    this.marks.add(new THREE.LineSegments(g, this.cageMat));
    for (const [n, x, up, z] of [[mm[0]!, 0, y, z1 + 0.13 * s], [mm[1]!, x1 + 0.2 * s, y, 0], [mm[2]!, -w - gap - 0.2 * s, y + h / 2, d]] as const) {
      const [c, q] = canvas(192, 80), t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      q.font = `600 50px ${FACE}`;
      q.textAlign = "center";
      q.textBaseline = "middle";
      q.lineWidth = 10;
      q.lineJoin = "round";
      q.strokeStyle = "rgba(12,11,13,.85)";
      const say = String(Math.round(n * 10) / 10);
      q.strokeText(say, 96, 42);
      q.fillStyle = "#f7e6bd";
      q.fillText(say, 96, 42);
      const o = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false }));
      o.position.set(x, up, z);
      o.scale.set(0.5 * s, 0.21 * s, 1);
      o.renderOrder = 7;
      this.marks.add(o);
    }
  }

  setModel(m: CheckedModel | null) {
    if (this.model) {
      for (const o of this.model.children) (o as THREE.Mesh).geometry.dispose();
      this.model.geometry.dispose();
      this.model.removeFromParent();
      this.model = null;
    }
    for (const o of this.marks.children) {
      if (o instanceof THREE.Sprite) {
        o.material.map?.dispose();
        o.material.dispose();
      } else (o as THREE.LineSegments).geometry.dispose();
    }
    this.marks.clear();
    this.near = null;
    this.cageMat.color.set(m && !m.fits ? 0xff6a4d : GOLD);
    this.shade = 4;
    if (!m) return;
    this.sizes(m.soup);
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
    this.freshMat.color.set(f.color).lerp(new THREE.Color(0xffffff), 0.45);
    this.wire.color.set(f.color).lerp(new THREE.Color(GOLD), 0.5);
    this.printed.visible = this.fresh.visible = f.busy;
    this.turning = f.busy ? f.trays.findIndex((t) => t.now && /^A[1-4]$/.test(t.slot)) : -1;
    this.turning = this.turning < 0 ? -1 : Number(f.trays[this.turning]!.slot[1]) - 1;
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
    // Two rails of seven under the top; the list has the rest.
    f.spools.slice(0, PER_RAIL * 2).forEach((q, i) => {
      const s = spool(this.spools, q.color, q.left), g = s.group, x0 = RAILS.x0 + 0.06, step = (RAILS.x1 - RAILS.x0 - 0.12) / (PER_RAIL - 1);
      g.position.copy(there(x0 + (i % PER_RAIL) * step, RAILS.y[Math.floor(i / PER_RAIL)]!, RAILS.z));
      g.rotation.set(0, Math.PI / 2, i * 1.1, "YXZ");
      g.userData.pick = ["spool", q.id];
      g.userData.go = "filament";
      group.add(g);
      off.push(s.dispose);
    });
    this.board(f, off);
    this.wall(f, group, off);
    old.group.removeFromParent();
    for (const d of old.off) d();
    this.shade = 4;
  }

  /** What to print, on the computer's two screens: ideas and models on the left, sliced and printed on the right. */
  private board(f: BenchFacts, off: (() => void)[]) {
    const W = 1320, H = 740;
    this.screens.forEach((mesh, side) => {
      const [c, x] = canvas(W, H), tex = new THREE.CanvasTexture(c), spots: { x: number; y: number; w: number; h: number; id: string }[] = [];
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const seen = new Map<string, HTMLImageElement>();
      const draw = () => {
        spots.length = 0;
        const s = x.createLinearGradient(0, 0, W, H);
        s.addColorStop(0, "#14161d");
        s.addColorStop(1, "#1b1712");
        x.fillStyle = s;
        x.fillRect(0, 0, W, H);
        x.textBaseline = "alphabetic";
        [0, 1].forEach((n) => {
          const stage = side * 2 + n, l = 36 + n * 636, cards = f.cards.filter((q) => q.stage === stage);
          x.fillStyle = "#e3c98d";
          x.font = `600 44px ${FACE}`;
          x.fillText(["Idea", "Model", "Sliced", "Printed"][stage]!, l, 74);
          if (cards.length) {
            const wide = x.measureText(["Idea", "Model", "Sliced", "Printed"][stage]!).width;
            x.fillStyle = "#9a9181";
            x.font = `500 34px ${FACE}`;
            x.fillText(String(cards.length), l + wide + 18, 74);
          }
          x.fillStyle = "rgba(227,201,141,.35)";
          x.fillRect(l, 98, 612, 2);
          cards.slice(0, 4).forEach((card, i) => {
            const t = 118 + i * 152, img = seen.get(card.id);
            x.fillStyle = "#262932";
            x.beginPath();
            x.roundRect(l, t, 612, 138, 10);
            x.fill();
            x.save();
            x.beginPath();
            x.roundRect(l + 10, t + 10, 150, 118, 6);
            x.clip();
            if (img && !f.hide) cover(x, img, l + 10, t + 10, 150, 118);
            else pencil(x, card.id, l + 10, t + 10, 150, 118, "#1a1c22", "#b89d68");
            x.restore();
            x.fillStyle = "#f4efe2";
            x.font = `600 38px ${FACE}`;
            const lines = wrap(x, f.hide ? "Hidden" : card.title, 420);
            lines.forEach((q, k) => x.fillText(q, l + 182, t + (lines.length > 1 ? 60 : 82) + k * 46));
            spots.push({ x: l / W, y: t / H, w: 612 / W, h: 138 / H, id: card.id });
          });
        });
        tex.needsUpdate = true;
      };
      draw();
      void document.fonts?.ready.then(() => !this.dead && draw());
      for (const card of f.cards) {
        if (!card.picture || Math.floor(card.stage / 2) !== side) continue;
        const img = new Image();
        img.onload = () => !this.dead && (seen.set(card.id, img), draw());
        img.src = card.picture;
      }
      (mesh.material as THREE.Material).dispose();
      mesh.material = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0xe6e6e6 });
      mesh.userData.spots = spots;
      off.push(() => tex.dispose());
    });
  }

  /** The finished prints: a framed picture each on the closet wall, the filament's colours along its foot. */
  private wall(f: BenchFacts, group: THREE.Group, off: (() => void)[]) {
    const r = rand(71);
    f.prints.slice(0, 8).forEach((p, i) => {
      const g = new THREE.Group();
      g.position.set(CLOSET - 0.04, i < 4 ? 4.75 : 2.7, 2.9 + (i % 4) * 1.62);
      g.rotation.set(0, -Math.PI / 2, (r() - 0.5) * 0.05, "YXZ");
      const paper = new THREE.BoxGeometry(1.42, 1.72, 0.06), pm = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.5 });
      const sheet = new THREE.Mesh(paper, pm);
      const [c, x] = canvas(256, 24), cols = p.colors.length ? p.colors : ["#8a8f98"];
      cols.forEach((q, n) => {
        x.fillStyle = q;
        x.fillRect((n / cols.length) * 256, 0, 256 / cols.length + 1, 24);
      });
      const ct = new THREE.CanvasTexture(c);
      ct.colorSpace = THREE.SRGBColorSpace;
      const sg = new THREE.PlaneGeometry(1.26, 0.12), cm = new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6 });
      const strip = new THREE.Mesh(sg, cm);
      strip.position.set(0, -0.69, 0.034);
      const face = new THREE.PlaneGeometry(1.26, 1.26), [bc, bx] = canvas(256, 256);
      pencil(bx, p.id, 0, 0, 256, 256, "#e8e2d4", "#8c7a5b");
      const blank = new THREE.CanvasTexture(bc);
      blank.colorSpace = THREE.SRGBColorSpace;
      const fm = new THREE.MeshStandardMaterial({ map: blank, roughness: 0.6, color: p.failed ? 0x8d6a62 : 0xffffff });
      const front = new THREE.Mesh(face, fm);
      front.position.set(0, 0.13, 0.034);
      if (p.cover && !f.hide) this.picture(p.cover, (t) => { fm.map = t; fm.needsUpdate = true; });
      sheet.castShadow = true;
      for (const m of [sheet, strip, front]) m.receiveShadow = true;
      g.add(sheet, strip, front);
      g.userData.pick = ["print", p.id];
      g.userData.go = "prints";
      group.add(g);
      off.push(() => { for (const d of [paper, pm, sg, cm, ct, face, fm, blank]) d.dispose(); });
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
    const first = ray.intersectObjects([this.live.group, ...this.picks.filter((p) => p !== this.stand || this.stand.visible)], true)[0];
    let o: THREE.Object3D | null = first?.object ?? null;
    let pick: ["spool" | "card" | "print", string] | null = null;
    // A card on the computer's screen, by where on it the tap landed.
    const spots = o?.userData.spots as { x: number; y: number; w: number; h: number; id: string }[] | undefined, uv = first?.uv;
    const card = uv && spots?.find((q) => uv.x >= q.x && uv.x <= q.x + q.w && 1 - uv.y >= q.y && 1 - uv.y <= q.y + q.h);
    if (card) pick = ["card", card.id];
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
    if (!this.begun) return;
    // With only leaves and dust adrift, half the frames look the same as all of them.
    const idle = !this.moving() && this.t - this.swing.at > 1.5;
    if (this.last && now - this.last < Math.max(liteStep(this.moving()), idle ? 30 : 0)) return;
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    // A machine that can't keep up gets fewer pixels, not fewer frames.
    this.slow = raw > (idle ? 1 / 20 : 1 / 32) ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.gl.getPixelRatio() > 1) {
      this.gl.setPixelRatio(Math.max(1, this.gl.getPixelRatio() - 0.5));
      this.resize();
      this.slow = 0;
    }
    this.step(Math.min(raw, 0.1));
    this.draw();
  };
  private moving(): boolean {
    return this.grab.held || this.shade > 1 || Math.abs(this.cx.v) + Math.abs(this.cy.v) + Math.abs(this.dist.v) + Math.abs(this.spin.v) > 0.05;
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
    const { still, facts: f } = this, v = this.at === "check" && this.near ? { ...VIEWS.check, ...this.near } : VIEWS[this.at], s = this.swing;
    this.keys?.step(dt);
    if (this.at !== "check" && this.t - s.at > 7) s.turn = s.tilt = s.zoom = 0;

    // Stand back far enough that the station fills the part of the page the words leave free.
    const { top, right, bottom, left } = this.ins;
    const fw = Math.max(80, this.W - left - right), fh = Math.max(80, this.H - top - bottom);
    const half = Math.tan((FOV * Math.PI) / 360);
    const need = Math.max((v.h * this.H) / fh, (v.w * this.H) / fw) / (2 * half);
    // With room to spare, the printer's view takes in more of the bench, Smaug and all.
    const cx = this.cx.to(v.x - (this.at === "printer" && fw > fh * 1.15 ? 2 : 0), dt, still), cy = this.cy.to(v.y, dt, still), cz = this.cz.to(v.z, dt, still);
    const far = this.dist.to(need, dt, still) * (1 - this.zoomBy.to(s.zoom, dt, still));
    const yaw = this.turn.to(v.turn, dt, still) + this.turnBy.to(s.turn, dt, still), tilt = Math.min(1.35, this.tilt.to(v.tilt, dt, still) + this.tiltBy.to(s.tilt, dt, still));
    this.cam.position.set(cx + Math.sin(yaw) * Math.cos(tilt) * far, cy + Math.sin(tilt) * far, cz + Math.cos(yaw) * Math.cos(tilt) * far);
    this.cam.lookAt(cx, cy, cz);
    this.cam.setViewOffset(this.W, this.H, (right - left) / 2, (bottom - top) / 2, this.W, this.H);
    this.cam.updateMatrixWorld();
    this.weather.step(dt, this.t, still);
    // A dull sky takes most of the sun's patch off the wall, and a storm dims the room with it.
    this.sun.intensity = 120 + 130 * this.weather.sun + 1300 * this.walls.day * (0.08 + 0.92 * this.weather.sun);
    this.key.intensity = 720 + 330 * this.walls.day * (0.2 + 0.8 * this.weather.sun) - 220 * this.weather.gloom;
    this.scene.environmentIntensity = (0.17 + 0.2 * this.walls.day) * (1 - 0.45 * this.weather.gloom);
    this.walls.step((this.cam.position.x - HERE.x) / M);
    const kx = Math.min(cx, -1);
    this.key.position.set(kx - 9.5, 17, 18);
    this.key.target.position.set(kx, 0.5, 0.8);
    if (!still) this.wind.value = this.t;

    const shown = this.at === "check" || this.model !== null, size = this.out.to(shown ? 1 : 0.001, dt, still);
    this.stand.scale.setScalar(size);
    this.stand.visible = size > 0.02;
    // Drawn over everything, so only where it is being looked at.
    this.hangMat.visible = this.marks.visible = this.at === "check";
    if (Math.abs(size - (shown ? 1 : 0.001)) > 0.01) this.shade = Math.max(this.shade, 2);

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
      this.layer(high);
      this.gone += dt * 0.9;
      along(this.line, this.gone, this.nib);
      // The belts take up a jump from one loop to the next.
      const q = 1 - Math.exp(-dt * 16);
      m.head.position.x += (this.nib.x - m.head.position.x) * q;
      m.rods.position.z += (this.nib.z - 0.1 - m.rods.position.z) * q;
      m.bays[this.turning]?.rotateZ(-dt * 0.22);
      this.fresh.position.y = high;
      this.hot.position.set(m.head.position.x, 0.02, m.rods.position.z + 0.1);
      this.hot.material.opacity = 0.62 + 0.14 * Math.sin(this.t * 9);
    } else {
      this.fresh.visible = false;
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
    this.setModel(null);
    for (const o of this.fresh.children) if (o instanceof THREE.Line) o.geometry.dispose();
    for (const o of this.printed.children) (o as THREE.Mesh).geometry.dispose();
    this.office.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const q of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
        for (const t of [(q as THREE.MeshStandardMaterial).map, (q as THREE.MeshStandardMaterial).bumpMap]) t?.dispose();
        q.dispose();
      }
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    this.kit.dispose();
    this.env?.dispose();
    this.key.shadow.dispose();
    this.sun.shadow.dispose();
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
  const k = Math.min(w, h) / 270, a = (40 + (n % 30)) * k, b = (34 + ((n >> 5) % 34)) * k, cx = l + w / 2, cy = t + h / 2 + b / 2;
  x.fillStyle = paper;
  x.fillRect(l, t, w, h);
  x.strokeStyle = ink;
  x.lineWidth = 3;
  x.lineJoin = "round";
  const p = (i: number, j: number, up: number): [number, number] => [cx + (i - j) * a * 0.87, cy + (i + j) * a * 0.5 - up * b * 1.4 - a * 0.25];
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
