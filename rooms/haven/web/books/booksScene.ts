import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Book } from "@ceo/desk/library.ts";
import { BACK } from "@ceo/engine/web/home/office.ts";
import type { SkyLook } from "@ceo/engine/web/home/outside.ts";
import { isLite, liteStep } from "@ceo/engine/web/lite.ts";
import { dprGuard, isPhone, sceneDpr } from "@ceo/engine/web/phone.ts";
import { registerShotRender } from "@ceo/engine/web/screenshot.ts";
import type { HouseCat } from "../myshkaHouse.ts";
import { readyFirst, type ReadyFirst } from "../readyFirst.ts";
import { catRounds } from "../plantRooms.ts";
import { buildRoom, glowMap, litByShelves, shelfLight, type BooksRoom } from "./booksRoom.ts";
import { DEEP, FOOT, PITCH, nearest, standIn, thickOf, type Case, type Spot } from "./case.ts";
import { plain, sceneFor, type Worn } from "./scene.ts";
import { elementOf } from "./element.ts";
import { Jackets, coverUrl, dress, loadImage } from "./jackets.ts";
import { Tale } from "./tale.ts";

/**
 * The bookcase (#1393): his own books in a black steel case, in the room the plants' cabinet stands in. A drag or a scroll
 * runs a finger along the spines, and the one under it stands partway out of the row. Pulled down, it comes out whole, turns its cover
 * to the front and comes forward; pushed up, it goes back (Nikita, 2026-12-30).
 * case.ts says where each one stands, jackets.ts what it wears, booksRoom.ts what is round it.
 */

export interface BooksOpts {
  still: boolean;
  /** The place in the order that the chosen book stands in. */
  onPick: (slot: number) => void;
  /** Close on a book, or back to the whole case. */
  onFar?: (far: boolean) => void;
  /** The chosen book was taken off the shelf, or put back. */
  onTake?: (out: boolean) => void;
  /** The chosen book was opened, or closed. */
  onRead?: (open: boolean) => void;
  /** He asked for a book to be opened, with his own hand: the moment a browser lets sound start. */
  onAsk?: () => void;
  onLost?: () => void;
}

