import * as THREE from "three";
import { sceneDpr } from "@ceo/engine/web/phone.ts";
import { isLite, liteStep } from "@ceo/engine/web/lite.ts";
import { add, clamp, drawn, Ease, makeMats, studioLight, type Machine, type Mats } from "./machines/kit.ts";
import { dockstream, type DockstreamState } from "./machines/dockstream.ts";
import { granary, type GranaryState } from "./machines/granary.ts";
import { litterRobot, type LitterState } from "./machines/litterRobot.ts";
import { polar, type PolarState } from "./machines/polar.ts";
import { BOOTHS, boothX, frameBooth, isShort, lowerBy, SPAN, type Booth, type Poster } from "./petBooths.ts";
import type { HouseCat } from "./myshkaHouse.ts";
import type { CatPose } from "./catBrain.ts";

/**
 * The Pets page's stage: four painted studio sets in a row, one for each machine, its reading printed huge on the wall
 * behind it. From across the room all four show; picked, the camera walks up to one and the machine opens to show what
 * it holds. Myshka does his rounds in front of them. Everything drawn comes from a real reading; what a machine didn't
 * say is not drawn. docs/HOME-DEVICES.md, "The Pets page".
 */

export interface PetStates {
  dry: GranaryState | null;
  wet: PolarState | null;
  fountain: DockstreamState | null;
  litter: (LitterState & { cat: boolean }) | null;
}
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** How each machine is set on its stage: its size there (the small ones are drawn larger than life), its stand, its turn. */
const SET: Record<Booth, { k: number; stand: number; r: number; yaw: number; pitch: number }> = {
  dry: { k: 1.42, stand: 0.55, r: 2.2, yaw: 0.42, pitch: 0.16 },
  wet: { k: 1.5, stand: 0.9, r: 3.05, yaw: -0.3, pitch: 0.4 },
  fountain: { k: 1.5, stand: 0.9, r: 2.75, yaw: 0.34, pitch: 0.24 },
  litter: { k: 0.98, stand: 0, r: 0, yaw: -0.5, pitch: 0.3 },
};
const WALL_Z = -5;
/** How far the other sets slide away from the one that is open. */
const PUSH = 24;
const FONT = '"Big Shoulders Display Variable", "Big Shoulders Display", Impact, sans-serif';

