import * as THREE from "three";
import { readyFirst } from "./readyFirst.ts";
import { isPhone, sceneDpr } from "@ceo/engine/web/phone.ts";
import { isLite, liteStep, mayAuto } from "@ceo/engine/web/lite.ts";
import { centreOf, type HavenPlan, type PlanRoom } from "./data.ts";
import { contactShadows, floorLook } from "./finish.ts";
import { dockSpot, FLOOR_UNIT as U, homeBox, homeRooms } from "./floorPlace.ts";
import { dressed, wallsOf } from "./house.ts";
import { Lidar, type Wall } from "./lidar.ts";
import { cast, maquette } from "./maquette.ts";
import { Motes } from "./motes.ts";
import { clamp, dice, Ease, makeMats, studioLight, type Mats } from "./machines/kit.ts";
import { DOCKED_Z, qrevo, qrevoDock, type Dock, type Robot } from "./machines/qrevo.ts";
import { KIND_STYLE, WALL_WHITE } from "./style.ts";
import { along, DRIVE_MS, wayTo } from "./vacuumLive.ts";
import type { Pt, VacuumRun } from "./vacuumPlace.ts";

/**
 * The Hall page's stage: the home at the end of the day, as an architect would model it: its own floors in low
 * golden light, white walls capped in brass, its furniture cast in bronze, and the vacuum's turret sweeping a line of light as
 * far as its walls really let it see. A picked room rises, lit and polished; on a run the robot goes where its own map
 * puts it and leaves a shining lane. docs/HOME-DEVICES.md, "The Hall page".
 */
export interface FloorState {
  /** Rooms picked, by plan room id, and the ones the vacuum knows. */
  picked: readonly string[];
  known: readonly string[];
  online: boolean;
  cleaning: boolean;
  alert: boolean;
  /** Where its own map puts it, while it is out. */
  run: VacuumRun | null;
  /** The way it last drove, while it is home. */
  last?: readonly Pt[] | null;
}
export interface FloorInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
interface RoomRig {
  room: PlanRoom;
  group: THREE.Group;
  mat: THREE.MeshPhysicalMaterial;
  uni: { uP: { value: number }; uS: { value: number }; uHot: { value: number } };
  lift: Ease;
  hot: Ease;
  sweep: number;
  at: THREE.Vector3;
}

/** The machines, over their size at 10 cm a unit: larger than life beside the furniture, so they are easy to find and to look at. */
const BIG = 0.92;
/** How far the camera stands from it up close. */
const CLOSE = 20;
const TALL = 1.5;
/** The tallest a piece of furniture stands: nothing may hide the floor behind it. */
const LOW = 2.7;
const THICK = 0.34;
/** How far a picked room rises. */
const RISE = 0.42;
/** The warm wash over each finish, over its drawn picture. */
const WASH: Record<string, [number, number, number]> = { wood: [1.5, 1.02, 0.66], tile: [0.62, 0.6, 0.56], stone: [0.9, 0.82, 0.72], carpet: [1.5, 1.3, 1.1], rubber: [0.7, 0.68, 0.66] };
/** A whole clean is watched again in this many seconds, whatever its length. */
const REPLAY_S = 22;
/** A stand-in floor for a home with no plan yet: one plain oak room. */
const PLAIN: PlanRoom = { id: "", name: "", parts: [[0, 0, 620, 420]], floor: "wood", tab: null, vacuum: null, detached: false } as PlanRoom;

