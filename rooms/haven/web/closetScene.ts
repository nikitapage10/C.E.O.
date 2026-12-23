import { canvasDpr } from "@ceo/engine/web/phone.ts";
import * as THREE from "three";
import { readyFirst } from "./readyFirst.ts";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Category } from "./closet.ts";
import { garment, softShadow } from "./closetMesh.ts";
import { bleed, clothAt, fitOf, measure, railPlace, sizeOf, spring, type Measured, type Spring } from "./closetMotion.ts";

/**
 * The closet's stage (#1348): one slim rail in a white room, and every piece a real thing hanging from it. A piece is
 * its cutout given a closed, rounded body traced from its own outline (closetMesh.ts), so it holds up as it turns; it
 * hangs from a hook that swings with the rail's own acceleration, and its hem trails the swing. The same meshes play every view:
 * they ride the rail, step off it into an outfit, fold themselves into a suitcase, or show pale as tissue (a gap).
 * Nothing cuts: each view only gives every piece a new place to be, and springs take it there.
 *
 * Plain three.js, no React. The page (ClosetTab.tsx) owns the words and the controls and tells this what to show.
 */

export interface ScenePiece {
  id: string;
  src: string;
  category: Category;
  /** Shown pale, in outline: something the closet doesn't have. */
  ghost?: boolean;
  /** Its cutout is still being made: light passes over the photo until it lands. */
  busy?: boolean;
}

export type Mode = "rail" | "piece" | "look" | "pack";
export type Sky = "clear" | "rain" | "snow";

export interface Hooks {
  /** The piece now facing out on the rail. */
  onFocus: (id: string, index: number) => void;
  /** The facing piece was tapped on the rail, or a piece in an outfit or the case was. */
  onTap: (id: string) => void;
  /** A piece of the outfit pushed aside: 1 for the next one, -1 for the one before. */
  onSwipe: (id: string, dir: number) => void;
  /** Every frame: how fast the rail runs (pieces a second) and where it is (0 to 1), for the words that move with it. */
  onRun: (speed: number, at: number) => void;
  onReady: () => void;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

const RAIL_Y = 0.62;
const WALL_Z = -0.62;
const FOV = 26;

const CLOTH_VERT = /* glsl */ `
attribute float aSide, aDeep;
uniform vec2 uSize; uniform vec4 uBox; uniform float uTime, uFold, uLife;
uniform vec2 uTrail;
varying vec2 vUv, vMap; varying vec3 vWorld, vNorm; varying float vSide, vDeep;
void main() {
  vUv = uv;
  vMap = mix(uBox.xy, uBox.zw, uv);
  vSide = aSide;
  vDeep = aDeep;
  vec3 p = position;
  float t = clamp(1.0 - uv.y, 0.0, 1.0);
  float hang = t * t * (1.0 - uFold);
  // The hem trails the swing, and never hangs dead still.
  p.x += uTrail.x * hang + sin(uTime * 1.1 + t * 4.0) * 0.0035 * hang * uLife;
  p.z += uTrail.y * hang + sin(uTime * 1.35 + p.x * 9.0 + t * 5.0) * 0.007 * hang * uLife;
  // Folding: the sleeves go behind first, then the lower half comes up behind them.
  if (uFold > 0.001) {
    p.z *= 1.0 - 0.55 * uFold;
    float a = smoothstep(0.0, 0.55, uFold) * 3.05;
    float e = uSize.x * 0.29;
    float d = abs(p.x) - e;
    if (d > 0.0) { p.x = sign(p.x) * (e + d * cos(a)); p.z -= d * sin(a) + 0.03 * uFold; }
    float b = smoothstep(0.35, 1.0, uFold) * 3.08;
    float mid = -uSize.y * 0.5;
    float y = mid - p.y;
    if (y > 0.0) { p.y = mid - y * cos(b); p.z = p.z * cos(b) - y * sin(b) - 0.05 * smoothstep(0.6, 1.0, uFold); }
  }
  vNorm = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const CLOTH_FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uShow, uDim, uGhost, uSheen, uFold, uBusy, uTime; uniform vec2 uTexel;
varying vec2 vUv, vMap; varying vec3 vWorld, vNorm; varying float vSide, vDeep;
void main() {
  // It comes in softly from the hook down.
  float cover = smoothstep(0.0, 1.0, uShow * 1.75 - (1.0 - vUv.y) * 0.7);
  if (cover < 0.01) discard;

  vec4 tex = texture2D(uMap, vMap);
  vec3 col = pow(tex.rgb / max(tex.a, 0.02), vec3(2.2));
  vec3 n = normalize(vNorm);
  // The folds and the weave in the picture catch the light as the piece turns: its brightness read as height.
  const vec3 grey3 = vec3(0.3, 0.59, 0.11);
  vec2 e = uTexel * 1.5;
  vec4 a1 = texture2D(uMap, vMap + vec2(e.x, 0.0)), a2 = texture2D(uMap, vMap - vec2(e.x, 0.0));
  vec4 b1 = texture2D(uMap, vMap + vec2(0.0, e.y)), b2 = texture2D(uMap, vMap - vec2(0.0, e.y));
  vec2 slope = vec2(dot(a1.rgb - a2.rgb, grey3), dot(b1.rgb - b2.rgb, grey3));
  float deep = smoothstep(0.0, 0.35, vDeep) * (1.0 - uGhost);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), n) + vec3(1e-4, 0.0, 0.0));
  n = normalize(n - (side * slope.x + cross(n, side) * slope.y) * 1.5 * deep / (0.35 + dot(col, grey3)));
  vec3 L = normalize(vec3(-0.45, 0.75, 0.85));
  vec3 V = normalize(cameraPosition - vWorld);
  float lit = max(dot(n, L), 0.0);
  // The picture already holds its own light; this only rounds it off as it turns.
  float round = 0.6 + 0.52 * lit + 0.1 * max(dot(n, normalize(vec3(0.8, 0.1, 0.6))), 0.0);

  if (uGhost > 0.5) {
    // Not here yet: the shape of it, pale as tissue, with a line drawn round.
    float grey = dot(col, vec3(0.3, 0.59, 0.11));
    float line = 1.0 - smoothstep(0.05, 0.05 + fwidth(vDeep) * 1.5, vDeep);
    vec3 g = mix(vec3(0.8 + 0.12 * lit + 0.08 * grey), vec3(0.2), line * 0.75);
    gl_FragColor = vec4(g, cover);
    #include <colorspace_fragment>
    return;
  }

  vec3 c = col * round;
  c += vec3(0.95) * pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.035;
  c += (0.4 + 0.6 * col) * pow(max(dot(reflect(-L, n), V), 0.0), 14.0) * 0.09 * uSheen;
  c *= mix(0.88, 1.04, smoothstep(-0.7, 0.6, vWorld.y));
  c *= mix(1.0, 0.62, smoothstep(0.0, -0.6, vSide) * (1.0 - uFold));
  if (uBusy > 0.5) {
    float at = fract(uTime * 0.38) * 2.4 - 0.7;
    c = mix(c, vec3(0.95), 0.12) + vec3(0.5) * exp(-pow((vUv.x * 0.8 + (1.0 - vUv.y) * 0.4 - at) * 5.0, 2.0));
  }
  gl_FragColor = vec4(c * uDim, cover);
  #include <colorspace_fragment>
}`;

/** Gone before the bottom of the stage, so no shadow ends in a line. */
const SHADOW_FRAG = /* glsl */ `
uniform sampler2D uSoft; uniform float uK; varying vec2 vUv; varying float vLow;
void main() { gl_FragColor = vec4(0.07, 0.07, 0.09, texture2D(uSoft, vUv).r * uK * smoothstep(-1.0, -0.62, vLow)); }`;

/** One piece on the stage. */
class Hang {
  readonly root = new THREE.Group();
  readonly swing = new THREE.Group();
  readonly body = new THREE.Group();
  readonly gear = new THREE.Group();
  readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly cloth: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly u;
  tex: THREE.Texture | null = null;
  softTex: THREE.DataTexture | null = null;
  m: Measured | null = null;
  size = { w: 0.7, h: 0.75 };
  drop = 0.13;
  loading = false;
  dead = false;
  /** Where it's headed, and the springs that take it there. */
  readonly s: Record<"x" | "y" | "z" | "turn" | "lean" | "scale" | "fold" | "gear" | "show" | "dim", Spring>;
  wait = 0;
  /** The side it left the outfit by: -1 left, 1 right, 0 when it goes back to its place on the rail. */
  out = 0;
  // The swing: in the piece's own plane, and through it.
  a = 0;
  va = 0;
  b = 0;
  vb = 0;
  trail = new THREE.Vector2();
  private lastV = { x: 0, z: 0 };

