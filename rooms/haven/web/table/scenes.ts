import { KOI } from "./koi.ts";
import { CHART, NOISE } from "./tideChart.ts";

/**
 * What the kitchen island can show (#1367): each scene is one picture in shader code, seen from straight above, with
 * no words in it. `paint` is the part that never changes, drawn once into a small picture; `draw` is laid over it every
 * frame. `p` is a place on the island, `A` by 1 with the near edge at 0; `inch` is a real inch on the real counter.
 */

export interface TableScene {
  key: string;
  name: string;
  /** What it is, in a few words, for the Island page. */
  says: string;
  paint?: string;
  draw: string;
  koi?: true;
}

/** How many fingers' rings a scene draws at once. */
export const TOUCHES = 8;

export const HEAD = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;

/** What every scene can use. A touch is where, how many seconds ago, and how hard. */
export const TOOLS = `${NOISE}
uniform float A, inch, t, clock; uniform sampler2D map; uniform vec4 touch[${TOUCHES}]; uniform vec4 koi[${KOI}], coat[${KOI}];
float line(float d, float w){ return smoothstep(w, w * .35, abs(d)); }
float dot2(vec2 v){ return dot(v, v); }
vec2 cellOff(vec2 i){ return vec2(hash(i + 3.7), hash(i + 91.3)); }
// The slope of the rings the fingers have made (xy) and their height (z).
vec3 rings(vec2 p){
  vec3 s = vec3(0.);
  for (int i = 0; i < ${TOUCHES}; i++) {
    vec4 h = touch[i];
    if (h.w <= 0. || h.z > 6.) continue;
    vec2 o = p - h.xy; float d = length(o) + 1e-4, r = h.z * .3, x = (d - r) * 34.;
    float w = h.w * exp(-x * x * .035) * exp(-h.z * .8) * smoothstep(0., .1, h.z);
    s += vec3(o / d * cos(x) * w, sin(x) * w);
  }
  return s;
}
// Light bent by moving water: thin bright threads that cross and slide.
float web(vec2 p, float k){ float a = 1. - abs(vn(p * 9. + vec2(t * .12, k)) - vn(p * 11.5 - vec2(k, t * .1) + 5.)); return pow(a, 15.); }
`;

const TIDE: TableScene = {
  key: "tide",
  name: "Tide",
  says: "The sea chart of the drowned world",
  paint: CHART,
  draw: `vec3 scene(vec2 p){
  vec2 u = p / vec2(A, 1.);
  float sea = texture2D(map, u).b;
  vec3 g = rings(p);
  vec2 swell = vec2(vn(p * 7. + t * .16) - .5, vn(p * 7. - t * .13 + 9.) - .5);
  vec3 m = texture2D(map, u + (g.xy * .012 + swell * .0035) * (.25 + .75 * sea) / vec2(A, 1.)).rgb;
  float run = vn(vec2(p.x * 5. - t * .55, p.y * 9.)) * .6 + vn(vec2(p.x * 13. - t * 1.1, p.y * 15. + 4.)) * .4;
  float v = m.r * 1.15 + m.g * (.42 + 1.05 * run) + web(p, 2.) * smoothstep(.5, .9, vn(p * 3.1 - t * .05 + 2.)) * .08 * sea;
  v += max(0., dot(g.xy, vec2(-.62, .78))) * .75 * (.35 + .65 * sea);
  return v * mix(vec3(.72, .82, 1.), vec3(1., .985, .955), clamp(v * 1.25, 0., 1.));
}`,
};

