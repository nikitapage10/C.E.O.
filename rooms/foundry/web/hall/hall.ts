import * as THREE from "three";
import type { ReadyFirst } from "@ceo/engine/web/readyFirst.ts";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { parts, type Kit } from "./models.ts";

/**
 * The factory hall itself (#1372): a polished floor that mirrors, the belt, the wall of computers where the thinking
 * happens with its catwalk, the roof, the lamps, the robot arms, the scanner and the shelf by the door. Nothing here
 * knows about jobs; the scene (scene.ts) puts them on the belt.
 */

/** Shared by every shader in the hall: the clock, and how many pixels a point one metre off at size 1 covers. */
export interface Shared { time: { value: number }; px: { value: number } }
export const OUT = "\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
/** The hall's own dark, which the far end fades into. */
export const DEEP = new THREE.Color().setRGB(0.0075, 0.0105, 0.019);
const DEEP_GL = "vec3(.0075,.0105,.0190)";

/** The layer for what the floor doesn't bother to mirror: far, fine or overhead. The camera sees both. */
export const AIRY = 1;

/* ── the belt's path ── */

/** How high the belt stands. */
export const BELT = 0.62;
const path = new THREE.CatmullRomCurve3([V(-20, 0, -10.6), V(-15.4, 0, -4.9), V(-8.6, 0, 0.6), V(0, 0, 2.7), V(8.6, 0, 0.6), V(15.4, 0, -4.9), V(20, 0, -10.6)], false, "catmullrom", 0.5);
path.arcLengthDivisions = 600;
export const LEN = path.getLength();
export interface Spot { p: THREE.Vector3; t: THREE.Vector3; n: THREE.Vector3 }
/** A place `d` metres along the belt: the point, the way it runs, and the side the viewer stands on. */
export function at(d: number): Spot {
  const u = Math.min(1, Math.max(0, d / LEN)), t = path.getTangentAt(u);
  return { p: path.getPointAt(u), t, n: V(-t.z, 0, t.x) };
}
/** The turn that sets something along the belt there. */
export const along = (s: Spot) => Math.atan2(-s.t.z, s.t.x);

/* ── materials ── */

/**
 * Paint and metal: each part's own roughness and metalness (models.ts), broken up by fine wear and smudges, so a flat
 * panel never reads as plastic under the lamps.
 */
export function finish(s: THREE.WebGLProgramParametersWithUniforms) {
  s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 rm;varying vec2 vRm;varying vec3 vOwn;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvRm=rm;vOwn=position;");
  s.fragmentShader = s.fragmentShader
    .replace(
      "#include <common>",
      `#include <common>
varying vec2 vRm;varying vec3 vOwn;
float fh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
float fn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z);}`,
    )
    .replace("#include <color_fragment>", "#include <color_fragment>\nfloat smudge=fn(vOwn*5.3)*.6+fn(vOwn*17.)*.4;float grain=fn(vOwn*vec3(9.,150.,9.));diffuseColor.rgb*=.86+.22*smudge;")
    .replace("#include <roughnessmap_fragment>", "float roughnessFactor=clamp(vRm.x+(smudge-.5)*.26+(grain-.5)*.12*vRm.y,.08,1.);")
    .replace("#include <metalnessmap_fragment>", "float metalnessFactor=vRm.y;");
}
export function painted(o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...o });
  m.onBeforeCompile = finish;
  return m;
}
/** Light added to what is behind it. */
export const light = (o: THREE.ShaderMaterialParameters, fragmentShader: string) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, ...o, fragmentShader });
export const glow = (c: THREE.ColorRepresentation, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
export const UVW = "varying vec2 v;varying vec3 w;void main(){v=uv;w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}";
/** For light in the air: `v` its uv, `n` and `p` its facing and place as the camera sees them. */
/* Smoothed values run a little past 0 and 1 at an edge, and `pow` of a negative is no number at all in Safari: clamp it. */
export const AIR = "varying vec2 v;varying vec3 n,p;void main(){v=uv;n=normalize(normalMatrix*normal);vec4 m=modelViewMatrix*vec4(position,1.);p=m.xyz;gl_Position=projectionMatrix*m;}";

/** A studio of long lamps, so metal and paint have something to reflect. */
export async function studio(looks: ReadyFirst): Promise<THREE.Texture> {
  const s = new THREE.Scene();
  s.background = new THREE.Color("#05070c");
  const bar = (w: number, h: number, x: number, y: number, z: number, c: string, k: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  };
  for (const x of [-6, -2, 2, 6]) bar(0.7, 14, x, 9, 0, "#ffe3bd", 7);
  bar(9, 3, -12, 3, 6, "#7fa4ff", 2.2);
  bar(9, 3, 12, 3, 6, "#ffb877", 2.6);
  bar(14, 2, 0, 2, 14, "#fff3e0", 1.6);
  bar(16, 5, 0, 3, -14, "#274069", 1.4);
  const g = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: "#0d0e12" }));
  g.rotation.x = -Math.PI / 2;
  g.position.y = -5;
  s.add(g);
  const t = (await looks.bake(s, 0.03)).texture;
  free(s);
  return t;
}

/** Hands back everything a scene holds on the graphics card. */
export function free(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    m.geometry?.dispose();
    for (const x of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
      for (const t of Object.values(x)) if (t instanceof THREE.Texture) t.dispose();
      x.dispose();
    }
    if (o instanceof THREE.InstancedMesh || o instanceof Reflector) o.dispose();
    if (o instanceof THREE.Light) (o as THREE.SpotLight).dispose();
  });
}

const DARK = "#2a2d34", STEEL = "#8b93a3", PALE = "#dfe3ea", AMBER = "#f08a3c", SHOP: [number, number] = [0.24, 0.1];

/* ── the hall ── */

