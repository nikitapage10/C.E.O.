import { liteStep } from "@ceo/engine/web/lite.ts";
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Points,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { Plate, plateEye, plateShape, type PlateShape } from "@ceo/engine/web/plate.ts";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";
import type { TapeItem } from "../data/floor.ts";
import { barTicks, chartRange, gridLines, type HallView } from "../data/hall.ts";

/**
 * The Exchange's floor in three.js (#823; the big chart since 2026-12-24; in its own hall since Nikita liked best about
 * the Spire that it is a place). An old trading hall at dusk, a finished picture (`@ceo/engine/web/plate.ts`, modelled in
 * scripts/room-art/exchange.py), empty but for one thing: the chosen market's candlesticks, standing on the marble
 * taller than a person, green where the price rose and rose where it fell. Each is a real stretch of time (an hour on a
 * day), its body running from where the price opened to where it closed and its wick to the high and the low. The last
 * price runs off to the right as a beam of light. The columns, the vault and the floor take the colour of the day's
 * direction, and the face of the balcony runs the markets that aren't on the board.
 *
 * Another market, or another span, doesn't swap the chart: every bar grows, shrinks and turns to its new place, a wave
 * from left to right. The chart takes the part of the hall the page leaves free (`frame`), so nothing is ever behind the
 * words. WASD, a drag or the pointer moves the eye a step to either side. It reports where the page's labels belong.
 * Loaded lazily (Hall.tsx); under reduced motion nothing moves by itself.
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
/** Changes when the hall's pictures do. */
const PICTURES = "1";
/** The most bars there can be, and how far the chart hangs over the floor. */
const MAX = 32;
const LOW = 0.95;
/** The room it may take in the hall, in metres: left to right, and its top. A phone's hall is seen from further back. */
const ROOM = { wide: [-5.6, 8.9, 8.4], tall: [-7.6, 7.6, 9.4] } as const;
/** How deep a bar is, and where the lines of the scale stand behind them. */
const DEEP = 0.5;
const GLASS_Z = -0.9;
/** How far the last price's beam runs on past the newest bar, as a share of the chart. */
const BEAM = 0.085;
/** The balcony's face, where the ticker runs. */
const FACE = { x: 9.7, y: 23.72, z: 7.35, h: 1.02 };
/** How far the eye steps to either side and up, in metres, and how far it moves in (share). */
const STEP = 1.1;
const RISE = 0.4;
const NEAR = 0.3;

const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));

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
      g.fillStyle = "#cdb88f";
      g.fillText(p.m.name, x, mid);
      x += p.nw + 30;
      g.font = `500 92px ${SANS}`;
      g.fillStyle = "#fff1d2";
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
const SHAFT_F = `varying vec3 vTint; varying vec2 vUv; varying float vHot; void main(){ gl_FragColor = vec4(vTint, pow(vUv.y, 1.7) * (.13 + vHot * .2)); }`;
/** Dust hanging in the light. */
const MOTE_V = `attribute float seed; uniform float t, px; varying float vA;
  void main(){ vec3 p = position; p.x += sin(t * .07 + seed * 40.) * .7; p.z += sin(t * .05 + seed * 23.) * .5;
    vec4 mv = viewMatrix * vec4(p, 1.); vA = .25 + .75 * pow(.5 + .5 * sin(t * (.2 + seed * .3) + seed * 60.), 3.);
    gl_PointSize = (.8 + seed * seed * 1.8) * px * (18. / -mv.z); gl_Position = projectionMatrix * mv; }`;
