import * as THREE from "three";
import { readyFirst } from "@ceo/engine/web/readyFirst.ts";
import { flashAt, type SkyLook } from "@ceo/engine/web/home/outside.ts";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { asksStill, isLite, LITE_STEP, liteStep } from "@ceo/engine/web/lite.ts";
import { sceneDpr } from "@ceo/engine/web/phone.ts";
import { wasdPan } from "@ceo/engine/web/wasdPan.ts";
import { AIR, AIRY, along, armMaker, at, BELT, cartMaker, DEEP, droneMaker, finish, free, glow, hall, LEN, light, OUT, painted, scanner, SHELF, shelf, studio, type Drone, type Shared } from "./hall.ts";
import { modelMaker, NANITES, parts, type Art, type Model } from "./models.ts";

/**
 * The Foundry's jobs in the factory hall (#1372). Each job rides the belt from station to station: nanites in the air
 * while it is only asked for, a hologram while it is designed, then the thing itself, solid exactly as far up as its
 * steps are really done, with robot arms at it while it is built and the scanner over it while it is checked. When it
 * ships it lifts off the belt onto the shelf. Its usage pours in from the wall of computers. Everything shown is what
 * the page hands in (`set`); nothing here makes a number up. Plain three.js, no React; the page owns every word.
 */

/** Asked, Designing, Building, Checking, Live. */
export type Station = 0 | 1 | 2 | 3 | 4;
export interface SceneJob {
  id: string;
  art: Art;
  color: string;
  stage: Station;
  /** How much of it is done, 0 to 1. */
  progress: number;
  /** Someone is on it right now. */
  on: boolean;
  /** It waits for Nikita. */
  needs: boolean;
  /** Usage at list price in dollars; 0 when not known. */
  usd: number;
  fable: boolean;
  /** Orders the jobs at a station, newest first. */
  at: number;
}
export interface Insets { l: number; r: number; t: number; b: number }
export interface View { station: Station | null; open: string | null }
export interface Hooks {
  onPick(id: string | null): void;
  onHover(id: string | null): void;
  /** After each frame, for the names over the jobs. */
  onFrame(): void;
}
/** Where a job's name goes, in the canvas's own pixels; null when it is out of view. */
export interface Anchor { x: number; y: number; under: boolean }

/** Cubbies on the shelf. */
export const SHELF_ROOM = 9;
const STREAMS = 16;
/** Between frames in the light version while someone is on a job: about fifteen a second. */
const GOING_MS = 66;
/** How much line a carrier lets out to take hold. */
const LINE = 1.1;
const GOLD = new THREE.Color("#ffb04d").multiplyScalar(3), VIOLET = new THREE.Color("#a77dff").multiplyScalar(3.4);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** One job's own materials: solid up to `cut`, and drawn in light above it. */
function skins(c: string, U: Shared, gate: { at: { value: THREE.Vector3 }; way: { value: THREE.Vector3 } }) {
  const u = { cut: { value: 0 }, time: U.time, px: U.px, col: { value: new THREE.Color(c) }, ghost: { value: 1 }, sand: { value: 0 } };
  const patch = <M extends THREE.Material>(m: M, own: boolean): M => {
    m.onBeforeCompile = (s) => {
      if (own) finish(s);
      Object.assign(s.uniforms, { cut: u.cut, gateAt: gate.at, gateWay: gate.way });
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec4 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt=vec4((modelMatrix*vec4(position,1.)).xyz,position.y);");
      s.fragmentShader = s.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec4 vAt;uniform float cut;uniform vec3 gateAt,gateWay;")
        .replace("#include <clipping_planes_fragment>", "if(vAt.w>cut)discard;")
        .replace("#include <opaque_fragment>", "outgoingLight+=vec3(3.2,1.25,.34)*smoothstep(.07,0.,cut-vAt.w)*step(cut,50.);float gd=dot(vAt.xyz-gateAt,gateWay);if(distance(vAt.xyz,gateAt)<3.2)outgoingLight+=vec3(.25,1.7,1.25)*(smoothstep(.045,0.,abs(gd))*1.5+smoothstep(.55,0.,abs(gd))*.10);\n#include <opaque_fragment>");
    };
    m.customProgramCacheKey = () => (own ? "foundry-solid" : "foundry-lit");
    return m;
  };
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = (s) => {
    s.uniforms.cut = u.cut;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvY=position.y;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vY;uniform float cut;").replace("#include <clipping_planes_fragment>", "if(vY>cut)discard;");
  };
  const edge = light(
    { uniforms: u, vertexShader: "varying vec3 q;void main(){q=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}" },
    `varying vec3 q;uniform float cut,ghost,time;uniform vec3 col;float h(vec3 p){return fract(sin(dot(p,vec3(12.9,78.2,37.7)))*43758.5);}
void main(){float a=q.y>cut?1.:max(0.,ghost-1.);a*=smoothstep(.16,.5,h(floor(q*30.))+.34);if(a<.01)discard;gl_FragColor=vec4(mix(col,vec3(.5,.7,1.),.25)*a*(.16+.26*ghost),1.);${OUT}}`,
  );
  const sand = light(
    {
      uniforms: u,
      vertexShader: `attribute float rnd;varying float a;uniform float cut,time,sand,px;void main(){vec3 p=position;float f=fract(rnd*7.+time*(.04+rnd*.06));a=(p.y>cut?1.:0.)*(.3+.7*rnd);float r=fract(rnd*31.7),stray=step(.8,r);
vec3 w=vec3(sin(time*.7+rnd*40.),cos(time*.6+rnd*70.)*.6,cos(time*.8+rnd*90.));p+=w*(.012+sand*.07*(.3+rnd));p+=(normalize(p-vec3(0.,1.,0.))+w*.4)*stray*(f*(.45+sand*.6));a*=mix(1.,sin(f*3.14159),stray);
vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=max(1.15,px*(18.+24.*rnd*rnd)/-m.z);}`,
    },
    `varying float a;uniform vec3 col;uniform float sand;void main(){float d=length(gl_PointCoord-.5);if(a<.02||d>.5)discard;gl_FragColor=vec4(mix(col,vec3(1.,.9,.75),.18)*a*(1.1+sand*.5)*smoothstep(.5,.15,d),1.);${OUT}}`,
  );
  return {
    u,
    edge,
    sand,
    depth,
    solid: patch(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide }), true),
    lit: patch(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, color: new THREE.Color(1.5, 1.5, 1.5) }), false),
  };
}