const KOI_POND: TableScene = {
  key: "koi",
  name: "Koi pond",
  says: "Nine koi that dart from a finger",
  koi: true,
  // r: the bed's stones, lit; g: how deep it lies.
  paint: `varying vec2 vUv; uniform float A;
${NOISE}
void main(){
  vec2 p = vec2(vUv.x * A, vUv.y); float best = 9., next = 9., id = 0.;
  vec2 q = p * 17. + 1.2 * vec2(fbm(p * 5.), fbm(p * 5. + 9.)), i = floor(q);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(float(x), float(y)), o = c + .5 + .42 * (vec2(hash(c), hash(c + 40.)) * 2. - 1.) - q;
    float d = length(o * vec2(1., 1.15));
    if (d < best) { next = best; best = d; id = hash(c + 7.); } else next = min(next, d);
  }
  float dome = clamp((next - best) * 2.2, 0., 1.);
  float deep = clamp(.52 + fbm(p * 1.5 + 3.) * 1.3, 0., 1.);
  float stone = sqrt(dome) * (.28 + .72 * id) * (.8 + .7 * fbm(p * 46.));
  gl_FragColor = vec4(stone, deep, 0., 1.);
}`,
  draw: `
// One koi, nose along +x, one long: its colour, and how much of the spot it covers.
vec4 fish(vec2 q, float beat, vec4 c){
  float s = .5 - q.x; // 0 at the nose, 1 at the tail
  float bend = sin(beat - s * 3.6) * .085 * smoothstep(.12, 1.05, s) * (1. + s);
  q.y -= bend;
  float wide = .125 * pow(clamp(s * 5.5, 0., 1.), .55) * (1. - smoothstep(.22, .8, s) * .86);
  float body = smoothstep(.012, -.012, abs(q.y) - wide) * step(0., s) * smoothstep(.84, .8, s);
  // Side fins that open and close, and a tail like a torn veil.
  vec2 f = vec2(q.x - .2, abs(q.y) - .1); f = mat2(.62, -.78, .78, .62) * f;
  float open = .8 + .2 * sin(beat * .5), fin = smoothstep(.05, .0, length(f * vec2(1. / open, 2.3) + vec2(.075, 0.)) - .085);
  float along = clamp((s - .76) / .3, 0., 1.);
  float veil = step(.76, s) * smoothstep(1.06, .98, s + .1 * smoothstep(.09, 0., abs(q.y))) * smoothstep(.015, 0., abs(q.y) - (.02 + .13 * pow(along, .8)));
  float rays = .55 + .45 * sin(q.y / (.03 + along * .14) * 24.);
  float patches = smoothstep(.0, .05, vn(vec2(s * 4.6 + c.w * 31., q.y * 5. + c.w * 17.)) - (.62 - .3 * fract(c.w * 7.)));
  vec3 skin = mix(vec3(.93, .9, .84), c.rgb, patches);
  float round1 = sqrt(clamp(1. - q.y * q.y / (wide * wide + 1e-4), 0., 1.));
  float scales = .9 + .1 * sin(s * 150.) * sin(q.y * 170.);
  skin *= (.42 + .68 * round1) * mix(1., scales, smoothstep(.14, .2, s));
  skin += .22 * smoothstep(.03, .0, abs(q.y)) * smoothstep(.08, .2, s) * round1;
  skin *= 1. - .85 * smoothstep(.017, .008, length(vec2(s - .085, abs(q.y) - .058)));
  float soft = max(fin * .5, veil * (.3 + .4 * rays));
  vec3 finCol = mix(vec3(.95, .92, .88), c.rgb, .45);
  return vec4(mix(finCol, skin, body), max(body, soft));
}
vec3 pad(vec3 col, vec2 p, vec2 at, float r, float turn, vec2 g){
  at += .004 * vec2(sin(t * .5 + turn * 3.), cos(t * .4 + turn)) + g * .004;
  vec2 o = p - at; float d = length(o), a = atan(o.y, o.x) - turn;
  a = atan(sin(a), cos(a));
  float notch = smoothstep(.0, .012, abs(a) * d - .16 * (d - .1 * r) * smoothstep(0., .4, d / r)), rim = r * (1. + .02 * sin(a * 9. + turn));
  float in1 = smoothstep(.003, -.003, d - rim) * mix(1., notch, step(abs(a), .5));
  col *= 1. - .55 * smoothstep(r * 1.18, r * .8, length(p - at - vec2(.014, -.018)));
  float vein = smoothstep(.022, .0, abs(fract(a * 1.7507 + .5) - .5) * d / r * .6) * smoothstep(1., .2, d / r);
  vec3 leaf = mix(vec3(.028, .13, .06), vec3(.1, .3, .12), .5 + .7 * fbm(p * 24. + turn)) * (.72 + .45 * dot(o / r, vec2(-.6, .7)));
  leaf += vec3(.1, .2, .08) * vein + vec3(.16, .26, .12) * line(d - rim * .975, .004);
  return mix(col, leaf, in1);
}
vec3 bloom(vec3 col, vec2 p, vec2 at){
  vec2 o = p - at - .004 * vec2(sin(t * .5), cos(t * .4)); float d = length(o), a = atan(o.y, o.x);
  if (d > .08) return col;
  for (int i = 0; i < 3; i++) {
    float k = float(i), r = .058 - k * .015, w = abs(cos(a * 4. + k * .55)), e = r * (.45 + .55 * pow(w, .6));
    float on = smoothstep(.002, -.002, d - e);
    col = mix(col, mix(vec3(.86, .4, .55), vec3(1., .9, .93), clamp(d / r + k * .12, 0., 1.)) * (.6 + .4 * w), on);
  }
  return mix(col, vec3(1., .78, .25) * (.7 + .5 * vn(p * 400.)), smoothstep(.013, .009, d));
}
vec3 scene(vec2 p){
  vec3 g = rings(p);
  vec2 swell = vec2(vn(p * 6. + t * .2) - .5, vn(p * 6. - t * .17 + 9.) - .5);
  vec2 q = p + g.xy * .018 + swell * .009;
  vec4 bed = texture2D(map, clamp(q / vec2(A, 1.), 0., 1.));
  float light = web(q, 1.) * .9 + .25 * web(q * 1.7 + 4., 3.);
  vec3 col = mix(vec3(.012, .06, .066), vec3(.17, .27, .23), bed.r * bed.g) * (.42 + .75 * bed.g);
  col += vec3(.2, .42, .36) * light * (.12 + .4 * bed.g) * .55;
  for (int i = 0; i < ${KOI}; i++) {
    vec4 k = koi[i]; float len = coat[i].w, c = cos(k.z), s = sin(k.z); vec2 o = q - k.xy;
    // Its shadow first, on the bed under it.
    vec2 u = o - vec2(.022, -.03);
    if (dot2(u) < len * len * .5) col *= 1. - .5 * fish(vec2(c * u.x + s * u.y, -s * u.x + c * u.y) / len, k.w, vec4(0.)).a;
  }
  for (int i = 0; i < ${KOI}; i++) {
    vec4 k = koi[i]; float len = coat[i].w, c = cos(k.z), s = sin(k.z); vec2 o = q - k.xy;
    if (dot2(o) > len * len * .42) continue;
    vec4 f = fish(vec2(c * o.x + s * o.y, -s * o.x + c * o.y) / len, k.w, vec4(coat[i].rgb, fract(float(i) * .37 + .11)));
    col = mix(col, f.rgb * (.85 + .5 * light), f.a);
  }
  col += vec3(.8, .92, .95) * max(0., dot(g.xy + swell * .12, vec2(-.6, .8))) * .4;
  col = pad(col, p, vec2(.13 * A, .8), .105, .6, g.xy); col = pad(col, p, vec2(.205 * A, .93), .075, 2.4, g.xy); col = pad(col, p, vec2(.055 * A, .6), .06, 4.4, g.xy);
  col = pad(col, p, vec2(.9 * A, .17), .115, 3.6, g.xy); col = pad(col, p, vec2(.8 * A, .07), .07, 1.2, g.xy); col = pad(col, p, vec2(.965 * A, .4), .065, 5.3, g.xy);
  col = bloom(col, p, vec2(.158 * A, .845)); col = bloom(col, p, vec2(.872 * A, .1));
  return col;
}`,
};

