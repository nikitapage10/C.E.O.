import { BufferAttribute, BufferGeometry, Color, DataUtils, LinearFilter, Matrix4, Mesh, NoColorSpace, PerspectiveCamera, PlaneGeometry, ShaderMaterial, Texture, Vector3, type WebGLRenderer } from "three";
import { flashAt, onOutside, outsideNow } from "./home/outside.ts";
import { airLook, type Air } from "./plateAir.ts";
import { edgeFactor, wasdPan } from "./wasdPan.ts";

/**
 * A room that is a finished picture of a real place (#1370; the way the Spire does it, #1374). The picture is modelled in
 * code and rendered in Blender (scripts/room-art), then laid over a coarse relief of how far off everything in it is, so
 * it moves like the place it shows while the machine only draws one texture. What is live stands in the same space:
 * metres, z up, the camera looking along +y. A second picture holds only what the live thing lights, so the walls and
 * the floor take its colour. A third is a mask of where the sky shows, which is drawn live, always the Desk's own sky
 * (home/outside.ts): the hour, the clouds, the stars, lightning, and rain or snow in front of everything (`fall`). Only for a lazily loaded scene module.
 */

export type PlateShape = "wide" | "tall";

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

export interface PlateOpts {
  /** The pictures' folder and place, "/desk/places/exchange": `-base-wide.webp`, `-light-wide.webp`, `-sky-wide.webp`, `-wide.bin`, and views.json beside them. */
  src: string;
  /** Changes when the pictures do, so nobody keeps an old one. */
  v: string;
  shape: PlateShape;
  /** Whether there is a picture of the live thing's own light. */
  light: boolean;
  /** Whether what falls from the sky falls here (open ground), or only past the windows. */
  open: boolean;
  /** The green of the mask is a city, not hills (exchange.py). */
  city?: boolean;
  /** What stays put on the screen while the camera moves, in metres off. */
  pivot: number;
}

