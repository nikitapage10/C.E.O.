import * as THREE from "three";
import { readyFirst, type ReadyFirst } from "@ceo/engine/web/readyFirst.ts";
import { Ease } from "@ceo/engine/web/kit3d.ts";
import { isLite, liteStep } from "@ceo/engine/web/lite.ts";
import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { wasdPan, type WasdPan } from "@ceo/engine/web/wasdPan.ts";
import type { Floor } from "../data/floors.ts";
import { Flow, ways } from "./flow.ts";
import { build, LiveFloor, type SpireFacts, type Tip } from "./live.ts";
import { FAIR, type Mood, type Weather } from "./mood.ts";
import { STOP_Z, tileQuad } from "./places.ts";
import { noiseTexture, SKY_GLSL, skyUniforms } from "./weather.ts";

/**
 * Runs the Spire (#1374). Each place is one finished picture (rendered in Blender, rooms/spire/art) laid over a coarse
 * relief of how far off everything in it is, so it moves like the room it shows while the machine only draws one
 * texture. His real things (live.ts) stand in the same space and pass behind the furniture. Going down a floor slides
 * the whole room up past the slab between them. No React here: the page (Spire.tsx) owns the words and the controls.
 */

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export type { SpireFacts, Tip };
type Inside = Exclude<Floor, "tower">;
type Shape = "wide" | "tall";
const AMOUNTS = ["cloud", "rain", "snow", "fog", "storm", "wind"] as const;
/** Top to bottom: the way the lift goes. */
export const ORDER: readonly Inside[] = ["boardroom", "ideas", "show", "invoices", "costs"];
/** The slab between two floors, as a share of the window's height. */
const SLAB = 0.26;
/** What stays put on the screen while the camera drifts, in metres off. */
const PIVOT = 12, PIVOT_OUT = 960;
/** Where the middle of each picture's subject is, as a share of its width and height. */
const FOCUS: Record<Shape, [number, number]> = { wide: [0.4, 0.5], tall: [0.5, 0.5] };
/** On a phone the tower stands to the left, to leave its tags room. */
const TOWER_TALL: [number, number] = [0.7, 0.56];
/** Changes when the pictures do, so nobody keeps an old one. */
const V = "4";
const at = (file: string) => `/desk/spire/${file}?v=${V}`;
export const pictureOf = (place: Floor, mood: Mood, shape: Shape) => at(`${place}-${mood}-${shape}.webp`);

interface View {
  eye: number[];
  right: number[];
  up: number[];
  back: number[];
  tan: number;
  shift: number[];
  size: number[];
  grid: number[];
}
let views: Promise<Record<string, View>> | null = null;
const readViews = () => (views ??= fetch(at("views.json")).then((r) => (r.ok ? (r.json() as Promise<Record<string, View>>) : Promise.reject(new Error("no views")))).catch((e: unknown) => ((views = null), Promise.reject(e))));