const RAIN: TableScene = {
  key: "rain",
  name: "Rain",
  says: "Rain on a street, the lights upside down in it",
  draw: `vec3 drops(vec2 p, float n, float k){
  vec2 q = p * n, i = floor(q); vec3 s = vec3(0.);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(float(x), float(y)); float beat = t * .55 + hash(c + k) * 9., n1 = floor(beat), age = fract(beat);
    vec2 o = q - c - cellOff(c + n1 * 17.3 + k); float d = length(o) + 1e-4, r = age * 1.25, x1 = (d - r) * 15.;
    float w = exp(-x1 * x1 * .1) * (1. - age) * (1. - age) * step(.3, hash(c + n1 * 5.1 + k));
    s += vec3(o / d * cos(x1) * w, w * smoothstep(.09, .0, age) * 3. * smoothstep(.12, 0., d));
  }
  return s;
}
// The street's lights, long and soft, as wet ground draws them out.
vec3 lights(vec2 p){
  vec3 c = vec3(.007, .011, .02) + vec3(.012, .02, .04) * p.y;
  for (int i = 0; i < 16; i++) {
    float f = float(i), w = .028 + .035 * fract(f * .73), l = w * (3.2 + 3. * fract(f * .47)); vec2 at = vec2(A * fract(f * .618 + .07), .12 + .8 * fract(f * .377 + .16));
    vec3 hue = mix(mix(vec3(1., .56, .2), vec3(1., .2, .13), step(.66, fract(f * .41))), mix(vec3(.2, .5, 1.), vec3(.12, .85, .66), step(.74, fract(f * .29))), step(.58, fract(f * .53)));
    vec2 o = (p - at) / vec2(w, l); float d = dot2(o);
    c += hue * (.62 * exp(-d * 1.1) + .95 * exp(-d * 7.) + .07 * exp(-d * .16)) * (.8 + .2 * sin(t * .3 + f * 2.));
  }
  return c;
}
vec3 scene(vec2 p){
  vec3 a = drops(p, 4.6, 1.), b = drops(p, 8., 7.), e = drops(p, 13., 23.), g = rings(p);
  vec2 slope = a.xy + b.xy * .7 + e.xy * .5 + g.xy * 1.6 + .4 * vec2(vn(p * 5. + t * .3) - .5, vn(p * 5. - t * .3 + 4.) - .5);
  // Tarmac shows through where the water is thin.
  float dry = smoothstep(.0, .2, fbm(p * 2.2 + 8.)) * .7, grit = fbm(p * 170.) + .5 * fbm(p * 60.);
  vec3 c = lights(p + slope * .062) * mix(1., .55 + 1.1 * max(0., grit + .2), dry) + vec3(.03, .035, .045) * dry * max(0., grit + .3);
  float face = dot(slope, vec2(-.55, .83));
  c += (vec3(.5, .64, .9) * .34 + lights(p + slope * .2) * .8) * max(0., face) * mix(1., .55, dry);
  return c * (1. - .4 * clamp(-face, 0., 1.)) + vec3(.75, .86, 1.) * (a.z + b.z + e.z) * .4;
}`,
};