const VERT = `varying vec3 vAt; void main(){ vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`;
/** GLSL for anything drawn on the picture's own surfaces (`plate.mask` has its uniforms): where a point falls in the picture, and how much of a live screen shows there. */
export const ON_PICTURE = `uniform sampler2D uSky; uniform vec3 uEye, uRight, uUp, uBack; uniform vec4 uLens;
vec2 onPicture(vec3 at){ vec3 q = at - uEye; vec2 f = vec2(dot(q, uRight), dot(q, uUp)) / (-dot(q, uBack) * uLens.x) - 2. * uLens.yz;
  return vec2(f.x * .5 + .5, .5 + f.y * .5 * uLens.w); }
float onScreen(vec3 at){ vec3 m = texture2D(uSky, onPicture(at)).rgb; return clamp(m.b - m.r, 0., 1.); }`;
const NOISE = `float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n21(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1., 0.)), f.x), mix(h21(i + vec2(0., 1.)), h21(i + vec2(1., 1.)), f.x), f.y); }`;
const FRAG = `precision highp float;
uniform sampler2D uPic, uLit;
uniform vec3 uTone, uTop, uLow, uWarm, uCloudy, uCast, uHill;
uniform float uGlow, uLamps, uHaze, uCloud, uStars, uFlash, uFog, uT;
varying vec3 vAt;
${ON_PICTURE}
${NOISE}
vec3 sky(vec3 d){
  float e = max(d.z, 0.);
  vec3 s = mix(uLow, uTop, smoothstep(0., .5, e)) + uWarm * exp(-e * 7.);
  if (uStars > 0.) {
    vec2 g = vec2(atan(d.y, d.x) * 90., d.z * 90.);
    float r = h21(floor(g));
    s += uStars * step(.965, r) * smoothstep(.16, 0., length(fract(g) - .5)) * (.35 + 14. * (r - .965));
  }
  if (uCloud > 0.) {
    vec2 q = d.xy / (e + .16) * 1.5 + vec2(uT * .006, 0.);
    float f = n21(q) * .5 + n21(q * 2.1 + 7.) * .27 + n21(q * 4.3 + 3.) * .15 + n21(q * 8.9) * .08;
    float k = smoothstep(.82 - uCloud * .62, 1.12 - uCloud * .62, f);
    s = mix(s, uCloudy * (.82 + .36 * f) + uWarm * .35 * exp(-e * 4.), k * (.55 + .45 * uCloud));
  }
  return s + uFlash * vec3(.42, .46, .6);
}
void main(){
  vec3 q = vAt - uEye;
  vec2 p = onPicture(vAt);
  vec3 c = texture2D(uPic, p).rgb * uCast * (1. + uFlash * .55);
  if (uGlow > 0.) c = 1. - (1. - min(c, 1.)) * (1. - clamp(texture2D(uLit, p).r * uTone * uGlow, 0., 1.));
  c = mix(c, uLow * .8, uFog * .5 * smoothstep(20., 160., length(q)));
  // White is sky, green the hills on the horizon, which take the sky's own colour, blue a screen the page draws.
  vec3 m = texture2D(uSky, p).rgb;
  float g = clamp(m.g - m.r, 0., 1.);
  if (uLamps < 0.) c = mix(c, uHill, g);
  // A city: how green it is says how pale the wall is with the distance, and its lit windows are in the picture.
  else if (g > .004) c = mix(c, mix(uHill * .4, mix(uHill, uLow, .6), min(1., g + uHaze * .7)) * (1. + uFlash * .4) + texture2D(uPic, p).rgb * uLamps, smoothstep(0., .1, g));
  c *= 1. - clamp(m.b - m.r, 0., 1.);
  if (m.r > .004) c = mix(c, sky(normalize(q)), m.r);
  gl_FragColor = vec4(c + (h21(gl_FragCoord.xy) - .5) / 255., 1.);
}`;
/** Rain or snow between the eye and the place: three sheets of it, the near one larger and faster. */
const FALL_V = `varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0., 1.); }`;
const FALL_F = `precision highp float;
uniform float uRain, uSnow, uT, uAspect, uDay;
varying vec2 vP;
${NOISE}
void main(){
  float a = 0.;
  vec2 q = vec2(vP.x * uAspect, vP.y);
  for (int i = 0; i < 3; i++) {
    float z = 1. + float(i) * .8;
    if (uRain > 0.) {
      vec2 g = vec2((q.x + q.y * .09) * 26. * z, q.y * 1.7 * z + uT * (5.2 - float(i)));
      g.y += h21(vec2(floor(g.x), 3. + z)) * 9.;
      float r = h21(floor(g));
      vec2 u = fract(g);
      a += step(1. - uRain * .3, r) * smoothstep(.07 * z, 0., abs(u.x - .5)) * smoothstep(0., .3, u.y) * smoothstep(.55, .3, u.y) * .3 / z;
    }
    if (uSnow > 0.) {
      vec2 g = q * 7. * z + vec2(sin(uT * .5 + q.y * 3. + z * 2.) * .35 + z * 5., uT * (.95 - .15 * float(i)));
      vec2 c = floor(g);
      float r = h21(c);
      vec2 u = fract(g) - .5 - (vec2(h21(c + 5.), h21(c + 9.)) - .5) * .6;
      a += step(1. - uSnow * .8, r) * smoothstep(.05 + .05 * r, .01, length(u)) * .75 / z;
    }
  }
  if (a < .004) discard;
  gl_FragColor = vec4(mix(vec3(.62, .68, .8), vec3(.95, .97, 1.), max(uDay, uSnow)), min(a, .85));
}`;

function picture(src: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  return img.decode().then(() => img);
}

export class Plate {
  readonly cam = new PerspectiveCamera();
  readonly mesh: Mesh;
  /** The colour of the live thing's light on the place, and how much of it. */
  readonly tone = new Color(1, 1, 1);
  /** Rain or snow, in front of all that stands in the place. */
  private readonly fall: Mesh;
  private readonly u;
  private readonly f;
  /** Stops following the Desk's sky. */
  private readonly off: () => void;
  private storm = false;
  private readonly inv = new Matrix4();
  private readonly tmp = new Vector3();

