import { liteStep } from "@ceo/engine/web/lite.ts";
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  RepeatWrapping,
  RingGeometry,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Texture,
} from "three";
import { comeUndone, sigilAtlas } from "@ceo/engine/sigils/undone.ts";
import { edgeFactor, SOFT, wasdPan } from "@ceo/engine/web/wasdPan.ts";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";
import type { TapeItem } from "../data/floor.ts";
import { COLUMNS, type HallCol, type HallView, type Tone } from "../data/hall.ts";

/**
 * The Exchange's floor in three.js (#823; glass columns since #1370). A dark hall with a polished floor, and on it a row
 * of glass columns, one for each market in the open view. A column is filled with gold nanites up to the market's
 * chance, so the row reads as a chart at a glance; a pale ring stands where it was a day ago, and the glass between the
 * two is lit green or rose for the way it moved. Wider columns have more money through them today. The floor mirrors
 * them, the marquee on the back wall runs the markets that aren't standing, and toward the frame's edges the hall comes
 * undone into gold wire (@ceo/engine/sigils/undone.ts).
 *
 * The same columns serve every view: when the page opens another, they slide, fill and drain to its markets. In the
 * book's view they are the open positions, filled to their share of the book; with none open they stand empty.
 *
 * The camera frames whatever is standing inside the part of the screen the page leaves free (`frame`), so nothing is
 * ever behind a sheet or the words. WASD swivels it within a set arc and dollies it (the shared helper's orbit mode);
 * dragging swivels the same arc. Each column reports where its top sits for the page's tags. Loaded lazily (Hall.tsx);
 * under reduced motion nothing moves by itself.
 */

