import * as THREE from "three";
import { V, clamp, lerp, rnd } from "@ceo/engine/web/home/leaves.ts";
import { smooth, type Toy } from "./plantProps.ts";

/**
 * The big effects of the acted tales (#1352, Nikita 2026-12-23: "a little bit more of a spectacle"): a sky that lives
 * behind the pedestal, sparks and smoke by the hundred, a flood, lightning, fireworks. Like the toys, all of it is a
 * function of the tale's own time `s`, worked out in shaders, so it holds still on a pause and costs little to draw.
 */

/* ── sparks: one cloud of points thrown, spun or sprayed ── */
export interface SparkOptions {
  n: number;
  at?: THREE.Vector3;
  /** Born anywhere in a box this big round `at`. */
  box?: [number, number, number];
  dir?: [number, number, number];
  /** 0 a needle, 1 every way. */
  spread?: number;
  speed?: number;
  gravity?: number;
  drag?: number;
  /** Turns round the plinth, radians a second. */
  swirl?: number;
  wander?: number;
  life?: number;
  /** How long the births take, for one throw; a loop spreads them over a life. */
  over?: number;
  loop?: boolean;
  size?: number;
  /** Grows by this much over its life. */
  swell?: number;
  colors?: [number, number, number];
  shape?: "glow" | "paper" | "star" | "smoke" | "leaf";
  opacity?: number;
  floor?: number;
}
const SHAPES = { glow: 0, paper: 1, star: 2, smoke: 3, leaf: 4 } as const;
const SPARK_V = `
  attribute vec4 aR; attribute vec4 aQ;
  uniform vec3 uAt,uBox,uDir,uA,uB,uC; uniform float uS,uSpread,uSpeed,uG,uDrag,uSwirl,uWander,uLife,uOver,uLoop,uSize,uSwell,uPx,uFloor,uOp;
  varying vec4 vCol; varying float vSpin,vAge;
  void main(){
    float life=uLife*(.65+.7*aR.w), t=uS-aR.x*(uLoop>.5?life:uOver);
    float live=step(0.,t); if(uLoop>.5) t=mod(max(t,0.),life); else live*=step(t,life);
    float age=clamp(t/life,0.,1.);
    float th=aQ.x*6.2832, c=aQ.y*2.-1., q=sqrt(1.-c*c);
    vec3 way=normalize(uDir+uSpread*vec3(q*cos(th),c,q*sin(th))+1e-4);
    float run=uDrag>0.?(1.-exp(-uDrag*t))/uDrag:t;
    vec3 p=uAt+uBox*(vec3(aR.y,aR.z,aQ.z)-.5)+way*uSpeed*(.45+aQ.w)*run-vec3(0.,.5*uG*t*t,0.);
    p+=uWander*age*vec3(sin(t*3.1+aR.y*40.),.6*sin(t*2.3+aR.z*40.),cos(t*2.7+aQ.z*40.));
    float a=uSwirl*t*(.7+.6*aR.y), s=sin(a), k=cos(a); p.xz=mat2(k,-s,s,k)*p.xz;
    float down=step(p.y,uFloor); p.y=max(p.y,uFloor+.004*aR.y);
    vec4 mv=modelViewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
    gl_PointSize=live*uSize*(.55+.9*aQ.z)*(1.+uSwell*age)*uPx/-mv.z;
    vec3 col=age<.45?mix(uA,uB,age/.45):mix(uB,uC,(age-.45)/.55);
    vCol=vec4(col,uOp*smoothstep(0.,.06,age)*(1.-smoothstep(.62,1.,age))); vSpin=aR.y*6.28+t*(2.+6.*aR.z)*(1.-down); vAge=age;
  }`;
