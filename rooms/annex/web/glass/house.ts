import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  FrontSide,
  Group,
  InstancedMesh,
  LatheGeometry,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type IUniform,
  type Object3D,
} from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { rng } from "./geo.ts";
import { VEILED, type Outside } from "./air.ts";
import { bakeStill } from "./bake.ts";

/** The house itself: the crystal dome and its ribs, the stone and glass floor, the seed vault under it, the carousel. */

type Keep = <T extends { dispose: () => void }>(x: T) => T;

export const R = 19;
export const WALL = 1.5;
const DOME = 0.66;
/** The carousel, and how far out its beds stand. */
export const DISC = 6.1;
export const BED_R = 4.25;
export const BEDS = 4;
export const BED_TOP = 1.16;
/** The glass ring in the floor over the vault, and the row of seed jars under it. */
const V0 = 6.75;
const V1 = 8.55;
export const VAULT_R = 7.65;
export const VAULT_Y = -0.96;
export const JARS = 28;
/** The door, at the back right. */
export const DOOR = -1.02;
const GOLD = 0xc9a85c;

/** What the wet stone never shows (it lies under it, or far outside): drawn for the eye, not for the mirror. */
export const UNSEEN = 1;

export const angle = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
export const domeAt = (a: number, th: number, r = R) => new Vector3(Math.cos(a) * Math.cos(th) * r, WALL + Math.sin(th) * r * DOME, Math.sin(a) * Math.cos(th) * r);
/** Where a graduate's plot is, out past the door. */
export const PLOT = new Vector3(Math.cos(DOOR) * (R + 6.5), 0, Math.sin(DOOR) * (R + 6.5));

/** Glass: clear face on, catching the light at its rim, with a soft window of light sliding over it. */
export function glassMaterial(tint: number, rim: number, base: number, side: typeof DoubleSide | typeof FrontSide | typeof BackSide = DoubleSide): ShaderMaterial {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side,
    uniforms: { tint: { value: new Color(tint) }, rim: { value: rim }, base: { value: base } },
    vertexShader: `varying vec3 vN, vV, vP; void main(){ mat4 mm = modelMatrix;
      #ifdef USE_INSTANCING
        mm = modelMatrix * instanceMatrix;
      #endif
      vec4 w = mm * vec4(position, 1.); vP = w.xyz; vN = normalize(mat3(mm) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 tint; uniform float rim, base; varying vec3 vN, vV, vP;
      void main(){ vec3 n = normalize(vN), v = normalize(vV); float f = pow(1. - abs(dot(n, v)), 3.);
        vec3 h = reflect(-v, n); float win = smoothstep(.93, .97, dot(h, normalize(vec3(-.4, .8, .45)))) ;
        gl_FragColor = vec4(tint, base + rim * f + win * rim * .9); }`,
  });
}

/** The basin's water: a drop falls in every few seconds and its rings run out to the brim. */
function waterMaterial(t: IUniform<number>): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0x1a3a4a, metalness: 0.4, roughness: 0.04, envMapIntensity: 2 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uT = t;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPool;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvPool = position.xy;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uT; varying vec2 vPool;").replace(
      "#include <normal_fragment_maps>",
      `#include <normal_fragment_maps>
      vec2 slope = vec2(0.);
      for (int i = 0; i < 3; i++) {
        float n = uT / 3.4 + float(i) / 3., id = floor(n), age = fract(n) * 3.4;
        vec2 o = vec2(sin(id * 12.9 + float(i) * 4.), cos(id * 7.7 + float(i) * 9.)) * .42, v = vPool - o; float d = length(v) + 1e-3;
        slope += v / d * cos((d - age * .42) * 46.) * exp(-pow((d - age * .42) * 9., 2.)) * exp(-age * 1.1);
      }
      normal = normalize(normal + (viewMatrix * vec4(slope.x, 0., -slope.y, 0.)).xyz * .5);`,
    );
  };
  m.customProgramCacheKey = () => "basin";
  return m;
}

