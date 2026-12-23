import * as THREE from "three";

/**
 * The Haven's Denver night, in the house's own scene (#665, after #658's flat sky "didn't line up"). The house stands
 * on a dark plain, and the city's lights are points on that plain, laid along a street grid out into the haze. A dome
 * round it all holds the Front Range on the west horizon (three higher summits, foothills in front), a low warm city
 * glow, stars and the moon. The plain fades into the dome's horizon colour, so its vanishing line is the horizon:
 * turn or tilt the house and everything moves together. At the default three-quarter view the horizon is above the
 * frame (the lights run out to the top edge); tilt the house down to bring the range and the moon into view.
 *
 * Nothing is downloaded. The plain, the lights and the dome fade out towards the canvas's edges, so the scene melts
 * into the page round it. Reduced motion: no twinkle (the page draws a frame only when something changes). Phones
 * get fewer lights. Every light and star is at least about a pixel and a half across (#974): smaller, they flickered
 * as the house turned (a point's core falling on a pixel centre one frame and between them the next).
 *
 * By day (#1002) the same dome and plain turn to a daytime sky (`day` 0 night to 1 day, from daylight.ts): a blue sky
 * paling to the horizon, the range blue-grey, the plain a sunlit haze, and the stars, moon and city lights gone. The
 * sky stays put at dusk; only its colours ease.
 *
 * The sky is the real one (#1358): the sun's glow and the moon stand where they are over Denver (daylight.ts), the moon
 * lit from the sun's side so its phase is tonight's, and the weather (skyNow.ts) puts its clouds over them, hides the
 * stars, and lets fog in from the horizon.
 */

/** The sky's bodies and weather this frame: directions in the house's world, shares 0 to 1. */
export interface SkyState {
  sun: readonly [number, number, number];
  moon: readonly [number, number, number];
  /** How warm the horizon is under the sun. */
  glow: number;
  cloud: number;
  fog: number;
  /** A lightning flash. */
  flash: number;
  /** How far the clouds have blown. */
  blown: readonly [number, number];
}
export const STILL_SKY: SkyState = { sun: [0, -1, 0], moon: [0, -1, 0], glow: 0, cloud: 0, fog: 0, flash: 0, blown: [0, 0] };

export interface Night {
  group: THREE.Group;
  /** Per frame: the canvas size (device px), the time (s, frozen under reduced motion), the camera and daylight (0 to 1). */
  update(w: number, h: number, t: number, camera: THREE.PerspectiveCamera, dpr: number, day?: number, sky?: SkyState): void;
  dispose(): void;
}

const GLSL_COMMON = `
const float PI=3.14159265;
const float TAU=6.2831853;
uniform vec2 uRes;
float edgeA(){vec2 uv=gl_FragCoord.xy/uRes;return smoothstep(0.,0.08,uv.x)*smoothstep(1.,0.92,uv.x)*smoothstep(0.,0.06,uv.y)*smoothstep(1.,0.92,uv.y);}
`;

const HAZE = "vec3(0.052,0.05,0.07)";
/**
 * The sky, the plain and the city's lights held back with the block round the home (#1076): the share of their light
 * kept by night and by day. The day sky's bright rim took the eye off the apartment most, so it dims the most.
 */
export const HUSH_NIGHT = 0.7, HUSH_DAY = 0.36;
/** The day's horizon (#1002): the sky's pale rim, which the sunlit plain fades into. */
const DAY_HAZE = "vec3(0.62,0.69,0.78)";

/** What the fog looks like: the city's own light caught in it by night, a flat white by day. */
const FOG_NIGHT = "vec3(0.11,0.1,0.115)", FOG_DAY = "vec3(0.66,0.69,0.73)";