export interface Hall {
  floor: Reflector;
  /** How much of the wall of computers is busy, 0 to 1. */
  load: { value: number };
  /** How bright that wall is, so what hangs in front of it can be read. */
  hush: { value: number };
  warm: THREE.PointLight;
  dust: THREE.Points;
  /** The words painted at the three stations. */
  signs: THREE.Mesh[];
  /** Sets a station's word down beside the belt, `d` metres along it. */
  moveSign(i: number, d: number): void;
  /** Draws the words again, once their typeface has arrived. */
  redraw(): void;
  shaft(c: string): THREE.Mesh;
  /** The sky behind the open door (#1386): `w` is cloud, rain, snow and daylight, `x` the low sun's warmth, storm gloom and lightning. */
  out: { w: { value: THREE.Vector4 }; x: { value: THREE.Vector3 } };
}

export function hall(S: THREE.Scene, U: Shared): Hall {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), one = V(1, 1, 1);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, o: { cast?: boolean; receive?: boolean } = {}) => {
    const x = new THREE.Mesh(g, m);
    x.castShadow = !!o.cast;
    x.receiveShadow = !!o.receive;
    S.add(x);
    return x;
  };
  const many = (make: (k: Kit) => void, n: number, place: (i: number) => THREE.Matrix4, mirrored = true) => {
    const p = parts(make), out: THREE.InstancedMesh[] = [];
    for (const [g, m] of [[p.solid, painted()], [p.lit, glow("#ffdfb5", 1.4)]] as const) {
      if (!g) {
        m.dispose();
        continue;
      }
      const x = new THREE.InstancedMesh(g, m, n);
      for (let i = 0; i < n; i++) x.setMatrixAt(i, place(i));
      if (!mirrored) x.layers.set(AIRY);
      S.add(x);
      out.push(x);
    }
    return out[0]!;
  };

  /* the floor: poured panels with a true mirror image, blurred the way polished concrete blurs one */
  const floor = new Reflector(new THREE.PlaneGeometry(110, 80), {
    textureWidth: 1280,
    textureHeight: 720,
    clipBias: 0.002,
    multisample: 0,
    shader: {
      name: "FoundryFloor",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, on: { value: 1 } },
      vertexShader: "uniform mat4 textureMatrix;varying vec4 r;varying vec3 w;void main(){r=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `uniform sampler2D tDiffuse;uniform float on;varying vec4 r;varying vec3 w;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float pool(vec2 c,float s){vec2 d=w.xz-c;return exp(-dot(d,d)/s);}
void main(){
  vec2 e=abs(fract(w.xz/3.1)-.5);float joint=smoothstep(.488,.497,max(e.x,e.y));
  float cloud=n(w.xz*.55)*.55+n(w.xz*2.3)*.3+n(w.xz*9.)*.15,scuff=smoothstep(.62,.8,n(w.xz*vec2(1.1,.35)+7.)*n(w.xz*vec2(16.,3.)+3.)*1.7);
  vec3 base=mix(vec3(.010,.013,.021),vec3(.024,.028,.040),cloud)*(1.-joint*.75);
  base+=vec3(.060,.042,.026)*pool(vec2(0.,1.5),70.)*(.6+.5*cloud)+vec3(.010,.022,.055)*pool(vec2(-11.,-1.),46.)+vec3(.006,.040,.034)*pool(vec2(11.5,-2.),46.);
  float walk=abs(abs(w.z-6.6)-.9),dash=step(.5,fract(w.x*.32));base+=vec3(.21,.13,.045)*smoothstep(.045,.03,walk)*dash*(.35+.65*cloud)*smoothstep(22.,14.,abs(w.x));
  vec2 uv=r.xy/r.w;vec3 c=vec3(0.);float ws=0.,j=(h(gl_FragCoord.xy)-.5)*.7;
  if(on>.5){for(int i=0;i<11;i++){float k=(float(i)+j)/10.,a=1.-k*.75;c+=min(texture2D(tDiffuse,uv+vec2((h(gl_FragCoord.xy+float(i))-.5)*.0045*(k+.2),k*.045)).rgb,vec3(3.))*a;ws+=a;}c/=ws;}
  float fr=.22+.5*pow(1.-clamp(normalize(cameraPosition-w).y,0.,1.),2.);base+=c*fr*(.66+.42*cloud-.3*scuff)*(1.-joint*.6);
  float f=1.-exp(-pow(distance(cameraPosition,w)*.0165,2.));gl_FragColor=vec4(mix(base,${DEEP_GL},f),1.);${OUT}}`,
    },
  });
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -6;
  S.add(floor);
  const shade = mesh(new THREE.PlaneGeometry(60, 40), new THREE.ShadowMaterial({ opacity: 0.6 }), { receive: true });
  shade.rotation.x = -Math.PI / 2;
  shade.position.y = 0.006;

  /* the belt: a ribbon on legs, slats running, its edges lit */
  const N = 260;
  const ribbon = (a: number, b: number, ya: number, yb = ya) => {
    const pos: number[] = [], uv: number[] = [], id: number[] = [];
    for (let i = 0; i <= N; i++) {
      const s = at((i / N) * LEN);
      for (const [o, y, k] of [[a, ya, 0], [b, yb, 1]] as const) {
        pos.push(s.p.x + s.n.x * o, y, s.p.z + s.n.z * o);
        uv.push((i / N) * LEN, k);
      }
      if (i < N) id.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(id);
    g.computeVertexNormals();
    return g;
  };
  const top = new THREE.MeshStandardMaterial({ color: "#14161b", roughness: 0.46, metalness: 0.55, side: THREE.DoubleSide });
  top.onBeforeCompile = (s) => {
    s.uniforms.time = U.time;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 bv;").replace("#include <begin_vertex>", "#include <begin_vertex>\nbv=uv;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 bv;uniform float time;")
      .replace("#include <color_fragment>", "float run=bv.x-time*.32,sl=abs(fract(run*3.4)-.5);diffuseColor.rgb*=mix(.25,1.15,smoothstep(.02,.09,sl))*(.85+.3*fract(sin(floor(run*3.4)*91.7)*43.7));")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=roughness+.18*fract(sin(floor(run*3.4)*17.3)*91.3)-.1;")
      .replace("#include <emissivemap_fragment>", "float ch=fract(run/2.6)*2.6,yy=abs(bv.y-.5)*2.;totalEmissiveRadiance+=vec3(1.,.5,.2)*smoothstep(0.,.03,ch-.3*(1.-yy))*smoothstep(.13,.1,ch-.3*(1.-yy))*step(yy,.34)*.55;");
  };
  mesh(ribbon(-1.12, 1.12, BELT), top, { receive: true });
  const rail = new THREE.MeshStandardMaterial({ color: "#3a404c", roughness: 0.28, metalness: 0.95, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    mesh(ribbon(1.13 * s, 1.13 * s, BELT - 0.24, BELT + 0.07), rail, { cast: true });
    mesh(ribbon(1.13 * s, 1.27 * s, BELT + 0.07), rail);
    mesh(ribbon(1.27 * s, 1.27 * s, BELT - 0.24, BELT - 0.03), rail);
    mesh(ribbon(1.275 * s, 1.275 * s, BELT - 0.02, BELT + 0.035), glow("#ff9a52", s > 0 ? 2.2 : 1.1));
  }
  const spot = (i: number, n: number, y = 0) => {
    const a = at(((i + 0.5) / n) * LEN);
    return m4.compose(V(a.p.x, y, a.p.z), q.setFromAxisAngle(UP, along(a)), one);
  };
  many((k) => {
    for (const s of [-1, 1]) {
      k.b(0.13, 0.42, 0.16, 0, 0, s * 0.95, DARK, { n: 1 });
      k.b(0.34, 0.05, 0.34, 0, 0, s * 0.95, STEEL, { n: 1 });
      for (const x of [-0.11, 0.11]) k.c(0.022, 0.03, x, 0.05, s * 1.06, PALE, { n: 6 });
    }
    k.b(0.09, 0.09, 2, 0, 0.3, 0, STEEL, { n: 1 });
  }, 26, (i) => spot(i, 26)).castShadow = true;
  // Rollers showing under the edge, and the drive boxes that turn them.
  many((k) => k.c(0.075, 2.2, 0, 0.46, 0, STEEL, { rx: Math.PI / 2, mid: true, n: 12 }), 120, (i) => spot(i, 120), false);
  many((k) => {
    k.b(0.9, 0.34, 0.24, 0, 0.18, 1.36, DARK, { r: 0.05 });
    k.b(0.3, 0.1, 0.02, 0.2, 0.32, 1.485, "#16181d");
    for (let i = 0; i < 5; i++) k.b(0.02, 0.2, 0.02, -0.36 + i * 0.07, 0.25, 1.48, STEEL, { r: 0.004 });
    k.b(0.035, 0.035, 0.02, 0.12, 0.35, 1.5, "#fff", { lit: 1, r: 0.01 });
  }, 7, (i) => spot(i, 7));

  /* the wall of computers */
  const RN = 21, RW = 2.08;
  many((k) => {
    k.b(1.9, 8.6, 0.6, 0, 0, -0.2, DARK, { r: 0 });
    for (const x of [-0.92, 0.92]) k.b(0.1, 8.7, 1.1, x, 0, 0, STEEL, { r: 0 });
    k.b(1.9, 0.14, 1.12, 0, 4.25, 0, STEEL, { r: 0 });
    k.b(1.9, 0.3, 1.12, 0, 8.6, 0, DARK, { r: 0 });
    // Every fourth blade stands a little proud, with its two handles.
    for (let i = 0; i < 9; i++) {
      const y = 0.55 + i * 0.9;
      if (Math.abs(y - 4.2) < 0.3) continue;
      k.b(1.66, 0.03, 0.24, 0, y, 0.42, STEEL, { r: 0 });
      for (const x of [-0.74, 0.74]) k.b(0.035, 0.3, 0.06, x, y + 0.06, 0.6, STEEL, { r: 0 });
    }
  }, RN, (i) => m4.makeTranslation((i - (RN - 1) / 2) * RW, 0, -19.6), false);
  const load = { value: 0.4 }, hush = { value: 1 };
  const leds = mesh(
    new THREE.PlaneGeometry(RN * RW, 8.6),
    new THREE.ShaderMaterial({
      uniforms: { time: U.time, load, hush },
      vertexShader: UVW,
      // Three kinds of machine in the racks: rows of small lights, bays of drives with a light each, and load bars.
      fragmentShader: `varying vec2 v;varying vec3 w;uniform float time,load,hush;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
float box(float x,float a,float b){float e=fwidth(x)*.75+1e-4;return smoothstep(a-e,a+e,x)*smoothstep(b+e,b-e,x);}
void main(){float X=v.x*${RN}.,ri=floor(X),rx=fract(X),Y=v.y*30.,bl=floor(Y),by=fract(Y),id=h(vec2(ri,bl)),kind=h(vec2(bl*1.3,ri+4.)),x=(rx-.1)/.8,in_=step(0.,x)*step(x,1.),busy=step(h(vec2(ri*3.1,bl*1.7)),load);
  vec3 col=vec3(.011,.015,.025)*in_*box(by,.05,.95)*(.55+.9*id);
  col+=vec3(.006,.009,.016)*in_*step(.5,fract(x*70.))*box(by,.14,.86);
  vec3 cool=vec3(.30,.52,1.),gold=vec3(1.,.66,.30),lc=id>.93?vec3(1.,.36,.16):id>.45?gold:cool;float a=0.;
  if(kind<.55){float n=floor(x*34.);float on_=step(.45,h(vec2(n+ri*31.,bl+floor(time*(1.2+3.*id)+id*9.))));a=box(fract(x*34.),.28,.72)*box(by,.60,.74)*(.05+busy*on_*.95)*step(n,26.);a+=box(fract(x*34.),.28,.72)*box(by,.34,.42)*.10;}
  else if(kind<.85){float n=floor(x*12.),fx_=fract(x*12.);col+=vec3(.016,.021,.034)*box(fx_,.08,.92)*box(by,.16,.84)*in_;float on_=step(.35,h(vec2(n+ri*17.,bl+floor(time*(2.+5.*id)))));a=box(fx_,.62,.82)*box(by,.20,.32)*(.08+busy*on_*1.1);}
  else{float full=.25+.6*(.5+.5*sin(time*(.12+.2*id)+id*40.))*(.4+.6*busy);a=box(by,.45,.58)*box(x,.06,.06+.8*full)*(.22+.5*busy)+box(by,.45,.58)*box(x,.06,.86)*.05;}
  col+=lc*a*in_;
  float wv=fract(time*.07+ri*.017)*1.2-.1-v.y,wave=exp(-wv*wv*260.);col+=vec3(1.,.62,.3)*wave*in_*.10;
  col*=smoothstep(0.,.12,v.y)*hush;float f=1.-exp(-pow(distance(cameraPosition,w)*.0150,2.));gl_FragColor=vec4(mix(col,${DEEP_GL},f),1.);${OUT}}`,
    }),
  );
  leds.position.set(0, 4.3, -19.28);
  // The catwalk along it, and the pipes that keep it cool.
  many((k) => {
    k.b(4.1, 0.09, 1.5, 0, 4.12, 0, DARK, { r: 0 });
    for (let i = 0; i < 10; i++) k.b(0.03, 0.02, 1.4, -1.9 + i * 0.42, 4.21, 0, STEEL, { r: 0 });
    for (const y of [4.72, 5.18]) k.c(0.03, 4.1, 0, y, 0.72, STEEL, { rz: Math.PI / 2, mid: true, n: 12 });
    for (const x of [-2, 0]) {
      k.c(0.035, 1.05, x, 4.2, 0.72, STEEL, { n: 12 });
      k.b(0.12, 0.5, 1.5, x, 3.72, -0.02, DARK, { r: 0, rx: 0.32 });
    }
    k.b(1.1, 0.03, 0.05, -1, 4.1, 0.72, "#fff", { lit: 1, r: 0 });
  }, 10, (i) => m4.makeTranslation((i - 4.5) * 4.1, 0, -18.1), false);
  many((k) => {
    for (const [y, r, c] of [[9.5, 0.2, "#4b5568"], [9.95, 0.14, "#b9643f"], [9.05, 0.1, STEEL]] as const) {
      k.c(r, 6.2, 0, y, 0, c, { rz: Math.PI / 2, mid: true, n: 24 });
      k.t(r + 0.02, 0.035, -2.6, y, 0, STEEL, { ry: Math.PI / 2 });
    }
    k.b(0.08, 1.6, 0.1, -2.6, 9, -0.2, DARK);
  }, 7, (i) => m4.makeTranslation((i - 3) * 6.2, 0, -18.7), false);

  /* the roof: trusses, columns, cable trays, and long lamps running away from you */
  many((k) => {
    for (const y of [0, 1.5]) k.b(46, 0.22, 0.22, 0, y, 0, DARK, { r: 0 });
    for (let i = 0; i < 23; i++) k.b(0.12, 2.5, 0.12, -22 + i * 2, -0.42, 0, DARK, { rz: i % 2 ? 0.9 : -0.9, r: 0 });
  }, 5, (i) => m4.makeTranslation(0, 11.2, -18 + i * 6.5), false);
  many((k) => {
    k.b(0.8, 11.5, 0.35, 0, 0, 0, DARK, { r: 0 });
    k.b(0.35, 11.5, 0.9, 0, 0, 0, DARK, { r: 0 });
    k.b(1.3, 0.3, 1.3, 0, 0, 0, STEEL, { r: 0 });
    for (let i = 0; i < 5; i++) k.b(0.84, 0.16, 0.39, 0, 0.4 + i * 0.34, 0, i % 2 ? "#1b1c20" : "#c9973f", { r: 0, rm: [0.6, 0.1] });
  }, 8, (i) => m4.makeTranslation(i % 2 ? 22 : -22, 0, -18 + (i >> 1) * 6.5));
  many((k) => {
    k.b(0.6, 0.03, 26, 0, 0, 0, STEEL, { r: 0 });
    for (const x of [-0.3, 0.3]) k.b(0.03, 0.2, 26, x, 0, 0, STEEL, { r: 0 });
    for (const [x, c] of [[-0.18, "#1b1d22"], [-0.06, "#8a4f36"], [0.06, "#22304a"], [0.17, "#1b1d22"]] as const) k.c(0.05, 26, x, 0.08, 0, c, { rx: Math.PI / 2, mid: true, n: 10 });
  }, 2, (i) => m4.makeTranslation(i ? 9.8 : -9.8, 10.3, -5), false);
  const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 0.07, 5), glow("#ffdfb5", 0.8), 15);
  for (let i = 0; i < 15; i++) lamps.setMatrixAt(i, m4.makeTranslation(((i % 5) - 2) * 7, 10.1, -15 + Math.floor(i / 5) * 7.2));
  S.add(lamps);

  /* the way out: a tall door with the real sky behind it, the hour and the weather where Nikita is (#1386) */
  const out = { w: { value: new THREE.Vector4(0, 0, 0, 0) }, x: { value: new THREE.Vector3(1, 0, 0) } };
  const door = new THREE.Group();
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 7.6),
    new THREE.ShaderMaterial({
      uniforms: { W: out.w, X: out.x, time: U.time },
      vertexShader: UVW,
      fragmentShader: `uniform vec4 W;uniform vec3 X;uniform float time;varying vec2 v;varying vec3 w;float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  void main(){float r1=.30+.07*sin(v.x*7.+1.)+.045*sin(v.x*17.+.4)+.02*sin(v.x*43.)+.008*sin(v.x*97.),r2=.17+.03*sin(v.x*11.)+.015*sin(v.x*29.)+.008*sin(v.x*71.);
  vec3 c=mix(vec3(1.5,.52,.16),vec3(.05,.08,.24),smoothstep(.24,.92,v.y));c+=vec3(1.3,.55,.18)*exp(-pow(distance(v*vec2(1.,1.4),vec2(.6,.46))*3.6,2.));
  vec3 plain=mix(mix(vec3(.05,.06,.12),vec3(.012,.016,.04),v.y),mix(vec3(.72,.86,.98),vec3(.2,.42,.8),smoothstep(.2,1.,v.y)),W.w);c=mix(plain,c,X.x*(1.-.75*W.x));
  float puff=n(v*vec2(2.6,5.)+time*vec2(.02,.004))*.6+n(v*vec2(6.,12.)+time*.02)*.4,edge=mix(.8,-.25,W.x);
  c=mix(c,mix(vec3(.03,.034,.05),vec3(.5,.54,.6),W.w)*(.7+.6*puff)*(1.-.75*X.y),smoothstep(edge,edge+.25,puff)*min(1.,W.x*3.));c+=vec3(.6,.68,.95)*X.z*(.3+.7*puff);
  c=mix(c,vec3(.10,.07,.13),smoothstep(.006,0.,v.y-r1)*.9);c=mix(c,vec3(.022,.024,.045),smoothstep(.006,0.,v.y-r2));vec2 q=vec2((v.x+v.y*.05)*70.,v.y*4.+time*4.);q.y+=h(vec2(floor(q.x),1.))*9.;c+=vec3(.35,.4,.5)*mix(.4,1.,W.w)*step(1.-.45*W.y,h(floor(q)))*smoothstep(.5,.1,abs(fract(q.x)-.5))*smoothstep(.4,1.,fract(q.y))*.5;
  vec2 s=vec2(v.x*26.+sin(v.y*9.+time)*.6,v.y*36.+time*2.2);c+=vec3(.7,.75,.85)*step(1.-.4*W.z,h(floor(s)))*smoothstep(.3,.08,length(fract(s)-.5));gl_FragColor=vec4(c*.62,1.);${OUT}}`,
    }),
  );
  sky.position.y = 3.8;
  const frame = parts((k) => {
    for (const x of [-3, 3]) k.b(0.6, 8.4, 1, x, 0, 0.2, DARK);
    k.b(6.6, 0.6, 1, 0, 7.8, 0.2, DARK);
    k.b(5.4, 0.9, 0.12, 0, 6.9, 0.34, STEEL, { r: 0.02 });
    for (let i = 0; i < 4; i++) k.b(5.4, 0.03, 0.14, 0, 6.98 + i * 0.22, 0.36, DARK, { r: 0.005 });
    for (const x of [-2.65, 2.65]) k.b(0.05, 6.9, 0.06, x, 0.05, 0.72, "#ffb066", { lit: 1, r: 0.01 });
  });
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 15), light({ vertexShader: UVW }, `varying vec2 v;varying vec3 w;void main(){float a=pow(max(v.y,0.),1.6)*smoothstep(0.,.2,v.x)*smoothstep(1.,.8,v.x);gl_FragColor=vec4(vec3(1.,.58,.28)*a*.16,1.);${OUT}}`));
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(0, 0.03, 7.4);
  door.add(sky, new THREE.Mesh(frame.solid, painted()), new THREE.Mesh(frame.lit!, glow("#ff9a52", 3)), spill);
  door.position.set(21.6, 0, -13.4);
  door.rotation.y = -0.7;
  S.add(door);

  /* the stations' words, lit on the floor */
  const signs: THREE.Mesh[] = [], again: (() => void)[] = [];
  for (const [i, [word, c]] of ([["Designing", "#86aaff"], ["Building", "#ffb070"], ["Checking", "#7be8c8"]] as const).entries()) {
    const cv = document.createElement("canvas"), x = cv.getContext("2d")!;
    cv.width = 1024;
    cv.height = 160;
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 8;
    const draw = () => {
      x.clearRect(0, 0, 1024, 160);
      x.font = `500 104px ${getComputedStyle(document.querySelector(".desk") ?? document.body).getPropertyValue("--ink-sans") || "Jost, sans-serif"}`;
      if ("letterSpacing" in x) x.letterSpacing = "26px";
      x.textAlign = "center";
      x.fillStyle = "#fff";
      x.fillText(word.toUpperCase(), 525, 116);
      t.needsUpdate = true;
    };
    draw();
    again.push(draw);
    const m = mesh(new THREE.PlaneGeometry(6.4, 1), new THREE.MeshBasicMaterial({ map: t, color: c, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.rotation.x = -Math.PI / 2;
    signs[i] = m;
  }
  const moveSign = (i: number, d: number) => {
    const a = at(d), m = signs[i]!;
    m.rotation.z = along(a);
    m.position.copy(a.p).addScaledVector(a.n, 2.5);
    m.position.y = 0.012;
  };
  for (const i of [0, 1, 2]) moveSign(i, LEN * (0.2 + 0.3 * i));

  /* light */
  const key = new THREE.SpotLight("#ffe2bd", 620, 60, 0.62, 0.8, 1.9);
  key.position.set(-5, 15, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 5;
  key.shadow.camera.far = 40;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = 2.4;
  S.add(key, key.target);
  const bulb = (c: string, k: number, x: number, y: number, z: number, d: number) => {
    const l = new THREE.PointLight(c, k, d, 1.8);
    l.position.set(x, y, z);
    S.add(l);
    return l;
  };
  bulb("#4f80ff", 70, -12, 5, 1, 17);
  bulb("#46e0b6", 42, 12.5, 5, -1.5, 16);
  bulb("#ff9650", 110, 18.5, 4, -10, 20);
  const warm = bulb("#ff8c45", 30, 0, 4.2, 1.6, 13);
  S.add(new THREE.HemisphereLight("#5f78a8", "#0b0c10", 0.55));
  const back = new THREE.DirectionalLight("#8fb0ff", 0.9);
  back.position.set(-4, 9, -14);
  S.add(back);

  /* dust in the air */
  const DN = 1500, dp = new Float32Array(DN * 3), dr = new Float32Array(DN);
  for (let i = 0; i < DN; i++) {
    dp.set([(Math.random() - 0.5) * 42, Math.random() * 9 + 0.3, Math.random() * 28 - 17], i * 3);
    dr[i] = Math.random();
  }
  const dg = new THREE.BufferGeometry();
  dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
  dg.setAttribute("rnd", new THREE.BufferAttribute(dr, 1));
  const dust = new THREE.Points(
    dg,
    light(
      {
        uniforms: { time: U.time, px: U.px },
        vertexShader: "attribute float rnd;uniform float time,px;varying float a;void main(){vec3 p=position;p.x+=sin(time*.09+rnd*50.)*1.1;p.y+=sin(time*.07+rnd*90.)*.7;vec4 m=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*m;gl_PointSize=px*(16.+34.*rnd*rnd)/-m.z;a=(.08+.3*rnd*rnd)*(.6+.4*sin(time*.5+rnd*60.));}",
      },
      `varying float a;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(1.,.8,.56)*a*smoothstep(.5,.0,d),1.);${OUT}}`,
    ),
  );
  dust.frustumCulled = false;
  dust.layers.set(AIRY);
  S.add(dust);

  const shaftG = new THREE.CylinderGeometry(0.35, 2.1, 9.4, 40, 1, true);
  const shaft = (c: string) =>
    new THREE.Mesh(
      shaftG,
      light({ uniforms: { c: { value: new THREE.Color(c) }, time: U.time }, vertexShader: AIR }, `varying vec2 v;varying vec3 n,p;uniform vec3 c;uniform float time;void main(){float e=pow(abs(dot(normalize(n),normalize(p)))+1e-4,2.2),a=e*pow(max(v.y,0.),1.3)*smoothstep(0.,.12,v.y)*.17*(.85+.15*sin(v.x*37.+time*.3));gl_FragColor=vec4(c*a,1.);${OUT}}`),
    );
  return {
    out, floor, load, hush, warm, dust, signs, moveSign, redraw: () => again.forEach((f) => f()), shaft };
}

/* ── the robot arms ── */

const L1 = 1.75, L2 = 1.6;
export interface Arm {
  root: THREE.Group;
  /** Puts its tool on a point in the world, tilted down by `tilt`. */
  reach(p: THREE.Vector3, tilt?: number): void;
}
/** Six-axis arms that really reach: two links solved to put the tool on a point. Every arm shares one set of parts. */
export function armMaker(): () => Arm {
  const across = { rx: Math.PI / 2, mid: true }, lengthways = { rz: Math.PI / 2, mid: true };
  const P = {
    base: parts((k) => {
      k.c(0.62, 0.14, 0, 0, 0, DARK);
      k.c(0.46, 0.42, 0, 0.14, 0, DARK, { top: 0.4 });
      k.t(0.47, 0.022, 0, 0.2, 0, "#c9973f", { rx: Math.PI / 2 });
      for (let i = 0; i < 8; i++) k.c(0.04, 0.05, Math.cos(i * 0.785) * 0.54, 0.14, Math.sin(i * 0.785) * 0.54, STEEL, { n: 6 });
    }),
    turret: parts((k) => {
      k.c(0.42, 0.34, 0, 0.5, 0, AMBER, { rm: SHOP });
      for (const z of [-0.3, 0.3]) {
        k.b(0.62, 0.62, 0.2, 0, 0.78, z, AMBER, { r: 0.09, rm: SHOP });
        k.b(0.34, 0.1, 0.02, 0, 0.9, z * 1.36, PALE, { r: 0.01 });
      }
      k.c(0.24, 0.86, 0, 1.12, 0, DARK, across);
      k.c(0.15, 0.9, 0, 1.12, 0, STEEL, across);
      k.b(0.36, 0.4, 0.42, -0.36, 0.62, 0, DARK, { r: 0.08 });
      for (let i = 0; i < 4; i++) k.b(0.02, 0.26, 0.36, -0.55, 0.68, -0.13 + i * 0.09, STEEL, { r: 0.006, sz: 0.1 });
    }),
    upper: parts((k) => {
      k.b(L1, 0.34, 0.3, L1 / 2, -0.17, 0, AMBER, { r: 0.13, rm: SHOP });
      k.b(L1 * 0.62, 0.16, 0.34, L1 / 2, -0.08, 0, DARK, { r: 0.05 });
      k.c(0.27, 0.36, 0, 0, 0, AMBER, { ...across, rm: SHOP });
      k.c(0.24, 0.5, L1, 0, 0, DARK, across);
      k.c(0.13, 0.56, L1, 0, 0, STEEL, across);
      for (let i = 0; i < 6; i++) k.c(0.018, 0.58, L1 + Math.cos(i * 1.047) * 0.18, Math.sin(i * 1.047) * 0.18, 0, STEEL, { ...across, n: 6 });
      k.c(0.035, L1 * 0.95, L1 / 2, 0.23, 0.1, DARK, lengthways);
      k.c(0.035, L1 * 0.95, L1 / 2, 0.23, -0.02, "#e8706f", lengthways);
      for (const x of [0.4, 0.9, 1.4]) k.b(0.06, 0.12, 0.26, x, 0.16, 0.04, STEEL, { r: 0.02 });
    }),
    fore: parts((k) => {
      k.b(0.62, 0.4, 0.38, 0.06, -0.2, 0, AMBER, { r: 0.12, rm: SHOP });
      k.c(0.15, L2 - 0.35, (L2 + 0.25) / 2, 0, 0, AMBER, { ...lengthways, top: 0.12, rm: SHOP });
      for (const x of [0.5, 1.2]) k.c(0.17, 0.08, x, 0, 0, STEEL, lengthways);
      k.c(0.14, 0.24, L2, 0, 0, DARK, across);
      k.b(0.24, 0.2, 0.24, -0.28, -0.1, 0, DARK, { r: 0.05 });
      k.c(0.026, 1.1, 0.85, 0.19, 0, DARK, lengthways);
    }),
    wrist: parts((k) => {
      k.c(0.1, 0.2, 0.12, 0, 0, STEEL, lengthways);
      k.c(0.15, 0.08, 0.25, 0, 0, DARK, lengthways);
      k.c(0.08, 0.26, 0.4, 0, 0, DARK, { rz: -Math.PI / 2, mid: true, top: 0.03 });
      k.c(0.03, 0.07, 0.55, 0, 0, "#ffd9a8", { ...lengthways, lit: 1 });
    }),
  };
  const body = painted(), hot = glow("#ffb066", 5), v = new THREE.Vector3();
  const piece = (n: keyof typeof P) => {
    const o = new THREE.Group(), m = new THREE.Mesh(P[n].solid, body);
    m.castShadow = m.receiveShadow = true;
    o.add(m);
    if (P[n].lit) o.add(new THREE.Mesh(P[n].lit, hot));
    return o;
  };
  return () => {
    const root = piece("base"), turret = piece("turret"), upper = piece("upper"), fore = piece("fore"), wrist = piece("wrist");
    root.add(turret);
    turret.add(upper);
    upper.position.y = 1.12;
    upper.add(fore);
    fore.position.x = L1;
    fore.add(wrist);
    wrist.position.x = L2;
    return {
      root,
      reach(p, tilt = -0.75) {
        root.worldToLocal(v.copy(p));
        turret.rotation.y = Math.atan2(-v.z, v.x);
        const r = Math.hypot(v.x, v.z) - Math.cos(tilt) * 0.58, h = v.y - 1.12 - Math.sin(tilt) * 0.58;
        const d = Math.min(L1 + L2 - 0.03, Math.max(0.5, Math.hypot(r, h)));
        const a = Math.atan2(h, r) + Math.acos(Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
        const b = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2)))) - Math.PI;
        upper.rotation.z = a;
        fore.rotation.z = b;
        wrist.rotation.z = tilt - a - b;
      },
    };
  };
}

/* ── the scanner and the shelf ── */

/** A ring gate you can see through, with a sheet of light in it. */
export function scanner(S: THREE.Scene, U: Shared): THREE.Group {
  const g = new THREE.Group();
  const p = parts((k) => {
    for (const s of [-1, 1]) {
      k.b(0.5, 3.9, 0.42, 0, 0, s * 1.72, PALE, { r: 0.14 });
      k.b(0.54, 0.5, 0.6, 0, 0, s * 1.72, DARK, { r: 0.08 });
      k.b(0.52, 0.04, 0.44, 0, 1.3, s * 1.72, DARK, { r: 0.01 });
      k.b(0.52, 0.04, 0.44, 0, 2.7, s * 1.72, DARK, { r: 0.01 });
      k.b(0.05, 3.2, 0.05, 0, 0.6, s * 1.49, "#8dffe0", { lit: 1, r: 0.01 });
      k.b(0.26, 0.3, 0.02, 0, 1.75, s * 1.72 + 0.215, "#12201f");
      for (let i = 0; i < 3; i++) k.b(0.16 - i * 0.03, 0.025, 0.01, -0.02 * i, 1.95 - i * 0.07, s * 1.72 + 0.23, "#8dffe0", { lit: 1, r: 0.004 });
    }
    k.b(0.5, 0.5, 3.86, 0, 3.6, 0, PALE, { r: 0.16 });
    k.b(0.05, 0.05, 2.9, 0, 3.57, 0, "#8dffe0", { lit: 1, r: 0.01 });
  });
  const body = new THREE.Mesh(p.solid, painted());
  body.castShadow = true;
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(2.95, 2.95),
    light({ uniforms: { time: U.time }, vertexShader: UVW }, `varying vec2 v;varying vec3 w;uniform float time;void main(){float l=.5+.5*sin(v.y*120.-time*5.),e=max(smoothstep(.12,0.,v.x),smoothstep(.88,1.,v.x));gl_FragColor=vec4(vec3(.24,1.,.8)*(.035+.03*l+e*.12),1.);${OUT}}`),
  );
  sheet.rotation.y = Math.PI / 2;
  sheet.position.y = 2.1;
  g.add(body, new THREE.Mesh(p.lit!, glow("#6fffd8", 1.5)), sheet);
  S.add(g);
  return g;
}

/** Where the shelf of finished work stands, and the size of a cubby. */
export const SHELF = { x: 12.6, z: -14.6, turn: -0.3, w: 2.55, h: 2.5 };
/** Three by three lit cubbies by the door, one for each finished job. */
export function shelf(S: THREE.Scene) {
  const g = new THREE.Group(), { w, h } = SHELF;
  const p = parts((k) => {
    for (let i = 0; i <= 3; i++) k.b(0.12, h * 3 + 0.12, 1.9, (i - 1.5) * w, 0.55, 0, "#3b2a1e", { r: 0.03, rm: [0.4, 0] });
    for (let j = 0; j <= 3; j++) k.b(w * 3 + 0.12, 0.12, 1.9, 0, 0.55 + j * h, 0, "#4a3526", { r: 0.03, rm: [0.4, 0] });
    k.b(w * 3 + 0.1, h * 3, 0.06, 0, 0.6, -0.92, "#1d1a1c", { rm: [0.7, 0] });
    k.b(w * 3 + 0.3, 0.55, 1.8, 0, 0, 0, DARK);
    for (let j = 1; j <= 3; j++) for (let i = 0; i < 3; i++) k.b(w - 0.3, 0.035, 0.05, (i - 1) * w, 0.55 + j * h - 0.05, 0.8, "#ffe0ad", { lit: 1, r: 0.01 });
    // A little brass plate under each cubby.
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) k.b(0.5, 0.07, 0.02, (i - 1) * w, 0.575 + j * h, 0.955, "#d9b26a", { r: 0.008 });
  });
  const body = new THREE.Mesh(p.solid, painted());
  body.receiveShadow = true;
  g.add(body, new THREE.Mesh(p.lit!, glow("#ffcf94", 1.7)));
  // Lit from in front of each end, far enough off that no one cubby is burnt out.
  for (const [x, y] of [[-2.6, 6.6], [2.6, 2.6]] as const) {
    const l = new THREE.PointLight("#ffd6a6", 26, 11, 1.7);
    l.position.set(x, y, 3.6);
    g.add(l);
  }
  g.position.set(SHELF.x, 0, SHELF.z);
  g.rotation.y = SHELF.turn;
  S.add(g);
}

/* ── what moves about the hall ── */

export interface Drone {
  g: THREE.Group;
  claw: THREE.Group;
  rotors: THREE.Object3D[];
  line: THREE.Object3D;
}
/** A four-rotor carrier with a claw on a line: it takes finished work from the end of the belt to the shelf. */
export function droneMaker(U: Shared): () => Drone {
  const body = parts((k) => {
    k.b(0.62, 0.2, 0.62, 0, 0, 0, PALE, { r: 0.09 });
    k.b(0.46, 0.08, 0.46, 0, 0.18, 0, DARK, { r: 0.03 });
    k.c(0.16, 0.14, 0, -0.12, 0, DARK);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2, x = Math.cos(a), z = Math.sin(a);
      k.b(0.72, 0.07, 0.1, x * 0.58, 0.08, z * 0.58, DARK, { ry: -a, r: 0.02 });
      k.c(0.08, 0.2, x * 0.92, 0.04, z * 0.92, STEEL);
      k.t(0.4, 0.022, x * 0.92, 0.18, z * 0.92, AMBER, { rx: Math.PI / 2, rm: SHOP });
    }
    k.b(0.3, 0.03, 0.02, 0, 0.09, 0.31, "#ffcf87", { lit: 1, r: 0 });
    for (const x of [-0.24, 0.24]) k.b(0.05, 0.03, 0.02, x, 0.09, -0.31, "#ff6a4a", { lit: 1, r: 0 });
  }), claw = parts((k) => {
    k.c(0.12, 0.09, 0, 0, 0, STEEL);
    k.t(0.34, 0.025, 0, 0, 0, STEEL, { rx: Math.PI / 2 });
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      k.b(0.3, 0.04, 0.05, Math.cos(a) * 0.2, 0, Math.sin(a) * 0.2, DARK, { ry: -a, r: 0.01 });
      k.b(0.05, 0.3, 0.06, Math.cos(a) * 0.4, -0.24, Math.sin(a) * 0.4, AMBER, { ry: -a, rz: 0.2, r: 0.015, rm: SHOP });
    }
  });
  const paint = painted(), lit = glow("#fff", 2.4), blade = new THREE.CircleGeometry(0.38, 40).rotateX(-Math.PI / 2);
  lit.vertexColors = true;
  const blur = light({ uniforms: { time: U.time }, vertexShader: "varying vec2 v;void main(){v=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}" }, `varying vec2 v;uniform float time;void main(){float d=length(v)*2.,a=atan(v.y,v.x)+time*31.;gl_FragColor=vec4(vec3(.55,.62,.75)*(.05+.13*pow(abs(cos(a))+1e-4,8.))*smoothstep(1.,.9,d)*smoothstep(.08,.2,d),1.);${OUT}}`);
  const cord = new THREE.CylinderGeometry(0.012, 0.012, 1, 6).translate(0, -0.5, 0), wire = new THREE.MeshStandardMaterial({ color: STEEL, metalness: 1, roughness: 0.3 });
  return () => {
    const g = new THREE.Group(), c = new THREE.Group(), line = new THREE.Mesh(cord, wire), top = new THREE.Mesh(body.solid, paint), grip = new THREE.Mesh(claw.solid, paint);
    top.castShadow = grip.castShadow = true;
    c.add(grip);
    const rotors = [0, 1, 2, 3].map((i) => {
      const r = new THREE.Mesh(blade, blur), a = Math.PI / 4 + (i * Math.PI) / 2;
      r.position.set(Math.cos(a) * 0.92, 0.23, Math.sin(a) * 0.92);
      return r;
    });
    g.add(top, new THREE.Mesh(body.lit!, lit), line, c, ...rotors);
    return { g, claw: c, line, rotors };
  };
}

export interface Cart {
  g: THREE.Group;
  load: THREE.Group;
  /** Lit in the colour of the job it feeds. */
  glow: THREE.MeshBasicMaterial;
}
/** A low cart that brings parts across the floor to the arms of a job being worked on. */
export function cartMaker(): () => Cart {
  const base = parts((k) => {
    k.b(0.95, 0.2, 1.3, 0, 0.07, 0, DARK, { r: 0.07 });
    k.b(0.99, 0.06, 1.34, 0, 0.12, 0, AMBER, { r: 0.03, rm: SHOP });
    k.b(0.8, 0.04, 1.1, 0, 0.27, 0, STEEL, { r: 0.01 });
    for (const x of [-0.4, 0.4]) for (const z of [-0.42, 0.42]) k.c(0.1, 0.09, x, 0.1, z, "#15171c", { rz: Math.PI / 2, mid: true, n: 20 });
    k.c(0.06, 0.1, 0.32, 0.31, -0.45, DARK);
  }), bin = parts((k) => {
    k.b(0.7, 0.05, 0.8, 0, 0.32, 0, DARK);
    for (const x of [-0.34, 0.34]) k.b(0.04, 0.26, 0.8, x, 0.32, 0, STEEL, { r: 0.01 });
    for (const z of [-0.39, 0.39]) k.b(0.7, 0.26, 0.04, 0, 0.32, z, STEEL, { r: 0.01 });
  }), bits = parts((k) => {
    for (let i = 0; i < 12; i++) k.b(0.15, 0.15, 0.15, ((i % 4) - 1.5) * 0.155, 0.4 + (i % 3) * 0.05, (Math.floor(i / 4) - 1) * 0.22, PALE, { ry: i * 0.7, rz: i * 0.4, r: 0.02, lit: 1 });
  });
  const paint = painted(), lamp = new THREE.BoxGeometry(0.7, 0.03, 0.02);
  return () => {
    const g = new THREE.Group(), load = new THREE.Group(), m = glow("#ffb070"), body = new THREE.Mesh(base.solid, paint), front = new THREE.Mesh(lamp, m);
    front.position.set(0, 0.22, 0.66);
    body.castShadow = true;
    load.add(new THREE.Mesh(bin.solid, paint), new THREE.Mesh(bits.lit!, m));
    g.add(body, front, load);
    return { g, load, glow: m };
  };
}
