import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Ease, Kit } from "@ceo/engine/web/kit3d.ts";
import { liteStep } from "@ceo/engine/web/lite.ts";
import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import { FLOORS, type Floor } from "../data/floors.ts";
import { BASE, fill, furnish, paintScreen, type Filled, type Room, type Rooms, type TowerFacts } from "./towerFloors.ts";
import { skyAt } from "./towerSky.ts";
import { buildShell, climb, FH, HAZE, stuff, type Shell, type Stuff } from "./towerShell.ts";

/**
 * Runs the Spire (#1374): the whole tower from outside, or one of its floors, with the lift riding to wherever the
 * camera goes. Plain three.js, no React. The page (Spire.tsx) owns the words and the controls.
 */

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
/** What the pointer is on. */
export interface Tip {
  name: string;
  says: string;
}
const FOV = 28;
interface View {
  y: number;
  z: number;
  w: number;
  h: number;
  turn: number;
  tilt: number;
}
const inside = (id: Room, turn: number, tilt: number): View => ({ y: BASE[id] + FH / 2 - 0.45, z: -2, w: 14.6, h: 6.3, turn, tilt });
const VIEWS: Record<Floor, View> = {
  tower: { y: 24.5, z: -4, w: 26, h: 59, turn: -0.4, tilt: -0.05 },
  ideas: inside("ideas", 0.1, 0.05),
  show: inside("show", -0.07, 0.06),
  invoices: inside("invoices", 0.12, 0.07),
  costs: inside("costs", -0.12, 0.06),
};
/** On a phone, or any low window: the four floors and the crown, without the needle. */
const LOW: View = { ...VIEWS.tower, y: 18.6, w: 24, h: 42 };