interface Carrier extends Drone {
  /** Where it hangs between jobs. */
  rest: THREE.Vector3;
  busy: boolean;
  /** How much line is out. */
  out: number;
}
interface Rider {
  job: SceneJob;
  model: Model;
  skin: ReturnType<typeof skins>;
  g: THREE.Group;
  body: THREE.Group;
  ped: THREE.Group;
  ring: THREE.MeshBasicMaterial;
  holo: THREE.Group;
  plane: THREE.Object3D;
  solid: THREE.Mesh;
  lit: THREE.Mesh | null;
  edge: THREE.LineSegments;
  sand: THREE.Points;
  /** Where it should be along the belt, and where it is. */
  want: number;
  d: number;
  home: THREE.Vector3;
  pos: THREE.Vector3;
  goal: THREE.Vector3;
  size: number;
  sizeTo: number;
  turn: number;
  turnTo: number;
  done: number;
  /** Its flight from the belt to the shelf, 0 to 1; 1 once it stands there. */
  flight: number;
  /** The carrier that takes it there, and how long it has waited for one. */
  drone: Carrier | null;
  held: number;
  cell: number;
  gone: boolean;
}

export interface HallScene {
  /** Once the first picture can be drawn. */
  readonly ready: Promise<void>;
  set(jobs: readonly SceneJob[], snap?: boolean): void;
  view(v: View): void;
  insets(i: Insets): void;
  run(on: boolean): void;
  anchor(id: string): Anchor | null;
  /** Draws the stations' words again, once their typeface has arrived. */
  redraw(): void;
  /** The hour and the weather outside the open door. */
  outside(o: { look: SkyLook; day: number; glow: number }): void;
  /** One frame now, for a test or a still page. */
  frame(ms?: number): void;
  dispose(): void;
}

export function createHall(canvas: HTMLCanvasElement, hooks: Hooks): HallScene {
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches, lite = isLite();
  // Nothing drifts by itself, but in the light version the camera still travels.
  const jump = still && !lite;
  // There, the only thing that moves is work: while someone is on a job, its arms, cart, sparks and light run (Nikita,
  // 2026-12-23, on his Mac: "nothing is moving in here"). A computer that asks for less motion itself gets none.
  const calm = asksStill();
  let going = false;
  const holds = () => still && !going;
  const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  R.toneMapping = THREE.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.05;
  R.shadowMap.enabled = true;
  R.shadowMap.type = THREE.PCFShadowMap;
  R.shadowMap.autoUpdate = false;
  const S = new THREE.Scene();
  S.background = DEEP;
  S.fog = new THREE.FogExp2(DEEP, 0.0165);
  const looks = readyFirst(R, S, () => {
    R.shadowMap.needsUpdate = true;
    wake(1000);
  });
  S.environmentIntensity = 0.42;
  const cam = new THREE.PerspectiveCamera(40, 1, 0.3, 120);
  cam.layers.enable(AIRY);
  const U: Shared = { time: { value: still ? 2 : 0 }, px: { value: 1 } };
  const H = hall(S, U), scan = scanner(S, U), models = modelMaker();
  shelf(S);

  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const fx = new EffectComposer(R, target), bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.55, 1.05);
  // One pixel that is no number would be blurred over the whole picture and turn it black, as it did in Safari.
  const high = bloom.materialHighPassFilter;
  high.fragmentShader = high.fragmentShader.replace("float v = luminance", "if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.0);\n\t\t\ttexel = min(texel, vec4(40.0));\n\t\t\tfloat v = luminance");
  // Last, the corners fall away and a breath of grain keeps the dark from banding.
  const grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, time: U.time },
    vertexShader: "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform sampler2D tDiffuse;uniform float time;varying vec2 v;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
