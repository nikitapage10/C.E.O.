import * as THREE from "three";
import { readyFirst } from "./readyFirst.ts";
import { liteStep } from "@ceo/engine/web/lite.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";
import { registerShotRender } from "@ceo/engine/web/screenshot.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import { roomLight } from "./finish.ts";
import { Flock } from "./islandBirds.ts";
import { Die, throwD20 } from "./islandDie.ts";
import { traveller } from "./islandPieces.ts";
import { islandRoom, IN, RIM, shadeMaterial, STOOL_TOPS } from "./islandRoom.ts";
import { ISLAND_IN, PICTURE_LONG } from "./islandSize.ts";
import { keepSpots, readSpots, STAND } from "./islandStand.ts";
import { feetMoved, slideView } from "./islandView.ts";
import { screenToIsland, turned, type Fit } from "./table/fit.ts";
import { sceneOf } from "./table/scenes.ts";
import { Table } from "./table/table.ts";
import { chart, RING, tableMaterial, Waves, type Chart } from "./tideTable.ts";

/**
 * The Island page's table (#1367): the kitchen island at its real size, in the dark, with the Tide's chart on it, touched the way the real
 * one will be. A finger rings the water, a sweep of the hand turns the birds, a piece is picked up and set down, and the
 * fog lifts round it. A mouse stands in for a hand held over the table; every finger on a touch screen counts.
 *
 * World units are table depths: the picture is `long` by 1, its middle at the origin, y up. On an upright phone the table
 * is seen from its end. In the light version and under reduced motion it draws only while something it was asked to do
 * is still moving.
 */

export interface IslandOpts {
  still: boolean;
  onLost?: () => void;
  /** A piece being moved: how many feet it has come, and where it is on the page. Null once it has been set down a moment. */
  onMove?: (m: { feet: number; x: number; y: number } | null) => void;
  /** The die has stopped on a number, and where that is on the page; null when it is taken away. */
  onRoll?: (m: { n: number; x: number; y: number } | null) => void;
}

const TALL = 0.16, BIRDS = 26;
/** Drops a second, over the whole table. */
const RAIN = 16;
/** How high a drop is first seen, how long it falls, and how many can be in the air. */
const FALL = { high: 0.75, time: 0.28, most: 12 };
const FOV = 30;
/** A scene laid square on its whole canvas. */
const FLAT: Fit = [[0, 1], [1, 1], [1, 0], [0, 0]];

interface Piece {
  mesh: THREE.Mesh;
  shade: THREE.Mesh;
  u: number;
  v: number;
  /** How far it is off the table, eased. */
  up: number;
  held: number | null;
  /** Where it was picked up. */
  from: { u: number; v: number };
}