/** The floor running up into the wall in one curve, one unit wide. */
function sweep(): THREE.BufferGeometry {
  const prof: [number, number][] = [[80, 0], [6, 0], [WALL_Z + 3, 0]];
  for (let i = 1; i <= 14; i++) {
    const a = (i / 14) * (Math.PI / 2);
    prof.push([WALL_Z + 3 - Math.sin(a) * 3, 3 - Math.cos(a) * 3]);
  }
  prof.push([WALL_Z, 60]);
  const pos: number[] = [], idx: number[] = [];
  prof.forEach(([z, y], i) => {
    pos.push(0, y, z, 1, y, z);
    if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2 - 1, i * 2 + 1, i * 2);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class PetStage {
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(20, 1, 1, 260);
  private mats: Mats;
  private env: { texture: THREE.Texture; dispose(): void };
  private sun: THREE.DirectionalLight;
  private machines: { dry: ReturnType<typeof granary>; wet: Machine<PolarState>; fountain: Machine<DockstreamState>; litter: Machine<LitterState> };
  private rigs = new Map<Booth, { root: THREE.Group; print: THREE.Mesh; low: Ease; wall: THREE.Mesh; spin: Ease; turn: number; in: number }>();
  private walls = new Map<Booth, { tex: THREE.CanvasTexture; mesh: THREE.Mesh; key: string }>();
  private trash: { dispose(): void }[] = [];
  private focus: Booth | null = null;
  /** The lines between the sets. Walking up to one, its paint pushes the others off to the sides. */
  private seams = [0, 1, 2, 3, 4].map((i) => new Ease(this.seamAt(i), 3.6));
  private push = BOOTHS.map((_, i) => new Ease(boothX(i), 3.6));
  private eyes = new THREE.Group();
  private cat: HouseCat | null = null;
  private catAt = { x: -SPAN / 2 - 4, z: 5.4, wait: 1.5, heading: Math.PI / 2, mode: "walk" as CatPose["mode"] };
  private catGoal = 0;
  private catHidden = false;
  private ins: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private view = { x: new Ease(0, 3.6), y: new Ease(7, 3.6), d: new Ease(110, 3.6), pitch: new Ease(0.1, 3.6), ox: new Ease(0, 4), oy: new Ease(0, 4) };
  private lean = { x: new Ease(0, 3), y: new Ease(0, 3), tx: 0, ty: 0 };
  private fresh = true;
  private W = 1;
  private H = 1;
  private t = 0;
  private last = 0;
  private slow = 0;
  private raf = 0;
  private timer = 0;
  private shown = false;
  private dirty = true;
  private dead = false;
  private ro: ResizeObserver;
  private off: (() => void)[] = [];

  constructor(private el: HTMLCanvasElement, private on: { onPick(b: Booth): void; onSwipe(by: 1 | -1): void }, private still: boolean) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.toneMapping = THREE.NeutralToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.setPixelRatio(sceneDpr());
    this.env = studioLight(this.gl);
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.62;
    this.mats = makeMats();
    this.sun = new THREE.DirectionalLight(0xfff1de, 1.9);
    this.sun.castShadow = true;
    const small = isLite() || el.clientWidth < 760;
    this.sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    this.sun.shadow.radius = 4;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    this.machines = { dry: granary(this.mats), wet: polar(this.mats), fountain: dockstream(this.mats), litter: litterRobot(this.mats) };
    for (const [i, b] of BOOTHS.entries()) this.build(b.id, i, b.paint, b.stand);
    this.glowEyes();
    this.bind();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    if (document.fonts) void document.fonts.load(`800 100px ${FONT}`).then(() => {
      for (const w of this.walls.values()) w.key = "";
      if (this.posters) this.setPosters(this.posters);
    }).catch(() => undefined);
    // The cat walks in once the rest is up; without his model the page is the same page.
    void import("./myshkaHouse.ts").then((m) => m.loadHouseCat()).then((c) => {
      if (this.dead) return c.dispose();
      this.cat = c;
      c.group.scale.multiplyScalar(9.5);
      c.group.traverse((o) => void (o.castShadow = true));
      if (this.still) {
        const a = this.catAt;
        a.x = 0;
        a.mode = "sit";
        a.heading = 0.4;
        a.wait = Infinity;
      }
      this.scene.add(c.group);
      this.wake();
    }).catch(() => undefined);
  }

  private keep<T extends { dispose(): void }>(o: T): T {
    this.trash.push(o);
    return o;
  }

  private build(id: Booth, i: number, paint: string, stand: string) {
    const wall = new THREE.Mesh(this.keep(sweep()), this.keep(new THREE.MeshStandardMaterial({ color: paint, roughness: 0.94, envMapIntensity: 1 })));
    wall.receiveShadow = true;
    wall.userData.booth = id;
    this.scene.add(wall);
    const s = SET[id], root = new THREE.Group();
    this.scene.add(root);
    if (s.stand) {
      const p = add(root, this.keep(new THREE.LatheGeometry([[0, 0], [s.r, 0], [s.r, s.stand - 0.06], [s.r - 0.06, s.stand], [0, s.stand]].map(([a, b]) => new THREE.Vector2(a, b)), 96)), this.keep(new THREE.MeshStandardMaterial({ color: stand, roughness: 0.9, emissive: stand, emissiveIntensity: 0.22 })));
      p.userData.booth = id;
    }
    const m = this.machines[id].group;
    m.scale.setScalar(s.k);
    m.position.y = s.stand;
    // The dry feeder's bowl reaches forward: its tower stands back so the pair is centred.
    if (id === "dry") m.children.forEach((c) => (c.position.z -= 0.9));
    m.rotation.y = s.yaw;
    m.traverse((o) => void (o.userData.booth = id));
    root.add(m);
    // The reading, printed on the wall.
    const tex = this.keep(drawn(1024, 1024, () => undefined));
    const print = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(9, 9)), this.keep(new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.95, depthWrite: false })));
    print.position.set(0, 8.7, WALL_Z + 0.02);
    print.receiveShadow = true;
    print.userData.booth = id;
    this.rigs.set(id, { root, print, low: new Ease(0, 3.6), wall, spin: new Ease(s.yaw, 7), turn: 0, in: this.still ? 1 : -0.12 * i });
    root.add(print);
    this.walls.set(id, { tex, mesh: print, key: "" });
  }

  /** Two eyes in the dark of the globe, when the Litter-Robot says the cat is in it. */
  private glowEyes() {
    const m = this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(0xd9ff8a).multiplyScalar(1.7) })), g = this.keep(new THREE.SphereGeometry(0.13, 16, 12));
    for (const x of [-0.24, 0.24]) {
      const e = new THREE.Mesh(g, m);
      e.position.set(x, 0, 0);
      e.scale.set(1, 0.85, 0.4);
      this.eyes.add(e);
    }
    this.eyes.position.set(0.1, 4.6, 0.7);
    this.eyes.visible = false;
    this.machines.litter.group.add(this.eyes);
  }

  /** Where line `i` stands: the outer two run on past the picture's edge. */
  private seamAt(i: number): number {
    const at = -SPAN / 2 + (SPAN / 4) * i, f = this.focus ? BOOTHS.findIndex((b) => b.id === this.focus) : -1;
    return i === 0 ? at - 90 : i === 4 ? at + 90 : f < 0 ? at : at + (i <= f ? -PUSH : PUSH);
  }

  private posters: Record<Booth, Poster> | null = null;
  setPosters(p: Record<Booth, Poster>) {
    this.posters = p;
    for (const b of BOOTHS) {
      const w = this.walls.get(b.id)!, q = p[b.id], key = `${q.name}|${q.big}|${q.small}`;
      if (w.key === key) continue;
      w.key = key;
      const cv = w.tex.image as HTMLCanvasElement, c = cv.getContext("2d");
      if (!c) continue;
      c.clearRect(0, 0, 1024, 1024);
      c.fillStyle = b.print;
      c.textBaseline = "alphabetic";
      // The word fills the wall: as wide as the set, or as tall as it may be.
      const long = q.big.length > 0;
      let size = 660;
      c.font = `800 ${size}px ${FONT}`;
      const m = c.measureText(q.big);
      size = Math.min(size, (size * 850) / Math.max(1, m.width));
      c.font = `800 ${size}px ${FONT}`;
      c.textAlign = "center";
      const cap = size * 0.8, base = 760;
      if (long) c.fillText(q.big, 512, base);
      c.font = `700 74px ${FONT}`;
      c.textAlign = "left";
      const wide = Math.max(c.measureText(q.name).width, 0), left = 512 - Math.min(850, c.measureText(q.name).width + 40 + c.measureText(q.small).width) / 2;
      const y = base - cap - 34;
      c.fillText(q.name, left, y);
      c.globalAlpha = 0.72;
      c.fillText(q.small, left + wide + 40, y);
      c.globalAlpha = 1;
      w.tex.needsUpdate = true;
    }
    this.wake();
  }

  set(s: PetStates) {
    const m = this.machines;
    m.dry.set(s.dry ?? { low: false, online: false, served: false });
    m.wet.set(s.wet ?? { front: null, lidOpen: false, online: false, full: [false, false, false] });
    m.fountain.set(s.fountain ?? { water: null, flowing: false, online: false });
    m.litter.set(s.litter ?? { drawer: null, litter: null, cycling: false, online: false, alert: false });
    this.eyes.visible = this.catHidden = !!s.litter?.cat;
    this.wake();
  }

  feed() {
    this.machines.dry.feed();
    this.wake();
  }

  setFocus(b: Booth | null) {
    if (b === this.focus) return;
    this.focus = b;
    for (const x of BOOTHS) this.machines[x.id].open(x.id === b);
    for (const r of this.rigs.values()) r.turn = 0;
    this.wake();
  }

  setInsets(i: Insets) {
    this.ins = i;
    this.wake();
  }

  setShown(on: boolean) {
    if (on === this.shown) return;
    this.shown = on;
    this.last = 0;
    this.stop();
    if (on) this.wake();
  }

  private stop() {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.timer);
    this.raf = this.timer = 0;
  }
  private wake() {
    this.dirty = true;
    if (this.shown && !this.raf && !this.timer && !this.dead) this.raf = requestAnimationFrame(this.tick);
  }

  private bind() {
    const el = this.el;
    const listen = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => {
      el.addEventListener(k, f as EventListener);
      this.off.push(() => el.removeEventListener(k, f as EventListener));
    };
    const h = { id: -1, x: 0, y: 0, moved: 0, dx: 0 };
    listen("pointerdown", (e) => {
      Object.assign(h, { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, dx: 0 });
      el.setPointerCapture(e.pointerId);
    });
    listen("pointermove", (e) => {
      const b = el.getBoundingClientRect();
      if (e.pointerType === "mouse" && !this.still) {
        this.lean.tx = ((e.clientX - b.left) / b.width - 0.5) * 2;
        this.lean.ty = ((e.clientY - b.top) / b.height - 0.5) * 2;
        this.wake();
      }
      if (h.id !== e.pointerId) return;
      const dx = e.clientX - h.x;
      h.x = e.clientX;
      h.dx += dx;
      h.moved += Math.abs(dx);
      // A mouse turns the machine; a finger's sideways swipe goes to the next one.
      if (this.focus && e.pointerType === "mouse") {
        this.rigs.get(this.focus)!.turn += dx * 0.009;
        this.wake();
      }
    });
    const up = (e: PointerEvent) => {
      if (h.id !== e.pointerId) return;
      h.id = -1;
      if (e.type === "pointercancel") return;
      if (e.pointerType !== "mouse" && this.focus && Math.abs(h.dx) > 44) return this.on.onSwipe(h.dx < 0 ? 1 : -1);
      if (h.moved > 8) return;
      const b = this.pickAt(e.clientX, e.clientY);
      if (b && b !== this.focus) this.on.onPick(b);
    };
    listen("pointerup", up);
    listen("pointercancel", up);
  }

  private pickAt(x: number, y: number): Booth | null {
    const b = this.el.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.cam);
    return (ray.intersectObjects(this.scene.children, true).find((i) => i.object.userData.booth)?.object.userData.booth as Booth | undefined) ?? null;
  }

  private resize() {
    const w = Math.max(1, this.el.clientWidth), h = Math.max(1, this.el.clientHeight);
    if (w === this.W && h === this.H) return;
    this.W = w;
    this.H = h;
    this.gl.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.fresh = true;
    this.wake();
  }

  private readonly tick = (now: number) => {
    this.raf = 0;
    if (this.dead || !this.shown) return;
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    // A machine that can't keep up gets fewer pixels, not fewer frames.
    this.slow = raw > 1 / 32 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 45 && this.gl.getPixelRatio() > 1) {
      this.gl.setPixelRatio(Math.max(1, this.gl.getPixelRatio() - 0.5));
      this.gl.setSize(this.W, this.H, false);
      this.slow = 0;
    }
    this.dirty = false;
    const moving = this.step(Math.min(raw, 0.06));
    this.gl.render(this.scene, this.cam);
    // Held still, the page draws again only when something changes.
    if (this.still ? this.dirty : moving || this.dirty) {
      const wait = liteStep();
      if (wait > 0) this.timer = window.setTimeout(() => {
        this.timer = 0;
        this.raf = requestAnimationFrame(this.tick);
      }, wait);
      else this.raf = requestAnimationFrame(this.tick);
    } else this.last = 0;
  };

  /** Draws the page `seconds` on, for tests and stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) this.step(1 / 30);
    this.gl.render(this.scene, this.cam);
  }

  private step(dt: number): boolean {
    this.t += dt;
    const still = this.still, jump = still || this.fresh;
    let moving = false;
    this.seams.forEach((s, i) => {
      const to = this.seamAt(i);
      if (Math.abs(s.to(to, dt, jump) - to) > 0.01) moving = true;
    });
    for (const [i, b] of BOOTHS.entries()) {
      const r = this.rigs.get(b.id)!;
      if (r.in < 1) {
        r.in = still ? 1 : Math.min(1, r.in + dt * 1.25);
        // Each comes down onto its stand and settles.
        const k = clamp(r.in, 0, 1), drop = (1 - k) ** 3;
        this.machines[b.id].group.position.y = SET[b.id].stand + drop * 5 - Math.sin(clamp((k - 0.6) / 0.4, 0, 1) * Math.PI) * 0.05;
        moving = true;
      }
      const f = this.focus === null ? i : BOOTHS.findIndex((x) => x.id === this.focus);
      const away = boothX(i) + Math.sign(i - f) * PUSH, at = this.push[i]!.to(away, dt, jump);
      const near = away === boothX(i) || Math.abs(at - away) > 0.5;
      r.root.position.x = at;
      r.root.visible = near;
      // Up close the word comes down to just over the machine.
      r.print.position.y = 8.7 + r.low.to(this.focus === b.id ? lowerBy(b.id, isShort({ w: this.W, h: this.H, ...this.ins })) : 0, dt, jump);
      const a = this.seams[i]!.x, z = this.seams[i + 1]!.x;
      r.wall.position.x = a;
      r.wall.scale.x = Math.max(0.01, z - a);
      const to = SET[b.id].yaw * (this.focus === b.id ? 0.8 : 1) + r.turn, yaw = r.spin.to(to, dt, still);
      this.machines[b.id].group.rotation.y = yaw;
      if (Math.abs(yaw - to) > 0.001) moving = true;
      if (this.machines[b.id].step(dt, this.t, still) && near) moving = true;
    }
    moving = this.walkCat(dt) || moving;
    moving = this.aim(dt) || moving;
    // The light stays with what is looked at, so its shadows are as sharp up close as they need to be.
    const x = this.view.x.x, all = this.focus === null, r = all ? SPAN / 2 + 3 : 8;
    this.sun.position.set(x - 9, 19, 15);
    this.sun.target.position.set(x, 2, 0);
    const c = this.sun.shadow.camera;
    if (c.right !== r) {
      Object.assign(c, { left: -r, right: r, top: all ? 13 : 11, bottom: all ? -13 : -10, near: 1, far: 60 });
      c.updateProjectionMatrix();
    }
    this.gl.shadowMap.needsUpdate = true;
    return moving;
  }

  private aim(dt: number): boolean {
    const v = this.view, jump = this.still || this.fresh, tan = Math.tan((this.cam.fov * Math.PI) / 360);
    this.fresh = false;
    const f = frameBooth(this.focus, { w: this.W, h: this.H, ...this.ins }, tan);
    const pitch = this.focus ? SET[this.focus].pitch : 0.09;
    const to = [f.x, f.y, f.d, pitch, f.ox, f.oy];
    const now = [v.x, v.y, v.d, v.pitch, v.ox, v.oy].map((e, i) => e.to(to[i]!, dt, jump));
    const lx = this.lean.x.to(this.lean.tx * (this.focus ? 0.05 : 0.022), dt, this.still), ly = this.lean.y.to(this.lean.ty * 0.018, dt, this.still);
    const [x, y, d, p] = now as [number, number, number, number, number, number], a = p + ly;
    this.cam.position.set(x + Math.sin(lx) * d, y + Math.sin(a) * d, Math.cos(a) * Math.cos(lx) * d);
    this.cam.lookAt(x, y, 0);
    this.cam.near = Math.max(1, d - 60);
    this.cam.far = d + 90;
    this.cam.setViewOffset(this.W, this.H, now[4]!, now[5]!, this.W, this.H);
    return now.some((n, i) => Math.abs(n - to[i]!) > (i === 3 ? 0.0005 : 0.01)) || Math.abs(this.lean.tx * (this.focus ? 0.05 : 0.022) - lx) > 0.0004;
  }

  /** His rounds: along the front from set to set, a sit at each; by the one that is open while one is. */
  private walkCat(dt: number): boolean {
    const c = this.cat;
    if (!c) return false;
    c.group.visible = !this.catHidden;
    if (this.catHidden) return false;
    const a = this.catAt, fi = BOOTHS.findIndex((b) => b.id === this.focus);
    const goal = fi >= 0 ? { x: boothX(fi) + (this.focus === "litter" ? -3.2 : 3), z: 3.1 } : { x: boothX(this.catGoal) + SPAN / 8 - 0.4, z: 4.2 };
    if (this.still) Object.assign(a, { x: goal.x, z: goal.z, heading: -0.35, mode: "sit" });
    else {
      const dx = goal.x - a.x, dz = goal.z - a.z, d = Math.hypot(dx, dz);
      if (d > 0.15) {
        const want = Math.atan2(dx, dz), turn = ((((want - a.heading) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        a.heading += turn * (1 - Math.exp(-5 * dt));
        const pace = Math.min(d, dt * (fi >= 0 ? 4.6 : 2.6)) * Math.max(0.15, Math.cos(turn));
        a.x += Math.sin(a.heading) * pace;
        a.z += Math.cos(a.heading) * pace;
        a.mode = "walk";
        a.wait = 9;
      } else {
        const want = goal.x > 0 ? -0.7 : 0.7, turn = want - a.heading;
        a.heading += turn * (1 - Math.exp(-2.5 * dt));
        a.mode = a.wait > 8 ? "idle" : a.wait > 5 || fi >= 0 ? "sit" : "groom";
        a.wait = Math.max(fi >= 0 ? 1 : 0, a.wait - dt);
        if (a.wait <= 0 && fi < 0) this.catGoal = (this.catGoal + 1) % BOOTHS.length;
      }
    }
    c.update({ x: a.x, y: a.z, heading: a.heading, mode: a.mode, speed: a.mode === "walk" ? (fi >= 0 ? 4.6 : 2.6) / 9.5 : 0 } as CatPose, this.t, dt, (x, y) => [x, y], 1);
    return true;
  }

  dispose() {
    this.dead = true;
    this.stop();
    this.ro.disconnect();
    this.off.forEach((f) => f());
    this.cat?.dispose();
    for (const b of BOOTHS) this.machines[b.id].dispose();
    this.trash.forEach((t) => t.dispose());
    this.mats.dispose();
    this.env.dispose();
    this.sun.dispose();
    this.gl.dispose();
  }
}