const GROUND_VS = `varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const GROUND_FS = `${GLSL_COMMON}
uniform float uDay;
uniform float uHush;
uniform float uFog;
varying vec3 vW;
void main(){
  float d=length(vW.xz-cameraPosition.xz);
  float hz=smoothstep(18.,420.,d);
  vec3 col=mix(vec3(0.03,0.032,0.044),${HAZE},pow(hz,0.75));
  col+=vec3(1.,0.6,0.32)*0.035*smoothstep(80.,600.,d);
  vec3 sun=mix(vec3(0.27,0.28,0.26),${DAY_HAZE},pow(hz,0.75));
  col=mix(col,sun,uDay);
  col=mix(col,mix(${FOG_NIGHT},${FOG_DAY},uDay),uFog*smoothstep(10.,70.,d));
  gl_FragColor=vec4(col*uHush,edgeA());
}`;

const LIGHTS_VS = `
uniform float uT;
uniform float uPx;
uniform float uFog;
attribute vec3 aSeed;
varying float vB;
varying float vWarm;
void main(){
  vec4 w=modelMatrix*vec4(position,1.);
  float d=length(w.xyz-cameraPosition);
  float tw=0.8+0.2*sin(uT*(0.6+aSeed.z*2.)+aSeed.z*60.);
  float want=uPx*mix(3.4,1.5,smoothstep(20.,180.,d));
  // Never under 3 device pixels (#974): a smaller sprite lands its bright core on a pixel centre one frame and between
  // them the next, so while the house turns it pops on and off. The light it would have had is spread, not lost.
  float px=max(want,3.);
  vB=min(1.,aSeed.x*tw*(1.-0.75*smoothstep(120.,520.,d))*mix(1.5,1.,smoothstep(20.,90.,d)))*(want*want)/(px*px)*0.8*(1.-uFog*smoothstep(10.,70.,d));
  vWarm=aSeed.y;
  gl_PointSize=px;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const LIGHTS_FS = `${GLSL_COMMON}
uniform float uDay;
uniform float uHush;
varying float vB;
varying float vWarm;
void main(){
  float r=length(gl_PointCoord-0.5);
  // A smooth falloff over the whole sprite, so what a light shows doesn't hang on where its centre falls in a pixel.
  float a=clamp(exp(-r*r*18.)*1.2+exp(-r*r*6.)*0.2,0.,1.)*vB*edgeA();
  vec3 c=mix(vec3(1.,0.68,0.38),vec3(0.95,0.92,0.84),step(0.72,vWarm));
  gl_FragColor=vec4(c,a*(1.-uDay)*uHush);
}`;

const DOME_VS = GROUND_VS;
const DOME_FS = `${GLSL_COMMON}
uniform float uT;
uniform float uWest;
uniform float uPix;
uniform float uDay;
uniform float uHush;
uniform float uFog;
uniform float uCloud;
uniform float uGlow;
uniform float uFlash;
uniform vec3 uSun;
uniform vec3 uMoon;
uniform vec2 uBlown;
varying vec3 vW;
float wrapA(float a){return mod(a+PI,TAU)-PI;}
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float bump(float a,float c,float w){float d=abs(wrapA(a-c))/w;return exp(-d*(1.+d));}
float range(float a){
  float env=smoothstep(1.75,0.55,abs(wrapA(a)));
  float r=0.02+0.009*sin(5.*a+1.3)+0.006*sin(11.*a+0.4)+0.005*abs(sin(23.*a+2.1))+0.004*abs(sin(47.*a+0.7))+0.0028*abs(sin(101.*a+1.9))+0.0016*abs(sin(211.*a+0.3))+0.0008*abs(sin(433.*a));
  r+=0.050*bump(a,-0.42,0.07)+0.034*bump(a,-0.3,0.15);
  r+=0.054*bump(a,0.06,0.08)+0.03*bump(a,0.18,0.12);
  r+=0.036*bump(a,0.55,0.065);
  return 0.6*(0.004+env*r);
}
float hills(float a){
  float env=smoothstep(1.45,0.4,abs(wrapA(a)));
  float r=0.008+0.004*sin(9.*a+2.)+0.003*sin(19.*a+0.3)+0.002*abs(sin(41.*a+1.1))+0.0012*abs(sin(131.*a+0.6))+0.0006*abs(sin(307.*a));
  return 0.6*(0.002+env*r);
}
// The parameter is sharp, never k again (#1002): a local of the same name is a redefinition in GLSL, the dome's
// shader didn't compile, and the sky was gone.
vec3 dots(vec2 q,float cell,float n,float dens,float scale,float sharp,float peak){
  vec2 c=floor(q/cell);
  vec2 cw=vec2(mod(c.x,n),c.y);
  float k=h1(cw);
  if(k>dens)return vec3(0.);
  vec2 o=(vec2(h1(cw+7.1),h1(cw+3.7))*0.8+0.1)*cell;
  float d=length(q-c*cell-o)*scale;
  return vec3(exp(-d*d*sharp)*peak,h1(cw+1.9),h1(cw+5.3));
}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<OCT;i++){s+=a*vn(p);p=p*2.03+vec2(17.3,9.1);a*=.5;}return s/(1.-pow(.5,float(OCT)));}
void main(){
  vec3 dir=normalize(vW-cameraPosition);
  float alt=asin(clamp(dir.y,-1.,1.));
  float a=wrapA(atan(dir.x,dir.z)-uWest);
  vec3 warm=vec3(1.,0.6,0.32);
  float up=max(alt,0.);
  vec3 col=mix(${HAZE}+warm*0.07,vec3(0.012,0.016,0.035),smoothstep(0.,0.5,up))+warm*0.035*exp(-up/0.12);
  float mask=smoothstep(0.015,0.09,alt);
  vec2 q=vec2(a*cos(min(up,1.2)),alt);
  float px=1./uPix;
  // The small stars about a pixel wide (#974): narrower, one was sampled at its peak one frame and its rim the next, and
  // twinkled with every turn of the house. The same light, spread (a third the peak over three times the area).
  vec3 s=dots(q,0.011,floor(TAU/0.011),0.16,px,0.55,0.36);
  col+=vec3(0.82,0.87,1.)*s.x*(0.12+0.88*pow(s.y,4.))*(0.72+0.28*sin(uT*(1.+3.*s.z)+s.z*40.))*mask;
  vec3 s2=dots(q+0.37,0.043,floor(TAU/0.043),0.09,px*0.55,1.6,1.);
  col+=vec3(1.,0.95,0.86)*s2.x*s2.y*0.9*mask*(0.85+0.15*sin(uT*2.+s2.z*30.));
  // The clouds, on a flat deck overhead that runs out to the horizon: more of the noise shows as more sky is covered.
  float cl=0.,thick=0.;
  if(uCloud>0.01&&alt>0.){
    vec2 cp=dir.xz/(dir.y+0.14)*1.5+uBlown;
    float n=fbm(cp);
    float edge=mix(0.74,0.12,uCloud);
    cl=smoothstep(edge,edge+0.2,n)*mix(0.85,1.,uCloud);
    thick=smoothstep(edge,edge+0.5,n);
  }
  col*=1.-0.985*cl*mask;
  // The moon where it is, lit from the sun's side: its phase is the real one.
  float R=0.0085,ld=acos(clamp(dot(dir,uMoon),-1.,1.));
  float full=0.5-0.5*dot(uMoon,uSun),up1=smoothstep(-0.02,0.02,uMoon.y);
  if(ld<R*1.3){
    vec3 mx=normalize(cross(uMoon,vec3(0.,1.,0.))),my=cross(mx,uMoon);
    vec2 mp=vec2(dot(dir,mx),dot(dir,my))/R;
    vec3 mn=mx*mp.x+my*mp.y-uMoon*sqrt(max(0.,1.-dot(mp,mp)));
    float disc=smoothstep(R,R-1.5*uPix,ld),lit=smoothstep(-0.05,0.2,dot(mn,uSun));
    float seas=0.82+0.18*vn(mp*2.3+4.);
    col=mix(col,vec3(0.96,0.92,0.84)*(0.03+0.92*lit*seas),disc*up1*(1.-0.9*cl));
  }
  col+=vec3(0.6,0.62,0.7)*(0.05*exp(-ld/0.03)+0.03*exp(-ld/0.16)*(0.4+uCloud))*full*up1;
  // Night clouds carry the city's own warm light.
  col+=mix(vec3(0.05,0.046,0.058),warm*0.075+0.012,exp(-up/0.35))*cl*(0.55+0.45*thick);
  // The sun's side of the horizon: orange low, rose above it, under the clouds too.
  float sa=dot(normalize(dir.xz+1e-5),normalize(uSun.xz+1e-5));
  vec3 dusk=(vec3(1.,0.46,0.16)*exp(-up/0.1)+vec3(0.75,0.24,0.3)*0.6*exp(-up/0.28))*uGlow*(0.25+0.75*smoothstep(-0.4,1.,sa))*(1.-0.75*uCloud);
  col+=dusk*0.55*(1.+0.8*cl);
  col+=vec3(0.55,0.6,0.8)*uFlash*(0.25+cl);
  float rr=range(a),hh=hills(a);
  if(alt<rr)col=mix(vec3(0.028,0.031,0.05),vec3(0.05,0.05,0.075),smoothstep(0.,rr,alt)*0.55)+warm*0.012;
  if(alt<hh)col=vec3(0.018,0.019,0.03);
  if(alt<0.)col=${HAZE}+warm*0.035;
  // By day (#1002): blue overhead, pale at the horizon, the range and foothills blue-grey, no stars, moon or city glow.
  vec3 sky=mix(${DAY_HAZE},vec3(0.3,0.5,0.8),smoothstep(0.,0.7,up));
  sky=mix(sky,mix(vec3(0.93,0.94,0.96),vec3(0.5,0.54,0.6),clamp(thick*0.55+uCloud*uCloud*0.6,0.,1.)),cl);
  float sd=acos(clamp(dot(dir,uSun),-1.,1.));
  sky+=vec3(1.,0.9,0.7)*(smoothstep(0.013,0.009,sd)*1.2+0.35*exp(-sd/0.09))*(1.-0.95*cl)*smoothstep(-0.02,0.02,uSun.y);
  sky=mix(sky,sky*vec3(1.,0.86,0.72)+dusk*0.7,uGlow*(1.-0.7*uCloud));
  if(alt<rr)sky=mix(vec3(0.47,0.53,0.62),vec3(0.55,0.61,0.7),smoothstep(0.,rr,alt));
  if(alt<hh)sky=vec3(0.4,0.44,0.47);
  if(alt<0.)sky=${DAY_HAZE};
  col=mix(col,sky,uDay);
  col=mix(col,mix(${FOG_NIGHT},${FOG_DAY},uDay),uFog*(1.-0.45*smoothstep(0.05,0.7,up)));
  gl_FragColor=vec4(col*uHush,edgeA());
}`;

/** The lights on the plain: a street grid round the house, thinning nowhere, fading into the haze. */
export function cityLights(n: number, keep: { x0: number; x1: number; z0: number; z1: number }, seed = 3): Float32Array {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647), s / 2147483647);
  const out = new Float32Array(n * 3);
  // The streets next to the house (in step with its walls) hold a good share, then the town, then the plain out to
  // the haze: the camera mostly sees the first ring, the horizon the last.
  const B = 6, rings: [number, number, number][] = [[7.5, 36, 0.2], [36, 140, 0.38], [140, 540, 1]];
  let i = 0, guard = 0;
  while (i < n && guard++ < n * 20) {
    const [a, b] = rings.find((g) => i < n * g[2])!;
    const r = Math.sqrt(rnd() * (b * b - a * a) + a * a), an = rnd() * Math.PI * 2;
    let x = Math.cos(an) * r, z = Math.sin(an) * r;
    const k = rnd();
    if (k < 0.47) x = Math.round(x / B) * B + (rnd() - 0.5) * 0.12;
    else if (k < 0.94) z = Math.round(z / B) * B + (rnd() - 0.5) * 0.12;
    if (x > keep.x0 - 2.5 && x < keep.x1 + 2.5 && z > keep.z0 - 2.5 && z < keep.z1 + 2.5) continue;
    out[i * 3] = x;
    out[i * 3 + 1] = 0.02;
    out[i * 3 + 2] = z;
    i++;
  }
  return out.subarray(0, i * 3);
}