export class TowerScene {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 600);
  private readonly kit = new Kit();
  private readonly haze = new THREE.Fog(HAZE, 150, 380);
  private readonly env: THREE.Texture;
  private readonly mats: Stuff;
  private readonly shell: Shell;
  private readonly rooms: Rooms;
  private readonly key = new THREE.SpotLight(0xffe3b8, 900, 60, 0.62, 0.8, 1.7);
  private readonly lamps: Partial<Record<Room, THREE.PointLight>> = {};
  private readonly air = new THREE.HemisphereLight();
  private readonly sun = new THREE.DirectionalLight();
  private readonly cool = new THREE.DirectionalLight();
  private readonly ring: THREE.Mesh;
  private marked: string | null = null;
  private live: { kit: Kit; it: Filled; t: Ease } | null = null;
  private facts: TowerFacts | null = null;
  private factsKey = "";
  private at: Floor = "tower";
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
  private rolled = 0;
  private rolledAt = -9;
  private readonly cy: Ease;
  private readonly cz: Ease;
  private readonly turn: Ease;
  private readonly tilt: Ease;
  private readonly dist = new Ease(170, 1.9);
  private readonly lift = new Ease(0, 1.9);
  private readonly swing = { turn: 0, tilt: 0, zoom: 0, at: -99 };
  private readonly turnBy = new Ease(0, 6);
  private readonly tiltBy = new Ease(0, 6);
  private readonly zoomBy = new Ease(0, 6);
  private readonly grab = { held: false, x: 0, y: 0, moved: 0 };
  private keys: WasdPan | null = null;
  private readonly off: (() => void)[] = [];

  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly hooks: { onGo: (f: Floor) => void; onPick: (id: string) => void; onOver: (tip: Tip | null, x: number, y: number) => void },
    private readonly still: boolean,
  ) {
    const v = VIEWS.tower;
    this.cy = new Ease(v.y, 2.1);
    this.cz = new Ease(v.z, 2.1);
    this.turn = new Ease(v.turn - 0.35, 1.7);
    this.tilt = new Ease(v.tilt, 1.9);
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(canvasDpr());
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.1;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    const pm = new THREE.PMREMGenerator(this.gl);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    this.scene.background = new THREE.Color(HAZE);
    this.scene.fog = this.haze;
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.32;
    this.mats = stuff(this.kit);
    this.shell = buildShell(this.kit, this.mats, this.scene);
    this.rooms = furnish(this.kit, this.mats, this.scene);
    for (const { o, go } of this.rooms.picks) o.userData.go = go;
    this.ring = this.kit.mesh(new THREE.TorusGeometry(1, 0.035, 8, 64).rotateX(Math.PI / 2), this.kit.keep(new THREE.MeshBasicMaterial({ color: 0xffdf9e })), 0, 0, 0, this.scene, false);
    this.ring.visible = false;
    this.light();
    this.setTime(new Date());
    paintScreen(this.rooms.screen, null);
    this.bind();
    this.resize();
    this.raf = requestAnimationFrame(this.tick);
  }

  private light() {
    const s = this.scene;
    // The sun (or the moon) low on the left, and the open sky on the right; setTime colours them.
    this.sun.position.set(-40, 14, 26);
    this.cool.position.set(34, 30, 16);
    s.add(this.air, this.sun, this.cool);
    for (const [id, color] of [["costs", 0xff9a55], ["invoices", 0xffd9a0], ["show", 0xffb27c], ["ideas", 0xffe0b0]] as const) {
      const l = new THREE.PointLight(color, 34, 13, 1.6);
      l.position.set(0, BASE[id] + 4.4, -2.6);
      s.add(l);
      this.lamps[id] = l;
    }
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(2048, 2048);
    this.key.shadow.bias = -0.0005;
    this.key.shadow.normalBias = 0.03;
    this.key.shadow.radius = 5;
    this.key.shadow.camera.near = 4;
    this.key.shadow.camera.far = 60;
    s.add(this.key, this.key.target);
  }

  /* ── what's real ── */

  set(f: TowerFacts) {
    const key = JSON.stringify(f);
    if (key === this.factsKey) return;
    this.factsKey = key;
    this.facts = f;
    this.put(f);
    // The signs are drawn again once their face has loaded.
    void document.fonts?.load('500 40px "Jost Variable"').then((got) => got.length && !this.dead && this.facts === f && this.put(f, false));
  }
  private put(f: TowerFacts, fresh = true) {
    const old = this.live, kit = new Kit(), it = fill(kit, this.mats, f), t = fresh ? new Ease(0, 1.6) : (old?.t ?? new Ease(0, 1.6));
    for (const { o, go } of it.picks) o.userData.go = go;
    this.live = { kit, it, t };
    this.scene.add(it.group);
    old?.it.group.removeFromParent();
    old?.kit.dispose();
    paintScreen(this.rooms.screen, f);
    this.mark(this.marked);
    this.shade = 60;
  }

  /** The hour outside: the sky, the clouds, the stone and the light on them. */
  setTime(when: Date) {
    const q = skyAt(when);
    this.shell.paint(q);
    this.shell.beacon.material.opacity = 0.12 + 0.88 * Math.min(1, q.stars * 1.2);
    this.haze.color.set(q.haze);
    (this.scene.background as THREE.Color).set(q.haze);
    this.air.color.set(q.over);
    this.air.groundColor.set(q.under);
    this.air.intensity = q.ambient;
    this.sun.color.set(q.sun);
    this.sun.intensity = q.sunlight;
    this.cool.color.set(q.cool);
    this.cool.intensity = q.coolth;
  }
  /** A gold ring round the thing in hand. */
  mark(id: string | null) {
    this.marked = id;
    const it = id ? this.live?.it.things.get(id) : undefined;
    this.ring.visible = !!it;
    if (!it) return;
    it.o.updateWorldMatrix(true, false);
    this.ring.position.setFromMatrixPosition(it.o.matrixWorld);
    this.ring.position.y += 0.03;
    this.ring.scale.set(it.r, 1, it.r);
  }

  /* ── hands ── */

  go(f: Floor) {
    if (f === this.at) return;
    this.at = f;
    Object.assign(this.swing, { turn: 0, tilt: 0, zoom: 0 });
    this.shade = 120;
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
  private readonly home = () => void Object.assign(this.swing, { turn: 0, tilt: 0, zoom: 0 });

  private bind() {
    const el = this.el, g = this.grab;
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      el.addEventListener(k, f as EventListener, o);
      this.off.push(() => el.removeEventListener(k, f as EventListener));
    };
    this.keys = wasdPan({
      el: el.parentElement ?? el,
      bounds: () => null,
      origin: () => [0, 0],
      forward: () => [0, -1],
      reduce: this.still,
      enabled: () => this.shown,
      orbit: { turn: (r) => this.nudge(r, 0, 0), zoom: (z) => this.nudge(0, 0, z), home: this.home },
    });
    on("pointerdown", (e) => {
      Object.assign(g, { held: true, x: e.clientX, y: e.clientY, moved: 0 });
      this.hooks.onOver(null, 0, 0);
      el.setPointerCapture(e.pointerId);
    });
    on("pointermove", (e) => {
      if (!g.held) {
        if (e.pointerType !== "mouse") return;
        const h = this.hit(e.clientX, e.clientY);
        el.style.cursor = h ? "pointer" : "";
        return this.hooks.onOver(h?.tip ?? null, e.clientX, e.clientY);
      }
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      Object.assign(g, { x: e.clientX, y: e.clientY, moved: g.moved + Math.abs(dx) + Math.abs(dy) });
      if (g.moved > 5) this.nudge(-dx * 0.005, dy * 0.004, 0);
    });
    const up = (e: PointerEvent) => {
      if (!g.held) return;
      g.held = false;
      if (g.moved > 8 || e.type === "pointercancel") return;
      const h = this.hit(e.clientX, e.clientY);
      if (!h) return;
      this.hooks.onGo(h.go);
      if (h.pick) this.hooks.onPick(h.pick);
    };
    on("pointerup", up);
    on("pointercancel", up);
    on("pointerleave", () => this.hooks.onOver(null, 0, 0));
    // The wheel rides the lift, one floor a turn.
    on("wheel", (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const now = performance.now() / 1000;
      if (now - this.rolledAt < 0.7) return;
      this.rolled = Math.sign(e.deltaY) === Math.sign(this.rolled) ? this.rolled + e.deltaY : e.deltaY;
      if (Math.abs(this.rolled) < 60) return;
      const i = FLOORS.findIndex((f) => f.id === this.at) + Math.sign(this.rolled), to = FLOORS[i];
      this.rolled = 0;
      if (!to) return;
      this.rolledAt = now;
      this.hooks.onGo(to.id);
    }, { passive: false });
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(el);
    this.off.push(() => ro.disconnect());
  }

  private nudge(turn: number, tilt: number, zoom: number) {
    const s = this.swing, out = this.at === "tower";
    s.turn = Math.max(out ? -0.75 : -0.42, Math.min(out ? 1.15 : 0.42, s.turn + turn));
    s.tilt = Math.max(-0.1, Math.min(0.34, s.tilt + tilt));
    s.zoom = Math.max(-0.12, Math.min(0.45, s.zoom + zoom * 0.5));
    s.at = this.t;
  }

  private hit(x: number, y: number): { go: Floor; pick: string | null; tip: Tip | null } | null {
    const b = this.el.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.cam);
    const at = [...this.rooms.picks, ...(this.live?.it.picks ?? [])].map((p) => p.o);
    let o: THREE.Object3D | null = ray.intersectObjects(at, true)[0]?.object ?? null, pick: string | null = null, tip: Tip | null = null;
    for (; o; o = o.parent) {
      pick ??= (o.userData.pick as string | undefined) ?? null;
      tip ??= (o.userData.tip as Tip | undefined) ?? null;
      const go = o.userData.go as Room | undefined;
      // From outside a tap only rides to the floor; on it, a tap picks the thing.
      if (go) return go !== this.at ? { go, pick: null, tip: { name: FLOORS.find((f) => f.id === go)!.name, says: this.facts?.signs[go] ?? "" } } : pick ? { go, pick, tip } : null;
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
    return this.grab.held || Math.abs(this.cy.v) + Math.abs(this.dist.v) > 0.05;
  }
  private draw() {
    if (this.shade > 0) {
      this.shade--;
      this.gl.shadowMap.needsUpdate = true;
    }
    this.gl.render(this.scene, this.cam);
  }

  private step(dt: number) {
    this.t += dt;
    const { still } = this, s = this.swing, out = this.at === "tower";
    this.keys?.step(dt);
    if (this.t - s.at > 9) this.home();
    // Stand back far enough that the floor, or the tower, fills what the words leave free.
    const { top, right, bottom, left } = this.ins;
    const fw = Math.max(80, this.W - left - right), fh = Math.max(80, this.H - top - bottom), half = Math.tan((FOV * Math.PI) / 360);
    const v = out && fh < 460 ? LOW : VIEWS[this.at];
    const need = Math.max((v.h * this.H) / fh, (v.w * this.H) / fw) / (2 * half);
    const cy = this.cy.to(v.y, dt, still), cz = this.cz.to(v.z, dt, still);
    const far = this.dist.to(need, dt, still) * (1 - this.zoomBy.to(s.zoom, dt, still));
    const sway = out && !still ? Math.sin(this.t * 0.07) * 0.07 : 0;
    const yaw = this.turn.to(v.turn, dt, still) + this.turnBy.to(s.turn, dt, still) + sway, tilt = this.tilt.to(v.tilt, dt, still) + this.tiltBy.to(s.tilt, dt, still);
    this.cam.position.set(Math.sin(yaw) * Math.cos(tilt) * far, cy + Math.sin(tilt) * far, cz + Math.cos(yaw) * Math.cos(tilt) * far);
    this.cam.lookAt(0, cy, cz);
    this.cam.setViewOffset(this.W, this.H, (right - left) / 2, (bottom - top) / 2, this.W, this.H);
    this.cam.updateMatrixWorld();
    // The haze starts behind the tower, however far off the camera stands.
    this.haze.near = far + 28;
    this.haze.far = far + 270;

    // The key light follows the camera: a floor's own lamp up close, a floodlight from outside.
    const close = Math.max(0, Math.min(1, (90 - far) / 55));
    this.key.position.set(-5 - 9 * (1 - close), cy + 5 + 10 * (1 - close), 13 + 22 * (1 - close));
    this.key.target.position.set(0, cy - 1, -3);
    this.key.intensity = 250 + 380 * (1 - close);

    const stop = out ? 0 : BASE[this.at as Room];
    this.shell.cab.position.y = this.lift.to(stop, dt, still);
    if (this.live) {
      const g = this.live.t.to(1, dt, still);
      for (const { o, to } of this.live.it.growers) o.scale.y = Math.max(0.001, to * g);
    }
    if (still) return;
    this.rooms.wheel.rotation.z = this.t * 0.09;
    this.shell.beacon.scale.setScalar(7 + Math.sin(this.t * 0.9) * 1.1);
    climb(this.shell.motes, this.t);
    for (const c of this.shell.clouds) c.position.x = c.userData.x + Math.sin(this.t * 0.03 * c.userData.go + c.userData.x) * 9;
  }

  /** Steps `seconds` on and draws once, for stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 20) this.step(1 / 20);
    this.shade = 1;
    this.draw();
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.keys?.dispose();
    for (const f of this.off) f();
    this.live?.kit.dispose();
    this.kit.dispose();
    this.env.dispose();
    this.key.shadow.dispose();
    this.gl.dispose();
  }
}