const EMBERS: TableScene = {
  key: "embers",
  name: "Embers",
  says: "A bed of coals that flares where it is touched",
  // r: how far from a crack; g: which coal; b: its ash; a second, finer set of cracks in a.
  paint: `varying vec2 vUv; uniform float A;
${NOISE}
vec2 coals(vec2 q){
  vec2 i = floor(q); float a = 9., b = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(float(x), float(y)); float d = length(c + .5 + .4 * (vec2(hash(c), hash(c + 40.)) * 2. - 1.) - q);
    if (d < a) { b = a; a = d; id = hash(c + 7.); } else b = min(b, d);
  }
  return vec2(b - a, id);
}
void main(){
  vec2 p = vec2(vUv.x * A, vUv.y), w = p + .05 * vec2(fbm(p * 6.), fbm(p * 6. + 8.)) + .012 * vec2(fbm(p * 30.), fbm(p * 30. + 4.));
  vec2 big = coals(w * 8.5), fine = coals(w * 27. + 9.);
  gl_FragColor = vec4(big.x, big.y, clamp(.5 + fbm(p * 38.) * 1.3 + .4 * fbm(p * 9.), 0., 1.), clamp(fine.x * 2., 0., 1.));
}`,
  draw: `vec3 fire(float h){ return vec3(1.25, .3, .045) * h + vec3(.5, .55, .12) * h * h + vec3(.1, .22, .42) * h * h * h * .55; }
vec3 scene(vec2 p){
  vec4 m = texture2D(map, p / vec2(A, 1.));
  // Air moving over the coals: slow breaths, and quicker licks inside them.
  float air = .5 + 1.15 * fbm(p * 1.7 + vec2(t * .07, -t * .05)) + .16 * sin(t * .5 + p.x * 2.), lick = vn(p * 9. + vec2(t * .5, t * .3)) * .6 + vn(p * 21. - t * .7) * .4;
  for (int i = 0; i < ${TOUCHES}; i++) { vec4 h = touch[i]; if (h.w > 0. && h.z < 9.) { float d = length(p - h.xy); air += h.w * 1.1 * exp(-h.z * .5) * exp(-d * d / (.012 + .025 * h.z)); } }
  float heat = clamp(air * (.55 + .75 * m.g), 0., 1.7);
  float crack = exp(-m.r * 9.) , vein = exp(-m.a * 3.4);
  float glow = heat * (crack * (.55 + .8 * lick) + vein * .36 * smoothstep(.35, 1.1, heat) * (.4 + lick) + .13 * heat * lick);
  // Grey ash over black coal, lit red from beside it.
  float top = smoothstep(.04, .42, m.r);
  vec3 c = vec3(.055, .05, .048) * m.b * top * (1. + 1.2 * m.g) + vec3(.12, .02, .004) * heat * (1. - .5 * top);
  c += fire(glow);
  // Sparks that lift and go out.
  for (int k = 0; k < 2; k++) {
    float f = float(k); vec2 q = p * (5.5 + f * 4.) + vec2(sin(p.y * 6. + t * .7 + f) * .3, -t * (.32 + f * .2)); vec2 i = floor(q), o = fract(q) - .2 - .6 * cellOff(i + f * 50.);
    float on = fract(hash(i + f * 9.) + t * .13), s = step(.72, hash(i + 61. + f)) * sin(on * 3.1416);
    c += vec3(1.6, .75, .22) * s * exp(-dot2(o) * 900.) + vec3(.5, .13, .03) * s * exp(-dot2(o) * 60.) * .35;
  }
  return c;
}`,
};