const VERT = /* glsl */ `
varying vec3 vAt;
void main() {
  vAt = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;
const FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uPic;
uniform vec3 uEye, uRight, uUp, uBack;
uniform vec4 uLens; // tan, shift x, shift y, width over height
uniform float uBlur, uFade, uDrift, uTime;
varying vec3 vAt;
#ifdef SKY
${SKY_GLSL}
#endif
vec3 pic(vec2 p) { return texture2D(uPic, vec2(p.x, 1.0 - p.y)).rgb; }
void main() {
  vec3 q = vAt - uEye;
  vec2 f = vec2(dot(q, uRight), dot(q, uUp)) / (-dot(q, uBack) * uLens.x) - 2.0 * uLens.yz;
  vec2 p = vec2(f.x * 0.5 + 0.5, 0.5 - f.y * 0.5 * uLens.w);
  vec3 c;
#ifdef SKY
  vec3 dir = normalize(q);
  float open = 1.0, solid = 0.0, rel = 1.0;
#ifdef TOWER
  // The tower itself, from its own shape (flow.ts), stands in the weather and is not sky.
  vec3 w = uEye + dir * (-uEye.y / dir.y);
  float h = (w.z + 190.0) / 560.0, b0 = 0.62 + 4.119 * h, half_ = (1.0 - 0.5 * pow(clamp(h, 0.0, 1.0), 1.25)) * length(vec2(37.0 * cos(b0), 18.5 * sin(b0)));
  // Its top is cut on a slant, and one of its two edges goes on to a point.
  half_ *= sqrt(max(0.0, 1.0 - pow(max(0.0, w.z - 353.0) / 48.0, 2.0)));
  solid = smoothstep(half_ + 1.2, half_ - 0.6, abs(w.x)) * smoothstep(-40.0, 45.0, w.z) * smoothstep(0.0, 1.5, half_);
  open = 1.0 - solid;
#else
  open = texture2D(uAir, vec2(p.x, 1.0 - p.y)).r;
  if (uSky.y > 0.01 && uBlur <= 0.0015 && open > 0.0) {
    vec3 drop = beads(f * vec2(1.0, 1.0)) * open * min(1.0, uSky.y * 2.0);
    p += drop.xy * 0.09;
    dir = normalize(dir + uRight * drop.x * 0.5 - uUp * drop.y * 0.5);
    rel += drop.z * 0.22;
  }
#endif
#endif
  if (uBlur > 0.0015) {
    c = vec3(0.0);
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 12; i++) c += pic(p + vec2(0.0, ((float(i) + j) / 6.0 - 1.0) * uBlur));
    c /= 12.0;
  } else if (uDrift > 0.0) {
    // Outside, the clouds move: two copies of a slow slide, one fading in as the other starts over.
    float w = uDrift * smoothstep(0.66, 0.80, p.y) * smoothstep(0.045, 0.13, abs(p.x - 0.4));
    float a = fract(uTime * 0.018), b = fract(a + 0.5);
    vec2 go = vec2(0.030, -0.004) * w * (0.5 + p.y);
    c = mix(pic(p - go * (a - 0.5)), pic(p - go * (b - 0.5)), abs(a - 0.5) * 2.0);
  } else c = pic(p);
#ifdef SKY
#ifdef TOWER
  if (w.z > 392.0 && abs(w.x) < 8.0) {
    float unlike = min(length(c - pic(p - vec2(0.006, 0.0))), length(c - pic(p + vec2(0.006, 0.0))));
    solid = max(solid, smoothstep(0.10, 0.28, unlike) * step(half_, 0.01));
    open = 1.0 - solid;
  }
#endif
  c = weathered(c, dir, f, open, rel, solid);
#endif
  gl_FragColor = vec4(c, uFade);
}`;
const SLAB_FRAG = /* glsl */ `
precision highp float;
varying vec2 vP;
uniform float uWide;
void main() {
  float e = min(vP.y, 1.0 - vP.y);
  vec3 c = mix(vec3(0.030, 0.028, 0.034), vec3(0.075, 0.066, 0.062), smoothstep(0.0, 0.5, e));
  c *= 0.86 + 0.14 * smoothstep(0.42, 0.5, abs(fract(vP.x * uWide) - 0.5));
  c += vec3(1.0, 0.80, 0.52) * (0.9 * smoothstep(0.016, 0.004, abs(e - 0.045)) + 0.22 * exp(-abs(e - 0.045) * 16.0));
  c *= mix(0.55, 1.0, smoothstep(0.75, 0.1, abs(vP.x - 0.42)));
  gl_FragColor = vec4(c, 1.0);
}`;