  private constructor(
    private readonly v: View,
    far: Uint16Array,
    private readonly pic: Texture,
    private readonly lit: Texture | null,
    private readonly open: Texture,
    private readonly o: PlateOpts,
  ) {
    const [w, h] = v.grid as [number, number];
    const [W, H] = v.size as [number, number];
    const eye = new Vector3(...v.eye);
    const [R, U, B] = [v.right, v.up, v.back].map((a) => new Vector3(...a)) as [Vector3, Vector3, Vector3];
    const [W2, H2] = [w + 2, h + 2];
    const pos = new Float32Array(W2 * H2 * 3);
    const p = new Vector3();
    for (let j = 0; j < H2; j++)
      for (let i = 0; i < W2; i++) {
        // One more ring round the edge, pushed out, so a drifting camera never sees past the picture.
        const gi = Math.max(0, Math.min(w - 1, i - 1));
        const gj = Math.max(0, Math.min(h - 1, j - 1));
        const x = i === 0 ? -0.2 : i === W2 - 1 ? 1.2 : gi / (w - 1);
        const y = j === 0 ? -0.2 : j === H2 - 1 ? 1.2 : gj / (h - 1);
        const z = DataUtils.fromHalfFloat(far[gj * w + gi]!);
        const X = (2 * x - 1 + 2 * v.shift[0]!) * v.tan;
        const Y = (((1 - 2 * y) * H) / W + 2 * v.shift[1]!) * v.tan;
        p.copy(eye).addScaledVector(R, X * z).addScaledVector(U, Y * z).addScaledVector(B, -z).toArray(pos, (j * W2 + i) * 3);
      }
    const idx: number[] = [];
    for (let j = 0; j < H2 - 1; j++)
      for (let i = 0; i < W2 - 1; i++) {
        const a = j * W2 + i;
        idx.push(a, a + W2, a + 1, a + 1, a + W2, a + W2 + 1);
      }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setIndex(idx);
    this.u = {
      uPic: { value: pic },
      uLit: { value: lit },
      uEye: { value: eye },
      uRight: { value: R },
      uUp: { value: U },
      uBack: { value: B },
      uTone: { value: this.tone },
      uLens: { value: [v.tan, v.shift[0]!, v.shift[1]!, W / H] },
      uGlow: { value: lit ? 1 : 0 },
      uSky: { value: open },
      uTop: { value: new Vector3() },
      uLow: { value: new Vector3() },
      uWarm: { value: new Vector3() },
      uCloudy: { value: new Vector3() },
      uCast: { value: new Vector3(1, 1, 1) },
      uHill: { value: new Vector3() },
      uLamps: { value: -1 },
      uHaze: { value: 0 },
      uCloud: { value: 0 },
      uStars: { value: 0 },
      uFlash: { value: 0 },
      uFog: { value: 0 },
      uT: { value: 0 },
    };
    this.mesh = new Mesh(g, new ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -100;
    this.cam.matrixAutoUpdate = false;
    this.f = { uRain: { value: 0 }, uSnow: { value: 0 }, uDay: { value: 0 }, uAspect: { value: 1 }, uT: this.u.uT };
    this.fall = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: this.f, vertexShader: FALL_V, fragmentShader: FALL_F, transparent: true, depthTest: false, depthWrite: false }));
    this.fall.frustumCulled = false;
    this.fall.renderOrder = 100;
    this.fall.visible = false;
    this.mesh.add(this.fall);
    this.air = outsideNow();
    this.off = onOutside((a) => (this.air = a));
  }

  static async load(gl: WebGLRenderer, o: PlateOpts): Promise<Plate> {
    const at = (rest: string) => `${o.src}${rest}?v=${o.v}`;
    const dir = o.src.slice(0, o.src.lastIndexOf("/"));
    const name = o.src.slice(dir.length + 1);
    const ok = (r: Response) => (r.ok ? r : Promise.reject(new Error("no picture")));
    const tex = async (rest: string) => {
      const t = new Texture(await picture(at(rest)));
      t.colorSpace = NoColorSpace;
      t.generateMipmaps = false;
      t.minFilter = LinearFilter;
      t.needsUpdate = true;
      gl.initTexture(t);
      return t;
    };
    const [views, far, pic, sky, lit] = await Promise.all([
      fetch(`${dir}/views.json?v=${o.v}`).then(ok).then((r) => r.json() as Promise<Record<string, View>>),
      fetch(at(`-${o.shape}.bin`)).then(ok).then((r) => r.arrayBuffer()),
      tex(`-base-${o.shape}.webp`),
      tex(`-sky-${o.shape}.webp`),
      o.light ? tex(`-light-${o.shape}.webp`) : null,
    ]);
    const v = views[`${name}-${o.shape}`];
    if (!v) throw new Error("no view");
    return new Plate(v, new Uint16Array(far), pic, lit, sky, o);
  }

  /** The uniforms ON_PICTURE needs. */
  get mask() {
    const { uSky, uEye, uRight, uUp, uBack, uLens } = this.u;
    return { uSky, uEye, uRight, uUp, uBack, uLens };
  }
  set glow(k: number) {
    this.u.uGlow.value = this.lit ? k : 0;
  }
  /** The hour and the weather. Under a roof the light on the place changes less, and nothing falls. */
  private set air(a: Air) {
    const l = airLook(a);
    this.storm = a.look.storm;
    const { u, f } = this;
    u.uTop.value.set(...l.top);
    u.uLow.value.set(...l.low);
    u.uWarm.value.set(...l.warm);
    u.uCloudy.value.set(...l.cloudy);
    u.uCast.value.set(...l.cast);
    u.uHill.value.set(...l.hill);
    // A city's windows are lit by night, and by day only a few still show.
    u.uLamps.value = this.o.city ? 1.05 - 0.85 * a.day : -1;
    u.uHaze.value = l.fog;
    u.uCloud.value = l.cloud;
    u.uStars.value = l.stars;
    u.uFog.value = this.o.open ? l.fog : 0;
    if (!this.o.open) u.uCast.value.lerp(this.tmp.set(1, 1, 1), 0.55);
    f.uRain.value = l.rain;
    f.uSnow.value = l.snow;
    f.uDay.value = a.day;
    this.fall.visible = this.o.open && l.rain + l.snow > 0.01;
  }
  /** The time in seconds, which moves the clouds and what falls. Without `moves` lightning stays away. */
  tick(t: number, moves: boolean): void {
    this.u.uT.value = t;
    this.u.uFlash.value = moves && this.storm ? flashAt(Date.now() / 1000) : 0;
  }

  /**
   * Aims the camera: the picture covers a W by H window with its `focus` (a share of its width and height) as near `at`
   * (a share of the window's) as the picture's edges allow, `zoom`ed in, and the eye moved dx to the right and dz up.
   */
  aim(W: number, H: number, focus: readonly [number, number], at: readonly [number, number], zoom: number, dx: number, dz: number): void {
    this.f.uAspect.value = W / H;
    const v = this.v;
    const ai = v.size[0]! / v.size[1]!;
    const ac = W / H;
    // A little is kept off the edges for the camera to move in.
    const room = 0.955;
    let [w, h] = [room, (room * ai) / ac];
    if (h > room) [w, h] = [(room * ac) / ai, room];
    w /= zoom;
    h /= zoom;
    const fit = (c: number, s: number) => Math.max((1 - room) / 2, Math.min(1 - (1 - room) / 2 - s, c));
    const u0 = fit(focus[0] - at[0] * w, w);
    const v0 = fit(focus[1] - at[1] * h, h);
    const n = 0.1;
    const k = n * v.tan;
    const X = (u: number) => (2 * u - 1 + 2 * v.shift[0]!) * k;
    const Y = (q: number) => ((1 - 2 * q) / ai + 2 * v.shift[1]!) * k;
    const sx = (dx / this.o.pivot) * n;
    const sy = (dz / this.o.pivot) * n;
    this.cam.projectionMatrix.makePerspective(X(u0) - sx, X(u0 + w) - sx, Y(v0) - sy, Y(v0 + h) - sy, n, 2000);
    this.cam.projectionMatrixInverse.copy(this.cam.projectionMatrix).invert();
    const { uEye: e, uRight: r, uUp: a, uBack: b } = this.u;
    const m = this.cam.matrixWorld;
    m.makeBasis(r.value, a.value, b.value);
    m.setPosition(this.tmp.copy(e.value).addScaledVector(r.value, dx).addScaledVector(a.value, dz));
    this.cam.matrix.copy(m);
    this.cam.matrixWorldInverse.copy(m).invert();
  }

  /** Where a point of the place falls in a W by H window, in px. */
  project(p: Vector3, W: number, H: number): [number, number] {
    this.tmp.copy(p).applyMatrix4(this.cam.matrixWorldInverse).applyMatrix4(this.cam.projectionMatrix);
    return [((this.tmp.x + 1) / 2) * W, ((1 - this.tmp.y) / 2) * H];
  }

  /** The point `y` metres down the place that a spot of the window looks at. */
  onWall(sx: number, sy: number, W: number, H: number, y: number): [number, number] {
    this.inv.multiplyMatrices(this.cam.matrixWorld, this.cam.projectionMatrixInverse);
    const q = new Vector3((sx / W) * 2 - 1, 1 - (sy / H) * 2, 0.5).applyMatrix4(this.inv);
    const e = new Vector3().setFromMatrixPosition(this.cam.matrixWorld);
    const k = (y - e.y) / (q.y - e.y);
    return [e.x + (q.x - e.x) * k, e.z + (q.z - e.z) * k];
  }

  dispose(): void {
    this.off();
    this.pic.dispose();
    this.lit?.dispose();
    this.open.dispose();
    this.fall.geometry.dispose();
    (this.fall.material as ShaderMaterial).dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
  }
}