const SKY: TableScene = {
  key: "sky",
  name: "Night sky",
  says: "The Milky Way turning, a shooting star where you touch",
  draw: `vec3 stars(vec2 p, float n, float few, float size){
  vec2 q = p * n, i = floor(q), f = fract(q); vec2 o = f - .2 - .6 * cellOff(i); float h = hash(i + 17.), on = step(few, h), b = pow((h - few) / (1. - few), 3.);
  float d = length(o) / size, tw = .75 + .25 * sin(t * (1.2 + 3. * hash(i + 5.)) + h * 90.);
  vec3 hue = mix(vec3(.68, .8, 1.), vec3(1., .84, .66), hash(i + 29.));
  return hue * on * (.25 + 1.5 * b) * tw * (exp(-d * d) + .16 * b * exp(-d * .8));
}
float streak(vec2 p, vec2 at, vec2 way, float age){
  float go = age * 1.1, fade = exp(-age * 2.6); vec2 o = p - at; float s = dot(o, way), d = abs(dot(o, vec2(-way.y, way.x)));
  float tail = smoothstep(go - .42, go, s) * step(s, go) * step(-.02, s);
  return fade * (tail * exp(-d * 420.) * 1.6 + exp(-dot2(o - way * go) * 9000.) * 2.);
}
vec3 scene(vec2 p){
  // The sky turns about a pole off the far edge.
  vec2 pole = vec2(A * .36, 1.35); float a = t * .0065, c = cos(a), s = sin(a); vec2 q = mat2(c, s, -s, c) * (p - pole);
  float band = q.y * .72 + q.x * .69 + .62, dust = fbm(q * 3.1 + 5.), cloud = exp(-pow(band + dust * .3, 2.) * 11.);
  float rift = smoothstep(.02, .3, fbm(q * 5.2 + 21.) + .14 - abs(band) * .7), milk = cloud * (.55 + 1.1 * dust) * (1. - .8 * rift);
  vec3 col = vec3(.006, .009, .02) + vec3(.012, .012, .026) * (1. - p.y);
  col += milk * mix(vec3(.2, .23, .38), vec3(.46, .36, .34), clamp(cloud * 1.2 - .25 + dust, 0., 1.)) * .85;
  col += pow(max(0., fbm(q * 7. + 40.) + .1), 2.) * cloud * vec3(.6, .12, .26) * 1.2;
  col += stars(q, 46., .9 - .35 * cloud, .13) * (.35 + .9 * cloud) * (1. - .6 * rift * cloud) + stars(q + 9., 24., .86, .085) * .8 + stars(q + 31., 8., .8, .05) * 1.5;
  for (int i = 0; i < ${TOUCHES}; i++) { vec4 h = touch[i]; if (h.w > 0. && h.z < 2.5) { float w = 2.6 + 6.28 * hash(h.xy); col += vec3(.85, .93, 1.) * streak(p, h.xy, vec2(cos(w), sin(w)), h.z); } }
  // One of its own now and then.
  float n = floor(t / 7.), age = fract(t / 7.) * 7. - 3.; vec2 r = cellOff(vec2(n, n * 1.7));
  if (age > 0. && age < 2.5) col += vec3(.85, .93, 1.) * streak(p, vec2(r.x * A, .3 + .6 * r.y), normalize(vec2(r.y - .5, -.45)), age);
  return col;
}`,
};