/** One place: its picture, its relief, its camera and what is live in it. */
class Place {
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera();
  live: LiveFloor | null = null;
  flow: Flow | null = null;
  tex: THREE.Texture | null = null;
  private mesh: THREE.Mesh | null = null;
  /** Whether its programs are built: drawn sooner, the page would stand still for them. */
  private built = false;
  private view: View | null = null;
  readonly u = {
    uPic: { value: null as THREE.Texture | null },
    uEye: { value: new THREE.Vector3() },
    uRight: { value: new THREE.Vector3() },
    uUp: { value: new THREE.Vector3() },
    uBack: { value: new THREE.Vector3() },
    uLens: { value: new THREE.Vector4() },
    uBlur: { value: 0 },
    uFade: { value: 1 },
    uDrift: { value: 0 },
    uTime: { value: 0 },
    ...skyUniforms(),
  };
  readonly mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, defines: {} });
  private loading = "";
  /** Called before its programs are built, to give it the weather it will open in. */
  look: () => void = () => undefined;
  key = "";
  /** The hour of the picture it has. */
  lit: Mood = "dusk";

  private readonly looks: ReadyFirst;
  constructor(readonly id: Floor, gl: THREE.WebGLRenderer) {
    this.looks = readyFirst(gl, this.scene, () => undefined);
    this.cam.matrixAutoUpdate = false;
    if (id === "tower") {
      this.u.uDrift.value = 1;
      this.mat.defines.TOWER = 1;
    }
  }
  /** Whether there is weather to draw. A clear sky runs the plain shader. */
  set sky(on: boolean) {
    if (on === "SKY" in this.mat.defines) return;
    if (on) {
      this.mat.defines.SKY = 1;
      this.u.uNoise.value = noiseTexture();
    } else delete this.mat.defines.SKY;
    this.mat.needsUpdate = true;
  }
  get ready() {
    return this.built && !!this.mesh && !!this.tex;
  }

  async load(shape: Shape, mood: Mood, gl: THREE.WebGLRenderer, gone: () => boolean): Promise<void> {
    const key = `${shape}-${mood}`;
    if (this.key === key || this.loading === key) return;
    this.loading = key;
    try {
      const view = (await readViews())[`${this.id}-${shape}`]!;
      const [img, far, air] = await Promise.all([picture(pictureOf(this.id, mood, shape)), this.view === view ? null : fetch(at(`${this.id}-${shape}.bin`)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("no relief")))), this.view === view || this.id === "tower" ? null : picture(at(`${this.id}-${shape}-air.webp`)).catch(() => null)]);
      if (gone() || this.loading !== key) return;
      const tex = plain(img);
      gl.initTexture(tex);
      if (air) {
        this.u.uAir.value?.dispose();
        this.u.uAir.value = plain(air, THREE.RedFormat);
      }
      if (far) this.relief(view, new Uint16Array(far));
      this.tex?.dispose();
      this.tex = this.u.uPic.value = tex;
      this.key = key;
      this.lit = mood;
      if (!this.built) {
        this.look();
        await this.looks.first(this.cam);
        this.built = true;
      }
    } finally {
      if (this.loading === key) this.loading = "";
    }
  }

  private relief(v: View, far: Uint16Array) {
    this.view = v;
    const [w, h] = v.grid as [number, number], [W, H] = v.size as [number, number], W2 = w + 2, H2 = h + 2;
    const pos = new Float32Array(W2 * H2 * 3), idx = new Uint32Array((W2 - 1) * (H2 - 1) * 6);
    const eye = new THREE.Vector3(...v.eye), R = new THREE.Vector3(...v.right), U = new THREE.Vector3(...v.up), B = new THREE.Vector3(...v.back), p = new THREE.Vector3();
    for (let j = 0; j < H2; j++)
      for (let i = 0; i < W2; i++) {
        // One more ring round the edge, pushed out, so a drifting camera never sees past the picture.
        const gi = Math.max(0, Math.min(w - 1, i - 1)), gj = Math.max(0, Math.min(h - 1, j - 1));
        const x = i === 0 ? -0.2 : i === W2 - 1 ? 1.2 : gi / (w - 1), y = j === 0 ? -0.2 : j === H2 - 1 ? 1.2 : gj / (h - 1);
        const z = THREE.DataUtils.fromHalfFloat(far[gj * w + gi]!);
        const X = (2 * x - 1 + 2 * v.shift[0]!) * v.tan, Y = (((1 - 2 * y) * H) / W + 2 * v.shift[1]!) * v.tan;
        p.copy(eye).addScaledVector(R, X * z).addScaledVector(U, Y * z).addScaledVector(B, -z).toArray(pos, (j * W2 + i) * 3);
      }
    let k = 0;
    for (let j = 0; j < H2 - 1; j++)
      for (let i = 0; i < W2 - 1; i++) {
        const a = j * W2 + i, b = a + 1, c = a + W2, d = c + 1;
        idx.set([a, c, b, b, c, d], k);
        k += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mesh?.geometry.dispose();
    this.mesh?.removeFromParent();
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    this.scene.add(this.mesh);
    this.u.uEye.value.copy(eye);
    this.u.uRight.value.copy(R);
    this.u.uUp.value.copy(U);
    this.u.uBack.value.copy(B);
    this.u.uLens.value.set(v.tan, v.shift[0]!, v.shift[1]!, W / H);
  }

  /**
   * Aims the camera: the picture covers a W by H window with its subject in the middle of what `free` leaves, `zoom`ed
   * toward `on` (a point in the picture, 0 to 1), moved by dx and dz metres, and slid `up` the window (1 is its height).
   */
  aim(W: number, H: number, free: { x: number; y: number }, shape: Shape, zoom: number, on: [number, number] | null, dx: number, dz: number, up: number) {
    const v = this.view;
    if (!v) return;
    const ai = v.size[0]! / v.size[1]!, ac = W / H, room = 0.955;
    let w = room, h = (room * ai) / ac;
    if (h > room) [w, h] = [(room * ac) / ai, room];
    const [fu, fv] = this.id === "tower" && shape === "tall" ? TOWER_TALL : FOCUS[shape], fit = (c: number, s: number) => Math.max((1 - room) / 2, Math.min(1 - (1 - room) / 2 - s, c));
    let u0 = fit(fu - free.x * w, w), v0 = fit(fv - free.y * h, h);
    if (zoom !== 1) {
      const [ou, ov] = on ?? [u0 + free.x * w, v0 + free.y * h];
      u0 = ou + (u0 - ou) / zoom;
      v0 = ov + (v0 - ov) / zoom;
      w /= zoom;
      h /= zoom;
    }
    const n = 0.1, k = n * v.tan, X = (u: number) => (2 * u - 1 + 2 * v.shift[0]!) * k, Y = (q: number) => ((1 - 2 * q) / ai + 2 * v.shift[1]!) * k;
    const far = this.id === "tower" ? PIVOT_OUT : PIVOT, sx = (dx / far) * n, sy = (dz / far) * n;
    this.cam.projectionMatrix.makePerspective(X(u0) - sx, X(u0 + w) - sx, Y(v0) - sy, Y(v0 + h) - sy, n, 6000);
    this.cam.projectionMatrix.elements[9]! -= up * 2;
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    const { uEye: e, uRight: r, uUp: a, uBack: b } = this.u, m = this.cam.matrixWorld;
    m.makeBasis(r.value, a.value, b.value);
    m.setPosition(e.value.clone().addScaledVector(r.value, dx).addScaledVector(a.value, dz));
    this.cam.matrix.copy(m);
    this.cam.matrixWorldInverse.copy(m).invert();
  }
  /** Where a point of the place falls in its picture. */
  share(p: THREE.Vector3): [number, number] {
    const v = this.view!, q = p.clone().sub(this.u.uEye.value), z = -q.dot(this.u.uBack.value) * v.tan;
    return [((q.dot(this.u.uRight.value) / z - 2 * v.shift[0]!) + 1) / 2, (1 - (q.dot(this.u.uUp.value) / z - 2 * v.shift[1]!) * (v.size[0]! / v.size[1]!)) / 2];
  }
  dispose() {
    this.live?.dispose();
    this.flow?.dispose();
    this.tex?.dispose();
    this.u.uAir.value?.dispose();
    this.mesh?.geometry.dispose();
    this.mat.dispose();
  }
}