void main(){vec2 e=v-.5;float far=dot(e,e);vec2 s=e*far*.0032;vec3 c=vec3(texture2D(tDiffuse,v+s).r,texture2D(tDiffuse,v).g,texture2D(tDiffuse,v-s).b);c*=1.-.42*smoothstep(.12,.62,far);c+=(h(gl_FragCoord.xy+fract(time)*61.)-.5)*.014;gl_FragColor=vec4(c,1.);}`,
  });
  for (const p of [new RenderPass(S, cam), bloom, new OutputPass(), grade]) fx.addPass(p);

  /* ── what every job shares ── */
  const gate = { at: { value: V(0, 0, 99) }, way: { value: V(1, 0, 0) } };
  const pedestal = parts((k) => {
    k.c(1.02, 0.1, 0, 0, 0, "#2a2d34", { n: 64 });
    k.c(0.98, 0.07, 0, 0.1, 0, "#3b3f48", { n: 64, top: 0.93 });
    k.t(0.9, 0.012, 0, 0.17, 0, "#8b93a3", { rx: Math.PI / 2 });
    for (let i = 0; i < 12; i++) k.c(0.03, 0.02, Math.cos(i * 0.5236) * 0.955, 0.1, Math.sin(i * 0.5236) * 0.955, "#2a2d34", { n: 8 });
  }).solid;
  const pedM = painted();
  const ringG = new THREE.TorusGeometry(1.03, 0.02, 8, 80).rotateX(Math.PI / 2);
  const coneG = new THREE.CylinderGeometry(1.25, 0.86, 2.9, 48, 1, true).translate(0, 1.45, 0);
  const coneOf = (k: number) => light(
    { uniforms: { time: U.time, k: { value: k } }, vertexShader: AIR },
    `varying vec2 v;varying vec3 n,p;uniform float time,k;void main(){float r=.5+.5*sin(v.x*251.3),e=.4+.6*pow(max(0.,1.-abs(dot(normalize(n),normalize(p)))),1.5);gl_FragColor=vec4(vec3(.22,.45,1.)*pow(clamp(1.-v.y,0.,1.),1.7)*(.16+.10*r)*e*k,1.);${OUT}}`,
  ), coneM = coneOf(1), faintM = coneOf(0.36);
  const planeG = new THREE.RingGeometry(0.02, 1.12, 64).rotateX(-Math.PI / 2);
  const planeM = light(
    { vertexShader: "varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}" },
    `varying vec2 v;void main(){float d=length(v)*2.;gl_FragColor=vec4(vec3(.35,.6,1.)*(.05+.7*smoothstep(.93,1.,d)),1.);${OUT}}`,
  );
  const hitG = new THREE.BoxGeometry(2.1, 2.5, 2.1), hitM = new THREE.MeshBasicMaterial({ visible: false });

  const riders = new Map<string, Rider>(), hits: THREE.Mesh[] = [];
  const board = (job: SceneJob): Rider => {
    const model = models.get(job.art, job.color), skin = skins(job.color, U, gate);
    const g = new THREE.Group(), body = new THREE.Group(), ped = new THREE.Group(), holo = new THREE.Group();
    const foot = new THREE.Mesh(pedestal, pedM), ring = glow(job.color), halo = new THREE.Mesh(ringG, ring);
    foot.castShadow = foot.receiveShadow = true;
    halo.position.y = 0.115;
    ped.add(foot, halo);
    const solid = new THREE.Mesh(model.solid, skin.solid), lit = model.lit && new THREE.Mesh(model.lit, skin.lit);
    solid.castShadow = solid.receiveShadow = true;
    solid.customDepthMaterial = skin.depth;
    // Its own copy, so each cloud can draw its own share of the points.
    const cloud = new THREE.BufferGeometry();
    for (const [n, a] of Object.entries(model.points.attributes)) cloud.setAttribute(n, a);
    const edge = new THREE.LineSegments(model.edges, skin.edge), sand = new THREE.Points(cloud, skin.sand);
    sand.frustumCulled = false;
    // The floor mirrors the solid thing, not its light.
    edge.layers.set(AIRY);
    body.add(solid, edge, sand);
    if (lit) body.add(lit);
    const plane = new THREE.Mesh(planeG, planeM);
    holo.add(new THREE.Mesh(coneG, job.stage === 0 ? faintM : coneM), plane);
    holo.position.y = 0.17;
    const hit = new THREE.Mesh(hitG, hitM);
    hit.position.y = 1.25;
    hit.userData.id = job.id;
    hits.push(hit);
    g.add(ped, body, holo, hit);
    S.add(g);
    return { job, model, skin, g, body, ped, ring, holo, plane, solid, lit, edge, sand, want: 0, d: 0, home: V(-20, 5, -12), pos: V(), goal: V(), size: 0, sizeTo: 1, turn: 0, turnTo: 0, done: job.progress, flight: job.stage === 4 ? 1 : 0, drone: null, held: 0, cell: -1, gone: false };
  };
  const leave = (r: Rider) => {
    if (r.drone) r.drone.busy = false;
    r.drone = null;
    S.remove(r.g);
    hits.splice(hits.findIndex((h) => h.userData.id === r.job.id), 1);
    r.sand.geometry.dispose();
    r.ring.dispose();
    for (const m of [r.skin.solid, r.skin.lit, r.skin.edge, r.skin.sand, r.skin.depth]) m.dispose();
  };

  // Gold light falls on what waits for Nikita.
  const beam = H.shaft("#ffcf6e"), pin = new THREE.SpotLight("#ffd27a", 160, 12, 0.3, 0.7, 1.6);
  S.add(beam, pin, pin.target);
  // A pair of arms for each of the first four being built.
  const arm = armMaker();
  const cells = Array.from({ length: 4 }, () => {
    const c = { arms: [arm(), arm()], shaft: H.shaft("#ff9a52") };
    S.add(c.shaft, ...c.arms.map((a) => a.root));
    return c;
  });
  const weld = new THREE.PointLight("#ffb070", 0, 6, 1.8);
  S.add(weld);

  // Three carriers wait over the shelf; a cart feeds the arms of each job someone is on.
  const drone = droneMaker(U), carriers: Carrier[] = [-1, 0, 1].map((x) => {
    const rest = V(x * 2.5, 8.95 + Math.abs(x) * 0.25, 0.3).applyMatrix4(new THREE.Matrix4().makeRotationY(SHELF.turn).setPosition(SHELF.x, 0, SHELF.z)), d = drone();
    d.g.position.copy(rest);
    d.g.rotation.y = SHELF.turn;
    S.add(d.g);
    return { ...d, rest, busy: false, out: 0.3 };
  });
  const cart = cartMaker(), carts = cells.map(() => {
    const c = cart();
    c.g.visible = false;
    S.add(c.g);
    return c;
  });

  /* sparks off the tools */
  const tips = Array.from({ length: 8 }, () => new THREE.Vector4(0, -9, 0, 0));
  const cloudOf = (n: number, lanes: number) => {
    const g = new THREE.BufferGeometry(), r = new Float32Array(n * 4).map(() => Math.random()), lane = new Float32Array(n).map((_, i) => i % lanes);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("r", new THREE.BufferAttribute(r, 4));
    g.setAttribute("lane", new THREE.BufferAttribute(lane, 1));
    return g;
  };
  const sparks = new THREE.Points(
    cloudOf(8 * 110, 8),
    light(
      {
        uniforms: { time: U.time, px: U.px, tip: { value: tips } },
        vertexShader: `attribute vec4 r;attribute float lane;uniform float time,px;uniform vec4 tip[8];varying float a;
void main(){vec4 t=tip[int(lane+.5)];float f=fract(time*(1.1+r.x)+r.y),an=r.z*6.2832;vec3 v=vec3(cos(an)*(.3+r.w),.7+1.5*r.x,sin(an)*(.3+r.w))*1.15,p=t.xyz+v*f*.75;p.y=max(p.y-1.95*f*f,.66);
a=t.w*(1.-f)*step(.35,fract(sin(floor(time*1.7)+lane*3.)*91.7));vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=a<.01?0.:max(1.3,px*26.*(1.-f*.6)/-m.z);}`,
      },
      `varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(mix(vec3(3.,.7,.12),vec3(5.,3.4,1.8),a)*a*smoothstep(.5,.0,d),1.);${OUT}}`,
    ),
  );
  /* usage: nanites pour from the computers to each job, thicker the more it has used, gold for Opus and violet for Fable */
  const to = Array.from({ length: STREAMS }, () => new THREE.Vector4(0, -50, 0, 0)), tint = Array.from({ length: STREAMS }, () => new THREE.Color());
  const flowG = cloudOf(STREAMS * 2200, STREAMS);
  const flow = new THREE.Points(
    flowG,
    light(
      {
        uniforms: { time: U.time, px: U.px, to: { value: to }, tint: { value: tint } },
        vertexShader: `attribute vec4 r;attribute float lane;uniform float time,px;uniform vec4 to[${STREAMS}];uniform vec3 tint[${STREAMS}];varying vec3 c;