const SPARK_F = `
  uniform float uShape,uS; varying vec4 vCol; varying float vSpin,vAge;
  void main(){
    vec2 q=gl_PointCoord*2.-1.; float d=length(q),a=0.; vec3 c=vCol.rgb;
    if(uShape<.5){ a=exp(-d*d*4.5)*(1.-smoothstep(.8,1.,d)); c+=c*exp(-d*d*26.)*1.6; }
    else if(uShape<1.5){ float s=sin(vSpin),k=cos(vSpin); q=mat2(k,-s,s,k)*q; q.y/=max(.16,abs(sin(vSpin*1.7))); a=step(abs(q.x),.62)*step(abs(q.y),.42); c*=.55+.6*abs(sin(vSpin*1.7)); }
    else if(uShape<2.5){ float r=.045/(abs(q.x)*abs(q.y)*14.+.05)*max(0.,1.-d); a=clamp(r+exp(-d*d*16.),0.,1.)*(.55+.45*sin(vSpin*2.)); }
    else if(uShape<3.5){ a=pow(max(0.,1.-d),1.4)*(.8+.2*sin(q.x*5.+vSpin)*sin(q.y*6.-vSpin)); }
    else { float s=sin(vSpin),k=cos(vSpin); q=mat2(k,-s,s,k)*q; float f=.3+.7*abs(sin(vSpin*1.3)); a=1.-smoothstep(.0,.06,abs(q.x)/f-.5*(1.-q.y*q.y)); c*=(.62+.5*f)*(1.-.35*exp(-q.x*q.x*400.)); }
    a*=vCol.a; if(a<.006) discard;
    gl_FragColor=vec4(c,a);
    #include <colorspace_fragment>
  }`;
/** The cloud, and `set(s, on)`: `on` 0 to 1 is how much of it shows. `at` and `dir` may be moved while it runs. */
export function sparks(o: SparkOptions) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(o.n * 4), b = new Float32Array(o.n * 4), col = o.colors ?? [0xffffff, 0xffd58a, 0xff8a30];
  for (let i = 0; i < o.n * 4; i++) { a[i] = rnd(); b[i] = rnd(); }
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(o.n * 3), 3));
  g.setAttribute("aR", new THREE.BufferAttribute(a, 4));
  g.setAttribute("aQ", new THREE.BufferAttribute(b, 4));
  const solid = o.shape === "paper" || o.shape === "leaf" || o.shape === "smoke", v = (x: number) => ({ value: x }), c = (x: number) => ({ value: new THREE.Color(x) });
  const u = {
    uS: v(0), uAt: { value: (o.at ?? V(0, 0, 0)).clone() }, uBox: { value: V(...(o.box ?? [0, 0, 0])) }, uDir: { value: V(...(o.dir ?? [0, 1, 0])) }, uSpread: v(o.spread ?? 1), uSpeed: v(o.speed ?? 0.4), uG: v(o.gravity ?? 0),
    uDrag: v(o.drag ?? 0), uSwirl: v(o.swirl ?? 0), uWander: v(o.wander ?? 0), uLife: v(o.life ?? 1.5), uOver: v(o.over ?? 0.1), uLoop: v(o.loop ? 1 : 0), uSize: v(o.size ?? 0.03), uSwell: v(o.swell ?? 0), uPx: v(900), uFloor: v(o.floor ?? -9),
    uOp: v(1), uA: c(col[0]), uB: c(col[1]), uC: c(col[2]), uShape: v(SHAPES[o.shape ?? "glow"]),
  };
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: SPARK_V, fragmentShader: SPARK_F, transparent: true, depthWrite: false, blending: solid ? THREE.NormalBlending : THREE.AdditiveBlending }));
  m.frustumCulled = false;
  m.renderOrder = solid ? 8 : 9;
  const px = new THREE.Vector2();
  m.onBeforeRender = (gl, _s, cam) => { u.uPx.value = (gl.getDrawingBufferSize(px).y / 2) * cam.projectionMatrix.elements[5]!; };
  const op = o.opacity ?? 1;
  return { m, at: u.uAt.value, dir: u.uDir.value, set(s: number, on = 1) { m.visible = on > 0.004 && s >= 0; u.uS.value = s; u.uOp.value = op * on; } };
}
/** Sparks as a toy: thrown once when it comes on, or running for as long as it is. */
export function sparkle(o: SparkOptions, on: (s: number) => number = () => 1): Toy {
  const g = new THREE.Group(), p = sparks(o);
  g.add(p.m);
  return { g, step: (s) => p.set(s, on(s)) };
}