/** The meadow outside: patches of longer and shorter grass, and the snow lying on it when there is some. */
function groundMaterial(out: Outside): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 1 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uSnow: out.snow, uMurk: out.murk, uVeil: out.veil });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vG;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvG = position.xy;");
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        uniform float uSnow, uMurk; uniform vec3 uVeil; varying vec2 vG;
        float gh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(gh(i), gh(i+vec2(1,0)), f.x), mix(gh(i+vec2(0,1)), gh(i+vec2(1,1)), f.x), f.y); }`,
      )
      .replace("#include <fog_fragment>", VEILED)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float g1 = gn(vG * .22), g2 = gn(vG * 1.7), g3 = gn(vG * vec2(9., 5.));
        diffuseColor.rgb = mix(vec3(.012, .026, .014), vec3(.05, .07, .025), g1 * .7 + g2 * .3) * (.7 + .6 * g3);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .7, .8), smoothstep(.0, .22, uSnow * 1.15 - (g1 * .5 + g2 * .3 + g3 * .2) * .9 + .1) * step(.01, uSnow));`);
  };
  m.customProgramCacheKey = () => "meadow";
  return m;
}

/** Stone laid in rings round the middle, gold in some of the joints, worked out in the shader so it stays sharp up close. */
function stoneMaterial(turns = false): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, metalness: 0.05, envMapIntensity: 0.8 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vFloor;").replace("#include <project_vertex>", `#include <project_vertex>\nvFloor = ${turns ? "transformed" : "(modelMatrix * vec4(transformed, 1.)).xyz"};`);
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vFloor; float fJoint, fGold, fTone;
        float fh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float fn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(fh(i), fh(i+vec2(1,0)), f.x), mix(fh(i+vec2(0,1)), fh(i+vec2(1,1)), f.x), f.y); }
        void stone(){
          float rr = length(vFloor.xz), a = atan(vFloor.z, vFloor.x);
          float w = 1.25, k = floor(rr / w), u = fract(rr / w);
          float n = max(6., floor((k + .5) * w * 6.2832 / 1.9)) ; float s = (a / 6.2832 + .5) * n + mod(k, 2.) * .5;
          float ax = length(vec2(dFdx(vFloor.x) + dFdy(vFloor.x), dFdx(vFloor.z) + dFdy(vFloor.z))) + .004;
          float dr = min(u, 1. - u) * w, ds = min(fract(s), 1. - fract(s)) * rr * 6.2832 / n;
          fJoint = 1. - smoothstep(.012, .012 + ax * 1.4, min(dr, ds));
          fGold = (1. - smoothstep(.016, .016 + ax * 1.4, dr)) * step(.5, mod(k + step(.5, u), 3.) < .5 ? 1. : 0.);
          float id = fh(vec2(k, floor(s)));
          float vein = fn(vFloor.xz * 1.4 + id * 40.); vein = 1. - smoothstep(.0, .05, abs(vein - .5));
          fTone = .75 + .4 * id + .16 * fn(vFloor.xz * 5. + id * 9.) + vein * .1;
        }`,
      )
      .replace("#include <color_fragment>", "#include <color_fragment>\nstone(); diffuseColor.rgb = mix(vec3(.052, .057, .078) * fTone, vec3(.008), fJoint * .85); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .44, .17), fGold);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness * (.7 + .5 * fTone * .8), .28, fGold);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = mix(metalness, .9, fGold);");
  };
  m.customProgramCacheKey = () => `stone-${turns}`;
  return m;
}

/** What the wet stone gives back: the scene from below, broken up and fading with distance and angle. */
function sheen(size: number, res: number): Reflector {
  const geo = new RingGeometry(0.01, size, 96);
  const m = new Reflector(geo, {
    textureWidth: res,
    textureHeight: res,
    multisample: 0,
    clipBias: 0.003,
    shader: {
      name: "GlasshouseSheen",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vP; void main(){ vUv = textureMatrix * vec4(position, 1.); vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform sampler2D tDiffuse; varying vec4 vUv; varying vec3 vP;
        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          vec3 v = normalize(cameraPosition - vP); float f = .1 + .75 * pow(1. - max(v.y, 0.), 3.);
          vec2 b = (vec2(n(vP.xz * 2.3), n(vP.xz * 2.3 + 40.)) - .5) * .02;
          vec3 c = vec3(0.); float s = 0.;
          for (int i = -3; i <= 3; i++){ float w = exp(-float(i * i) * .18); vec4 q = vUv; q.xy += (b + vec2(0., float(i) * .0065)) * q.w; c += min(texture2DProj(tDiffuse, q).rgb, vec3(3.)) * w; s += w; }
          float wet = .55 + .45 * n(vP.xz * .55);
          float r = length(vP.xz); float pane = smoothstep(6.7, 6.8, r) * smoothstep(8.6, 8.5, r);
          gl_FragColor = vec4(c / s, f * mix(wet * .8, .13, pane));
        }`,
    },
  });
  const mat = m.material as ShaderMaterial;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.blending = AdditiveBlending;
  m.rotation.x = -Math.PI / 2;
  return m;
}

