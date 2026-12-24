/**
 * The Tide's chart in shader code (#1367), shared by the Island page (../tideTable.ts) and the full-screen table
 * (./table.ts). No 3D library here: the full-screen page must start at once.
 */

export const NOISE = `float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
const mat2 TURN = mat2(.8, .6, -.6, .8);
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * (vn(p) - .5); p = TURN * p * 2.03 + 7.1; a *= .5; } return s; }
float ridge(vec2 p){ float s = 0., a = .5, w = 1.; for (int i = 0; i < 6; i++) { float n = 1. - abs(vn(p) * 2. - 1.); n *= n * w; w = clamp(n * 1.7, 0., 1.); s += a * n; p = TURN * p * 2.07 + 3.7; a *= .5; } return s; }`;

/** r: the land and the sea bed, lit; g: what shines (coasts, currents); b: how much of it is water. */
export const CHART = `varying vec2 vUv; uniform float aspect; uniform vec2 px; ${NOISE}
// The great current's line across the chart, and the two that join it.
float bend(float x, float k){ return .5 + .2 * sin(x * 1.55 + k * 2.1) + .09 * sin(x * 3.7 + 1.3 + k * 4.) + .035 * sin(x * 8.3 + k); }
float land(vec2 p){
  vec2 w = p + .34 * vec2(fbm(p * 1.3 + 4.), fbm(p * 1.3 + 19.));
  float h = ridge(w * 1.25 + 2.3) * .95 + fbm(w * .8 + 11.) * 1.1 - .33;
  float d = abs(p.y - bend(p.x, 0.));
  h -= .36 * exp(-d * d * 90.);
  float e = abs(p.y - bend(p.x, 1.) - .16 * sin(p.x * 1.1));
  return h - .2 * exp(-e * e * 160.);
}
float strands(vec2 p, float k, float wide){
  float s = 0.;
  for (int i = 0; i < 7; i++) {
    float f = float(i), open = wide * (.35 + .9 * vn(vec2(p.x * 1.4 + k * 5., k)));
    float y = bend(p.x, k) + (k > .5 ? .16 * sin(p.x * 1.1) : 0.) + (f - 3.) * open * .33 * (vn(vec2(p.x * 2.1 + f * 3.1, f + k * 9.)) * 2. - .6);
    float d = abs(p.y - y) / (1. + .5 * abs(cos(p.x * 1.55 + k * 2.1)));
    s += (.0016 / (d + .0016)) * (.35 + .75 * vn(vec2(p.x * 3. + f * 7., k))) + .0009 / (d * d * 60. + .004) * .02;
  }
  return s;
}
void main(){
  vec2 p = vec2(vUv.x * aspect, vUv.y);
  float e = px.y;
  float h = land(p), hx = land(p + vec2(e, 0.)) - h, hy = land(p + vec2(0., e)) - h;
  float slope = length(vec2(hx, hy)) + 1e-5;
  // Lit from the far left, low, so every ridge has a bright side and a black one.
  vec3 n = normalize(vec3(-hx, -hy, e * 1.15));
  float lit = max(0., dot(n, normalize(vec3(-.62, .5, .5))));
  float sea = 1. - smoothstep(-.012, .012, h);
  float up = clamp(h * 1.9, 0., 1.);
  float rock = (.018 + .5 * up) * pow(lit, 2.2) * (1.1 + .5 * fbm(p * 34.)) + .012;
  float lines = 26., near = (.5 - abs(fract(h * lines) - .5)) / (slope * lines);
  float contour = 1. - smoothstep(.35, 1.15, near);
  rock += contour * (.05 + .13 * lit) * (1. - .5 * up);
  // Under water: the old land's lines, fainter the deeper they lie.
  float deep = clamp(-h * 2.6, 0., 1.), under = (.5 - abs(fract(h * 15.) - .5)) / (slope * 15.);
  float bed = .02 * (1. - deep) + .05 * (1. - smoothstep(.35, 1.1, under)) * (1. - deep);
  float coast = exp(-abs(h) / slope * .55) * .85 + exp(-abs(h) * 42.) * .07;
  float light = strands(p, 0., .1) + .55 * strands(p, 1., .07);
  light *= .35 + .65 * sea;
  gl_FragColor = vec4(mix(rock, bed, sea), clamp(coast * .6 + light * .62, 0., 1.), sea, 1.);
}`;