const DINNER: TableScene = {
  key: "dinner",
  name: "Dinner",
  says: "Four places set in light, candles down the middle",
  draw: `float lace(vec2 o, float r){
  float d = length(o), a = atan(o.y, o.x), w = .0016;
  float s = line(d - r, w * 1.5) + .7 * line(d - r * 1.05, w);
  float petal = r * (1.17 + .07 * abs(cos(a * 12.))), leaf = r * (1.12 + .1 * abs(sin(a * 12.)));
  s += .8 * line(d - petal, w * 1.2) + .4 * line(d - leaf, w);
  float bead = fract(a * 7.6394) - .5; s += .9 * smoothstep(.0035, .0015, length(vec2(bead * d * .1309, d - r * 1.285)));
  return s;
}
float flame(float f){ return .78 + .3 * vn(vec2(t * 3.1 + f * 20., f)) + .12 * vn(vec2(t * 11., f * 7.)); }
float stick(vec2 o, float y0, float y1, float w){ return smoothstep(w, w * .5, length(vec2(o.x, o.y - clamp(o.y, y0, y1)))); }
vec3 scene(vec2 p){
  float r = 5.2 * inch, flick = 0.; vec3 gold = vec3(1., .72, .38), col = vec3(.03, .012, .008);
  // Linen, barely lit.
  float weave = .5 + .25 * sin(p.x * 900.) * sin(p.y * 900.) + fbm(p * 6.) * .4;
  // Candles down the far side of the middle, each with a flicker of its own.
  for (int i = 0; i < 5; i++) {
    float f = float(i); vec2 o = p - vec2(A * (f + .5) / 5., .66 + .05 * sin(f * 2.4)); float fl = flame(f);
    flick += fl * exp(-dot2(o) * 17.);
  }
  col += vec3(.36, .16, .07) * flick * weave * .62;
  // A vine that runs the length of the table between them.
  float y = .66 + .055 * sin(p.x * 5.2 + .4) + .02 * sin(p.x * 11. + t * .15);
  col += vec3(.42, .5, .24) * line(p.y - y, .0022) * .8;
  for (int k = 0; k < 2; k++) {
    float side = float(k) * 2. - 1., n = floor(p.x * 15. + float(k) * .5), x = (n + .5 - float(k) * .5) / 15., yy = .66 + .055 * sin(x * 5.2 + .4) + .02 * sin(x * 11. + t * .15);
    vec2 o = p - vec2(x, yy); float w = side * (.8 + .3 * hash(vec2(n, side))) + .05 * sin(t * .8 + n); o = vec2(cos(w) * o.x + sin(w) * o.y, -sin(w) * o.x + cos(w) * o.y);
    float l = .034 + .014 * hash(vec2(n, 3.)), e = abs(o.y) - .3 * l * sin(3.1416 * clamp(o.x / l, 0., 1.));
    col += step(0., o.x) * step(o.x, l) * (vec3(.2, .28, .1) * smoothstep(.001, -.003, e) * (.6 + .5 * flick) + vec3(.6, .66, .34) * line(e, .0016) * .6);
  }
  for (int i = 0; i < 5; i++) {
    float f = float(i); vec2 o = p - vec2(A * (f + .5) / 5., .66 + .05 * sin(f * 2.4)); float fl = flame(f), d = length(o);
    // The glass it stands in, the wax, and the flame seen from above.
    col = mix(col, vec3(.95, .5, .2) * (.3 + .5 * fl * exp(-d * d * 900.)), smoothstep(.036, .033, d));
    col += vec3(1., .55, .2) * fl * .2 * exp(-d * d * 60.) + vec3(1.3, .95, .55) * fl * exp(-d * d * 9000. / fl) * 1.3 + vec3(1., .8, .5) * .5 * line(d - .035, .0022);
  }
  // Four places along the near side, where the stools are.
  float seat = A / 4., n = clamp(floor(p.x / seat), 0., 3.); vec2 o = p - vec2((n + .5) * seat, .285);
  float breath = .86 + .14 * sin(t * .7 - n * .9), d = length(o);
  col += gold * lace(o, r) * breath * .95 + vec3(1., .9, .76) * .2 * smoothstep(r, r * .9, d) * breath;
  // A fork to the left; a knife and a spoon to the right.
  vec2 k1 = o + vec2(r * 1.47, 0.), k2 = o - vec2(r * 1.45, 0.), k3 = o - vec2(r * 1.63, 0.);
  float tools = stick(k1, -.095, .03, .0034) + stick(k1, .036, .046, .0085) + stick(vec2(abs(abs(k1.x) - .0035) - .0018, k1.y), .046, .088, .0017);
  tools += stick(k2, -.095, -.02, .004) + smoothstep(.0015, -.0005, max(max(-.004 - k2.x, k2.x - .0045), max(-.02 - k2.y, k2.y - .088 - k2.x * 2.4)));
  tools += stick(k3, -.095, .05, .0032) + smoothstep(1.1, .85, length(vec2(k3.x, k3.y - .068) / vec2(.0115, .021)));
  col += gold * min(1., tools) * .75 * breath;
  vec2 g = o - vec2(r * 1.2, r * 1.62); col += vec3(1., .86, .66) * (line(length(g) - .036, .002) + .4 * line(length(g) - .029, .0014) + .1 * smoothstep(.036, .0, length(g)));
  // Petals drifting over all of it.
  for (int k = 0; k < 2; k++) {
    float f = float(k); vec2 q = p * (3.4 + f * 1.7) + vec2(t * .05 + .2 * sin(t * .3 + f), t * .035), i = floor(q), u = fract(q) - .25 - .5 * cellOff(i + f * 30.); float w = t * .3 * (hash(i) - .5) * 4. + hash(i) * 6.3;
    u = mat2(cos(w), -sin(w), sin(w), cos(w)) * u; float e = length(u * vec2(1., 1.9) + vec2(0., u.x * u.x * 5.)) - .05;
    col += step(.68, hash(i + 13. + f)) * smoothstep(.006, -.012, e) * vec3(.75, .24, .26) * (.5 + 3. * abs(u.x)) * (.35 + .5 * flick);
  }
  vec3 h = rings(p); return col + gold * max(0., h.z) * .22;
}`,
};

