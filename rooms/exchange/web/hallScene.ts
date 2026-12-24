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
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";
import { comeUndone, sigilAtlas } from "@ceo/engine/sigils/undone.ts";
import { edgeFactor, SOFT, wasdPan } from "@ceo/engine/web/wasdPan.ts";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";
import type { TapeItem } from "../data/floor.ts";
import { barTicks, chartRange, gridLines, type HallView } from "../data/hall.ts";

/**
 * The Exchange's floor in three.js (#823; the big chart since 2026-12-24, when Nikita said the glass columns looked like
 * "tubes of beer"). A dark trading floor with one thing on it: the chosen market's candlesticks, standing taller than a
 * person, green where the price rose and rose where it fell. Each is a real stretch of time (an hour on a day), its
 * body running from where the price opened to where it closed and its wick to the high and the low. The last price runs
 * off to the right as a beam of light, the glass behind carries the scale, the lacquer floor mirrors it all, and the
 * whole hall takes the colour of the day's direction. Over it the ticker runs the markets that aren't on the board.
 *
 * Another market, or another span, doesn't swap the chart: every bar grows, shrinks and turns to its new place, a wave
 * from left to right. The camera stands off to the right, so the newest bars are the nearest, and frames the chart
 * inside the part of the screen the page leaves free (`frame`), so nothing is ever behind the words. WASD swivels it
 * within a set arc and dollies it (the shared helper's orbit mode); dragging swivels the same arc. It reports where the
 * page's labels belong. Loaded lazily (Hall.tsx); under reduced motion nothing moves by itself.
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
  /** Where a label belongs on the stage, in px: "now" the last price, "g:0.35" a line's figure, "t:7" under a bar, "hot" over the bar being read. */
  onPlace: (id: string, x: number, y: number) => void;
}

export interface Hall {
  set: (view: HallView) => void;
  /** Light one bar, or none. */
  focus: (i: number | null) => void;
  /** The bar nearest a point on the stage (px from its left), if the chart is there. */
  barAt: (x: number) => number | null;
  dispose: () => void;
}

const UP = new Color(0x1fd98a);
const DOWN = new Color(0xff4d6d);
const FLAT = new Color(0x9aa6bd);
const TONE_CSS: Record<TapeItem["tone"], string> = { up: "#4fe3a1", down: "#ff7d92", flat: "#c4cad6" };
/** The most bars there can be, the chart's width, the least and most it stands (it takes the shape of the free part of the stage), and how far it hangs over the floor. */
const MAX = 32;
const W = 15.5;
const TALL: readonly [number, number] = [5.6, 14];
const LOW = 1.15;
/** How deep a bar is, and where the glass with the scale stands behind them. */
const DEEP = 0.62;
const GLASS_Z = -1.5;
/** How far the last price's beam runs on past the newest bar. */
const BEAM = 1.5;
/** The ticker: a curved band high on the back wall. */
const MQ = { cz: 13, r: 25, over: 1.9, h: 1.05, arc: 1.7 };
/** The camera's own angle, the swivel either way of it (rad), and how far it dollies in or out (share). */
const YAW = 0.36;
const ARC = 0.42;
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
    g.fillStyle = "#8b909b";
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
      g.fillStyle = "#c9ced8";
      g.fillText(p.m.name, x, mid);
      x += p.nw + 30;
      g.font = `500 92px ${SANS}`;
      g.fillStyle = "#ffffff";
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

/** A soft round glow, white on clear, tinted at use. */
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

