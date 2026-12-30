import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Book } from "@ceo/desk/library.ts";
import { isLite, liteStep } from "@ceo/engine/web/lite.ts";
import { dprGuard, isPhone, sceneDpr } from "@ceo/engine/web/phone.ts";
import { registerShotRender } from "@ceo/engine/web/screenshot.ts";
import { Atlas, loadImage } from "./atlas.ts";
import { Drum } from "./drum.ts";
import { CHOSEN, formOf, indexOf, middleOf, placeOf, STEP, PITCH_UP, viewOf, type Form, type Look, type Place, type View } from "./looks.ts";
import { coverMaterial, dustMaterial, lightMaterial, placeMaterial } from "./materials.ts";
import { Rail } from "./rail.ts";
import { sized } from "./shelf.ts";

/**
 * The bookcase (#1393): every cover he owns facing out, in a tower, on a wheel or in orbit. A drag or a scroll turns it,
 * and the cover it stops on comes forward. Changing the look or the order flies every book to its new place.
 *
 * It draws only while something moves; the light version and reduced motion have no idle motion at all.
 */

export interface BooksOpts {
  still: boolean;
  look: Look;
  /** The place in the order that the chosen cover stands in. */
  onPick: (slot: number) => void;
  onLost?: () => void;
  /** The chosen cover itself was pressed. */
  onOpen?: () => void;
}

const FOV = 30, FLY = 1.5, STAGGER = 0.55, DEPTH = 0.12;
const AIR: Record<Look, number> = { tower: 0x0a0806, wheel: 0x090605, orrery: 0x04060d };
/** The picture each look stands in, and how much of it the view moves over. */
const PLACE_AT = (l: Look) => `/haven/books/${l}.jpg`;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

interface Cam { y: number; z: number; d: number }