function plain(img: HTMLImageElement, format: THREE.PixelFormat = THREE.RGBAFormat): THREE.Texture {
  const tex = new THREE.Texture(img);
  tex.format = format;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function picture(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  return img.decode().then(() => img);
}

const smooth = (a: number, b: number, x: number) => ((x = Math.max(0, Math.min(1, (x - a) / (b - a)))), x * x * (3 - 2 * x));

export class SpireStage {
  private readonly gl: THREE.WebGLRenderer;
  private readonly places = new Map<Floor, Place>();
  private readonly slab: { scene: THREE.Scene; cam: THREE.OrthographicCamera; mesh: THREE.Mesh; wide: { value: number } };
  private facts: SpireFacts | null = null;
  private factsKey = "";
  private mood: Mood = "dusk";
  private weather: Weather = FAIR;
  private readonly air: Record<(typeof AMOUNTS)[number], number> = { cloud: 0, rain: 0, snow: 0, fog: 0, storm: 0, wind: 0 };
  private flash: () => number = () => 0;
  private flashed = 0;
  private shape: Shape = "wide";
  private at: Floor;
  private marked: string | null = null;
  /** Where the lift is, 0 for the top floor; how far outside the camera is, 1 for all the way. */
  private readonly lift: Ease;
  private readonly out: Ease;
  private readonly ox = new Ease(0, 3.2);
  private readonly oz = new Ease(0, 3.2);
  private readonly near = new Ease(0, 4);
  private readonly hand = { x: 0, z: 0, zoom: 0, at: -99 };
  private readonly eye = { x: 0, z: 0 };
  private readonly grab = { held: false, touch: false, x: 0, y: 0, x0: 0, y0: 0, moved: 0 };
  private ins: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  private W = 1;
  private H = 1;
  private raf = 0;
  private last = 0;
  private t = 0;
  private slow = 0;
  private shown = true;
  private dead = false;
  private first = false;
  private rolled = 0;
  private rolledAt = -9;
  private keys: WasdPan | null = null;
  private readonly offs: (() => void)[] = [];

  constructor(
    private readonly el: HTMLCanvasElement,
    private readonly over: { tags: HTMLElement | null; wall: HTMLElement | null },
    private readonly hooks: { onGo: (f: Floor) => void; onPick: (id: string) => void; onOver: (tip: Tip | null, x: number, y: number) => void; onReady: (ok: boolean) => void },
    private readonly still: boolean,
    start: { floor: Floor; mood: Mood },
  ) {
    this.at = start.floor;
    this.mood = start.mood;
    this.lift = new Ease(Math.max(0, ORDER.indexOf(this.at as Inside)), 3.1);
    this.out = new Ease(this.at === "tower" ? 1 : 0, 2.9);
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: true, powerPreference: "high-performance" });
    // The pictures are finished as they are: nothing is graded again on the way out.
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.gl.autoClear = false;
    this.gl.setPixelRatio(canvasDpr());
    this.gl.setClearColor(0x07080f, 1);
    for (const id of ["tower", ...ORDER] as Floor[]) {
      const p = new Place(id, this.gl);
      p.look = () => this.blow(0);
      this.places.set(id, p);
    }
    const wide = { value: 40 }, slab = new THREE.Mesh(new THREE.PlaneGeometry(2, 1), new THREE.ShaderMaterial({ uniforms: { uWide: wide }, vertexShader: "varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }", fragmentShader: SLAB_FRAG, depthTest: false }));
    const scene = new THREE.Scene();
    scene.add(slab);
    this.slab = { scene, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1), mesh: slab, wide };
    this.bind();
    this.resize();
    void this.loadAll();
    this.raf = requestAnimationFrame(this.tick);
  }

  /** The place in view first, then the rest from the nearest floor out, so the next ride finds its picture there. */
  private async loadAll() {
    const { shape, mood } = this, gone = () => this.dead || this.shape !== shape || this.mood !== mood, get = (f: Floor) => this.places.get(f)!.load(shape, mood, this.gl, gone);
    try {
      await get(this.at);
      if (!this.first && !gone()) {
        this.first = true;
        this.hooks.onReady(true);
      }
    } catch {
      return void (!this.first && !gone() && this.hooks.onReady(false));
    }
    const i = Math.max(0, ORDER.indexOf(this.at as Inside));
    for (const f of [...ORDER].sort((a, b) => Math.abs(ORDER.indexOf(a) - i) - Math.abs(ORDER.indexOf(b) - i)).concat("tower" as Inside)) {
      if (gone()) return;
      await get(f).catch(() => undefined);
    }
  }

  /* ── what's real ── */

  set(f: SpireFacts) {
    const key = JSON.stringify(f);
    if (key === this.factsKey) return;
    this.factsKey = key;
    this.facts = f;
    this.put(f);
    // The words on the glass are drawn again once their face has loaded.
    void document.fonts?.load('300 40px "Jost Variable"').then((got) => got.length && !this.dead && this.facts === f && this.put(f));
  }
  private put(f: SpireFacts) {
    for (const [id, p] of this.places) {
      p.flow?.dispose();
      p.flow = new Flow(id, ways(id, f.needs, f.ideas.length, this.shape === "tall"), LiveFloor.px, isLite());
      p.scene.add(p.flow.group);
    }
    for (const id of ORDER) {
      const p = this.places.get(id)!, old = p.live;
      p.live = build(id, f, old?.grown ?? 0, this.shape === "tall");
      p.scene.add(p.live.group);
      old?.group.removeFromParent();
      old?.dispose();
    }
    this.mark(this.marked);
  }
  setMood(m: Mood) {
    if (m === this.mood) return;
    this.mood = m;
    void this.loadAll();
  }
  /** What it is like outside. `flash` says how bright the lightning is right now, the same on every page. */
  setWeather(w: Weather, flash: () => number = () => 0) {
    this.weather = w;
    this.flash = flash;
    // What it opens on is simply there; a change while he watches comes over in a few seconds.
    if (!this.first) for (const k of AMOUNTS) this.air[k] = k === "storm" ? Number(w.storm) : w[k];
  }
  /** Brightens the thing in hand. */
  mark(id: string | null) {
    this.marked = id;
    for (const f of ORDER) this.places.get(f)!.live?.mark(id);
  }

  /* ── hands ── */

  go(f: Floor) {
    if (f === this.at) return;
    const from = this.at;
    this.at = f;
    this.home();
    void this.places.get(f)!.load(this.shape, this.mood, this.gl, () => this.dead).catch(() => undefined);
    // From outside the camera goes straight in at the floor.
    if (f !== "tower" && from === "tower" && this.out.x > 0.98) Object.assign(this.lift, { x: ORDER.indexOf(f), v: 0 });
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
  private readonly home = () => void Object.assign(this.hand, { x: 0, z: 0, zoom: 0 });
  private nudge(x: number, z: number, zoom: number) {
    const h = this.hand;
    h.x = Math.max(-0.7, Math.min(0.7, h.x + x));
    h.z = Math.max(-0.35, Math.min(0.45, h.z + z));
    h.zoom = Math.max(0, Math.min(0.5, h.zoom + zoom * 0.5));
    h.at = this.t;
  }
  private step1(way: number) {
    const all: Floor[] = ["tower", ...ORDER], to = all[all.indexOf(this.at) + way];
    if (to) this.hooks.onGo(to);
  }

  private bind() {
    const el = this.el, g = this.grab;
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions, to: HTMLElement = el) => {
      to.addEventListener(k, f as EventListener, o);
      this.offs.push(() => to.removeEventListener(k, f as EventListener));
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
      Object.assign(g, { held: true, touch: e.pointerType !== "mouse", x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: 0 });
      this.hooks.onOver(null, 0, 0);
      el.setPointerCapture(e.pointerId);
    });
    on("pointermove", (e) => {
      if (!g.held) {
        if (e.pointerType !== "mouse") return;
        const b = el.getBoundingClientRect(), h = this.hit(e.clientX, e.clientY);
        this.eye.x = ((e.clientX - b.left) / b.width - 0.5) * 0.4;
        this.eye.z = (0.5 - (e.clientY - b.top) / b.height) * 0.2;
        el.style.cursor = h ? "pointer" : "";
        return this.hooks.onOver(h?.tip ?? null, e.clientX, e.clientY);
      }
      const dx = e.clientX - g.x, dy = e.clientY - g.y;
      Object.assign(g, { x: e.clientX, y: e.clientY, moved: g.moved + Math.abs(dx) + Math.abs(dy) });
      if (g.moved > 5) this.nudge(-dx * 0.0022, g.touch ? 0 : dy * 0.0016, 0);
    });
    const up = (e: PointerEvent) => {
      if (!g.held) return;
      g.held = false;
      const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      // A thumb pushed up or down rides the lift.
      if (g.touch && e.type !== "pointercancel" && Math.abs(dy) > 46 && Math.abs(dy) > Math.abs(dx) * 1.4) return this.step1(dy < 0 ? 1 : -1);
      if (g.moved > 8 || e.type === "pointercancel") return;
      const h = this.hit(e.clientX, e.clientY);
      if (!h) return;
      if (h.go) this.hooks.onGo(h.go);
      if (h.pick) this.hooks.onPick(h.pick);
    };
    on("pointerup", up);
    on("pointercancel", up);
    on("pointerleave", () => {
      Object.assign(this.eye, { x: 0, z: 0 });
      this.hooks.onOver(null, 0, 0);
    });
    // The wheel rides the lift, one floor a turn.
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const now = performance.now() / 1000;
      if (now - this.rolledAt < 0.75) return;
      this.rolled = Math.sign(e.deltaY) === Math.sign(this.rolled) ? this.rolled + e.deltaY : e.deltaY;
      if (Math.abs(this.rolled) < 60) return;
      this.rolledAt = now;
      this.step1(Math.sign(this.rolled));
      this.rolled = 0;
    };
    for (const to of [el, this.over.tags, this.over.wall]) if (to) on("wheel", wheel, { passive: false }, to);
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(el);
    this.offs.push(() => ro.disconnect());
  }

  private readonly ray = new THREE.Raycaster();
  private hit(x: number, y: number): { go?: Floor; pick?: string; tip: Tip | null } | null {
    const b = this.el.getBoundingClientRect(), n = new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2);
    if (this.at === "tower") {
      const p = this.places.get("tower")!;
      if (!p.ready) return null;
      for (const f of ORDER) {
        const q = new THREE.Vector3(0, 0, STOP_Z[f]).applyMatrix4(p.cam.matrixWorldInverse).applyMatrix4(p.cam.projectionMatrix), e = new THREE.Vector3(34, 0, STOP_Z[f] + 14).applyMatrix4(p.cam.matrixWorldInverse).applyMatrix4(p.cam.projectionMatrix);
        if (Math.abs(n.x - q.x) < Math.abs(e.x - q.x) && Math.abs(n.y - q.y) < Math.abs(e.y - q.y)) return { go: f, tip: null };
      }
      return null;
    }
    const p = this.places.get(this.at)!;
    if (!p.live) return null;
    this.ray.setFromCamera(n, p.cam);
    let o: THREE.Object3D | null = this.ray.intersectObjects(p.live.picks, false)[0]?.object ?? null;
    for (; o; o = o.parent) if (o.userData.pick || o.userData.go) return { pick: o.userData.pick as string | undefined, go: o.userData.go as Floor | undefined, tip: (o.userData.tip as Tip | undefined) ?? null };
    return null;
  }

  private resize() {
    this.W = Math.max(1, this.el.clientWidth);
    this.H = Math.max(1, this.el.clientHeight);
    this.gl.setSize(this.W, this.H, false);
    this.slab.wide.value = this.W / 34;
    LiveFloor.px.value = (this.H * this.gl.getPixelRatio()) / 42;
    const shape: Shape = this.W / this.H < 1.25 ? "tall" : "wide";
    // A canvas empties when it changes size: fill it before anyone sees.
    if (shape === this.shape) return void (this.first && this.draw());
    this.shape = shape;
    if (this.facts) this.put(this.facts);
    void this.loadAll();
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
    return this.grab.held || Math.abs(this.lift.v) + Math.abs(this.out.v) > 0.01;
  }

  private step(dt: number) {
    this.t += dt;
    this.keys?.step(dt);
    const { still } = this, h = this.hand, inside = this.at !== "tower";
    if (this.t - h.at > 9) this.home();
    const want = this.places.get(this.at)!.ready;
    // It leaves once there is a picture to arrive at.
    if (want) {
      this.lift.to(inside ? ORDER.indexOf(this.at as Inside) : this.lift.x, dt, still);
      this.out.to(inside ? 0 : 1, dt, still);
    }
    const sway = still ? 0 : 1;
    this.ox.to(h.x + (this.eye.x + Math.sin(this.t * 0.13) * 0.09) * sway, dt, still);
    this.oz.to(h.z + (this.eye.z + Math.sin(this.t * 0.17 + 1) * 0.035) * sway, dt, still);
    this.near.to(h.zoom, dt, still);
    for (const f of ORDER) {
      const p = this.places.get(f)!, off = Math.abs(this.lift.x - ORDER.indexOf(f));
      if (off < 1) p.live?.step(this.t, dt, off < 0.5 && this.out.x < 0.5, still);
      if (off < 1) p.flow?.step(still ? 40 : this.t + 40, p.live?.grown ?? 0);
    }
    this.blow(dt);
    this.places.get("tower")!.flow?.step(still ? 40 : this.t + 40, smooth(0.7, 1, this.out.x));
  }

  private blow(dt: number) {
    const { air: a, weather: w } = this, k = this.still ? 1 : 1 - Math.exp(-dt * 0.5);
    for (const n of AMOUNTS) {
      a[n] += (Number(w[n]) - a[n]) * k;
      if (Math.abs(a[n]) < 0.004 && !w[n]) a[n] = 0;
    }
    const on = a.cloud + a.rain + a.snow + a.fog + a.storm > 0.02, lit = this.still || !on ? 0 : this.flash() * a.storm * 0.75;
    // Each strike is somewhere else.
    if (lit > 0.02 && this.flashed <= 0.02) for (const p of this.places.values()) p.u.uBolt.value.set(Math.sin(this.t * 91.7) * 0.42 + 0.06, 0.05 + 0.16 * Math.abs(Math.sin(this.t * 37.1)));
    this.flashed = lit;
    for (const p of this.places.values()) {
      p.sky = on;
      if (!on) continue;
      p.u.uSky.value.set(a.cloud, a.rain, a.snow, a.fog);
      p.u.uGust.value.set(a.wind, a.storm, lit, this.still ? 40 : this.t + 40);
      p.u.uHour.value.set(Number(p.lit === "day"), Number(p.lit === "dusk"), Number(p.lit === "night"));
    }
  }

  private draw() {
    const { gl, W, H, ins } = this, free = { x: (ins.left + (W - ins.right)) / 2 / W, y: (ins.top + (H - ins.bottom)) / 2 / H };
    const o = Math.max(0, Math.min(1, this.out.x)), x = Math.max(0, Math.min(ORDER.length - 1, this.lift.x)), k = Math.min(ORDER.length - 1, Math.floor(x + 1e-4)), f = Math.max(0, x - k);
    const [dx, dz, zoom] = [this.ox.x, this.oz.x, 1 + this.near.x], blur = Math.min(0.09, Math.abs(this.lift.v) * 0.022);
    gl.clear();
    const seen = new Set<Floor>();
    if (o < 0.999) {
      for (const [i, up] of [[k, f * (1 + SLAB)], [k + 1, (f - 1) * (1 + SLAB)]] as const) {
        const id = ORDER[i], p = id && this.places.get(id)!;
        if (!p || !p.ready || Math.abs(up) >= 1) continue;
        p.u.uBlur.value = blur;
        p.aim(W, H, free, this.shape, zoom * (1 + 0.16 * smooth(0, 0.7, o)), null, dx, dz, up);
        gl.clearDepth();
        gl.render(p.scene, p.cam);
        seen.add(id);
      }
      if (f > 0.001) {
        // From the foot of the floor above to the head of the one below.
        const top = 2 * f * (1 + SLAB) - 1, m = this.slab.mesh;
        m.position.y = top - SLAB;
        m.scale.y = 2 * SLAB;
        gl.render(this.slab.scene, this.slab.cam);
      }
    }
    const t = this.places.get("tower")!;
    if (o > 0.001 && t.ready) {
      const stop = new THREE.Vector3(0, 0, STOP_Z[ORDER[Math.round(x)]!]), e = 1 - o;
      t.u.uFade.value = smooth(0.12, 0.5, o);
      t.mat.transparent = o < 0.5;
      t.u.uTime.value = this.still ? 0 : this.t;
      t.aim(W, H, free, this.shape, zoom * Math.exp(e * e * 3.4), t.share(stop), dx * 40, dz * 40, 0);
      gl.clearDepth();
      gl.render(t.scene, t.cam);
      seen.add("tower");
    }
    this.words(seen, o);
  }

  /* ── the page's own words, laid in the picture ── */

  private readonly v = new THREE.Vector3();
  private px(p: Place, x: number, y: number, z: number): [number, number] {
    const v = this.v.set(x, y, z).applyMatrix4(p.cam.matrixWorldInverse).applyMatrix4(p.cam.projectionMatrix);
    return [((v.x + 1) / 2) * this.W, ((1 - v.y) / 2) * this.H];
  }
  private words(seen: Set<Floor>, o: number) {
    const { tags, wall } = this.over;
    if (tags) {
      const a = seen.has("tower") ? smooth(0.86, 1, o) : 0, p = this.places.get("tower")!;
      tags.style.opacity = String(a);
      tags.inert = a < 0.5;
      if (a > 0)
        for (const el of tags.children as HTMLCollectionOf<HTMLElement>) {
          const [x, y] = this.px(p, 30, 0, STOP_Z[el.dataset.stop as Inside]);
          el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
        }
    }
    if (wall) {
      const on = seen.has("show") && o < 0.6, p = this.places.get("show")!;
      wall.style.visibility = on ? "visible" : "hidden";
      wall.inert = this.at !== "show";
      if (!on) return;
      wall.style.opacity = String(1 - smooth(0.05, 0.5, o));
      const all = wall.children as HTMLCollectionOf<HTMLElement>;
      for (const el of all) {
        const q = tileQuad(Number(el.dataset.col), Number(el.dataset.row), Number(el.dataset.span)).map(([x, y, z]) => this.px(p, x, y, z));
        el.style.transform = warp(el.offsetWidth, el.offsetHeight, q);
      }
    }
  }

  /** Steps `seconds` on and draws once, for stills. */
  settle(seconds: number) {
    for (let t = 0; t < seconds; t += 1 / 20) this.step(1 / 20);
    this.draw();
  }

  dispose() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.keys?.dispose();
    for (const f of this.offs) f();
    for (const p of this.places.values()) p.dispose();
    this.slab.mesh.geometry.dispose();
    (this.slab.mesh.material as THREE.Material).dispose();
    this.gl.dispose();
  }
}

/** The CSS that lays a w by h box over four corners: top left, top right, bottom right, bottom left. */
export function warp(w: number, h: number, q: readonly (readonly [number, number])[]): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q as [[number, number], [number, number], [number, number], [number, number]];
  const dx1 = x1 - x2, dx2 = x3 - x2, sx = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, sy = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1 || 1;
  const g = (sx * dy2 - dx2 * sy) / d, i = (dx1 * sy - sx * dy1) / d, W = w || 1, H = h || 1;
  const m = [(x1 - x0 + g * x1) / W, (y1 - y0 + g * y1) / W, 0, g / W, (x3 - x0 + i * x3) / H, (y3 - y0 + i * y3) / H, 0, i / H, 0, 0, 1, 0, x0, y0, 0, 1];
  return `matrix3d(${m.map((n) => +n.toFixed(8)).join()})`;
}