/* ── the sky behind it all: painted light on the curtain, black where there is nothing ── */
export interface Sky {
  /** Colours high up and along the ground. */
  top: number; low: number;
  cloud: number; tone: number;
  stars: number;
  aurora: number; glow: number;
  /** The sun or the moon: where, how big, how bright, and the rays round it. */
  x: number; y: number; r: number; disc: number; rays: number; sun: number;
  /** Light through water. */
  water: number;
  /** Heat and embers from below. */
  heat: number;
  /** How fast the clouds go. */
  gale: number;
  /** The country along the horizon: how high it stands, and how much of it is peaks, trees and towers. */
  land: number; peak: number; wood: number; town: number;
}
export const DARK: Sky = { top: 0, low: 0, cloud: 0, tone: 0x8899bb, stars: 0, aurora: 0, glow: 0x6fe8b0, x: 0, y: 0.3, r: 0.1, disc: 0, rays: 0, sun: 0xffd9a0, water: 0, heat: 0, gale: 0.02, land: 0.16, peak: 0, wood: 0, town: 0 };
const SKY_F = `
  uniform float uT,uK,uFlash,uCloud,uStars,uAurora,uR,uDisc,uRays,uWater,uHeat,uDrift,uLand,uPeak,uWood,uTown; uniform vec3 uFrame; uniform vec2 uAt; uniform vec3 uTop,uLow,uTone,uGlow,uSun; varying vec2 vP,vW;
  float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p=p*2.03+7.1;a*=.5;}return s;}
  // One line of country against the sky, l 0 far or 1 near: x along it, its height; w is the lit windows' cell.
  float ridge(float x,float l,out vec2 w){
    float s=l*13.7, a=n(vec2(x*1.7+s,1.))*.62+n(vec2(x*4.3+s,4.))*.26;
    float k=1.-abs(2.*n(vec2(x*1.5+s+3.,7.))-1.); k=k*k*.95+.3*k*(1.-abs(2.*n(vec2(x*5.1+s,9.))-1.));
    float b=mix(a,k*1.25+.16*n(vec2(x*13.+s,2.))+.05*n(vec2(x*37.+s,6.)),uPeak), u=x*mix(25.,15.,l)+s, i=floor(u), v=x*mix(9.,6.,l)+s, j=floor(v), g=abs(fract(v)-.5), q=h(vec2(j,3.));
    b+=uWood*.34*(1.-abs(fract(u)-.5)*2.)*(.35+.65*h(vec2(i,2.)));
    float tower=q>.42&&g<.27?.28+.55*h(vec2(j,5.))+(q>.62?max(0.,1.-g/.27)*.36:step(.5,fract(fract(v)*13.))*.05):.2+.05*step(.5,fract(v*5.));
    w=vec2(fract(v)*9.,j);
    return uLand*mix(b,b*.45+tower,uTown)*mix(.5,.3,l);
  }
  void main(){
    vec2 p=vP; float up=clamp((p.y+.4)/1.4,0.,1.);
    vec3 c=mix(uLow,uTop,pow(up,.8));
    float cl=0.; if(uCloud>.01){ vec2 q=vec2(p.x*1.3+uDrift,p.y*2.4); cl=smoothstep(.38,.85,fbm(q+fbm(q*1.7-uDrift*.6)*.9))*uCloud; }
    vec2 d=p-uAt; float r=length(d);
    if(uDisc+uRays>.01){
      float disc=1.-smoothstep(uR*mix(.2,.94,smoothstep(.05,.13,uR)),uR*1.04,r), halo=exp(-max(0.,r-uR)*5.5);
      c+=uSun*(disc*(1.-.55*cl)+halo*.55)*uDisc;
      float a=atan(d.y,d.x), ray=pow(.5+.5*sin(a*7.+1.7*sin(a*2.+uT*.07)+uT*.13+2.*n(d/max(r,.001)*2.+5.+uT*.1)),2.)*(.25+.75*pow(.5+.5*sin(a*13.+1.4*sin(a*3.-uT*.05)-uT*.21),1.5))*smoothstep(uR*.7,uR*1.6+.16,r)*1.25;
      c+=uSun*ray*exp(-r*1.25)*uRays*.85;
      c+=uSun*cl*exp(-r*2.2)*.6*uDisc;
    }
    c=mix(c,c*.35+uTone*(.28+.5*up),cl*.75);
    if(uStars>.01){ vec2 g=p*26.; vec2 i=floor(g); float s=h(i); vec2 o=fract(g)-vec2(.2+.6*h(i+3.),.2+.6*h(i+8.)); c+=vec3(.9,.95,1.)*step(.8,s)*exp(-dot(o,o)*190.)*(.6+.6*sin(uT*(1.+3.*s)+s*50.))*1.7*uStars*smoothstep(-.35,.1,p.y)*(1.-cl); }
    if(uAurora>.01) for(int k=0;k<3;k++){ float f=float(k), y=.18+f*.17+.14*sin(p.x*2.1+uT*.22+f*2.)+.09*fbm(vec2(p.x*3.+uT*.1,f)); float b=p.y-y; c+=mix(uGlow,uGlow.brg,f*.35)*(b>0.?exp(-b*4.2):exp(b*26.))*(.45+.55*n(vec2(p.x*22.+uT*.5,f*5.)))*uAurora*.55; }
    if(uWater>.01){ vec2 q=p*4.2; float w=0.; for(int k=0;k<3;k++){ float f=float(k); q+=vec2(sin(q.y*1.3+uT*.8+f),cos(q.x*1.2-uT*.7+f*2.)); w+=pow(1.-abs(sin(q.x+q.y)*.5+.5-.5)*2.,6.); } c+=vec3(.12,.5,.8)*(.25+w*.42)*uWater*(.45+.55*up); }
    if(uHeat>.01){ float f=fbm(vec2(p.x*3.2,p.y*2.3-uT*.75)); c+=vec3(1.5,.42,.07)*smoothstep(.25,.95,f+.55-up*1.75)*uHeat; }
    c+=vec3(.62,.72,1.)*uFlash*(.25+.75*cl+.2*up);
    // The country in front of it: a far line in the haze, a near one almost black, mist lying between.
    float y=vW.y*uFrame.z-.015; vec2 w; vec3 mist=mix(uLow,uTone,.12*uCloud)+vec3(1.,.4,.1)*uHeat*.25;
    float far=ridge(p.x+.37,0.,w)+.045, near=ridge(p.x-1.9,1.,w)+.012;
    float in1=1.-smoothstep(far-.004,far+.004,y), in2=1.-smoothstep(near-.004,near+.004,y);
    c=mix(c,mix(uLow,uTop,.45)*.34+mist*.42*exp(-max(0.,y)*7.)+uFlash*.05,in1);
    float snow=smoothstep(.0,.05,y-far*.62+.05*n(vec2(p.x*30.,y*9.)))*smoothstep(.12,.3,far)*uPeak*(1.-clamp(uHeat,0.,1.)); c+=mix(uTone,uLow,.45)*snow*in1*.34*(.55+.45*n(vec2(p.x*22.,y*30.)));
    c=mix(c,uLow*.07+uTop*.06+mist*.2*exp(-max(0.,y)*20.),in2);
    if(uTown>.01){ float row=y*46., on=step(.8,h(vec2(floor(w.x),w.y*7.+floor(row))))*step(.3,fract(w.x))*step(.35,fract(row))*step(y,near-.03)*step(.42,h(vec2(w.y,3.)))*step(abs(fract(w.x/9.)-.5),.2); c+=vec3(1.,.62,.25)*on*in2*uTown*.75; }
    float edge=(1.-smoothstep(.95,2.1,abs(vW.x)))*smoothstep(0.,.012,vW.y)*(1.-smoothstep(2.3,2.7,vW.y));
    gl_FragColor=vec4(c*edge*uK,1.);
    #include <colorspace_fragment>
  }`;