export function makeNight(o: { centre: [number, number]; keep: { x0: number; x1: number; z0: number; z1: number }; west: number; phone: boolean }): Night {
  const group = new THREE.Group();
  const res = { value: new THREE.Vector2(1, 1) };
  const uT = { value: 0 };
  const uDay = { value: 0 };
  const uHush = { value: 1 };
  const uFog = { value: 0 };
  const sky = { uCloud: { value: 0 }, uGlow: { value: 0 }, uFlash: { value: 0 }, uSun: { value: new THREE.Vector3(0, -1, 0) }, uMoon: { value: new THREE.Vector3(0, -1, 0) }, uBlown: { value: new THREE.Vector2() } };

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1000, 48, 24),
    new THREE.ShaderMaterial({ defines: { OCT: o.phone ? 3 : 5 }, uniforms: { uRes: res, uT, uDay, uHush, uFog, ...sky, uWest: { value: o.west }, uPix: { value: 0.001 } }, vertexShader: DOME_VS, fragmentShader: DOME_FS, side: THREE.BackSide, transparent: true, depthWrite: false }),
  );
  dome.renderOrder = -20;
  dome.frustumCulled = false;
  group.add(dome);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(2400, 2400),
    new THREE.ShaderMaterial({ uniforms: { uRes: res, uDay, uHush, uFog }, vertexShader: GROUND_VS, fragmentShader: GROUND_FS, transparent: true, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(o.centre[0], -0.012, o.centre[1]);
  ground.renderOrder = -10;
  group.add(ground);

  const pos = cityLights(o.phone ? 9000 : 22000, { x0: o.keep.x0 - o.centre[0], x1: o.keep.x1 - o.centre[0], z0: o.keep.z0 - o.centre[1], z1: o.keep.z1 - o.centre[1] });
  const count = pos.length / 3;
  const seeds = new Float32Array(count * 3);
  let s = 17;
  for (let i = 0; i < seeds.length; i++) {
    s = (s * 16807) % 2147483647;
    seeds[i] = s / 2147483647;
  }
  for (let i = 0; i < count; i++) seeds[i * 3] = 0.45 + 0.55 * Math.pow(seeds[i * 3]!, 2);
  const lg = new THREE.BufferGeometry();
  lg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  lg.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 3));
  const lm = new THREE.ShaderMaterial({ uniforms: { uRes: res, uT, uDay, uHush, uFog, uPx: { value: 1 } }, vertexShader: LIGHTS_VS, fragmentShader: LIGHTS_FS, transparent: true, depthWrite: false });
  const lights = new THREE.Points(lg, lm);
  lights.position.set(o.centre[0], 0, o.centre[1]);
  lights.renderOrder = -5;
  lights.frustumCulled = false;
  group.add(lights);

  return {
    group,
    update(w, h, t, camera, dpr, day = 0, now = STILL_SKY) {
      res.value.set(w, h);
      uT.value = t;
      uDay.value = Math.max(0, Math.min(1, day));
      uHush.value = HUSH_NIGHT + (HUSH_DAY - HUSH_NIGHT) * uDay.value;
      uFog.value = now.fog;
      sky.uCloud.value = now.cloud;
      sky.uGlow.value = now.glow;
      sky.uFlash.value = now.flash;
      sky.uSun.value.set(...now.sun);
      sky.uMoon.value.set(...now.moon);
      sky.uBlown.value.set(...now.blown);
      lights.visible = uDay.value < 0.99;
      (dome.material as THREE.ShaderMaterial).uniforms.uPix!.value = ((camera.fov * Math.PI) / 180) / Math.max(1, h);
      lm.uniforms.uPx!.value = dpr;
      dome.position.copy(camera.position);
    },
    dispose() {
      dome.geometry.dispose();
      (dome.material as THREE.Material).dispose();
      ground.geometry.dispose();
      (ground.material as THREE.Material).dispose();
      lg.dispose();
      lm.dispose();
    },
  };
}