void main(){int i=int(lane+.5);vec4 t=to[i];float f=fract(r.x+time*(.035+.03*r.w)),g=1.-f;vec3 A=vec3(t.x*1.05+(r.y-.5)*1.7,7.9,-19.),B=vec3(t.x*1.05,11.6,-13.),C=vec3(t.x,8.8,t.z-1.5),p=A*g*g*g+B*3.*g*g*f+C*3.*g*f*f+t.xyz*f*f*f;
float an=r.y*6.2832+f*5.+time*.2,w=(.06+.34*t.w)*pow(r.z,.6)*(1.-.55*smoothstep(.6,1.,f));p+=vec3(cos(an),sin(an*.7)*.4,sin(an))*w;float keep=step(r.z*.6+r.w*.4,.12+t.w*.88)*step(.001,t.w);
c=tint[i]*keep*(.35+.65*r.w)*smoothstep(0.,.06,f)*smoothstep(1.,.97,f)*(.55+1.1*smoothstep(.55,1.,f));vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=keep<.5?0.:max(1.1,px*(19.+30.*r.w*r.w)/-m.z);}`,
      },
      `varying vec3 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c*smoothstep(.5,.05,d),1.);${OUT}}`,
    ),
  );
  sparks.frustumCulled = flow.frustumCulled = false;
  S.add(sparks, flow);

  /* ── where everything stands ── */
  const by: Rider[][] = [[], [], [], [], []], mid = [0, 0, 0, 0, 0], wide = [0, 0, 0, 0, 0];
  const shelfAt = new THREE.Matrix4().makeRotationY(SHELF.turn).setPosition(SHELF.x, 0, SHELF.z);
  /** How much belt each station's jobs take, and the gap between stations. */
  const ROOM = [0, 2.4, 3.4, 2.3], GAP = 1.3;
  const goal = (r: Rider) => {
    const s = r.job.stage;
    if (s === 0) {
      r.goal.copy(r.home);
      r.turnTo = 0.3;
    } else if (s === 4 && r.d > LEN - 1.2) {
      r.goal.copy(r.home);
      r.turnTo = SHELF.turn;
    } else {
      const a = at(r.d);
      r.goal.copy(a.p).setY(BELT + 0.01);
      r.turnTo = along(a);
    }
  };
  const set = (jobs: readonly SceneJob[], snap = false) => {
    const seen = new Set<string>();
    for (const job of jobs) {
      seen.add(job.id);
      let r = riders.get(job.id);
      if (r && (r.job.art !== job.art || r.job.color !== job.color)) {
        leave(r);
        riders.delete(job.id);
        r = undefined;
      }
      if (!r) {
        riders.set(job.id, (r = board(job)));
        r.gone = false;
        // New here: it comes in where it belongs rather than from the start of the line.
        r.d = -1;
      } else if (job.stage !== 4) r.flight = 0;
      if (r.job.stage !== job.stage) (r.holo.children[0] as THREE.Mesh).material = job.stage === 0 ? faintM : coneM;
      r.job = job;
      r.gone = false;
    }
    for (const r of riders.values()) if (!seen.has(r.job.id)) r.gone = true;
    for (const l of by) l.length = 0;
    for (const r of riders.values()) if (!r.gone) by[r.job.stage]!.push(r);
    for (const l of by) l.sort((a, b) => b.job.at - a.job.at);
    const need = [1, 2, 3].reduce((s, i) => s + Math.max(1, by[i]!.length) * ROOM[i]!, 0) + GAP * 2, k = Math.min(1, (LEN - 5) / need);
    let d = 2.6 + Math.max(0, (LEN - 5 - need * k) / 2);
    for (const i of [1, 2, 3]) {
      const l = by[i]!, n = Math.max(1, l.length), step = ROOM[i]! * k;
      wide[i] = n * step;
      mid[i] = d + wide[i]! / 2;
      H.moveSign(i - 1, mid[i]!);
      H.signs[i - 1]!.visible = l.length > 0;
      l.forEach((r, x) => (r.want = d + (n - x - 0.5) * step));
      d += wide[i]! + GAP * k;
    }
    by[0]!.forEach((r, x) => r.home.set([-14, -11.4, -8.8, -6.2, -3.6, -1][x % 6]!, [4.4, 5.6, 4.6, 5.7, 4.7, 5.6][x % 6]! + Math.floor(x / 6) * 2.4, -11 - (x % 2) - Math.floor(x / 6)));
    by[4]!.forEach((r, x) => {
      r.want = LEN;
      r.home.set(((x % 3) - 1) * SHELF.w, 0.61 + (2 - (Math.floor(x / 3) % 3)) * SHELF.h, 0.05).applyMatrix4(shelfAt);
    });
    by[2]!.forEach((r, x) => (r.cell = x < cells.length ? x : -1));
    for (const r of riders.values()) {
      const s = r.job.stage, over = s === 4 && by[4]!.indexOf(r) >= SHELF_ROOM;
      r.sizeTo = r.gone || over ? 0 : s === 4 ? Math.min(0.86, 1.98 / r.model.h) : 1;
      if (snap || r.d < 0) {
        r.d = r.want;
        r.flight = s === 4 ? 1 : 0;
        goal(r);
        r.pos.copy(r.goal);
        r.turn = r.turnTo;
        r.done = r.job.progress;
        if (snap) r.size = r.sizeTo;
      }
    }
    wake(4000);
  };

  /* ── the camera: a view of the hall, a station or one job, and the visitor's own turn on top ── */
  let look: View = { station: null, open: null }, hover: string | null = null;
  const inset: Insets = { l: 0, r: 0, t: 0, b: 0 }, shown = { x: 0, y: 0 };
  const own = { yaw: 0, tilt: 0, zoom: 1 }, ownTo = { ...own };
  const camAt = V(-15, 2.1, 9), camOn = V(-4, 2.4, -6), camAtTo = V(), camOnTo = V(), a1 = V(), a2 = V();
  let cw = 0, ch = 0, intro = 0;
  const pan = wasdPan({
    el: canvas.parentElement ?? canvas,
    bounds: () => ({ kind: "box", x0: -15, x1: 15, z0: -13, z1: 7 }),
    origin: () => [camOn.x, camOn.z],
    forward: () => [camOn.x - camAt.x, camOn.z - camAt.z],
    speed: () => 7,
    reduce: jump,
    enabled: () => running && !look.open,
  });
  const aim = () => {
    // What is left of the canvas once the panel and the strip have taken theirs.
    const fw = Math.max(0.3, (cw - inset.l - inset.r) / cw), fh = Math.max(0.3, (ch - inset.t - inset.b) / ch), tan = Math.tan((cam.fov * Math.PI) / 360);
    const hf = tan * cam.aspect * fw, vf = tan * fh, small = cw < 700;
    const fit = (w: number, h: number) => Math.max(w / 2 / hf, h / 2 / vf);
    const r = look.open ? riders.get(look.open) : undefined, i = look.station;
    if (r) {
      const s = r.job.stage, side = s === 4 ? a1.set(Math.sin(SHELF.turn), 0, Math.cos(SHELF.turn)) : s === 0 ? a1.set(0.25, 0, 0.97) : a1.copy(at(r.d).n);
      camOnTo.copy(r.goal);
      camOnTo.y += (s === 4 || s === 0 ? 0 : 0.17) + (r.model.h * r.sizeTo) / 2;
      const D = Math.max(4.4, fit(3.4, r.model.h * r.sizeTo + (s === 4 ? 0.9 : 1.5)));
      camAtTo.copy(camOnTo).addScaledVector(side.applyAxisAngle(UP, s === 4 ? 0.12 : -0.38), D);
      camAtTo.y += s === 4 || s === 0 ? 0.35 : 1.15;
    } else if (i === null) {
      const x = small ? 0 : 1.7;
      camOnTo.set(x, 2.55, -3.6);
      const D = Math.max(20, fit(35.5, 9));
      camAtTo.set(x, 2.55 + D * 0.15, -3.6 + D * 0.985);
    } else if (i === 0) {
      const n = Math.max(1, by[0]!.length), span = n < 6 ? (n - 1) * 2.6 : 13, x = -14 + span / 2;
      camOnTo.set(x, 6 + (n > 6 ? 1.2 : 0), -11);
      const D = Math.max(9, fit(span + 3.4, n > 6 ? 7 : 5));
      camAtTo.set(x + D * 0.2, 4.7, -11 + D * 0.98);
    } else if (i === 4) {
      camOnTo.set(SHELF.x, 4.35, SHELF.z);
      const D = fit(SHELF.w * 3 + 1, SHELF.h * 3 + 1.6);
      camAtTo.set(SHELF.x + Math.sin(SHELF.turn) * D, 5.2, SHELF.z + Math.cos(SHELF.turn) * D);
    } else {
      const a = at(mid[i]!), D = Math.max(6.4, fit(wide[i]! + (small ? 0.2 : 1.4), 3.6) + (small ? 0.2 : 1.2));
      camOnTo.copy(a.p).setY(1.75);
      camAtTo.copy(camOnTo).addScaledVector(a1.copy(a.n).applyAxisAngle(UP, [0, 0.16, -0.12, -0.16][i]!), D);
      camAtTo.y = 1.75 + D * 0.2;
    }
  };

  /* ── how heavy it draws: 0 everything, then the mirror, the shadows and the glow go one by one ── */
  /** Whether the glow's own programs are ready: the hall itself comes first. */
  let glows = false;
  let level = lite ? 2 : cw && cw < 700 ? 1 : 0;
  const mirror = H.floor.onBeforeRender;
  const setLevel = (l: number) => {
    level = l;
    const m = H.floor.material as THREE.ShaderMaterial;
    m.uniforms.on!.value = l > 1 ? 0 : 1;
    H.floor.onBeforeRender = l > 1 ? () => {} : mirror;
    if (l === 1) H.floor.getRenderTarget().setSize(720, 405);
    bloom.enabled = l < 3 && glows;
    grade.enabled = l < 2;
    target.samples = fx.renderTarget2.samples = l === 0 ? 4 : l < 3 ? 2 : 0;
    fx.renderTarget1.dispose();
    fx.renderTarget2.dispose();
    flowG.setDrawRange(0, l > 1 ? 9000 : Infinity);
    H.dust.visible = l < 2;
    cw = 0;
  };
  const measure = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h || (w === cw && h === ch)) return;
    if (!cw && w < 700 && level === 0) setLevel(1);
    cw = w;
    ch = h;
    const pr = Math.min(sceneDpr(), [1.75, 1.5, 1, 0.8][level]!);
    R.setPixelRatio(pr);
    R.setSize(w, h, false);
    fx.setPixelRatio(pr);
    fx.setSize(w, h);
    bloom.setSize((w * pr) / 2, (h * pr) / 2);
    cam.aspect = w / h;
    U.px.value = (h / 900) * pr * (w < 700 ? 1.7 : 1);
  };

  /* ── a frame ── */
  const tip = V(), nowOn = V();
  let gateD = -1, drawn = 0;
  let clock = still ? 2 : 0;
  const draw = (dt: number, snap: boolean) => {
    measure();
    if (!cw) return;
    if (lite && !calm) going = [...riders.values()].some((r) => !r.gone && r.job.on && r.job.stage > 0 && r.job.stage < 4);
    if (!holds()) clock += dt;
    const t = (U.time.value = clock), k = snap ? 1 : 1 - Math.exp(-dt * 2.6);
    let lane = 0, waits: Rider | null = null, busy = 0;
    for (const v of to) v.w = 0;
    for (const r of riders.values()) {
      const { job } = r, s = job.stage, h = r.model.h, belt = s > 0 && s < 4;
      const left = r.want - r.d;
      if (s > 0) r.d += snap ? left : Math.sign(left) * Math.min(Math.abs(left), dt * Math.max(0.8, Math.abs(left) * 1.5));
      goal(r);
      // At the end of the belt it lifts off, in an arc, onto its place on the shelf.
      const flying = s === 4 && r.d > LEN - 1.2 && r.flight < 1;
      if (flying && !snap) {
        const end = at(LEN - 1.2);
        // It waits a moment for a carrier to come and take hold; with none free it goes by itself.
        if (!r.drone && r.flight === 0) {
          r.drone = carriers.find((c) => !c.busy) ?? null;
          if (r.drone) r.drone.busy = true;
          r.held = 0;
        }
        r.held += dt;
        const ready = !r.drone || r.held > 5 || (Math.hypot(r.drone.g.position.x - end.p.x, r.drone.g.position.z - end.p.z) < 0.12 && r.drone.out > LINE - 0.05);
        if (ready) r.flight = Math.min(1, r.flight + dt / 4.2);
        // Carried to just in front of its cubby, let go of, and then it slides in.
        const smooth = (a: number) => a * a * (3 - 2 * a), f = smooth(Math.min(1, r.flight / 0.82)), slide = smooth(clamp((r.flight - 0.82) / 0.18, 0, 1));
        r.pos.copy(end.p).setY(BELT).lerp(a1.copy(r.home).addScaledVector(a2.set(Math.sin(SHELF.turn), 0, Math.cos(SHELF.turn)), 2.3 * (1 - slide)), f);
        r.pos.y += Math.sin(f * Math.PI) * 2.1;
        if (r.flight > 0.84 && r.drone) {
          r.drone.busy = false;
          r.drone = null;
        }
      } else {
        if (s === 4 && snap) r.flight = 1;
        r.pos.lerp(r.goal, snap ? 1 : belt && Math.abs(left) > 0.02 ? 1 - Math.exp(-dt * 7) : k);
      }
      r.size += (r.sizeTo - r.size) * k;
      r.done += (job.progress - r.done) * k;
      r.turn += (r.turnTo - r.turn) * k;
      if (r.gone && r.size < 0.02) {
        leave(r);
        riders.delete(job.id);
        continue;
      }
      // Drawn small, its points would pile into one white dot.
      const big = r.size > 0.35;
      r.g.visible = r.size > 0.02;
      r.g.position.copy(r.pos);
      if (s === 0) r.g.position.y += Math.sin(t * 0.35 + r.home.x) * 0.22;
      r.g.scale.setScalar(Math.max(0.001, r.size));
      r.g.rotation.y = r.turn;
      // An idea hangs over a small projector, drawn in its light.
      r.ped.visible = belt || (s === 0 && big);
      r.ped.scale.setScalar(s === 0 ? 0.42 : 1);
      r.ped.position.y = s === 0 ? -0.62 : 0;
      r.holo.visible = s === 1 || (s === 0 && big);
      r.holo.position.y = s === 0 ? -0.55 : 0.17;
      r.holo.scale.set(s === 0 ? 0.62 : 1, 1, s === 0 ? 0.62 : 1);
      r.plane.visible = s === 1;
      r.plane.position.y = (0.5 + 0.5 * Math.sin(t * 0.8 + r.want)) * h;
      const u = r.skin.u;
      u.cut.value = s < 2 ? -1 : s === 4 ? 99 : Math.max(0.02, r.done * h);
      u.ghost.value = s === 1 ? 1.25 : s === 4 ? 0 : s === 0 ? 0.75 : 0.35;
      u.sand.value = flying ? 1 : s === 0 ? 0.3 : 0;
      r.solid.visible = s > 1;
      if (r.lit) r.lit.visible = s > 1 && r.size > 0.35;
      r.edge.visible = big && s < 4;
      r.sand.visible = big && (s < 4 || flying);
      if (flying) u.cut.value = 99 * r.flight ** 3 + h * 0.98 * Math.min(1, 1.2 - r.flight);
      r.sand.geometry.setDrawRange(0, s === 0 ? NANITES : s === 1 ? 1300 : 2300);
      const held = job.id === look.open || job.id === hover;
      const spin = held ? Math.sin(t * 0.5) * 0.45 - 0.2 : s === 1 ? (t * 0.16) % 6.2832 : s === 0 ? Math.sin(t * 0.2 + r.home.x) * 0.5 : -0.3;
      r.body.rotation.y += (spin - r.body.rotation.y) * (snap || (s === 1 && !held) ? 1 : k);
      r.body.position.y = s === 1 ? 0.42 : s === 4 ? 0 : 0.17;
      r.ring.color.set(job.color).multiplyScalar(job.on ? 1.5 + 0.5 * Math.sin(t * 1.1 + r.want) : 0.3);
      if (job.needs && belt && (!waits || job.at > waits.job.at)) waits = r;
      if (belt && job.on) busy++;
      if (belt && lane < STREAMS && (job.usd > 0 || job.on)) {
        to[lane]!.set(r.g.position.x, r.g.position.y + (s === 1 ? 0.55 : 0.3) + h, r.g.position.z, 0.1 + 0.9 * Math.min(1, Math.sqrt((job.usd || 1) / 85)) * (job.on ? 1 : 0.55));
        tint[lane]!.copy(job.fable ? VIOLET : GOLD);
        lane++;
      }
    }
    H.out.x.value.z = storm && !still ? flashAt(Date.now() / 1000) : 0;
    H.load.value += (0.18 + 0.06 * Math.min(12, busy) - H.load.value) * k;
    H.hush.value += ((look.station === 0 || riders.get(look.open ?? "")?.job.stage === 0 ? 0.28 : 1) - H.hush.value) * k;

    let welding = false;
    cells.forEach((c, x) => {
      const r = by[2]!.find((o) => o.cell === x);
      c.shaft.visible = !!r;
      c.arms.forEach((a, z) => {
        const spark = tips[x * 2 + z]!;
        spark.w = 0;
        a.root.visible = !!r;
        if (!r) return;
        const p = at(r.d), side = z ? 1 : -1, on = r.job.on;
        a.root.position.copy(p.p).addScaledVector(p.n, -1.72).addScaledVector(p.t, side * 1.42).setY(0.02);
        a.root.rotation.y = along(p);
        a.root.updateMatrixWorld();
        const y = BELT + 0.17 + r.done * r.model.h, w = t * (0.55 + 0.07 * z) + x * 2 + z * 2.4;
        tip.copy(p.p).addScaledVector(p.t, on ? side * 0.42 + Math.sin(w) * 0.34 : side * 1.55).addScaledVector(p.n, on ? 0.05 + Math.cos(w * 1.7) * 0.3 : -0.8);
        tip.y = on ? y + 0.06 + Math.max(0, Math.sin(w * 0.5 + 1)) * 0.12 : y + 1.5;
        a.reach(tip, on ? -0.85 : -0.4);
        spark.set(tip.x, tip.y, tip.z, on && !holds() ? 1 : 0);
        if (on && !welding) {
          welding = true;
          weld.position.copy(tip).addScaledVector(p.n, 0.5).y += 0.45;
          weld.intensity = holds() ? 2 : 2.2 + 1.2 * Math.sin(t * 13) * Math.sin(t * 7);
        }
      });
      if (r) c.shaft.position.copy(r.g.position).setY(5.3);
      // Its cart: over from the computers with parts, a pause at the arms, and back for more.
      const v = carts[x]!;
      v.g.visible = !!r && r.job.on && !holds();
      if (!r || !v.g.visible) return;
      const p = at(r.d), f = (t * 0.045 + x * 0.29) % 1, ease = (a: number) => a * a * (3 - 2 * a), go = f < 0.36 ? ease(f / 0.36) : f < 0.5 ? 1 : f < 0.86 ? 1 - ease((f - 0.5) / 0.36) : 0;
      a1.copy(p.p).addScaledVector(p.n, -3.7);
      v.g.position.set(a1.x + (1 - go) * 1.2, 0.01, a1.z + (-16.6 - a1.z) * (1 - go));
      v.g.rotation.y = Math.atan2(a1.x - (a1.x + 1.2), a1.z + 16.6);
      const full = f < 0.4 ? 1 : f < 0.48 ? 1 - (f - 0.4) / 0.08 : f > 0.92 ? (f - 0.92) / 0.08 : 0;
      v.load.children[1]!.visible = full > 0.02;
      v.load.children[1]!.scale.setScalar(Math.max(0.01, full));
      v.glow.color.set(r.job.color).multiplyScalar(1.6);
    });
    if (!welding) weld.intensity = 0;
    H.warm.intensity += ((by[2]!.length ? 30 : 0) - H.warm.intensity) * k;
    H.warm.position.x += (at(mid[2]!).p.x - H.warm.position.x) * k;

    for (const c of carriers) {
      let r: Rider | undefined;
      for (const o of riders.values()) if (o.drone === c) r = o;
      if (r) a1.copy(r.g.position).y += r.model.h * r.size + LINE + 0.45;
      else a1.copy(c.rest).y += Math.sin(t * 0.7 + c.rest.x) * 0.09;
      const held = !!r && r.flight > 0;
      a2.copy(a1).sub(c.g.position);
      if (held || snap) c.g.position.copy(a1);
      else c.g.position.addScaledVector(a2, Math.min(1, (dt * Math.min(7, 1.2 + a2.length() * 1.6)) / Math.max(0.001, a2.length())));
      // It leans the way it is going.
      c.g.rotation.x += (clamp(a2.z * 0.12, -0.22, 0.22) - c.g.rotation.x) * k;
      c.g.rotation.z += (clamp(a2.x * -0.12, -0.22, 0.22) - c.g.rotation.z) * k;
      c.out += (((r && a2.length() < 1) || held ? LINE : 0.3) - c.out) * k;
      c.line.scale.y = c.out;
      c.claw.position.y = -c.out - 0.05;
    }

    // The scanner walks up and down what is being checked.
    scan.visible = by[3]!.length > 0;
    if (scan.visible) {
      // It keeps out of the way of the one job you are looking at, and of the shelf.
      const o = look.open ? riders.get(look.open) : undefined, sweep = mid[3]! + Math.sin(t * 0.17) * wide[3]! * 0.48;
      const wantAt = o?.job.stage === 3 ? o.d + 2 + Math.sin(t * 0.4) * 0.12 : look.station === 4 || o?.job.stage === 4 ? mid[3]! - wide[3]! * 0.48 : sweep;
      gateD = snap || gateD < 0 ? wantAt : gateD + clamp(wantAt - gateD, -dt * 2.4, dt * 2.4);
      const a = at(gateD);
      scan.position.copy(a.p);
      scan.rotation.y = along(a);
      gate.at.value.copy(a.p).setY(1.6);
      gate.way.value.copy(a.t);
    } else gate.at.value.set(0, 0, 99);

    beam.visible = !!waits;
    pin.intensity = waits ? 160 : 0;
    if (waits) {
      beam.position.copy(waits.g.position).setY(5.3);
      pin.position.copy(waits.g.position).add(a2.set(0, 9, 1.5));
      pin.target.position.copy(waits.g.position);
    }

    /* the camera */
    const quick = snap ? 1 : 1 - Math.exp(-dt * 7);
    for (const a of ["yaw", "tilt", "zoom"] as const) own[a] += (ownTo[a] - own[a]) * quick;
    pan.step(dt);
    aim();
    intro = Math.min(1, intro + dt * 0.4);
    const kc = snap || jump ? 1 : 1 - Math.exp(-dt * (0.5 + (lite ? 4 : 1.5) * intro));
    camAt.lerp(camAtTo, kc);
    camOn.lerp(camOnTo, kc);
    a1.copy(camAt).sub(camOn);
    const far = a1.length(), yaw = Math.atan2(a1.x, a1.z) + own.yaw - px * 0.1 + (still ? 0 : Math.sin(t * 0.07) * 0.025), tilt = clamp(Math.asin(a1.y / far) + own.tilt + py * 0.05, -0.02, 1.2);
    nowOn.copy(camOn).add(a2.set(pan.x, 0, pan.z));
    cam.position.set(Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), Math.cos(yaw) * Math.cos(tilt)).multiplyScalar(far * own.zoom).add(nowOn);
    cam.position.y = Math.max(0.7, cam.position.y);
    cam.lookAt(nowOn);
    // The middle of the picture is the middle of what is left free.
    shown.x += ((inset.r - inset.l) / 2 - shown.x) * (snap || jump ? 1 : k);
    shown.y += ((inset.b - inset.t) / 2 - shown.y) * (snap || jump ? 1 : k);
    cam.setViewOffset(cw, ch, shown.x, shown.y, cw, ch);
    cam.updateMatrixWorld();
    // Up close the lamps fill the picture, so they glow less.
    bloom.strength = 0.16 + 0.18 * clamp((far * own.zoom - 5) / 13, 0, 1);
    // On a lighter setting the shadows are drawn every other frame.
    R.shadowMap.needsUpdate = level === 0 || snap || drawn++ % 2 === 0;
    if (!glows && level < 3) bloom.enabled = glows = glowing();
    fx.render(dt);
    hooks.onFrame();
  };

  /* ── the visitor's hands ── */
  const ray = new THREE.Raycaster(), spotAt = new THREE.Vector2(), off = new AbortController(), on = { signal: off.signal };
  let px = 0, py = 0, drag: [number, number] | null = null, moved = 0;
  const under = (e: PointerEvent): string | null => {
    const b = canvas.getBoundingClientRect();
    ray.setFromCamera(spotAt.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), cam);
    for (const h of ray.intersectObjects(hits)) if (h.object.parent!.visible) return h.object.userData.id as string;
    return null;
  };
  const point = (id: string | null) => {
    canvas.style.cursor = id ? "pointer" : "grab";
    if (id !== hover) hooks.onHover((hover = id));
  };
  canvas.addEventListener("pointerdown", (e) => {
    drag = [e.clientX, e.clientY];
    moved = 0;
    canvas.setPointerCapture?.(e.pointerId);
  }, on);
  canvas.addEventListener("pointermove", (e) => {
    wake(2500);
    if (drag) {
      const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
      moved += Math.abs(dx) + Math.abs(dy);
      drag = [e.clientX, e.clientY];
      ownTo.yaw = clamp(ownTo.yaw - dx * 0.004, -1.1, 1.1);
      ownTo.tilt = clamp(ownTo.tilt + dy * 0.003, -0.22, 0.6);
      return;
    }
    if (e.pointerType === "touch") return;
    const b = canvas.getBoundingClientRect();
    px = still ? 0 : (e.clientX - b.left) / b.width - 0.5;
    py = still ? 0 : (e.clientY - b.top) / b.height - 0.5;
    point(under(e));
  }, on);
  canvas.addEventListener("pointerup", (e) => {
    drag = null;
    if (moved < 6) hooks.onPick(under(e));
  }, on);
  canvas.addEventListener("pointercancel", () => (drag = null), on);
  canvas.addEventListener("pointerleave", () => point(null), on);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    ownTo.zoom = clamp(ownTo.zoom * Math.exp(e.deltaY * 0.0009), 0.45, 1.5);
    wake(2500);
  }, { passive: false, signal: off.signal });
  window.addEventListener("keydown", () => wake(3000), on);
  const lost = (e: Event) => {
    e.preventDefault();
    run(false);
  };
  canvas.addEventListener("webglcontextlost", lost, on);

  /* ── the loop ── */
  let pace: number = GOING_MS, stalls = 0, beats = 0;
  let running = false, raf = 0, last = 0, until = 0, seen = 0, slow = 0;
  let storm = false;
  // Asked for less motion, it draws while something changes and then rests.
  function wake(ms: number) {
    until = Math.max(until, performance.now() + ms);
  }
  const loop = (ms: number) => {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    if (!begun) return void (last = ms);
    const raw = ms - last;
    if (still && !lite && ms > until && !pan.busy) return void (last = ms);
    if (raw < (going ? Math.min(pace, liteStep()) : liteStep())) return;
    if (lite && !going && ms > until && raw < 2000 && !pan.busy) return;
    last = ms;
    // Work moves as often as this machine can draw it: a little less often first, then drawn lighter.
    if (going && raw < 1000 && ++beats) {
      stalls += raw;
      if (beats >= 40) {
        const behind = stalls / beats > pace * 1.6;
        if (behind && pace < LITE_STEP.busy) pace = LITE_STEP.busy;
        else if (behind && level < 3) setLevel(3);
        else if (behind) pace = Math.min(LITE_STEP.rest, pace * 1.6);
        beats = stalls = 0;
      }
    }
    draw(clamp(raw / 1000, 0.001, lite ? 0.12 : 0.05), jump);
    // It can't keep up: draw it lighter until it can.
    if (still || raw > 400 || ++seen < 90) return;
    slow += raw;
    if (seen < 150) return;
    if (slow / 61 > 34 && level < 3) setLevel(level + 1);
    seen = 30;
    slow = 0;
  };
  function run(next: boolean) {
    if (next === running) return;
    running = next;
    cancelAnimationFrame(raf);
    pan.home();
    if (next) {
      last = performance.now();
      seen = slow = 0;
      wake(3000);
      raf = requestAnimationFrame(loop);
    }
  }
  setLevel(level);
  const glowing = () => looks.glow(() => bloom.render(R, fx.writeBuffer, fx.readBuffer, 0, false));
  // Nothing is drawn before the lamps' reflection is there and the programs that show are built (readyFirst.ts).
  let begun = false, gone = false;
  const ready = studio(looks).then(async (air) => {
    if (gone) return air.dispose();
    S.environment = air;
    if (level < 3) glowing();
    await looks.first(cam, 4000, () => fx.render(0));
    begun = true;
    wake(3000);
  });

  return {
    ready,
    set,
    view(v) {
      if (v.station === look.station && v.open === look.open) return;
      look = v;
      Object.assign(ownTo, { yaw: 0, tilt: 0, zoom: 1 });
      pan.home();
      wake(5000);
    },
    insets(i) {
      Object.assign(inset, i);
      wake(3000);
    },
    run,
    anchor(id) {
      const r = riders.get(id);
      if (!r || r.gone || r.size < 0.4 || !cw) return null;
      const s = r.job.stage;
      a1.copy(r.g.position);
      a1.y += s === 4 ? 0 : (s === 1 ? 0.45 : 0.2) + r.model.h * r.size;
      a1.project(cam);
      return a1.z > 1 || Math.abs(a1.x) > 1.05 || Math.abs(a1.y) > 1.1 ? null : { x: ((a1.x + 1) / 2) * cw, y: ((1 - a1.y) / 2) * ch, under: s === 4 };
    },
    redraw() {
      H.redraw();
      wake(500);
    },
    outside({ look: l, day, glow }) {
      H.out.w.value.set(l.cloud, l.rain, l.snow, day * (1 - l.gloom));
      H.out.x.value.set(glow, l.gloom, 0);
      storm = l.storm;
      wake(500);
    },
    frame(ms = 16) {
      draw(ms / 1000, ms === 0);
    },
    dispose() {
      gone = true;
      run(false);
      off.abort();
      pan.dispose();
      for (const r of [...riders.values()]) leave(r);
      models.dispose();
      free(S);
      for (const g of [pedestal, ringG, coneG, planeG, hitG]) g.dispose();
      for (const m of [pedM, coneM, faintM, planeM, hitM]) m.dispose();
      S.environment?.dispose();
      for (const p of fx.passes) p.dispose();
      fx.dispose();
      R.dispose();
    },
  };
}
