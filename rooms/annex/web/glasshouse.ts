import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  DirectionalLight,
  FogExp2,
  Group,
  HalfFloatType,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  Points,
  Raycaster,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SpotLight,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type Object3D,
} from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { comeUndone, glyphMaterial, sigilAtlas, SIGIL_GLYPHS } from "@ceo/engine/sigils/undone.ts";
import { edgeFactor, SOFT, wasdPan } from "@ceo/engine/web/wasdPan.ts";
import { readyFirst } from "@ceo/engine/web/readyFirst.ts";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import { flashAt } from "@ceo/engine/web/home/outside.ts";
import { liteStep } from "@ceo/engine/web/lite.ts";
import { dprGuard, sceneDpr } from "@ceo/engine/web/phone.ts";
import { butterflies, FAIR, falling, fireflies, type Weather } from "./glass/air.ts";
import { angle, BED_R, BEDS, buildHouse, DOOR, glassMaterial, JARS, PLOT, R, UNSEEN, VAULT_R, VAULT_Y } from "./glass/house.ts";
import { chamber, firs, fringe, garden, jarSpot, jobTree, MAX_JARS, motes, seedling, type Fruit, type Green, type Plant } from "./glass/plants.ts";
import { LANTERN_COLOUR } from "../data/jobs.ts";
import { rng } from "./glass/geo.ts";
import { beamFrom, hourAt, skyMesh } from "./glass/sky.ts";

/**
 * The Annex, from inside the Glasshouse (#1375; the dome itself is Nikita's pick, #829). You stand on the wet stone of a
 * crystal conservatory at the hour it is, and the four beds of the carousel are in front of you. Each pop-up is a plant
 * of its own kind grown from its own feed: the Job search a tree with a lantern for every job it found (`jobTree`),
 * Election night a chamber of flowers with one bloom for every race called (`chamber`). A shelved pop-up is a seed in
 * the vault under the glass in the floor; a graduate stands on its own plot out past the door; an idea for a new one is
 * a seedling under a bell jar in the nursery bed. Nothing here is made up: no lantern without a job, no jar without an
 * idea.
 *
 * A tap turns the carousel and brings the view in (`focus`); A/D or a drag look round, W/S lean in, Escape steps back.
 * The first bed holds the first pop-up in the list, and so on; the third is the nursery.
 *
 * Cost: everything planted is a handful of instanced draws. The shadows are drawn again only when something moves. A
 * phone gets fewer leaves and no bloom or reflection; the light version draws a frame only when there is something new
 * to see, and nothing at rest. Lazy loaded with three.js, never in the Desk's first load.
 */

export type BedState = "bed" | "vault" | "plot";
export type { Weather } from "./glass/air.ts";
export type { Fruit } from "./glass/plants.ts";

export interface GlassPopup {
  id: string;
  name: string;
  /** Which plant it is. */
  kind: "tree" | "flowers";
  state: BedState;
  /** Past its run: still in its bed, its lamp low. */
  ended: boolean;
  /** Something in it is followed: its bed's ring turns bright. */
  staked: boolean;
  parts: { colour: string; n: number }[];
  fruits: Fruit[];
}

export interface GlassView {
  popups: GlassPopup[];
  ideas: { id: string; name: string }[];
}

/** What can be looked at: a pop-up, the nursery, a free bed, the vault, or nothing (the whole house). */
export type GlassFocus = { kind: "popup"; id: string } | { kind: "nursery" } | { kind: "vault" } | null;
/** What was touched: a pop-up (and the job hanging there), the nursery (and the idea), a bed with nothing in it, the vault. */
export type GlassHit = { kind: "popup"; id: string; fruit?: string } | { kind: "nursery"; idea?: string } | { kind: "vault" };

export interface GlassOpts {
  phone: boolean;
  /** No motion: views change at once, nothing sways. */
  reduce: boolean;
  /** The light version: no bloom, reflections or shadows, and a new frame only when something changed. */
  lite: boolean;
  view: GlassView;
  /** The hour of the day here, 0 to 24. */
  hour: number;
  /** Where each name goes, in the host's own pixels: a pop-up's id, `nursery`, or `idea:<id>`. */
  onPlace: (id: string, x: number, y: number, on: boolean) => void;
  onPick: (hit: GlassHit) => void;
  /** The pointer is over a job's lantern (or an idea's jar), or off them. */
  onHover: (hit: GlassHit | null, x: number, y: number) => void;
}

export interface Glasshouse {
  set: (view: GlassView) => void;
  focus: (f: GlassFocus) => void;
  /** What the weather is doing outside the glass now (nothing known: a fair sky). */
  weather: (w: Weather | null) => void;
  /** Holds still, drawing nothing, while something lies over it. */
  pause: (on: boolean) => void;
  dispose: () => void;
}

/** The bed the ideas grow in: the third, so the first two go to the pop-ups in order. */
export const NURSERY = 3;
const SWING = 0.62;
const LEAN = 0.2;

const ease = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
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

