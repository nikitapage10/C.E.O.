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
const DAY: Hour = { top: c(0x1f5fae), mid: c(0x5a9bd6), low: c(0xbcd9ea), glow: c(0xfff0cf), hill: c(0x2f4a4a), beam: c(0xfff0d2), power: 3.6, height: 0.85, fill: c(0xbfd8e6), fillPower: 0.95, stars: 0, lamps: 0.35 };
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
      day: { value: Math.min(1, Math.max(0, 1 - h.lamps) / 0.65) },
      cover: { value: 0.25 },
      lying: { value: 0 },
      murk: { value: 0 },
      gloom: { value: 0 },
      flash: { value: 0 },
      far: { value: h.low.clone().lerp(h.hill, 0.62) },
    },
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float t, stars, lamps, day, cover, lying, murk, gloom, flash; uniform vec3 top, mid, low, glow, hill, sun, beam, far; varying vec3 vD;
      float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * noise(p); p = p * 2.03 + 17.; a *= .5; } return s; }
      float fbm3(vec2 p){ return .55 * noise(p) + .28 * noise(p * 2.1 + 9.) + .14 * noise(p * 4.3 + 31.); }
      // A mountain's outline: sharp folds, big ones carrying small ones.
      float crag(float x){ float s = 0., a = .5; for (int i = 0; i < 6; i++){ s += a * (1. - abs(noise(vec2(x, float(i) * 7.3)) * 2. - 1.)); x = x * 2.07 + 5.; a *= .48; } return s; }
      float ridge(float az, float k){ return .5*sin(az*3.+k) + .28*sin(az*7.+k*2.3) + .14*sin(az*15.+k*4.1); }
      // One layer of stars: cells of a grid, a few of them lit, each at its own place, size and colour.
      vec3 field(vec2 p, float share, float w){ vec2 i = floor(p), f = fract(p) - .5; float r = hash(i);
        if (r < 1. - share) return vec3(0.);
        vec2 o = (vec2(fract(r * 917.), fract(r * 5131.)) - .5) * .7; float b = fract(r * 7919.);
        float wink = .7 + .3 * sin(t * (1. + b * 3.) + b * 60.);
        return mix(vec3(1., .82, .62), vec3(.7, .83, 1.), fract(r * 3571.)) * smoothstep(w, 0., length(f - o)) * (.18 + b * b * 1.3) * wink; }
      void main(){
        vec3 d = normalize(vD); float h = d.y;
        float s = max(dot(d, sun), 0.);
        float toward = pow(max(0., dot(normalize(d.xz + 1e-5), normalize(sun.xz))), 2.5);
        vec3 c = mix(mid, top, smoothstep(.08, .75, h));
        c = mix(low, c, smoothstep(-.02, .32, h));
        c += glow * toward * exp(-max(h, 0.) * 7.) * .45 * (1. - cover * .6);
        // Clouds on a ceiling far overhead: heaped by day, long and thin at the ends of it, as many as there are out there.
        vec2 q = d.xz / max(h + .12, .05);
        vec2 cp = mix(q * vec2(.9, 1.7), q * 1.25, day) + t * vec2(.006, .003);
        float n = fbm(cp + .5 * vec2(noise(cp * 1.7), noise(cp * 1.7 + 9.)));
        float gate = mix(.66, .12, cover);
        float thick = smoothstep(gate, gate + .2, n) * smoothstep(.015, .13, h);
        float lit = clamp((n - fbm3(cp + normalize(sun.xz) * .16) * .98) * 3.2 + .55, 0., 1.);
        vec3 cloud = mix(mix(mid, hill, .3) * .85, mix(low, vec3(1.), .55 * day) + glow * (.1 + .35 * toward), lit);
        // A full cover is grey, and takes the blue out of whatever shows between.
        float over = cover * cover;
        cloud = mix(cloud, vec3(dot(mix(mid, low, .6), vec3(.3, .5, .2))) * vec3(.94, .98, 1.06) * (.5 + .5 * lit), over * .9);
        c = mix(c, vec3(dot(c, vec3(.3, .5, .2))) * vec3(.93, .98, 1.07), over * .8);
        c = mix(c, cloud, thick * mix(.62, .93, max(day, cover)));
        // A storm: the cloud goes dark, heaviest in its folds, and lightning lights it from inside.
        c *= 1. - gloom * (.55 + .5 * (1. - lit));
        c += vec3(.5, .57, .8) * flash * (.12 + .75 * thick * lit);
        // The stars, the pale river they thicken into, and the sun or the moon itself.
        if (stars > .02 && h > .02) {
          vec2 sp = vec2(atan(d.z, d.x) * 6.2, asin(h) * 6.2 * 1.0) ; sp.x *= mix(1., .45, h);
          float river = exp(-pow(dot(d, normalize(vec3(.42, .55, .72))) * 4.2, 2.)) * (.45 + .9 * fbm3(d.xz * 5. + d.y * 3.));
          vec3 st = field(sp * 22., .06 + .1 * river, .09) * 1.7 + field(sp * 47. + 3., .1 + .28 * river, .13) * .75;
          c += (st + vec3(.36, .42, .62) * river * .11) * stars * smoothstep(.03, .25, h) * (1. - thick);
        }
        c += beam * (smoothstep(.9993, .9996, s) * 2.2 * (1. - thick * .9) + pow(s, 420.) * .7 + pow(s, 24.) * .16) * (1. - cover * .7);
        // The range far off, its faces turned to the light or from it, snow on its heights; then wooded hills, near and
        // nearer, taking less of the sky's colour; and a low town's lights at their foot.
        float az = atan(d.z, d.x);
        float m = crag(az * 2.4 + 2.);
        float r3 = .052 + .13 * (m - .42) * (.75 + .4 * sin(az * 2. + 1.));
        if (h < r3 + .004) {
          float slope = crag(az * 2.4 + 2.035 + h * .8) - m;
          float fold = fbm3(vec2(az * 34. + h * 60., h * 90.));
          float face = clamp(.5 + slope * 5. + (fold - .5) * .9, 0., 1.);
          vec3 rock = mix(mix(hill, low, .42), mix(hill, low, .62) + glow * .1 * toward, face);
          float cap = smoothstep(-.03, .03, h - mix(.085, .03, lying) + (fold - .5) * .07);
          rock = mix(rock, mix(low * .72 + top * .2, mix(low, vec3(1.), .3 * day) + glow * .12, face), cap * .85);
          rock = mix(rock, low, smoothstep(.07, .0, h) * .35);
          c = mix(c, rock, smoothstep(r3 + .0015, r3 - .0015, h));
        }
        float wood = (hash(vec2(floor(az * 420.), 1.)) * .6 + hash(vec2(floor(az * 173.), 5.)) * .4);
        float r2 = .037 + .02 * ridge(az, 4.7) + .0045 * wood * (1. - abs(fract(az * 420.) - .5) * 1.2);
        vec3 near2 = mix(mix(hill, low, .26) + glow * toward * .05, low * .85, lying * .45 * (.4 + .6 * noise(vec2(az * 160., h * 300.))));
        c = mix(c, near2 * (.86 + .28 * noise(vec2(az * 120., h * 260.))), smoothstep(r2 + .0012, r2 - .0012, h));
        vec2 lp = vec2(az * 260., h * 560.); float town = smoothstep(.55, .8, fbm3(vec2(az * 9., 3.))); float lh = hash(floor(lp) + 3.);
        c += vec3(1., .74, .42) * step(.8, lh) * town * smoothstep(.36, .05, length(fract(lp) - .5 - .28 * (vec2(fract(lh * 91.), fract(lh * 37.)) - .5))) * smoothstep(r2 - .004, r2 - .02, h) * step(.0, h) * lamps * .9;
        float r1 = .012 + .01 * ridge(az, 8.9) + .003 * wood;
        c = mix(c, far, smoothstep(r1 + .002, r1 - .004, h));
        // Fog and falling weather close the view in from the ground up.
        c = mix(c, mix(low, mid, .35), murk * smoothstep(.5, .02, h) * .92);
        gl_FragColor = vec4(c, 1.);
      }`,
  });
  const m = new Mesh(new SphereGeometry(300, 48, 32), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}