/** Where the eye stands off the picture's own spot: metres to the right and up, and how far in (share). */
export interface EyeAt {
  x: number;
  z: number;
  near: number;
}

/**
 * The eye in such a place: a drag or A/D takes it a step to either side, W moves it in, Escape puts it back, and a mouse
 * leans it a little its way. `side`, `rise` and `near` are how far it may go, in metres and as a share. Still under
 * reduced motion, but for the keys and the drag.
 */
export function plateEye(host: HTMLElement, canvas: HTMLElement, o: { side: number; rise: number; near: number; reduce: boolean }): { step: (dt: number, t: number) => EyeAt; dispose: () => void } {
  const eye: EyeAt = { x: 0, z: 0, near: 0 };
  const hand = { x: 0, near: 0 };
  const lean = { x: 0, z: 0 };
  let grabbed: number | null = null;
  const push = (v: number, d: number, lim: number) => Math.max(-lim, Math.min(lim, v + (d !== 0 && Math.sign(d) === Math.sign(v) ? d * edgeFactor(Math.abs(v) / lim) : d)));
  const pan = wasdPan({
    el: host,
    reduce: o.reduce,
    bounds: () => ({ kind: "disc", cx: 0, cz: 0, r: 1 }),
    origin: () => [0, 0],
    forward: () => [0, -1],
    orbit: {
      turn: (d) => (hand.x = push(hand.x, d * o.side * 1.4, o.side)),
      zoom: (a) => (hand.near = Math.max(0, push(hand.near, a * 0.3, o.near))),
      home: () => Object.assign(hand, { x: 0, near: 0 }),
    },
  });
  const move = (e: PointerEvent) => {
    if (grabbed !== null) {
      hand.x = push(hand.x, -(e.clientX - grabbed) * 0.0035 * o.side, o.side);
      grabbed = e.clientX;
    } else if (e.pointerType === "mouse") {
      const b = canvas.getBoundingClientRect();
      lean.x = ((e.clientX - b.left) / b.width - 0.5) * 0.45 * o.side;
      lean.z = (0.5 - (e.clientY - b.top) / b.height) * 0.6 * o.rise;
    }
  };
  const down = (e: PointerEvent) => (grabbed = e.clientX);
  const up = () => (grabbed = null);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerdown", down);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  return {
    step(dt, t) {
      pan.step(dt);
      const k = o.reduce ? 1 : 1 - Math.exp(-2.6 * dt);
      const own = o.reduce ? 0 : 1;
      eye.x += (hand.x + own * (lean.x + Math.sin(t * 0.13) * 0.14 * o.side) - eye.x) * k;
      eye.z += (own * lean.z - eye.z) * k;
      eye.near += (hand.near - eye.near) * k;
      return eye;
    },
    dispose() {
      pan.dispose();
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    },
  };
}

/** Which of the two pictures a window takes. */
export const plateShape = (el: HTMLElement): PlateShape => (el.clientWidth / Math.max(1, el.clientHeight) < 1.25 ? "tall" : "wide");