/** A bar's body: a block of lit glass, dark in the middle of each face and bright along its edges, a sheen sweeping by. */
const BODY_V = `attribute vec3 tint; attribute float hot; varying vec3 vTint, vP, vH, vN, vW; varying float vHot;
  void main(){ vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vH = s * .5; vP = position * s; vN = normal; vTint = tint; vHot = hot;
    vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const BODY_F = `uniform float t, dim; varying vec3 vTint, vP, vH, vN, vW; varying float vHot;
  void main(){ vec3 d = vH - abs(vP); vec3 a = abs(vN);
    float e = a.x > .5 ? min(d.y, d.z) : a.y > .5 ? min(d.x, d.z) : min(d.x, d.y);
    float line = 1. - smoothstep(.012, .034, e), halo = exp(-e * 7.);
    float face = a.x > .5 ? .5 : a.y > .5 ? 1.15 : .8;
    float up = clamp(vP.y / max(vH.y, .001) * .5 + .5, 0., 1.);
    float sheen = pow(max(0., 1. - abs(fract((vW.x + vW.y * .35) * .045 - t * .055) - .5) * 9.), 2.);
    vec3 c = vTint * face * (.2 + .24 * up + .55 * halo + sheen * .4) + mix(vTint, vec3(1.), .35) * line * (1.05 + vHot);
    gl_FragColor = vec4(c * (1. + vHot * .7) * dim, 1.); }`;
/** The light a bar lets down to the floor. */
const SHAFT_V = `attribute vec3 tint; attribute float hot; varying vec3 vTint; varying vec2 vUv; varying float vHot; void main(){ vUv = uv; vTint = tint; vHot = hot; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`;
const SHAFT_F = `varying vec3 vTint; varying vec2 vUv; varying float vHot; void main(){ gl_FragColor = vec4(vTint, pow(vUv.y, 1.7) * (.2 + vHot * .3)); }`;
/** The back of the hall: the day's colour along the horizon, dying into the dark. */
const SKY_F = `uniform vec3 tone; varying vec3 vP; void main(){ float y = vP.y / 60.; float side = 1. - smoothstep(.1, .95, abs(vP.x) / 60.);
  float glow = exp(-max(y, 0.) * 13.) * .2 + exp(-abs(y - .015) * 90.) * .16; gl_FragColor = vec4(vec3(.012, .014, .02) + tone * glow * side, 1.); }`;
/** Lights on the move over the floor: along the time axis, toward the newest bar. */
const MOTE_V = `attribute float seed; uniform float t, px; varying float vA; varying float vS;
  void main(){ vec3 p = position; float go = fract(seed * 7.31 + t * (.012 + seed * .03)); p.x = mix(-24., 24., go); p.y += sin(t * .5 + seed * 40.) * .12;
    vec4 mv = modelViewMatrix * vec4(p, 1.); vS = seed; vA = smoothstep(0., .12, go) * (1. - smoothstep(.85, 1., go)) * (.35 + .65 * fract(seed * 13.));
    gl_PointSize = (1.1 + seed * seed * 2.6) * px * (15. / -mv.z); gl_Position = projectionMatrix * mv; }`;
const MOTE_F = `uniform vec3 tone; varying float vA, vS; void main(){ vec2 q = gl_PointCoord - .5; float d = dot(q, q); if (d > .25) discard; gl_FragColor = vec4(mix(vec3(.75, .82, 1.), tone, step(.45, vS)), vA * (1. - d * 4.) * .6); }`;

/** One bar on the floor as it stands now and where it is going, in the chart's own heights (0 to 1). */
interface Bar {
  o: number;
  h: number;
  l: number;
  c: number;
  x: number;
  on: number;
  hot: number;
  tint: Color;
  /** Seconds before it starts to move, so a change runs along the chart as a wave. */
  wait: number;
  to: { o: number; h: number; l: number; c: number; x: number; on: number; tint: Color };
}

export async function createHall(host: HTMLElement, canvas: HTMLCanvasElement, opts: HallOpts): Promise<Hall> {
  const { reduce } = opts;
  const PH = opts.phone;
  let view = opts.view;
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(sceneDpr()); // 2x on a phone, stepped down while frames run slow (#1070)
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const scene = new Scene();
  scene.background = new Color(0x050609);
  const cam = new PerspectiveCamera(30, 1, 0.1, 200);
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T) => (disposables.push(x), x);
  const px = { value: renderer.getPixelRatio() };
  const time = { value: 0 };
  const tone = { value: FLAT.clone() };
  const dim = { value: 1 };
  try {
    await Promise.all([document.fonts.load(`400 40px ${SANS}`), document.fonts.load(`500 40px ${SANS}`)]);
  } catch {
    /* the fallback faces are fine */
  }
  const atlas = keep(await sigilAtlas());
  const glowTex = keep(glowTexture());
  const put = new Object3D();
  const glow = { transparent: true, depthWrite: false, blending: AdditiveBlending } as const;

  // ---- the hall: the horizon, a lacquer floor ruled like a chart, the ticker -----------------------------------------
  const sky = new Mesh(keep(new CylinderGeometry(60, 60, 120, 48, 1, true)), keep(new ShaderMaterial({ side: BackSide, depthWrite: false, uniforms: { tone }, vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: SKY_F })));
  sky.renderOrder = -6;
  scene.add(sky);
  // The floor is a dark sheet over the mirrored chart, so it shows through as a reflection.
  const floor = new Mesh(keep(new PlaneGeometry(120, 90)), keep(new MeshBasicMaterial({ color: 0x06070b, transparent: true, opacity: 0.84, depthWrite: false })));
  floor.rotation.x = -Math.PI / 2;
  floor.renderOrder = -1;
  scene.add(floor);
  const ruled = new InstancedMesh(keep(new BoxGeometry(1, 0.004, 1)), keep(new MeshBasicMaterial({ color: 0x3c465c, transparent: true, opacity: 0.4, depthWrite: false })), 60);
  let r = 0;
  const rule = (x: number, z: number, w: number, d: number) => {
    put.position.set(x, 0.006, z);
    put.rotation.set(0, 0, 0);
    put.scale.set(w, 1, d);
    put.updateMatrix();
    ruled.setMatrixAt(r++, put.matrix);
  };
  for (let i = 0; i <= 32; i++) rule((i - 16) * 1.55, -1, 0.018, 26);
  for (let i = 0; i <= 16; i++) rule(0, -14 + i * 1.6, 52, 0.018);
  ruled.count = r;
  scene.add(ruled);

  const STRIP = 8192;
  const tapeCv = document.createElement("canvas");
  tapeCv.width = PH ? STRIP / 2 : STRIP;
  tapeCv.height = PH ? 96 : 192;
  const tapeG = tapeCv.getContext("2d")!;
  if (PH) tapeG.scale(0.5, 0.5);
  const tapeTex = keep(new CanvasTexture(tapeCv));
  tapeTex.colorSpace = SRGBColorSpace;
  tapeTex.wrapS = RepeatWrapping;
  tapeTex.anisotropy = 8;
  const th0 = Math.PI - MQ.arc / 2 - 0.12;
  // Seen from inside the curve, so the strip is flipped to read left to right; the band shows this much of it at once.
  tapeTex.repeat.set(-(MQ.r * MQ.arc) / MQ.h / (STRIP / 192), 1);
  const ticker = new Group();
  const band = new Mesh(keep(new CylinderGeometry(MQ.r, MQ.r, MQ.h, 96, 1, true, th0, MQ.arc)), keep(new MeshBasicMaterial({ map: tapeTex, side: DoubleSide, color: 0xa8a8a8 })));
  const railG = keep(new CylinderGeometry(MQ.r - 0.05, MQ.r - 0.05, 0.05, 96, 1, true, th0, MQ.arc));
  const railM = keep(new MeshBasicMaterial({ color: 0x4a556d, side: DoubleSide }));
  ticker.add(band);
  for (const dy of [MQ.h / 2 + 0.05, -MQ.h / 2 - 0.05]) {
    const rail = new Mesh(railG, railM);
    rail.position.y = dy;
    ticker.add(rail);
  }
  // A phone's words stand where it would hang.
  ticker.visible = !PH;
  scene.add(ticker);
  let reps = 0;
  const paintTape = () => {
    reps = drawTape(tapeG, STRIP, 192, view.tape, view.status === "failed" ? "Polymarket isn't answering" : view.status === "off" ? "Polymarket isn't connected here" : view.status === "reading" ? "Reading the odds" : "");
    tapeTex.needsUpdate = true;
  };

  // ---- the chart: bodies, wicks and the light under them, once standing and once in the floor ------------------------
  const chart = new Group();
  const mirror = new Group();
  mirror.scale.y = -1;
  scene.add(chart, mirror);
  const tints = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  const hots = new InstancedBufferAttribute(new Float32Array(MAX), 1);
  const many = (g: BufferGeometry, m: Material, order: number, into: Group[]) => {
    g.setAttribute("tint", tints);
    g.setAttribute("hot", hots);
    const mesh = new InstancedMesh(keep(g), keep(m), MAX);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    into[0]!.add(mesh);
    if (into[1]) {
      // The same bars again: one set of matrices serves both.
      const twin = new InstancedMesh(g, m, MAX);
      twin.instanceMatrix = mesh.instanceMatrix;
      twin.frustumCulled = false;
      twin.renderOrder = -3;
      into[1].add(twin);
    }
    return mesh;
  };
  const bodyM = new ShaderMaterial({ side: DoubleSide, uniforms: { t: time, dim }, vertexShader: BODY_V, fragmentShader: BODY_F });
  const bodies = many(new BoxGeometry(1, 1, 1), bodyM, 1, [chart, mirror]);
  const wicks = many(new BoxGeometry(1, 1, 1), new ShaderMaterial({ side: DoubleSide, uniforms: { dim }, vertexShader: `attribute vec3 tint; attribute float hot; varying vec3 vC; void main(){ vC = mix(tint, vec3(1.), .18) * (.75 + hot * .8); gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`, fragmentShader: `uniform float dim; varying vec3 vC; void main(){ gl_FragColor = vec4(vC * dim, 1.); }` }), 1, [chart, mirror]);
  const shafts = many(new PlaneGeometry(1, 1), new ShaderMaterial({ ...glow, side: DoubleSide, vertexShader: SHAFT_V, fragmentShader: SHAFT_F }), 2, [chart]);
  const pools = many(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShaderMaterial({ ...glow, uniforms: { map: { value: glowTex } }, vertexShader: SHAFT_V, fragmentShader: `uniform sampler2D map; varying vec3 vTint; varying vec2 vUv; varying float vHot; void main(){ gl_FragColor = vec4(vTint, texture2D(map, vUv).a * (.26 + vHot * .4)); }` }), 0, [chart]);

  // The scale's glass: a line for every round figure, and the last price as a beam that runs on past the newest bar.
  const lineG = keep(new BoxGeometry(1, 1, 1));
  const lineM = keep(new MeshBasicMaterial({ color: 0x7d8aa6, transparent: true, opacity: 0.34, depthWrite: false }));
  const lines = Array.from({ length: 7 }, () => {
    const m = new Mesh(lineG, lineM);
    m.scale.set(W + BEAM + 0.8, 0.014, 0.014);
    m.position.set(BEAM / 2, 0, GLASS_Z);
    chart.add(m);
    return m;
  });
  const beamM = keep(new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const beam = new Mesh(lineG, beamM);
  const haze = new Mesh(keep(new PlaneGeometry(1, 1)), keep(new MeshBasicMaterial({ ...glow, map: glowTex, opacity: 0.6 })));
  const spark = new Mesh(keep(new PlaneGeometry(1, 1)), keep(new MeshBasicMaterial({ ...glow, map: glowTex, opacity: 0.9 })));
  haze.renderOrder = spark.renderOrder = 4;
  chart.add(beam, haze, spark);

  // ---- lights on the move, and the edges coming undone ----------------------------------------------------------------
  const NM = PH ? 260 : 900;
  const mGeo = keep(new BufferGeometry());
  mGeo.setAttribute("position", new BufferAttribute(Float32Array.from({ length: NM * 3 }, (_, i) => (i % 3 === 1 ? (Math.random() < 0.6 ? 0.05 : Math.random() * 9) : i % 3 ? -12 + Math.random() * 20 : 0)), 3));
  mGeo.setAttribute("seed", new BufferAttribute(Float32Array.from({ length: NM }, Math.random), 1));
  const motes = new Points(mGeo, keep(new ShaderMaterial({ ...glow, uniforms: { t: time, px, tone }, vertexShader: MOTE_V, fragmentShader: MOTE_F })));
  motes.frustumCulled = false;
  scene.add(motes);
  const wire: number[] = [];
  for (let x = -26; x <= 26; x += 2) wire.push(x, 0.02, -14, x, 0.02, 12);
  for (let z = -14; z <= 12; z += 2) wire.push(-26, 0.02, z, 26, 0.02, z);
  const grains = PH ? 160 : 500;
  const strewn = Float32Array.from({ length: grains * 3 }, (_, i) => (i % 3 === 1 ? Math.random() ** 3 * 12 : i % 3 ? -14 + Math.random() * 26 : (Math.random() - 0.5) * 52));
  const undone = comeUndone({ wire, dust: strewn, atlas, px, peel: PH ? 50 : 160, keep, shape: [0.8, 1.34], tint: { wire: [0.42, 0.5, 0.64], hi: [0.72, 0.8, 0.94] } });
  undone.addTo(scene);

  // ---- what the chart shows ---------------------------------------------------------------------------------------
  const rest = () => ({ o: 0.5, h: 0.5, l: 0.5, c: 0.5, x: 0, on: 0, tint: FLAT.clone() });
  const bars: Bar[] = Array.from({ length: MAX }, () => ({ ...rest(), hot: 0, wait: 0, to: rest() }));
  let n = 0;
  let last = 0.5;
  let lastTo = 0.5;
  let grid: number[] = [];
  let ticks: number[] = [];
  let range = { lo: 0, hi: 1 };
  let toneTo = FLAT;
  let tapeSig = "";
  let shownId: string | null = null;
  const apply = () => {
    const list = view.chart.bars.slice(-MAX);
    range = chartRange(list);
    grid = gridLines(range);
    ticks = barTicks(list.length, PH ? 4 : 6);
    const at = (p: number) => (p - range.lo) / (range.hi - range.lo || 1);
    // A new market or span runs along the chart as a wave; the minute's fresh prices just settle in.
    const wave = shownId !== `${view.id}:${view.chart.step}`;
    shownId = `${view.id}:${view.chart.step}`;
    n = list.length;
    bars.forEach((b, i) => {
      const src = list[i];
      if (wave) b.wait = i * 0.018;
      if (!src) {
        b.to = { ...b.to, on: 0 };
        return;
      }
      const [o, h, l, c] = src.map(at) as [number, number, number, number];
      b.to = { o, h, l, c, x: (i + 0.5) / n - 0.5, on: 1, tint: Math.abs(src[3] - src[0]) < 0.0004 ? FLAT : src[3] > src[0] ? UP : DOWN };
      if (b.on < 0.02) Object.assign(b, { x: b.to.x, o: b.to.o, c: b.to.o, h: b.to.o, l: b.to.o });
    });
    const now = list[n - 1]?.[3] ?? 0;
    lastTo = n ? at(now) : 0.5;
    toneTo = !n || !view.move || Math.abs(view.move) < 0.005 ? FLAT : view.move > 0 ? UP : DOWN;
    const s = JSON.stringify([view.tape, view.status]);
    if (s !== tapeSig) paintTape();
    tapeSig = s;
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
  let H = TALL[0];
  const look = new Vector3(BEAM / 2, LOW + H * 0.46, 0);
  const pan = wasdPan({
    el: host,
    reduce,
    bounds: () => ({ kind: "disc", cx: 0, cz: 0, r: 1 }),
    origin: () => [0, 0],
    forward: () => [look.x - cam.position.x, look.z - cam.position.z],
    orbit: {
      turn: (d) => (yawTo = swing(yawTo, d * 0.7, ARC)),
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
  let hot: number | null = null;

  const tmp = new Vector3();
  const project = (x: number, y: number, z: number): [number, number] => {
    tmp.set(x, y, z).project(cam);
    return [((tmp.x + 1) / 2) * host.clientWidth, ((1 - tmp.y) / 2) * host.clientHeight];
  };
  const aim = (angle: number, d: number) => {
    cam.position.set(look.x + Math.sin(angle) * d, look.y + d * 0.09, look.z + Math.cos(angle) * d);
    cam.lookAt(look);
  };
  /** How far back the camera stands so the chart just fills the free part of the stage, and where that puts its middle. */
  let fitted = { key: "", D: 30, cx: 0, cy: 0 };
  const fit = (w: number, h: number, f: Frame) => {
    const key = [w, h, f.left, f.right, f.top, f.bottom].map(Math.round).join();
    if (key === fitted.key) return fitted;
    const fw = Math.max(120, w - f.left - f.right);
    const fh = Math.max(120, h - f.top - f.bottom);
    H = Math.max(TALL[0], Math.min(TALL[1], ((W + BEAM) * 0.86 * fh) / fw));
    look.y = LOW + H * 0.46;
    ticker.position.set(0, LOW + H + MQ.over, MQ.cz);
    cam.aspect = w / h;
    cam.clearViewOffset();
    let D = 30;
    let box = [0, 0, 0, 0];
    for (let k = 0; k < 6; k++) {
      aim(YAW, D);
      cam.updateMatrixWorld();
      const xs: number[] = [];
      const ys: number[] = [];
      for (const x of [-W / 2, W / 2 + BEAM])
        for (const y of [LOW, LOW + H])
          for (const z of [GLASS_Z, DEEP / 2]) {
            const p = project(x, y, z);
            xs.push(p[0]);
            ys.push(p[1]);
          }
      box = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      D *= Math.max((box[1]! - box[0]!) / fw, (box[3]! - box[2]!) / fh);
    }
    fitted = { key, D, cx: f.left + fw / 2 - (box[0]! + box[1]!) / 2, cy: f.top + fh / 2 - (box[2]! + box[3]!) / 2 };
    return fitted;
  };

  const placed = new Map<string, string>();
  const place = (id: string, x: number, y: number, z: number) => {
    const [sx, sy] = project(x, y, z);
    const k = `${sx.toFixed(1)}|${sy.toFixed(1)}`;
    if (placed.get(id) === k) return;
    placed.set(id, k);
    opts.onPlace(id, sx, sy);
  };

  // ---- each frame ---------------------------------------------------------------------------------------------------
  let scroll = 0;
  let first = true;
  let D = 0;
  let cx = 0;
  let cy = 0;
  const yOf = (u: number) => LOW + u * H;
  const draw = (dt: number) => {
    // Under reduced motion everything is simply where it belongs.
    const go = (a: number, b: number, k: number) => (reduce || first ? b : damp(a, b, k, dt));
    if (!reduce) time.value += dt;
    undone.step(time.value, renderer);
    if (!reduce && reps) {
      scroll += (dt * 0.8) / ((STRIP / 192) * MQ.h);
      tapeTex.offset.x = -(scroll % 1);
    }
    const wide = (W / Math.max(1, n)) * 0.7;
    bars.forEach((b, i) => {
      if (b.wait > 0 && !reduce && !first) b.wait -= dt;
      else {
        for (const k of ["o", "h", "l", "c", "on"] as const) b[k] = go(b[k], b.to[k], 5.5);
        b.x = go(b.x, b.to.x, 5.5);
        if (reduce || first) b.tint.copy(b.to.tint);
        else b.tint.lerp(b.to.tint, 1 - Math.exp(-6 * dt));
      }
      b.hot = go(b.hot, hot === i && b.to.on ? 1 : 0, 12);
      tints.setXYZ(i, b.tint.r, b.tint.g, b.tint.b);
      // The newest bar is still being written: it breathes.
      hots.setX(i, Math.max(b.hot, i === n - 1 && !reduce ? 0.28 + 0.22 * Math.sin(time.value * 2.6) : 0));
      const x = b.x * W;
      const on = Math.max(0.0001, b.on);
      const top = yOf(Math.max(b.o, b.c));
      const bottom = yOf(Math.min(b.o, b.c));
      const tall = Math.max(0.07, top - bottom);
      const mid = (top + bottom) / 2;
      const w = wide * on;
      put.rotation.set(0, 0, 0);
      put.position.set(x, mid, 0);
      put.scale.set(w, tall * on, DEEP * on);
      put.updateMatrix();
      bodies.setMatrixAt(i, put.matrix);
      put.position.set(x, yOf((b.h + b.l) / 2), 0);
      put.scale.set(0.045 * on, Math.max(0.001, (b.h - b.l) * H * on), 0.045 * on);
      put.updateMatrix();
      wicks.setMatrixAt(i, put.matrix);
      const under = Math.max(0.01, mid - tall / 2);
      put.position.set(x, under / 2, 0);
      put.scale.set(w, under, on);
      put.updateMatrix();
      shafts.setMatrixAt(i, put.matrix);
      put.position.set(x, 0.02, 0);
      put.scale.set(wide * 4.6 * on, 1, 3.6 * on);
      put.updateMatrix();
      pools.setMatrixAt(i, put.matrix);
    });
    for (const m of [bodies, wicks, shafts, pools]) m.instanceMatrix.needsUpdate = true;
    tints.needsUpdate = hots.needsUpdate = true;
    lines.forEach((m, i) => {
      const p = grid[i];
      m.visible = p !== undefined && n > 0;
      if (p !== undefined) m.position.y = yOf((p - range.lo) / (range.hi - range.lo || 1));
    });
    last = go(last, lastTo, 5);
    if (reduce || first) tone.value.copy(toneTo);
    else tone.value.lerp(toneTo, 1 - Math.exp(-2.4 * dt));
    const end = W / 2 + BEAM;
    const from = W / 2 - W / Math.max(1, n) / 2;
    beam.visible = haze.visible = spark.visible = n > 0;
    beamM.color.copy(tone.value).lerp(new Color(1, 1, 1), 0.45);
    beam.position.set((from + end) / 2, yOf(last), 0);
    beam.scale.set(end - from, 0.03, 0.03);
    (haze.material as MeshBasicMaterial).color.copy(tone.value);
    (spark.material as MeshBasicMaterial).color.copy(beamM.color);
    haze.position.set((from + end) / 2, yOf(last), 0.02);
    haze.scale.set((end - from) * 1.5, 0.7, 1);
    // A pulse runs down the beam, over and over: this is a price that is still moving.
    const run = reduce ? 1 : (time.value * 0.45) % 1;
    spark.position.set(from + (end - from) * run, yOf(last), 0.04);
    spark.scale.setScalar(0.75 * (1 - run * 0.4));

    pan.step(dt);
    if (!pan.busy && !down) {
      if (Math.abs(yawTo) > ARC * SOFT) yawTo = damp(yawTo, Math.sign(yawTo) * ARC * SOFT, 4, dt);
      if (Math.abs(zoomTo - 1) > ZOOM_ARC * SOFT) zoomTo = damp(zoomTo, 1 + Math.sign(zoomTo - 1) * ZOOM_ARC * SOFT, 4, dt);
    }
    yaw = go(yaw, yawTo, 4);
    zoom = go(zoom, zoomTo, 4);
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    const to = fit(w, h, opts.frame());
    D = go(D, to.D, 3.2);
    cx = go(cx, to.cx, 3.2);
    cy = go(cy, to.cy, 3.2);
    cam.aspect = w / h;
    aim(YAW + yaw + (reduce ? 0 : Math.sin(time.value * 0.11) * 0.03), D * zoom);
    cam.setViewOffset(w, h, -cx, -cy, w, h);
    renderer.render(scene, cam);
    first = false;
    if (!n) return;
    place("now", end, yOf(last), 0);
    for (const p of grid) place(`g:${p}`, W / 2 + BEAM + 0.4, yOf((p - range.lo) / (range.hi - range.lo || 1)), GLASS_Z);
    for (const i of ticks) place(`t:${i}`, bars[i]!.x * W, 0, DEEP / 2 + 0.55);
    const b = hot === null ? undefined : bars[hot];
    if (b) place("hot", b.x * W, yOf(b.h) + 0.15, 0);
  };

  // ---- the loop ---------------------------------------------------------------------------------------------------
  let visible = true;
  const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((en) => (visible = en[en.length - 1]!.isIntersecting)) : null;
  io?.observe(host);
  let then = performance.now();
  let raf = 0;
  const minStep = PH ? 1000 / 30 - 2 : 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    guard.frame(now);
    if (!visible || document.visibilityState === "hidden") {
      then = now;
      return;
    }
    if (now - then < Math.max(minStep, liteStep())) return;
    const dt = Math.min(0.05, Math.max(0, (now - then) / 1000));
    then = now;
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
    focus: (i) => {
      hot = i;
      placed.delete("hot");
    },
    barAt: (x) => {
      let best: number | null = null;
      let near = Infinity;
      for (let i = 0; i < n; i++) {
        const d = Math.abs(project(bars[i]!.x * W, LOW, 0)[0] - x);
        if (d < near) [near, best] = [d, i];
      }
      return near < 60 ? best : null;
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
      for (const m of [bodies, wicks, shafts, pools, ruled]) m.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