/** The page's margins round the free part of the stage, in px. */
export interface Frame {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface HallOpts {
  phone: boolean;
  reduce: boolean;
  view: HallView;
  frame: () => Frame;
  /** Where a column's top (its tag) and its foot sit on the stage, and how wide its place is, in px. */
  onPlace: (id: string, x: number, y: number, foot: number, room: number) => void;
}

export interface Hall {
  set: (view: HallView) => void;
  /** Light the column pointed at or open, or none. */
  focus: (id: string | null) => void;
  dispose: () => void;
}

const GOLD = 0xc9a85c;
const GOLD_HI = 0xe8c77a;
const TONE: Record<Tone, number> = { up: 0x5fe0a2, down: 0xf07a8f, flat: 0xe8c77a };
const TONE_CSS: Record<Tone, string> = { up: "#6be6ab", down: "#f48a9c", flat: "#c4cad6" };
/** A column's height, its narrowest and widest radius, and how far apart they stand. */
const H = 4.8;
const R0 = 0.42;
const R1 = 0.7;
const GAP = 2.15;
const GAP_MAX = 3.1;
/** Where the glass starts, on its foot. */
const FOOT = 0.34;
/** The marquee: a curved band on the back wall. */
const MQ = { cz: 13, r: 25, y: 10.3, h: 1.5, arc: 1.5 };
/** The back wall's height. */
const WALL = 15;
/** The swivel: how far either way the view turns (rad), and how far it dollies in or out (share). */
const ARC = 0.4;
const ZOOM_ARC = 0.2;

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
function swing(v: number, d: number, lim: number): number {
  const out = d !== 0 && Math.sign(d) === Math.sign(v);
  return Math.max(-lim, Math.min(lim, v + (out ? d * edgeFactor(Math.abs(v) / lim) : d)));
}

export function canDraw3D(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

const SANS = `"Jost Variable","Jost",system-ui,sans-serif`;

/** The marquee's run: each market its name, its odds, the day's move; or, until Polymarket answers, what it waits on. */
function drawTape(g: CanvasRenderingContext2D, w: number, h: number, items: TapeItem[], idle: string): number {
  g.clearRect(0, 0, w, h);
  g.fillStyle = "#050507";
  g.fillRect(0, 0, w, h);
  g.textBaseline = "middle";
  const mid = h / 2 + 6;
  if (!items.length) {
    g.fillStyle = "#8f866f";
    g.font = `400 84px ${SANS}`;
    g.textAlign = "center";
    for (let x = w / 8; x < w; x += w / 4) g.fillText(idle, x, mid);
    g.textAlign = "left";
    return 0;
  }
  // Each item's width, measured once; as many as fit the strip make one pass, and whole passes tile it with the
  // spare room shared out between the items, so the wrap is seamless and the type keeps its shape.
  const parts = items.map((m) => {
    g.font = `400 84px ${SANS}`;
    const nw = g.measureText(m.name).width;
    g.font = `500 92px ${SANS}`;
    const ow = g.measureText(m.odds).width;
    g.font = `500 66px ${SANS}`;
    const mw = m.move ? g.measureText(m.move).width : 0;
    return { m, nw, ow, w: nw + 30 + ow + 22 + mw + 130 };
  });
  const fit: typeof parts = [];
  let one = 0;
  for (const p of parts) {
    if (one + p.w > w && fit.length) break;
    fit.push(p);
    one += p.w;
  }
  const reps = Math.max(1, Math.floor(w / one));
  const extra = (w / reps - one) / fit.length;
  for (let k = 0; k < reps; k++) {
    let x = (k * w) / reps;
    for (const p of fit) {
      const x0 = x;
      g.font = `400 84px ${SANS}`;
      g.fillStyle = "#d9cba8";
      g.fillText(p.m.name, x, mid);
      x += p.nw + 30;
      g.font = `500 92px ${SANS}`;
      g.fillStyle = "#fff6e0";
      g.fillText(p.m.odds, x, mid);
      x += p.ow + 22;
      g.font = `500 66px ${SANS}`;
      g.fillStyle = TONE_CSS[p.m.tone];
      g.fillText(p.m.move, x, mid + 4);
      x = x0 + p.w + extra;
    }
  }
  return reps;
}

/** A soft round glow, white on clear, laid on the floor and tinted at use. */
function glowTexture(): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,1)");
  gr.addColorStop(0.35, "rgba(255,255,255,.34)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** What the lacquer and brass reflect: long warm lights overhead and a cool one behind, in the dark. */
function hallEnv(renderer: WebGLRenderer): Texture {
  const s = new Scene();
  s.background = new Color(0x050609);
  const made: { dispose: () => void }[] = [];
  const lamp = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, k: number) => {
    const g = new BoxGeometry(w, h, d);
    const m = new MeshBasicMaterial({ color: new Color(c).multiplyScalar(k) });
    made.push(g, m);
    const b = new Mesh(g, m);
    b.position.set(x, y, z);
    s.add(b);
  };
  for (const x of [-6, 0, 6]) lamp(x, 8, 2, 1, 0.4, 12, 0xffe6bd, 12);
  lamp(-10, 2, 6, 0.4, 8, 2, 0xffd9a0, 5);
  lamp(10, 2, 6, 0.4, 8, 2, 0xffd9a0, 5);
  lamp(0, 4, -11, 20, 1, 0.4, 0xc99a4a, 2);
  const pm = new PMREMGenerator(renderer);
  const rt = pm.fromScene(s, 0.03);
  pm.dispose();
  for (const d of made) d.dispose();
  return rt.texture;
}

/** The glass: lit at its rim and down two tall highlights, with a scale etched up it (a tick every ten, longer at the quarters). */
const GLASS_V = `varying vec3 vN; varying vec3 vV; varying float vY; varying vec3 vO;
  void main(){ vO = normalize(vec3(position.x, 0., position.z)); vY = position.y + .5; vec4 mv = modelViewMatrix * vec4(position, 1.);
    vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const GLASS_F = `uniform float hot, dim, was, level; uniform vec3 tone; varying vec3 vN; varying vec3 vV; varying float vY; varying vec3 vO;
  float tick(float every, float w){ float f = vY / every; float d = abs(fract(f + .5) - .5) / max(fwidth(f), 1e-5); return 1. - smoothstep(w, w + 1., d); }
  void main(){
    float nv = abs(dot(normalize(vN), normalize(vV)));
    float rim = pow(1. - nv, 2.6);
    float side = normalize(vN).x * sign(dot(vN, vV));
    float glint = smoothstep(.06, 0., abs(side + .62)) * .5 + smoothstep(.03, 0., abs(side + .5)) * .25 + smoothstep(.05, 0., abs(side - .74)) * .28;
    vec3 c = vec3(.86, .82, .74) * (rim * .62 + .012) + vec3(1., .95, .86) * glint * (gl_FrontFacing ? .55 : .12);
    float q = tick(.25, .35), t = tick(.05, .2) * step(abs(side), .13);
    if (gl_FrontFacing) c += vec3(1., .9, .68) * (q * .13 + t * .16);
    if (was >= 0.) { float a = min(was, level), b = max(was, level);
      float in_ = step(a, vY) * step(vY, b); c += tone * in_ * (gl_FrontFacing ? .09 + rim * .5 : .05);
      float r = 1. - smoothstep(.8, 2.2, abs(vY - was) / max(fwidth(vY), 1e-5)); c += vec3(.95, .97, 1.) * r * (gl_FrontFacing ? .85 : .3); }
    float ends = smoothstep(0., .01, vY) * smoothstep(1., .99, vY);
    gl_FragColor = vec4(c * ends * (dim * (1. + hot * .55)), 1.); }`;

/** What fills it: a body of light, thick in the middle, brightest where it ends. */
const FILL_V = `varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vY; uniform float tall;
  void main(){ vP = vec3(position.x, (position.y + .5) * tall, position.z); vY = (.5 - position.y) * tall; vec4 mv = modelViewMatrix * vec4(position, 1.);
    vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const FILL_F = `uniform float t, hot, dim; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vY;
  float h3(vec3 p){ return fract(sin(dot(p, vec3(12.99, 78.23, 37.72))) * 43758.55); }
  float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  void main(){ float nv = abs(dot(normalize(vN), normalize(vV)));
    float a = t * .14; vec3 p = vP; p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
    float n = n3(p * vec3(3.2, 1.5, 3.2) - vec3(0., t * .22, 0.)) * .65 + n3(p * vec3(7., 3.4, 7.) - vec3(0., t * .4, 0.)) * .35;
    float body = pow(nv, .8) * (.1 + .42 * n * n * 2.);
    float top = exp(-vY * 3.2) * .55 + exp(-vY * 26.) * .8;
    vec3 c = mix(vec3(.62, .4, .13), vec3(1., .8, .42), clamp(n * .8 + top, 0., 1.)) * (body + top * (.35 + .65 * nv));
    gl_FragColor = vec4(c * dim * (1. + hot * .35), 1.); }`;

/** The top of the fill: a skin of molten light, rings crossing it, a bright lip where it meets the glass. It churns while more pours in. */
const TOP_V = `varying vec2 vP; void main(){ vP = position.xy / .88; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const TOP_F = `uniform float t, dim, hot, pour, seed; varying vec2 vP;
  void main(){ float r = length(vP);
    float k = .35 + pour * 1.4;
    float w = sin(r * 26. - t * (2.2 + pour * 9.) + seed) * exp(-r * 1.6) * k;
    w += sin(dot(vP, vec2(7.3, 4.1)) + t * 1.1 + seed * 3.) * .22 + sin(dot(vP, vec2(-5.2, 8.7)) - t * .9 + seed) * .22;
    float lip = smoothstep(.86, 1., r); float heart = exp(-r * r * 5.) * pour;
    float a = .34 + w * .24 + lip * .75 + heart * 1.2;
    gl_FragColor = vec4(mix(vec3(.95, .62, .2), vec3(1., .9, .62), clamp(a, 0., 1.)) * max(a, 0.) * dim * (1. + hot * .3), 1.); }`;

/** Gold pouring in from the cap while a column rises to its chance. */
const POUR_V = `varying vec2 vU; varying float vE; uniform float len; void main(){ vU = vec2(uv.x, uv.y * len); vec4 mv = modelViewMatrix * vec4(position, 1.);
  vE = abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }`;
const POUR_F = `uniform float t, pour, dim; varying vec2 vU; varying float vE;
  void main(){ float s = sin(vU.y * 9. + t * 26. + sin(vU.x * 12.57) * 2.) * .5 + .5; float f = sin(vU.y * 23. + t * 41. + vU.x * 25.) * .5 + .5;
    gl_FragColor = vec4(vec3(1., .78, .4) * pow(vE, 1.4) * (.35 + s * .5 + f * .3) * pour * dim, 1.); }`;

/** The nanites in every column at once: they climb inside the glass and thin out where the fill ends. */
const NANO_V = `attribute float col; attribute vec4 seed; uniform float t, px; uniform vec3 at[${COLUMNS}]; uniform vec3 st[${COLUMNS}];
  varying float vA; varying float vS; varying vec2 vCell;
  void main(){ int k = int(col + .5); vec3 a = at[k]; vec3 s = st[k];
    float y = fract(seed.z + t * (.012 + .03 * seed.w)); float lv = s.x;
    float th = seed.x * 6.2832 + t * (.1 + .25 * seed.w); float r = sqrt(seed.y) * a.y * .82;
    float over = max(0., y - lv); float stray = step(.93, seed.w);
    vA = s.y * mix(1. - smoothstep(-.012, .012, y - lv), exp(-over * 16.) * .8, stray * step(lv, y)) * smoothstep(0., .02, y) * (1. - smoothstep(.96, 1., y)) * step(.002, lv);
    vA *= .45 + .55 * sin(t * (1. + seed.w * 2.) + seed.x * 40.) * .5 + .35 * smoothstep(lv - .06, lv, y);
    vS = fract(seed.x * 17.3); float g = floor(fract(seed.y * 91.7) * 60.); vCell = vec2(mod(g, 8.), floor(g / 8.));
    vec4 mv = modelViewMatrix * vec4(a.x + cos(th) * r, ${FOOT} + y * ${H.toFixed(2)}, a.z + sin(th) * r, 1.);
    gl_PointSize = (vS > .55 ? 2.1 + seed.w * 1.4 : .7 + seed.w * .7) * px * (62. / -mv.z) * .5;
    gl_Position = projectionMatrix * mv; }`;
const NANO_F = `uniform sampler2D atlas; varying float vA; varying float vS; varying vec2 vCell;
  void main(){ if (vA < .01) discard; float m;
    if (vS > .55) { vec2 uv = (vCell + gl_PointCoord) / 8.; uv.y = 1. - uv.y; m = texture2D(atlas, uv).a; }
    else { vec2 q = gl_PointCoord - .5; m = 1. - smoothstep(.1, .25, dot(q, q)); }
    if (m < .04) discard; gl_FragColor = vec4(mix(vec3(1., .74, .34), vec3(1., .93, .72), vS), m * vA); }`;

/** Gold dust drifting up through the whole hall. */
const DUST_V = `attribute float seed; uniform float t, px; varying float vA;
  void main(){ vec3 p = position; p.y = mod(p.y + t * (.08 + seed * .2), 12.); p.x += sin(t * .2 + seed * 31.) * .4;
    vec4 mv = modelViewMatrix * vec4(p, 1.); vA = (.4 + .6 * sin(t * (1. + seed * 2.) + seed * 40.)) * smoothstep(0., 1., p.y) * (1. - smoothstep(8., 12., p.y));
    gl_PointSize = (1.2 + seed * seed * 3.) * px * (13. / -mv.z); gl_Position = projectionMatrix * mv; }`;
const DUST_F = `varying float vA; void main(){ vec2 q = gl_PointCoord - .5; float d = dot(q, q); if (d > .25 || vA < 0.) discard; gl_FragColor = vec4(1., .82, .5, vA * (1. - d * 4.) * .5); }`;

interface Column {
  g: Group;
  mirror: Group;
  glassU: { hot: { value: number }; dim: { value: number }; was: { value: number }; level: { value: number }; tone: { value: Color } };
  fillU: { t: { value: number }; hot: { value: number }; dim: { value: number }; tall: { value: number } };
  topU: { pour: { value: number } };
  pourU: { len: { value: number } };
  body: Mesh[];
  disc: Mesh;
  stream: Mesh;
  strip: MeshBasicMaterial;
  pool: Mesh;
  col: HallCol | null;
  x: number;
  r: number;
  level: number;
  was: number;
  on: number;
  hot: number;
}

export async function createHall(host: HTMLElement, canvas: HTMLCanvasElement, opts: HallOpts): Promise<Hall> {
  const { reduce } = opts;
  const PH = opts.phone;
  let view = opts.view;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(sceneDpr()); // 2x on a phone, stepped down while frames run slow (#1070)
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new Scene();
  scene.background = new Color(0x050508);
  scene.fog = new Fog(0x050508, 22, 58);
  const cam = new PerspectiveCamera(32, 1, 0.1, 160);
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);
  const px = { value: renderer.getPixelRatio() };
  const time = { value: 0 };
  try {
    await Promise.all([document.fonts.load(`400 40px ${SANS}`), document.fonts.load(`500 40px ${SANS}`)]);
  } catch {
    /* the fallback faces are fine */
  }
  const atlas = keep(await sigilAtlas());
  scene.environment = keep(hallEnv(renderer));
  scene.environmentIntensity = 0.85;
  const key = new DirectionalLight(0xffe4b8, 0.9);
  key.position.set(5, 12, 10);
  scene.add(key);

  // ---- the hall: a polished floor inlaid with brass, a curved wall of fins, the marquee on it ----------------------
  const lacquer = keep(new MeshStandardMaterial({ color: 0x0b0c10, metalness: 0.55, roughness: 0.24 }));
  const brass = keep(new MeshStandardMaterial({ color: 0xb98f45, metalness: 1, roughness: 0.24 }));
  const glowTex = keep(glowTexture());
  // The floor is a dark sheet over the mirrored columns, so they show through it as reflections.
  const floor = new Mesh(keep(new PlaneGeometry(90, 60)), keep(new MeshBasicMaterial({ color: 0x07070a, transparent: true, opacity: 0.8 })));
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  scene.add(floor);
  const inlay = keep(new MeshBasicMaterial({ color: 0x8a6d35, transparent: true, opacity: 0.5, depthWrite: false }));
  for (const [r, w] of [
    [9.2, 0.03],
    [9.5, 0.1],
    [13.6, 0.03],
    [18, 0.03],
  ] as const) {
    const m = new Mesh(keep(new RingGeometry(r, r + w, 160)), inlay);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.012;
    scene.add(m);
  }
  const spokes = new InstancedMesh(keep(new PlaneGeometry(0.02, 8.3)), inlay, 36);
  const put = new Object3D();
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    put.position.set(Math.cos(a) * 13.75, 0.011, Math.sin(a) * 13.75);
    put.rotation.set(-Math.PI / 2, 0, -a + Math.PI / 2);
    put.updateMatrix();
    spokes.setMatrixAt(i, put.matrix);
  }
  scene.add(spokes);
  // The fins stand in a curve behind, lit from the floor and from under the marquee.
  const FINS = 74;
  const fins = new InstancedMesh(keep(new BoxGeometry(0.2, WALL, 0.7)), keep(new MeshStandardMaterial({ color: 0x1b1a1b, metalness: 0.7, roughness: 0.38 })), FINS);
  const slots = new InstancedMesh(keep(new BoxGeometry(0.02, WALL - 0.6, 0.02)), keep(new MeshBasicMaterial({ color: 0x6b5023 })), FINS);
  for (let i = 0; i < FINS; i++) {
    const a = Math.PI + (i / (FINS - 1) - 0.5) * 2.3;
    const at = (r: number) => put.position.set(Math.sin(a) * r, WALL / 2, MQ.cz + Math.cos(a) * r);
    at(MQ.r + 1.2);
    put.rotation.set(0, a, 0);
    put.updateMatrix();
    fins.setMatrixAt(i, put.matrix);
    at(MQ.r + 0.84);
    put.updateMatrix();
    slots.setMatrixAt(i, put.matrix);
  }
  scene.add(fins, slots);
  const wash = keep(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: BackSide,
      blending: AdditiveBlending,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `varying vec2 vUv; void main(){ float x = 1. - pow(abs(vUv.x - .5) * 2., 1.6); float y = exp(-vUv.y * 8.) * .36 + exp(-abs(vUv.y - .7) * 9.) * .12; gl_FragColor = vec4(vec3(1., .72, .34) * x * y, 1.); }`,
    }),
  );
  const washM = new Mesh(keep(new CylinderGeometry(MQ.r + 0.7, MQ.r + 0.7, WALL, 64, 1, true, Math.PI - 1.15, 2.3)), wash);
  washM.position.set(0, WALL / 2, MQ.cz);
  scene.add(washM);

  const STRIP = 8192;
  const TW = PH ? STRIP / 2 : STRIP;
  const tapeCv = document.createElement("canvas");
  tapeCv.width = TW;
  tapeCv.height = PH ? 96 : 192;
  const tapeG = tapeCv.getContext("2d")!;
  if (PH) tapeG.scale(0.5, 0.5);
  const tapeTex = keep(new CanvasTexture(tapeCv));
  tapeTex.colorSpace = SRGBColorSpace;
  tapeTex.wrapS = RepeatWrapping;
  tapeTex.anisotropy = 8;
  const th0 = Math.PI - MQ.arc / 2;
  // Seen from inside the curve, so the strip is flipped to read left to right; the band shows this much of it at once.
  tapeTex.repeat.set(-(MQ.r * MQ.arc) / MQ.h / (STRIP / 192), 1);
  const band = new Mesh(keep(new CylinderGeometry(MQ.r, MQ.r, MQ.h, 96, 1, true, th0, MQ.arc)), keep(new MeshBasicMaterial({ map: tapeTex, side: DoubleSide, color: 0xb0b0b0, fog: false })));
  band.position.set(0, MQ.y, MQ.cz);
  // A phone's words stand where it would hang.
  band.visible = !PH;
  scene.add(band);
  const railG = keep(new CylinderGeometry(MQ.r - 0.05, MQ.r - 0.05, 0.09, 96, 1, true, th0 - 0.01, MQ.arc + 0.02));
  const railM = keep(new MeshBasicMaterial({ color: 0xb08a43, side: DoubleSide, fog: false }));
  for (const dy of [MQ.h / 2 + 0.06, -MQ.h / 2 - 0.06]) {
    const rail = new Mesh(railG, railM);
    rail.position.set(0, MQ.y + dy, MQ.cz);
    rail.visible = !PH;
    scene.add(rail);
  }
  let reps = 0;
  const paintTape = () => {
    reps = drawTape(tapeG, STRIP, 192, view.tape, view.status === "failed" ? "Polymarket isn't answering" : view.status === "off" ? "Polymarket isn't connected here" : view.status === "reading" ? "Reading the odds" : "");
    tapeTex.needsUpdate = true;
  };

  // ---- the columns ------------------------------------------------------------------------------------------------
  const tubeG = keep(new CylinderGeometry(1, 1, 1, 72, 1, true));
  const fillG = keep(new CylinderGeometry(0.88, 0.88, 1, 48, 1, true));
  const discG = keep(new RingGeometry(0, 0.88, 48));
  const p = (...xy: number[]) => Array.from({ length: xy.length / 2 }, (_, i) => new Vector2(xy[i * 2], xy[i * 2 + 1]));
  const footG = keep(new LatheGeometry(p(0, 0, 1.62, 0, 1.62, 0.1, 1.56, 0.13, 1.3, 0.13, 1.3, 0.24, 1.24, 0.28, 1.12, FOOT, 0, FOOT), 72));
  const collarG = keep(new LatheGeometry(p(1.02, 0, 1.13, 0, 1.15, 0.03, 1.13, 0.06, 1.02, 0.06, 1.02, 0), 72));
  const capG = keep(new LatheGeometry(p(1.01, 0, 1.1, 0.01, 1.12, 0.07, 1.1, 0.14, 1.0, 0.17, 0.9, 0.17, 0.9, 0.03, 1.01, 0), 72));
  const stripG = keep(new TorusGeometry(1.59, 0.022, 8, 96));
  const poolG = keep(new PlaneGeometry(1, 1));
  const streamG = keep(new CylinderGeometry(0.035, 0.05, 1, 12, 1, true));
  const columns: Column[] = Array.from({ length: COLUMNS }, (_, at) => {
    const glassU = { hot: { value: 0 }, dim: { value: 1 }, was: { value: -1 }, level: { value: 0 }, tone: { value: new Color(TONE.flat) } };
    const fillU = { t: time, hot: glassU.hot, dim: glassU.dim, tall: { value: 1 } };
    const add = { transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide };
    const glass = keep(new ShaderMaterial({ ...add, uniforms: glassU, vertexShader: GLASS_V, fragmentShader: GLASS_F }));
    const fill = keep(new ShaderMaterial({ ...add, uniforms: fillU, vertexShader: FILL_V, fragmentShader: FILL_F }));
    const strip = keep(new MeshBasicMaterial({ color: TONE.flat, toneMapped: false }));
    const topU = { t: time, hot: glassU.hot, dim: glassU.dim, pour: { value: 0 }, seed: { value: at * 1.7 } };
    const pourU = { t: time, dim: glassU.dim, pour: topU.pour, len: { value: 1 } };
    const discM = keep(new ShaderMaterial({ ...add, uniforms: topU, vertexShader: TOP_V, fragmentShader: TOP_F }));
    const stream = new Mesh(streamG, keep(new ShaderMaterial({ ...add, uniforms: pourU, vertexShader: POUR_V, fragmentShader: POUR_F })));
    stream.renderOrder = 2;
    stream.visible = false;
    scene.add(stream);
    const body: Mesh[] = [];
    let disc!: Mesh;
    const build = (mirrored: boolean) => {
      const g = new Group();
      const order = mirrored ? -3 : 2;
      const tube = new Mesh(tubeG, glass);
      tube.scale.y = H;
      tube.position.y = FOOT + H / 2;
      tube.renderOrder = order + 1;
      const f = new Mesh(fillG, fill);
      f.renderOrder = order;
      body.push(f);
      const foot = new Mesh(footG, lacquer);
      const collar = new Mesh(collarG, brass);
      collar.position.y = FOOT;
      const cap = new Mesh(capG, brass);
      cap.position.y = FOOT + H;
      const st = new Mesh(stripG, strip);
      st.rotation.x = Math.PI / 2;
      st.position.y = 0.12;
      g.add(tube, f, foot, collar, cap, st);
      if (mirrored) g.scale.y = -1;
      else {
        disc = new Mesh(discG, discM);
        disc.rotation.x = -Math.PI / 2;
        disc.renderOrder = order;
        g.add(disc);
      }
      scene.add(g);
      return g;
    };
    const g = build(false);
    const mirror = build(true);
    const pool = new Mesh(poolG, keep(new MeshBasicMaterial({ map: glowTex, color: GOLD, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending })));
    pool.rotation.x = -Math.PI / 2;
    pool.position.y = 0.02;
    scene.add(pool);
    return { g, mirror, glassU, fillU, topU, pourU, body, disc, stream, strip, pool, col: null, x: 0, r: R0, level: 0, was: -1, on: 0, hot: 0 };
  });

  // ---- the nanites in them, and the dust in the hall -----------------------------------------------------------------
  const PER = PH ? 420 : 1100;
  const NN = PER * COLUMNS;
  const nCol = new Float32Array(NN);
  const nSeed = new Float32Array(NN * 4).map(() => Math.random());
  for (let i = 0; i < NN; i++) nCol[i] = i % COLUMNS;
  const nGeo = keep(new BufferGeometry());
  nGeo.setAttribute("position", new BufferAttribute(new Float32Array(NN * 3), 3));
  nGeo.setAttribute("col", new BufferAttribute(nCol, 1));
  nGeo.setAttribute("seed", new BufferAttribute(nSeed, 4));
  const at = Array.from({ length: COLUMNS }, () => new Vector3());
  const st = Array.from({ length: COLUMNS }, () => new Vector3());
  const nMat = keep(new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { t: time, px, atlas: { value: atlas }, at: { value: at }, st: { value: st } }, vertexShader: NANO_V, fragmentShader: NANO_F }));
  for (const up of [1, -1]) {
    if (PH && up < 0) continue;
    const m = new Points(nGeo, nMat);
    m.frustumCulled = false;
    m.scale.y = up;
    m.renderOrder = up > 0 ? 4 : -2;
    scene.add(m);
  }
  const ND = PH ? 260 : 900;
  const dGeo = keep(new BufferGeometry());
  dGeo.setAttribute("position", new BufferAttribute(Float32Array.from({ length: ND * 3 }, (_, i) => (i % 3 === 1 ? Math.random() * 12 : i % 3 ? Math.random() * 22 - 12 : (Math.random() - 0.5) * 40)), 3));
  dGeo.setAttribute("seed", new BufferAttribute(Float32Array.from({ length: ND }, Math.random), 1));
  const dust = new Points(dGeo, keep(new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { t: time, px }, vertexShader: DUST_V, fragmentShader: DUST_F })));
  dust.frustumCulled = false;
  scene.add(dust);

  // ---- the edges come undone ----------------------------------------------------------------------------------------
  const wire: number[] = [];
  for (let x = -26; x <= 26; x += 2) wire.push(x, 0.02, -14, x, 0.02, 12);
  for (let z = -14; z <= 12; z += 2) wire.push(-26, 0.02, z, 26, 0.02, z);
  for (let i = 0; i < 40; i++) {
    const a = Math.PI + (i / 39 - 0.5) * 2.3;
    const b = Math.PI + ((i + 1) / 39 - 0.5) * 2.3;
    const r = MQ.r + 0.5;
    wire.push(Math.sin(a) * r, 0, MQ.cz + Math.cos(a) * r, Math.sin(a) * r, WALL, MQ.cz + Math.cos(a) * r);
    if (i < 39) for (let y = 1; y <= WALL; y += 2) wire.push(Math.sin(a) * r, y, MQ.cz + Math.cos(a) * r, Math.sin(b) * r, y, MQ.cz + Math.cos(b) * r);
  }
  const grains = PH ? 260 : 800;
  const strewn = new Float32Array(grains * 3);
  for (let i = 0; i < grains; i++) {
    const a = Math.PI + (Math.random() - 0.5) * 2.3;
    if (Math.random() < 0.6) strewn.set([(Math.random() - 0.5) * 50, 0.05, -14 + Math.random() * 26], i * 3);
    else strewn.set([Math.sin(a) * (MQ.r + 0.4), Math.random() * WALL, MQ.cz + Math.cos(a) * (MQ.r + 0.4)], i * 3);
  }
  const undone = comeUndone({ wire, dust: strewn, atlas, px, peel: PH ? 80 : 260, keep, shape: [0.8, 1.3] });
  undone.addTo(scene);

  // ---- what the floor shows ---------------------------------------------------------------------------------------
  let sig = "";
  const apply = () => {
    columns.forEach((c, i) => {
      const next = view.cols[i] ?? null;
      c.col = next;
      const tone = TONE[next?.tone ?? "flat"];
      c.strip.color.setHex(next ? tone : 0x3a3020);
      c.glassU.tone.value.setHex(tone);
      (c.pool.material as MeshBasicMaterial).color.setHex(next && next.tone !== "flat" ? tone : GOLD_HI);
    });
    const s = JSON.stringify([view.tape, view.status]);
    if (s !== sig) paintTape();
    sig = s;
  };
  apply();

  // ---- sizing, the camera, the pointer, the keys -------------------------------------------------------------------
  const size = () => {
    renderer.setSize(Math.max(1, host.clientWidth), Math.max(1, host.clientHeight), false);
    px.value = renderer.getPixelRatio();
  };
  size();
  const guard = dprGuard((d) => {
    renderer.setPixelRatio(d);
    size();
  });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
  ro?.observe(host);
  let yaw = 0;
  let yawTo = 0;
  let zoom = 1;
  let zoomTo = 1;
  const look = new Vector3(0, 0, 0);
  // Escape is left to the page (it closes the open view), so the keys only swivel and dolly here.
  const pan = wasdPan({
    el: host,
    reduce,
    bounds: () => ({ kind: "disc", cx: 0, cz: 0, r: 1 }),
    origin: () => [0, 0],
    forward: () => [look.x - cam.position.x, look.z - cam.position.z],
    orbit: {
      turn: (r) => (yawTo = swing(yawTo, r * 0.7, ARC)),
      zoom: (a) => (zoomTo = 1 + swing(zoomTo - 1, -a * 0.3, ZOOM_ARC)),
      home: () => {
        yawTo = 0;
        zoomTo = 1;
      },
    },
  });
  let down = false;
  let lastX = 0;
  const onMove = (e: PointerEvent) => {
    if (!down) return;
    yawTo = swing(yawTo, -(e.clientX - lastX) * 0.004, ARC);
    lastX = e.clientX;
  };
  const onDown = (e: PointerEvent) => {
    down = true;
    lastX = e.clientX;
  };
  const onUp = () => (down = false);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  let focusId: string | null = null;

  const tmp = new Vector3();
  const placed = new Map<string, string>();
  const project = (x: number, y: number, z: number): [number, number] => {
    tmp.set(x, y, z).project(cam);
    return [((tmp.x + 1) / 2) * host.clientWidth, ((1 - tmp.y) / 2) * host.clientHeight];
  };

  // ---- each frame ---------------------------------------------------------------------------------------------------
  let scroll = 0;
  let first = true;
  let D = 0;
  let gap = GAP;
  let cx = 0;
  let cy = 0;
  const zAt = (x: number) => 0.035 * x * x;
  const draw = (dt: number) => {
    // Under reduced motion everything is simply where it belongs.
    const go = (a: number, b: number, k: number) => (reduce || first ? b : damp(a, b, k, dt));
    if (!reduce) time.value += dt;
    undone.step(time.value, renderer);
    if (!reduce && reps) {
      scroll += (dt * 0.75) / ((STRIP / 192) * MQ.h);
      tapeTex.offset.x = -(scroll % 1);
    }
    const n = view.cols.length;
    // With nothing to stand, the glass stands empty.
    const shown = n || (PH ? 4 : 5);
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    const f = opts.frame();
    const fw = Math.max(120, w - f.left - f.right);
    const fh = Math.max(120, h - f.top - f.bottom);
    const half = Math.tan((cam.fov * Math.PI) / 360);
    const need = Math.max(((shown - 1) * GAP + 1.9) / 2 / ((half * fw) / h), (H + 0.9) / 2 / ((half * fh) / h));
    // Where the height is what limits it, the row spreads to use the width.
    gap = shown > 1 ? Math.min(GAP_MAX, Math.max(GAP, (2 * need * ((half * fw) / h) - 1.9) / (shown - 1))) : GAP;
    const lit = focusId !== null && view.cols.some((c) => c.id === focusId);
    columns.forEach((c, i) => {
      const live = i < shown;
      const was = c.on;
      c.on = go(c.on, live ? 1 : 0, 5);
      const x = (i - (shown - 1) / 2) * gap;
      // A column coming in rises where it belongs, not from where it last stood.
      c.x = was < 0.02 ? x : go(c.x, live ? x : c.x, 4);
      c.r = go(c.r, R0 + (R1 - R0) * Math.sqrt(c.col?.share ?? 0.3), 4);
      const fill = c.col?.fill ?? 0;
      c.level = go(c.level, fill, 1.9);
      // How hard it is pouring: with what is still to come, and only on the way up.
      const pour = reduce ? 0 : Math.min(1, Math.max(0, (fill - c.level - 0.004) * 14));
      c.topU.pour.value += (pour - c.topU.pour.value) * Math.min(1, dt * 7);
      c.was = c.col?.was == null ? -1 : c.was < 0 ? c.col.was : go(c.was, c.col.was, 2.6);
      const hot = !!c.col && c.col.id === focusId;
      c.hot = go(c.hot, hot ? 1 : 0, 7);
      c.glassU.hot.value = c.hot;
      c.glassU.dim.value = go(c.glassU.dim.value, lit && !hot ? 0.5 : c.col ? 1 : 0.6, 6) * (c.on < 0.98 ? c.on : 1);
      c.glassU.level.value = c.level;
      c.glassU.was.value = c.was;
      const z = zAt(c.x);
      const tall = Math.max(0.001, c.level * H);
      c.fillU.tall.value = tall;
      for (const m of c.body) {
        m.visible = c.level > 0.0005;
        m.scale.y = tall;
        m.position.y = FOOT + tall / 2;
      }
      c.disc.position.y = FOOT + tall;
      c.disc.visible = c.level > 0.0005;
      const drop = Math.max(0.01, H - tall);
      c.stream.visible = c.topU.pour.value > 0.01 && c.on > 0.9;
      c.stream.scale.set(1, drop, 1);
      c.stream.position.set(c.x, FOOT + tall + drop / 2, z);
      c.pourU.len.value = drop;
      for (const g of [c.g, c.mirror]) {
        g.visible = c.on > 0.02;
        g.position.set(c.x, 0, z);
        g.scale.set(c.r, (g === c.mirror ? -1 : 1) * Math.max(0.001, c.on), c.r);
      }
      const pool = c.pool.material as MeshBasicMaterial;
      pool.opacity = c.on * (c.col ? 0.2 + 0.3 * c.hot : 0.06);
      c.pool.position.set(c.x, 0.02, z);
      c.pool.scale.setScalar(c.r * (7 + 2 * c.hot));
      at[i]!.set(c.x, c.r, z);
      st[i]!.set(c.level * c.on, c.glassU.dim.value * (0.85 + 0.4 * c.hot), 0);
    });
    // The camera: far enough back that the row fits the free part of the stage, looking so that it sits in its middle.
    pan.step(dt);
    if (!pan.busy && !down) {
      if (Math.abs(yawTo) > ARC * SOFT) yawTo = damp(yawTo, Math.sign(yawTo) * ARC * SOFT, 4, dt);
      if (Math.abs(zoomTo - 1) > ZOOM_ARC * SOFT) zoomTo = damp(zoomTo, 1 + Math.sign(zoomTo - 1) * ZOOM_ARC * SOFT, 4, dt);
    }
    yaw = go(yaw, yawTo, 4);
    zoom = go(zoom, zoomTo, 4);
    D = go(D, need + 1, 3.2);
    cx = go(cx, f.left + fw / 2 - w / 2, 3.2);
    cy = go(cy, f.top + fh / 2 - h / 2, 3.2);
    const a = yaw + (reduce ? 0 : Math.sin(time.value * 0.07) * 0.035);
    const d = D * zoom;
    look.set(0, FOOT + H / 2, 0.6);
    cam.aspect = w / h;
    cam.position.set(look.x + Math.sin(a) * d, look.y + d * 0.1, look.z + Math.cos(a) * d);
    cam.lookAt(look);
    cam.setViewOffset(w, h, -cx, -cy, w, h);
    renderer.render(scene, cam);
    first = false;
    const [x0] = project(-gap / 2, H, 0);
    const [x1] = project(gap / 2, H, 0);
    for (const c of columns) {
      if (!c.col) continue;
      const [x, y] = project(c.x, FOOT + H + 0.22, zAt(c.x));
      const [, foot] = project(c.x, 0, zAt(c.x));
      const k = `${Math.round(x)}|${Math.round(y)}|${Math.round(x1 - x0)}`;
      if (placed.get(c.col.id) === k) continue;
      placed.set(c.col.id, k);
      opts.onPlace(c.col.id, x, y, foot, x1 - x0);
    }
  };

  // ---- the loop ---------------------------------------------------------------------------------------------------
  let visible = true;
  const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((en) => (visible = en[en.length - 1]!.isIntersecting)) : null;
  io?.observe(host);
  let last = performance.now();
  let raf = 0;
  const minStep = PH ? 1000 / 30 - 2 : 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    guard.frame(now);
    if (!visible || document.visibilityState === "hidden") {
      last = now;
      return;
    }
    if (now - last < Math.max(minStep, liteStep())) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    draw(dt);
  };
  // Compile before the first frame (#759), then one draw, still unseen, so the first frame on screen doesn't stall.
  await yieldNow();
  await renderer.compileAsync(scene, cam).catch(() => undefined);
  await yieldNow();
  draw(0.016);
  raf = requestAnimationFrame(frame);

  return {
    set: (next) => {
      view = next;
      placed.clear();
      apply();
    },
    focus: (id) => {
      focusId = id;
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
      pan.dispose();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      for (const x of disposables) x.dispose();
      fins.dispose();
      slots.dispose();
      spokes.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