const BATTLE: TableScene = {
  key: "battle",
  name: "Battle map",
  says: "A torchlit dungeon in real one-inch squares",
  // r: the floor or the wall's top, lit; g: 1 on the floor; b: water; a: how deep in the wall's shadow.
  paint: `varying vec2 vUv; uniform float A, inch;
${NOISE}
float box(vec2 p, vec2 a, vec2 b){ vec2 c = (a + b) * .5, d = abs(p - c) - (b - a) * .5; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
// In inches from the near left corner: rooms and halls, whole squares, five feet each.
float open1(vec2 q){
  float d = box(q, vec2(3., 4.), vec2(21., 18.));
  d = min(d, box(q, vec2(5., 25.), vec2(19., 39.)));
  d = min(d, box(q, vec2(10., 17.), vec2(13., 26.)));
  d = min(d, length(q - vec2(42., 22.)) - 15.5);
  d = min(d, box(q, vec2(20., 9.), vec2(32., 13.)));
  d = min(d, box(q, vec2(18., 30.), vec2(33., 33.)));
  d = min(d, box(q, vec2(54., 20.), vec2(63., 24.)));
  d = min(d, box(q, vec2(62., 6.), vec2(80., 20.)));
  d = min(d, box(q, vec2(62., 24.), vec2(80., 38.)));
  d = min(d, box(q, vec2(62., 19.), vec2(66., 25.)));
  // Pillars, and the dais.
  for (int i = 0; i < 6; i++) { float w = float(i) * 1.0472 + .52; d = max(d, 1.25 - length(q - vec2(42., 22.) - 10.5 * vec2(cos(w), sin(w)))); }
  d = max(d, 1.1 - length(q - vec2(68., 12.))); d = max(d, 1.1 - length(q - vec2(74., 12.)));
  return d;
}
float river(vec2 q){ return abs(q.x - 42. - 4.5 * sin(q.y * .16 + .6) - 1.2 * sin(q.y * .47)) - 2.1 - .5 * vn(q * .8); }
void main(){
  vec2 p = vec2(vUv.x * A, vUv.y), q = p / inch;
  float rough = (vn(q * 1.7) - .5) * .5 + (vn(q * 5.) - .5) * .18, d = open1(q) + rough * .55;
  float bridge = box(q, vec2(33., 20.), vec2(51., 24.));
  float wet = smoothstep(.12, -.12, river(q)) * smoothstep(-.1, .3, bridge) * step(d, .4);
  // Flagstones: some squares, some doubled, each a shade of its own, worn at the edges.
  vec2 s = floor(q), pair = floor(q / 2.); float big = step(.62, hash(pair + 3.)); vec2 id = mix(s, pair * 2. + .5, big), f = mix(fract(q), fract(q / 2.), big) - .5;
  float rim = (.5 - max(abs(f.x), abs(f.y))) * (1. + big), shade = .55 + .5 * hash(id) + .55 * fbm(q * 1.3) + .3 * fbm(q * 7.);
  float crack = smoothstep(.05, .0, abs(fbm(q * .55 + 30.)) ) * step(.45, vn(q * .3 + 8.));
  float floor1 = shade * smoothstep(.0, .09, rim + rough * .06) * (1. - .55 * crack) * .5 + .06 * line2(rim);
  // Planks over the water.
  if (bridge < 0.) { float b = fract(q.x * 1.6); floor1 = (.32 + .3 * hash(vec2(floor(q.x * 1.6), 2.)) + .2 * fbm(q * vec2(2., 14.))) * smoothstep(0., .1, min(b, 1. - b)); }
  float e = .12, hx = vn((q + vec2(e, 0.)) * 1.3) + .5 * vn((q + vec2(e, 0.)) * 3.1) - vn((q - vec2(e, 0.)) * 1.3) - .5 * vn((q - vec2(e, 0.)) * 3.1);
  float rock = clamp(.13 + hx * .55 + .16 * fbm(q * 4.), 0., 1.) * smoothstep(3.2, .3, d);
  float on = smoothstep(.06, -.06, d);
  float lip = smoothstep(.34, .1, abs(d - .2)) * .75;
  gl_FragColor = vec4(mix(rock + lip * .55, floor1, on), on, wet, clamp(-d / 1.6, 0., 1.));
}`.replace("void main(){", "float line2(float x){ return smoothstep(.06, .02, abs(x - .1)); }\nvoid main(){"),
  draw: `vec3 torch(vec2 q, vec2 at, float k){
  float f = .8 + .32 * vn(vec2(t * 4. + k * 9., k)) + .1 * sin(t * 13. + k * 5.), d = length(q - at);
  return vec3(1.25, .66, .27) * f * (.95 / (1. + d * d * .035) - .04) * step(d, 24.) + vec3(2.4, 1.5, .6) * exp(-d * d * 7.) * f;
}
vec3 scene(vec2 p){
  vec2 q = p / inch; vec3 g = rings(p); vec4 m = texture2D(map, p / vec2(A, 1.));
  vec3 lit = vec3(.36, .41, .55);
  lit += torch(q, vec2(5., 16.6), 1.) + torch(q, vec2(19.4, 5.4), 2.) + torch(q, vec2(17.4, 37.6), 3.) + torch(q, vec2(6.4, 26.4), 4.);
  lit += torch(q, vec2(31.4, 33.), 5.) + torch(q, vec2(52.8, 11.4), 6.) + torch(q, vec2(78.4, 18.6), 7.) + torch(q, vec2(78.4, 36.6), 8.);
  // Something green in the far room.
  float dg = length(q - vec2(71., 31.)); lit += vec3(.16, .95, .5) * (.8 + .2 * sin(t * 1.3)) * .9 / (1. + dg * dg * .06);
  float shade = mix(1., .32 + .68 * m.a, m.g);
  vec3 c = vec3(.5, .47, .44) * m.r * lit * shade;
  // The river runs, and catches the torches.
  vec2 w = q * .5 + g.xy * .3; float run = vn(vec2(w.x * 2.2, w.y * 1.1 - t * 1.1)) * .6 + vn(vec2(w.x * 5., w.y * 2.6 - t * 1.9)) * .4, foam = pow(1. - abs(run * 2. - 1.), 9.);
  c = mix(c, vec3(.012, .05, .075) * (1. + lit) + (vec3(.16, .3, .34) * foam + vec3(.3) * max(0., g.z)) * (.3 + lit * .7), m.b);
  // The circle on the far room's floor.
  float a = atan(q.y - 31., q.x - 71.); c += vec3(.12, .9, .5) * m.g * (line(dg - 4.5, .09) + line(dg - 3.6, .06) + .8 * line(dg - 4.05, .3) * step(.5, fract(a * 3.8197 + t * .08)) * step(.3, fract(a * 11.46))) * (.5 + .3 * sin(t * 1.3));
  // Five feet a square, an inch on the counter.
  vec2 s = abs(fract(q + .5) - .5); c += vec3(.5, .56, .66) * .17 * smoothstep(.045, .015, min(s.x, s.y)) * m.g;
  // A touch marks twenty feet round it.
  for (int i = 0; i < ${TOUCHES}; i++) { vec4 h = touch[i]; if (h.w > .9 && h.z < 4.) { float d = length(p - h.xy) / inch, go = 4. * (1. - exp(-h.z * 7.)); c += vec3(.8, .9, 1.) * smoothstep(4., 2.6, h.z) * (line(d - go, .1) + .09 * step(d, go)); } }
  return c * 1.25;
}`,
};

