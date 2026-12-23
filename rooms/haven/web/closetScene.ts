import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Category } from "./closet.ts";
import { fitOf, measure, railPlace, sizeOf, spring, type Measured, type Spring } from "./closetMotion.ts";

/**
 * The closet's stage (#1348): one brass rail in one lit alcove, and every piece a real thing hanging from it. A piece is
 * its cutout, blown up from its own outline into a front and a back sheet, so it has a body when it turns; it hangs from
 * a hook that swings with the rail's own acceleration, and its hem trails the swing. The same meshes play every view:
 * they ride the rail, step off it into an outfit, fold themselves into a suitcase, or are only drawn in thread (a gap).
 * Nothing cuts: each view only gives every piece a new place to be, and springs take it there.
 *
 * Plain three.js, no React. The page (ClosetTab.tsx) owns the words and the controls and tells this what to show.
 */

export interface ScenePiece {
  id: string;
  src: string;
  category: Category;
  /** The wall's colour behind it, as a hex string. */
  wall: string;
  /** Drawn in thread only: something the closet doesn't have. */
  ghost?: boolean;
}

export type Mode = "rail" | "piece" | "look" | "pack";
export type Sky = "clear" | "rain" | "snow";

export interface Hooks {
  /** The piece now facing out on the rail. */
  onFocus: (id: string, index: number) => void;
  /** The facing piece was tapped on the rail, or a piece in an outfit or the case was. */
  onTap: (id: string) => void;
  /** Every frame: how fast the rail runs (pieces a second) and where it is (0 to 1), for the words that move with it. */
  onRun: (speed: number, at: number) => void;
  /** The wall's brightness crossed over: the words flip between light and dark ink. */
  onInk: (dark: boolean) => void;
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

const SHEET_VERT = /* glsl */ `
uniform vec2 uSize; uniform vec4 uBox; uniform sampler2D uBody; uniform float uSide, uPuff, uTime, uFold, uLife;
uniform vec2 uTrail;
varying vec2 vUv, vMap; varying vec3 vWorld; varying float vFar;
void main() {
  vUv = uv;
  vMap = mix(uBox.xy, uBox.zw, uv);
  vec3 p = vec3(position.x * uSize.x, (position.y - 0.5) * uSize.y, 0.0);
  float body = texture2D(uBody, uv).r;
  p.z = uSide * uPuff * body;
  float t = clamp(1.0 - uv.y, 0.0, 1.0);
  float hang = t * t * (1.0 - uFold);
  // The hem trails the swing, and never hangs dead still.
  p.x += uTrail.x * hang + sin(uTime * 1.1 + t * 4.0) * 0.0035 * hang * uLife;
  p.z += uTrail.y * hang + sin(uTime * 1.35 + p.x * 9.0 + t * 5.0) * 0.007 * hang * uLife;
  // Folding: the sleeves go behind first, then the lower half comes up behind them.
  if (uFold > 0.001) {
    float a = smoothstep(0.0, 0.55, uFold) * 3.05;
    float e = uSize.x * 0.29;
    float d = abs(p.x) - e;
    if (d > 0.0) { p.x = sign(p.x) * (e + d * cos(a)); p.z -= d * sin(a) + 0.006; }
    float b = smoothstep(0.35, 1.0, uFold) * 3.08;
    float mid = -uSize.y * 0.5;
    float y = mid - p.y;
    if (y > 0.0) { p.y = mid - y * cos(b); p.z = p.z * cos(b) - y * sin(b) - 0.012 * smoothstep(0.6, 1.0, uFold); }
  }
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vec4 v = viewMatrix * w;
  vFar = -v.z;
  gl_Position = projectionMatrix * v;
}`;

const SHEET_FRAG = /* glsl */ `
uniform sampler2D uMap, uBody; uniform vec2 uSize; uniform float uSide, uPuff, uShow, uDim, uGhost, uTime, uLoaded, uSheen;
uniform vec3 uWall, uInk; uniform mat3 uTurn; uniform float uFold;
varying vec2 vUv, vMap; varying vec3 vWorld; varying float vFar;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
void main() {
  vec4 tex = texture2D(uMap, vMap);
  float a = tex.a * uLoaded;
  vec3 col = tex.rgb / max(tex.a, 0.02);
  float aa = max(fwidth(a), 0.02);
  float cover = clamp((a - 0.5) / aa + 0.5, 0.0, 1.0);

  // Woven on: threads run down from the hook, each one a little ahead or behind.
  float warp = hash(vec2(floor(vUv.x * 150.0), 3.0));
  float weft = hash(vec2(7.0, floor(vUv.y * 170.0)));
  float grain = hash(floor(vUv * vec2(150.0, 170.0)));
  float line = (1.0 - vUv.y) * 0.66 + warp * 0.2 + weft * 0.06 + grain * 0.08;
  float edge = uShow * 1.12 - line;
  if (edge < 0.0) discard;

  float e = 0.012;
  float hx = texture2D(uBody, vUv + vec2(e, 0.0)).r - texture2D(uBody, vUv - vec2(e, 0.0)).r;
  float hy = texture2D(uBody, vUv + vec2(0.0, e)).r - texture2D(uBody, vUv - vec2(0.0, e)).r;
  vec3 n = normalize(vec3(-hx * uPuff / (2.0 * e * uSize.x), -hy * uPuff / (2.0 * e * uSize.y), 1.0));
  // The cloth's own relief, read off its picture.
  float l0 = dot(col, vec3(0.33));
  n.xy -= clamp(vec2(dFdx(l0), dFdy(l0)) * 0.8, -0.25, 0.25);
  // Folded, the back of the cloth is what faces the room.
  n.z *= uSide < 0.0 ? mix(-1.0, 1.0, step(0.5, uFold)) : 1.0;
  n = normalize(uTurn * n);

  if (uGhost > 0.5) {
    float body = texture2D(uBody, vUv).r;
    float rings = abs(fract(body * 5.0 - uTime * 0.12) - 0.5) * 2.0;
    float thin = 1.0 - smoothstep(0.0, fwidth(body * 5.0) * 1.6 + 0.02, 1.0 - rings);
    float hem = 1.0 - smoothstep(0.0, 0.16, body);
    float g = max(thin * 0.75, hem) * cover;
    if (uSide < 0.0) g *= 0.3;
    if (g < 0.1) discard;
    gl_FragColor = vec4(uInk, g);
    #include <colorspace_fragment>
    return;
  }

  col = pow(col, vec3(2.2));
  vec3 L = normalize(vec3(-0.45, 0.75, 0.85));
  vec3 V = normalize(cameraPosition - vWorld);
  float lit = max(dot(n, L), 0.0);
  float back = max(dot(n, normalize(vec3(0.9, 0.1, 0.35))), 0.0);
  float rim = pow(1.0 - max(dot(n, V), 0.0), 2.5);
  vec3 c = col * (0.62 + 0.46 * lit + 0.06 * back);
  c += uWall * (rim * 0.16 + 0.01);
  c += vec3(1.0, 0.94, 0.85) * pow(max(dot(reflect(-L, n), V), 0.0), 18.0) * 0.06 * uSheen;
  c *= mix(0.86, 1.06, smoothstep(-0.7, 0.6, vWorld.y));
  if (uSide < 0.0) c *= mix(0.5, 0.88, uFold);
  c *= uDim;
  // The thread still being laid glows.
  float fresh = (1.0 - smoothstep(0.0, 0.07, edge)) * (1.0 - smoothstep(0.92, 1.0, uShow));
  c = mix(c, vec3(1.0, 0.72, 0.3), fresh);
  gl_FragColor = vec4(c, cover);
  if (cover < 0.05) discard;
  #include <colorspace_fragment>
}`;

const WALL_FRAG = /* glsl */ `
uniform vec3 uA; uniform vec2 uPool; uniform float uTime; varying vec3 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.98, 78.23))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
void main() {
  vec2 p = vW.xy;
  // Limewash: wide, soft, brushed at a slant.
  vec2 q = mat2(0.86, 0.5, -0.5, 0.86) * p;
  float wash = noise(q * vec2(1.6, 4.2)) * 0.6 + noise(q * vec2(5.0, 13.0)) * 0.28 + noise(q * 31.0) * 0.12;
  // One warm lamp above the rail, and the light it throws down the wall.
  float d = length((p - uPool) * vec2(0.8, 0.62));
  float pool = exp(-d * d * 1.05);
  float scallop = exp(-pow((p.y - ${RAIL_Y.toFixed(2)} - 0.34) * 1.7, 2.0)) * 0.35;
  vec3 c = uA * (0.56 + 0.62 * pool + scallop * 0.5) * (0.93 + 0.14 * wash);
  c += vec3(1.0, 0.86, 0.66) * (pool * 0.035 + scallop * 0.03);
  c += (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const SHADOW_FRAG = /* glsl */ `
uniform sampler2D uBody; uniform float uK; varying vec2 vUv;
void main() { float b = texture2D(uBody, vUv).r; gl_FragColor = vec4(0.03, 0.02, 0.02, smoothstep(0.0, 0.9, b) * uK); }`;

/** One piece on the stage. */
class Hang {
  readonly root = new THREE.Group();
  readonly swing = new THREE.Group();
  readonly body = new THREE.Group();
  readonly gear = new THREE.Group();
  readonly shadow: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly sheets: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[];
  readonly u;
  tex: THREE.Texture | null = null;
  bodyTex: THREE.DataTexture | null = null;
  m: Measured | null = null;
  size = { w: 0.7, h: 0.75 };
  drop = 0.13;
  loading = false;
  dead = false;
  /** Where it's headed, and the springs that take it there. */
  readonly s: Record<"x" | "y" | "z" | "turn" | "lean" | "scale" | "fold" | "gear" | "show" | "dim", Spring>;
  wait = 0;
  // The swing: in the piece's own plane, and through it.
  a = 0;
  va = 0;
  b = 0;
  vb = 0;
  trail = new THREE.Vector2();
  private lastV = { x: 0, z: 0 };

  constructor(
    public readonly piece: ScenePiece,
    geo: THREE.PlaneGeometry,
    blank: THREE.Texture,
  ) {
    const sp = (v: number, k = 90, z = 0.82): Spring => ({ v, d: 0, to: v, k, c: 2 * Math.sqrt(k) * z });
    this.s = { x: sp(0), y: sp(RAIL_Y), z: sp(0), turn: sp(0, 80), lean: sp(0), scale: sp(1), fold: sp(0, 46, 1), gear: sp(1, 120, 1), show: sp(0, 14, 1), dim: sp(1, 60, 1) };
    const shared = {
      uMap: { value: blank },
      uBody: { value: blank },
      uSize: { value: new THREE.Vector2(0.7, 0.75) },
      uBox: { value: new THREE.Vector4(0, 0, 1, 1) },
      uPuff: { value: 0.05 },
      uTime: { value: 0 },
      uFold: { value: 0 },
      uLife: { value: 1 },
      uTrail: { value: this.trail },
      uShow: { value: 0 },
      uDim: { value: 1 },
      uGhost: { value: piece.ghost ? 1 : 0 },
      uLoaded: { value: 0 },
      uSheen: { value: piece.category === "shoes" || piece.category === "outer" ? 1 : 0.35 },
      uWall: { value: new THREE.Color() },
      uInk: { value: new THREE.Color() },
      uTurn: { value: new THREE.Matrix3() },
    };
    this.u = shared;
    this.sheets = [1, -1].map((side) => {
      const mat = new THREE.ShaderMaterial({ uniforms: { ...shared, uSide: { value: side } }, vertexShader: SHEET_VERT, fragmentShader: SHEET_FRAG, side: THREE.DoubleSide, alphaToCoverage: true });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      return mesh;
    });
    this.body.add(...this.sheets);
    this.swing.add(this.gear, this.body);
    this.root.add(this.swing);
    this.shadow = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({ uniforms: { uBody: shared.uBody, uK: { value: 0 } }, vertexShader: "varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}", fragmentShader: SHADOW_FRAG, transparent: true, depthWrite: false }),
    );
    this.shadow.renderOrder = -1;
    this.shadow.frustumCulled = false;
    this.root.visible = this.shadow.visible = false;
  }

  /** The middle of the piece, below its hook. */
  get mid() {
    return this.drop + this.size.h / 2;
  }

  physics(dt: number, time: number, still: boolean) {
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
    this.va += (-34 * this.a - 2.1 * this.va + push(ax * cos - az * sin) * 0.85 * heavy) * dt;
    this.vb += (-40 * this.b - 2.6 * this.vb - push(ax * sin + az * cos) * 0.7 * heavy) * dt;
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
    this.gear.scale.setScalar(Math.max(0.001, s.gear.v));
    this.gear.visible = s.gear.v > 0.02 && s.show.v > 0.02;
    this.u.uTime.value = time;
    this.u.uFold.value = s.fold.v;
    this.u.uShow.value = s.show.v;
    this.u.uDim.value = s.dim.v;
    this.u.uLife.value = still ? 0 : 1;
    this.root.visible = s.show.v > 0.004;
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
    this.shadow.scale.set((this.size.w * c * foldW + 0.1) * sc * (1 + away * 0.25), this.size.h * foldH * sc * (1.04 + away * 0.18), 1);
    this.shadow.rotation.z = s.lean.v + this.a;
    this.shadow.material.uniforms.uK!.value = (0.46 / (1 + away * 0.7)) * Math.min(1, s.show.v * 1.2) * k;
  }

  dispose() {
    this.dead = true;
    this.tex?.dispose();
    this.bodyTex?.dispose();
    for (const m of [...this.sheets, this.shadow]) m.material.dispose();
    this.gear.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.root.removeFromParent();
    this.shadow.removeFromParent();
  }
}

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
  private readonly geo = new THREE.PlaneGeometry(1, 1, 56, 64);
  private readonly blank: THREE.DataTexture;
  private readonly wall: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly rail = new THREE.Group();
  private readonly suitcase = new THREE.Group();
  private readonly lid = new THREE.Group();
  private readonly brass: THREE.MeshStandardMaterial;
  /** The clips face the lamp flat on, so they take a duller brass. */
  private readonly clip = new THREE.MeshStandardMaterial({ color: "#8d6a3c", metalness: 0.55, roughness: 0.55, envMapIntensity: 0.6 });
  private readonly wood: THREE.MeshStandardMaterial;
  private readonly wire: THREE.MeshStandardMaterial;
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
  private readyAt = 0;
  private slow = 0;
  /** The rail: where it is (in pieces), how fast, and where it's being taken. */
  private at = 0;
  private speed = 0;
  private entered = false;
  private aim = 0;
  private held = false;
  private spun = 0;
  private spinV = 0;
  private focusId = "";
  private wallTo = new THREE.Color("#2b2621");
  private dark = false;
  private wheel = 0;
  private readonly pointer = new THREE.Vector2();
  private readonly glance = new THREE.Vector2();
  private keys = new Set<string>();
  private view = { d: 5, y: 0, ox: 0, oy: 0, started: false };
  private caseIn: Spring = { v: 0, d: 0, to: 0, k: 38, c: 11 };
  private lidOpen: Spring = { v: 0, d: 0, to: 0, k: 30, c: 9 };
  private drag: { id: number; x: number; y: number; t: number; x0: number; y0: number; moved: boolean } | null = null;
  private readonly off: Array<() => void> = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly on: Hooks,
    reduce: boolean,
  ) {
    this.still = reduce;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1);
    this.blank.needsUpdate = true;

    const pm = new THREE.PMREMGenerator(this.gl);
    this.env = pm.fromScene(new RoomEnvironment(), 0.03).texture;
    pm.dispose();
    this.scene.environment = this.env;
    this.scene.environmentIntensity = 0.75;
    const key = new THREE.DirectionalLight("#fff0da", 1.6);
    key.position.set(-1.6, 3, 3);
    this.scene.add(key);

    this.brass = new THREE.MeshStandardMaterial({ color: "#c79a57", metalness: 1, roughness: 0.24 });
    this.wood = new THREE.MeshStandardMaterial({ color: "#7a4e30", metalness: 0, roughness: 0.52 });
    this.wire = new THREE.MeshStandardMaterial({ color: "#b9b2a6", metalness: 1, roughness: 0.3 });

    this.wall = new THREE.Mesh(
      new THREE.PlaneGeometry(26, 14),
      new THREE.ShaderMaterial({ uniforms: { uA: { value: this.wallTo.clone() }, uPool: { value: new THREE.Vector2(0, 0.35) }, uTime: { value: 0 } }, vertexShader: "varying vec3 vW; void main(){vec4 w=modelMatrix*vec4(position,1.0);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}", fragmentShader: WALL_FRAG }),
    );
    this.wall.position.z = WALL_Z;
    this.wall.renderOrder = -2;
    this.scene.add(this.wall);

    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0125, 0.0125, 26, 20), this.brass);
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
    this.raf = requestAnimationFrame(this.tick);
  }

  /* ── what the page tells it ── */

  setPieces(list: ScenePiece[]) {
    const want = new Set(list.map((p) => p.id));
    for (const [id, h] of this.hangs)
      if (!want.has(id)) {
        h.dispose();
        this.hangs.delete(id);
      }
    for (const p of list) {
      const have = this.hangs.get(p.id);
      if (have && have.piece.src === p.src && have.piece.category === p.category && !!have.piece.ghost === !!p.ghost) {
        have.piece.wall = p.wall;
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
    if (mode === this.mode && open === this.open) return;
    const from = this.mode;
    this.mode = mode;
    this.open = open;
    this.spun = this.spinV = 0;
    this.caseIn.to = mode === "pack" ? 1 : 0;
    this.lidOpen.to = mode === "pack" ? 1 : 0;
    if (from !== mode && !this.still) this.stagger();
  }

  /** The outfit's pieces. A changed one leaves to the left as the new one arrives from the right. */
  setLook(ids: string[], dir = 1) {
    const before = new Set(this.look);
    this.look = ids;
    if (this.mode !== "look") return;
    for (const id of ids)
      if (!before.has(id)) {
        const h = this.hangs.get(id);
        if (!h) continue;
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
  }

  setPack(ids: string[], packed: Set<string>) {
    const fresh = ids.filter((id) => !this.packing.includes(id));
    this.packing = ids;
    this.packed = packed;
    if (!this.still) fresh.forEach((id, i) => this.hangs.get(id) && (this.hangs.get(id)!.wait = 0.35 + i * 0.09));
  }

  setSky(sky: Sky) {
    this.sky = sky;
  }

  setInsets(i: Insets) {
    this.inset = i;
  }

  focus(i: number) {
    this.aim = THREE.MathUtils.clamp(i, 0, Math.max(0, this.order.length - 1));
  }

  nudge(n: number) {
    this.focus(Math.round(this.aim) + n);
  }

  /** Push the hanging pieces, as a hand would brushing past. */
  brush(v: number) {
    for (const h of this.hangs.values()) h.va += v * (0.6 + Math.random() * 0.8);
  }

  /** Gold thread off the pieces being worn. */
  burst(ids: string[]) {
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
    cancelAnimationFrame(this.raf);
    this.last = 0;
    if (shown && !this.dead) this.raf = requestAnimationFrame(this.tick);
  }

  resize() {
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
      return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, "centripetal"), 48, 0.0036, 8), this.wire);
    };
    const bar = (len: number, y: number, r: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), m);
      b.rotation.z = Math.PI / 2;
      b.position.y = y;
      return b;
    };
    if (category === "bottom" || category === "accessory") {
      h.drop = 0.115;
      g.add(hook(h.drop - 0.02), bar(w * 0.86, -h.drop + 0.018, 0.0045, this.wire));
      for (const x of [-0.34, 0.34]) {
        const clip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.046, 0.04), this.clip);
        clip.position.set(x * w, -h.drop - 0.002, 0);
        g.add(clip);
      }
    } else if (category === "shoes") {
      // A little shelf, hung from the rail by two wires.
      h.drop = 0.42;
      const y = -h.drop - h.size.h - 0.012;
      const board = new THREE.Mesh(new THREE.BoxGeometry(w * 1.12, 0.022, 0.2), this.wood);
      board.position.y = y;
      g.add(board);
      for (const s of [-1, 1]) {
        const a = new THREE.Vector3(0, -0.01, 0);
        const b = new THREE.Vector3(s * w * 0.53, y, 0);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(a, b), 1, 0.0022, 6), this.wire));
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0032, 8, 24), this.wire);
      g.add(ring);
    } else {
      h.drop = 0.125;
      g.add(hook(h.drop + 0.03));
      const s = Math.min(0.2, w * 0.24);
      const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(-s, -h.drop - 0.1, -0.004), new THREE.Vector3(-s * 0.45, -h.drop - 0.055, -0.004), new THREE.Vector3(0, -h.drop - 0.03, -0.004), new THREE.Vector3(s * 0.45, -h.drop - 0.055, -0.004), new THREE.Vector3(s, -h.drop - 0.1, -0.004)]);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(arm, 24, 0.011, 8), this.wood));
    }
  }

  private buildCase() {
    const { w, h, d } = CASE;
    const hide = new THREE.MeshStandardMaterial({ color: "#5d3a24", roughness: 0.58, metalness: 0.05 });
    const lining = new THREE.MeshStandardMaterial({ color: "#8f6f58", roughness: 1, envMapIntensity: 0.5 });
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
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, d + 0.02), this.brass);
      strap.position.set(w / 2 + 0.008, y, d / 2);
      base.add(strap);
    }
    const top = shell();
    top.rotation.y = Math.PI;
    for (const r of [0.62, -0.62]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.05, h * 1.02, 0.006), hide);
      band.position.z = d * 0.55;
      band.rotation.z = r;
      top.add(band);
    }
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
        float k=smoothstep(0.5,0.1,abs(q.x))*smoothstep(0.09,0.02,abs(q.y+0.12*sin(q.x*7.0))); if(k*vA<0.02) discard; gl_FragColor=vec4(mix(vec3(0.93,0.66,0.26),vec3(1.0,0.88,0.6),vS),k*vA); }`,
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
      fragmentShader: `uniform float uK,uRain; varying float vS; void main(){ vec2 q=gl_PointCoord-0.5; float a=mix(smoothstep(0.5,0.1,length(q)),smoothstep(0.02,0.0,abs(q.x))*smoothstep(0.5,0.0,abs(q.y))*0.6,uRain); a*=uK*(0.35+vS*0.6); if(a<0.01) discard; gl_FragColor=vec4(vec3(0.97,0.98,1.0),a); }`,
    });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.renderOrder = 4;
    return p;
  }

  private async load(h: Hang) {
    h.loading = true;
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = h.piece.src;
      await img.decode();
      if (h.dead) return;
      const m = measure(img);
      h.m = m;
      h.size = sizeOf(h.piece.category, m);
      const t = new THREE.Texture(img);
      t.premultiplyAlpha = true;
      t.anisotropy = 4;
      t.needsUpdate = true;
      const b = new THREE.DataTexture(m.body, m.n, m.n, THREE.RedFormat);
      b.magFilter = b.minFilter = THREE.LinearFilter;
      b.needsUpdate = true;
      h.tex = t;
      h.bodyTex = b;
      h.u.uMap.value = t;
      h.u.uBody.value = b;
      h.u.uSize.value.set(h.size.w, h.size.h);
      h.u.uBox.value.set(m.box[0], m.box[1], m.box[2], m.box[3]);
      h.u.uPuff.value = h.piece.category === "shoes" ? 0.07 : h.piece.category === "outer" ? 0.075 : h.piece.category === "bottom" ? 0.05 : 0.06;
      h.u.uLoaded.value = 1;
      this.gearFor(h);
      this.gl.initTexture(t);
      h.s.show.v = 0;
    } catch {
      h.u.uLoaded.value = 0;
    }
  }

  /* ── where each piece belongs ── */

  private stagger() {
    const order = this.order;
    order.forEach((id, i) => {
      const h = this.hangs.get(id);
      if (h) h.wait = Math.min(0.4, Math.abs(i - this.at) * 0.03);
    });
    [...this.look].forEach((id, i) => this.mode === "look" && this.hangs.get(id) && (this.hangs.get(id)!.wait = 0.12 + i * 0.09));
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
      } else if (inCase.includes(id)) {
        near = true;
        const k = inCase.indexOf(id);
        const row = Math.floor(k / cols);
        const inRow = row === rows - 1 ? n - row * cols : cols;
        const flat = foldable(h);
        const sc = flat ? fitOf(h.size, cw * 0.88, ch * 0.88) : Math.min((cw * 0.86) / h.size.w, (ch * 0.8) / h.size.h, 1);
        const done = this.packed.has(id);
        s.scale.to = sc;
        s.x.to = ((k % cols) - (inRow - 1) / 2) * cw;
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
        s.x.to = p.x + aside;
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
      if (near && !h.loading) void this.load(h);
      if (!h.u.uLoaded.value) s.show.to = 0;
      // A long rail keeps only the pieces about it in memory.
      if (!near && h.loading && h.tex && i >= 0 && Math.abs(i - this.at) > 30) {
        h.tex.dispose();
        h.bodyTex?.dispose();
        h.tex = h.bodyTex = null;
        h.u.uLoaded.value = 0;
        h.loading = false;
      }
    }
  }

  /* ── the frame ── */

  private readonly tick = (now: number) => {
    if (this.dead || !this.shown) return;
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
    for (const h of this.hangs.values()) h.physics(dt, this.time, this.still);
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
    const lead = mode === "piece" ? this.open : mode === "look" ? (this.look.find((id) => ["top", "dress"].includes(this.hangs.get(id)?.piece.category ?? "")) ?? this.look[0]) : front;
    const colour = mode === "pack" ? "#24302f" : ((lead && this.hangs.get(lead)?.piece.wall) ?? "#2b2621");
    this.wallTo.set(colour);
    const wall = this.wall.material.uniforms.uA!.value as THREE.Color;
    // A slow wash between colours, slower still while the rail is racing.
    wall.lerp(this.wallTo, this.readyAt ? ease(3.4 / (1 + Math.abs(this.speed) * 0.25)) : 1);
    const lum = wall.r * 0.3 + wall.g * 0.59 + wall.b * 0.11;
    const dark = this.dark ? lum > 0.2 : lum > 0.27;
    if (dark !== this.dark || !this.readyAt) {
      this.dark = dark;
      this.on.onInk(dark);
    }
    this.wall.material.uniforms.uTime!.value = this.time;
    this.on.onRun(this.speed, this.order.length > 1 ? this.at / (this.order.length - 1) : 0);

    // The camera: far enough to hold what the view shows in the free part of the screen, never cut by a panel.
    const need = mode === "look" ? { w: 1.5, h: 1.98, y: -0.03 } : mode === "pack" ? { w: 1.4, h: 1.56, y: 0 } : mode === "piece" ? { w: 0.95, h: Math.max(0.95, (this.open ? (this.hangs.get(this.open)?.size.h ?? 0.8) : 0.8) + 0.24), y: 0.03 } : { w: 0.92, h: 1.42, y: 0.04 };
    const fw = Math.max(80, this.W - this.inset.left - this.inset.right);
    const fh = Math.max(80, this.H - this.inset.top - this.inset.bottom);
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
    this.suitcase.position.set(0, -2.4 * (1 - this.caseIn.v), WALL_Z + 0.03);
    this.suitcase.rotation.z = (1 - this.caseIn.v) * 0.25;
    this.lid.rotation.y = -this.lidOpen.v * 3.02;

    const ink = this.dark ? "#1d1712" : "#f6eee2";
    for (const h of this.hangs.values()) {
      h.castShadow(mode === "pack" && this.packing.includes(h.piece.id) ? WALL_Z + 0.045 : WALL_Z, 1);
      if (!h.root.visible) continue;
      h.u.uWall.value.copy(wall);
      if (h.piece.ghost) h.u.uInk.value.set(ink);
      h.body.updateWorldMatrix(true, false);
      h.u.uTurn.value.getNormalMatrix(h.body.matrixWorld);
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
        const solid = !m || h.s.fold.v > 0.5 || m.body[Math.floor(v * (m.n - 1)) * m.n + Math.floor(u * (m.n - 1))]! > 8;
        if (solid && (!hit || z > hit.z)) hit = { id, z };
        const dx = Math.abs(p.x - h.s.x.v);
        if (!nearest || dx < nearest.d) nearest = { id, d: dx };
      }
    }
    return hit?.id ?? (this.mode === "rail" ? (nearest?.id ?? null) : null);
  }

  private listen() {
    const c = this.canvas;
    const add = <K extends keyof HTMLElementEventMap>(t: HTMLElement | Window, k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.off.push(() => t.removeEventListener(k, f as EventListener, o));
    };
    add(c, "pointerdown", (e) => {
      if (this.drag || (e.pointerType === "mouse" && e.button !== 0)) return;
      this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false };
      c.setPointerCapture(e.pointerId);
    });
    add(c, "pointermove", (e) => {
      if (e.pointerType === "mouse") {
        const r = c.getBoundingClientRect();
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
        }
      }
      g.x = e.clientX;
      g.y = e.clientY;
      g.t = t;
    });
    const up = (e: PointerEvent) => {
      const g = this.drag;
      if (!g || g.id !== e.pointerId) return;
      this.drag = null;
      const dragged = g.moved;
      this.held = false;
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
        const by = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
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