  constructor(
    public readonly piece: ScenePiece,
    flat: THREE.PlaneGeometry,
    blank: THREE.Texture,
  ) {
    const sp = (v: number, k = 90, z = 0.82): Spring => ({ v, d: 0, to: v, k, c: 2 * Math.sqrt(k) * z });
    this.s = { x: sp(0), y: sp(RAIL_Y), z: sp(0), turn: sp(0, 80), lean: sp(0), scale: sp(1), fold: sp(0, 46, 1), gear: sp(1, 120, 1), show: sp(0, 14, 1), dim: sp(1, 60, 1) };
    const shared = {
      uMap: { value: blank },
      uSize: { value: new THREE.Vector2(0.7, 0.75) },
      uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 1024) },
      uBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uTime: { value: 0 },
      uFold: { value: 0 },
      uLife: { value: 1 },
      uTrail: { value: this.trail },
      uShow: { value: 0 },
      uDim: { value: 1 },
      uGhost: { value: piece.ghost ? 1 : 0 },
      uBusy: { value: piece.busy ? 1 : 0 },
      uLoaded: { value: 0 },
      uSheen: { value: piece.category === "shoes" || piece.category === "outer" ? 1 : 0.35 },
    };
    this.u = shared;
    const mat = new THREE.ShaderMaterial({ uniforms: shared, vertexShader: CLOTH_VERT, fragmentShader: CLOTH_FRAG, transparent: true });
    this.cloth = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.cloth.frustumCulled = false;
    this.body.add(this.cloth);
    this.swing.add(this.gear, this.body);
    this.root.add(this.swing);
    this.shadow = new THREE.Mesh(
      flat,
      new THREE.ShaderMaterial({ uniforms: { uSoft: { value: blank as THREE.Texture }, uK: { value: 0 } }, vertexShader: "varying vec2 vUv; varying float vLow; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);vLow=gl_Position.y/gl_Position.w;}", fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false }),
    );
    this.shadow.renderOrder = -1;
    this.shadow.frustumCulled = false;
    this.root.visible = this.shadow.visible = false;
  }

  /** The middle of the piece, below its hook. */
  get mid() {
    return this.drop + this.size.h / 2;
  }

  physics(dt: number, time: number, still: boolean, life: number) {
    const s = this.s;
    if (this.wait > 0) this.wait -= dt;
    else for (const k in s) spring(s[k as keyof typeof s], dt, still);
    const ax = (s.x.d - this.lastV.x) / dt;
    const az = (s.z.d - this.lastV.z) / dt;
    this.lastV = { x: s.x.d, z: s.z.d };
    const cos = Math.cos(s.turn.v);
    const sin = Math.sin(s.turn.v);
    const push = (v: number) => THREE.MathUtils.clamp(v, -14, 14);
    const heavy = this.piece.category === "outer" || this.piece.category === "shoes" ? 0.75 : 1;
    // A pendulum hung from the rail, pushed by the hook's own acceleration.
    // Laid out with no hanger it only leans into the move and settles, so an outfit never sways as one card.
    const free = 0.3 + 0.7 * THREE.MathUtils.clamp(s.gear.v, 0, 1);
    this.va += (-34 * this.a - (2.1 / free) * this.va + push(ax * cos - az * sin) * 0.85 * heavy * free) * dt;
    this.vb += (-40 * this.b - (2.6 / free) * this.vb - push(ax * sin + az * cos) * 0.7 * heavy * free) * dt;
    this.a = THREE.MathUtils.clamp(this.a + this.va * dt, -0.5, 0.5);
    this.b = THREE.MathUtils.clamp(this.b + this.vb * dt, -0.4, 0.4);
    if (still) this.a = this.b = this.va = this.vb = 0;
    const ease = 1 - Math.exp(-dt * 9);
    this.trail.x += (THREE.MathUtils.clamp(-this.va * 0.05, -0.12, 0.12) - this.trail.x) * ease;
    this.trail.y += (THREE.MathUtils.clamp(this.vb * 0.05, -0.1, 0.1) - this.trail.y) * ease;

    this.root.position.set(s.x.v, s.y.v, s.z.v);
    this.root.rotation.set(0, s.turn.v, s.lean.v);
    this.root.scale.setScalar(Math.max(0.001, s.scale.v));
    this.swing.rotation.set(this.b, 0, this.a);
    this.body.position.y = -this.drop;
    // The hanger comes and goes with its piece, never left on the rail alone.
    const gear = s.gear.v * THREE.MathUtils.smoothstep(s.show.v, 0.12, 0.45);
    this.gear.scale.setScalar(Math.max(0.001, gear));
    this.gear.visible = gear > 0.02;
    // Leaving is quicker than arriving.
    s.show.k = s.show.to ? 14 : 60;
    s.show.c = 2 * Math.sqrt(s.show.k);
    this.u.uTime.value = time;
    this.u.uFold.value = s.fold.v;
    this.u.uShow.value = s.show.v;
    this.u.uDim.value = s.dim.v;
    this.u.uLife.value = still ? 0 : life;
    this.root.visible = s.show.v > 0.004;
  }

  /** The body its picture gives it; again when it's hung afresh. */
  wear(m: Measured) {
    const g = garment(m.cover, this.piece.category, this.size.w, this.size.h);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(g.position, 3));
    geo.setAttribute("normal", new THREE.BufferAttribute(g.normal, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(g.uv, 2));
    geo.setAttribute("aSide", new THREE.BufferAttribute(g.side, 1));
    geo.setAttribute("aDeep", new THREE.BufferAttribute(g.deep, 1));
    geo.setIndex(new THREE.BufferAttribute(g.index, 1));
    this.cloth.geometry.dispose();
    this.cloth.geometry = geo;
    this.softTex?.dispose();
    const t = new THREE.DataTexture(softShadow(m.cover), 64, 64, THREE.RedFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    this.softTex = this.shadow.material.uniforms.uSoft!.value = t;
  }

  castShadow(z: number, k: number) {
    const s = this.s;
    const c = Math.abs(Math.cos(s.turn.v));
    const away = Math.max(0.03, s.z.v - z) * (1 - s.fold.v * 0.55);
    const sc = s.scale.v;
    const foldH = 1 - s.fold.v * 0.5;
    const foldW = 1 - s.fold.v * 0.42;
    this.shadow.visible = this.root.visible && !this.piece.ghost && this.u.uLoaded.value > 0;
    this.shadow.position.set(s.x.v + away * 0.24 - Math.sin(this.a) * this.mid * sc, s.y.v - (this.drop + (this.size.h * foldH) / 2) * sc - away * 0.3, z + 0.004);
    // Twice the piece, since the soft picture keeps half of itself for the blur; deeper pieces throw a wider one.
    const thick = Math.abs(Math.sin(s.turn.v)) * 0.16;
    this.shadow.scale.set(2 * (this.size.w * c * foldW + thick) * sc * (1 + away * 0.12), 2 * this.size.h * foldH * sc * (1 + away * 0.06), 1);
    this.shadow.rotation.z = s.lean.v + this.a;
    this.shadow.material.uniforms.uK!.value = (0.17 / (1 + away * 0.35)) * Math.min(1, s.show.v * 1.2) * k;
  }

  dispose() {
    this.dead = true;
    this.tex?.dispose();
    this.softTex?.dispose();
    this.cloth.geometry.dispose();
    for (const m of [this.cloth, this.shadow]) m.material.dispose();
    this.gear.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.root.removeFromParent();
    this.shadow.removeFromParent();
  }
}