const MOTE_F = `uniform vec3 tone; varying float vA; void main(){ vec2 q = gl_PointCoord - .5; float d = dot(q, q); if (d > .25) discard; gl_FragColor = vec4(mix(vec3(1., .86, .66), tone, .35), vA * (1. - d * 4.) * .5); }`;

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
  renderer.setClearColor(0x07080c, 1);
  renderer.setPixelRatio(sceneDpr()); // 2x on a phone, stepped down while frames run slow (#1070)
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;
  const scene = new Scene();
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
  const glowTex = keep(glowTexture());
  const put = new Object3D();
  const glow = { transparent: true, depthWrite: false, blending: AdditiveBlending } as const;

  // ---- the hall, and the ticker on its balcony ------------------------------------------------------------------------
  const hallOf = (shape: PlateShape) => Plate.load(renderer, { src: "/desk/places/exchange", v: PICTURES, shape, light: true, open: false, pivot: 21 });
  let shape = plateShape(host);
  let plate = await hallOf(shape);
  scene.add(plate.mesh);

  const STRIP = 8192;
  const tapeCv = document.createElement("canvas");
  tapeCv.width = PH ? STRIP / 2 : STRIP;
  tapeCv.height = PH ? 96 : 192;
  const tapeG = tapeCv.getContext("2d")!;
  if (PH) tapeG.scale(0.5, 0.5);
  const tapeTex = keep(new CanvasTexture(tapeCv));
  tapeTex.wrapS = RepeatWrapping;
  tapeTex.anisotropy = 8;
  tapeTex.repeat.set((FACE.x * 2) / FACE.h / (STRIP / 192), 1);
  // Lit letters on the dark bronze, dying out toward the ends of the balcony.
  const band = new Mesh(
    keep(new PlaneGeometry(FACE.x * 2, FACE.h)),
    keep(new ShaderMaterial({ ...glow, depthTest: false, uniforms: { map: { value: tapeTex }, go: { value: 0 }, n: { value: tapeTex.repeat.x } }, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`, fragmentShader: `uniform sampler2D map; uniform float go, n; varying vec2 vUv; void main(){ vec4 c = texture2D(map, vec2(vUv.x * n + go, vUv.y)); float e = smoothstep(0., .07, vUv.x) * smoothstep(0., .07, 1. - vUv.x); gl_FragColor = vec4(c.rgb, c.a * e * .82); }` })),
  );
  band.rotation.x = Math.PI / 2;
  band.position.set(0, FACE.y, FACE.z);
  band.renderOrder = -50;
  scene.add(band);
  let reps = 0;
  const paintTape = () => {
    reps = drawTape(tapeG, STRIP, 192, view.tape, view.status === "failed" ? "Polymarket isn't answering" : view.status === "off" ? "Polymarket isn't connected here" : view.status === "reading" ? "Reading the odds" : "");
    tapeTex.needsUpdate = true;
  };

  // ---- the chart: bodies, wicks and the light under them, once standing and once in the floor ------------------------
  const chart = new Group();
  const mirror = new Group();
  mirror.scale.y = -1;
  // The chart is laid out with y up; the hall is in metres with z up.
  const stand = new Group();
  stand.rotation.x = Math.PI / 2;
  stand.add(chart, mirror);
  scene.add(stand);
  const tints = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  const hots = new InstancedBufferAttribute(new Float32Array(MAX), 1);
  // In the marble a bar is a dim copy of itself, going out with depth.
  const inMarble = (m: ShaderMaterial) => {
    const c = keep(m.clone());
    Object.assign(c, { uniforms: m.uniforms, transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending });
    c.vertexShader = m.vertexShader.replace("void main(){", "varying float vDown; void main(){").replace(/}$/, " vDown = -(modelMatrix * instanceMatrix * vec4(position, 1.)).z; }");
    c.fragmentShader = m.fragmentShader.replace("void main(){", "varying float vDown; void main(){").replace(/}$/, " gl_FragColor.a = .3 * exp(-max(vDown - .9, 0.) * .3); }");
    return c;
  };
  const many = (g: BufferGeometry, m: ShaderMaterial, order: number, into: Group[]) => {
    g.setAttribute("tint", tints);
    g.setAttribute("hot", hots);
    const mesh = new InstancedMesh(keep(g), keep(m), MAX);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    into[0]!.add(mesh);
    if (into[1]) {
      // The same bars again: one set of matrices serves both.
      const twin = new InstancedMesh(g, inMarble(m), MAX);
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
  const pools = many(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new ShaderMaterial({ ...glow, uniforms: { map: { value: glowTex } }, vertexShader: SHAFT_V, fragmentShader: `uniform sampler2D map; varying vec3 vTint; varying vec2 vUv; varying float vHot; void main(){ gl_FragColor = vec4(vTint, texture2D(map, vUv).a * (.2 + vHot * .3)); }` }), 0, [chart]);

  // The scale's glass: a line for every round figure, and the last price as a beam that runs on past the newest bar.
  const lineG = keep(new BoxGeometry(1, 1, 1));
  const lineM = keep(new MeshBasicMaterial({ color: 0x7d8aa6, transparent: true, opacity: 0.3, depthWrite: false }));
  const lines = Array.from({ length: 7 }, () => {
    const m = new Mesh(lineG, lineM);
    chart.add(m);
    return m;
  });
  const beamM = keep(new MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const beam = new Mesh(lineG, beamM);
  const haze = new Mesh(keep(new PlaneGeometry(1, 1)), keep(new MeshBasicMaterial({ ...glow, map: glowTex, opacity: 0.6 })));
  const spark = new Mesh(keep(new PlaneGeometry(1, 1)), keep(new MeshBasicMaterial({ ...glow, map: glowTex, opacity: 0.9 })));
  haze.renderOrder = spark.renderOrder = 4;
  chart.add(beam, haze, spark);

  // ---- dust in the light ------------------------------------------------------------------------------------------------
  const NM = PH ? 90 : 220;
  const mGeo = keep(new BufferGeometry());
  mGeo.setAttribute("position", new BufferAttribute(Float32Array.from({ length: NM * 3 }, (_, i) => (i % 3 === 0 ? -9 + Math.random() * 18 : i % 3 === 1 ? -8 + Math.random() * 18 : 0.4 + Math.random() * 10)), 3));
  mGeo.setAttribute("seed", new BufferAttribute(Float32Array.from({ length: NM }, Math.random), 1));
  const motes = new Points(mGeo, keep(new ShaderMaterial({ ...glow, uniforms: { t: time, px, tone }, vertexShader: MOTE_V, fragmentShader: MOTE_F })));
  motes.frustumCulled = false;
  scene.add(motes);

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
    // Turning a tablet or pulling the window narrow changes the picture.
    const now = plateShape(host);
    if (now === shape) return;
    shape = now;
    void hallOf(now)
      .then((next) => {
        if (gone || shape !== now) return next.dispose();
        plate.mesh.removeFromParent();
        plate.dispose();
        plate = next;
        scene.add(plate.mesh);
        first = true;
      })
      .catch(() => undefined);
  };
  let gone = false;
  let first = true;
  size();
  const guard = dprGuard((d) => {
    renderer.setPixelRatio(d);
    size();
  });
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
  ro?.observe(host);
  const eye = plateEye(host, canvas, { side: STEP, rise: RISE, near: NEAR, reduce });
  let hot: number | null = null;

  /** The part of the hall the chart takes: as much of its room as the page leaves free. */
  const box = { x0: -6, w: 13, h: 6 };
  const tmp = new Vector3();
  const project = (x: number, y: number, z: number): [number, number] => plate.project(tmp.set(x, -z, y), host.clientWidth, host.clientHeight);
  let fitted = "";
  const fit = (w: number, h: number, f: Frame) => {
    const key = [w, h, f.left, f.right, f.top, f.bottom, shape].map(String).join();
    if (key === fitted) return;
    fitted = key;
    const [x0, x1, top] = ROOM[shape];
    aim(w, h, 0, 0, 0);
    const mid = (f.top + h - f.bottom) / 2;
    const l = Math.max(x0, plate.onWall(f.left, mid, w, h, 0)[0]);
    const r = Math.min(x1, plate.onWall(w - f.right, mid, w, h, 0)[0]);
    const t = Math.min(top, plate.onWall(f.left, f.top, w, h, 0)[1], plate.onWall(w - f.right, f.top, w, h, 0)[1]);
    box.x0 = l;
    box.w = Math.max(3, (r - l) / (1 + BEAM));
    box.h = Math.max(2, t - LOW);
  };
  const FOCUS: Record<PlateShape, readonly [number, number]> = { wide: [0.62, 0.6], tall: [0.52, 0.6] };
  const aim = (w: number, h: number, dx: number, dz: number, near: number) => plate.aim(w, h, FOCUS[shape], [shape === "wide" ? 0.64 : 0.5, shape === "wide" ? 0.54 : 0.62], 1 + near, dx, dz);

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
  const yOf = (u: number) => LOW + u * box.h;
  const draw = (dt: number) => {
    // Under reduced motion everything is simply where it belongs.
    const go = (a: number, b: number, k: number) => (reduce || first ? b : damp(a, b, k, dt));
    if (!reduce) time.value += dt;
    if (!reduce && reps) {
      scroll += (dt * 0.55) / ((STRIP / 192) * FACE.h);
      (band.material as ShaderMaterial).uniforms.go!.value = scroll % 1;
    }
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    fit(w, h, opts.frame());
    const { w: W, h: H } = box;
    const x0 = box.x0 + W / 2;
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
      const x = x0 + b.x * W;
      const on = Math.max(0.0001, b.on);
      const top = yOf(Math.max(b.o, b.c));
      const bottom = yOf(Math.min(b.o, b.c));
      const tall = Math.max(0.07, top - bottom);
      const mid = (top + bottom) / 2;
      const broad = wide * on;
      put.rotation.set(0, 0, 0);
      put.position.set(x, mid, 0);
      put.scale.set(broad, tall * on, DEEP * on);
      put.updateMatrix();
      bodies.setMatrixAt(i, put.matrix);
      put.position.set(x, yOf((b.h + b.l) / 2), 0);
      put.scale.set(0.045 * on, Math.max(0.001, (b.h - b.l) * H * on), 0.045 * on);
      put.updateMatrix();
      wicks.setMatrixAt(i, put.matrix);
      const under = Math.max(0.01, mid - tall / 2);
      put.position.set(x, under / 2, 0);
      put.scale.set(broad, under, on);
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
      if (p === undefined) return;
      m.scale.set(W * (1 + BEAM), 0.012, 0.012);
      m.position.set(x0 + (W * BEAM) / 2, yOf((p - range.lo) / (range.hi - range.lo || 1)), GLASS_Z);
    });
    last = go(last, lastTo, 5);
    if (reduce || first) tone.value.copy(toneTo);
    else tone.value.lerp(toneTo, 1 - Math.exp(-2.4 * dt));
    const end = x0 + W / 2 + W * BEAM;
    const from = x0 + W / 2 - W / Math.max(1, n) / 2;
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

    plate.tick(time.value, !reduce);
    plate.tone.copy(tone.value);
    plate.glow = n ? 0.4 + (reduce ? 0 : 0.03 * Math.sin(time.value * 1.3)) : 0;

    const e = eye.step(dt, time.value);
    aim(w, h, e.x, e.z, e.near);
    renderer.render(scene, plate.cam);
    first = false;
    if (!n) return;
    place("now", end, yOf(last), 0);
    for (const p of grid) place(`g:${p}`, end + W * 0.015, yOf((p - range.lo) / (range.hi - range.lo || 1)), GLASS_Z);
    for (const i of ticks) place(`t:${i}`, x0 + bars[i]!.x * W, 0, DEEP / 2 + 0.5);
    const b = hot === null ? undefined : bars[hot];
    if (b) place("hot", x0 + b.x * W, yOf(b.h) + 0.15, 0);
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
  await renderer.compileAsync(scene, plate.cam).catch(() => undefined);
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
        const d = Math.abs(project(box.x0 + box.w * (0.5 + bars[i]!.x), LOW, 0)[0] - x);
        if (d < near) [near, best] = [d, i];
      }
      return near < 60 ? best : null;
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
      eye.dispose();
      gone = true;
      plate.dispose();
      for (const x of disposables) x.dispose();
      for (const m of [bodies, wicks, shafts, pools]) m.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
