import * as THREE from "three";

/**
 * The weather round the house (#1358, skyNow.ts): rain and snow falling over the street, the courtyards and the roofs,
 * and snow lying on them. Never inside: every drop over the home's own rooms, the Gym or the package room is left out,
 * though the house is drawn without its ceiling. One draw call for all that falls, moved entirely on the GPU, and none
 * at all in dry weather; lying snow is a tint in the surroundings' own materials.
 */

/** How far out things fall (world units from the middle of the home), and how high over its floor they start. */
const REACH = 18, TOP = 5;

const FALL_VS = `
attribute vec4 aSeed;
attribute float aK;
uniform float uT;
uniform float uRain;
uniform float uSnow;
uniform vec2 uDrift;
uniform float uFloor;
uniform float uPx;
uniform vec4 uDry[DRY];
varying vec2 vP;
varying float vA;
varying float vSnow;
void main(){
  float snow=aK<uSnow?1.:0.;
  vSnow=snow;
  vP=position.xy;
  float H=${TOP.toFixed(1)}-uFloor;
  float speed=mix(8.5+aSeed.w*2.5,0.75+aSeed.w*0.45,snow);
  float f=fract(aSeed.z+uT*speed/H);
  vec2 blow=uDrift*mix(1.,0.55,snow);
  // Wrapped round the home, so the wind never blows the sky empty.
  vec2 q=aSeed.xy*2.-1.+blow*(f*H/speed)/${REACH.toFixed(1)};
  q=mod(q+1.,2.)-1.;
  vec3 p=vec3(q.x*${REACH.toFixed(1)},${TOP.toFixed(1)}-f*H,q.y*${REACH.toFixed(1)});
  p.x+=snow*0.12*sin(uT*0.9*(0.6+aSeed.w)+aSeed.z*40.);
  p.z+=snow*0.12*cos(uT*0.7*(0.6+aSeed.w)+aSeed.x*40.);
  vA=(aK<uRain+uSnow?1.:0.)*smoothstep(0.,0.12,f)*smoothstep(1.,0.97,f)*smoothstep(1.,0.75,length(q));
  p+=vec3(modelMatrix[3]);
  for(int i=0;i<DRY;i++){vec4 b=uDry[i];if(p.x>b.x&&p.z>b.y&&p.x<b.z&&p.z<b.w)vA=0.;}
  vec4 c=viewMatrix*vec4(p,1.);
  float depth=max(0.1,-c.z);
  // Nothing big drifts across the lens.
  vA*=smoothstep(3.,7.,depth);
  vec2 along=normalize((viewMatrix*vec4(blow.x,-speed,blow.y,0.)).xy+vec2(0.,-1e-4));
  vec2 side=vec2(-along.y,along.x);
  // At least a pixel and a half wide, the light it would have had spread over it, so far drops don't twinkle.
  float want=mix(0.0085,0.022+aSeed.w*aSeed.w*0.03,snow),least=1.5*uPx*depth,w=max(want,least);
  vA*=mix(max(0.45,want/w),want/w,snow);
  float len=mix(0.34+0.24*aSeed.w,w,snow);
  c.xy+=side*position.x*w+along*position.y*len;
  gl_Position=vA<=0.?vec4(2.,2.,2.,1.):projectionMatrix*c;
}`;
const FALL_FS = `
uniform float uDay;
varying vec2 vP;
varying float vA;
varying float vSnow;
void main(){
  float a=mix((1.-abs(vP.x))*(1.-vP.y*vP.y)*0.6,smoothstep(1.,0.3,length(vP)),vSnow);
  vec3 c=mix(mix(vec3(0.62,0.7,0.86),vec3(0.8,0.85,0.92),uDay),mix(vec3(0.86,0.9,1.),vec3(1.),uDay),vSnow);
  gl_FragColor=vec4(c,a*vA);
}`;

export interface Dry {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** What falls: how many of its drops show is how hard it comes down. */
export class Falling {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private n: number;

