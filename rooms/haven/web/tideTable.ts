import * as THREE from "three";

/**
 * The picture on the kitchen island (#1367): the Tide as a chart of a drowned world, in the Tide's own look
 * (black water, silver relief with a survey's contour lines, currents of white light running between the lands). The
 * Haven's house shows it lying on the island, and the Island page is the same picture to touch.
 *
 * The chart is painted once on the graphics card into a small picture (`chart`), so a frame only has to lay the water,
 * the light and the fog over it. `Waves` is the water: a grid worked out here, pushed by fingers and pieces.
 */

const NOISE = `float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), u.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), u.x), u.y); }
const mat2 TURN = mat2(.8, .6, -.6, .8);
float fbm(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * (vn(p) - .5); p = TURN * p * 2.03 + 7.1; a *= .5; } return s; }
float ridge(vec2 p){ float s = 0., a = .5, w = 1.; for (int i = 0; i < 6; i++) { float n = 1. - abs(vn(p) * 2. - 1.); n *= n * w; w = clamp(n * 1.7, 0., 1.); s += a * n; p = TURN * p * 2.07 + 3.7; a *= .5; } return s; }`;

const QUAD = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/** r: the land and the sea bed, lit; g: what shines (coasts, currents); b: how much of it is water. */
const CHART = `varying vec2 vUv; uniform float aspect; uniform vec2 px; ${NOISE}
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

export interface Chart {
  texture: THREE.Texture;
  dispose(): void;
}

/** Paints the chart for a table `aspect` times as long as it is deep, `tall` pixels deep. */
export function chart(renderer: THREE.WebGLRenderer, aspect: number, tall: number): Chart {
  const w = Math.round(tall * aspect);
  const target = new THREE.WebGLRenderTarget(w, tall, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
  target.texture.anisotropy = 8;
  const mat = new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: CHART, uniforms: { aspect: { value: aspect }, px: { value: new THREE.Vector2(1 / w, 1 / tall) } }, depthTest: false, depthWrite: false, toneMapped: false });
  const geo = new THREE.PlaneGeometry(2, 2), scene = new THREE.Scene(), quad = new THREE.Mesh(geo, mat);
  quad.frustumCulled = false;
  scene.add(quad);
  const was = renderer.getRenderTarget(), shadows = renderer.shadowMap.needsUpdate;
  renderer.setRenderTarget(target);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(was);
  renderer.shadowMap.needsUpdate = shadows;
  geo.dispose();
  mat.dispose();
  return { texture: target.texture, dispose: () => target.dispose() };
}

/** Pieces the picture can answer to at once: his spec asks for two to five. */
export const PIECES = 5;
/** The ring of light a piece stands in, in table depths. */
export const RING = 0.058;

const TABLE = `varying vec2 vUv; uniform sampler2D map, waves; uniform vec2 cell; uniform float aspect, t, fog, dim, open, trail; uniform vec4 path; uniform vec3 pieces[${PIECES}];
${NOISE}
void main(){
  vec4 c = texture2D(waves, vUv);
  vec2 g = vec2(texture2D(waves, vUv + vec2(cell.x, 0.)).r - texture2D(waves, vUv - vec2(cell.x, 0.)).r, texture2D(waves, vUv + vec2(0., cell.y)).r - texture2D(waves, vUv - vec2(0., cell.y)).r);
  vec2 p = vec2(vUv.x * aspect, vUv.y);
  // A slow swell of its own, so still water is never dead.
  vec2 swell = vec2(vn(p * 7. + t * .16) - .5, vn(p * 7. - t * .13 + 9.) - .5);
  float sea = texture2D(map, vUv).b;
  vec2 q = vUv + (g * .05 + swell * .0035) * (.25 + .75 * sea) / vec2(aspect, 1.);
  vec3 m = texture2D(map, q).rgb;
  float run = vn(vec2(p.x * 5. - t * .55, p.y * 9.)) * .6 + vn(vec2(p.x * 13. - t * 1.1, p.y * 15. + 4.)) * .4;
  // Light bent by the surface: thin bright threads that cross and slide, in patches.
  float web = 1. - abs(vn(p * 13. + swell * 2.5 + t * .11) - vn(p * 17. - swell * 2. - t * .09 + 5.));
  float glint = pow(web, 16.) * smoothstep(.5, .9, vn(p * 3.1 - t * .05 + 2.)) * .32 * sea;
  float v = m.r + m.g * (.42 + .95 * run) + glint * .16;
  // The waves catch the light on the side that faces it, on water and, fainter, over the land.
  float face = dot(g, vec2(-.62, .78));
  v += (max(0., face) * 1.5 + abs(c.r) * .16) * (.35 + .65 * sea);
  // A ring's crest is a line, not only a slope.
  v += smoothstep(.05, .14, face) * .16 * (.3 + .7 * sea);
  v *= 1. - .35 * clamp(-face * 2., 0., 1.);
  // Every piece stands in a ring of its own light.
  float near = 0., ragged = fog > 0. ? .05 * fbm(p * 9. + t * .1) : 0.;
  for (int i = 0; i < ${PIECES}; i++) {
    if (pieces[i].z <= 0.) continue;
    float d = distance(p, vec2(pieces[i].x * aspect, pieces[i].y)), r = pieces[i].z;
    v += .62 * smoothstep(.0055, .0, abs(d - r)) + .3 * smoothstep(.004, .0, abs(d - r * 1.32)) * step(.5, fract(atan(p.y - pieces[i].y, p.x - pieces[i].x * aspect) * 3.8197 + t * .12)) + .17 * exp(-d * d / (r * r * 5.));
    near = max(near, 1. - smoothstep(.17, .34, d + ragged));
  }
  // The fog of war: it lifts round the pieces, and where they have been it stays thin.
  if (fog > 0.) {
    float bank = .55 + .9 * fbm(p * 3.2 + vec2(t * .035, -t * .02)) + .5 * fbm(p * 8. - t * .03);
    float thick = fog * (1. - near) * mix(1., .42, c.g);
    v = mix(v, .012 + .085 * clamp(bank, 0., 1.), clamp(thick, 0., 1.) * .985);
  }
  // The way a piece has come since it was picked up: where it stood, and dashes to where it is.
  if (trail > 0.) {
    vec2 a = vec2(path.x * aspect, path.y), b = vec2(path.z * aspect, path.w) - a, o = p - a;
    float len = max(length(b), 1e-4), s = clamp(dot(o, b) / len, 0., len), off = length(o - b / len * s);
    float line = smoothstep(.0065, .003, off) * step(.4, fract(s * 26. - t * .9)) * step(${RING}, s) * step(s, len - ${RING});
    v += trail * (.85 * line + .55 * smoothstep(.005, .0, abs(length(o) - .024)) + .12 * exp(-off * 34.));
  }
  // The projector coming on: the light opens from the middle, a bright edge ahead of it.
  if (open < 1.) {
    float front = open * (aspect * .5 + .75) - length((p - vec2(aspect * .5, .5)) * vec2(1., 1.25)) + .06 * (vn(p * 6.) - .5);
    v = v * smoothstep(0., .3, front) + .7 * exp(-front * front * 700.) * (1. - open);
  }
  vec2 rim = min(vUv, 1. - vUv) * vec2(aspect, 1.);
  float edge = smoothstep(0., .012, min(rim.x, rim.y));
  vec3 col = v * mix(vec3(.72, .82, 1.), vec3(1., .985, .955), clamp(v * 1.25, 0., 1.));
  gl_FragColor = vec4(col * dim, edge);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface TableUniforms {
  [k: string]: THREE.IUniform;
  t: { value: number };
  fog: { value: number };
  /** The projector's brightness, 0 to 1 (daylight washes it out). */
  dim: { value: number };
  pieces: { value: THREE.Vector3[] };
  /** How far the picture has opened since the projector came on, 0 to 1. */
  open: { value: number };
  /** A move being made, (u, v) from and to, and how bright its line is. */
  path: { value: THREE.Vector4 };
  trail: { value: number };
}

/** The lit surface: the chart with the water, the pieces' light and the fog over it. `pieces` are (u, v, ring). */
export function tableMaterial(map: THREE.Texture, aspect: number, waves: Waves): THREE.ShaderMaterial & { uniforms: TableUniforms } {
  return new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: TABLE,
    transparent: true,
    depthWrite: false,
    uniforms: {
      map: { value: map },
      waves: { value: waves.texture },
      cell: { value: new THREE.Vector2(1 / waves.w, 1 / waves.h) },
      aspect: { value: aspect },
      t: { value: 0 },
      fog: { value: 0 },
      dim: { value: 1 },
      open: { value: 1 },
      path: { value: new THREE.Vector4() },
      trail: { value: 0 },
      pieces: { value: Array.from({ length: PIECES }, () => new THREE.Vector3(0, 0, 0)) },
    },
  }) as THREE.ShaderMaterial & { uniforms: TableUniforms };
}

