import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from "three";

/**
 * The sky over the Glasshouse, at the hour it is where the page is open (#1375): night, dawn, a soft day and dusk, each
 * a small palette, blended from one to the next. The low sun (or the moon) always stands behind the house, so its light
 * comes through the glass and the leaves toward the viewer. Under it the far hills and a low town with a few lights.
 */
export interface Hour {
  top: Color;
  mid: Color;
  low: Color;
  glow: Color;
  hill: Color;
  /** The sun's or the moon's light, its colour and strength, and how high it stands (radians). */
  beam: Color;
  power: number;
  height: number;
  /** The light from the whole sky. */
  fill: Color;
  fillPower: number;
  stars: number;
  /** How much the lamps in the house matter now (1 at night). */
  lamps: number;
}

const c = (h: number) => new Color(h);
const NIGHT: Hour = { top: c(0x070c1f), mid: c(0x101b3c), low: c(0x25305a), glow: c(0x5d6fa8), hill: c(0x070a18), beam: c(0xa9c0ff), power: 1.5, height: 0.62, fill: c(0x6d84c8), fillPower: 0.5, stars: 1, lamps: 1 };
const DAWN: Hour = { top: c(0x1c2c58), mid: c(0x6a5f92), low: c(0xe39b83), glow: c(0xffc48a), hill: c(0x231e38), beam: c(0xffb98a), power: 1.9, height: 0.3, fill: c(0xa89cc8), fillPower: 0.7, stars: 0.15, lamps: 0.7 };
const DAY: Hour = { top: c(0x2f5f94), mid: c(0x6f9dbd), low: c(0xc3d6d6), glow: c(0xfff0cf), hill: c(0x3d5663), beam: c(0xfff0d2), power: 3.6, height: 0.85, fill: c(0xbfd8e6), fillPower: 0.95, stars: 0, lamps: 0.35 };
const DUSK: Hour = { top: c(0x12173a), mid: c(0x4d3565), low: c(0xc8625a), glow: c(0xffa25e), hill: c(0x170f26), beam: c(0xff9e66), power: 1.8, height: 0.24, fill: c(0x8a78b4), fillPower: 0.6, stars: 0.35, lamps: 0.85 };

const KEYS: [number, Hour][] = [
  [0, NIGHT],
  [5.4, NIGHT],
  [7.1, DAWN],
  [9.2, DAY],
  [15.2, DAY],
  [17, DUSK],
  [19, NIGHT],
  [24, NIGHT],
];

/** The palette at an hour of the day (0 to 24). */
export function hourAt(h: number): Hour {
  const x = ((h % 24) + 24) % 24;
  const k = Math.max(1, KEYS.findIndex(([at]) => at > x));
  const [h0, a] = KEYS[k - 1]!;
  const [h1, b] = KEYS[k]!;
  const u = (x - h0) / (h1 - h0);
  const t = u * u * (3 - 2 * u);
  const mix = (p: Color, q: Color) => p.clone().lerp(q, t);
  const n = (p: number, q: number) => p + (q - p) * t;
  return {
    top: mix(a.top, b.top),
    mid: mix(a.mid, b.mid),
    low: mix(a.low, b.low),
    glow: mix(a.glow, b.glow),
    hill: mix(a.hill, b.hill),
    beam: mix(a.beam, b.beam),
    fill: mix(a.fill, b.fill),
    power: n(a.power, b.power),
    height: n(a.height, b.height),
    fillPower: n(a.fillPower, b.fillPower),
    stars: n(a.stars, b.stars),
    lamps: n(a.lamps, b.lamps),
  };
}

/** Which way the sun or moon stands, seen from the middle of the house: behind it, off to the left. */
export const beamFrom = (h: Hour): Vector3 => new Vector3(-0.52 * Math.cos(h.height), Math.sin(h.height), -0.85 * Math.cos(h.height)).normalize();

export function skyMesh(h: Hour): Mesh<SphereGeometry, ShaderMaterial> {
  const mat = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      t: { value: 0 },
      top: { value: h.top },
      mid: { value: h.mid },
      low: { value: h.low },
      glow: { value: h.glow },
      hill: { value: h.hill },
      sun: { value: beamFrom(h) },
      beam: { value: h.beam },
      stars: { value: h.stars },
      lamps: { value: h.lamps },
    },
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float t, stars, lamps; uniform vec3 top, mid, low, glow, hill, sun, beam; varying vec3 vD;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return s; }
      float ridge(float az, float k){ return .5*sin(az*3.+k) + .28*sin(az*7.+k*2.3) + .14*sin(az*15.+k*4.1) + .06*sin(az*37.+k*7.); }
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        float s = max(dot(d, sun), 0.);
        float toward = pow(max(0., dot(normalize(d.xz + 1e-5), normalize(sun.xz))), 2.5);
        vec3 c = mix(mid, top, smoothstep(.08, .75, h));
        c = mix(low, c, smoothstep(-.02, .3, h));
        c += glow * toward * exp(-max(h, 0.) * 7.) * .45;
        // Long thin clouds, lit from below on the sun's side.
        vec2 q = d.xz / max(h + .18, .05);
        float cl = smoothstep(.48, .82, fbm(q * vec2(.9, 1.7) + t * .004)) * smoothstep(.02, .16, h) * (1. - smoothstep(.55, .95, h));
        c = mix(c, mix(mid, low, .6) + glow * (.12 + .5 * toward), cl * .55);
        // Stars, and the sun or the moon itself.
        vec2 sp = vec2(atan(d.z, d.x) * 90., h * 130.); vec2 cell = floor(sp); float sh = hash(cell);
        float star = step(.985, sh) * smoothstep(.42, .0, length(fract(sp) - .5)) * (.55 + .45 * sin(t * (1. + sh * 3.) + sh * 60.));
        c += vec3(.8, .87, 1.) * star * stars * smoothstep(.05, .3, h) * (1. - cl);
        c += beam * (smoothstep(.9993, .9996, s) * 2.2 + pow(s, 420.) * .7 + pow(s, 24.) * .16);
        // The hills, three deep, the far ones taking the sky's colour; a low town's lights at their foot.
        float az = atan(d.z, d.x);
        float r3 = .085 + .03 * ridge(az, 1.3), r2 = .055 + .024 * ridge(az, 4.7), r1 = .022 + .016 * ridge(az, 8.9);
        c = mix(c, mix(hill, low, .5) + glow * toward * .12, smoothstep(r3 + .003, r3 - .003, h));
        c = mix(c, mix(hill, low, .22) + glow * toward * .05, smoothstep(r2 + .003, r2 - .003, h));
        vec2 lp = vec2(az * 260., h * 560.); float town = smoothstep(.55, .8, fbm(vec2(az * 9., 3.))); float lh = hash(floor(lp) + 3.);
        c += vec3(1., .74, .42) * step(.8, lh) * town * smoothstep(.36, .05, length(fract(lp) - .5 - .28 * (vec2(fract(lh * 91.), fract(lh * 37.)) - .5))) * smoothstep(r2 - .004, r2 - .02, h) * step(.0, h) * lamps * .9;
        c = mix(c, hill * .8, smoothstep(r1 + .003, r1 - .003, h));
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const m = new Mesh(new SphereGeometry(300, 48, 32), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}