/** The shorter way round from one heading to another. */
const turnTo = (from: number, to: number) => ((((to - from) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

/** The first `share` of a way, ending on the very spot. */
function upTo(way: readonly Pt[], share: number): Pt[] {
  const { at, ahead } = along(way, share);
  return [...way.slice(0, way.length - 1 - ahead), at];
}

export class FloorStage {
  /** The home as the 3D house draws it, and how far that moved it from the stored plan the run is told in. */
  private plan: HavenPlan | null;
  private shift: Pt = [0, 0];
  private gl: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(24, 1, 1, 400);
  private mats: Mats;
  private env: { texture: THREE.Texture; dispose(): void };
  private sun: THREE.DirectionalLight;
  private rooms: RoomRig[] = [];
  private trash: { dispose(): void }[] = [];
  private robot: Robot;
  private dock: Dock;
  private bench = new THREE.Group();
  private mid: [number, number] = [0, 0];
  private half: [number, number] = [20, 14];
  private leaves = new THREE.Group();
  private lane: { cv: HTMLCanvasElement; tex: THREE.CanvasTexture; mesh: THREE.Mesh; mat: THREE.MeshPhysicalMaterial } | null = null;
  private s: FloorState = { picked: [], known: [], online: false, cleaning: false, alert: false, run: null };
  private contact: THREE.Mesh | null = null;
  private motes: Motes | null = null;
  private halo: THREE.Mesh | null = null;
  private told: { run: VacuumRun; drawn: VacuumRun } | null = null;
  private way: Pt[] = [];
  /** Its last clean, on the drawn plan, how far along it a replay is (0 to 1), and how much of it shows. */
  private past: readonly Pt[] = [];
  private again: number | null = null;
  private pastShow = new Ease(0, 3);
  private painted = 0;
  private stand: Pt | null = null;
  private drove = 0;
  private heading: number | null = null;
  private labels = new Map<string, HTMLElement>();
  private ins: FloorInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  private turn = { yaw: new Ease(0, 5), pitch: new Ease(0, 5), ty: 0, tp: 0 };
  private lidar = new Lidar([]);
  private beam = new Ease(0, 1.6);
  private angle = 0;
  /** 0 beside the robot, 1 at the whole floor. */
  private open: number;
  /** Up close to the vacuum, asked for (0 to 1). */
  private close = new Ease(0, 3.2);
  private near = false;
  private hover: string | null = null;
  private W = 1;
  private H = 1;
  private t = 0;
  private last = 0;
  private slow = 0;
  private frame = 0;
  private spare = isPhone() || mayAuto(navigator.platform || "");
  private raf = 0;
  private timer = 0;
  private shown = false;
  private dirty = true;
  private dead = false;
  /** The first look is ready to be drawn (readyFirst.ts). */
  private begun = false;
  private ro: ResizeObserver;
  private off: (() => void)[] = [];

  constructor(private el: HTMLCanvasElement, stored: HavenPlan | null, private on: { onToggle(id: string): void; onMachine(): void; onReplayed?(): void }, private still: boolean) {
    this.plan = stored && dressed(stored);
    const was = stored?.rooms.find((r) => !r.detached), now = was && this.plan?.rooms.find((r) => r.id === was.id);
    if (was && now) this.shift = [now.parts[0]![0] - was.parts[0]![0], now.parts[0]![1] - was.parts[0]![1]];
    this.open = still || isLite() ? 1 : 0;
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    this.gl.toneMapping = THREE.NeutralToneMapping;
    this.gl.toneMappingExposure = 1.12;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.shadowMap.autoUpdate = false;
    this.gl.setPixelRatio(sceneDpr());
    this.gl.setClearColor(0x0a0807);
    this.env = studioLight(this.gl, { sky: 0x3a4660, floor: 0x1c1a1c, key: 20, fill: 8 });
    this.scene.environment = this.env.texture;
    this.scene.environmentIntensity = 0.42;
    this.mats = makeMats(true);
    this.mats.reflect(this.env.texture, 1.15);
    this.sun = new THREE.DirectionalLight(0xffddbb, 5.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(isLite() || el.clientWidth < 760 ? 1536 : 2560);
    this.sun.shadow.radius = 5;
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.intensity = 0.93;
    this.scene.add(this.sun, this.sun.target);
    this.lay();
    this.robot = qrevo(this.mats);
    this.dock = qrevoDock(this.mats);
    this.bench.add(this.dock.group);
    this.scene.add(this.bench, this.robot.group);
    this.stands();
    this.window();
    // A thin gold ring round it while it is out, seen through whatever stands in front, so it is never lost.
    this.halo = new THREE.Mesh(this.keep(new THREE.RingGeometry(2.35, 2.5, 64).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshBasicMaterial({ color: 0xffc46a, transparent: true, opacity: 0, depthTest: false, depthWrite: false })));
    this.halo.scale.setScalar(BIG);
    this.halo.renderOrder = 5;
    this.scene.add(this.halo);
    if (!still && !isLite()) {
      this.motes = this.keep(new Motes([{ x: 0, y: 5.5, z: 0, w: this.half[0] * 2, h: 9, d: this.half[1] * 2 }], 150, 0.11, 0xffcf95));
      this.scene.add(this.motes.points);
    }
    this.bind();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
  }

  private keep<T extends { dispose(): void }>(o: T): T {
    this.trash.push(o);
    return o;
  }
  private at(x: number, y: number): [number, number] {
    return [(x - this.mid[0]) * U, (y - this.mid[1]) * U];
  }

  /** The floors, room by room, the low walls between them, the furniture on them, and the dark ground they lie on. */
  private lay() {
    const rooms = this.plan ? homeRooms(this.plan) : [PLAIN], box = homeBox(rooms) ?? { x0: 0, y0: 0, x1: 620, y1: 420 };
    this.mid = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];
    this.half = [((box.x1 - box.x0) / 2) * U, ((box.y1 - box.y0) / 2) * U];
    const ground = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshStandardMaterial({ color: 0x0c0b0b, roughness: 0.95 })));
    ground.position.y = -0.62;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const near = (x: number, y: number) => rooms.some((r) => r.parts.some(([px, py, w, h]) => x >= px - 2 && x <= px + w + 2 && y >= py - 2 && y <= py + h + 2));
    const segs = this.plan ? wallsOf(this.plan).filter(([a, b, c, d]) => near((a + c) / 2, (b + d) / 2)) : [];
    this.lidar.dispose();
    this.lidar = this.keep(new Lidar(segs.map(([a, b, c, d]): Wall => [...this.at(a, b), ...this.at(c, d)])));
    const looks = new Map<string, ReturnType<typeof floorLook>>();
    const side = this.keep(new THREE.MeshStandardMaterial({ color: 0x3a2616, roughness: 0.6 }));
    for (const room of rooms) {
      let look = looks.get(room.floor);
      if (!look) looks.set(room.floor, (look = this.keep(floorLook(room.floor, isLite()))));
      const [r, g, b] = WASH[room.floor] ?? [1.4, 1.4, 1.4];
      const mat = this.keep(new THREE.MeshPhysicalMaterial({ map: look.mat.map, bumpMap: look.mat.bumpMap, bumpScale: look.mat.bumpScale, color: new THREE.Color().setRGB(r, g, b), roughness: 0.8, clearcoat: 0, clearcoatRoughness: 0.14 }));
      const uni = { uP: { value: 0 }, uS: { value: -1 }, uHot: { value: 0 } };
      mat.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uni);
        sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position.xz;");
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", "#include <common>\nvarying vec2 vAt;\nuniform float uP, uS, uHot;")
          // Dusty as it lies; picked, the dust goes and the colour comes up.
          .replace("#include <map_fragment>", `#include <map_fragment>
            float grey = dot(diffuseColor.rgb, vec3(.3, .55, .15));
            diffuseColor.rgb = mix(mix(vec3(grey) * vec3(1.05, 1., .93), diffuseColor.rgb, .6) * .74, diffuseColor.rgb * 1.2, uP);
            diffuseColor.rgb *= 1. + uHot * .1;`)
          .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
            float d = vAt.x + vAt.y * .6 - uS;
            totalEmissiveRadiance += vec3(1., .93, .78) * (exp(-d * d * .55) * .3);
            // Lit from within when it is picked, warmest at its own grain.
            totalEmissiveRadiance += diffuseColor.rgb * vec3(1., .74, .42) * uP * .3;`);
      };
      this.lidar.catch_(mat);
      const group = new THREE.Group();
      for (const [x, y, w, h] of room.parts) {
        const [ax, az] = this.at(x + w / 2, y + h / 2);
        // One box a part; its top carries the finish, laid in real units so the boards run on from part to part.
        const g = this.keep(new THREE.BoxGeometry(w * U, 0.6, h * U)), pos = g.attributes.position!, uv = g.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < pos.count; i++) uv.setXY(i, x + w / 2 + pos.getX(i) / U, y + h / 2 + pos.getZ(i) / U);
        g.translate(ax, -0.3, az);
        const m = new THREE.Mesh(g, [side, side, mat, side, side, side]);
        m.castShadow = m.receiveShadow = true;
        m.userData.room = room.id;
        group.add(m);
      }
      this.scene.add(group);
      const [wx, wz] = this.at(...this.tagAt(room));
      this.rooms.push({ room, group, mat, uni, lift: new Ease(0, 5), hot: new Ease(0, 9), sweep: 9, at: new THREE.Vector3(wx, 0, wz) });
    }
    if (!this.plan) return;
    const box1 = this.keep(new THREE.BoxGeometry(1, 1, 1));
    const walls = new THREE.InstancedMesh(box1, this.lidar.catch_(this.keep(new THREE.MeshStandardMaterial({ color: WALL_WHITE, roughness: 0.82 })), 1.3), segs.length);
    // The plan drawn in brass along their tops.
    const caps = new THREE.InstancedMesh(box1, this.lidar.catch_(this.keep(new THREE.MeshStandardMaterial({ color: 0xf0c987, metalness: 0.9, roughness: 0.32, envMapIntensity: 2.4, emissive: 0xc08a40, emissiveIntensity: 0.62 })), 0.9), segs.length);
    const m = new THREE.Matrix4();
    segs.forEach(([a, b, c, d], i) => {
      const [x, z] = this.at((a + c) / 2, (b + d) / 2);
      m.makeScale(Math.abs(c - a) * U + THICK, TALL + 0.6, Math.abs(d - b) * U + THICK).setPosition(x, (TALL - 0.6) / 2, z);
      walls.setMatrixAt(i, m);
      m.makeScale(Math.abs(c - a) * U + THICK + 0.03, 0.07, Math.abs(d - b) * U + THICK + 0.03).setPosition(x, TALL + 0.03, z);
      caps.setMatrixAt(i, m);
    });
    for (const w of [walls, caps]) {
      w.castShadow = w.receiveShadow = true;
      this.trash.push(w);
      this.scene.add(w);
    }
    const bronze = (color: number, metalness: number, roughness: number) => this.lidar.catch_(this.keep(new THREE.MeshStandardMaterial({ color, metalness, roughness, envMapIntensity: 1.9 })), 0.8);
    const home = this.keep(maquette(this.plan, (x, y) => this.at(x, y), U, LOW, [bronze(0x4a4038, 0.6, 0.36), bronze(0x7d6a58, 0.45, 0.42), bronze(0xb9a68e, 0.25, 0.55)]));
    this.scene.add(home.group);
    this.ground(this.plan, segs);
  }

  /** The dark where the furniture and the walls meet the floor, which is what sets them down on it. */
  private ground(plan: HavenPlan, segs: ReturnType<typeof wallsOf>) {
    const tex = contactShadows(plan.w, plan.h, homeRooms(plan).flatMap((r) => r.parts), (c) => {
      c.fillStyle = "rgba(0,0,0,.72)";
      for (const it of plan.items) {
        const st = KIND_STYLE[it.k];
        if (!cast(it.k) || st.height <= 2 || st.lift > 20) continue;
        if (it.round) {
          c.beginPath();
          c.arc(it.x + 1, it.y + 2, it.w / 2 + 2, 0, 7);
          c.fill();
        } else c.fillRect(it.x - 1, it.y, it.w + 4, it.h + 4);
      }
      c.strokeStyle = "rgba(0,0,0,.6)";
      c.lineWidth = 11;
      for (const [x0, y0, x1, y1] of segs) {
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
      }
    });
    if (!tex) return;
    const [x, z] = this.at(plan.w / 2, plan.h / 2);
    this.contact = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(plan.w * U, plan.h * U).rotateX(-Math.PI / 2)), this.keep(new THREE.MeshBasicMaterial({ map: this.keep(tex), transparent: true, depthWrite: false })));
    this.contact.position.set(x, 0.012, z);
    this.scene.add(this.contact);
  }

  /** Where a room's name lies: its middle, or the end of its largest part away from the dock when that stands there. */
  private tagAt(room: PlanRoom): [number, number] {
    const mid = centreOf(room), d = this.plan && dockSpot(this.plan);
    if (!d || Math.hypot(mid[0] - d.x, mid[1] - d.y) > 170) return mid;
    const [x, y, w, h] = [...room.parts].sort((a, b) => b[2] * b[3] - a[2] * a[3])[0]!;
    const ends: [number, number][] = w > h ? [[x + w * 0.2, y + h / 2], [x + w * 0.8, y + h / 2]] : [[x + w / 2, y + h * 0.2], [x + w / 2, y + h * 0.8]];
    const off = (p: [number, number]) => Math.hypot(p[0] - d.x, p[1] - d.y);
    return off(ends[0]!) > off(ends[1]!) ? ends[0]! : ends[1]!;
  }

  /** The dock against its wall, the robot on it. */
  private stands() {
    const s = this.plan && dockSpot(this.plan);
    const [x, z] = s ? this.at(s.x + s.dir[0] * 5, s.y + s.dir[1] * 5) : [0, -7.4];
    this.bench.position.set(x, 0, z);
    this.bench.scale.setScalar(BIG);
    this.robot.group.scale.setScalar(BIG);
    this.bench.rotation.y = s ? Math.atan2(s.dir[0], s.dir[1]) : 0.25;
    this.bench.updateMatrixWorld();
  }
  /** Which way round the camera comes to it: from the dock's front, a little to one side. */
  private get side(): number {
    const y = ((this.bench.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return y - (y > 0 ? 0.6 : -0.6);
  }
  private docked(): THREE.Vector3 {
    return this.bench.localToWorld(new THREE.Vector3(0, 0.14, DOCKED_Z));
  }

  /** What the sun comes through: a tall window of six panes and a branch outside it. Never drawn, only their shadows. */
  private window() {
    const dark = this.keep(new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })), g = new THREE.Group();
    const bar = (w: number, h: number, x: number, y: number) => {
      const b = new THREE.Mesh(this.keep(new THREE.BoxGeometry(w, h, 0.4)), dark);
      b.position.set(x, y, 0);
      b.castShadow = true;
      g.add(b);
    };
    for (const x of [-13.5, 0, 13.5]) bar(4.6, 60, x, 0);
    for (const y of [-14, 0, 14]) for (const x of [-6.75, 6.75]) bar(9, 0.7, x, y);
    for (const x of [-6.75, 6.75, -20, 20]) bar(0.7, 60, x, 0);
    g.scale.setScalar(Math.max(this.half[0] / 17, this.half[1] / 15));
    const roll = dice(41), leaf = this.keep(new THREE.CircleGeometry(1, 12).scale(0.42, 1, 1));
    for (let k = 0; k < 3; k++) {
      const twig = new THREE.InstancedMesh(leaf, dark, 26), m = new THREE.Matrix4();
      for (let i = 0; i < 26; i++) {
        const u = i / 26, s = i % 2 ? 1 : -1;
        m.compose(new THREE.Vector3(u * 15 + roll(-0.3, 0.3), Math.sin(u * 2) * 2.4 + s * 0.9, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), s * roll(0.5, 1.1) - 1.5), new THREE.Vector3().setScalar(roll(0.8, 1.35)));
        twig.setMatrixAt(i, m);
      }
      twig.castShadow = true;
      twig.position.set(-24, 12 - k * 7.5, 2);
      twig.rotation.z = -0.25 - k * 0.12;
      twig.userData.z = twig.rotation.z;
      this.trash.push(twig);
      this.leaves.add(twig);
    }
    g.add(this.leaves);
    const dir = new THREE.Vector3(-0.8, 0.62, -0.36).normalize();
    this.sun.position.copy(dir).multiplyScalar(70);
    g.position.copy(dir).multiplyScalar(44);
    g.lookAt(0, 0, 0);
    this.scene.add(g);
    const r = Math.hypot(...this.half) + 5;
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 4, far: 130 });
    this.sun.shadow.camera.updateProjectionMatrix();
  }

  setLabels(m: Map<string, HTMLElement>) {
    this.labels = m;
    this.measure();
    const looks = readyFirst(this.gl, this.scene, () => this.wake());
    void looks.first(this.cam).then(() => {
      this.begun = true;
      this.wake();
    });
    void document.fonts?.ready.then(() => !this.dead && (this.measure(), this.wake()));
    this.wake();
  }

  set(s: FloorState) {
    this.measure();
    const was = this.s, [dx, dy] = this.shift, by = ([x, y]: Pt): Pt => [x + dx, y + dy];
    if (s.run && (dx || dy)) s = s.run === this.told?.run ? { ...s, run: this.told.drawn } : { ...s, run: (this.told = { run: s.run, drawn: { ...s.run, at: by(s.run.at), path: s.run.path.map(by) } }).drawn };
    this.s = s;
    for (const r of this.rooms) if (s.picked.includes(r.room.id) && !was.picked.includes(r.room.id)) r.sweep = 0;
    this.robot.setLamp(!s.online ? "off" : s.alert ? "warn" : s.cleaning ? "busy" : "ok");
    this.dock.setLamp(s.online);
    if (s.last !== was.last) {
      this.past = s.last?.map(by) ?? [];
      this.again = null;
      this.paintLane();
    }
    if (s.run !== was.run) {
      if (s.run) this.again = null;
      if (!s.run) {
        this.way = [];
        this.stand = null;
      } else {
        const from = this.stand ?? s.run.at;
        this.way = this.still ? [s.run.at] : wayTo(from, s.run.path, s.run.at);
        this.drove = 0;
      }
      this.paintLane();
    }
    this.wake();
  }

  /** Watches its last clean again from the start, or leaves off. */
  replay(on: boolean) {
    if (on === (this.again !== null) || (on && (this.s.run || this.past.length < 2))) return;
    this.again = on ? 0 : null;
    this.heading = null;
    this.paintLane();
    this.wake();
  }

  /** The way it has come, wiped into the dust: this run's, or its last clean's as far as a replay has got. */
  private paintLane() {
    const path = this.s.run?.path ?? (this.again === null ? this.past : upTo(this.past, this.again));
    if (!path.length) {
      if (this.lane) this.lane.mesh.visible = false;
      return;
    }
    const [hx, hz] = this.half, N = 1024, k = N / (Math.max(hx, hz) * 2);
    if (!this.lane) {
      const cv = document.createElement("canvas");
      cv.width = Math.ceil(hx * 2 * k);
      cv.height = Math.ceil(hz * 2 * k);
      const tex = this.keep(new THREE.CanvasTexture(cv)), mat = this.keep(new THREE.MeshPhysicalMaterial({ color: 0xffc068, emissive: 0xc87a20, emissiveIntensity: 0.5, alphaMap: tex, transparent: true, opacity: 0.5, roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.05, depthWrite: false }));
      const mesh = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2)), mat);
      mesh.position.y = 0.02;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.lane = { cv, tex, mesh, mat };
    }
    const { cv, tex, mesh } = this.lane, c = cv.getContext("2d");
    mesh.visible = true;
    if (!c) return;
    c.fillStyle = "#000";
    c.fillRect(0, 0, cv.width, cv.height);
    c.lineJoin = c.lineCap = "round";
    const line = () => {
      c.beginPath();
      path.forEach((p, i) => {
        const [x, z] = this.at(p[0], p[1]);
        c[i ? "lineTo" : "moveTo"]((x + hx) * k, (z + hz) * k);
      });
      c.stroke();
    };
    // As wide as it cleans, with the line it drove bright along the middle: side by side, the passes still read apart.
    c.strokeStyle = "#4c4c4c";
    c.lineWidth = 1.9 * k;
    line();
    c.strokeStyle = "#fff";
    c.lineWidth = 0.34 * k;
    line();
    tex.needsUpdate = true;
  }

  /** Walks up to the vacuum, or back out to the whole floor. */
  setNear(on: boolean) {
    this.near = on;
    if (on) this.open = 1;
    this.wake();
  }

  setInsets(i: FloorInsets) {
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
    const h = { id: -1, x: 0, y: 0, moved: 0 };
    listen("pointerdown", (e) => {
      Object.assign(h, { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0 });
      el.setPointerCapture(e.pointerId);
    });
    listen("pointermove", (e) => {
      if (h.id === e.pointerId) {
        const dx = e.clientX - h.x, dy = e.clientY - h.y;
        Object.assign(h, { x: e.clientX, y: e.clientY, moved: h.moved + Math.abs(dx) + Math.abs(dy) });
        this.turn.ty = clamp(this.turn.ty - dx * 0.005, -0.7, 0.7);
        if (e.pointerType === "mouse") this.turn.tp = clamp(this.turn.tp + dy * 0.004, -0.3, 0.32);
        this.wake();
      } else if (e.pointerType === "mouse") {
        const was = this.hover;
        const machine = this.near || this.onMachine(e.clientX, e.clientY);
        this.hover = machine ? null : this.roomAt(e.clientX, e.clientY);
        el.style.cursor = this.hover || machine ? "pointer" : "grab";
        if (was !== this.hover) this.wake();
      }
    });
    listen("pointerleave", () => {
      this.hover = null;
      this.wake();
    });
    const up = (e: PointerEvent) => {
      if (h.id !== e.pointerId) return;
      h.id = -1;
      if (e.type === "pointercancel" || h.moved > 8) return;
      if (this.near || this.onMachine(e.clientX, e.clientY)) return this.on.onMachine();
      const id = this.roomAt(e.clientX, e.clientY);
      if (id) this.on.onToggle(id);
    };
    listen("pointerup", up);
    listen("pointercancel", up);
  }

  private ray(x: number, y: number): THREE.Raycaster {
    const b = this.el.getBoundingClientRect(), ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), this.cam);
    return ray;
  }
  private onMachine(x: number, y: number): boolean {
    const ray = this.ray(x, y).ray, box = new THREE.Box3(), at = new THREE.Vector3();
    return [this.robot.group, this.dock.group].some((g) => ray.intersectBox(box.setFromObject(g), at));
  }

  /** The room under a point, when the vacuum knows it. */
  private roomAt(x: number, y: number): string | null {
    const id = this.ray(x, y).intersectObjects(this.rooms.map((r) => r.group), true)[0]?.object.userData.room as string | undefined;
    return id && this.s.known.includes(id) ? id : null;
  }

  private resize() {
    const w = Math.max(1, this.el.clientWidth), h = Math.max(1, this.el.clientHeight);
    if (w === this.W && h === this.H) return;
    this.W = w;
    this.H = h;
    this.gl.setSize(w, h, false);
    this.cam.aspect = w / h;
    this.measure();
    this.wake();
  }

  private readonly tick = (now: number) => {
    this.raf = 0;
    if (this.dead || !this.shown || !this.begun) return;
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
    // The light version draws a few times a second: its steps are as long as the time that really went by.
    this.step(Math.min(raw, isLite() ? 0.26 : 0.06));
    this.gl.render(this.scene, this.cam);
    if (this.still && !this.dirty) {
      this.last = 0;
      return;
    }
    const wait = liteStep(this.s.cleaning || this.again !== null);
    if (wait > 0)
      this.timer = window.setTimeout(() => {
        this.timer = 0;
        this.raf = requestAnimationFrame(this.tick);
      }, wait);
    else this.raf = requestAnimationFrame(this.tick);
  };

  /** Draws the page `seconds` on, for tests and stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 30) this.step(1 / 30);
    this.gl.render(this.scene, this.cam);
  }

  private step(dt: number) {
    this.t += dt;
    const still = this.still;
    for (const r of this.rooms) {
      const on = this.s.picked.includes(r.room.id), known = this.s.known.includes(r.room.id) || !r.room.id;
      const p = r.lift.to(on ? 1 : 0, dt, still);
      // With a run on the floor the rooms stay level, so the lane lies flat.
      r.group.position.y = this.s.run ? 0 : p * RISE;
      r.uni.uP.value = r.room.id ? p : 0.8;
      r.uni.uHot.value = r.hot.to(this.hover === r.room.id ? 1 : 0, dt, still);
      r.mat.roughness = (known ? 0.78 : 0.9) - p * 0.42;
      r.mat.clearcoat = r.room.floor === "carpet" ? 0 : p * 0.75;
      r.sweep = Math.min(9, r.sweep + dt);
      const reach = this.half[0] + this.half[1];
      r.uni.uS.value = still || r.sweep > 1.4 ? -999 : -reach + (r.sweep / 1.4) * reach * 2;
    }
    if (!still) this.leaves.children.forEach((l, i) => (l.rotation.z = (l.userData.z as number) + Math.sin(this.t * 0.7 + i * 1.7) * 0.035 + Math.sin(this.t * 1.9 + i) * 0.012));
    this.drive(dt);
    if (this.lane) {
      // Its last clean lies fainter than a run, and makes way for the rooms being picked.
      const shows = this.s.run ? 1 : this.pastShow.to(!this.past.length || (this.s.picked.length && this.again === null) ? 0 : this.again === null ? 0.6 : 1, dt, still);
      this.lane.mat.opacity = 0.9 * shows;
      this.lane.mesh.visible = shows > 0.01;
    }
    // Its turret: brisk on a run, slow while it waits, dark while it can't be reached.
    const lit = this.beam.to(still || !this.s.online ? 0 : this.s.cleaning ? 1 : 0.62, dt, still), g = this.robot.group.position;
    this.angle = (this.angle + dt * (this.s.cleaning ? 0.42 : 0.13)) % 1;
    this.lidar.set(g.x, g.z, this.angle, lit);
    this.motes?.step(this.t, (this.H * this.gl.getPixelRatio()) / 2, [0.7]);
    if (this.halo) {
      const beat = still ? 0 : (this.t * 0.5) % 1, on = this.s.cleaning ? 1 : 0;
      this.halo.position.set(g.x, 0.06, g.z);
      this.halo.scale.setScalar(BIG * (1 + beat * 0.5));
      (this.halo.material as THREE.MeshBasicMaterial).opacity = on * (still ? 0.85 : 0.95 * (1 - beat) ** 1.5);
      this.halo.visible = on > 0;
    }
    this.aim(dt);
    // On a phone or a Mac the shadows are drawn every other frame: the leaves and the robot are slow enough.
    this.gl.shadowMap.needsUpdate = !this.spare || this.still || isLite() || this.frame++ % 2 === 0;
    this.place();
  }

  private drive(dt: number) {
    const g = this.robot.group, s = this.s;
    if (s.run && this.way.length) {
      this.drove = Math.min(1, this.drove + (dt * 1000) / DRIVE_MS);
      const a = along(this.way, this.still ? 1 : this.drove);
      this.stand = a.at;
      const [x, z] = this.at(a.at[0], a.at[1]);
      g.position.set(x, 0, z);
      if (a.dir) {
        const want = Math.atan2(a.dir[0], a.dir[1]);
        this.heading = this.heading === null || this.still ? want : this.heading + turnTo(this.heading, want) * (1 - Math.exp(-7 * dt));
        g.rotation.y = this.heading;
      }
      if (!this.still) this.robot.spin(dt, 1);
      return;
    }
    if (this.again !== null) {
      this.again = Math.min(1, this.again + dt / REPLAY_S);
      const a = along(this.past, this.again), [x, z] = this.at(a.at[0], a.at[1]);
      g.position.set(x, 0, z);
      if (a.dir) {
        const want = Math.atan2(a.dir[0], a.dir[1]);
        this.heading = this.heading === null ? want : this.heading + turnTo(this.heading, want) * (1 - Math.exp(-14 * dt));
        g.rotation.y = this.heading;
      }
      this.robot.spin(dt, 1);
      // The lane is a picture: ten times a second is as smooth as it looks.
      if (this.t - this.painted > 0.1 || this.again === 1) {
        this.painted = this.t;
        this.paintLane();
      }
      if (this.again < 1) return;
      this.again = null;
      this.on.onReplayed?.();
    }
    this.heading = null;
    const d = this.docked(), out = s.cleaning ? 1 : 0;
    // Out with no place known yet: just off its dock, brushes going.
    const f = new THREE.Vector3(Math.sin(this.bench.rotation.y), 0, Math.cos(this.bench.rotation.y));
    g.position.copy(d).addScaledVector(f, out * 3.4 * BIG);
    if (out) g.position.y = 0;
    g.rotation.y = this.bench.rotation.y;
    if (out && !this.still) this.robot.spin(dt, 1);
  }

  private aim(dt: number) {
    // The whole floor from the first picture on; opening, it only settles the last little way.
    if (this.open < 1) this.open = this.still ? 1 : Math.min(1, this.open + dt / 1.8);
    const e = (1 - this.open) ** 3, k = 1 - this.close.to(this.near ? 1 : 0, dt, this.still);
    const phone = this.W < 760, from = (phone ? 0 : -0.3) - e * 0.4, yaw = from + (this.side - from) * (1 - k) + this.turn.yaw.to(this.turn.ty, dt, this.still), pitch = clamp((phone ? 1.02 : 0.8) + this.turn.pitch.to(this.turn.tp, dt, this.still) - (1 - k) * 0.52, 0.3, 1.4);
    const { top, right, bottom, left } = this.ins, fw = Math.max(80, this.W - left - right), fh = Math.max(80, this.H - top - bottom), tan = Math.tan((this.cam.fov * Math.PI) / 360);
    const fwd = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)), rt = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), up = new THREE.Vector3().crossVectors(rt, fwd);
    // How far back the whole floor fits, near corners and the dock's top included.
    let d = 20;
    const [hx, hz] = this.half, p = new THREE.Vector3(), corners: THREE.Vector3[] = [];
    for (const x of [-hx - 0.6, hx + 0.6]) for (const z of [-hz - 0.6, hz + 0.6]) for (const y of [-0.6, 1]) corners.push(new THREE.Vector3(x, y, z));
    corners.push(this.bench.position.clone().setY(5.4 * BIG));
    for (let i = 0; i < 4; i++) {
      let need = 0;
      for (const c of corners) {
        const near = p.copy(c).dot(fwd);
        need = Math.max(need, (Math.abs(c.dot(rt)) * this.H) / (tan * fw) - near, (Math.abs(c.dot(up)) * this.H) / (tan * fh) - near);
      }
      d = need;
    }
    const r = this.robot.group.position, tx = r.x * (1 - k), tz = r.z * (1 - k), home = this.s.cleaning ? 0 : 1, near = CLOSE + home * 7, dist = near + (d * (1.03 + e * 0.16) - near) * k, ty = (1 + home * 1.9) * (1 - k);
    this.cam.position.set(tx, ty, tz).addScaledVector(fwd, -dist);
    this.cam.lookAt(tx, ty, tz);
    this.cam.near = Math.max(0.5, dist - 60);
    this.cam.far = dist + 220;
    this.cam.setViewOffset(this.W, this.H, (right - left) / 2, (bottom - top) / 2, this.W, this.H);
    this.cam.updateMatrixWorld();
  }

  /** How much room each name takes on the page, read when they change rather than every frame. */
  private sizes = new Map<HTMLElement, [number, number]>();
  private measure() {
    this.sizes.clear();
    for (const el of this.labels.values()) {
      const s = el.firstElementChild as HTMLElement | null;
      if (s) this.sizes.set(el, [s.offsetWidth, s.offsetHeight]);
    }
  }

  /** The room names follow their floors. */
  private place() {
    const v = new THREE.Vector3(), show = this.open > 0.3 && this.close.x < 0.3 ? "1" : "0", put: { el: HTMLElement; x: number; y: number; w: number; h: number }[] = [];
    for (const r of this.rooms) {
      const el = this.labels.get(r.room.id);
      if (!el) continue;
      v.copy(r.at).setY(r.group.position.y).project(this.cam);
      const [w, h] = this.sizes.get(el) ?? [0, 0];
      put.push({ el, x: ((v.x + 1) / 2) * this.W, y: ((1 - v.y) / 2) * this.H, w, h });
      if (el.style.opacity !== show) {
        el.style.opacity = show;
        el.style.visibility = show === "1" ? "visible" : "hidden";
      }
    }
    // Two names that would lie over each other move apart, the shorter way.
    for (let n = 0; n < 6; n++)
      put.forEach((a, i) => {
        for (const b of put.slice(i + 1)) {
          const dx = b.x - a.x, dy = b.y - a.y, ox = (a.w + b.w) / 2 + 3 - Math.abs(dx), oy = (a.h + b.h) / 2 + 3 - Math.abs(dy);
          if (!a.w || !b.w || ox <= 0 || oy <= 0) continue;
          if (ox < oy) {
            const s = (dx < 0 ? -ox : ox) / 2;
            a.x -= s;
            b.x += s;
          } else {
            const s = (dy < 0 ? -oy : oy) / 2;
            a.y -= s;
            b.y += s;
          }
        }
      });
    for (const { el, x, y } of put) {
      const at = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%)`;
      if (el.style.transform !== at) el.style.transform = at;
    }
  }

  dispose() {
    this.dead = true;
    this.stop();
    this.ro.disconnect();
    this.off.forEach((f) => f());
    this.robot.dispose();
    this.dock.dispose();
    this.trash.forEach((t) => t.dispose());
    this.mats.dispose();
    this.env.dispose();
    this.sun.dispose();
    this.gl.dispose();
  }
}