interface Rig {
  p: GlassPopup;
  bed: number;
  jar: number;
  plant: Plant & { fruits?: (f: Fruit[]) => void; fill?: (p: { colour: string; n: number }[]) => void };
  sig: string;
  /** Where its plant (or its seed) is now, and the move it is in the middle of: 0 to 1, or 1 when settled. */
  at: BedState;
  from: BedState;
  k: number;
  grow: number;
  seed: Group;
}

export async function createGlasshouse(host: HTMLElement, canvas: HTMLCanvasElement, opts: GlassOpts): Promise<Glasshouse> {
  const { phone: PH, reduce, lite } = opts;
  const rich = !PH && !lite;
  const few = PH || lite;
  let view = opts.view;
  const renderer = new WebGLRenderer({ canvas, antialias: !rich, powerPreference: "high-performance" });
  renderer.setPixelRatio(sceneDpr(1.6));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new Scene();
  const cam = new PerspectiveCamera(40, 1, 0.1, 700);
  cam.layers.enable(UNSEEN);
  const bin: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(x: T): T => (bin.push(x), x);
  const px = { value: renderer.getPixelRatio() };

  // ---- the hour, its sky, and the light from it
  const now = hourAt(opts.hour);
  const tall = { value: 1 };
  const outside = { snow: { value: 0 }, murk: { value: 0 }, veil: { value: now.low.clone().lerp(now.mid, 0.35) } };
  const green: Green = { t: { value: 0 }, tall, sun: { value: beamFrom(now) }, beam: { value: now.beam.clone().multiplyScalar(0.25 + now.power * 0.22) } };
  const sky = skyMesh(now);
  keep(sky.geometry);
  keep(sky.material);
  const looks = readyFirst(renderer, scene, () => (renderer.shadowMap.needsUpdate = true));
  {
    // What metal, glass and wet stone see: this sky, and the warm ring of light overhead.
    const env = new Scene();
    env.add(sky);
    const dark = new Mesh(keep(new SphereGeometry(280, 24, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), keep(new MeshBasicMaterial({ color: 0x08080c, side: BackSide })));
    const ring = new Mesh(keep(new SphereGeometry(1, 12, 8)), keep(new MeshBasicMaterial({ color: new Color(0xffd9a0).multiplyScalar(14) })));
    ring.position.set(0, 7, 2);
    const side = new Mesh(ring.geometry, keep(new MeshBasicMaterial({ color: new Color(0xffb870).multiplyScalar(6) })));
    side.position.set(7, 2, 8);
    env.add(dark, ring, side);
    const rt = keep(await looks.bake(env, 0.02, 0.1, 400));
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.34 + 0.2 * (1 - now.stars);
  }
  scene.add(sky);
  scene.fog = new FogExp2(now.low.clone().lerp(now.hill, 0.62), 0.0085);
  const fill = new HemisphereLight(now.fill, 0x1a120a, now.fillPower * 1.5);
  scene.add(fill);
  scene.add(new AmbientLight(0xffe2c0, 0.12));
  const sun = new DirectionalLight(now.beam, now.power);
  sun.position.copy(beamFrom(now)).multiplyScalar(46);
  sun.castShadow = !lite;
  sun.shadow.mapSize.setScalar(PH ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 21, bottom: -21, near: 8, far: 90 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.09;
  scene.add(sun);
  // The ring overhead: one lamp for the bed in front, with its shadow, and a softer one for the rest.
  const lamp = new SpotLight(0xffdcab, 0, 24, 0.44, 0.75, 1.25);
  lamp.position.set(1.4, 11, 8.6);
  lamp.target.position.set(0, 1.6, BED_R);
  lamp.castShadow = rich;
  lamp.shadow.mapSize.setScalar(1024);
  lamp.shadow.bias = -0.003;
  lamp.shadow.normalBias = 0.09;
  scene.add(lamp, lamp.target);
  const wash = new PointLight(0xffd3a0, 0, 26, 1.3);
  wash.position.set(0, 8.4, 0);
  scene.add(wash);
  const porch = new PointLight(0xffb066, 11 * (0.3 + now.lamps * 0.7), 14, 1.5);
  porch.position.set(Math.cos(DOOR) * (R - 1.2), 3.1, Math.sin(DOOR) * (R - 1.2));
  scene.add(porch);

  // ---- the house and the garden
  const house = buildHouse(scene, keep, { few, mirror: rich ? 768 : 0, beam: green.beam, lamps: now.lamps, out: outside, light: now.low.clone().lerp(now.beam, 0.3), t: green.t });
  await yieldNow();
  const front = Math.PI / 2;
  scene.add(garden(keep, green, R, few, (a) => angle(a, DOOR) < 0.17 || angle(a, front) < 0.66, house.ribs));
  const forest = firs(keep, few, outside, (a) => angle(a, DOOR) < 0.3);
  forest.layers.set(UNSEEN);
  scene.add(forest);
  house.beds.forEach((b, i) => b.soil.add(fringe(keep, green, i + 1, few)));
  await yieldNow();

  // Light coming down through the glass, on the slant.
  const shaftMat = keep(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: BackSide,
      blending: AdditiveBlending,
      uniforms: { c: { value: now.beam }, k: { value: 0.028 + 0.012 * (1 - now.stars) }, t: green.t },
      vertexShader: `varying vec2 vU; varying vec3 vN, vV; void main(){ vU = uv; vec4 w = modelMatrix * vec4(position, 1.); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 c; uniform float k, t; varying vec2 vU; varying vec3 vN, vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float s = .75 + .25 * sin(vU.x * 40. + t * .2); gl_FragColor = vec4(c, k * e * s * smoothstep(0., .35, vU.y) * smoothstep(1., .7, vU.y)); }`,
    }),
  );
  if (!lite) {
    const dir = beamFrom(now);
    const r = rng(3);
    for (let k = 0; k < 6; k++) {
      const m = new Mesh(keep(new ConeGeometry(1.3 + r() * 1.1, 17, 22, 1, true)), shaftMat);
      const foot = new Vector3(-7 + k * 2.7 + r(), 0, -4 + r() * 7);
      m.position.copy(foot).addScaledVector(dir, 8);
      m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir);
      m.renderOrder = 9;
      scene.add(m);
    }
  }

  // ---- what floats: pollen, and the gold sigils Ilyr is written in
  const pollen = motes(keep, px, few ? 110 : 320, R);
  scene.add(pollen.points);
  // Butterflies while it is light, fireflies once it isn't, and past the glass whatever is falling outside.
  const dayness = clamp(1.25 - now.lamps * 1.25);
  if (dayness > 0.12 && !lite) scene.add(butterflies(keep, green.t, PH ? 7 : 18, dayness));
  if (now.lamps > 0.6) scene.add(fireflies(keep, green.t, px, few ? 34 : 90, R, clamp((now.lamps - 0.55) * 2.6)));
  const fall = falling(keep, green.t, px, R, few);
  scene.add(fall.root);
  let storm = false, filled = fill.intensity;
  const setWeather = (w: Weather) => {
    const u = sky.material.uniforms;
    const dim = (1 - 0.62 * Math.pow(w.cloud, 2.2)) * (1 - w.gloom);
    storm = w.storm;
    u.gloom!.value = w.gloom;
    filled = now.fillPower * 1.5 * (1 - 0.45 * w.gloom);
    u.cover!.value = w.cloud;
    u.lying!.value = outside.snow.value = w.lying;
    u.murk!.value = outside.murk.value = clamp(Math.max(w.fog, w.rain * 0.6, w.snow * 0.75));
    sun.intensity = now.power * dim;
    green.beam.value.copy(now.beam).multiplyScalar((0.25 + now.power * 0.22) * (0.35 + 0.65 * dim));
    fall.set(w, now.low.clone().lerp(new Color(1, 1, 1), 0.35 + 0.4 * dayness));
  };
  setWeather(FAIR);
  const atlas = keep(await sigilAtlas());
  const NG = PH ? 40 : 110;
  const gp = new Float32Array(NG * 3);
  const ga = new Float32Array(NG);
  const glyphs = Array.from({ length: NG }, (_, i) => ({ a: Math.random() * 6.28, r: 1.6 + Math.random() * 5.5, y: Math.random() * 7, v: 0.1 + Math.random() * 0.16, w: 0.03 + Math.random() * 0.05, i }));
  const gGeo = keep(new BufferGeometry());
  gGeo.setAttribute("position", new BufferAttribute(gp, 3));
  gGeo.setAttribute("alpha", new BufferAttribute(ga, 1));
  gGeo.setAttribute("tint", new BufferAttribute(new Float32Array(Array.from({ length: NG }, () => [0.91, 0.78, 0.48]).flat()), 3));
  gGeo.setAttribute("glyph", new BufferAttribute(new Float32Array(Array.from({ length: NG }, () => Math.floor(Math.random() * SIGIL_GLYPHS.length))), 1));
  gGeo.setAttribute("sz", new BufferAttribute(new Float32Array(Array.from({ length: NG }, () => 0.45 + Math.random() * 0.4)), 1));
  const glyphPts = new Points(gGeo, keep(glyphMaterial(atlas, px)));
  glyphPts.frustumCulled = false;
  scene.add(glyphPts);
  let stepUndone: ((t: number, r: WebGLRenderer) => void) | null = null;
  if (!lite) {
    const r = rng(41);
    const ND = PH ? 160 : 480;
    const dust = new Float32Array(ND * 3);
    for (let i = 0; i < ND; i++) {
      const s = Math.floor(r() * (house.wire.length / 6)) * 6;
      dust.set([house.wire[s]!, house.wire[s + 1]!, house.wire[s + 2]!], i * 3);
    }
    const undone = comeUndone({ wire: house.wire, dust, atlas, px, peel: PH ? 60 : 200, keep, veil: false, shape: [0.8, 1.36] });
    undone.addTo(scene);
    stepUndone = undone.step;
  }

  // ---- the plants
  const jarGlass = keep(glassMaterial(0xdce8ff, 0.5, 0.045));
  const seedShape = keep(new SphereGeometry(0.1, 16, 12));
  const makeSeed = (colour: string): Group => {
    const g = new Group();
    const core = new Mesh(seedShape, keep(new MeshStandardMaterial({ color: 0x2a1c0c, emissive: new Color(colour), emissiveIntensity: 2.2, roughness: 0.4 })));
    core.scale.set(0.8, 1.25, 0.8);
    g.add(core);
    scene.add(g);
    return g;
  };
  const rigs = new Map<string, Rig>();
  const spotOf = (rig: Rig, at: BedState): Object3D => (at === "plot" ? house.plot : at === "vault" ? scene : house.beds[rig.bed]!.soil);
  const seat = (rig: Rig, at: BedState = rig.at) => {
    const to = spotOf(rig, at);
    if (rig.plant.root.parent !== to) to.add(rig.plant.root);
    if (at === "vault") rig.plant.root.position.copy(house.jarAt[rig.jar]!).setY(VAULT_Y + 0.03);
    else rig.plant.root.position.set(0, at === "plot" ? 0.36 : 0, 0);
    rig.plant.root.rotation.set(0, 0, 0);
  };
  /** How large it stands where it is: whole in a bed, small enough for its jar on the Shelf. */
  const sizeAt = (rig: Rig) => (rig.plant.root.parent === scene ? (rig.p.kind === "tree" ? 0.1 : 0.165) : rig.plant.root.parent === house.plot ? 1.05 : 1);
  const colourOf = (p: GlassPopup) => (p.kind === "tree" ? LANTERN_COLOUR.new : (p.parts[0]?.colour ?? "#9db4ff"));
  let stir = 0;
  const wake = (s = 0.6) => {
    stir = Math.max(stir, s);
  };
  let shadows = true;
  const apply = (first: boolean) => {
    view.popups.forEach((p, i) => {
      let rig = rigs.get(p.id);
      if (!rig) {
        const plant: Rig["plant"] = p.kind === "tree" ? jobTree(keep, green, few) : chamber(keep, few);
        rig = { p, bed: i, jar: (7 - i + JARS) % JARS, plant, sig: "", at: p.state, from: p.state, k: 1, grow: first && !reduce && p.state !== "vault" ? 0.6 : 1, seed: makeSeed(colourOf(p)) };
        rigs.set(p.id, rig);
        seat(rig);
      }
      rig.p = p;
      const sig = JSON.stringify([p.fruits, p.parts]);
      if (sig !== rig.sig) {
        rig.sig = sig;
        rig.plant.fruits?.(p.fruits);
        rig.plant.fill?.(p.parts);
      }
      if (p.state !== rig.at) {
        rig.from = rig.at;
        rig.at = p.state;
        rig.k = reduce ? 1 : 0;
        if (reduce) {
          rig.grow = 1;
          seat(rig);
        }
      }
      house.jarLight(rig.jar, p.state === "vault" ? 1 : 0, colourOf(p));
    });
    // The ideas, a jar each.
    const shown = view.ideas.slice(0, MAX_JARS);
    for (const [id, j] of jars)
      if (!shown.some((x) => x.id === id)) {
        j.g.removeFromParent();
        jars.delete(id);
      }
    shown.forEach((x, i) => {
      let j = jars.get(x.id);
      if (!j) {
        let seed = 7;
        for (const ch of x.id) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
        j = { g: seedling(keep, green, seed, jarGlass), grow: first || reduce ? 1 : 0 };
        j.g.traverse((o) => (o.userData.idea = x.id));
        house.beds[NURSERY]!.soil.add(j.g);
        jars.set(x.id, j);
      }
      j.g.position.copy(jarSpot(i));
      j.g.scale.setScalar(Math.max(0.001, j.grow) * 1.05);
    });
    shadows = true;
    wake(5);
  };
  const jars = new Map<string, { g: Group; grow: number }>();
  apply(true);

  // ---- where the viewer stands
  interface Stand {
    pos: Vector3;
    look: Vector3;
    fov: number;
    /** How far the picture is moved aside for the card (shares of the frame). */
    dx: number;
    dy: number;
  }
  const phone = () => host.clientWidth < 760;
  const standFor = (f: GlassFocus): Stand => {
    const ph = phone();
    const tall = clamp((host.clientHeight / Math.max(1, host.clientWidth) - 1) / 1.1);
    if (f?.kind === "vault") return ph ? { pos: new Vector3(0.5, 4.2, 11.3), look: new Vector3(0.5, -0.8, 7.5), fov: 44, dx: 0, dy: 0.19 } : { pos: new Vector3(1.4, 3.7, 11.1), look: new Vector3(0.7, -0.18, 7), fov: 42, dx: 0.14, dy: 0 };
    if (f) {
      const flowers = f.kind === "popup" ? rigs.get(f.id)?.p.kind !== "tree" : true;
      if (f.kind === "popup" && rigs.get(f.id)?.p.state === "plot") return { pos: new Vector3(Math.cos(DOOR) * 13.5 + 0.4, 3.1, Math.sin(DOOR) * 13.5), look: PLOT.clone().setY(2.4), fov: ph ? 58 : 40, dx: ph ? 0 : 0.13, dy: ph ? 0.18 : 0 };
      if (flowers) return ph ? { pos: new Vector3(0, 4.1, BED_R + 7), look: new Vector3(0, 1.5, BED_R), fov: 42 + tall * 8, dx: 0, dy: 0.245 } : { pos: new Vector3(0.7, 3.5, BED_R + 6), look: new Vector3(0, 1.85, BED_R), fov: 38, dx: 0.14, dy: 0 };
      return ph ? { pos: new Vector3(0.4, 4.2, BED_R + 10.4), look: new Vector3(0, 3.6, BED_R), fov: 42 + tall * 10, dx: 0, dy: 0.19 } : { pos: new Vector3(0.9, 4, BED_R + 9.9), look: new Vector3(0, 3.95, BED_R), fov: 39, dx: 0.14, dy: 0 };
    }
    return ph ? { pos: new Vector3(0, 5.2, 17.2), look: new Vector3(0, 3.7, 0), fov: 46 + tall * 14, dx: 0, dy: 0.02 } : { pos: new Vector3(0, 4.7, 17.4), look: new Vector3(0, 3.55, 0), fov: 40, dx: 0, dy: 0.015 };
  };
  let focus: GlassFocus = null;
  let stand = standFor(null);
  const eye = { pos: stand.pos.clone(), look: stand.look.clone(), fov: stand.fov, dx: stand.dx, dy: stand.dy };
  if (!reduce) {
    // Come in from a step back and above, as the room opens.
    eye.pos.add(new Vector3(-1.2, 1.5, 0.6));
    eye.look.y += 1.2;
  }
  // The first pop-up still running faces the viewer.
  const firstBed = () => [...rigs.values()].find((r) => r.p.state === "bed")?.bed ?? 0;
  const face = (bed: number) => -(bed / BEDS) * Math.PI * 2;
  let turnTo = face(firstBed());
  let turned = turnTo;

  // ---- sizing and the last touches on the picture
  let composer: EffectComposer | null = null;
  let glow: UnrealBloomPass | null = null;
  if (rich) {
    const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, cam));
    const bloom = new UnrealBloomPass(new Vector2(4, 4), 0.3, 0.5, 1.0);
    composer.addPass(bloom);
    glow = bloom;
    composer.addPass(new OutputPass());
    const c = composer;
    keep({ dispose: () => (bloom.dispose(), rt.dispose(), c.dispose()) });
  }
  /** Whether the glow's own programs are ready; the picture comes first. */
  const glows = () => !composer || !glow || looks.glow(() => glow!.render(renderer, composer!.writeBuffer, composer!.readBuffer, 0, false));
  const size = () => {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h, false);
    composer?.setPixelRatio(renderer.getPixelRatio());
    composer?.setSize(w, h);
    cam.aspect = w / h;
    px.value = renderer.getPixelRatio();
    tall.value = h * px.value;
    stand = standFor(focus);
    wake();
  };
  size();
  Object.assign(eye, { fov: stand.fov, dx: stand.dx, dy: stand.dy });
  const guard = dprGuard(
    (d) => {
      renderer.setPixelRatio(d);
      size();
    },
    1.6,
    2,
    true,
  );
  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(size) : null;
  ro?.observe(host);

  // ---- the pointer and the keys
  let yaw = 0;
  let yawTo = 0;
  let lean = 0;
  let leanTo = 0;
  const drift = new Vector2();
  const driftTo = new Vector2();
  const pan = wasdPan({
    el: host,
    reduce,
    bounds: () => ({ kind: "disc", cx: 0, cz: 0, r: 1 }),
    origin: () => [0, 0],
    forward: () => [-Math.sin(yaw), -Math.cos(yaw)],
    orbit: {
      turn: (r) => (yawTo = swing(yawTo, r, SWING)),
      zoom: (a) => (leanTo = swing(leanTo, a * 0.4, LEAN)),
      home: () => {
        yawTo = 0;
        leanTo = 0;
      },
    },
  });
  const ray = new Raycaster();
  ray.params.Points = { threshold: 0 };
  const ptr = new Vector2();
  const aim = (cx: number, cy: number) => {
    const b = canvas.getBoundingClientRect();
    ptr.set(((cx - b.left) / b.width) * 2 - 1, -((cy - b.top) / b.height) * 2 + 1);
    ray.setFromCamera(ptr, cam);
  };
  const v1 = new Vector3();
  const v2 = new Vector3();
  /** The lantern nearest the pointer, within a finger's reach on the screen. */
  const fruitAt = (cx: number, cy: number, reach: number): { rig: Rig; id: string } | null => {
    const b = canvas.getBoundingClientRect();
    let best: { rig: Rig; id: string } | null = null;
    let d0 = reach;
    for (const rig of rigs.values()) {
      if (rig.p.state === "vault" || rig.k < 1 || !rig.plant.touch) continue;
      rig.plant.root.updateWorldMatrix(true, false);
      for (const id of rig.plant.touch.ids) {
        rig.plant.root.localToWorld(v1.copy(rig.plant.at(id)!)).project(cam);
        const d = Math.hypot(((v1.x + 1) / 2) * b.width + b.left - cx, ((1 - v1.y) / 2) * b.height + b.top - cy);
        if (d < d0) {
          d0 = d;
          best = { rig, id };
        }
      }
    }
    return best;
  };
  const hitAt = (cx: number, cy: number, touch: boolean): GlassHit | null => {
    const f = fruitAt(cx, cy, touch ? 22 : 15);
    if (f) return { kind: "popup", id: f.rig.p.id, fruit: f.id };
    aim(cx, cy);
    const idea = ray.intersectObjects([...jars.values()].map((j) => j.g), true)[0]?.object.userData.idea as string | undefined;
    if (idea) return { kind: "nursery", idea };
    const beds = ray.intersectObjects(house.beds.map((b) => b.touch), false)[0];
    // A tree is touched by its crown too, not only by its pot.
    for (const rig of rigs.values()) {
      if (rig.p.state === "vault" || rig.k < 1) continue;
      rig.plant.root.getWorldPosition(v1);
      const top = rig.plant.top * rig.plant.root.scale.y;
      v2.copy(v1).setY(v1.y + top * (rig.p.kind === "tree" ? 0.68 : 0.5));
      if (ray.ray.distanceToPoint(v2) < (rig.p.kind === "tree" ? top * 0.34 : 1.2)) return { kind: "popup", id: rig.p.id };
    }
    if (beds) {
      const i = house.beds.findIndex((b) => b.touch === beds.object);
      const rig = [...rigs.values()].find((r) => r.bed === i && r.p.state === "bed");
      return rig ? { kind: "popup", id: rig.p.id } : { kind: "nursery" };
    }
    const g = -ray.ray.origin.y / ray.ray.direction.y;
    if (g > 0) {
      ray.ray.at(g, v1);
      if (Math.abs(Math.hypot(v1.x, v1.z) - VAULT_R) < 0.95) return { kind: "vault" };
    }
    return null;
  };
  let down: { x: number; y: number } | null = null;
  let lastX = 0;
  let hot: string | null = null;
  const onMove = (e: PointerEvent) => {
    const b = canvas.getBoundingClientRect();
    if (e.pointerType === "mouse" && !reduce) driftTo.set(((e.clientX - b.left) / b.width) * 2 - 1, ((e.clientY - b.top) / b.height) * 2 - 1);
    if (down) {
      yawTo = swing(yawTo, -(e.clientX - lastX) * 0.0035, SWING);
      lastX = e.clientX;
      wake();
      return;
    }
    if (e.pointerType !== "mouse") return;
    const hit = hitAt(e.clientX, e.clientY, false);
    canvas.style.cursor = hit ? "pointer" : "grab";
    const what = hit?.kind === "popup" && hit.fruit ? hit.fruit : hit?.kind === "nursery" && hit.idea ? hit.idea : null;
    for (const rig of rigs.values()) rig.plant.hover(hit?.kind === "popup" && hit.id === rig.p.id ? (hit.fruit ?? null) : null);
    if (what !== hot) wake();
    hot = what;
    opts.onHover(what ? hit : null, e.clientX - b.left, e.clientY - b.top);
  };
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY };
    lastX = e.clientX;
  };
  const onUp = (e: PointerEvent) => {
    const d = down;
    down = null;
    if (!d || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 7) return;
    const hit = hitAt(e.clientX, e.clientY, e.pointerType !== "mouse");
    if (hit) opts.onPick(hit);
  };
  const onLeave = () => {
    down = null;
    hot = null;
    driftTo.set(0, 0);
    for (const rig of rigs.values()) rig.plant.hover(null);
    opts.onHover(null, 0, 0);
    wake();
  };
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("pointercancel", onLeave);

  // ---- names
  const placed = new Map<string, string>();
  const report = (id: string, p: Vector3 | null) => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    let x = 0;
    let y = 0;
    let on = false;
    if (p) {
      v2.copy(p).project(cam);
      x = ((v2.x + 1) / 2) * w;
      y = ((1 - v2.y) / 2) * h;
      on = v2.z < 1 && x > 0 && x < w && y > 0 && y < h;
    }
    const key = `${Math.round(x)}|${Math.round(y)}|${on}`;
    if (placed.get(id) === key) return;
    placed.set(id, key);
    opts.onPlace(id, x, y, on);
  };

  // ---- a frame
  let T = 0;
  const jarPos = (rig: Rig) => house.jarAt[rig.jar]!;
  const mouth = (rig: Rig, at: BedState, out: Vector3) => (at === "vault" ? out.copy(jarPos(rig)).setY(VAULT_Y + 0.24) : spotOf(rig, at).getWorldPosition(out).setY(at === "plot" ? 0.7 : 1.5));
  const path = new CatmullRomCurve3([new Vector3(), new Vector3(), new Vector3()]);
  const stepRig = (rig: Rig, dt: number) => {
    rig.seed.visible = false;
    if (rig.k < 1) {
      rig.k = Math.min(1, rig.k + dt / 3.6);
      const k = rig.k;
      // It draws back into a seed where it stands, the seed crosses the house, and it grows again where it lands.
      if (k < 0.5) seat(rig, rig.from);
      else seat(rig);
      rig.grow = k < 0.5 ? 1 - ease(clamp(k / 0.3)) : ease(clamp((k - 0.68) / 0.32));
      rig.seed.visible = k > 0.2 && k < 0.76;
      mouth(rig, rig.from, path.points[0]!);
      mouth(rig, rig.at, path.points[2]!);
      path.points[1]!.lerpVectors(path.points[0]!, path.points[2]!, 0.5).setY(4.2);
      rig.seed.position.copy(path.getPoint(ease(clamp((k - 0.26) / 0.44))));
      rig.seed.scale.setScalar(1.6);
      rig.seed.rotation.y = T * 2;
      shadows = true;
      wake(0.4);
    } else if (rig.grow < 0.998) {
      rig.grow = reduce ? 1 : damp(rig.grow, 1, 2.2, dt);
      shadows = true;
      wake(0.3);
    }
    rig.plant.root.visible = rig.grow > 0.01;
    rig.plant.root.scale.setScalar(Math.max(0.001, rig.grow) * sizeAt(rig));
    if (rig.plant.root.visible) rig.plant.step(reduce ? 0 : T, dt);
  };
  const LIT = new Color();
  const draw = (dt: number) => {
    if (!reduce) T += dt;
    green.t.value = T;
    sky.material.uniforms.t!.value = T;
    pollen.mat.uniforms.t!.value = T;
    // Lightning out past the glass, and its light in the leaves: soft, and never where motion isn't wanted.
    const flash = storm && !reduce ? flashAt(Date.now() / 1000) : 0;
    sky.material.uniforms.flash!.value = flash;
    fill.intensity = filled + flash * 1.3;
    stepUndone?.(T, renderer);
    // The carousel brings the chosen bed round to the front, the short way.
    const go = Math.atan2(Math.sin(turnTo - turned), Math.cos(turnTo - turned));
    if (Math.abs(go) > 0.0005) {
      turned = reduce ? turnTo : turned + go * (1 - Math.exp(-dt * 2.1));
      shadows = true;
      wake(0.3);
    }
    house.car.rotation.y = turned;
    for (const rig of rigs.values()) stepRig(rig, dt);
    for (const j of jars.values())
      if (j.grow < 1) {
        j.grow = Math.min(1, j.grow + dt / 0.9);
        j.g.scale.setScalar(Math.max(0.001, ease(j.grow)) * 1.05);
        wake(0.3);
      }
    // Lamps: brighter over whatever is in front.
    const lamps = 0.45 + 0.55 * now.lamps;
    const key = focus?.kind === "vault" ? 0.35 : 1;
    const fast = reduce ? 1 : 1 - Math.exp(-dt * 3);
    lamp.intensity += (74 * lamps * key - lamp.intensity) * fast;
    wash.intensity += (42 * lamps * key - wash.intensity) * fast;
    house.crownLight.color.setRGB(1, 0.84, 0.6).multiplyScalar(0.9 + 1.0 * lamps);
    house.vault.intensity += ((focus?.kind === "vault" ? 11 : 9) - house.vault.intensity) * fast;
    house.vault.position.set(0.5, VAULT_Y + 0.55, VAULT_R - 0.75);
    house.beds.forEach((b, i) => {
      const rig = [...rigs.values()].find((x) => x.bed === i && x.p.state === "bed");
      const on = rig ? (rig.p.ended ? 0.5 : 1) : i === NURSERY && jars.size ? 0.8 : 0.22;
      b.rim.color.copy(LIT.set(rig?.p.staked ? 0xffe066 : 0xffb65c).multiplyScalar(0.25 + on * 1.5));
    });
    // Sigils rising off the beds and fading.
    glyphs.forEach((g) => {
      if (!reduce) {
        g.y += g.v * dt;
        g.a += g.w * dt;
      }
      if (g.y > 7.5) g.y = 0.4;
      gp.set([Math.cos(g.a) * g.r, g.y, Math.sin(g.a) * g.r], g.i * 3);
      ga[g.i] = 0.42 * clamp(g.y * 0.8) * clamp((7.5 - g.y) * 0.6);
    });
    gGeo.attributes.position!.needsUpdate = gGeo.attributes.alpha!.needsUpdate = true;

    // The viewer.
    pan.step(dt);
    if (!pan.busy && !down) {
      if (Math.abs(yawTo) > SWING * SOFT) yawTo = damp(yawTo, Math.sign(yawTo) * SWING * SOFT, 4, dt);
      if (Math.abs(leanTo) > LEAN * SOFT) leanTo = damp(leanTo, Math.sign(leanTo) * LEAN * SOFT, 4, dt);
    }
    const q = reduce ? 1 : 1 - Math.exp(-dt * 2.3);
    const q2 = reduce ? 1 : 1 - Math.exp(-dt * 4.5);
    const away = eye.pos.distanceTo(stand.pos) + eye.look.distanceTo(stand.look) + Math.abs(yaw - yawTo) + Math.abs(lean - leanTo) + Math.abs(eye.dx - stand.dx) + Math.abs(eye.dy - stand.dy);
    if (away > 0.004 || pan.busy) wake(0.25);
    eye.pos.lerp(stand.pos, q);
    eye.look.lerp(stand.look, q);
    eye.fov += (stand.fov - eye.fov) * q;
    eye.dx += (stand.dx - eye.dx) * q;
    eye.dy += (stand.dy - eye.dy) * q;
    yaw += (yawTo - yaw) * q2;
    lean += (leanTo - lean) * q2;
    drift.lerp(driftTo, reduce ? 1 : 1 - Math.exp(-dt * 1.6));
    const sway = reduce ? 0 : Math.sin(T * 0.11) * 0.018;
    v1.copy(eye.pos).sub(eye.look);
    const a = yaw + sway - drift.x * 0.035;
    const cs = Math.cos(a);
    const sn = Math.sin(a);
    cam.position.set(eye.look.x + (v1.x * cs + v1.z * sn) * (1 - lean), eye.look.y + v1.y * (1 - lean) - drift.y * 0.16 + (reduce ? 0 : Math.sin(T * 0.17) * 0.05), eye.look.z + (v1.z * cs - v1.x * sn) * (1 - lean));
    cam.position.y = Math.max(0.5, cam.position.y);
    cam.lookAt(eye.look);
    const w = host.clientWidth;
    const h = host.clientHeight;
    cam.fov = eye.fov;
    cam.setViewOffset(w, h, eye.dx * w, eye.dy * h, w, h);
    cam.updateProjectionMatrix();
    sky.position.copy(cam.position);
    if (shadows && !lite) {
      renderer.shadowMap.needsUpdate = true;
      shadows = false;
    }
    if (composer) {
      if (glow && !glow.enabled) glow.enabled = glows();
      composer.render(dt);
    }
    else renderer.render(scene, cam);

    for (const rig of rigs.values()) {
      if (rig.k < 1) report(rig.p.id, null);
      else if (rig.at === "vault") report(rig.p.id, v1.copy(jarPos(rig)).setY(focus?.kind === "vault" ? VAULT_Y + 1.1 : 0.1));
      else report(rig.p.id, rig.plant.root.getWorldPosition(v1).setY(v1.y + rig.plant.top + (rig.p.kind === "tree" ? -0.45 : 0.15)));
    }
    report("nursery", house.beds[NURSERY]!.soil.getWorldPosition(v1).setY(v1.y + 1.35));
    for (const [id, j] of jars) report(`idea:${id}`, j.g.getWorldPosition(v1).setY(v1.y + 0.95));
  };

  // ---- the loop
  // A computer that can't keep up for its first few seconds gives up the glow, the wet floor and the finer pixels in
  // one step, for as long as the room is open; everything still grows and moves.
  let late = 0;
  let plain = !rich;
  const shed = (ms: number) => {
    // Frames are late while the programs are still being built, on any computer; the plain picture needs new ones for all of it.
    if (looks.busy) late = 0;
    if (plain || looks.busy) return;
    late = ms > 55 ? late + Math.min(ms, 1000) : 0;
    if (late < 2500) return;
    plain = true;
    composer = null;
    if (house.mirror) house.mirror.visible = false;
    renderer.setPixelRatio(1);
    size();
  };
  let visible = true;
  let held = false;
  const io = typeof IntersectionObserver === "function" ? new IntersectionObserver((en) => (visible = en[en.length - 1]!.isIntersecting)) : null;
  io?.observe(host);
  let last = performance.now();
  let raf = 0;
  const step = PH ? 1000 / 30 - 2 : 0;
  const frame = (t: number) => {
    raf = requestAnimationFrame(frame);
    if (!visible || held || document.visibilityState === "hidden") {
      last = t;
      return;
    }
    // Still version: nothing new to see, nothing drawn.
    if (reduce && stir <= 0) {
      last = t;
      return;
    }
    if (!reduce) guard.frame(t);
    if (last) shed(t - last);
    if (t - last < Math.max(step, reduce ? Math.min(liteStep(true), 60) : 0)) return;
    const dt = Math.min(0.05, Math.max(0, (t - last) / 1000));
    last = t;
    stir -= dt;
    draw(dt);
  };
  await yieldNow();
  if (composer && glow) {
    (glow as UnrealBloomPass).enabled = false;
    glows();
  }
  await looks.first(cam, 4000, composer ? () => composer?.render(0) : undefined);
  draw(0);
  raf = requestAnimationFrame(frame);

  return {
    set: (next) => {
      view = next;
      apply(false);
    },
    focus: (f) => {
      focus = f;
      yawTo = 0;
      leanTo = 0;
      if (f?.kind === "popup") {
        const rig = rigs.get(f.id);
        if (rig && rig.p.state === "bed") turnTo = face(rig.bed);
      } else if (f?.kind === "nursery") turnTo = face(NURSERY);
      else if (!f) turnTo = face(firstBed());
      stand = standFor(f);
      wake(1);
    },
    weather: (w) => {
      setWeather(w ?? FAIR);
      wake(0.3);
    },
    pause: (on) => {
      held = on;
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      io?.disconnect();
      pan.dispose();
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("pointercancel", onLeave);
      for (const d of bin) d.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