  constructor(centre: [number, number], floor: number, dry: Dry[], phone: boolean) {
    const n = (this.n = phone ? 1600 : 5200);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const seed = new Float32Array(n * 4), k = new Float32Array(n);
    let s = 23;
    const rnd = () => ((s = (s * 16807) % 2147483647), s / 2147483647);
    for (let i = 0; i < n * 4; i++) seed[i] = rnd();
    for (let i = 0; i < n; i++) k[i] = (i + 0.5) / n;
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 4));
    g.setAttribute("aK", new THREE.InstancedBufferAttribute(k, 1));
    g.instanceCount = 0;
    const boxes = dry.length ? dry : [{ x0: 0, z0: 0, x1: 0, z1: 0 }];
    const m = new THREE.ShaderMaterial({
      defines: { DRY: boxes.length },
      uniforms: {
        uT: { value: 0 }, uRain: { value: 0 }, uSnow: { value: 0 }, uDay: { value: 0 }, uPx: { value: 0.001 }, uFloor: { value: floor }, uDrift: { value: new THREE.Vector2() },
        uDry: { value: boxes.map((b) => new THREE.Vector4(b.x0, b.z0, b.x1, b.z1)) },
      },
      vertexShader: FALL_VS,
      fragmentShader: FALL_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.position.set(centre[0], 0, centre[1]);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    this.mesh.visible = false;
  }

  /** `px` is a pixel's height at one unit's distance. */
  update(t: number, rain: number, snow: number, drift: readonly [number, number], day: number, px: number) {
    // Even light rain is plainly rain: the first drops count for more than the last.
    const all = Math.min(1, rain + snow), show = all > 0.005 ? 0.25 * Math.min(1, all * 10) + 0.75 * all : 0;
    this.mesh.visible = show > 0;
    if (!show) return;
    const u = this.mesh.material.uniforms;
    this.mesh.geometry.instanceCount = Math.ceil(show * this.n);
    u.uT!.value = t;
    u.uSnow!.value = (show * snow) / (rain + snow);
    u.uRain!.value = show - u.uSnow!.value;
    u.uDrift!.value.set(...drift);
    u.uDay!.value = day;
    u.uPx!.value = px;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * The weather on what is under `root`: snow lying (whatever faces up turns white, thinly at first, and the water stays
 * water), and fog, thicker the further from the home at `centre` and the further below its floor, so the rooms stay
 * clear from wherever they are looked at. Worked out in the materials already there, so it costs no draw call. Call it
 * before the first frame (it writes the shaders); then set the values, snow and fog 0 to 1.
 */
export function outdoors(root: THREE.Object3D, centre: [number, number]): { snow: { value: number }; fog: { value: number }; haze: THREE.Color } {
  const uSnow = { value: 0 }, uFog = { value: 0 }, uHaze = { value: new THREE.Color() }, uHome = { value: new THREE.Vector2(...centre) };
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (!mat || Array.isArray(mat) || done.has(mat) || mat.transparent || !(mat instanceof THREE.MeshBasicMaterial) || !mat.vertexColors) return;
    done.add(mat);
    // What the material already does stays (the hold-back of #1076, surroundings.ts, which this once wiped out): it is
    // written last, right before the final line, so the snow and the fog are held back too.
    const was = mat.onBeforeCompile, wasKey = mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, gl) => {
      Object.assign(sh.uniforms, { uSnow, uFog, uHaze, uHome });
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSn;").replace("#include <project_vertex>", "#include <project_vertex>\nvec4 snw=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nsnw=instanceMatrix*snw;\n#endif\nvSn=(modelMatrix*snw).xyz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSn;\nuniform float uSnow;\nuniform float uFog;\nuniform vec3 uHaze;\nuniform vec2 uHome;\nfloat snH(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\nfloat snN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(snH(i),snH(i+vec2(1.,0.)),f.x),mix(snH(i+vec2(0.,1.)),snH(i+vec2(1.,1.)),f.x),f.y);}")
        .replace(
          "#include <opaque_fragment>",
          `if(uSnow>0.){
  vec3 sn=normalize(cross(dFdx(vSn),dFdy(vSn)));
  float lies=smoothstep(0.75,0.95,abs(sn.y))*(1.-smoothstep(1.35,1.7,diffuseColor.b/max(0.001,diffuseColor.r)));
  float patchy=0.35*snN(vSn.xz*0.35)+0.35*snN(vSn.xz*1.9)+0.3*snN(vSn.xz*7.1);
  // A thin dusting that thickens evenly: soft edges, or it reads as camouflage.
  float bare=0.8-1.5*sqrt(uSnow);
  float cover=lies*smoothstep(bare,bare+0.6,patchy);
  outgoingLight=mix(outgoingLight,SNOW_LIT*(0.9+0.1*patchy),cover*0.92);
}
float thick=uFog*(1.2*smoothstep(5.,26.,length(vSn.xz-uHome))+0.7*smoothstep(-0.4,-5.,vSn.y));
outgoingLight=mix(outgoingLight,uHaze,1.-exp(-1.6*thick));
#include <opaque_fragment>`.replace("SNOW_LIT", "(vec3(0.86,0.9,0.97)*max(diffuse.r,max(diffuse.g,diffuse.b)))"),
        );
      was.call(mat, sh, gl);
    };
    mat.customProgramCacheKey = () => `haven-outdoors ${wasKey}`;
  });
  return { snow: uSnow, fog: uFog, haze: uHaze.value };
}

/**
 * What is seen in the window glass, drawn in the panes' own material: no draw call of its own. Clouds as many as are
 * reported, one sky across all the panes; the room's sheen on the glass, which slides as you look round and turns the
 * pane pale at a slant; rain running down it and snow falling past.
 */