export interface Bed {
  g: Group;
  /** What stands on the soil. */
  soil: Group;
  rim: MeshBasicMaterial;
  touch: Object3D;
}

export interface House {
  ribs: { a: number; pts: Vector3[] }[];
  car: Group;
  beds: Bed[];
  jarAt: Vector3[];
  /** Under each seed jar: its light, dark while it is empty. */
  jarLight: (i: number, on: number, colour?: string) => void;
  vault: PointLight;
  crownLight: MeshBasicMaterial;
  plot: Group;
  /** The glowing wire over the edges of the frame. */
  wire: number[];
  mirror: Reflector | null;
}

export function buildHouse(scene: Object3D, keep: Keep, o: { few: boolean; mirror: number; beam: IUniform<Color>; lamps: number; out: Outside; light: Color; t: IUniform<number> }): House {
  const { few } = o;
  const add = <T extends Object3D>(x: T): T => (scene.add(x), x);
  const bronze = keep(new MeshStandardMaterial({ color: 0x2c2622, metalness: 0.85, roughness: 0.38 }));
  const brass = keep(new MeshStandardMaterial({ color: 0xb08d47, metalness: 0.95, roughness: 0.26 }));
  const stone = keep(stoneMaterial());
  const earth = keep(new MeshStandardMaterial({ color: 0x1c130d, roughness: 1 }));
  const glowing = (col: number, op = 1) => keep(new MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: AdditiveBlending, depthWrite: false }));

  // ---- outside: the ground, the path from the door, the plot a graduate stands on
  const ground = add(new Mesh(keep(new RingGeometry(R - 0.2, 290, 96)), keep(groundMaterial(o.out))));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.layers.set(UNSEEN);
  ground.userData.own = true;
  const out = add(new Group());
  out.rotation.y = -DOOR;
  for (let k = 0; k < 5; k++) {
    const slab = new Mesh(keep(new BoxGeometry(1.1, 0.12, 2 - k * 0.05)), stone);
    slab.position.set(R + 0.9 + k * 1.24, 0, 0);
    out.add(slab);
    if (k % 2 === 0)
      for (const s of [-1, 1]) {
        const post = new Mesh(keep(new CylinderGeometry(0.04, 0.05, 0.8, 8)), brass);
        post.position.set(R + 0.9 + k * 1.24, 0.4, s * 1.35);
        const lamp = new Mesh(keep(new SphereGeometry(0.12, 12, 8)), keep(new MeshBasicMaterial({ color: new Color(0xffd9a0).multiplyScalar(0.6 + 1.8 * o.lamps) })));
        lamp.position.set(R + 0.9 + k * 1.24, 0.88, s * 1.35);
        out.add(post, lamp);
      }
  }
  const plot = add(new Group());
  plot.position.copy(PLOT);
  const dais = new Mesh(keep(new CylinderGeometry(2, 2.15, 0.5, 48)), bronze);
  dais.position.y = 0.1;
  const daisSoil = new Mesh(keep(new CircleGeometry(1.85, 40)), earth);
  daisSoil.rotation.x = -Math.PI / 2;
  daisSoil.position.y = 0.36;
  const daisRim = new Mesh(keep(new TorusGeometry(1.95, 0.045, 6, 72)), brass);
  daisRim.rotation.x = Math.PI / 2;
  daisRim.position.y = 0.36;
  plot.add(dais, daisSoil, daisRim);

  // ---- the dome: a wall, ribs in two layers, purlins, thin bars, the glass, the crown
  const ribs: { a: number; pts: Vector3[] }[] = [];
  const RIBS = 22;
  const strut: number[] = [];
  for (let k = 0; k < RIBS; k++) {
    const a = DOOR + ((k + 0.5) / RIBS) * Math.PI * 2;
    const th = (j: number) => (j / 14) * (Math.PI / 2 - 0.14);
    const pts = Array.from({ length: 15 }, (_, j) => domeAt(a, th(j)));
    ribs.push({ a, pts });
    const outer = add(new Mesh(keep(new TubeGeometry(new CatmullRomCurve3([new Vector3(pts[0]!.x, 0, pts[0]!.z), ...pts]), few ? 24 : 40, 0.13, 6)), bronze));
    outer.castShadow = true;
    // A brass rib inside it, tied to the first by struts, so the frame has depth.
    const inner = pts.slice(0, 13).map((p, j) => domeAt(a, th(j), R - 0.55 + j * 0.02).setY(p.y - 0.12));
    add(new Mesh(keep(new TubeGeometry(new CatmullRomCurve3(inner), few ? 20 : 36, 0.045, 5)), brass));
    if (!few) {
      inner.forEach((p, j) => {
        const q = pts[j]!;
        const n = pts[Math.min(j + 1, 12)]!;
        strut.push(p.x, p.y, p.z, q.x, q.y, q.z, p.x, p.y, p.z, n.x, n.y, n.z);
      });
    }
  }
  if (strut.length) {
    const g = keep(new BufferGeometry());
    g.setAttribute("position", new BufferAttribute(new Float32Array(strut), 3));
    add(new LineSegments(g, keep(new LineBasicMaterial({ color: 0x8f713a }))));
  }
  for (const f of [0.16, 0.33, 0.5, 0.67, 0.82]) {
    const th = (f * Math.PI) / 2;
    const ring = add(new Mesh(keep(new TorusGeometry(Math.cos(th) * R, 0.07, 6, 120)), bronze));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = WALL + Math.sin(th) * R * DOME;
    ring.castShadow = true;
  }
  const bars: number[] = [];
  const COLS = RIBS * 4;
  for (let k = 0; k < COLS; k++) {
    if (k % 4 === 2) continue;
    const a = DOOR + (k / COLS) * Math.PI * 2;
    for (let j = 0; j < 16; j++) {
      const p = domeAt(a, (j / 16) * 1.42);
      const q = domeAt(a, ((j + 1) / 16) * 1.42);
      bars.push(p.x, p.y, p.z, q.x, q.y, q.z);
    }
  }
  for (let j = 1; j < 20; j++)
    for (let k = 0; k < COLS; k++) {
      const p = domeAt((k / COLS) * 6.2832, (j / 20) * 1.42);
      const q = domeAt(((k + 1) / COLS) * 6.2832, (j / 20) * 1.42);
      bars.push(p.x, p.y, p.z, q.x, q.y, q.z);
    }
  const barGeo = keep(new BufferGeometry());
  barGeo.setAttribute("position", new BufferAttribute(new Float32Array(bars), 3));
  add(new LineSegments(barGeo, keep(new LineBasicMaterial({ color: 0x6b5530, transparent: true, opacity: 0.42, depthWrite: false }))));
  // The panes: nearly clear, each one a touch different, some catching the low light.
  const panes = keep(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: BackSide,
      blending: AdditiveBlending,
      uniforms: { beam: o.beam, lamps: { value: o.lamps }, door: { value: DOOR }, cols: { value: COLS }, snow: o.out.snow, light: { value: o.light } },
      vertexShader: `varying vec3 vP; varying vec3 vW; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform vec3 beam, light; uniform float lamps, door, cols, snow; varying vec3 vP, vW;
        float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        void main(){ vec3 n = normalize(vP); float a = atan(n.z, n.x) - door; float th = asin(n.y);
          vec2 cell = vec2(a / 6.2832 * cols, th / 1.42 * 20.); vec2 id = floor(cell); vec2 f = fract(cell);
          float k = h(id); vec3 v = normalize(cameraPosition - vW); float g = pow(1. - abs(dot(n, v)), 3.);
          float streak = smoothstep(.0, .5, f.x * .6 + f.y * .4 - k * .5) * smoothstep(.62, .5, f.x * .6 + f.y * .4 - k * .5);
          float al = .008 + .007 * k + g * .1 + streak * step(.86, k) * .035;
          vec3 c = mix(vec3(.55, .7, 1.), beam, .45) + vec3(1., .75, .4) * lamps * smoothstep(.5, 0., n.y) * .25;
          // Snow lying outside drifts into the foot of each pane and its corners, thicker low on the dome.
          float drift = snow * (.35 + .65 * smoothstep(1.3, .1, th));
          float edge = f.y - .1 * (1. - 4. * f.x * (1. - f.x)) + .035 * sin(f.x * 19. + k * 40.);
          float frost = drift * smoothstep(.1 + .22 * k, .0, edge) * smoothstep(.24, .06, th);
          gl_FragColor = vec4(mix(c, light, frost), al + frost * .4); }`,
    }),
  );
  const shell = add(new Mesh(keep(new SphereGeometry(R, 72, 24, 0, Math.PI * 2, 0, Math.PI / 2)), panes));
  shell.scale.y = DOME;
  shell.position.y = WALL;
  shell.renderOrder = 3;
  // The wall under the glass, open at the door.
  const gap = 1.75 / R;
  const wall = add(new Mesh(keep(new CylinderGeometry(R, R + 0.1, WALL, 120, 1, true, Math.PI / 2 - DOOR + gap, Math.PI * 2 - gap * 2)), keep(new MeshStandardMaterial({ color: 0x1c1b22, metalness: 0.3, roughness: 0.6, side: DoubleSide }))));
  wall.position.y = WALL / 2;
  const sill = add(new Mesh(keep(new TorusGeometry(R - 0.02, 0.09, 6, 160, Math.PI * 2 - gap * 2)), brass));
  sill.rotation.x = Math.PI / 2;
  sill.rotation.z = DOOR + gap;
  sill.position.y = WALL;
  const apex = WALL + R * DOME;
  const crown = add(new Mesh(keep(new TorusGeometry(2.55, 0.2, 10, 64)), brass));
  crown.rotation.x = Math.PI / 2;
  crown.position.y = apex - 0.12;
  // The door: a brass portal standing in from the glass, its leaves folded back.
  const door = add(new Group());
  door.position.set(Math.cos(DOOR) * R, 0, Math.sin(DOOR) * R);
  door.rotation.y = -DOOR;
  const arch = new Mesh(keep(new TorusGeometry(1.75, 0.17, 8, 36, Math.PI)), brass);
  arch.rotation.y = Math.PI / 2;
  arch.position.y = 3.1;
  door.add(arch);
  for (const s of [-1, 1]) {
    const post = new Mesh(keep(new BoxGeometry(0.4, 3.1, 0.34)), bronze);
    post.position.set(0, 1.55, s * 1.75);
    const leaf = new Mesh(keep(new PlaneGeometry(1.6, 3)), keep(glassMaterial(0xcfe0ff, 0.12, 0.02)));
    leaf.position.set(0.7, 1.55, s * 1.95);
    leaf.rotation.y = s * 0.35;
    door.add(post, leaf);
    // The leaf's own frame: a stile each side, rails, and a kick panel at its foot.
    const frame = new Group();
    frame.position.copy(leaf.position);
    frame.rotation.y = leaf.rotation.y;
    for (const [w, h, x, y] of [[0.07, 3, -0.78, 0], [0.07, 3, 0.78, 0], [1.6, 0.07, 0, 1.47], [1.6, 0.05, 0, 0.35], [1.6, 0.5, 0, -1.25]] as const) {
      const bar = new Mesh(keep(new BoxGeometry(w, h, 0.05)), bronze);
      bar.position.set(x, y, 0);
      frame.add(bar);
    }
    door.add(frame);
  }
  // Light spilling in over the sill from the path's lamps.
  const spill = new Mesh(keep(new PlaneGeometry(5.5, 3.2)), glowing(0xffc27a, 0));
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(-2.6, 0.03, 0);
  door.add(spill);

  // ---- the beds round the walls
  const kerbs: Mesh[] = [];
  const kerb = (from: number, len: number) => {
    const m = add(new Mesh(keep(new CylinderGeometry(R - 3.3, R - 3.3, 0.42, 120, 1, true, from, len)), bronze));
    m.material = keep(bronze.clone());
    (m.material as MeshStandardMaterial).side = DoubleSide;
    m.position.y = 0.2;
    kerbs.push(m);
    const soil = add(new Mesh(keep(new RingGeometry(R - 3.3, R, 96, 1, from - Math.PI / 2, len)), earth));
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = 0.36;
    const cap = add(new Mesh(keep(new TorusGeometry(R - 3.3, 0.07, 6, 140, len)), brass));
    cap.rotation.x = -Math.PI / 2;
    cap.rotation.z = from - Math.PI / 2;
    cap.position.y = 0.42;
  };
  kerb(Math.PI / 2 - DOOR + 0.16, Math.PI * 2 - 0.32);

  // ---- the floor: stone, and the ring of glass over the vault
  const lay = (r0: number, r1: number, y: number) => {
    const m = add(new Mesh(keep(new RingGeometry(r0, r1, 120)), stone));
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    m.receiveShadow = true;
    return m;
  };
  lay(V1, R + 0.2, 0);
  lay(0, V0, 0);
  const pit = keep(new MeshStandardMaterial({ color: 0x2a2019, metalness: 0.3, roughness: 0.55, side: DoubleSide, emissive: 0x3a1f0a, emissiveIntensity: 0.55 }));
  for (const rr of [V0, V1]) {
    const w = add(new Mesh(keep(new CylinderGeometry(rr, rr, 1.9, 120, 1, true)), pit));
    w.position.y = -0.95;
    const lip = add(new Mesh(keep(new TorusGeometry(rr, 0.055, 6, 160)), brass));
    lip.rotation.x = Math.PI / 2;
    lip.position.y = 0.015;
    // A thread of light under each lip, washing the vault.
    const strip = add(new Mesh(keep(new TorusGeometry(rr + (rr === V0 ? 0.05 : -0.05), 0.022, 5, 160)), keep(new MeshBasicMaterial({ color: new Color(0xffc070).multiplyScalar(1.7) }))));
    strip.rotation.x = Math.PI / 2;
    strip.position.y = -0.2;
  }
  const pitFloor = add(new Mesh(keep(new RingGeometry(V0, V1, 120)), keep(new MeshStandardMaterial({ color: 0x2a2014, metalness: 0.5, roughness: 0.4, emissive: 0x4a290e, emissiveIntensity: 0.6 }))));
  pitFloor.rotation.x = -Math.PI / 2;
  pitFloor.position.y = -1.88;
  const glassRing = add(new Mesh(keep(new RingGeometry(V0, V1, 120)), keep(new MeshStandardMaterial({ color: 0xbfd4ff, transparent: true, opacity: 0.05, metalness: 0, roughness: 0.06, depthWrite: false }))));
  glassRing.rotation.x = -Math.PI / 2;
  glassRing.position.y = 0.012;
  glassRing.renderOrder = 4;
  const beamGeo = keep(new BoxGeometry(V1 - V0, 0.07, 0.05));
  const beams = keep(new InstancedMesh(beamGeo, brass, JARS));
  const jarAt: Vector3[] = [];
  const M = new Matrix4();
  const Q = new Quaternion();
  const Y = new Vector3(0, 1, 0);
  const one = new Vector3(1, 1, 1);
  const jarProfile = [[0, 0], [0.24, 0], [0.3, 0.05], [0.31, 0.5], [0.26, 0.66], [0.16, 0.72]].map(([x, y]) => new Vector2(x, y));
  const jars = keep(new InstancedMesh(keep(new LatheGeometry(jarProfile, 24)), keep(glassMaterial(0xdfeaff, 0.42, 0.02)), JARS));
  const caps = keep(new InstancedMesh(keep(new CylinderGeometry(0.17, 0.19, 0.13, 20)), brass, JARS));
  const plinth = keep(new MeshStandardMaterial({ color: 0x6b5130, metalness: 0.8, roughness: 0.35, emissive: 0x3a200a, emissiveIntensity: 0.5 }));
  const foot = keep(new InstancedMesh(keep(new CylinderGeometry(0.36, 0.4, 0.8, 24)), plinth, JARS));
  const coreMat = keep(new MeshBasicMaterial({ color: 0xffffff }));
  const cores = keep(new InstancedMesh(keep(new TorusGeometry(0.33, 0.018, 6, 32)), coreMat, JARS));
  for (let i = 0; i < JARS; i++) {
    const a = ((i + 0.5) / JARS) * Math.PI * 2;
    const b = (i / JARS) * Math.PI * 2;
    beams.setMatrixAt(i, M.compose(new Vector3(Math.cos(b) * VAULT_R, -0.03, Math.sin(b) * VAULT_R), Q.setFromAxisAngle(Y, -b), one));
    const at = new Vector3(Math.cos(a) * VAULT_R, VAULT_Y, Math.sin(a) * VAULT_R);
    jarAt.push(at);
    Q.identity();
    jars.setMatrixAt(i, M.compose(at, Q, one));
    caps.setMatrixAt(i, M.compose(at.clone().setY(VAULT_Y + 0.77), Q, one));
    foot.setMatrixAt(i, M.compose(at.clone().setY(VAULT_Y - 0.4), Q, one));
    cores.setMatrixAt(i, M.compose(at.clone().setY(VAULT_Y + 0.012), Q.setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2), one));
    cores.setColorAt(i, new Color(0x8a5c22));
  }
  jars.renderOrder = 2;
  for (const m of [beams, jars, caps, foot, cores]) {
    m.frustumCulled = false;
    m.layers.set(UNSEEN);
    add(m);
  }
  const vault = add(new PointLight(0xffc27a, 0, 7, 1.6));

  // ---- the sheen on the stone
  let mirror: Reflector | null = null;
  if (o.mirror) {
    mirror = sheen(R - 3.4, o.mirror);
    mirror.position.y = 0.006;
    mirror.renderOrder = 1;
    keep({ dispose: () => mirror?.dispose() });
    keep(mirror.geometry);
    // The mirror is drawn afresh every other frame: a leaf's sway is half as fine in the wet stone, and it costs half.
    const draw = mirror.onBeforeRender.bind(mirror);
    let odd = false;
    mirror.onBeforeRender = (...a) => {
      odd = !odd;
      if (odd) draw(...a);
    };
    add(mirror);
  }

  // ---- the carousel and its beds
  const car = add(new Group());
  const disc = new Mesh(keep(new CylinderGeometry(DISC, DISC + 0.12, 0.3, 120)), keep(stoneMaterial(true)));
  disc.position.y = 0.15;
  disc.receiveShadow = true;
  car.add(disc);
  const inlay = new Mesh(keep(new TorusGeometry(DISC, 0.05, 6, 160)), brass);
  inlay.rotation.x = Math.PI / 2;
  inlay.position.y = 0.3;
  car.add(inlay);
  const under = new Mesh(keep(new TorusGeometry(DISC + 0.1, 0.03, 5, 160)), keep(new MeshBasicMaterial({ color: new Color(0xffb95e).multiplyScalar(1.4) })));
  under.rotation.x = Math.PI / 2;
  under.position.y = 0.045;
  car.add(under);
  // The still in the middle: a brass basin the beds draw their water from.
  const basin = new Mesh(
    keep(new LatheGeometry([[0, 0], [0.62, 0], [0.7, 0.08], [0.34, 0.2], [0.26, 0.6], [0.34, 0.86], [0.95, 1.06], [1.0, 1.13], [0.9, 1.12], [0.3, 0.98], [0, 0.96]].map(([x, y]) => new Vector2(x, y)), 48)),
    brass,
  );
  basin.position.y = 0.3;
  basin.castShadow = true;
  const water = new Mesh(keep(new CircleGeometry(0.88, 40)), keep(waterMaterial(o.t)));
  water.rotation.x = -Math.PI / 2;
  water.position.y = 1.39;
  car.add(basin, water);
  const bowl = keep(new LatheGeometry([[0, 0], [1.05, 0], [1.12, 0.05], [1.16, 0.12], [1.42, 0.62], [1.6, 0.78], [1.62, 0.88], [1.52, 0.9], [1.46, 0.8]].map(([x, y]) => new Vector2(x, y)), 64));
  const band = keep(new TorusGeometry(1.27, 0.02, 6, 90));
  const lip = keep(new TorusGeometry(1.57, 0.05, 8, 90));
  const mound = keep(new SphereGeometry(1.5, 40, 10, 0, Math.PI * 2, 0, Math.PI / 2));
  const clay = keep(new MeshStandardMaterial({ color: 0x3b3a4a, metalness: 0.5, roughness: 0.32, side: DoubleSide }));
  const r = rng(5);
  const pebble = keep(new SphereGeometry(1, 7, 5));
  const pebbleMat = keep(new MeshStandardMaterial({ roughness: 0.8 }));
  const beds: Bed[] = [];
  for (let i = 0; i < BEDS; i++) {
    const a = Math.PI / 2 - (i / BEDS) * Math.PI * 2;
    const g = new Group();
    g.position.set(Math.cos(a) * BED_R, 0.3, Math.sin(a) * BED_R);
    // Each bed faces out from the middle, so the one in front faces the viewer.
    g.rotation.y = Math.PI / 2 - a;
    car.add(g);
    const pot = new Mesh(bowl, clay);
    pot.castShadow = pot.receiveShadow = true;
    const top = new Mesh(lip, brass);
    top.rotation.x = Math.PI / 2;
    top.position.y = 0.89;
    const rim = keep(new MeshBasicMaterial({ color: 0xffc56e }));
    const line = new Mesh(band, rim);
    line.rotation.x = Math.PI / 2;
    line.position.y = 0.33;
    const heap = new Mesh(mound, earth);
    heap.scale.y = 0.07;
    heap.position.y = 0.8;
    heap.receiveShadow = true;
    const stones = keep(new InstancedMesh(pebble, pebbleMat, 46));
    for (let k = 0; k < 46; k++) {
      const b = r() * 6.28;
      const d = 1.12 + r() * 0.32;
      const s = 0.03 + r() * 0.05;
      stones.setMatrixAt(k, M.compose(new Vector3(Math.cos(b) * d, 0.86, Math.sin(b) * d), Q.setFromAxisAngle(Y, r() * 6), new Vector3(s * 1.4, s * 0.8, s)));
      stones.setColorAt(k, new Color().setHSL(0.09, 0.14, 0.05 + r() * 0.12));
    }
    const soil = new Group();
    soil.position.y = 0.88;
    g.add(pot, top, line, heap, stones, soil);
    beds.push({ g, soil, rim, touch: pot });
  }

  // ---- the ring of light over the beds
  const crownLight = keep(new MeshBasicMaterial({ color: 0xffe2b0 }));
  const halo = add(new Mesh(keep(new TorusGeometry(3.4, 0.05, 8, 120)), crownLight));
  halo.rotation.x = Math.PI / 2;
  halo.position.y = 9.6;
  const hood = add(new Mesh(keep(new TorusGeometry(3.4, 0.13, 8, 120)), brass));
  hood.rotation.x = Math.PI / 2;
  hood.position.y = 9.75;
  const wires: number[] = [];
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * 6.2832;
    wires.push(Math.cos(a) * 3.4, 9.8, Math.sin(a) * 3.4, Math.cos(a) * 2.5, apex - 0.2, Math.sin(a) * 2.5);
  }
  const wg = keep(new BufferGeometry());
  wg.setAttribute("position", new BufferAttribute(new Float32Array(wires), 3));
  add(new LineSegments(wg, keep(new LineBasicMaterial({ color: GOLD }))));

  // The parts that never move are joined, the turning disc's among themselves.
  for (const b of beds) b.touch.userData.own = true;
  bakeStill(car, keep, (o) => beds.some((b) => b.soil === o));
  bakeStill(scene, keep, (o) => o === car || o.type === "Points");

  const jarCol = new Color();
  return {
    ribs,
    car,
    beds,
    jarAt,
    jarLight: (i, on, colour) => {
      cores.setColorAt(i, jarCol.set(colour ?? "#ffc56e").multiplyScalar(on * 2.2).add(new Color(0x8a5c22)));
      if (cores.instanceColor) cores.instanceColor.needsUpdate = true;
    },
    vault,
    crownLight,
    plot,
    wire: bars.filter((_, i) => Math.floor(i / 6) % 2 === 0),
    mirror,
  };
}
