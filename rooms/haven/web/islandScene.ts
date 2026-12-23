import * as THREE from "three";
import { liteStep } from "@ceo/engine/web/lite.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";
import { registerShotRender } from "@ceo/engine/web/screenshot.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import { roomLight } from "./finish.ts";
import { Flock } from "./islandBirds.ts";
import { STAND, traveller } from "./islandPieces.ts";
import { chart, tableMaterial, Waves, type Chart } from "./tideTable.ts";

/**
 * The Island page's table (#1367): the kitchen island in the dark with the Tide's chart on it, touched the way the real
 * one will be. A finger rings the water, a sweep of the hand turns the birds, a piece is picked up and set down, and the
 * fog lifts round it. A mouse stands in for a hand held over the table; every finger on a touch screen counts.
 *
 * World units are table depths: the picture is `long` by 1, its middle at the origin, y up. On an upright phone the table
 * is seen from its end. In the light version and under reduced motion it draws only while something it was asked to do
 * is still moving.
 */

export interface IslandOpts {
  /** The picture's length for its depth: the real island's, from the plan. */
  long: number;
  still: boolean;
  onLost?: () => void;
}

const TOP = 0.05, LIP = 0.075, TALL = 0.36, RING = 0.075, BIRDS = 26;
const FOV = 30;

interface Piece {
  mesh: THREE.Mesh;
  shade: THREE.Mesh;
  u: number;
  v: number;
  /** How far it is off the table, eased. */
  up: number;
  held: number | null;
}