export function throughPanes(mat: THREE.MeshBasicMaterial): { set(t: number, rain: number, snow: number): void; sky(cloud: number, blown: readonly [number, number], day: number): void } {
  const u = { uPaneT: { value: 0 }, uPaneRain: { value: 0 }, uPaneSnow: { value: 0 }, uPaneCloud: { value: 0 }, uPaneDay: { value: 0 }, uPaneBlown: { value: new THREE.Vector2() } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vPane;\nvarying vec3 vPaneAt;").replace("#include <project_vertex>", "#include <project_vertex>\nvPane=uv;\n#ifdef USE_INSTANCING\nvPane+=floor(fract(instanceMatrix[3].xz*vec2(3.17,5.41))*37.);\nvPaneAt=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;\n#else\nvPaneAt=(modelMatrix*vec4(transformed,1.)).xyz;\n#endif");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vPane;\nuniform float uPaneT;\nuniform float uPaneRain;\nuniform float uPaneSnow;\nvarying vec3 vPaneAt;\nuniform float uPaneCloud;\nuniform float uPaneDay;\nuniform vec2 uPaneBlown;\nfloat pnH(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}\nfloat pnN(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(pnH(i),pnH(i+vec2(1.,0.)),f.x),mix(pnH(i+vec2(0.,1.)),pnH(i+vec2(1.,1.)),f.x),f.y);}")
      .replace(
        "#include <opaque_fragment>",
        `vec3 paneN=normalize(cross(dFdx(vPaneAt),dFdy(vPaneAt))),paneV=normalize(vPaneAt-cameraPosition);
{
  // The sky lies far behind the glass, so it moves with the eye, not with the pane.
  vec2 sk=vec2(vPaneAt.x+vPaneAt.z,vPaneAt.y*1.9)+vec2(paneV.x+paneV.z,paneV.y)*1.4+uPaneBlown*vec2(9.,2.);
  float puff=0.55*pnN(sk*0.9)+0.28*pnN(sk*2.1+7.)+0.17*pnN(sk*4.7+3.);
  float edge=0.66-0.34*uPaneCloud;
  float cl=smoothstep(edge,edge+0.26,puff);
  outgoingLight=mix(outgoingLight,outgoingLight*0.45+vec3(0.5,0.52,0.55)*(0.03+0.97*uPaneDay)*(1.-0.45*uPaneCloud),cl*(0.75-0.35*uPaneCloud));
  // The sheen: two soft slanted bands, and the glass paler the more it is seen from the side.
  float slant=fract((vPaneAt.x+vPaneAt.z)*0.55+vPaneAt.y*0.42+(paneV.x-paneV.z)*0.9);
  float band=smoothstep(0.1,0.16,slant)*smoothstep(0.42,0.36,slant)+0.6*smoothstep(0.5,0.53,slant)*smoothstep(0.62,0.59,slant);
  float side=pow(1.-abs(dot(paneN,paneV)),3.);
  outgoingLight+=vec3(0.8,0.88,1.)*(0.06*band+0.22*side)*(0.1+0.9*uPaneDay);
}
if(uPaneRain>0.){
  float col=floor(vPane.x*22.),k=pnH(vec2(col,3.));
  float y=vPane.y*1.6+uPaneT*(0.5+k*0.9)+k*9.;
  float on=step(1.-uPaneRain*0.8-0.1,pnH(vec2(col,floor(y))));
  float x=fract(vPane.x*22.)-0.5;
  outgoingLight+=vec3(0.42,0.48,0.58)*on*exp(-x*x*26.)*pow(fract(y),0.35)*smoothstep(1.,0.6,fract(y))*0.55;
}
if(uPaneSnow>0.)for(int i=0;i<2;i++){
  float n=i==0?5.:9.;
  vec2 q=vec2(vPane.x*n+0.25*sin(uPaneT*0.8+vPane.y*4.),vPane.y*n+uPaneT*(i==0?0.9:0.7));
  vec2 c=floor(q),o=vec2(pnH(c+1.7),pnH(c+4.1))*0.6+0.2;
  outgoingLight+=vec3(0.75,0.8,0.9)*step(1.-uPaneSnow*0.8-0.15,pnH(c))*smoothstep(0.17,0.05,length(fract(q)-o))*0.6;
}
#include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => "haven-pane";
  return {
    set(t, rain, snow) {
      u.uPaneT.value = t;
      u.uPaneRain.value = rain;
      u.uPaneSnow.value = snow;
    },
    sky(cloud, blown, day) {
      u.uPaneCloud.value = cloud;
      u.uPaneBlown.value.set(blown[0], blown[1]);
      u.uPaneDay.value = day;
    },
  };
}

/**
 * Lightning: a soft flash every ten to thirty seconds while thunder is reported, up and gone in half a second, never a
 * strobe. 0 to 1 at a moment (s).
 */
export function flashAt(t: number): number {
  const slot = Math.floor(t / 20), at = slot * 20 + 3 + 14 * (Math.abs(Math.sin(slot * 91.7)) % 1);
  const d = t - at;
  return d < 0 || d > 0.6 ? 0 : d < 0.06 ? d / 0.06 : (1 - (d - 0.06) / 0.54) ** 2;
}