export class IslandScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  private map: Chart;
  private mat: ReturnType<typeof tableMaterial>;
  private picture = new THREE.Mesh(new THREE.PlaneGeometry(PICTURE_LONG, 1));
  /** The other scenes (table/): drawn on a canvas of their own, made on the first one picked, and laid on the counter. */
  private other: { table: Table; map: THREE.CanvasTexture; mat: THREE.MeshBasicMaterial } | null = null;
  private scenic = "tide";
  /** The scene lies turned half way round. */
  private about = false;
  private waves: Waves;
  private flock: Flock;
  private wings: THREE.InstancedMesh;
  private pieces: Piece[] = [];
  private hands = new Map<number, { x: number; y: number; down: boolean }>();
  private raf = 0;
  private last = 0;
  private t = 3;
  private fog = 0;
  private fogTo = 0;
  private dirty = true;
  private shown = true;
  private gone = false;
  private birdsOn = true;
  private raining = false;
  private owed = 0;
  private drops: { u: number; v: number; left: number; force: number }[] = [];
  private streaks: THREE.InstancedMesh;
  private die: Die;
  private landed = false;
  /** The picture opening, 0 to 1, as when the projector comes on. */
  private open = 0;
  /** The piece last moved, and what is left of its line. */
  private moved: Piece | null = null;
  private trail = 0;
  /** A pointer looking round, from the floor. */
  /** Fingers on the glass that hold no piece, and how far apart the first two were when last measured: a pinch. */
  private fingers = new Map<number, { x: number; y: number }>();
  private pinch = { gap: 0, on: false };
  private look: { id: number; x: number; y: number } | null = null;
  private swing = { turn: 0, lift: 0, near: 1, x: 0, z: 0 };
  private keys: WasdPan;
  private guard: { frame: (now: number) => void };
  private off: (() => void)[] = [];
  /** The first look is ready to be drawn (readyFirst.ts). */
  private begun = false;
  private o = new THREE.Object3D();

  constructor(private el: HTMLCanvasElement, private opts: IslandOpts) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" }));
    r.setPixelRatio(sceneDpr(2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.setClearColor(0x050609, 1);
    this.guard = dprGuard((d) => {
      r.setPixelRatio(d);
      this.dirty = true;
    }, 2);
    const small = Math.min(window.innerWidth, window.innerHeight) < 600;
    this.map = chart(r, PICTURE_LONG, small ? 640 : 1024);
    this.waves = new Waves(Math.round(88 * PICTURE_LONG), 88);
    this.mat = tableMaterial(this.map.texture, PICTURE_LONG, this.waves);
    this.mat.uniforms.dim.value = 1.35;
    this.flock = new Flock(BIRDS, PICTURE_LONG);
    this.room();
    this.wings = this.birds();
    this.stand();
    this.streaks = this.rain();
    this.die = new Die(PICTURE_LONG, shadeMaterial());
    this.scene.add(this.die.group);
    if (opts.still) this.open = 1;
    if (opts.still) for (let i = 0; i < 90; i++) this.flock.step(1 / 30, [], i / 30);
    this.keys = wasdPan({
      el: el.parentElement ?? el,
      bounds: () => null,
      origin: () => [0, 0],
      forward: () => [0, -1],
      reduce: opts.still,
      enabled: () => this.shown,
      orbit: {
        turn: (k) => this.nudge(() => (this.swing.turn = Math.max(-0.5, Math.min(0.5, this.swing.turn + k)))),
        zoom: (k) => this.zoom(k),
        home: () => this.nudge(() => (this.swing = { turn: 0, lift: 0, near: 1, x: 0, z: 0 })),
      },
    });
    this.bind();
    const ro = new ResizeObserver(() => this.size());
    ro.observe(el);
    this.off.push(() => ro.disconnect(), registerShotRender(el, () => this.draw()));
    this.size();
    const looks = readyFirst(this.renderer, this.scene, () => {
      this.dirty = true;
      this.run();
    });
    void looks.first(this.camera).then(() => {
      this.begun = true;
      this.run();
    });
  }

  /** The room in the dark: the real island and its stools (islandRoom.ts), and the picture lying on it. */
  private room() {
    const { scene } = this;
    const env = roomLight(this.renderer);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.3;
    const { picture } = this;
    picture.material = this.mat;
    picture.rotation.x = -Math.PI / 2;
    picture.position.y = 0.0015;
    picture.renderOrder = 1;
    scene.add(islandRoom(), picture);
    // The kitchen's few warm lights overhead, and the light the picture throws back up at what stands on it.
    const lamp = new THREE.DirectionalLight(0xffe6c8, 1.5);
    lamp.position.set(-1.6, 2.6, -1.6);
    const cool = new THREE.DirectionalLight(0xe6ecf8, 1.7);
    cool.position.set(2.4, 3, 2.2);
    scene.add(lamp, cool, new THREE.HemisphereLight(0x565b66, 0xd6dce8, 0.9));
    this.off.push(() => env.dispose());
  }

  private birds() {
    const g = new THREE.BufferGeometry();
    // Seen from above, flying along +x: a slim body and two swept wings.
    g.setAttribute("position", new THREE.Float32BufferAttribute([
      0.5, 0, 0, -0.32, 0, 0.07, -0.32, 0, -0.07,
      0.24, 0, 0, -0.1, 0, 0, -0.02, 0, 0.45, 0.24, 0, 0, -0.02, 0, 0.45, 0.1, 0, 0.42, -0.02, 0, 0.45, -0.3, 0, 0.95, 0.1, 0, 0.42,
      0.24, 0, 0, -0.02, 0, -0.45, -0.1, 0, 0, 0.24, 0, 0, 0.1, 0, -0.42, -0.02, 0, -0.45, -0.02, 0, -0.45, 0.1, 0, -0.42, -0.3, 0, -0.95,
    ], 3));
    const m = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xf1f5ff, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false }), BIRDS);
    m.frustumCulled = false;
    m.renderOrder = 3;
    this.scene.add(m);
    return m;
  }

  /** Falling drops: thin upright streaks, brightest at the foot, always turned to the camera. */
  private rain() {
    const g = new THREE.PlaneGeometry(0.005, 0.12).translate(0, 0.05, 0);
    const mat = new THREE.ShaderMaterial({
      vertexShader: "varying float k; void main(){ k = uv.y; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }",
      fragmentShader: "varying float k; void main(){ gl_FragColor = vec4(vec3(.8, .87, 1.) * .75 * pow(1. - k, 1.6), 1.); }",
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const m = new THREE.InstancedMesh(g, mat, FALL.most);
    m.frustumCulled = false;
    m.renderOrder = 4;
    m.count = 0;
    this.scene.add(m);
    return m;
  }

  /** The pieces, painted, each with the soft dark it stands in. */
  private stand() {
    const grey = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.1, envMapIntensity: 1.6 });
    const soft = shadeMaterial();
    const flat = new THREE.PlaneGeometry(0.15, 0.15);
    const spots = readSpots();
    for (const [i, { kind }] of STAND.entries()) {
      const p = { kind, ...spots[i]! };
      const mesh = new THREE.Mesh(traveller(p.kind, TALL), grey), shade = new THREE.Mesh(flat, soft);
      mesh.rotation.y = p.face;
      shade.rotation.x = -Math.PI / 2;
      shade.renderOrder = 2;
      this.scene.add(shade, mesh);
      this.pieces.push({ mesh, shade, u: p.u, v: p.v, up: 0, held: null, from: { u: p.u, v: p.v } });
      this.waves.seen(p.u, p.v, 26);
    }
  }

  /* ── what the page asks ── */

  setFog(on: boolean) {
    this.fogTo = on ? 1 : 0;
    if (this.opts.still) this.fog = this.fogTo;
    this.wake();
  }

  /** A finger on a scene other than the chart. */
  private tap(h: { x: number; y: number }, force: number) {
    this.other?.table.touch(this.about ? PICTURE_LONG - h.x : h.x, this.about ? 1 - h.y : h.y, force);
  }

  /** Whether the pieces and the die are out: the Tide's chart and the battle map are for playing on. */
  private get playing() {
    return this.scenic === "tide" || this.scenic === "battle";
  }

  /** Lays one of the island's scenes on the counter; the Tide's chart is this page's own. */
  setScene(key: string) {
    const scene = sceneOf(key);
    if (!scene || key === this.scenic) return;
    this.scenic = key;
    if (key !== "tide") {
      if (!this.other) {
        const c = document.createElement("canvas"), tall = Math.min(window.innerWidth, window.innerHeight) < 600 ? 720 : 1000;
        c.width = Math.round(tall * PICTURE_LONG);
        c.height = tall;
        const table = new Table(c, { aspect: PICTURE_LONG, inch: 1 / (ISLAND_IN.deep - ISLAND_IN.rim * 2), still: this.opts.still });
        const map = new THREE.CanvasTexture(c);
        map.colorSpace = THREE.SRGBColorSpace;
        map.anisotropy = 8;
        this.other = { table, map, mat: new THREE.MeshBasicMaterial({ map, toneMapped: false }) };
      }
      // The places are laid where the stools are, which is this camera's far side.
      this.about = key === "dinner";
      this.other.table.fit = screenToIsland(this.about ? turned(turned(FLAT)) : FLAT);
      this.other.table.show(scene);
      this.other.table.frame(0);
      this.other.map.needsUpdate = true;
    }
    this.picture.material = key === "tide" ? this.mat : this.other!.mat;
    if (!this.playing) {
      this.landed = false;
      this.die.clear();
      this.opts.onRoll?.(null);
      this.trail = 0;
    }
    for (const p of this.pieces) p.mesh.visible = p.shade.visible = this.playing;
    this.wake();
  }

  setBirds(on: boolean) {
    this.birdsOn = on;
    this.wake();
  }

  setRain(on: boolean) {
    this.raining = on;
    this.wake();
  }

  /** A piece stepped along by the keyboard: `right` and `up` as whoever looks sees the table, five feet a step. */
  walk(i: number, right: number, up: number) {
    const p = this.pieces[i], L = PICTURE_LONG;
    if (!p) return;
    // On an upright phone the table is seen from its end.
    const [du, dv] = this.aspect < 0.95 ? [up, -right] : [right, up], inch = 1 / (ISLAND_IN.deep - ISLAND_IN.rim * 2);
    if (this.moved !== p || this.trail <= 0) p.from = { u: p.u, v: p.v };
    this.moved = p;
    this.trail = 1;
    this.put(p, Math.max(0.03, Math.min(0.97, p.u + (du * inch) / L)), Math.max(0.06, Math.min(0.94, p.v + dv * inch)));
    this.keep();
    this.wake();
  }

  private keep() {
    keepSpots(this.pieces.map((p) => ({ u: p.u, v: p.v, face: p.mesh.rotation.y })));
  }

  private put(p: Piece, u: number, v: number) {
    const L = PICTURE_LONG, go = Math.hypot((u - p.u) * L, v - p.v);
    if (go <= 0.004) return;
    p.mesh.rotation.y = Math.atan2(-(u - p.u) * L, v - p.v);
    this.waves.press(u, v, Math.min(0.5, go * 6), 3);
    this.waves.seen(u, v, 26);
    Object.assign(p, { u, v });
  }

  /** The d20, thrown in from the side nearest whoever looks, to a clear spot. */
  roll() {
    const L = PICTURE_LONG, near = this.aspect < 0.95;
    let to = { x: L / 2, y: 0.5 }, best = -1;
    for (let i = 0; i < 24; i++) {
      const at = { x: L * (0.2 + Math.random() * 0.6), y: 0.22 + Math.random() * 0.5 };
      const room = Math.min(...this.pieces.map((p) => Math.hypot(p.u * L - at.x, p.v - at.y)));
      if (room > best) [to, best] = [at, room];
      if (best > 0.3) break;
    }
    const from = near ? { x: -0.12, y: to.y + (Math.random() - 0.5) * 0.5 } : { x: to.x + (Math.random() < 0.5 ? -0.9 : 0.9), y: -0.12 };
    const away = this.camera.position.clone().setY(0).normalize().negate();
    this.landed = false;
    this.opts.onRoll?.(null);
    this.die.roll(throwD20(), from, to, away, this.opts.still);
    if (this.opts.still) this.settle();
    this.wake();
  }

  /** The die has stopped. A 20 sends a great ring over the whole table, and the birds with it. */
  private settle() {
    const { die } = this;
    this.landed = true;
    this.waves.press(die.x / PICTURE_LONG, die.y, die.n === 20 ? 3 : 0.35, die.n === 20 ? 9 : 4);
    if (die.n === 20) this.flock.step(0.2, [{ x: die.x, y: die.y }], this.t);
  }

  private get aspect() {
    return this.el.clientWidth / Math.max(1, this.el.clientHeight);
  }

  /** The pieces back where they started, and the fog closed again where they had been. */
  reset() {
    this.waves.forget();
    this.pieces.forEach((p, i) => {
      p.mesh.rotation.y = STAND[i]!.face;
      Object.assign(p, { u: STAND[i]!.u, v: STAND[i]!.v, held: null });
      this.waves.press(p.u, p.v, 0.3, 4);
      this.waves.seen(p.u, p.v, 26);
    });
    keepSpots(null);
    this.trail = 0;
    this.landed = false;
    this.die.clear();
    this.opts.onRoll?.(null);
    this.swing = { turn: 0, lift: 0, near: 1, x: 0, z: 0 };
    this.aim();
    this.wake();
  }

  setShown(on: boolean) {
    this.shown = on;
    if (on) this.wake();
  }

  private zoom(k: number) {
    const { swing } = this;
    swing.near = Math.max(0.4, Math.min(1.15, swing.near * Math.exp(k)));
    this.slide(0, 0);
  }

  /** Where the camera looks, moved over the table: only as far as coming closer has left out of the frame. */
  private slide(x: number, z: number) {
    const { swing } = this, room = Math.max(0, 1 - swing.near) * 0.85;
    swing.x = Math.max(-room * PICTURE_LONG, Math.min(room * PICTURE_LONG, swing.x + x));
    swing.z = Math.max(-room, Math.min(room, swing.z + z));
    this.nudge(() => undefined);
  }

  private nudge(f: () => void) {
    f();
    this.aim();
    this.wake();
  }

  private wake() {
    this.dirty = true;
    this.run();
  }

  /* ── hands ── */

  private bind() {
    const { el } = this, ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), at = new THREE.Vector3();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), L = PICTURE_LONG;
    const aim = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
      ray.setFromCamera(ndc, this.camera);
    };
    /** Where a pointer is on the table, in table depths from its lower left corner; null off it. */
    const table = (): { x: number; y: number } | null => {
      if (!ray.ray.intersectPlane(plane, at)) return null;
      const x = at.x + L / 2, y = 0.5 - at.z;
      return x < -0.04 || x > L + 0.04 || y < -0.04 || y > 1.04 ? null : { x: Math.max(0, Math.min(L, x)), y: Math.max(0, Math.min(1, y)) };
    };
    /** Closer or further, with the spot that was under `was` now under `now`. */
    const zoomAt = (k: number, was: { clientX: number; clientY: number }, now = was) => {
      const spot = (e: { clientX: number; clientY: number }) => {
        aim(e);
        const g = ray.ray.intersectPlane(plane, at);
        return g ? { x: g.x, z: g.z } : null;
      };
      const a = spot(was);
      this.zoom(k);
      const b = spot(now);
      if (a && b) this.slide(a.x - b.x, a.z - b.z);
    };
    const mid = new THREE.Vector3();
    const under = () => {
      let best: Piece | null = null, near = 0.1;
      for (const p of this.playing ? this.pieces : []) {
        if (p.held !== null) continue;
        const d = ray.ray.distanceToPoint(mid.copy(p.mesh.position).setY(TALL / 2));
        if (d < near) [best, near] = [p, d];
      }
      return best;
    };
    const on = (k: "pointerdown" | "pointermove" | "pointerup" | "pointercancel" | "pointerleave", f: (e: PointerEvent) => void) => {
      el.addEventListener(k, f);
      this.off.push(() => el.removeEventListener(k, f));
    };
    const between = () => {
      const [a, b] = [...this.fingers.values()];
      return { clientX: (a!.x + b!.x) / 2, clientY: (a!.y + b!.y) / 2 };
    };
    const apart = () => {
      const [a, b] = [...this.fingers.values()];
      return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    on("pointerdown", (e) => {
      aim(e);
      const p = under(), h = table();
      if (!p && e.pointerType === "touch") {
        this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.pinch = { gap: apart(), on: false };
      }
      el.setPointerCapture?.(e.pointerId);
      if (!p && !h) {
        this.look ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
        el.style.cursor = "move";
        return;
      }
      if (p) {
        p.held = e.pointerId;
        p.from = { u: p.u, v: p.v };
        this.moved = p;
        this.trail = 1;
      } else if (h && this.scenic !== "tide") this.tap(h, 1);
      else if (h) this.waves.press(h.x / L, h.y, 1.1, 3);
      if (h) this.hands.set(e.pointerId, { ...h, down: true });
      this.wake();
    });
    on("pointermove", (e) => {
      const f = this.fingers.get(e.pointerId);
      const was2 = f && this.fingers.size === 2 ? between() : null;
      if (f) Object.assign(f, { x: e.clientX, y: e.clientY });
      if (was2) {
        // Two fingers may each draw on the water; it is a pinch once the gap between them has clearly changed.
        const gap = apart(), { pinch } = this;
        if (!pinch.on && Math.abs(gap - pinch.gap) > 28) {
          pinch.on = true;
          pinch.gap = gap;
          this.look = null;
        }
        if (pinch.on) {
          zoomAt(Math.log(pinch.gap / Math.max(1, gap)), was2, between());
          pinch.gap = Math.max(1, gap);
          return;
        }
      }
      const k = this.look;
      if (k?.id === e.pointerId) {
        const dx = e.clientX - k.x, dy = e.clientY - k.y;
        Object.assign(k, { x: e.clientX, y: e.clientY });
        this.nudge(() => {
          this.swing.turn = Math.max(-0.7, Math.min(0.7, this.swing.turn - dx * 0.004));
          this.swing.lift = Math.max(-0.5, Math.min(0.5, this.swing.lift - dy * 0.003));
        });
        return;
      }
      aim(e);
      const h = table(), was = this.hands.get(e.pointerId), p = this.pieces.find((q) => q.held === e.pointerId);
      if (!h) {
        if (!p) {
          this.hands.delete(e.pointerId);
          el.style.cursor = "move";
        }
        return;
      }
      const down = !!was?.down;
      if (p) {
        this.put(p, Math.max(0.03, Math.min(0.97, h.x / L)), Math.max(0.06, Math.min(0.94, h.y)));
      } else if (down && was && this.scenic !== "tide") {
        if (Math.hypot(h.x - was.x, h.y - was.y) < 0.05) return;
        this.tap(h, 0.5);
      } else if (down && was) {
        // The finger's whole path, so a quick stroke leaves a wake and not a row of dots.
        const go = Math.hypot(h.x - was.x, h.y - was.y), n = Math.min(24, Math.ceil(go / 0.02));
        for (let i = 1; i <= n; i++) this.waves.press((was.x + ((h.x - was.x) * i) / n) / L, was.y + ((h.y - was.y) * i) / n, Math.min(0.32, 0.08 + go), 2.4);
      }
      el.style.cursor = p ? "grabbing" : under() ? "grab" : "crosshair";
      if (e.pointerType === "mouse" || down) this.hands.set(e.pointerId, { ...h, down });
      if (p || down || !this.opts.still) this.wake();
    });
    const end = (e: PointerEvent) => {
      if (this.fingers.delete(e.pointerId)) this.pinch = { gap: apart(), on: false };
      if (this.look?.id === e.pointerId) this.look = null;
      const p = this.pieces.find((q) => q.held === e.pointerId);
      if (p) {
        p.held = null;
        this.keep();
        this.waves.press(p.u, p.v, 0.7, 4);
      }
      const h = this.hands.get(e.pointerId);
      if (h && e.pointerType === "mouse" && e.type === "pointerup") h.down = false;
      else this.hands.delete(e.pointerId);
      this.wake();
    };
    for (const k of ["pointerup", "pointercancel", "pointerleave"] as const) on(k, end);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomAt(Math.max(-0.2, Math.min(0.2, e.deltaY * 0.0012)), e);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    this.off.push(() => el.removeEventListener("wheel", wheel));
    const lost = (e: Event) => {
      e.preventDefault();
      this.opts.onLost?.();
    };
    el.addEventListener("webglcontextlost", lost);
    this.off.push(() => el.removeEventListener("webglcontextlost", lost));
  }

  /* ── the camera ── */

  private size() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.aim();
    this.wake();
  }

  /** The whole countertop in the frame: from the cabinets' side with the stools beyond it, or from its end on an upright screen, the stools on the left. */
  private aim() {
    const L = PICTURE_LONG, c = this.camera, aspect = this.aspect, upright = aspect < 0.95;
    const turn = (upright ? -Math.PI / 2 : -0.16) + this.swing.turn, tilt = (upright ? 0.5 : 0.6) + this.swing.lift;
    const dir = new THREE.Vector3(Math.sin(turn) * Math.sin(tilt), Math.cos(tilt), Math.cos(turn) * Math.sin(tilt));
    const X = L / 2 + RIM, Z = 0.5 + RIM, foot = (-ISLAND_IN.high * IN) * (upright ? 0.2 : 0.45), p = new THREE.Vector3();
    // Room above for the words, below for the buttons.
    const h = this.el.clientHeight, box = upright ? { x: 0.95, lo: -1 + 160 / h, hi: 1 - 250 / h } : { x: 0.86, lo: -0.78, hi: 0.84 };
    const span = (r: number, y: number, over = 0, x0 = 0, z0 = 0) => {
      c.position.copy(dir).multiplyScalar(r).add(p.set(x0, 0, z0));
      c.lookAt(x0, 0, z0);
      slideView(c, aspect, y, over);
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      let left = 9, right = -9, lo = 9, hi = -9;
      for (const [a, b, d] of [[-X, 0, -Z], [X, 0, -Z], [-X, 0, Z], [X, 0, Z], [-X, foot, Z], [X, foot, Z], ...STOOL_TOPS, ...this.pieces.map((q) => [(q.u - 0.5) * L, TALL, 0.5 - q.v])]) {
        p.set(a!, b!, d!).project(c);
        left = Math.min(left, p.x);
        right = Math.max(right, p.x);
        lo = Math.min(lo, p.y);
        hi = Math.max(hi, p.y);
      }
      return { left, right, lo, hi };
    };
    let a = 1.2, b = 30;
    for (let i = 0; i < 28; i++) {
      const r = (a + b) / 2, s = span(r, 0);
      if (s.right - s.left <= box.x * 2 && s.hi - s.lo <= box.hi - box.lo) b = r;
      else a = r;
    }
    const s = span(b, 0), shift = ((box.hi + box.lo) / 2 - (s.hi + s.lo) / 2) / 2;
    span(b * this.swing.near, shift, (s.right + s.left) / 4, this.swing.x, this.swing.z);
  }

  /* ── frames ── */

  /** Whether anything still moves that it was asked for (all the light version draws for). */
  private busy() {
    return this.dirty || (this.scenic !== "tide" && !!this.other?.table.busy) || this.trail > 0 || this.die.rolling || (this.scenic === "tide" && this.waves.energy > 0.002) || this.fog !== this.fogTo || this.pieces.some((p) => p.held !== null || p.up > 0.001) || !!this.keys?.keys;
  }

  private run() {
    if (this.raf || this.gone || !this.shown || !this.begun) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (now: number) => {
    this.raf = 0;
    if (this.gone || !this.shown || (this.opts.still && !this.busy())) return;
    this.raf = requestAnimationFrame(this.loop);
    if (now - this.last < liteStep()) return;
    this.guard.frame(now);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.dirty = false;
    this.keys.step(dt);
    if (!this.opts.still) this.t += dt;
    const go = Math.sign(this.fogTo - this.fog) * dt * 0.9;
    this.fog = Math.abs(this.fogTo - this.fog) <= Math.abs(go) ? this.fogTo : this.fog + go;
    if (this.raining && this.scenic === "tide" && !this.opts.still)
      for (this.owed = Math.min(3, this.owed + dt * RAIN); this.owed >= 1; this.owed--)
        if (this.drops.length < FALL.most) this.drops.push({ u: Math.random(), v: Math.random(), left: FALL.time, force: 0.5 + Math.random() * 0.5 });
    this.drops = this.drops.filter((d) => {
      d.left -= dt;
      if (d.left <= 0) this.waves.press(d.u, d.v, d.force, 2.1);
      return d.left > 0;
    });
    if (this.die.step(dt, (x, y, f) => this.waves.press(x / PICTURE_LONG, y, f, 3))) this.settle();
    if (this.scenic === "tide") this.waves.step(dt);
    if (this.other && this.scenic !== "tide") {
      this.other.table.frame(dt);
      this.other.map.needsUpdate = true;
    }
    if (this.birdsOn && (!this.opts.still || [...this.hands.values()].some((h) => h.down))) this.flock.step(dt, [...this.hands.values()], this.t);
    if (this.open < 1) this.open = Math.min(1, this.open + dt / 2.6);
    if (this.trail && this.moved?.held == null) this.trail = Math.max(0, this.trail - dt / 1.8);
    for (const p of this.pieces) p.up += ((p.held !== null ? 1 : 0) - p.up) * Math.min(1, dt * 12);
    this.draw();
  };

  private draw() {
    const { o, wings } = this, L = PICTURE_LONG, u = this.mat.uniforms;
    u.t.value = this.t;
    u.fog.value = this.fog * this.fog * (3 - 2 * this.fog);
    this.pieces.forEach((p, i) => {
      const x = (p.u - 0.5) * L, z = 0.5 - p.v;
      p.mesh.position.set(x, 0.002 + p.up * 0.05, z);
      p.shade.position.set(x, 0.003, z + p.up * 0.02);
      p.shade.scale.setScalar(1 + p.up * 0.35);
      u.pieces.value[i]!.set(p.u, p.v, RING);
    });
    const m = this.moved, far = m ? feetMoved(m.from, m) : 0;
    u.open.value = 1 - (1 - this.open) ** 2;
    u.trail.value = m && far ? Math.min(1, this.trail * 1.6) : 0;
    if (m) u.path.value.set(m.from.u, m.from.v, m.u, m.v);
    this.say(m && far && this.trail > 0 ? m : null, far);
    this.streaks.count = this.drops.length;
    this.drops.forEach((d, i) => {
      const x = (d.u - 0.5) * L, z = 0.5 - d.v;
      o.position.set(x, (d.left / FALL.time) * FALL.high, z);
      o.rotation.set(0, Math.atan2(this.camera.position.x - x, this.camera.position.z - z), 0);
      o.scale.setScalar(1);
      o.updateMatrix();
      this.streaks.setMatrixAt(i, o.matrix);
    });
    this.streaks.instanceMatrix.needsUpdate = true;
    if (this.landed) this.opts.onRoll?.({ n: this.die.n, ...this.onPage(this.die.top, 0.12) });
    wings.visible = this.birdsOn && this.scenic === "tide" && this.open > 0.7;
    this.flock.birds.forEach((b, i) => {
      const flap = 0.62 + 0.38 * Math.cos(b.beat);
      o.position.set(b.x - L / 2, 0.006, 0.5 - b.y);
      o.rotation.set(0, Math.atan2(b.vy, b.vx), 0);
      o.scale.set(0.024, 1, 0.024 * flap);
      o.updateMatrix();
      wings.setMatrixAt(i, o.matrix);
    });
    wings.instanceMatrix.needsUpdate = true;
    this.renderer.render(this.scene, this.camera);
  }

  private at = new THREE.Vector3();
  /** Where a spot `up` above a point is on the page. */
  private onPage(p: THREE.Vector3, up: number) {
    const a = this.at.copy(p).setY(p.y + up).project(this.camera);
    return { x: (a.x * 0.5 + 0.5) * this.el.clientWidth, y: (0.5 - a.y * 0.5) * this.el.clientHeight };
  }
  private said = false;
  private say(p: Piece | null, feet: number) {
    if (!p && !this.said) return;
    this.said = !!p;
    if (!p) return void this.opts.onMove?.(null);
    this.opts.onMove?.({ feet, ...this.onPage(p.mesh.position, TALL * 1.1) });
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.keys.dispose();
    this.off.splice(0).forEach((f) => f());
    this.waves.dispose();
    this.map.dispose();
    this.mat.dispose();
    this.other?.table.dispose();
    this.other?.map.dispose();
    this.other?.mat.dispose();
    this.die.dispose();
    this.scene.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      (m.geometry as THREE.BufferGeometry).dispose();
      for (const x of [m.material as THREE.Material].flat()) {
        x.dispose();
      }
    });
    this.renderer.dispose();
  }
}