export class IslandScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 60);
  private map: Chart;
  private mat: ReturnType<typeof tableMaterial>;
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
  private swing = { turn: 0, lift: 0, near: 1 };
  private keys: WasdPan;
  private guard: { frame: (now: number) => void };
  private off: (() => void)[] = [];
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
    this.map = chart(r, opts.long, small ? 640 : 1024);
    this.waves = new Waves(Math.round(88 * opts.long), 88);
    this.mat = tableMaterial(this.map.texture, opts.long, this.waves);
    this.mat.uniforms.dim.value = 1.35;
    this.flock = new Flock(BIRDS, opts.long);
    this.room();
    this.wings = this.birds();
    this.stand();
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
        zoom: (k) => this.nudge(() => (this.swing.near = Math.max(0.62, Math.min(1.15, this.swing.near * Math.exp(k))))),
        home: () => this.nudge(() => (this.swing = { turn: 0, lift: 0, near: 1 })),
      },
    });
    this.bind();
    const ro = new ResizeObserver(() => this.size());
    ro.observe(el);
    this.off.push(() => ro.disconnect(), registerShotRender(el, () => this.draw()));
    this.size();
    this.run();
  }

  /** The room in the dark: the countertop, the island under it with its green light, a little of the floor. */
  private room() {
    const { scene } = this, L = this.opts.long;
    const env = roomLight(this.renderer);
    scene.environment = env.texture;
    scene.environmentIntensity = 0.22;
    const stone = new THREE.CanvasTexture(veins());
    stone.colorSpace = THREE.SRGBColorSpace;
    stone.anisotropy = 8;
    const top = new THREE.MeshStandardMaterial({ map: stone, color: 0xa9abb2, roughness: 0.32 });
    const side = new THREE.MeshStandardMaterial({ color: 0xd9dade, roughness: 0.7 });
    const slab = new THREE.Mesh(new THREE.BoxGeometry(L + LIP * 2, TOP, 1 + LIP * 2), [top, top, top, top, top, top]);
    slab.position.y = -TOP / 2;
    const body = new THREE.Mesh(new THREE.BoxGeometry(L - 0.06, TALL, 0.94), side);
    body.position.y = -TOP - TALL / 2;
    const glow = new THREE.MeshBasicMaterial({ map: fall(), color: 0x1fe06a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const wash = (w: number, x: number, z: number, turn: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, TALL), glow);
      m.position.set(x, -TOP - TALL / 2, z);
      m.rotation.y = turn;
      scene.add(m);
    };
    wash(L - 0.06, 0, 0.472, 0);
    wash(0.94, L / 2 - 0.028, 0, Math.PI / 2);
    wash(0.94, -L / 2 + 0.028, 0, -Math.PI / 2);
    // The picture's light on the stone round it.
    const spill = new THREE.MeshBasicMaterial({ map: halo(L), color: 0xaebfe0, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
    const round = new THREE.Mesh(new THREE.PlaneGeometry(L + LIP * 2, 1 + LIP * 2), spill);
    round.rotation.x = -Math.PI / 2;
    round.position.y = 0.0006;
    const picture = new THREE.Mesh(new THREE.PlaneGeometry(L, 1), this.mat);
    picture.rotation.x = -Math.PI / 2;
    picture.position.y = 0.0015;
    picture.renderOrder = 1;
    scene.add(slab, body, round, picture);
    // The kitchen's few warm lights a long way off, and the light the picture throws back up at what stands on it.
    const lamp = new THREE.DirectionalLight(0xffe6c8, 1.5);
    lamp.position.set(-1.6, 2.2, -2.6);
    const cool = new THREE.DirectionalLight(0xe6ecf8, 1.9);
    cool.position.set(2.4, 3, 2.2);
    scene.add(lamp, cool, new THREE.HemisphereLight(0x565b66, 0xd6dce8, 1));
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

  /** The pieces, printed in grey, each with the soft dark it stands in. */
  private stand() {
    const grey = new THREE.MeshStandardMaterial({ color: 0xc3c6cc, roughness: 0.55, metalness: 0.05 });
    const soft = new THREE.MeshBasicMaterial({ map: dot(), color: 0x000000, transparent: true, opacity: 0.75, depthWrite: false });
    const flat = new THREE.PlaneGeometry(0.2, 0.2);
    for (const p of STAND) {
      const mesh = new THREE.Mesh(traveller(p.kind, 0.21), grey), shade = new THREE.Mesh(flat, soft);
      mesh.rotation.y = p.face;
      shade.rotation.x = -Math.PI / 2;
      shade.renderOrder = 2;
      this.scene.add(shade, mesh);
      this.pieces.push({ mesh, shade, u: p.u, v: p.v, up: 0, held: null });
      this.waves.seen(p.u, p.v, 26);
    }
  }

  /* ── what the page asks ── */

  setFog(on: boolean) {
    this.fogTo = on ? 1 : 0;
    if (this.opts.still) this.fog = this.fogTo;
    this.wake();
  }

  setBirds(on: boolean) {
    this.birdsOn = on;
    this.wake();
  }

  /** The pieces back where they started, and the fog closed again where they had been. */
  reset() {
    this.waves.forget();
    this.pieces.forEach((p, i) => {
      Object.assign(p, { u: STAND[i]!.u, v: STAND[i]!.v, held: null });
      this.waves.press(p.u, p.v, 0.3, 4);
      this.waves.seen(p.u, p.v, 26);
    });
    this.wake();
  }

  setShown(on: boolean) {
    this.shown = on;
    if (on) this.wake();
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
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), L = this.opts.long;
    const aim = (e: PointerEvent) => {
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
    const mid = new THREE.Vector3();
    const under = () => {
      let best: Piece | null = null, near = 0.1;
      for (const p of this.pieces) {
        if (p.held !== null) continue;
        const d = ray.ray.distanceToPoint(mid.copy(p.mesh.position).setY(0.1));
        if (d < near) [best, near] = [p, d];
      }
      return best;
    };
    const on = (k: "pointerdown" | "pointermove" | "pointerup" | "pointercancel" | "pointerleave", f: (e: PointerEvent) => void) => {
      el.addEventListener(k, f);
      this.off.push(() => el.removeEventListener(k, f));
    };
    on("pointerdown", (e) => {
      aim(e);
      const p = under(), h = table();
      if (!p && !h) return;
      el.setPointerCapture?.(e.pointerId);
      if (p) p.held = e.pointerId;
      else if (h) this.waves.press(h.x / L, h.y, 1.1, 3);
      if (h) this.hands.set(e.pointerId, { ...h, down: true });
      this.wake();
    });
    on("pointermove", (e) => {
      aim(e);
      const h = table(), was = this.hands.get(e.pointerId), p = this.pieces.find((q) => q.held === e.pointerId);
      if (!h) {
        if (!p) this.hands.delete(e.pointerId);
        return;
      }
      const down = !!was?.down;
      if (p) {
        const u = Math.max(0.03, Math.min(0.97, h.x / L)), v = Math.max(0.06, Math.min(0.94, h.y));
        const go = Math.hypot((u - p.u) * L, v - p.v);
        if (go > 0.004) {
          p.mesh.rotation.y = Math.atan2(-(u - p.u) * L, v - p.v);
          this.waves.press(u, v, Math.min(0.5, go * 6), 3);
          this.waves.seen(u, v, 26);
          Object.assign(p, { u, v });
        }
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
      const p = this.pieces.find((q) => q.held === e.pointerId);
      if (p) {
        p.held = null;
        this.waves.press(p.u, p.v, 0.7, 4);
      }
      const h = this.hands.get(e.pointerId);
      if (h && e.pointerType === "mouse" && e.type === "pointerup") h.down = false;
      else this.hands.delete(e.pointerId);
      this.wake();
    };
    for (const k of ["pointerup", "pointercancel", "pointerleave"] as const) on(k, end);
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
    this.camera.aspect = w / h;
    this.aim();
    this.wake();
  }

  /** The whole countertop in the frame: from the stools' side, or from its end on an upright screen. */
  private aim() {
    const L = this.opts.long, c = this.camera, upright = c.aspect < 0.95;
    const turn = (upright ? Math.PI / 2 : 0) + this.swing.turn, tilt = upright ? 0.74 : 0.62;
    const dir = new THREE.Vector3(Math.sin(turn) * Math.sin(tilt), Math.cos(tilt), Math.cos(turn) * Math.sin(tilt));
    const X = L / 2 + LIP, Z = 0.5 + LIP, p = new THREE.Vector3();
    // Room above for the words, below for the buttons.
    const h = this.el.clientHeight, box = upright ? { x: 0.94, lo: -1 + 252 / h, hi: 1 - 272 / h } : { x: 0.92, lo: -0.72, hi: 0.78 };
    const span = (r: number, y: number) => {
      c.position.copy(dir).multiplyScalar(r);
      c.lookAt(0, 0, 0);
      c.setViewOffset(1, 1, 0, y, 1, 1);
      c.updateProjectionMatrix();
      c.updateMatrixWorld();
      let x = 0, lo = 9, hi = -9;
      for (const [a, b, d] of [[-X, 0, -Z], [X, 0, -Z], [-X, 0, Z], [X, 0, Z], [-X, -0.2, Z], [X, -0.2, Z], ...this.pieces.map((q) => [(q.u - 0.5) * L, 0.22, 0.5 - q.v])]) {
        p.set(a!, b!, d!).project(c);
        x = Math.max(x, Math.abs(p.x));
        lo = Math.min(lo, p.y);
        hi = Math.max(hi, p.y);
      }
      return { x, lo, hi };
    };
    let a = 1.2, b = 30;
    for (let i = 0; i < 28; i++) {
      const r = (a + b) / 2, s = span(r, 0);
      if (s.x <= box.x && s.hi - s.lo <= box.hi - box.lo) b = r;
      else a = r;
    }
    const s = span(b, 0), shift = ((box.hi + box.lo) / 2 - (s.hi + s.lo) / 2) / 2;
    span(b * this.swing.near, shift);
  }

  /* ── frames ── */

  /** Whether anything still moves that it was asked for (all the light version draws for). */
  private busy() {
    return this.dirty || this.waves.energy > 0.002 || this.fog !== this.fogTo || this.pieces.some((p) => p.held !== null || p.up > 0.001) || !!this.keys?.keys;
  }

  private run() {
    if (this.raf || this.gone || !this.shown) return;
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
    this.waves.step(dt);
    if (this.birdsOn && (!this.opts.still || [...this.hands.values()].some((h) => h.down))) this.flock.step(dt, [...this.hands.values()], this.t);
    for (const p of this.pieces) p.up += ((p.held !== null ? 1 : 0) - p.up) * Math.min(1, dt * 12);
    this.draw();
  };

  private draw() {
    const { o, wings } = this, L = this.opts.long, u = this.mat.uniforms;
    u.t.value = this.t;
    u.fog.value = this.fog * this.fog * (3 - 2 * this.fog);
    this.pieces.forEach((p, i) => {
      const x = (p.u - 0.5) * L, z = 0.5 - p.v;
      p.mesh.position.set(x, 0.002 + p.up * 0.05, z);
      p.shade.position.set(x, 0.003, z + p.up * 0.02);
      p.shade.scale.setScalar(1 + p.up * 0.35);
      u.pieces.value[i]!.set(p.u, p.v, RING);
    });
    wings.visible = this.birdsOn;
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

  dispose() {
    this.gone = true;
    cancelAnimationFrame(this.raf);
    this.keys.dispose();
    this.off.splice(0).forEach((f) => f());
    this.waves.dispose();
    this.map.dispose();
    this.scene.traverse((m) => {
      if (!(m instanceof THREE.Mesh)) return;
      (m.geometry as THREE.BufferGeometry).dispose();
      for (const x of [m.material as THREE.Material].flat()) {
        (x as THREE.MeshBasicMaterial).map?.dispose();
        x.dispose();
      }
    });
    this.renderer.dispose();
  }
}

/* ── pictures drawn here, none downloaded ── */

function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  if (x) draw(x);
  return c;
}

/** White stone with a few faint grey veins. */
const veins = () =>
  canvas(1024, 512, (x) => {
    x.fillStyle = "#e9e9ea";
    x.fillRect(0, 0, 1024, 512);
    let seed = 5;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.filter = "blur(1.2px)";
    for (let i = 0; i < 26; i++) {
      let px = rnd() * 1024, py = rnd() * 512, a = rnd() * 6.3;
      x.strokeStyle = `rgba(126,130,140,${0.08 + rnd() * 0.16})`;
      x.lineWidth = 0.6 + rnd() * 2;
      x.beginPath();
      x.moveTo(px, py);
      for (let k = 0; k < 30; k++) {
        a += (rnd() - 0.5) * 0.7;
        x.lineTo((px += Math.cos(a) * 14), (py += Math.sin(a) * 9));
      }
      x.stroke();
    }
  });

const fall = () => {
  const t = new THREE.CanvasTexture(
    canvas(4, 128, (x) => {
      const g = x.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, "#fff");
      g.addColorStop(0.25, "#777");
      g.addColorStop(1, "#080808");
      x.fillStyle = g;
      x.fillRect(0, 0, 4, 128);
    }),
  );
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

/** Bright along the picture's edge, gone at the countertop's. */
const halo = (long: number) =>
  new THREE.CanvasTexture(
    canvas(512, Math.round((512 * (1 + LIP * 2)) / (long + LIP * 2)), (x) => {
      const { width: w, height: h } = x.canvas, pad = (LIP / (long + LIP * 2)) * w;
      x.fillStyle = "#000";
      x.fillRect(0, 0, w, h);
      x.filter = `blur(${pad * 0.45}px)`;
      x.fillStyle = "#fff";
      x.fillRect(pad, pad, w - pad * 2, h - pad * 2);
    }),
  );

const dot = () =>
  new THREE.CanvasTexture(
    canvas(64, 64, (x) => {
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.55, "rgba(255,255,255,.7)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
    }),
  );