export class BooksScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 200);
  private atlas: Atlas | null = null;
  private covers: THREE.InstancedMesh | null = null;
  private hero: THREE.InstancedMesh;
  private heroMap: THREE.Texture | null = null;
  private heroOf = -1;
  private brass: THREE.MeshStandardMaterial;
  private rail: Rail;
  private drum: Drum;
  private core = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lightMaterial(false));
  private sun = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), lightMaterial(true));
  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private place = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), placeMaterial());
  private pictures = new Map<Look, THREE.Texture>();
  private books: readonly Book[] = [];
  /** Which book stands in each place, and the other way round. */
  private order: number[] = [];
  private slotOf: number[] = [];
  private look: Look;
  private was: Look;
  private form!: Form;
  private view: View = { row: 0, col: 0, open: 0, t: 0 };
  private to = { row: 0, col: 0 };
  private speed = 0;
  private held: { x: number; y: number; moved: number; vx: number; vy: number; at: number; row: number; col: number } | null = null;
  private fingers = new Map<number, { x: number; y: number }>();
  private pinch = 0;
  private idleAt = 0;
  private far = 1;
  private farTo = 0;
  /** Books in flight: where each was (position, turn, size), and how long it has been. */
  private from: Float32Array | null = null;
  private fly = 1;
  private lean = { x: 0, y: 0, tx: 0, ty: 0 };
  private cam: Cam = { y: 0, z: 0, d: 10 };
  private camFrom: Cam | null = null;
  private side = 0;
  private low = 0;
  private raf = 0;
  private last = 0;
  private drawn = 0;
  private dirty = true;
  private shown = true;
  private gone = false;
  private pick = -1;
  private tall = true;
  private size = { w: 1, h: 1 };
  private watch: ResizeObserver;
  private guard: ReturnType<typeof dprGuard>;
  private unshot: () => void;
  private offs: (() => void)[] = [];
  private ray = new THREE.Raycaster();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private q2 = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private p: Place = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, size: 1 };
  private world: Float32Array = new Float32Array(0);

  constructor(private canvas: HTMLCanvasElement, private opts: BooksOpts) {
    this.look = this.was = opts.look;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    const pm = new THREE.PMREMGenerator(this.renderer), room = new RoomEnvironment();
    this.scene.environment = pm.fromScene(room, 0.03).texture;
    room.dispose();
    pm.dispose();
    this.brass = new THREE.MeshStandardMaterial({ color: 0xb98238, metalness: 1, roughness: 0.34, envMapIntensity: 0.5 });
    this.rail = new Rail(this.brass);
    this.drum = new Drum(this.brass);
    const lamp = new THREE.DirectionalLight(0xffdcae, 1.4);
    lamp.position.set(-2, 5, 7);
    this.place.renderOrder = -10;
    this.place.frustumCulled = false;
    const dust = new THREE.BufferGeometry(), n = isPhone() ? 420 : 760, seeds = new Float32Array(n * 4).map(() => Math.random());
    dust.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    dust.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 4));
    this.dust = new THREE.Points(dust, dustMaterial());
    this.dust.frustumCulled = false;
    this.dust.visible = !opts.still;
    const box = new THREE.BoxGeometry(1, 1, DEPTH);
    this.hero = new THREE.InstancedMesh(this.says(box, 1), coverMaterial(new THREE.Texture(), 1), 1);
    this.hero.frustumCulled = false;
    this.hero.visible = false;
    this.scene.add(this.place, lamp, this.rail.mesh, this.drum.group, this.core, this.sun, this.dust, this.hero);
    this.watch = new ResizeObserver(() => this.resize());
    this.watch.observe(canvas);
    this.guard = dprGuard((d) => {
      this.renderer.setPixelRatio(d);
      this.resize();
    }, 1.5, 2, true);
    this.unshot = registerShotRender(canvas, () => this.draw(performance.now()));
    this.listen();
    this.resize();
  }

  /** A block with room beside it for what each book says of itself. */
  private says(box: THREE.BoxGeometry, n: number) {
    const g = box.clone();
    g.setAttribute("aTile", new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2));
    g.setAttribute("aSay", new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3));
    return g;
  }
  private say(g: THREE.BufferGeometry, k: number, b: Book, tile: [number, number]) {
    (g.attributes.aTile as THREE.InstancedBufferAttribute).setXY(k, ...tile).needsUpdate = true;
    (g.attributes.aSay as THREE.InstancedBufferAttribute).setXYZ(k, b.finished ? 0 : (b.percent ?? 0) / 100, b.finished ? 1 : 0, 0).needsUpdate = true;
  }

  /** The books, and the order they stand in. `colored` is told once every cover is in and its colour known. */
  setBooks(books: readonly Book[], order: readonly number[], at: number, colored: (hues: number[]) => void) {
    this.books = books;
    this.atlas?.dispose();
    if (this.covers) {
      this.scene.remove(this.covers);
      this.covers.geometry.dispose();
      (this.covers.material as THREE.Material).dispose();
      this.covers.dispose();
    }
    const phone = isPhone(), a = (this.atlas = new Atlas(this.renderer, books, isLite() ? 2560 : phone ? 3072 : 4096));
    const box = new THREE.BoxGeometry(1, 1, DEPTH), mesh = new THREE.InstancedMesh(this.says(box, books.length), coverMaterial(a.texture, 1 / a.grid), books.length);
    box.dispose();
    books.forEach((b, i) => this.say(mesh.geometry, i, b, [i % a.grid, Math.floor(i / a.grid)]));
    mesh.frustumCulled = false;
    this.covers = mesh;
    this.world = new Float32Array(books.length * 8);
    this.scene.add(mesh);
    this.order = [...order];
    this.slots();
    this.reform();
    this.stand(at);
    this.opts.onPick((this.pick = at));
    // They come in from the dark, round the whole of it, and then it moves close.
    this.far = this.opts.still ? 0 : 1;
    this.farTo = 0;
    if (!this.opts.still) {
      this.from = new Float32Array(books.length * 8);
      for (let i = 0; i < books.length; i++) {
        const g = i * 2.4, r = 9 + (i % 7) * 1.5;
        this.from.set([Math.sin(g) * r, Math.cos(g * 1.7) * r, -30 - (i % 11) * 3, 0, 0, 0, 1, 0.2], i * 8);
      }
      this.fly = 0;
    }
    const near = order.map((id, slot) => [Math.abs(slot - at), id] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    void a.load(near, () => this.wake()).then(() => !this.gone && a === this.atlas && colored([...a.hues]));
    this.wake();
  }

  private slots() {
    this.slotOf = [];
    this.order.forEach((id, slot) => (this.slotOf[id] = slot));
  }
  private reform() {
    this.form = formOf(this.look, this.order.length, this.tall);
  }
  private stand(slot: number) {
    Object.assign(this.view, viewOf(this.form, slot));
    this.to = { row: this.view.row, col: this.view.col };
  }

  /** Every book flies from where it is to where it goes. */
  private lift() {
    if (this.opts.still || !this.covers) return;
    this.from = this.world.slice();
    this.fly = 0;
    this.camFrom = { ...this.cam };
  }

  setOrder(order: readonly number[]) {
    if (!this.covers) return;
    const now = this.order[Math.max(0, this.pick)]!;
    this.lift();
    this.order = [...order];
    this.slots();
    this.stand(this.slotOf[now] ?? 0);
    this.opts.onPick((this.pick = this.slotOf[now] ?? 0));
    this.wake();
  }

  setLook(look: Look) {
    if (look === this.look) return;
    const slot = Math.max(0, this.pick);
    this.was = this.look;
    this.look = look;
    if (this.covers) {
      this.lift();
      this.reform();
      this.stand(slot);
      if (!this.opts.still) this.far = Math.max(this.far, 0.55);
    }
    this.wake();
  }

  /** Stands back until the whole of it is in the picture, or comes close again. */
  setFar(far: boolean) {
    this.farTo = far ? 1 : 0;
    this.wake();
  }

  /** Room taken from the picture: words down the left side, or along the bottom, in pixels. */
  setInset(side: number, low: number) {
    if (this.side === side && this.low === low) return;
    this.side = side;
    this.low = low;
    this.resize();
  }

  /** Brings a place in the order forward, the short way round. */
  go(slot: number) {
    const n = this.order.length;
    if (!n) return;
    const f = this.form, v = viewOf(f, clamp(slot, 0, n - 1));
    if (f.look === "tower") {
      // The nearest turn of the same place: down the outside when it is far, round it when it is near.
      const at = v.row * f.per + v.col, off = at - (this.to.row * f.per + this.to.col), spin = off - Math.round(off / f.per) * f.per;
      if (Math.abs(off) <= f.per) this.to.col += off;
      else {
        this.to.col += spin;
        this.to.row += Math.round(off / f.per);
      }
    } else if (f.look === "wheel") {
      this.to.row += v.row - Math.round(this.to.row) - Math.round((v.row - Math.round(this.to.row)) / f.rows) * f.rows;
      this.to.col = v.col;
    } else {
      this.to.row = v.row;
      this.to.col += v.col - this.to.col - Math.round((v.col - this.to.col) / f.per) * f.per;
    }
    this.speed = 0;
    this.wake();
  }
  step(by: number) {
    this.go(clamp(this.pick + by, 0, this.order.length - 1));
  }
  /** One row up or down. */
  hop(by: number) {
    this.go(clamp(this.pick + by * this.form.per, 0, this.order.length - 1));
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

  /** Pixels one cover takes up on the page, close up. */
  private get cover(): number {
    const h = 2 * Math.tan((FOV * Math.PI) / 360) * this.cam.d;
    return this.size.h / h;
  }
  private push(dx: number, dy: number) {
    const f = this.form, k = 1 / (this.cover * STEP);
    this.to.col -= dx * k;
    this.to.row -= (dy * k * STEP) / (f.look === "tower" ? PITCH_UP : f.look === "orrery" ? (Math.PI / f.rows) * f.radius : STEP);
  }
  /** Keeps the target on a real book. The tower ends at both ends, a wheel at its sides, and a ring hands over to the next. */
  private hold(settle: boolean) {
    const f = this.form, t = this.to;
    if (f.look === "wheel") {
      t.col = clamp(t.col, settle ? 0 : -0.35, f.per - (settle ? 1 : 0.65));
      if (settle) {
        t.row = Math.round(t.row);
        t.col = Math.round(t.col);
        const r = t.row - Math.floor(t.row / f.rows) * f.rows, over = r * f.per + t.col - (f.n - 1);
        // An empty place at the end of the last row: the last book, or the row before.
        if (over > 0) {
          t.row -= Math.max(0, r - Math.floor((f.n - 1) / f.per));
          t.col = Math.min(t.col, (f.n - 1) % f.per);
        }
      }
    } else if (f.look === "tower") {
      const at = t.row * f.per + t.col, to = clamp(at, 0, f.n - 1);
      if (at !== to) {
        t.col += to - at - Math.round((to - at) / f.per) * f.per;
        t.row += Math.round((to - at) / f.per);
      }
      if (settle) {
        t.row = Math.round(t.row);
        t.col = clamp(Math.round(t.row * f.per + t.col), 0, f.n - 1) - t.row * f.per;
      }
    } else {
      const last = Math.ceil(f.n / f.per) - 1;
      t.row = clamp(t.row, settle ? 0 : -0.3, last + (settle ? 0 : 0.3));
      if (settle) {
        t.row = Math.round(t.row);
        t.col = Math.round(t.col);
        const c = t.col - Math.floor(t.col / f.per) * f.per, most = f.n - 1 - t.row * f.per;
        if (c > most) t.col -= c - most;
      }
    }
  }

  private listen() {
    const c = this.canvas, on = <K extends keyof HTMLElementEventMap>(k: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      c.addEventListener(k, fn, o);
      this.offs.push(() => c.removeEventListener(k, fn, o));
    };
    on("pointerdown", (e) => {
      c.setPointerCapture?.(e.pointerId);
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.fingers.size === 2) {
        this.pinch = this.spread();
        this.held = null;
        return;
      }
      this.held = { x: e.clientX, y: e.clientY, moved: 0, vx: 0, vy: 0, at: e.timeStamp, ...this.to };
      this.wake();
    });
    on("pointermove", (e) => {
      const r = c.getBoundingClientRect(), f = this.fingers.get(e.pointerId);
      if (e.pointerType === "mouse") {
        this.lean.tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
        this.lean.ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
        this.wake();
      }
      if (!f) return;
      const dx = e.clientX - f.x, dy = e.clientY - f.y;
      f.x = e.clientX;
      f.y = e.clientY;
      if (this.fingers.size === 2) {
        const now = this.spread();
        if (Math.abs(now - this.pinch) > 26) {
          this.setFar(now < this.pinch);
          this.pinch = now;
        }
        return;
      }
      const h = this.held;
      if (!h) return;
      h.moved += Math.hypot(dx, dy);
      if (h.moved < 6) return;
      const dt = Math.max(8, e.timeStamp - h.at);
      h.at = e.timeStamp;
      h.vx = h.vx * 0.6 + (dx / dt) * 0.4;
      h.vy = h.vy * 0.6 + (dy / dt) * 0.4;
      this.push(dx, dy);
      this.hold(false);
      this.idleAt = performance.now();
      this.wake();
    });
    const up = (e: PointerEvent) => {
      this.fingers.delete(e.pointerId);
      const h = this.held;
      this.held = null;
      if (!h || e.type === "pointercancel") return this.wake();
      if (h.moved < 6) this.press(e);
      else if (e.timeStamp - h.at < 90) {
        // It keeps going the way it was let go of, and stops on a book.
        this.push(clamp(h.vx, -4, 4) * 260, clamp(h.vy, -4, 4) * 260);
        this.hold(false);
      }
      this.idleAt = 0;
      this.wake();
    };
    on("pointerup", up);
    on("pointercancel", up);
    on("wheel", (e) => {
      e.preventDefault();
      if (e.ctrlKey) return this.setFar(e.deltaY > 0);
      const k = e.deltaMode === 1 ? 24 : 1, d = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * k;
      // The tower and the rings spin under a scroll; the wheel rolls.
      if (this.look === "wheel" && Math.abs(e.deltaY) >= Math.abs(e.deltaX)) this.to.row += clamp(d, -240, 240) / 110;
      else this.to.col += clamp(d, -240, 240) / 70;
      this.hold(false);
      this.idleAt = performance.now();
      this.wake();
    }, { passive: false });
    on("webglcontextlost" as "pointerdown", (e) => {
      e.preventDefault();
      this.opts.onLost?.();
    });
  }
  private spread() {
    const [a, b] = [...this.fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  private press(e: PointerEvent) {
    if (!this.covers) return;
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), this.camera);
    this.covers.boundingSphere = null;
    const hit = this.ray.intersectObject(this.covers)[0];
    if (hit?.instanceId === undefined) return;
    const slot = this.slotOf[hit.instanceId]!;
    if (this.farTo) this.setFar(false);
    if (slot === this.pick) this.opts.onOpen?.();
    else this.go(slot);
  }

  /* ── drawing ── */

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.size = { w, h };
    this.renderer.setPixelRatio(sceneDpr(1.5, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // The words' part of the page is given up: the books stand in the middle of what is left.
    this.camera.setViewOffset(w, h, -this.side / 2, this.low / 2, w, h);
    const tall = w / h < 0.9;
    if (tall !== this.tall) {
      this.tall = tall;
      if (this.covers) {
        const slot = Math.max(0, this.pick);
        this.reform();
        this.stand(slot);
      }
    }
    this.wake();
    if (this.covers) this.draw(performance.now());
  }

  /** Where the camera stands: close on the chosen book, or back until everything is in. */
  private camera_(): Cam {
    const f = this.form, k = 2 * Math.tan((FOV * Math.PI) / 360), w = (this.size.w - this.side) / this.size.h, h = (this.size.h - this.low) / this.size.h;
    const near = Math.max(f.near.w / (k * w), (this.tall ? 5 : f.near.h) / (k * h)), whole = Math.max(f.whole.w / (k * w), f.whole.h / (k * h)) + f.whole.back * 0.4, a = ease(clamp(this.far, 0, 1));
    return { y: -middleOf(f, this.view) * -a, z: -f.whole.back * a, d: near + (whole - near) * a };
  }

  private loop = (now: number) => {
    this.raf = 0;
    if (this.gone || !this.shown) return;
    this.guard.frame(now);
    const busy = this.move(Math.min(0.05, (now - this.last) / 1000), now), idle = !this.opts.still;
    this.last = now;
    const lite = busy ? 0 : liteStep();
    if ((this.dirty || busy || idle) && now - this.drawn >= lite) {
      this.dirty = false;
      this.draw(now);
    }
    if (busy || idle || this.dirty || this.atlas?.waiting) this.raf = requestAnimationFrame(this.loop);
  };

  private move(dt: number, now: number): boolean {
    const v = this.view, t = this.to;
    if (!this.opts.still) v.t += dt;
    if (!this.covers) return false;
    // Let go of and at rest: it settles on a book.
    const free = !this.held && (!this.idleAt || now - this.idleAt > 130);
    if (free) this.hold(true);
    const k = 1 - Math.exp(-dt * (this.held ? 22 : 7)), dr = (t.row - v.row) * k, dc = (t.col - v.col) * k;
    v.row += dr;
    v.col += dc;
    const gone = Math.hypot(t.row - v.row, t.col - v.col);
    if (gone < 0.0006) Object.assign(v, t);
    this.speed = Math.hypot(dr * Math.min(3, this.form.per), dc) / Math.max(dt, 0.001);
    const a = this.far;
    this.far += (this.farTo - this.far) * (1 - Math.exp(-dt * (this.opts.still ? 14 : this.fly < 1 ? 1.7 : 3.4)));
    if (Math.abs(this.farTo - this.far) < 0.0008) this.far = this.farTo;
    // The chosen cover comes out as it slows, and stays in while the whole is looked at.
    const open = this.held && this.held.moved > 6 ? 0.25 : clamp(1.15 - this.speed / 3.2, 0, 1) * (1 - 0.75 * ease(clamp(this.far, 0, 1)));
    const o = v.open;
    v.open += (open - v.open) * (1 - Math.exp(-dt * (this.opts.still ? 30 : 6.5)));
    if (Math.abs(open - v.open) < 0.001) v.open = open;
    if (this.fly < 1) this.fly = Math.min(1, this.fly + dt / (FLY + STAGGER));
    const l = this.lean;
    l.x += (l.tx - l.x) * (1 - Math.exp(-dt * 5));
    l.y += (l.ty - l.y) * (1 - Math.exp(-dt * 5));
    const slot = indexOf(this.form, t.row, t.col);
    if (slot !== this.pick) {
      this.pick = slot;
      this.opts.onPick(slot);
    }
    this.wantHero(gone < 0.4 && free ? this.order[slot]! : -1);
    return gone > 0 || Math.abs(a - this.far) > 0 || Math.abs(o - v.open) > 0 || this.fly < 1 || !!this.held || Math.abs(l.tx - l.x) + Math.abs(l.ty - l.y) > 0.002;
  }

  /** The chosen cover at its full size, over its small copy. */
  private wantHero(id: number) {
    if (id < 0 || id === this.heroOf) return;
    this.heroOf = id;
    const b = this.books[id]!;
    this.hero.visible = false;
    if (!b.cover) return;
    void loadImage(sized(b.cover, 800)).then((img) => {
      if (this.gone || this.heroOf !== id || img.naturalWidth < 40) return;
      const c = document.createElement("canvas"), px = Math.min(1024, Math.min(img.naturalWidth, img.naturalHeight)), s = Math.min(img.naturalWidth, img.naturalHeight);
      c.width = c.height = px;
      c.getContext("2d")!.drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, px, px);
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      this.heroMap?.dispose();
      this.heroMap = map;
      const mat = this.hero.material as THREE.ShaderMaterial;
      mat.uniforms.uMap!.value = map;
      this.say(this.hero.geometry, 0, b, [0, 0]);
      this.hero.visible = true;
      this.wake();
    }, () => {});
  }

  private picture(l: Look): THREE.Texture | null {
    const has = this.pictures.get(l);
    if (has) return has.image ? has : null;
    const t = new THREE.Texture();
    this.pictures.set(l, t);
    loadImage(PLACE_AT(l)).then((img) => {
      if (this.gone) return;
      t.image = img;
      t.colorSpace = THREE.SRGBColorSpace;
      t.minFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      this.wake();
    }, () => {});
    return null;
  }

  private draw(now: number) {
    if (this.gone || !this.covers) return;
    this.drawn = now;
    this.atlas?.flush(now);
    const f = this.form, v = this.view, fly = this.fly * (FLY + STAGGER), n = this.books.length, W = this.world, lean = this.lean;
    const says = this.covers.geometry.attributes.aSay as THREE.InstancedBufferAttribute, on = this.from ? ease(clamp((fly - 0.5) / FLY, 0, 1)) : 1;
    for (let id = 0; id < n; id++) {
      const slot = this.slotOf[id]!, p = placeOf(f, slot, v, this.p), big = (p.size - 1) / (CHOSEN.size - 1);
      this.q.setFromEuler(this.e.set(p.pitch - lean.y * 0.16 * big, p.yaw + lean.x * 0.24 * big, 0));
      let x = p.x, y = p.y, z = p.z, size = p.size;
      if (this.from) {
        const o = id * 8, F = this.from, wait = ((slot * 0.618) % 1) * STAGGER, k = ease(clamp((fly - wait) / FLY, 0, 1)), arc = Math.sin(k * Math.PI);
        if (k < 1) {
          this.q2.set(F[o + 3]!, F[o + 4]!, F[o + 5]!, F[o + 6]!);
          this.q.copy(this.q2.slerp(this.q, k));
          // Out and round on the way over, so they pass each other instead of through.
          const g = id * 2.4;
          x = F[o]! + (x - F[o]!) * k + Math.sin(g) * arc * 1.6;
          y = F[o + 1]! + (y - F[o + 1]!) * k + Math.cos(g) * arc * 1.6;
          z = F[o + 2]! + (z - F[o + 2]!) * k + arc * (0.4 + (id % 5) * 0.3) * (z > -2 ? 0.3 : 1);
          size = F[o + 7]! + (size - F[o + 7]!) * k;
        }
      }
      W.set([x, y, z, this.q.x, this.q.y, this.q.z, this.q.w, size], id * 8);
      const hide = this.hero.visible && id === this.heroOf;
      this.m.compose(this.v.set(x, y, z), this.q, this.s.setScalar(size));
      if (hide) {
        this.hero.setMatrixAt(0, this.m);
        this.hero.instanceMatrix.needsUpdate = true;
        (this.hero.geometry.attributes.aSay as THREE.InstancedBufferAttribute).setZ(0, big).needsUpdate = true;
        this.m.makeScale(0, 0, 0);
      }
      this.covers.setMatrixAt(id, this.m);
      says.setZ(id, big);
    }
    if (this.fly >= 1) this.from = null;
    this.covers.instanceMatrix.needsUpdate = says.needsUpdate = true;

    const cam = this.camera_();
    if (this.camFrom && this.fly < 1) {
      const k = ease(clamp(fly / (FLY + STAGGER), 0, 1));
      for (const a of ["y", "z", "d"] as const) cam[a] = this.camFrom[a] + (cam[a] - this.camFrom[a]) * k;
    } else this.camFrom = null;
    this.cam = cam;
    const c = this.camera, a = clamp(this.far, 0, 1), up = (this.look === "orrery" ? 0.1 : 0.02) + a * (this.look === "orrery" ? 0.3 : 0.06), round = this.look === "wheel" ? -0.16 - a * (this.tall ? 0.24 : 0.42) : 0;
    const ax = round + lean.x * 0.05, ay = up - lean.y * 0.03;
    c.position.set(Math.sin(ax) * Math.cos(ay) * cam.d, cam.y + Math.sin(ay) * cam.d, cam.z + Math.cos(ax) * Math.cos(ay) * cam.d);
    c.lookAt(0, cam.y, cam.z);

    this.rail.update(f, v, on);
    this.drum.update(f, v, on);
    const R = f.radius, sun = this.look === "orrery" ? on : this.was === "orrery" ? 1 - on : 0, core = this.look === "tower" ? on : this.was === "tower" ? 1 - on : 0;
    for (const [mesh, k, w, h] of [[this.core, core, R * 2.3, 26], [this.sun, sun, R * 3.2, R * 3.2]] as const) {
      mesh.visible = k > 0.01;
      mesh.position.set(0, mesh === this.core ? 0 : 0, -R);
      mesh.scale.set(w, h, 1);
      if (mesh === this.sun) mesh.quaternion.copy(c.quaternion);
      else mesh.rotation.y = Math.atan2(c.position.x, c.position.z + R);
      const u = (mesh.material as THREE.ShaderMaterial).uniforms;
      u.uT!.value = v.t;
      u.uOn!.value = k * (mesh === this.core ? 0.15 : 0.62);
      u.uUp!.value = -(v.row + v.col / f.per) * PITCH_UP;
    }
    for (const mesh of [this.covers, this.hero]) {
      const u = (mesh.material as THREE.ShaderMaterial).uniforms;
      (u.uFog!.value as THREE.Vector2).set(cam.d * 0.98 + a * R, cam.d + R * (2.3 + a) + 3);
      (u.uAir!.value as THREE.Color).set(AIR[this.look]);
      (u.uSun!.value as THREE.Vector3).set(0, 0, -R);
      u.uWarm!.value = Math.max(sun, core * 0.55);
    }
    const d = this.dust.material.uniforms;
    d.uT!.value = v.t;
    d.uTurn!.value = this.look === "wheel" ? (v.row / f.rows) * Math.PI * 2 : this.look === "tower" ? (v.col / f.per) * Math.PI * 2 : 0;
    d.uPx!.value = this.renderer.getPixelRatio() * (this.size.h / 900);
    const mix = d.uMix!.value as THREE.Vector3, kind = (l: Look) => (this.look === l ? on : this.was === l && this.look !== this.was ? 1 - on : 0);
    mix.set(kind("tower"), kind("wheel"), kind("orrery"));
    if (this.look === this.was) mix.set(+(this.look === "tower"), +(this.look === "wheel"), +(this.look === "orrery"));
    (d.uSize!.value as THREE.Vector3).setComponent(["tower", "wheel", "orrery"].indexOf(this.look), R);
    this.setPlace(on);
    this.renderer.render(this.scene, c);
  }

  /** The picture behind, filling the page whatever its shape, and drifting a little against the books. */
  private setPlace(on: number) {
    const u = this.place.material.uniforms, A = this.picture(this.was), B = this.picture(this.look), v = this.view, f = this.form, asp = this.size.w / this.size.h, z = 1 - 0.12 * ease(clamp(this.far, 0, 1)) ;
    const fit = (t: THREE.Texture | null, at: THREE.Vector4) => {
      if (!t) return;
      const img = t.image as HTMLImageElement, r = img.naturalWidth / img.naturalHeight, w = (asp > r ? 1 : asp / r) * 0.88 * (2 - z), h = (asp > r ? r / asp : 1) * 0.88 * (2 - z), k = 1 - Math.min(1, h), kx = 1 - Math.min(1, w);
      const low = f.look === "tower" ? (v.row * f.per + v.col) / Math.max(1, f.n - 1) - 0.5 : 0;
      at.set(Math.min(1, w), Math.min(1, h), clamp(this.lean.x * 0.02, -kx / 2, kx / 2) + (this.side / this.size.w) * -0.0, clamp(-low * k * 0.9 - this.lean.y * 0.01, -k / 2, k / 2));
    };
    fit(A, u.uFitA!.value as THREE.Vector4);
    fit(B, u.uFitB!.value as THREE.Vector4);
    u.uA!.value = A;
    u.uB!.value = B;
    (u.uHas!.value as THREE.Vector2).set(A ? 1 : 0, B ? 1 : 0);
    u.uDim!.value = 0.62;
    u.uCross!.value = this.look === this.was ? 1 : on;
  }

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.watch.disconnect();
    this.unshot();
    for (const off of this.offs) off();
    this.atlas?.dispose();
    this.heroMap?.dispose();
    this.rail.dispose();
    this.drum.dispose();
    for (const t of this.pictures.values()) t.dispose();
    this.scene.environment?.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const x of m.material ? [m.material].flat() : []) x.dispose();
    });
    this.renderer.dispose();
  }
}