/** As sharp as the screen, short of more pixels than a phone or laptop can fill at a full frame rate. */
const sharpness = (c: HTMLCanvasElement) => {
  const { width, height } = c.getBoundingClientRect();
  return Math.max(1, Math.min(canvasDpr(3), Math.sqrt(4.5e6 / Math.max(1, width * height))));
};

const roundedRect = (w: number, h: number, r: number) => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y).lineTo(x + w - r, y).quadraticCurveTo(x + w, y, x + w, y + r).lineTo(x + w, y + h - r).quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h).quadraticCurveTo(x, y + h, x, y + h - r).lineTo(x, y + r).quadraticCurveTo(x, y, x + r, y);
  return s;
};

/** Shoes and hats go in the case as they are. */
const foldable = (h: Hang) => h.piece.category !== "shoes" && h.piece.category !== "accessory";

const CASE = { w: 1.12, h: 1.36, d: 0.2 };

export class ClosetScene {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 30);
  private readonly geo = new THREE.PlaneGeometry(1, 1);
  private readonly blank: THREE.DataTexture;
  private readonly rail = new THREE.Group();
  private readonly suitcase = new THREE.Group();
  private readonly lid = new THREE.Group();
  /** The rail, the hangers and the hooks: thin black lines on a white room. */
  private readonly black = new THREE.MeshStandardMaterial({ color: "#161616", metalness: 0.35, roughness: 0.42 });
  private readonly steel = new THREE.MeshStandardMaterial({ color: "#98989d", metalness: 1, roughness: 0.22 });
  private readonly env: THREE.Texture;
  private readonly dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly fall: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly hangs = new Map<string, Hang>();
  private order: string[] = [];
  private mode: Mode = "rail";
  private look: string[] = [];
  private packing: string[] = [];
  private packed = new Set<string>();
  private open: string | null = null;
  private sky: Sky = "clear";
  private inset: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private still = false;
  private W = 1;
  private H = 1;
  private raf = 0;
  private last = 0;
  private time = 0;
  private shown = true;
  private dead = false;
  /** The first look is ready to be drawn (readyFirst.ts). */
  private begun = false;
  /** When nothing has moved for a while the cloth comes to rest and drawing stops; any touch starts it again. */
  private till = 0;
  private asleep = false;
  private life = 1;
  private readyAt = 0;
  private slow = 0;
  /** Pieces are given their bodies one after another. */
  private turn: Promise<void> = Promise.resolve();
  /** The rail: where it is (in pieces), how fast, and where it's being taken. */
  private at = 0;
  private speed = 0;
  private entered = false;
  private aim = 0;
  private held = false;
  private spun = 0;
  private spinV = 0;
  private focusId = "";
  private wheel = 0;
  private readonly pointer = new THREE.Vector2();
  private readonly glance = new THREE.Vector2();
  private keys = new Set<string>();
  private view = { d: 5, y: 0, ox: 0, oy: 0, started: false };
  private caseIn: Spring = { v: 0, d: 0, to: 0, k: 38, c: 11 };
  /** The case stands right of the middle where there is room for its open lid beside it. */
  private caseX = 0;
  private lidOpen: Spring = { v: 0, d: 0, to: 0, k: 30, c: 9 };
  private drag: { id: number; x: number; y: number; t: number; x0: number; y0: number; moved: boolean } | null = null;
  /** The outfit piece under the finger, and how far it has been pushed. */
  private pull: { id: string; by: number } | null = null;
  private readonly off: Array<() => void> = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly on: Hooks,
    reduce: boolean,
    /** On a page that scrolls: only a sideways wheel runs the rail. */
    private readonly inPage = false,
  ) {
    this.still = reduce;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(sharpness(canvas));
    this.gl.setClearColor("#ffffff", 1);
    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.blank.needsUpdate = true;

    const pm = new THREE.PMREMGenerator(this.gl);
    this.env = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.75;
    const key = new THREE.DirectionalLight("#ffffff", 1.6);
    key.position.set(-1.6, 3, 3);
    this.scene.add(key);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0085, 0.0085, 40, 24), this.steel);
    rod.rotation.z = Math.PI / 2;
    this.rail.add(rod);
    this.rail.position.y = RAIL_Y;
    this.scene.add(this.rail);

    this.buildCase();
    this.dust = this.buildDust();
    this.fall = this.buildFall();
    this.scene.add(this.dust, this.fall);
    this.listen();
    this.resize();
    const looks = readyFirst(this.gl, this.scene, () => this.wake());
    void looks.first(this.cam).then(() => {
      this.begun = true;
      cancelAnimationFrame(this.raf);
      if (this.shown) this.raf = requestAnimationFrame(this.tick);
    });
  }

  /** Something changed or he touched it: draw for a while. */
  private wake() {
    this.till = performance.now() + 9000;
    if (!this.asleep || this.dead) return;
    this.asleep = false;
    this.last = 0;
    if (this.shown) this.raf = requestAnimationFrame(this.tick);
  }

  /* ── what the page tells it ── */

  setPieces(list: ScenePiece[]) {
    this.wake();
    const want = new Set(list.map((p) => p.id));
    for (const [id, h] of this.hangs)
      if (!want.has(id)) {
        h.dispose();
        this.hangs.delete(id);
      }
    for (const p of list) {
      const have = this.hangs.get(p.id);
      if (have && have.piece.src === p.src && have.piece.category === p.category && !!have.piece.ghost === !!p.ghost) {
        continue;
      }
      const h = new Hang({ ...p }, this.geo, this.blank);
      if (have) {
        for (const k in h.s) Object.assign(h.s[k as keyof typeof h.s], have.s[k as keyof typeof have.s]);
        h.s.show.v = 0;
        have.dispose();
      }
      this.hangs.set(p.id, h);
      this.scene.add(h.root, h.shadow);
    }
    this.focusId = "";
  }

  /** The pieces on the rail, in order. They come in from the side they're nearest, one after another. */
  setOrder(ids: string[], keep?: string) {
    this.wake();
    const same = ids.length === this.order.length && ids.every((id, i) => id === this.order[i]);
    if (same) return;
    const before = new Set(this.order);
    this.order = ids;
    const i = keep ? ids.indexOf(keep) : -1;
    const stays = ids.some((id) => before.has(id));
    this.at = this.aim = i >= 0 ? i : !stays ? 0 : Math.min(Math.round(this.aim), Math.max(0, ids.length - 1));
    this.speed = 0;
    if (!this.entered && ids.length > 4) {
      // The first time in, the rail runs a little way along before it settles.
      this.entered = true;
      this.aim = Math.min(5, Math.floor(ids.length / 2));
      this.at = this.still ? this.aim : 0;
    }
    this.focusId = "";
    ids.forEach((id, n) => {
      const h = this.hangs.get(id);
      if (!h || before.has(id)) return;
      const d = n - this.at;
      const p = railPlace(d);
      h.s.x.v = p.x + (d < 0 ? -1.5 : 1.5);
      h.s.x.d = 0;
      h.s.y.v = RAIL_Y;
      h.s.turn.v = p.turn;
      h.s.show.v = 0;
      h.s.gear.v = 1;
      h.s.fold.v = 0;
      h.wait = this.still ? 0 : 0.05 + Math.min(10, Math.abs(d)) * 0.045;
    });
  }

  setMode(mode: Mode, open: string | null = null) {
    this.wake();
    if (mode === this.mode && open === this.open) return;
    const from = this.mode;
    this.mode = mode;
    this.open = open;
    this.spun = this.spinV = 0;
    this.caseIn.to = mode === "pack" ? 1 : 0;
    this.lidOpen.to = mode === "pack" ? 1 : 0;
    if (from !== mode) for (const h of this.hangs.values()) h.out = 0;
    if (from !== mode && !this.still) this.stagger();
  }

  /** The outfit's pieces. A changed one leaves to the left as the new one arrives from the right. */
  setLook(ids: string[], dir = 1) {
    this.wake();
    const before = new Set(this.look);
    for (const id of before) if (!ids.includes(id) && this.hangs.has(id)) this.hangs.get(id)!.out = -dir;
    this.look = ids;
    if (this.mode !== "look") return;
    for (const id of ids)
      if (!before.has(id)) {
        const h = this.hangs.get(id);
        if (!h) continue;
        h.out = 0;
        const p = this.lookPlace(h);
        h.s.x.v = p.x + dir * 1.7;
        h.s.x.d = 0;
        h.s.y.v = p.y;
        h.s.z.v = p.z;
        h.s.turn.v = dir * 1.1;
        h.s.show.v = Math.max(h.s.show.v, 0.55);
        h.s.gear.v = 0;
        h.wait = 0;
      }
    if (!this.still && ids.every((id) => !before.has(id))) this.dress();
  }

  setPack(ids: string[], packed: Set<string>) {
    this.wake();
    const fresh = ids.filter((id) => !this.packing.includes(id));
    this.packing = ids;
    this.packed = packed;
    if (!this.still) fresh.forEach((id, i) => this.hangs.get(id) && (this.hangs.get(id)!.wait = 0.35 + i * 0.09));
  }

  setSky(sky: Sky) {
    this.wake();
    this.sky = sky;
  }

  setInsets(i: Insets) {
    this.wake();
    this.inset = i;
  }

  focus(i: number) {
    this.wake();
    this.aim = THREE.MathUtils.clamp(i, 0, Math.max(0, this.order.length - 1));
  }

  nudge(n: number) {
    this.focus(Math.round(this.aim) + n);
  }

  /** A hand run along the rail: the pieces it passes swing. */
  private brush(from: number, to: number) {
    const half = Math.tan((FOV * Math.PI) / 360) * this.view.d * this.cam.aspect;
    const [a, b] = [from * half, to * half];
    for (const h of this.hangs.values())
      if (h.root.visible && h.s.x.v > Math.min(a, b) && h.s.x.v <= Math.max(a, b)) h.va += THREE.MathUtils.clamp((b - a) * 9, -0.9, 0.9);
  }

  /** Gold thread off the pieces being worn. */
  burst(ids: string[]) {
    this.wake();
    if (this.still) return;
    const pos = this.dust.geometry.getAttribute("position") as THREE.BufferAttribute;
    const vel = this.dust.geometry.getAttribute("aVel") as THREE.BufferAttribute;
    const at = ids.map((id) => this.hangs.get(id)).filter((h): h is Hang => !!h);
    if (!at.length) return;
    for (let i = 0; i < pos.count; i++) {
      const h = at[i % at.length]!;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * 0.42 * h.s.scale.v;
      pos.setXYZ(i, h.s.x.v + Math.cos(a) * r, h.s.y.v - h.mid * h.s.scale.v + Math.sin(a) * r * 1.15, h.s.z.v + 0.12);
      vel.setXYZ(i, Math.cos(a) * (0.1 + Math.random() * 0.35), Math.sin(a) * 0.25 + 0.25 + Math.random() * 0.35, Math.random() * 0.5);
      h.vb += 0.02;
    }
    pos.needsUpdate = vel.needsUpdate = true;
    this.dust.material.uniforms.uAge!.value = 0;
  }

  setShown(shown: boolean) {
    if (shown === this.shown) return;
    this.shown = shown;
    this.asleep = false;
    this.wake();
    cancelAnimationFrame(this.raf);
    this.last = 0;
    if (shown && !this.dead) this.raf = requestAnimationFrame(this.tick);
  }

  resize() {
    this.wake();
    const r = this.canvas.getBoundingClientRect();
    this.W = Math.max(1, Math.round(r.width));
    this.H = Math.max(1, Math.round(r.height));
    this.gl.setSize(this.W, this.H, false);
    this.cam.aspect = this.W / this.H;
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    for (const f of this.off) f();
    for (const h of this.hangs.values()) h.dispose();
    this.hangs.clear();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      for (const x of Array.isArray(mat) ? mat : mat ? [mat] : []) x.dispose();
    });
    this.env.dispose();
    this.blank.dispose();
    this.gl.dispose();
  }

  /* ── building ── */

  private gearFor(h: Hang) {
    const { category } = h.piece;
    const { w } = h.size;
    const g = h.gear;
    g.clear();
    const hook = (len: number) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = (205 - i * 19) * (Math.PI / 180);
        pts.push(new THREE.Vector3(Math.cos(a) * 0.021, Math.sin(a) * 0.021 + 0.004, 0));
      }
      pts.push(new THREE.Vector3(0.004, -0.036, 0), new THREE.Vector3(0, -0.055, 0), new THREE.Vector3(0, -len, 0));
      return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), 64, 0.0038, 12), this.steel);
    };
    const bar = (len: number, y: number, r: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), m);
      b.rotation.z = Math.PI / 2;
      b.position.y = y;
      return b;
    };
    if (category === "bottom" || category === "accessory") {
      h.drop = 0.115;
      g.add(hook(h.drop - 0.02), bar(w * 0.86, -h.drop + 0.018, 0.0045, this.black));
      for (const x of [-0.34, 0.34]) {
        const clip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.046, 0.04), this.black);
        clip.position.set(x * w, -h.drop - 0.002, 0);
        g.add(clip);
      }
    } else if (category === "shoes") {
      // A little shelf, hung from the rail by two wires.
      h.drop = 0.42;
      const y = -h.drop - h.size.h - 0.012;
      const board = new THREE.Mesh(new THREE.BoxGeometry(w * 1.12, 0.022, 0.2), this.black);
      board.position.y = y;
      g.add(board);
      for (const s of [-1, 1]) {
        const a = new THREE.Vector3(0, -0.01, 0);
        const b = new THREE.Vector3(s * w * 0.53, y, 0);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.0018, 8), this.steel));
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0205, 0.0034, 12, 32), this.steel);
      g.add(ring);
    } else {
      h.drop = 0.125;
      g.add(hook(h.drop + 0.03));
      // Only what shows inside the neck; the rest of it is under the shoulders.
      const s = Math.min(0.12, w * 0.15);
      const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(-s, -h.drop - 0.075, -0.004), new THREE.Vector3(-s * 0.45, -h.drop - 0.048, -0.004), new THREE.Vector3(0, -h.drop - 0.03, -0.004), new THREE.Vector3(s * 0.45, -h.drop - 0.048, -0.004), new THREE.Vector3(s, -h.drop - 0.075, -0.004)]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(arm, 24, 0.008, 8), this.black));
    }
  }

  private buildCase() {
    const { w, h, d } = CASE;
    const hide = new THREE.MeshStandardMaterial({ color: "#0b0b0b", roughness: 0.6, metalness: 0, envMapIntensity: 0.6 });
    const lining = new THREE.MeshStandardMaterial({ color: "#a8a5a0", roughness: 1, envMapIntensity: 0.5 });
    const shell = () => {
      const g = new THREE.Group();
      const ring = roundedRect(w, h, 0.1);
      ring.holes.push(roundedRect(w - 0.055, h - 0.055, 0.08));
      const side = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: d, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 3, curveSegments: 14 }), hide);
      const floor = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(w - 0.04, h - 0.04, 0.09), 12), lining);
      floor.position.z = 0.012;
      const back = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(w, h, 0.1), 12), hide);
      back.rotation.y = Math.PI;
      g.add(side, floor, back);
      return g;
    };
    const base = shell();
    for (const y of [-0.33, 0.33]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, d + 0.02), this.steel);
      strap.position.set(w / 2 + 0.008, y, d / 2);
      base.add(strap);
    }
    const top = shell();
    top.rotation.y = Math.PI;
    // The lid's lining: a panel zipped in, and a pocket across the foot of it.
    const panel = (pw: number, ph: number, y: number, z: number, color: string) => {
      const m = new THREE.Mesh(new THREE.ShapeGeometry(roundedRect(pw, ph, 0.045), 12), new THREE.MeshStandardMaterial({ color, roughness: 0.95, envMapIntensity: 0.5 }));
      m.position.set(0, y, z);
      const zip = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(roundedRect(pw, ph, 0.045).getPoints(12)), new THREE.LineBasicMaterial({ color: "#4a4845" }));
      zip.position.set(0, y, z + 0.002);
      top.add(m, zip);
    };
    panel(w - 0.17, h - 0.17, 0, d * 0.45, "#b3b0aa");
    panel(w - 0.25, (h - 0.25) * 0.42, -(h - 0.25) * 0.27, d * 0.5, "#a5a29c");
    const pull = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.05, 4, 8), this.steel);
    pull.rotation.z = Math.PI / 2;
    pull.position.set(0.3, -(h - 0.25) * 0.06, d * 0.5 + 0.008);
    top.add(pull);
    top.position.set(w / 2, 0, d * 0.8);
    this.lid.position.set(-w / 2, 0, d);
    this.lid.add(top);
    this.suitcase.add(base, this.lid);
    this.suitcase.visible = false;
    this.scene.add(this.suitcase);
  }

  private buildDust() {
    const n = 260;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aVel", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(Float32Array.from({ length: n }, Math.random), 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uAge: { value: 9 }, uPx: { value: 1 } },
      vertexShader: `attribute vec3 aVel; attribute float aSeed; uniform float uAge, uPx; varying float vA; varying float vS;
        void main(){ float t=uAge/(1.1+aSeed*1.1); vA=clamp(1.0-t,0.0,1.0); vS=aSeed;
        float e=1.0-exp(-uAge*2.2); vec3 p=position+aVel*e+vec3(sin(uAge*3.0+aSeed*40.0)*0.03,-uAge*uAge*0.05,0.0);
        vec4 v=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*v; gl_PointSize=uPx*(10.0+aSeed*22.0)/-v.z; }`,
      fragmentShader: `varying float vA; varying float vS; void main(){ vec2 q=gl_PointCoord-0.5; float a=vS*6.28; q=mat2(cos(a),-sin(a),sin(a),cos(a))*q;
        float k=smoothstep(0.5,0.1,abs(q.x))*smoothstep(0.09,0.02,abs(q.y+0.12*sin(q.x*7.0))); if(k*vA<0.02) discard; gl_FragColor=vec4(mix(vec3(0.62,0.44,0.16),vec3(0.8,0.62,0.3),vS),k*vA); }`,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 5;
    return p;
  }

  private buildFall() {
    const n = 150;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, i) => (i % 3 === 0 ? (Math.random() - 0.5) * 5 : i % 3 === 1 ? Math.random() * 3 : -0.45 + Math.random() * 1.7)), 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(Float32Array.from({ length: n }, Math.random), 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uK: { value: 0 }, uRain: { value: 0 } },
      vertexShader: `attribute float aSeed; uniform float uTime,uPx,uRain; varying float vS; void main(){ vS=aSeed; vec3 p=position;
        float sp=mix(0.14+aSeed*0.16,2.6+aSeed,uRain); p.y=1.5-mod(p.y+uTime*sp,3.0); p.x+=mix(sin(uTime*(0.5+aSeed)+aSeed*30.0)*0.1,0.0,uRain);
        vec4 v=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*v; gl_PointSize=uPx*mix(5.0+aSeed*13.0,46.0,uRain)/-v.z; }`,
      fragmentShader: `uniform float uK,uRain; varying float vS; void main(){ vec2 q=gl_PointCoord-0.5; float a=mix(smoothstep(0.5,0.1,length(q)),smoothstep(0.02,0.0,abs(q.x))*smoothstep(0.5,0.0,abs(q.y))*0.6,uRain); a*=uK*(0.35+vS*0.6); if(a<0.01) discard; gl_FragColor=vec4(vec3(0.62,0.66,0.72),a); }`,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 4;
    return p;
  }

  private coming = 0;
  private async load(h: Hang) {
    h.loading = true;
    this.coming++;
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = h.piece.src;
      await img.decode();
      if (h.dead) return;
      const m = measure(img);
      h.m = m;
      h.size = sizeOf(h.piece.category, m);
      // One a frame: a rail filling up never stutters.
      await (this.turn = this.turn.then(() => new Promise<void>((ok) => requestAnimationFrame(() => ok()))));
      if (h.dead) return;
      h.wear(m);
      const t = new THREE.CanvasTexture(bleed(img));
      t.premultiplyAlpha = true;
      t.anisotropy = Math.min(12, this.gl.capabilities.getMaxAnisotropy());
      h.tex = t;
      h.u.uMap.value = t;
      h.u.uSize.value.set(h.size.w, h.size.h);
      h.u.uTexel.value.set(1 / img.naturalWidth, 1 / img.naturalHeight);
      h.u.uBox.value.set(m.box[0], m.box[1], m.box[2], m.box[3]);
      h.u.uLoaded.value = 1;
      this.gearFor(h);
      this.gl.initTexture(t);
      h.s.show.v = 0;
    } catch {
      h.u.uLoaded.value = 0;
    } finally {
      this.coming--;
      this.wake();
    }
  }

  /* ── where each piece belongs ── */

  /** A whole outfit arrives in the order he'd dress: trousers, top, layer, shoes, then the extras. */
  private dress() {
    const order: Category[] = ["bottom", "dress", "top", "outer", "shoes", "accessory"];
    const pieces = this.look.map((id) => this.hangs.get(id)).filter((h): h is Hang => !!h);
    pieces.sort((a, b) => order.indexOf(a.piece.category) - order.indexOf(b.piece.category));
    pieces.forEach((h, i) => {
      h.wait = 0.06 + i * 0.13;
      h.s.show.v = 0;
    });
  }

  private stagger() {
    const order = this.order;
    order.forEach((id, i) => {
      const h = this.hangs.get(id);
      if (h) h.wait = Math.min(0.4, Math.abs(i - this.at) * 0.03);
    });
    if (this.mode === "look") this.dress();
    if (this.mode === "pack") this.packing.forEach((id, i) => this.hangs.get(id) && (this.hangs.get(id)!.wait = 0.45 + i * 0.09));
  }

  /** An outfit, dressed top to toe: the top over the trousers' waist, the layer hung open beside and behind, the shoes in front. */
  private lookPlace(h: Hang): { x: number; y: number; z: number; turn: number; lean: number; scale: number } {
    const cat = h.piece.category;
    const ids = this.look.map((id) => this.hangs.get(id)).filter((x): x is Hang => !!x);
    const layered = ids.some((x) => x.piece.category === "outer");
    const shift = layered ? 0.17 : 0;
    if (cat === "outer") return { x: -0.33, y: 0.82 + h.drop, z: -0.22, turn: 0.32, lean: 0.03, scale: 1.02 };
    if (cat === "bottom") return { x: shift + 0.02, y: 0.13 + h.drop, z: -0.08, turn: -0.05, lean: 0, scale: h.size.h < 0.7 ? 1 : 0.96 };
    if (cat === "shoes") return { x: shift + 0.27, y: -0.93 + h.drop + h.size.h, z: 0.22, turn: -0.12, lean: 0, scale: 1 };
    if (cat === "accessory") return { x: shift + 0.5, y: 0.7 + h.drop, z: 0.05, turn: -0.2, lean: 0.06, scale: 1 };
    return { x: shift, y: 0.76 + h.drop, z: 0.08, turn: -0.06, lean: 0, scale: 1 };
  }

  private targets() {
    const { mode } = this;
    const inLook = new Set(mode === "look" ? this.look : []);
    const inCase = mode === "pack" ? this.packing : [];
    const n = inCase.length;
    const cols = n > 12 ? 4 : n > 4 ? 3 : 2;
    const rows = Math.max(1, Math.ceil(n / cols));
    const cw = (CASE.w - 0.14) / cols;
    const ch = Math.min((CASE.h - 0.14) / rows, 0.44);
    const want: Array<{ h: Hang; d: number }> = [];
    for (const [id, h] of this.hangs) {
      const s = h.s;
      const i = this.order.indexOf(id);
      let near = false;
      s.fold.to = 0;
      s.dim.to = 1;
      if (inLook.has(id)) {
        near = true;
        Object.entries(this.lookPlace(h)).forEach(([k, v]) => (s[k as "x"].to = v));
        s.gear.to = 0;
        s.show.to = 1;
        if (this.pull?.id === id) {
          s.x.to += this.pull.by;
          s.turn.to += this.pull.by * 0.7;
        }
      } else if (inCase.includes(id)) {
        near = true;
        const k = inCase.indexOf(id);
        const row = Math.floor(k / cols);
        const inRow = row === rows - 1 ? n - row * cols : cols;
        const flat = foldable(h);
        const sc = flat ? fitOf(h.size, cw * 0.88, ch * 0.88) : Math.min((cw * 0.86) / h.size.w, (ch * 0.8) / h.size.h, 1);
        const done = this.packed.has(id);
        s.scale.to = sc;
        s.x.to = ((k % cols) - (inRow - 1) / 2) * cw + this.caseX;
        s.y.to = ((rows - 1) / 2 - row) * ch + (h.drop + h.size.h / (flat ? 4 : 2)) * sc;
        s.z.to = WALL_Z + (done ? 0.13 : 0.34);
        s.turn.to = 0;
        s.lean.to = ((k * 37) % 7) * 0.012 - 0.036;
        s.fold.to = foldable(h) ? 1 : 0;
        s.gear.to = 0;
        s.show.to = 1;
        s.dim.to = done ? 0.72 : 1;
      } else if (mode === "piece" && id === this.open) {
        near = true;
        s.x.to = 0;
        s.y.to = h.mid;
        s.z.to = 0.55;
        s.turn.to = this.spun;
        s.lean.to = 0;
        s.scale.to = 1;
        s.gear.to = 1;
        s.show.to = 1;
      } else if (i >= 0) {
        const d = i - this.at;
        const p = railPlace(d);
        near = Math.abs(d) < 14;
        const aside = mode === "rail" ? 0 : Math.sign(d || 1) * (mode === "piece" ? 1.7 : 2.4);
        s.x.to = mode === "look" && h.out ? h.out * 2 : p.x + aside;
        s.y.to = RAIL_Y;
        s.z.to = p.z;
        s.turn.to = p.turn;
        s.lean.to = 0;
        s.scale.to = 1;
        s.gear.to = 1;
        s.show.to = near && (mode === "rail" || mode === "piece") ? 1 : 0;
        s.dim.to = mode === "piece" ? 0.7 : 1 - Math.min(0.2, Math.abs(d) * 0.06);
        // While the rail runs the hooks follow it directly; the springs would smear a fast flick.
        if (mode === "rail" && h.wait <= 0 && Math.abs(s.x.v - s.x.to) < 0.3) {
          s.x.k = 420;
          s.x.c = 41;
          s.turn.k = 160;
          s.turn.c = 22;
        } else {
          s.x.k = 90;
          s.x.c = 15.6;
          s.turn.k = 80;
          s.turn.c = 14.7;
        }
      } else {
        s.show.to = 0;
      }
      if (near && !h.loading) want.push({ h, d: i >= 0 && !inLook.has(id) && !inCase.includes(id) ? Math.abs(i - this.at) : 0 });
      if (!h.u.uLoaded.value) s.show.to = 0;
      // A long rail keeps only the pieces about it in memory.
      if (!near && h.loading && h.tex && i >= 0 && Math.abs(i - this.at) > 20) {
        h.tex.dispose();
        h.softTex?.dispose();
        h.tex = h.softTex = null;
        h.u.uLoaded.value = 0;
        h.loading = false;
      }
    }
    // What faces him comes first, a few at a time, then the rest of the rail outwards from there.
    want.sort((a, b) => a.d - b.d);
    for (const { h } of want.slice(0, Math.max(0, 3 - this.coming))) void this.load(h);
  }

  /* ── the frame ── */

  private readonly tick = (now: number) => {
    if (this.dead || !this.shown || !this.begun) return;
    const front = this.hangs.get(this.order[Math.round(this.at)] ?? "");
    const making = !this.still && !!front?.piece.busy;
    const idle = now > this.till && !this.drag && !this.keys.size && !this.coming && !making;
    this.life += ((idle ? 0 : 1) - this.life) * (1 - Math.exp((this.last - now) / 400));
    if (idle && this.life < 0.01 && !this.fall.visible) {
      this.asleep = true;
      return;
    }
    this.raf = requestAnimationFrame(this.tick);
    const raw = this.last ? (now - this.last) / 1000 : 1 / 60;
    this.last = now;
    // A machine that can't keep up gets fewer pixels, not fewer frames.
    this.slow = raw > 1 / 34 ? this.slow + 1 : Math.max(0, this.slow - 2);
    if (this.slow > 50 && this.gl.getPixelRatio() > 1) {
      this.gl.setPixelRatio(Math.max(1, this.gl.getPixelRatio() - 0.5));
      this.resize();
      this.slow = 0;
    }
    const left = Math.min(raw, 0.1);
    const steps = Math.max(1, Math.ceil(left / (1 / 90)));
    const dt = left / steps;
    for (let i = 0; i < steps; i++) this.step(dt);
    this.paint(left);
    this.gl.render(this.scene, this.cam);
    if (!this.readyAt && [...this.hangs.values()].some((h) => h.u.uLoaded.value)) {
      this.readyAt = now;
      this.on.onReady();
    }
  };

  private step(dt: number) {
    this.time += dt;
    const max = Math.max(0, this.order.length - 1);
    const run = (this.keys.has("d") ? 1 : 0) - (this.keys.has("a") ? 1 : 0);
    if (run) {
      this.speed += (run * 7 - this.speed) * Math.min(1, dt * 5);
      this.at = THREE.MathUtils.clamp(this.at + this.speed * dt, -0.2, max + 0.2);
      this.aim = THREE.MathUtils.clamp(Math.round(this.at + run * 0.35), 0, max);
    } else if (!this.held) {
      if (this.still) {
        this.at = this.aim;
        this.speed = 0;
      } else {
        this.speed += (70 * (this.aim - this.at) - 13.5 * this.speed) * dt;
        this.at += this.speed * dt;
      }
    }
    if (!this.held && this.mode === "piece") {
      // Let go of a turned piece and it comes back round.
      this.spinV += (-26 * this.spun - 5 * this.spinV) * dt;
      this.spun += this.spinV * dt;
    }
    this.targets();
    for (const h of this.hangs.values()) h.physics(dt, this.time, this.still, this.life);
    spring(this.caseIn, dt, this.still);
    spring(this.lidOpen, dt, this.still);
  }

  private paint(dt: number) {
    const { mode } = this;
    const ease = (r: number) => 1 - Math.exp(-dt * r);
    const i = THREE.MathUtils.clamp(Math.round(this.at), 0, Math.max(0, this.order.length - 1));
    const front = this.order[i];
    if (front && front !== this.focusId && (mode === "rail" || !this.focusId)) {
      this.focusId = front;
      this.on.onFocus(front, i);
    }
    this.on.onRun(this.speed, this.order.length > 1 ? this.at / (this.order.length - 1) : 0);

    // The camera: far enough to hold what the view shows in the free part of the screen, never cut by a panel.
    const fw = Math.max(80, this.W - this.inset.left - this.inset.right);
    const fh = Math.max(80, this.H - this.inset.top - this.inset.bottom);
    this.caseX = fw / fh > 1.35 ? CASE.w / 2 : 0;
    const need = mode === "look" ? { w: 1.5, h: 1.98, y: -0.03 } : mode === "pack" ? { w: this.caseX ? 2.44 : 1.4, h: 1.56, y: 0 } : mode === "piece" ? { w: 0.95, h: Math.max(0.95, (this.open ? (this.hangs.get(this.open)?.size.h ?? 0.8) : 0.8) + 0.36), y: 0.06 } : { w: 0.92, h: 1.42, y: 0.04 };
    const half = Math.tan((FOV * Math.PI) / 360);
    const front0 = mode === "piece" ? 0.55 : mode === "rail" ? 0.3 : 0;
    const d = Math.max((need.h * this.H) / fh, (need.w * this.H) / fw) / (2 * half) + front0;
    const to = { d, y: need.y, ox: (this.inset.left - this.inset.right) / 2, oy: (this.inset.top - this.inset.bottom) / 2 };
    const v = this.view;
    const k = v.started && !this.still ? ease(4.2) : 1;
    v.started = true;
    v.d += (to.d - v.d) * k;
    v.y += (to.y - v.y) * k;
    v.ox += (to.ox - v.ox) * k;
    v.oy += (to.oy - v.oy) * k;
    const swivelY = (this.keys.has("w") ? 1 : 0) - (this.keys.has("s") ? 1 : 0);
    this.glance.x += (this.pointer.x * 0.14 - this.glance.x) * ease(3);
    this.glance.y += (this.pointer.y * 0.07 + swivelY * 0.22 - this.glance.y) * ease(3);
    const gx = this.still ? 0 : this.glance.x + THREE.MathUtils.clamp(this.speed * 0.012, -0.12, 0.12);
    const gy = this.still ? 0 : this.glance.y;
    this.cam.position.set(Math.sin(gx) * v.d, v.y + Math.sin(gy) * v.d, Math.cos(gx) * v.d);
    this.cam.lookAt(0, v.y, 0);
    this.cam.setViewOffset(this.W, this.H, -v.ox, -v.oy, this.W, this.H);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();

    // The rail lifts away for an outfit and the case.
    const up = mode === "look" || mode === "pack" ? 1.1 : 0;
    this.rail.position.y += (RAIL_Y + up - this.rail.position.y) * ease(5);
    this.suitcase.visible = this.caseIn.v > 0.01;
    // Lowered in from above, so it never crosses the words beneath.
    this.suitcase.position.set(this.caseX, 2.6 * (1 - this.caseIn.v), WALL_Z + 0.03);
    this.suitcase.rotation.z = (1 - this.caseIn.v) * 0.12;
    this.lid.rotation.y = -this.lidOpen.v * 3.02;

    for (const h of this.hangs.values()) {
      h.castShadow(mode === "pack" && this.packing.includes(h.piece.id) ? WALL_Z + 0.045 : WALL_Z, 1);
      if (!h.root.visible) continue;
    }
    const px = this.gl.getPixelRatio() * (this.H / 700);
    this.dust.material.uniforms.uAge!.value += dt;
    this.dust.material.uniforms.uPx!.value = px * 4;
    this.dust.visible = this.dust.material.uniforms.uAge!.value < 2.6;
    const f = this.fall.material.uniforms;
    const wet = mode === "look" && this.sky !== "clear" && !this.still ? 1 : 0;
    f.uK!.value += (wet - f.uK!.value) * ease(1.6);
    f.uTime!.value = this.time;
    f.uPx!.value = px * 4;
    if (wet) f.uRain!.value = this.sky === "rain" ? 1 : 0;
    this.fall.visible = f.uK!.value > 0.01;
  }

  /* ── hands ── */

  /** The piece under a point, read against its own outline. */
  private pick(cx: number, cy: number): string | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(ndc, this.cam);
    let hit: { id: string; z: number } | null = null;
    let nearest: { id: string; d: number } | null = null;
    for (const [id, h] of this.hangs) {
      if (!h.root.visible || h.s.show.to < 0.5) continue;
      const z = h.s.z.v;
      const t = (z - ray.ray.origin.z) / ray.ray.direction.z;
      const p = ray.ray.at(t, new THREE.Vector3());
      const w = h.size.w * h.s.scale.v * Math.max(0.12, Math.abs(Math.cos(h.s.turn.v))) * (h.s.fold.v > 0.5 ? 0.58 : 1);
      const hh = h.size.h * h.s.scale.v * (h.s.fold.v > 0.5 ? 0.5 : 1);
      const u = (p.x - h.s.x.v) / w + 0.5;
      const v = 1 - (h.s.y.v - h.drop * h.s.scale.v - p.y) / hh;
      if (u > 0 && u < 1 && v > 0 && v < 1) {
        const m = h.m;
        const solid = !m || h.s.fold.v > 0.5 || clothAt(m.cover, u, v);
        if (solid && (!hit || z > hit.z)) hit = { id, z };
        const dx = Math.abs(p.x - h.s.x.v);
        if (!nearest || dx < nearest.d) nearest = { id, d: dx };
      }
    }
    return hit?.id ?? (this.mode === "rail" ? (nearest?.id ?? (Math.abs(ndc.x) < 0.3 ? this.focusId : null)) || null : null);
  }

  private listen() {
    const c = this.canvas;
    const add = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Window, k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    add(c, "pointerdown", (e) => {
      this.wake();
      if (this.drag || (e.pointerType === "mouse" && e.button !== 0)) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false };
      c.setPointerCapture(e.pointerId);
    });
    add(c, "pointermove", (e) => {
      this.wake();
      if (e.pointerType === "mouse") {
        const r = c.getBoundingClientRect();
        const x = ((e.clientX - r.left) / r.width) * 2 - 1;
        if (!this.drag && this.mode === "rail" && !this.still) this.brush(this.pointer.x, x);
        this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
      }
      const g = this.drag;
      if (!g || g.id !== e.pointerId) return;
      const dx = e.clientX - g.x;
      const t = performance.now();
      if (!g.moved && Math.abs(e.clientX - g.x0) > 6) g.moved = this.held = true;
      if (g.moved) {
        const dt = Math.max(0.004, (t - g.t) / 1000);
        if (this.mode === "rail") {
          const per = Math.min(150, Math.max(64, this.W / 5.2));
          const max = this.order.length - 1;
          const out = this.at < 0 || this.at > max ? 0.3 : 1;
          const by = (-dx / per) * out;
          this.at += by;
          this.speed += (by / dt - this.speed) * 0.45;
        } else if (this.mode === "piece") {
          this.spun = THREE.MathUtils.clamp(this.spun + dx * 0.009, -1.35, 1.35);
          this.spinV = 0;
        } else if (this.mode === "look") {
          const id = this.pull?.id ?? this.pick(g.x0, g.y0);
          if (id) this.pull = { id, by: (e.clientX - g.x0) * 0.004 };
        }
      }
      g.x = e.clientX;
      g.y = e.clientY;
      g.t = t;
    });
    const up = (e: PointerEvent) => {
      this.wake();
      const g = this.drag;
      if (!g || g.id !== e.pointerId) return;
      this.drag = null;
      const dragged = g.moved;
      this.held = false;
      const pull = this.pull;
      this.pull = null;
      if (pull && e.type === "pointerup" && Math.abs(pull.by) > 0.16) return this.on.onSwipe(pull.id, pull.by < 0 ? 1 : -1);
      if (dragged) {
        if (performance.now() - g.t > 90) this.speed = 0;
        this.speed = THREE.MathUtils.clamp(this.speed, -26, 26);
        if (this.mode === "rail") this.focus(Math.round(this.at + this.speed * 0.2));
        return;
      }
      if (e.type === "pointercancel" || Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 10) return;
      const id = this.pick(e.clientX, e.clientY);
      if (!id) return;
      const i = this.order.indexOf(id);
      if (this.mode === "rail" && i !== Math.round(this.at)) this.focus(i);
      else this.on.onTap(id);
    };
    add(c, "pointerup", up);
    add(c, "pointercancel", up);
    add(c, "pointerleave", () => this.pointer.set(0, 0));
    add(
      c,
      "wheel",
      (e) => {
        if (this.mode !== "rail" || e.ctrlKey) return;
        const across = Math.abs(e.deltaX) > Math.abs(e.deltaY);
        if (this.inPage && !across) return;
        const by = across ? e.deltaX : e.deltaY;
        const max = this.order.length - 1;
        // At either end the page gets its scroll back.
        if ((by < 0 && this.aim <= 0) || (by > 0 && this.aim >= max)) return;
        e.preventDefault();
        this.wheel += by * (e.deltaMode ? 30 : 1);
        while (Math.abs(this.wheel) > 46) {
          this.nudge(Math.sign(this.wheel));
          this.wheel -= Math.sign(this.wheel) * 46;
        }
      },
      { passive: false },
    );
    const typing = (e: KeyboardEvent) => e.metaKey || e.ctrlKey || e.altKey || !!(e.target as HTMLElement | null)?.closest?.("input,textarea,select,[contenteditable]");
    add(window, "keydown", (e) => {
      if (!this.shown || typing(e)) return;
      this.wake();
      const k = e.key.toLowerCase();
      if (this.mode === "rail" && (k === "arrowright" || k === "arrowleft")) this.nudge(k === "arrowright" ? 1 : -1);
      else if ("wasd".includes(k) && k.length === 1) this.keys.add(k);
      else return;
      e.preventDefault();
    });
    add(window, "keyup", (e) => {
      const k = e.key.toLowerCase();
      if (this.keys.delete(k) && (k === "a" || k === "d")) this.focus(Math.round(this.at + this.speed * 0.12));
    });
    add(window, "blur", () => this.keys.clear());
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(c);
    this.off.push(() => ro.disconnect());
  }
}