const HUES = ["top", "low", "tone", "glow", "sun"] as const, NUMS = ["cloud", "stars", "aurora", "x", "y", "r", "disc", "rays", "water", "heat", "land", "peak", "wood", "town"] as const;
/** Hung from `foot` up, and laid out for a frame `h` tall round `y`: -0.35 is its bottom edge, 0.95 its top. */
export function skyline(foot: number, y: number, h: number) {
  const hue = () => ({ value: new THREE.Color(0) }), v = () => ({ value: 0 });
  const u = { uFrame: { value: V(foot, y - h / 2, 1.3 / h) }, uT: v(), uK: v(), uFlash: v(), uCloud: v(), uStars: v(), uAurora: v(), uR: v(), uDisc: v(), uRays: v(), uWater: v(), uHeat: v(), uDrift: v(), uLand: v(), uPeak: v(), uWood: v(), uTown: v(), uAt: { value: new THREE.Vector2() }, uTop: hue(), uLow: hue(), uTone: hue(), uGlow: hue(), uSun: hue() };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 2.75), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: "uniform vec3 uFrame; varying vec2 vP,vW; void main(){vW=vec2(position.x,position.y+1.375);vP=vec2(position.x*uFrame.z,(vW.y+uFrame.x-uFrame.y)*uFrame.z-.35);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: SKY_F }));
  // The floor is polished: it takes the colour of the horizon, and a long broken streak under the sun or the moon.
  const wet = new THREE.Mesh(new THREE.PlaneGeometry(4.3, 2.1).rotateX(-Math.PI / 2).translate(0, -1.375 + 0.004, 1.05), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: "varying vec3 vP; void main(){vP=vec3(position.x,0.,position.z);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform float uT,uK,uFlash,uDisc,uR,uHeat,uAurora,uWater; uniform vec2 uAt; uniform vec3 uFrame,uLow,uTop,uSun,uGlow; varying vec3 vP;
      void main(){ float d=vP.z,x=vP.x-uAt.x/uFrame.z*(1.+d*.1), r=.6+.4*sin(d*46.+sin(vP.x*9.+uT*.6)*1.6+uT*.5)*sin(d*21.-uT*.4);
        vec3 c=(uLow*.42+uTop*.1+vec3(1.,.36,.08)*uHeat*.3+uGlow*uAurora*.14+vec3(.1,.45,.7)*uWater*.2)*exp(-d*1.55);
        c+=uSun*uDisc*exp(-pow(abs(x)/(uR/uFrame.z*.8+.05+d*.09),2.))*exp(-d*.9)*r*.42; c+=vec3(.6,.7,1.)*uFlash*.3*exp(-d);
        gl_FragColor=vec4(c*uK*(1.-smoothstep(.8,1.9,length(vec2(vP.x,d-.9))))*(1.-smoothstep(1.2,2.05,d)),1.);
        #include <colorspace_fragment>
      }` }));
  wet.renderOrder = 1;
  m.add(wet);
  m.position.set(0, foot + 1.375, -0.9);
  m.renderOrder = -1;
  const a = new THREE.Color(), hues = { top: u.uTop, low: u.uLow, tone: u.uTone, glow: u.uGlow, sun: u.uSun };
  const nums = { cloud: u.uCloud, stars: u.uStars, aurora: u.uAurora, r: u.uR, disc: u.uDisc, rays: u.uRays, water: u.uWater, heat: u.uHeat, land: u.uLand, peak: u.uPeak, wood: u.uWood, town: u.uTown };
  return {
    m,
    set(from: Sky, to: Sky, k: number, t: number, on: number, flash: number) {
      for (const h of HUES) hues[h].value.set(from[h]).lerp(a.set(to[h]), k);
      for (const n of NUMS) if (n === "x") u.uAt.value.x = lerp(from.x, to.x, k); else if (n === "y") u.uAt.value.y = lerp(from.y, to.y, k); else nums[n].value = lerp(from[n], to[n], k);
      u.uT.value = t;
      u.uDrift.value = t * 0.06 + t * lerp(from.gale, to.gale, k);
      u.uK.value = on;
      u.uFlash.value = flash;
      m.visible = on > 0.01;
    },
  };
}

/* ── things made of more than light ── */
const add = <M extends THREE.Object3D>(to: THREE.Object3D, m: M) => (to.add(m), m);
const ripple = "float w(vec2 p,float t){return .5*sin(p.x*17.+t*2.1)+.35*sin(p.y*21.-t*1.7)+.3*sin((p.x+p.y)*29.+t*3.1);}";
/** Water over the whole floor round the plinth, pouring down its sides. `level(s)` 0 to 1 is how high it stands. */
export function flood(rim: number, foot: number, level: (s: number) => number, falls = true, tint = 0x2fa8ff): Toy {
  const g = new THREE.Group(), col = new THREE.Color(tint), u = { uT: { value: 0 }, uK: { value: 0 }, uCol: { value: col } };
  const top = new THREE.RingGeometry(rim * 0.86, 0.98, 96, 22).rotateX(-Math.PI / 2);
  const pool = add(g, new THREE.Mesh(top, new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false,
    vertexShader: `uniform float uT,uK; varying vec2 vP; varying float vH; ${ripple} void main(){vec3 p=position;vH=w(p.xz,uT);p.y+=vH*.012*uK;vP=p.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float uT,uK; uniform vec3 uCol; varying vec2 vP; varying float vH; ${ripple}
      void main(){ float r=length(vP),a=atan(vP.y,vP.x)+uT*.35-r*3.; float foam=smoothstep(.72,1.05,sin(a*7.+r*30.-uT*1.4)*.5+.5+.3*vH); float g=pow(max(0.,w(vP*1.9,uT*1.3)),3.);
        vec3 c=uCol*(.22+.3*vH)+vec3(.55,.8,1.)*(foam*.32+g*.45); gl_FragColor=vec4(c,(.78+foam*.2)*uK*(1.-smoothstep(.7,.98,r)));
        #include <colorspace_fragment>
      }`,
  })));
  pool.renderOrder = 3;
  const sheet = add(g, new THREE.Mesh(new THREE.CylinderGeometry(rim * 1.03, rim * 1.12, 1, 64, 1, true).translate(0, -0.5, 0), new THREE.ShaderMaterial({
    uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    vertexShader: "varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform float uT,uK; uniform vec3 uCol; varying vec2 vUv; float h(float x){return fract(sin(x*91.7)*4375.5);}
      void main(){ float x=vUv.x*46.,i=floor(x),f=fract(x),v=vUv.y+uT*(1.1+.7*h(i)); float s=pow(sin(3.14159*f),1.5)*(.45+.55*sin(v*(9.+7.*h(i+4.))+h(i)*6.)); float on=step(1.-uK*1.15,.2+.8*h(floor(vUv.x*11.)+2.));
        gl_FragColor=vec4(uCol*.45+vec3(.6,.85,1.)*max(0.,s),(.22+.6*max(0.,s))*on*uK);
        #include <colorspace_fragment>
      }`,
  })));
  sheet.renderOrder = 4;
  const spray = sparks({ n: 90, at: V(0, foot, 0), spread: 0.9, dir: [0, 0.8, 0], speed: 0.35, gravity: 1.3, life: 0.8, loop: true, size: 0.018, box: [rim * 2.3, 0, rim * 2.3], colors: [0xffffff, 0xbfe6ff, 0x4fb4ff] });
  if (falls) g.add(spray.m);
  return { g, step: (s, time) => {
    const k = clamp(level(s), 0, 1);
    pool.visible = k > 0.01; sheet.visible = falls && k > 0.02;
    pool.position.y = foot - 0.03 + 0.06 * k;
    sheet.scale.y = Math.max(0.01, -pool.position.y);
    u.uT.value = s + time * 0.0; u.uK.value = k;
    spray.at.y = pool.position.y; spray.set(s, k);
  } };
}
/** Lightning down to each place in turn, at each time. */
export function bolts(list: { t: number; to: THREE.Vector3 }[]): Toy & { flash: (s: number) => number } {
  const g = new THREE.Group(), mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.7, 3.4), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), soft = mat.clone();
  soft.color.set(0x4b6cff); soft.opacity = 0.4;
  const shapes = list.map(({ to }) => {
    const b = add(g, new THREE.Group()), top = V(to.x * 0.4 + rnd(-0.2, 0.2), to.y + 1.15, to.z - 0.25), pts = Array.from({ length: 13 }, (_, i) => top.clone().lerp(to, i / 12).add(i && i < 12 ? V(rnd(-0.06, 0.06), rnd(-0.02, 0.02), rnd(-0.03, 0.03)) : V(0, 0, 0)));
    const line = (p: THREE.Vector3[], r: number) => { const c = new THREE.CurvePath<THREE.Vector3>(); p.slice(1).forEach((q, i) => c.add(new THREE.LineCurve3(p[i]!, q))); const n = (p.length - 1) * 2; add(b, new THREE.Mesh(new THREE.TubeGeometry(c as unknown as THREE.Curve<THREE.Vector3>, n, r, 5), mat)); add(b, new THREE.Mesh(new THREE.TubeGeometry(c as unknown as THREE.Curve<THREE.Vector3>, n, r * 4, 6), soft)); };
    line(pts, 0.0036);
    for (const i of [3, 6, 8]) { const w = rnd() > 0.5 ? 1 : -1; line([pts[i]!, ...[1, 2, 3].map((k) => pts[i]!.clone().add(V(w * k * rnd(0.03, 0.06), -k * 0.05, rnd(-0.02, 0.02))))], 0.0018); }
    return b;
  });
  const lit = (u: number) => (u < 0 || u > 0.55 ? 0 : u < 0.07 || (u > 0.13 && u < 0.24) ? 1 : 0.35 * (1 - u / 0.55));
  const flash = (s: number) => list.reduce((v, { t }) => Math.max(v, lit(s - t)), 0);
  return { g, flash, step: (s) => shapes.forEach((b, i) => { const k = lit(s - list[i]!.t); b.visible = k > 0.4; }) };
}
/** Real things thrown in the air: they fly, land, bounce once and lie there. */
export function shower({ geo, mat, n, from, up = 1.1, out = 0.35, over = 2, floor, size = 1, wide = 0, fall = false, stay = 99 }: { geo: THREE.BufferGeometry; mat: THREE.Material; n: number; from: THREE.Vector3; up?: number; out?: number; over?: number; floor: number; size?: number; wide?: number; fall?: boolean; stay?: number }): Toy {
  const g = new THREE.Group(), im = add(g, new THREE.InstancedMesh(geo, mat, n)), G = 2.2, m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(0, 0, 0), k = V(1, 1, 1);
  im.frustumCulled = false; im.castShadow = true;
  const list = Array.from({ length: n }, (_, i) => {
    const a = rnd(0, 6.283), v = up * rnd(0.6, 1.1) * (fall ? 0 : 1), r = out * rnd(0.35, 1), at = from.clone().add(V(rnd(-wide, wide), fall ? rnd(0, 0.35) : 0, rnd(-wide, wide)));
    const land = (v + Math.sqrt(v * v + 2 * G * Math.max(0.01, at.y - floor))) / G;
    return { a, v, r, at, land, born: (i / n) * over, spin: rnd(4, 11), size: size * rnd(0.8, 1.2), hop: rnd(0.18, 0.34) };
  });
  return { g, step: (s) => {
    list.forEach((o, i) => {
      const t = s - o.born, hop = (2 * o.hop) / G * 1.4, fly = Math.min(t, o.land), b = clamp(t - o.land, 0, hop), go = (fly + b * 0.35) * o.r;
      p.set(o.at.x + Math.cos(o.a) * go, t < o.land ? o.at.y + o.v * t - 0.5 * G * t * t : floor + Math.max(0, o.hop * 1.4 * b - 0.5 * G * 1.96 * b * b * 0.5), o.at.z + Math.sin(o.a) * go);
      const roll = Math.min(t, o.land + hop) * o.spin, rest = smooth((t - o.land) / Math.max(0.1, hop));
      e.set(lerp(roll, Math.round(roll / Math.PI) * Math.PI, rest), o.a, lerp(roll * 0.6, Math.round((roll * 0.6) / Math.PI) * Math.PI, rest));
      im.setMatrixAt(i, m.compose(p, q.setFromEuler(e), k.setScalar(t < 0 ? 0 : o.size * smooth(t * 8) * (1 - smooth((t - o.land - stay) / 0.8)))));
    });
    im.instanceMatrix.needsUpdate = true;
  } };
}
/** A ring of light that runs out over the floor. */
export function shock(color: number, y: number, far = 0.95): Toy {
  const g = new THREE.Group(), mat = new THREE.ShaderMaterial({ uniforms: { uU: { value: 0 }, uCol: { value: new THREE.Color(color) } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: "varying vec2 vP; void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform float uU; uniform vec3 uCol; varying vec2 vP; void main(){ float r=length(vP),d=r-uU; float a=(d>0.?exp(-d*70.):exp(d*11.))*pow(1.-uU,1.6); gl_FragColor=vec4(uCol*1.5,a*step(r,1.)); \n#include <colorspace_fragment>\n}" });
  const m = add(g, new THREE.Mesh(new THREE.CircleGeometry(1, 72), mat));
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.scale.setScalar(far); m.renderOrder = 5;
  return { g, step: (s) => { const u = s / 1.5; m.visible = u > 0 && u < 1; mat.uniforms.uU!.value = 1 - (1 - clamp(u, 0, 1)) ** 2; } };
}
/** Fireworks: shells go off one after another, in another place each time round. */
export function fireworks(shells: number, colors: number[], y = 0.75, wide = 0.75, every = 0.75): Toy {
  const g = new THREE.Group(), list = Array.from({ length: shells }, (_, i) => { const c = colors[i % colors.length]!, p = sparks({ n: 130, speed: 0.42, drag: 2.1, gravity: 0.16, life: 1.5, over: 0.02, size: 0.026, colors: [0xffffff, c, c], shape: "glow" }), core = sparks({ n: 26, speed: 0.2, drag: 2, gravity: 0.1, life: 1.2, over: 0.02, size: 0.05, colors: [0xffffff, 0xffffff, c], shape: "star" }); g.add(p.m, core.m); return { p, core }; });
  return { g, step: (s) => list.forEach(({ p, core }, i) => {
    const long = shells * every, t = s - i * every, n = Math.floor(t / long), u = t - n * long, w = (n * 7 + i * 3) % 11;
    p.at.set(Math.sin(w * 2.4 + i) * wide, y + 0.22 * Math.cos(w * 1.7), -0.45 + 0.1 * Math.sin(w)); core.at.copy(p.at);
    p.set(t < 0 ? -1 : u); core.set(t < 0 ? -1 : u);
  }) };
}
/** A breath of flame from `at` toward `dir`; `on(s)` 0 to 1. */
export function flame(at: THREE.Vector3, dir: [number, number, number], on: (s: number) => number, k = 1): Toy {
  const g = new THREE.Group();
  const core = sparks({ n: 260, at, dir, spread: 0.16, speed: 0.95 * k, drag: 1.1, gravity: -0.35, wander: 0.05 * k, life: 0.62, loop: true, size: 0.055 * k, swell: 2.4, colors: [0xffb050, 0xff6a14, 0xa01c04], opacity: 0.34 });
  const ash = sparks({ n: 60, at, dir, spread: 0.4, speed: 0.9 * k, drag: 0.9, gravity: -0.3, wander: 0.12, life: 1.3, loop: true, size: 0.012, colors: [0xffe0a0, 0xff8a30, 0xff4a10] });
  const smoke = sparks({ n: 40, at: at.clone().addScaledVector(V(...dir).normalize(), 0.4 * k), dir: [0, 1, 0], spread: 0.6, speed: 0.22, life: 1.6, loop: true, size: 0.13 * k, swell: 1.6, colors: [0x2a2422, 0x1c1a1c, 0x0c0c10], opacity: 0.35, shape: "smoke" });
  g.add(smoke.m, core.m, ash.m);
  return { g, step: (s) => { const o = clamp(on(s), 0, 1); core.set(s, o); ash.set(s, o); smoke.set(s, o); } };
}
/** Eyes that open in the dark, each in a rag of living smoke, watch, and rush in when `rush(s)` rises. */
export function eyes(n: number, r: number, rush: (s: number) => number, color = 0xff5a3c): Toy {
  const g = new THREE.Group(), geo = new THREE.SphereGeometry(1, 14, 10), mat = new THREE.MeshBasicMaterial({ color, toneMapped: false }), u = { uT: { value: 0 } };
  const rag = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, vertexShader: "varying vec2 vQ; varying float vS; void main(){vQ=position.xy;vS=modelMatrix[3].x*31.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `uniform float uT; varying vec2 vQ; varying float vS;
      float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
      void main(){ vec2 q=vQ*vec2(1.9,1.); float up=q.y*.5+.5; q.x+=(n(vec2(floor(vS),q.y*2.2-uT*.9))-.5)*1.1*abs(q.y+.1);
        float w=n(q*3.2+vec2(vS,-uT*1.3))*.6+n(q*7.+vec2(-vS,-uT*2.1))*.4, d=length(vec2(q.x*mix(1.1,2.1,abs(up-.45)*1.6),q.y));
        float a=1.-smoothstep(.34,.86,d+w*.42); gl_FragColor=vec4(vec3(.004,.004,.012)+vec3(.34,.2,.62)*smoothstep(.42,.78,d+w*.3),a*.96);
        #include <colorspace_fragment>
      }` });
  const sheet = new THREE.PlaneGeometry(2, 2);
  const list = Array.from({ length: n }, (_, i) => {
    const o = add(g, new THREE.Group()), body = add(o, new THREE.Mesh(sheet, rag));
    body.scale.set(0.115, 0.17, 1); body.position.set(0, -0.01, -0.03); body.renderOrder = 7;
    for (const s of [-1, 1]) { const e = add(o, new THREE.Mesh(geo, mat)); e.position.x = s * 0.022; e.rotation.z = s * 0.35; e.scale.set(0.0145, 0.0095, 0.004); e.renderOrder = 8; e.userData.lid = true; }
    return { o, a: (i % 2 ? 1 : -1) * (0.75 + (1.25 * i) / n), y: rnd(-0.05, 0.6), k: rnd(0.8, 1.6), p: rnd(0, 6) };
  });
  return { g, step: (s) => { u.uT.value = s; list.forEach(({ o, a, y, k, p }, i) => {
    const w = a + 0.12 * Math.sin(s * 0.7 + p), in1 = clamp(rush(s) * (0.6 + 0.4 * Math.sin(s * 1.7 + p * 3)), 0, 1), d = r * (1.12 - 0.42 * in1), up = smooth((s - i * 0.35) / 0.8);
    o.position.set(Math.sin(w) * d, y + 0.03 * Math.sin(s * 1.3 + p), Math.cos(w) * d * 0.55 - 0.12);
    o.rotation.set(0, 0, 0.2 * Math.sin(s * 1.1 + p)); o.scale.setScalar(Math.max(0.001, k * up * (1 + 0.25 * in1)));
    const shut = (s * 0.9 + p) % 3.1 < 0.14 ? 0.1 : 1;
    for (const c of o.children) if (c.userData.lid) c.scale.y = 0.0095 * shut * (1 + 0.7 * in1);
  }); } };
}