/** How tall a book is once it is in his hand, whatever it is on the shelf. */
const HELD = 0.245;
const SIZE = new THREE.Vector2(), VIEW = new THREE.Matrix4();
const FOV = 27, TAN = Math.tan((FOV * Math.PI) / 360), CASE_Z = BACK + DEEP / 2 + 0.004;
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const soft = (t: number) => { const k = clamp(t, 0, 1); return k * k * k * (k * (k * 6 - 15) + 10); };
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export class BooksScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);
  private light = shelfLight();
  private room: BooksRoom;
  private books: readonly Book[] = [];
  private order: number[] = [];
  private slotOf: number[] = [];
  private set: Case | null = null;
  private wear: Jackets | null = null;
  private mesh: THREE.InstancedMesh | null = null;
  private hero = { uHero: { value: null as THREE.Texture | null }, uBig: { value: -1 } };
  private heroOf = -1;
  private out = new Float32Array(0);
  private peek = new Float32Array(0);
  /** How far each is tipped out by a mouse passing over it, as a finger on its top edge would. */
  private tip = new Float32Array(0);
  /** Where each was when the order last changed, and how far into its new place it is. */
  private from: Float32Array | null = null;
  private now = new Float32Array(0);
  private fly = 1;
  /** How far along the shelves the finger is, in metres (case.ts, `u`), and where it is going. */
  private u = 0;
  private to = 0;
  private cam = { x: 0, y: 1.1, d: 5, seen: false };
  private far = 1;
  private farTo = 1;
  private pick = -1;
  private open = false;
  /** Whether the chosen one is off the shelf, how far a finger is pulling it now, and whether it is to be opened once it is out. */
  private taken = true;
  private pull = 0;
  private wish = false;
  /** The book a mouse is over, which eases a little way out of the row, and where the mouse is. */
  private over = -1;
  private mouse: { x: number; y: number; new: boolean } | null = null;
  private overAt = 0;
  private rested = -1;
  private usedAt = 0;
  /** The place that was asked for by name, which comes all the way out by itself. */
  private sure = -1;
  private held: { x: number; y: number; moved: number; vx: number; dy: number; at: number; along: boolean | null; on: number } | null = null;
  private wheelAt = 0;
  private lean = { x: 0, y: 0, tx: 0, ty: 0 };
  private side = { left: 0, right: 0, low: 0 };
  private size = { w: 1, h: 1 };
  private lamps: { key: THREE.SpotLight; fill: THREE.PointLight; hemi: THREE.HemisphereLight; sun: THREE.SpotLight; face: THREE.SpotLight; glow: THREE.Sprite };
  private tale = new Tale(isLite() ? 5000 : isPhone() ? 11000 : 22000, isLite() ? 34 : isPhone() ? 54 : 76);
  private turned = 0;
  private turnTo = 0;
  private cat: HouseCat | null = null;
  private rounds: ReturnType<typeof catRounds>;
  private t = 0;
  private raf = 0;
  private last = 0;
  private drawn = 0;
  private shadeAt = 0;
  private dirty = true;
  private shown = true;
  private gone = false;
  private watch: ResizeObserver;
  private guard: ReturnType<typeof dprGuard>;
  private unshot: () => void;
  private looks: ReadyFirst;
  private offs: (() => void)[] = [];
  private ray = new THREE.Raycaster();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, "YXZ");
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();

  constructor(private canvas: HTMLCanvasElement, private opts: BooksOpts) {
    const gl = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" })), scene = this.scene;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.shadowMap.autoUpdate = false;
    scene.background = new THREE.Color(0x07080b);
    const pm = new THREE.PMREMGenerator(gl), env = new RoomEnvironment();
    scene.environment = pm.fromScene(env, 0.04).texture;
    scene.environmentIntensity = 0.13;
    env.dispose();
    pm.dispose();
    this.room = buildRoom(this.light);
    scene.add(this.room.group);
    const day = this.room.day, map = isLite() ? 1024 : 2048;
    const key = new THREE.SpotLight(0xfff0dc, 9, 7, 0.6, 1, 1.6);
    key.castShadow = true;
    key.shadow.mapSize.set(map, map);
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.008;
    key.shadow.radius = 5;
    key.shadow.camera.near = 0.6;
    const fill = new THREE.PointLight(0xffc890, 0.9, 5, 1.5), hemi = new THREE.HemisphereLight(0xe8eefc, 0x5a4a40, 0.14 + day * 1.1), sun = new THREE.SpotLight(0xffe9cc, day * 16, 8, 0.6, 1, 1.4), face = new THREE.SpotLight(0xfff4e6, 0, 3, 0.2, 0.9, 1.4);
    fill.position.set(-1.26, 1.3, 0.16);
    sun.position.set(3.2, 2.6, 2.2);
    sun.target.position.set(-0.4, 0.8, BACK);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap(), color: 0xffc98a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.lamps = { key, fill, hemi, sun, face, glow };
    scene.add(this.tale.group, this.tale.veil, this.tale.shafts, this.tale.light);
    this.tale.stage = { gl, camera: this.camera };
    if (isLite()) this.tale.tune(0.7, 0.34, 6);
    else if (isPhone()) this.tale.tune(0.8, 0.36, 5);
    else this.tale.tune(0.85, 0.42, 3);
    scene.add(key, key.target, fill, hemi, sun, sun.target, face, face.target, glow);
    this.rounds = catRounds(this.room.bed);
    void import("../myshkaHouse.ts").then((h) => h.loadHouseCat()).then((c) => {
      if (this.gone) return c.dispose();
      this.cat = c;
      c.group.traverse((o) => void (o.castShadow = o.receiveShadow = true));
      this.room.group.add(c.group);
      this.wake();
    }).catch(() => undefined);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas);
    this.guard = dprGuard((d) => {
      gl.setPixelRatio(d);
      this.resize();
    }, 1.75, 2, true);
    this.plate = this.frame(gl.getDrawingBufferSize(SIZE));
    this.looks = readyFirst(gl, scene, () => this.wake(), [this.tale.group, this.tale.shafts]);
    this.unshot = registerShotRender(canvas, () => this.draw(performance.now()));
    this.listen();
    this.resize();
  }

  /* ── the books ── */

  /** One book: a box whose near side is its spine and whose right side is its cover. */
  private block(n: number): THREE.InstancedMesh {
    const w = this.wear!, g = new THREE.BoxGeometry(1, 1, 1), face = new Float32Array(24);
    // The box's sides come in the order right, left, top, bottom, front, back.
    [1, 2, 3, 3, 0, 3].forEach((f, i) => face.fill(f, i * 4, i * 4 + 4));
    g.setAttribute("aFace", new THREE.BufferAttribute(face, 1));
    g.setAttribute("aBook", new THREE.InstancedBufferAttribute(new Float32Array(n).map((_, i) => i), 1));
    g.setAttribute("aTone", new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(0.05), 3));
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.52, envMapIntensity: 1.3 });
    litByShelves(mat, this.light, (s) => {
      Object.assign(s.uniforms, this.hero, { uCovers: { value: w.covers.texture }, uSpines: { value: w.spines.texture }, uC: { value: new THREE.Vector2(w.covers.cols, w.covers.rows) }, uS: { value: new THREE.Vector2(w.spines.cols, w.spines.rows) } });
      s.vertexShader = `attribute float aFace, aBook; attribute vec3 aTone; varying float vFace; flat varying float vBook; varying vec3 vTone; varying vec2 vAt;\n${s.vertexShader}`.replace("#include <begin_vertex>", "#include <begin_vertex>\n vFace = aFace; vBook = aBook; vTone = aTone; vAt = uv;");
      s.fragmentShader = `uniform sampler2D uCovers, uSpines, uHero; uniform vec2 uC, uS; uniform float uBig; varying float vFace; flat varying float vBook; varying vec3 vTone; varying vec2 vAt;
        vec4 tile(sampler2D t, vec2 n, vec2 at) {
          vec2 c = vec2(mod(vBook + .5, n.x) - .5, floor((vBook + .5) / n.x)); c.x = floor(c.x + .5);
          // The texture is laid from the top row down.
          vec2 uv = (c + clamp(at, .004, .996)) / n;
          return textureGrad(t, uv, dFdx(at) / n, dFdy(at) / n);
        }\n${s.fragmentShader}`.replace("#include <map_fragment>", `
        if (vFace < .5) diffuseColor = tile(uSpines, uS, vAt);
        else if (vFace < 1.5) {
          diffuseColor = abs(vBook - uBig) < .5 ? texture2D(uHero, vAt) : tile(uCovers, uC, vAt);
          // The joint where the board bends, a finger in from the spine.
          diffuseColor.rgb *= 1. - .34 * exp(-pow((vAt.x - .045) * 90., 2.)) + .12 * exp(-pow((vAt.x - .062) * 90., 2.));
        } else if (vFace < 2.5) diffuseColor.rgb = vTone;
        else diffuseColor.rgb = vec3(.72, .66, .55) * (.8 + .2 * sin(vAt.x * 260.) * sin(vAt.y * 190.));`);
    });
    const m = new THREE.InstancedMesh(g, mat, n);
    m.castShadow = m.receiveShadow = true;
    m.frustumCulled = false;
    // First of all: they hide most of the case and the wall, which then cost nothing.
    m.renderOrder = -5;
    return m;
  }

  /** Resolves when the case can be shown. */
  ready: Promise<void> = Promise.resolve();
  setBooks(books: readonly Book[], order: readonly number[], grouped: boolean, at: number, colored: (hues: number[]) => void) {
    this.books = books;
    const phone = isPhone(), n = books.length, w = (this.wear = new Jackets(this.renderer, books, (b) => thickOf(b) / 0.236, isLite() ? 252 : phone ? 324 : 378));
    this.mesh = this.block(n);
    this.out = new Float32Array(n);
    this.peek = new Float32Array(n);
    this.tip = new Float32Array(n);
    this.now = new Float32Array(n * 3);
    this.scene.add(this.mesh);
    this.put(order, grouped);
    this.u = this.to = this.spot(at).u;
    this.opts.onPick((this.pick = at));
    const s = this.spot(at), tone = this.mesh.geometry.attributes.aTone as THREE.InstancedBufferAttribute, col = new THREE.Color();
    // The nearest ones first.
    const near = order.map((id, slot) => [Math.hypot(this.spot(slot).x - s.x, this.spot(slot).y - s.y), id] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    let came = 0, shown = () => {};
    const enough = new Promise<void>((done) => (shown = done));
    setTimeout(shown, 2500);
    void w.load(near, (i) => {
      if (++came >= Math.min(40, n)) shown();
      const [r, g, b] = w.tones[i]!;
      col.setRGB((r! / 255) * 0.7, (g! / 255) * 0.7, (b! / 255) * 0.7, THREE.SRGBColorSpace);
      tone.setXYZ(i, col.r, col.g, col.b);
      tone.needsUpdate = true;
      this.wake();
    }).then(() => !this.gone && colored([...w.hues]));
    this.resize();
    // Nothing is shown before the room can be drawn. Then all an opened book needs is built, so opening one waits for nothing.
    this.ready = Promise.all([this.looks.first(this.camera), enough]).then(() => {
      if (this.gone) return;
      this.dirty = true;
      this.wake();
      void this.looks.all(this.camera).then(() => !this.gone && this.tale.warm());
    });
    // The whole case first, then up to the book he is in.
    if (this.opts.still) this.setFar(false);
    else setTimeout(() => !this.gone && !this.held && this.setFar(false), 1500);
  }
  private put(order: readonly number[], grouped: boolean) {
    this.order = [...order];
    this.slotOf = [];
    this.order.forEach((id, slot) => (this.slotOf[id] = slot));
    this.set = standIn(this.books, this.order, grouped);
    this.room.build(this.set, this.books);
  }
  private spot(slot: number): Spot {
    return this.set!.spots[clamp(slot, 0, this.order.length - 1)]!;
  }

  setOrder(order: readonly number[], grouped: boolean) {
    if (!this.set) return;
    const id = this.order[Math.max(0, this.pick)]!;
    if (!this.opts.still) {
      this.from = this.now.slice();
      this.fly = 0;
    }
    this.put(order, grouped);
    const slot = this.slotOf[id] ?? 0;
    this.to = this.u = this.spot(slot).u;
    this.opts.onPick((this.pick = slot));
    this.wake();
  }
  setFar(far: boolean) {
    if (far) {
      this.setRead(false);
      this.take(false);
    }
    this.farTo = far ? 1 : 0;
    this.opts.onFar?.(far);
    this.wake();
  }
  /** Takes the chosen book off the shelf, or puts it back. */
  take(out: boolean) {
    this.pull = 0;
    this.wish = false;
    if (out === this.taken) return;
    if (!out) this.setRead(false);
    this.taken = out;
    this.opts.onTake?.(out);
    this.wake();
  }
  /** Opens the chosen book, or closes it. One still on the shelf comes out first. */
  setRead(on: boolean) {
    const t = this.tale;
    if (on && !t.on && this.set && (!this.taken || this.out[this.order[this.pick]!]! < 0.9)) {
      if (this.farTo) this.setFar(false);
      this.take(true);
      this.wish = true;
      return this.wake();
    }
    this.wish = false;
    if (on === t.on || (on && (!this.set || this.farTo))) return;
    if (on) {
      const id = this.order[this.pick]!, tone = this.wear!.tones[id]!;
      const board = new THREE.Color().setRGB((tone[0]! / 255) * 0.7, (tone[1]! / 255) * 0.7, (tone[2]! / 255) * 0.7, THREE.SRGBColorSpace), cover = this.hero.uBig.value === id ? this.hero.uHero.value : null;
      // The cover is already swinging while its scene comes; usually it came when the book did (`ahead`).
      t.wait(cover, board);
      void this.wornBy(id).then((w) => {
        if (this.gone || !t.on || this.order[this.pick] !== id) return;
        t.dress(cover, board, w);
      });
      this.turned = this.turnTo = 0;
    }
    t.on = on;
    if (this.plate) this.plate.seen.makeScale(0, 0, 0);
    this.opts.onRead?.(on);
    this.wake();
  }
  /** What a book opens into: its own scene, or a shared world while it has none. */
  private async wornBy(id: number): Promise<Worn> {
    const b = this.books[id]!, scene = b.scene ? await sceneFor(b.scene) : null, e = elementOf(b, this.wear!.tones[id]!);
    return scene ? { key: b.scene!, e, scene } : plain(e);
  }
  /** The chosen book's scene is made while it stands there closed, and no other book's is but the one a mouse rests on (`move`). */
  private ahead(id: number, wait: number) {
    if (this.readyFor === id && (wait || !this.waits)) return;
    this.readyFor = id;
    this.waits = wait > 0;
    clearTimeout(this.soon);
    this.soon = setTimeout(() => void this.wornBy(id).then((w) => (!this.gone && this.readyFor === id ? this.tale.make(w) : undefined)).catch(() => undefined), wait);
  }
  private readyFor = -1;
  private waits = false;
  private soon: ReturnType<typeof setTimeout> | undefined;
  /** The dark shelves behind an open book, kept as one picture while nothing there moves. */
  private plate: { map: THREE.FramebufferTexture; quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; seen: THREE.Matrix4 } | null = null;
  private slow = { avg: 0, since: 0 };
  private least = false;
  /** Asks less of the world when the frames come too slowly. It never goes back up while the page is open, so it never wavers. */
  private tune(ms: number) {
    if (!this.tale.settledOpen || ms > 250 || this.opts.still) return;
    const s = this.slow;
    s.avg = s.avg ? s.avg * 0.9 + ms * 0.1 : ms;
    s.since += ms;
    if (s.since < 700 || s.avg < (this.tale.sliced ? 19.5 : 12) || this.least) return;
    this.least = !this.tale.slower(s.avg > 32);
    s.avg = s.since = 0;
  }
  get reading(): boolean {
    return this.tale.on;
  }
  /** Room taken from the picture by words: down its sides, or along its foot, in pixels. */
  setInset(left: number, right: number, low: number) {
    this.side = { left, right, low };
    this.resize();
  }
  setWeather(look: SkyLook) {
    this.room.weather.set(look);
    this.wake();
  }
  go(slot: number) {
    if (!this.set) return;
    if (slot !== this.pick) this.setRead(false);
    this.to = this.spot(slot).u;
    this.sure = slot;
    this.take(true);
    if (this.farTo) this.setFar(false);
    this.wake();
  }
  /** One along: it only stands out of the row, as when a finger stops there. */
  step(by: number) {
    this.glance(clamp(this.pick + by, 0, this.order.length - 1));
  }
  private glance(slot: number) {
    if (!this.set) return;
    this.take(false);
    this.sure = -1;
    this.to = this.spot(slot).u;
    if (this.farTo) this.setFar(false);
    this.wake();
  }
  /** The same place one shelf up or down. */
  hop(by: number) {
    const c = this.set;
    if (!c) return;
    const s = this.spot(this.pick), row = clamp(s.row + by, 0, c.rows - 1);
    this.glance(nearest(c.spots, row * c.width + s.x + c.width / 2));
  }
  setShown(on: boolean) {
    this.shown = on;
    if (on) this.wake();
    else {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
  }
  private wake() {
    this.dirty = true;
    if (this.raf || this.gone || !this.shown) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /* ── hands ── */

  private get px(): number {
    // Pixels in a metre, at the shelves.
    return this.size.h / (2 * TAN * this.cam.d);
  }
  private slide(by: number) {
    const c = this.set!;
    this.take(false);
    this.sure = -1;
    this.to = clamp(this.to + by, c.spots[0]!.u - 0.03, c.spots.at(-1)!.u + 0.03);
  }
  private listen() {
    const c = this.canvas, on = <K extends keyof HTMLElementEventMap>(k: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      c.addEventListener(k, fn, o);
      this.offs.push(() => c.removeEventListener(k, fn, o));
    };
    on("pointerdown", (e) => {
      c.setPointerCapture?.(e.pointerId);
      this.held = { x: e.clientX, y: e.clientY, moved: 0, vx: 0, dy: 0, at: e.timeStamp, along: null, on: this.set && !this.tale.on ? this.hit(e.clientX, e.clientY) : -1 };
      this.wake();
    });
    on("pointermove", (e) => {
      const r = c.getBoundingClientRect();
      if (e.pointerType === "mouse") {
        this.lean.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        this.lean.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
        this.mouse = { x: e.clientX, y: e.clientY, new: true };
        this.wake();
      }
      const h = this.held;
      if (!h || !this.set) return;
      const dx = e.clientX - h.x, dy = e.clientY - h.y, dt = Math.max(8, e.timeStamp - h.at);
      h.x = e.clientX;
      h.y = e.clientY;
      h.at = e.timeStamp;
      h.moved += Math.hypot(dx, dy);
      if (h.moved < 6) return;
      if (this.tale.on) {
        // An open book turns in his hand.
        this.turnTo = clamp(this.turnTo + dx * 0.006, -0.9, 0.9);
        return this.wake();
      }
      if (h.along === null) {
        h.along = Math.abs(dx) >= Math.abs(dy);
        // Pulled down, the book under the hand is the one that comes, whichever was chosen.
        const slot = this.slotOf[h.on] ?? -1;
        if (!h.along && dy > 0 && slot >= 0 && (e.pointerType === "mouse" || !this.farTo) && (slot !== this.pick || this.farTo)) {
          this.glance(slot);
          this.sure = slot;
        }
      }
      if (h.along) {
        h.vx = h.vx * 0.6 + (dx / dt) * 0.4;
        this.slide(-dx / this.px);
      } else if (this.farTo < 1) {
        // Down draws the book out under the finger; up puts it back, and once more shows the whole case.
        h.dy += dy;
        this.pull = this.taken ? 0 : clamp(h.dy / (this.size.h * 0.2), 0, 1);
      } else {
        // Up and down goes from shelf to shelf.
        h.dy += dy;
        const row = PITCH * this.px * 0.55;
        if (Math.abs(h.dy) > row) {
          this.hop(h.dy > 0 ? -1 : 1);
          h.dy = 0;
        }
      }
      this.wake();
    });
    const up = (e: PointerEvent) => {
      const h = this.held;
      this.held = null;
      if (h && this.set && e.type !== "pointercancel") {
        if (h.moved < 6) this.press(e);
        else if (h.along === false && !this.tale.on && this.farTo < 1) {
          const far = this.size.h * 0.05;
          if (h.dy > far) this.ask();
          else if (h.dy < -far) { if (this.taken) this.take(false); else this.setFar(true); }
        } else if (h.along && !this.tale.on && e.timeStamp - h.at < 90) this.slide((-clamp(h.vx, -4, 4) * 240) / this.px);
      }
      this.pull = 0;
      this.wake();
    };
    on("pointerleave", () => {
      this.mouse = null;
      this.hover(-1);
    });
    on("pointerup", up);
    on("pointercancel", up);
    on("wheel", (e) => {
      e.preventDefault();
      if (!this.set) return;
      if (e.ctrlKey) return this.setFar(e.deltaY > 0);
      if (this.tale.on) this.setRead(false);
      const d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 24 : 1);
      this.slide(clamp(d, -240, 240) * 0.0011);
      this.wheelAt = performance.now();
      if (this.farTo) this.setFar(false);
      this.wake();
    }, { passive: false });
    c.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      this.opts.onLost?.();
    });
  }
  private press(e: PointerEvent) {
    if (!this.mesh) return;
    if (this.tale.on) return this.setRead(false);
    const id = this.hit(e.clientX, e.clientY);
    if (id < 0) return this.setFar(!this.farTo);
    const slot = this.slotOf[id]!;
    if (slot !== this.pick || this.farTo) this.go(slot);
    this.ask();
  }
  /** Opens the one he chose with his own hand; from the shelf it comes out first. */
  private ask() {
    this.opts.onAsk?.();
    this.wish = true;
    if (!this.taken) {
      this.take(true);
      this.wish = true;
    }
    this.wake();
  }
  /** The book under a point of the page, or -1. */
  private hit(x: number, y: number): number {
    if (!this.mesh) return -1;
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    this.mesh.boundingSphere = null;
    return this.ray.intersectObject(this.mesh)[0]?.instanceId ?? -1;
  }
  private hover(id: number) {
    if (id === this.over) return;
    this.over = id;
    this.overAt = performance.now();
    this.canvas.style.cursor = id < 0 ? "" : "pointer";
    this.wake();
  }

  /* ── drawing ── */

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setPixelRatio(sceneDpr(1.75, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.cam.seen = false;
    this.wake();
    if (this.set) this.draw(performance.now());
  }

  /** Where the camera wants to be for the book at hand, and for the whole case. */
  private aim(): { x: number; y: number; d: number } {
    const c = this.set!, { w, h } = this.size, { left, right, low } = this.side, k = 2 * TAN, W = (w - left - right) / h, H = (h - low) / h;
    const f = soft(this.far), row = clamp(Math.floor(this.u / c.width), 0, c.rows - 1), x = this.u - row * c.width - c.width / 2, y = FOOT + (c.rows - 1 - row) * PITCH + PITCH * 0.5;
    const edge = Math.max(0, c.width / 2 - 0.2), top = FOOT + c.rows * PITCH, near = Math.max(0.6 / (k * W), 0.86 / (k * H)), whole = Math.max((c.width + 0.34) / (k * W), (top + 0.62) / (k * H));
    return { x: mix(clamp(x, -edge, edge), 0, f), y: mix(Math.max(y, 0.42) + (w < h ? 0.07 : 0), top / 2 + (w < h ? 0.56 : 0.16), f), d: mix(near, whole, f) };
  }

  private loop = (now: number) => {
    this.raf = 0;
    if (this.gone || !this.shown) return;
    // An open book steps down by itself first (`tune`); the page's own sharpness only after that.
    if (!this.tale.on || this.least) this.guard.frame(now);
    this.tune(now - this.last);
    const busy = this.move(Math.min(0.05, (now - this.last) / 1000), now), idle = !this.opts.still;
    this.last = now;
    // Every frame of the screen while something moves in his hand. A scene playing, or the light and the nanites of a shelf at rest, look
    // the same at half of a fast screen's frames, and leave the graphics card to his other windows; after a while alone, fewer still.
    const open = this.tale.settledOpen, fast = !isPhone() && !isLite(), pace = busy && !(open && fast) ? 0 : fast && (open || now - this.usedAt < 20000) ? 12 : Math.max(liteStep(), 30);
    if ((this.dirty || busy || idle) && now - this.drawn >= pace) {
      this.dirty = false;
      this.draw(now);
    }
    if (busy || idle || this.dirty || this.wear?.waiting) this.raf = requestAnimationFrame(this.loop);
  };

  private move(dt: number, now: number): boolean {
    const c = this.set, still = this.opts.still, to = (rate: number) => 1 - Math.exp(-dt * (still ? 40 : rate));
    if (!still) this.t += dt;
    this.room.weather.step(dt, this.t, still);
    if (!c) return false;
    const free = !this.held?.along && now - this.wheelAt > 140, n = this.order.length;
    if (free) this.to = this.spot(nearest(c.spots, this.to)).u;
    const was = this.u;
    this.u += (this.to - this.u) * to(this.held ? 24 : 7.5);
    if (Math.abs(this.to - this.u) < 0.0002) this.u = this.to;
    const far = this.far;
    this.far += (this.farTo - this.far) * to(2.7);
    if (Math.abs(this.farTo - this.far) < 0.0005) this.far = this.farTo;
    if (this.fly < 1) this.fly = Math.min(1, this.fly + dt / 1.7);
    const slot = nearest(c.spots, this.to);
    if (slot !== this.pick) {
      this.opts.onPick((this.pick = slot));
      if (slot !== this.sure) this.take(false);
    }
    const near = !this.farTo && this.far < 0.42;
    this.open = this.taken && free && !this.farTo && this.far < 0.42 && Math.abs(this.to - this.u) < 0.05;
    if (this.open) {
      this.wantHero(this.order[slot]!);
      this.ahead(this.order[slot]!, this.wish ? 0 : 250);
      if (this.wish && this.out[this.order[slot]!]! > 0.92) this.setRead(true);
    } else if (near && free) this.wantHero(this.order[slot]!);
    // Asked for: it is made while the book is still on its way out.
    if (this.wish && this.taken) this.ahead(this.order[slot]!, 0);
    // The mouse only passing over: that one leans out, and its neighbours stir. Rested on, its scene is made ready.
    if (this.mouse?.new && !this.held) {
      this.mouse.new = false;
      this.usedAt = now;
      this.hover(this.tale.on ? -1 : this.hit(this.mouse.x, this.mouse.y));
    }
    if (this.over >= 0 && !this.held && !isLite() && now - this.overAt > 260 && this.rested !== this.over && !this.tale.on) {
      const id = (this.rested = this.over);
      void this.wornBy(id).then((w) => (!this.gone && this.over === id ? this.tale.make(w) : undefined)).catch(() => undefined);
    }
    const over = this.over < 0 || this.held || this.tale.on ? -9 : this.slotOf[this.over]!;
    let going = Math.abs(this.u - was) > 0 || far !== this.far || this.fly < 1 || !!this.held;
    const quick = clamp(Math.abs(this.to - this.u) / 0.05 + (this.held?.along ? 1 : 0), 0, 1) * (1 - soft(this.far));
    for (let id = 0; id < n; id++) {
      const s = c.spots[this.slotOf[id]!]!, mine = this.slotOf[id] === slot, want = this.open && mine ? 1 : 0, o = this.out[id]!, held = mine && !this.taken ? this.pull * 0.72 : 0;
      // Out at an even pace and softly at both ends, whatever the frame rate.
      this.out[id] = held > 0 ? o + (held - o) * to(20) : clamp(o + ((want ? 1 : -1) * dt) / (still ? 0.01 : want ? 0.75 : 0.6), 0, 1);
      // The spines rise to the finger as it runs past, and the one it is on stands well out of the row.
      const by = Math.abs(this.slotOf[id]! - over), tip = this.tip[id]!, q = mine && this.taken ? 0 : by ? (by === 1 ? 0.16 : 0) : 1, p = Math.max(near && mine ? 1 : 0, 0.3 * quick * Math.exp(-(((s.u - this.u) / 0.055) ** 2)));
      this.peek[id]! += (p - this.peek[id]!) * to(p > this.peek[id]! ? 15 : 9);
      this.tip[id] = Math.abs(q - tip) < 0.002 ? q : tip + (q - tip) * to(q > tip ? 13 : 7);
      if (this.tip[id] !== q || this.out[id] !== o || Math.abs(p - this.peek[id]!) > 0.003) going = true;
    }
    if (this.tale.step(this.open || this.tale.t > 0 ? dt : 0, still) && (!still || this.tale.on !== this.tale.t > 9)) going = true;
    this.turned += (this.turnTo - this.turned) * to(7);
    const l = this.lean;
    l.x += (l.tx - l.x) * to(4);
    l.y += (l.ty - l.y) * to(4);
    if (Math.abs(l.tx - l.x) + Math.abs(l.ty - l.y) > 0.003) going = true;
    const a = this.aim(), k = this.cam, ease = to(this.held ? 14 : 5.2);
    if (!k.seen) Object.assign(k, a, { seen: true });
    if (Math.hypot(a.x - k.x, a.y - k.y, a.d - k.d) > 0.0006) going = true;
    k.x += (a.x - k.x) * ease;
    k.y += (a.y - k.y) * ease;
    k.d += (a.d - k.d) * ease;
    if (this.cat) {
      const p = this.rounds(still ? 30 : this.t + 12);
      this.cat.look(p.up, p.paw);
      this.cat.update({ x: p.x, y: p.z, heading: p.heading, mode: p.mode, speed: p.speed }, this.t, still ? 9 : dt, (x, y) => [x, y], 1);
      if (p.mode === "nap") this.cat.group.position.y = 0.045;
    }
    return going;
  }

  /** The chosen cover at its full size. */
  private wantHero(id: number) {
    if (id === this.heroOf) return;
    this.heroOf = id;
    const b = this.books[id]!, url = coverUrl(b, 900);
    if (!url) return;
    void loadImage(url).then((img) => {
      if (this.gone || this.heroOf !== id || img.naturalWidth < 40) return;
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 960;
      dress(c.getContext("2d")!, img, 640, 960, b);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      this.hero.uHero.value?.dispose();
      this.hero.uHero.value = map;
      this.hero.uBig.value = id;
      this.wake();
    }, () => undefined);
  }

  private draw(now: number) {
    const c = this.set, mesh = this.mesh;
    if (this.gone || !c || !mesh) return;
    this.drawn = now;
    this.wear!.flush(now);
    const k = this.cam, { w, h } = this.size, { left, right, low } = this.side, f = soft(this.far), l = this.lean, cam = this.camera;
    if (!k.seen) Object.assign(k, this.aim(), { seen: true });
    // The words' part of the page is given up: the books stand in the middle of what is left.
    cam.setViewOffset(w, h, (right - left) / 2, low / 2, w, h);
    const swing = l.x * mix(0.05, 0.12, f) - 0.05 - 0.13 * f, rise = mix(0.07, 0.02, f) - l.y * 0.025;
    cam.position.set(k.x + Math.sin(swing) * k.d, Math.max(0.12, k.y + Math.sin(rise) * k.d), CASE_Z + DEEP / 2 + Math.cos(swing) * k.d);
    cam.lookAt(k.x, k.y, CASE_Z + DEEP / 2);
    const face = Math.atan2(cam.position.x - k.x, cam.position.z - CASE_Z);
    // Where the chosen one is held: in front of the shelves, square to him.
    const hold = { x: k.x + Math.sin(swing) * k.d * 0.4, y: k.y + Math.sin(rise) * k.d * 0.4, z: CASE_Z + DEEP / 2 + Math.cos(swing) * k.d * 0.4 };
    let most = 0;
    for (let id = 0; id < this.books.length; id++) {
      const s = c.spots[this.slotOf[id]!]!, o = this.out[id]!, slide = soft(o / 0.42), go = soft((o - 0.24) / 0.76), turn = soft((o - 0.2) / 0.62);
      const shy = this.peek[id]! ** 2 * (1 - turn);
      let x = s.x, y = s.y + 0.006 * shy, z = CASE_Z + s.z + (s.faced ? mix(0.035 * this.peek[id]!, 0.05, slide) : s.wide * mix(0.84 * this.peek[id]!, 0.96, slide));
      if (this.from && this.fly < 1) {
        const wait = ((this.slotOf[id]! * 0.618) % 1) * 0.45, q = soft((this.fly - wait) / 0.55), arc = Math.sin(q * Math.PI), F = this.from;
        x = mix(F[id * 3]!, x, q);
        y = mix(F[id * 3 + 1]!, y, q);
        z = mix(F[id * 3 + 2]!, z, q) + arc * (0.26 + (id % 5) * 0.05);
      }
      this.now.set([x, y, z], id * 3);
      if (go > 0) {
        x = mix(x, hold.x, go);
        y = mix(y, hold.y, go) + Math.sin(go * Math.PI) * 0.02;
        z = mix(z, hold.z, go);
        most = Math.max(most, go);
      }
      const base = s.faced ? -Math.PI / 2 : 0, idle = this.opts.still ? 0 : Math.sin(this.t * 0.8) * 0.05 * go, yaw = mix(base, -Math.PI / 2 + face * 0.6 + 0.16 + l.x * 0.3 + idle, turn) - (s.faced ? 0 : 0.62 * shy);
      // The one he is on shows a corner of its cover. The faced ones lie back a little; the last on a shelf leans on its neighbour.
      this.e.set(0, yaw, s.tilt * (1 - slide), "YXZ");
      this.q.setFromEuler(this.e);
      const back = (s.faced ? -0.1 * (1 - slide) : 0) - (l.y * 0.12 + 0.03) * go * -1;
      if (back) this.q.premultiply(QX.setFromAxisAngle(AX, back));
      const tip = this.tip[id]! * (1 - slide);
      if (tip > 0) {
        // Over its front foot, and a third of the way out.
        const a = 0.15 * tip, deep = s.faced ? s.thick : s.wide, sa = Math.sin(a), ca = Math.cos(a);
        this.q.premultiply(QX.setFromAxisAngle(AX, a));
        y += (s.tall / 2) * (ca - 1) + (deep / 2) * sa;
        z += (s.tall / 2) * sa + (deep / 2) * (1 - ca) + (s.faced ? 0.03 : s.wide * 0.3) * tip * (1 - this.peek[id]! * 0.7);
      }
      this.m.compose(this.v.set(x, y, z), this.q, this.s.set(s.thick, s.tall, s.wide).multiplyScalar(mix(1, HELD / s.tall, go)));
      if (this.slotOf[id] === this.pick && this.tale.group.visible) {
        this.stage(x, y, z, yaw + Math.PI / 2, back);
        this.m.makeScale(0, 0, 0);
      }
      mesh.setMatrixAt(id, this.m);
    }
    if (this.fly >= 1) this.from = null;
    mesh.instanceMatrix.needsUpdate = true;
    // The room goes down a little round the one he holds.
    const lit = this.tale.wide, day = this.room.day, sun = 0.35 + 0.65 * this.room.weather.sun, dim = (1 - 0.34 * most) * (1 - 0.88 * lit), L = this.lamps;
    this.light.uLit.value = mix(1, 0.62, day) * dim;
    L.key.position.set(k.x * 0.7 - 0.5, 2.9, 2.7);
    L.key.target.position.set(k.x * 0.8, mix(k.y - 0.12, 0.8, f), CASE_Z);
    L.key.intensity = mix(2.9, 4.2, f) * dim;
    L.fill.intensity = 0.9 * dim;
    L.hemi.intensity = (0.10 + day * 0.8 * sun) * dim;
    L.sun.intensity = day * 11 * sun * dim;
    L.face.position.set(hold.x - 0.35, hold.y + 0.75, hold.z + 1.1);
    L.face.target.position.set(hold.x, hold.y, hold.z);
    L.face.intensity = 4.2 * most * (1 - 0.8 * lit);
    L.glow.position.set(hold.x, hold.y, CASE_Z + DEEP / 2 + 0.12);
    L.glow.scale.setScalar(0.8);
    (L.glow.material as THREE.SpriteMaterial).opacity = 0.1 * most * (1 - lit);
    this.scene.environmentIntensity = 0.13 * (1 - 0.6 * lit);
    this.tale.veil.visible = this.tale.group.visible;
    const dots = this.renderer.getPixelRatio() * h / (2 * TAN);
    this.tale.px = this.renderer.getPixelRatio() * (h / 900);
    {
      const s = this.spot(this.pick), id = this.order[this.pick]!, i = id * 3, o = soft(this.out[id]!), g = HELD / s.tall;
      this.v.set(this.now[i]!, this.now[i + 1]!, DEEP / 2 + 0.02 + 0.07 * this.peek[id]!);
      if (o > 0) this.v.lerp(this.s.set(hold.x, hold.y, hold.z - CASE_Z - 0.03), o);
      this.room.bands?.step(this.opts.still ? 6 : this.t, dim, this.v, { w: mix((s.faced ? s.wide : s.thick) / 2, s.wide * g * 0.5, o), h: mix(s.tall / 2, HELD / 2, o) }, (1 - f) * (1 - lit), dots);
    }
    this.room.step(cam.position.x, this.opts.still ? 0 : this.t);
    if (!this.tale.settledOpen && (this.opts.still || now - this.shadeAt > (isLite() ? 60 : 24))) {
      this.shadeAt = now;
      this.renderer.shadowMap.needsUpdate = true;
    }
    const gl = this.renderer, size = gl.getDrawingBufferSize(SIZE);
    this.tale.draw(size.x, size.y);
    if (!this.behind(size, cam)) return gl.render(this.scene, cam);
    // Everything but the book and its light is on the plate.
    const hid = this.scene.children.filter((o) => o.visible && o !== this.tale.group && o !== this.tale.shafts && o !== this.plate!.quad && !(o as THREE.Light).isLight);
    for (const o of hid) o.visible = false;
    this.plate!.quad.visible = true;
    gl.render(this.scene, cam);
    this.plate!.quad.visible = false;
    for (const o of hid) o.visible = true;
  }
  private frame(size: THREE.Vector2): NonNullable<BooksScene["plate"]> {
    const map = new THREE.FramebufferTexture(size.x, size.y);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { uMap: { value: map } }, vertexShader: "varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0., 1.); }",
      fragmentShader: "uniform sampler2D uMap; varying vec2 vAt; void main() { gl_FragColor = vec4(texture2D(uMap, vAt).rgb, 1.); }",
    }));
    quad.frustumCulled = quad.visible = false;
    quad.renderOrder = -9;
    this.scene.add(quad);
    return { map, quad, seen: new THREE.Matrix4().makeScale(0, 0, 0) };
  }
  /** Whether the plate can stand in for the room now, taken again whenever the view has moved. */
  private behind(size: THREE.Vector2, cam: THREE.PerspectiveCamera): boolean {
    if (!this.tale.settledOpen) return false;
    cam.updateMatrixWorld();
    const at = VIEW.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const p = (this.plate ??= this.frame(size)), fits = p.map.image.width === size.x && p.map.image.height === size.y, same = fits && p.seen.elements.every((v, i) => Math.abs(v - at.elements[i]!) < 4e-4);
    if (same) return true;
    // Still moving: the room itself, until it has come to rest.
    const rest = this.wasAt.elements.every((v, i) => Math.abs(v - at.elements[i]!) < 4e-4);
    this.wasAt.copy(at);
    if (!rest) return false;
    if (!fits) {
      p.map.dispose();
      p.quad.material.uniforms.uMap!.value = p.map = new THREE.FramebufferTexture(size.x, size.y);
    }
    p.seen.copy(at);
    this.tale.group.visible = this.tale.shafts.visible = false;
    // Drawn on the page and copied from there. Drawn onto a picture of its own, every material would need a second program.
    this.renderer.render(this.scene, cam);
    this.renderer.copyFramebufferToTexture(p.map);
    this.tale.group.visible = this.tale.shafts.visible = true;
    return true;
  }
  private wasAt = new THREE.Matrix4();

  /** Holds the open book where the closed one was: it lies back, its fold comes to the middle, and it grows a little. */
  private stage(x: number, y: number, z: number, yaw: number, back: number) {
    const t = this.tale, k = t.wide, g = t.group, size = (HELD / 0.24) * mix(1, this.size.w < this.size.h ? 0.98 : 1.22, k), shake = this.opts.still ? 0 : t.flash * 0.0035;
    // The camera of a multiplane never rests: a slow drift from side to side, and in and out.
    const drift = this.opts.still ? 0 : 0.24 * Math.sin(this.t * 0.31), push = this.opts.still ? 1 : 1 + 0.045 * Math.sin(this.t * 0.23);
    g.scale.setScalar(size * mix(1, push, k));
    this.e.set(mix(Math.PI / 2, 0.46, k), yaw * (1 - k) + (this.turned + drift) * k, 0, "YXZ");
    // It takes over leaning just as the closed one did, or it would jump.
    g.quaternion.setFromEuler(this.e).premultiply(QX.setFromAxisAngle(AX, back * (1 - k)));
    // Closed, the book's middle is half a page to the right of its fold.
    this.v.set(-0.08 * size * (1 - k), -0.017 * size * (1 - k), 0).applyQuaternion(g.quaternion);
    g.position.set(x + this.v.x + shake * Math.sin(this.t * 90), y + this.v.y - (this.size.w < this.size.h ? 0.11 : 0.15) * k + shake * Math.cos(this.t * 77), z + this.v.z + 0.02 * k);
    t.veil.position.set(this.cam.x, this.cam.y, CASE_Z + DEEP / 2 + 0.13);
    t.veil.quaternion.copy(this.camera.quaternion);
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    this.unshot();
    for (const off of this.offs) off();
    this.tale.dispose();
    clearTimeout(this.soon);
    this.plate?.map.dispose();
    this.wear?.dispose();
    this.hero.uHero.value?.dispose();
    this.cat?.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const x of m.material ? [m.material].flat() : []) {
        (x as THREE.MeshStandardMaterial).map?.dispose();
        x.dispose();
      }
    });
    this.renderer.dispose();
  }
}
const QX = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0);