/**
 * The water: a grid of heights that push on their neighbours, so rings spread, cross and come back off the edges, for
 * as many fingers as touch it. Its second channel is where the pieces have been, for the fog. Coordinates run 0 to 1
 * along the table and up it, as the sensor's will.
 */
export class Waves {
  readonly texture: THREE.DataTexture;
  private now: Float32Array;
  private was: Float32Array;
  private data: Uint16Array<ArrayBuffer>;
  private owed = 0;
  /** The most it moves anywhere: 0 is still. */
  energy = 0;

  constructor(readonly w: number, readonly h: number) {
    this.now = new Float32Array(w * h);
    this.was = new Float32Array(w * h);
    this.data = new Uint16Array(w * h * 4);
    this.texture = new THREE.DataTexture(this.data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** The cells within `r` (in cells) of a point, each with how near it is (1 at the middle). */
  private round(u: number, v: number, r: number, f: (i: number, k: number) => void) {
    const cx = u * this.w - 0.5, cy = v * this.h - 0.5;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(this.h - 1, Math.ceil(cy + r)); y++)
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(this.w - 1, Math.ceil(cx + r)); x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d < 1) f(y * this.w + x, 0.5 + 0.5 * Math.cos(Math.PI * d));
      }
  }

  /** A finger, or a piece, pressing the water down at a point. */
  press(u: number, v: number, force: number, r = 2.6) {
    this.round(u, v, r, (i, k) => (this.now[i]! -= force * k));
    this.energy = Math.max(this.energy, Math.abs(force));
  }

  /** A piece has been here: the fog stays thin round it. */
  seen(u: number, v: number, r: number) {
    this.round(u, v, r, (i, k) => {
      const at = i * 4 + 1, h = THREE.DataUtils.toHalfFloat(Math.min(1, k * 1.8));
      if (h > this.data[at]!) this.data[at] = h;
    });
    this.texture.needsUpdate = true;
  }

  /** The fog closes over everywhere again. */
  forget() {
    for (let i = 1; i < this.data.length; i += 4) this.data[i] = 0;
    this.texture.needsUpdate = true;
  }

  /** On by `dt` seconds, in even steps whatever the screen's rate. */
  step(dt: number) {
    this.owed = Math.min(0.1, this.owed + dt);
    if (this.energy < 0.002) return void (this.owed = 0);
    let moved = false;
    for (; this.owed >= 1 / 90; this.owed -= 1 / 90) {
      this.once();
      moved = true;
    }
    if (!moved) return;
    let top = 0;
    const { now, data } = this;
    for (let i = 0; i < now.length; i++) {
      top = Math.max(top, Math.abs(now[i]!));
      data[i * 4] = THREE.DataUtils.toHalfFloat(now[i]!);
    }
    this.energy = top;
    if (top < 0.002) {
      now.fill(0);
      this.was.fill(0);
      for (let i = 0; i < data.length; i += 4) data[i] = 0;
    }
    this.texture.needsUpdate = true;
  }

  private once() {
    const { now, was, w, h } = this;
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x, c = now[i]!;
        const l = x ? now[i - 1]! : c, r = x < w - 1 ? now[i + 1]! : c, d = y ? now[i - w]! : c, u = y < h - 1 ? now[i + w]! : c;
        was[i] = (c + (c - was[i]!) * 0.985 + (l + r + d + u - 4 * c) * 0.22) * 0.996;
      }
    this.now = was;
    this.was = now;
  }

  dispose() {
    this.texture.dispose();
  }
}