const CLOCK: TableScene = {
  key: "clock",
  name: "Clock",
  says: "The time, a ring in the water every second",
  draw: `float hand(vec2 o, float turn, float from, float to, float w){ vec2 d = vec2(sin(turn), cos(turn)); float s = clamp(dot(o, d), from, to); return smoothstep(w, w * .55, length(o - d * s)); }
vec3 scene(vec2 p){
  vec2 o = p - vec2(A * .5, .5); float d = length(o), a = atan(o.x, o.y), sec = fract(clock / 60.) * 60., tick = fract(sec); vec3 g = rings(p);
  // The second lands in the middle and spreads; the last few are still on their way out.
  float wave = 0.;
  for (int i = 0; i < 5; i++) { float age = tick + float(i), x = (d - age * .27) * 30.; wave += cos(x) * exp(-x * x * .045) * exp(-age * .62) * smoothstep(0., .12, age); }
  vec2 n = o / (d + 1e-3) * wave * .5 + g.xy; vec2 q = p + n * .012;
  float water = .5 + .9 * fbm(q * 2.6 + vec2(t * .03, 0.)) + .5 * fbm(q * 9. - t * .05);
  float v = .02 + .1 * water * water * water + max(0., dot(n, vec2(-.6, .8))) * .62;
  float R = .4, turn = a / 6.28318;
  // Sixty marks, the hours longer; the minute lights those it has passed.
  float m = fract(turn * 60. + .5) - .5, id = mod(floor(turn * 60. + .5), 60.), hour = step(mod(id, 5.), .5), arc = abs(m) * d * .10472;
  float mark = smoothstep(.0028, .0012, arc - hour * .0012) * smoothstep(.002, 0., R - (.02 + .034 * hour) - d) * smoothstep(.002, 0., d - R);
  float gone = step(id, floor(mod(clock / 60., 60.)));
  v += mark * mix(.24, 1., max(gone, 0.)) * (1. - .25 * (1. - hour));
  // The second runs round outside with a tail of light.
  float back = fract(sec / 60. - turn); v += line(d - (R + .032), .0024) * (pow(1. - back, 14.) * 1.4 + .1) + 1.3 * smoothstep(.009, .003, length(o - (R + .032) * vec2(sin(sec * .10472), cos(sec * .10472))));
  float mt = mod(clock / 3600., 1.) * 6.28318, ht = mod(clock / 43200., 1.) * 6.28318, hh = hand(o, ht, .035, .2, .0085), mm = hand(o, mt, .035, .325, .0048);
  v *= 1. - .6 * smoothstep(.03, .0, 1. - max(hand(o - vec2(.006, -.008), ht, .035, .2, .02), hand(o - vec2(.006, -.008), mt, .035, .325, .016)));
  v = max(v, max(hh, mm) * 1.15); v = max(v, smoothstep(.0135, .011, d) * 1.15 - smoothstep(.006, .004, d));
  return v * mix(vec3(.72, .82, 1.), vec3(1., .985, .955), clamp(v * 1.25, 0., 1.));
}`,
};

export const TABLE_SCENES: readonly TableScene[] = [TIDE, KOI_POND, RAIN, EMBERS, SKY, DINNER, BATTLE, CLOCK];

export const sceneOf = (key: string | null | undefined): TableScene | undefined => TABLE_SCENES.find((s) => s.key === key);
