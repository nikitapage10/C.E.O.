import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { ISLAND_IN as I, PICTURE_LONG } from "./islandSize.ts";

/**
 * The real island and the floor round it, for the Island page (#1367): the thin white top reaching well out over the
 * stools' side, the plain white base with its baseboard, the green light tucked under the lip, four black bar stools with
 * arms, and the grey-brown planks, dark a little way off. World units are the picture's depth; the countertop's face is
 * y = 0 and the stools stand on the -z side. Glows, planks and shadows are worked out in shaders: Safari speckles
 * textures made from a canvas (docs/ROOMS.md).
 */

/** World units in an inch. */
export const IN = 1 / (I.deep - I.rim * 2);
export const RIM = I.rim * IN;
export const FLOOR = -I.high * IN;
const GREEN = "vec3(.05, .86, .38)";
const QUAD = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }";

/** Where the base stands under the top: its half length, and its near and far faces. */
const BASE = { x: (I.long / 2 - I.lip) * IN, near: (I.deep / 2 - I.lip) * IN, far: (-I.deep / 2 + I.knees) * IN };
const SEAT = { y: 27, out: 6 };
/** The stools along the island, and a little turn each, as people leave them. */
const STOOLS = [-1.5, -0.5, 0.5, 1.5].map((k, i) => ({ x: (k * I.long * IN) / 4, z: -(I.deep / 2 + SEAT.out) * IN, turn: [0.1, -0.07, 0.04, -0.13][i]! }));
/** The top of a stool's back at each end of the row, for the camera's frame. */
export const STOOL_TOPS: readonly [number, number, number][] = [STOOLS[0]!, STOOLS[3]!].map((s) => [s.x, (42 - I.high) * IN, s.z - 9 * IN]);

const glsl = (n: number) => n.toFixed(4);

function floor(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { stools: { value: STOOLS.map((s) => new THREE.Vector2(s.x, s.z)) } },
    vertexShader: "varying vec2 p; void main(){ vec4 w = modelMatrix * vec4(position, 1.); p = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `varying vec2 p; uniform vec2 stools[4];
float h1(vec2 q){ return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 q){ vec2 i = floor(q), f = fract(q); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + 1.), f.x), f.y); }
float off(vec2 q, vec2 a, vec2 b){ return length(max(max(a - q, q - b), 0.)); }
void main(){
  // Planks along the island, each its own tone, a little grain in it.
  float row = p.y / ${glsl(7 * IN)}, r = floor(row), along = p.x / ${glsl(48 * IN)} + h1(vec2(r, 3.)), k = floor(along);
  float tone = h1(vec2(r, k)), fine = clamp(1. - length(fwidth(p)) * 28., 0., 1.);
  float grain = vn(vec2(p.x * 5. + tone * 40., p.y * 70.)) * .6 + vn(vec2(p.x * 16., p.y * 190. + tone * 9.)) * .4;
  vec3 c = mix(vec3(.275, .238, .212), vec3(.40, .352, .318), tone) * (1. + (grain - .5) * .5 * fine);
  vec2 e = min(fract(vec2(along, row)), 1. - fract(vec2(along, row))) * vec2(${glsl(48 * IN)}, ${glsl(7 * IN)});
  vec2 w = fwidth(p) * .7 + .0012;
  c *= 1. - .5 * (1. - smoothstep(0., w.x + w.y, min(e.x, e.y))) * clamp(.004 / (w.x + w.y) + .25, 0., 1.);
  // The room's low warm light, gone a few steps away.
  float far = length(p * vec2(.62, .9));
  c *= 1.15 * exp(-far * far * .3);
  // What stands on it keeps its light off it.
  float d = off(p, vec2(${glsl(-BASE.x)}, ${glsl(BASE.far)}), vec2(${glsl(BASE.x)}, ${glsl(BASE.near)}));
  c *= 1. - .62 * exp(-d * 5.);
  for (int i = 0; i < 4; i++) { float s = length(p - stools[i]); c *= 1. - .5 * exp(-s * s * 26.); }
  c += ${GREEN} * (.3 * exp(-d * 5.5) + .055 * exp(-d * 1.9)) * (.75 + .5 * tone);
  gl_FragColor = vec4(mix(vec3(.0196, .0235, .0353), c, exp(-far * far * .16)), 1.);
}`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = FLOOR;
  return m;
}

/** The green light down one face of the base, brightest under the lip. */
function wash(w: number, h: number): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    vertexShader: QUAD,
    fragmentShader: `varying vec2 vUv; void main(){ float d = 1. - vUv.y; gl_FragColor = vec4(${GREEN} * (.95 * exp(-d * 9.) + .3 * exp(-d * 2.4)), 1.); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
}

/** The picture's own light on the bare rim round it. */
function rimLight(): THREE.Mesh {
  const L = PICTURE_LONG;
  const mat = new THREE.ShaderMaterial({
    vertexShader: QUAD,
    fragmentShader: `varying vec2 vUv; void main(){
  vec2 p = (vUv - .5) * vec2(${glsl(L + RIM * 2)}, ${glsl(1 + RIM * 2)});
  float d = length(max(abs(p) - vec2(${glsl(L / 2)}, .5), 0.));
  gl_FragColor = vec4(vec3(.62, .69, .82) * .26 * exp(-d * 70.), 1.); }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L + RIM * 2, 1 + RIM * 2), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.0006;
  return m;
}

/** A soft round dark under a piece. */
export function shadeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: QUAD,
    fragmentShader: "varying vec2 vUv; void main(){ float d = length(vUv - .5) * 2.; gl_FragColor = vec4(0., 0., 0., .75 * smoothstep(1., .35, d)); }",
    transparent: true,
    depthWrite: false,
  });
}

/** One stool, in inches, feet at y = 0, facing the island (+z): its padding, and its frame. */
function stool(): { pad: THREE.BufferGeometry; frame: THREE.BufferGeometry } {
  const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0) => (g.index ? g.toNonIndexed() : g).rotateX(rx).translate(x, y, z);
  // The back curves round the sitter a little.
  const back = new RoundedBoxGeometry(17.5, 16.5, 3, 5, 1.4), pos = back.attributes.position!;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + (pos.getX(i) / 8.75) ** 2 * 2.4);
  back.computeVertexNormals();
  const arm = (k: number) =>
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[8.4, 33.6, -7], [9.8, 34.4, -4], [9.8, 34.4, 4.4], [9.8, 33, 6.8], [9.6, 28.6, 7], [8.2, 26.6, 5.6]].map(([x, y, z]) => new THREE.Vector3(x! * k, y!, z!))), 26, 0.55, 8);
  const pads = [at(new RoundedBoxGeometry(17, 4.2, 16.5, 5, 1.7), 0, SEAT.y, 0), at(back, 0, 33.4, -8, -0.1), at(arm(1), 0, 0, 0), at(arm(-1), 0, 0, 0)];
  const frame = [
    at(new THREE.CylinderGeometry(1.1, 1.1, 14, 16), 0, 18, 0),
    at(new THREE.CylinderGeometry(1.7, 1.7, 13, 16), 0, 7.5, 0),
    at(new THREE.CylinderGeometry(7.6, 8.4, 1, 40), 0, 0.5, 0),
    at(new THREE.TorusGeometry(5.4, 0.45, 8, 30, Math.PI * 1.5).rotateZ(Math.PI * 0.75), 0, 11.5, 2.6, Math.PI / 2),
  ];
  const join = (list: THREE.BufferGeometry[]) => {
    const g = mergeGeometries(list)!.scale(IN * 0.8, IN, IN);
    list.forEach((x) => x.dispose());
    return g;
  };
  return { pad: join(pads), frame: join(frame) };
}

export function islandRoom(): THREE.Group {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xb9b9bb, roughness: 0.3 });
  const paint = new THREE.MeshStandardMaterial({ color: 0x8f8f92, roughness: 0.92 });
  const trim = new THREE.MeshStandardMaterial({ color: 0xa2a2a5, roughness: 0.6 });
  const top = new THREE.Mesh(new RoundedBoxGeometry(I.long * IN, I.thick * IN, I.deep * IN, 3, 0.3 * IN), white);
  top.position.y = (-I.thick / 2) * IN;
  const tall = (I.high - I.thick) * IN, deep = BASE.near - BASE.far, mid = (BASE.near + BASE.far) / 2, y = FLOOR + tall / 2;
  const base = new THREE.Mesh(new THREE.BoxGeometry(BASE.x * 2, tall, deep), paint);
  base.position.set(0, y, mid);
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(BASE.x * 2 + 1.1 * IN, 4.5 * IN, deep + 1.1 * IN), trim);
  skirt.position.set(0, FLOOR + 2.25 * IN, mid);
  g.add(floor(), top, base, skirt, rimLight());
  const out = 0.06 * IN;
  for (const [w, x, z, turn] of [[BASE.x * 2, 0, BASE.near + out, 0], [BASE.x * 2, 0, BASE.far - out, Math.PI], [deep, BASE.x + out, mid, Math.PI / 2], [deep, -BASE.x - out, mid, -Math.PI / 2]] as const) {
    const m = wash(w, tall);
    m.position.set(x, y, z);
    m.rotation.y = turn;
    g.add(m);
  }
  const one = stool();
  const o = new THREE.Object3D();
  for (const [geo, mat] of [[one.pad, new THREE.MeshStandardMaterial({ color: 0x26262a, roughness: 0.46, envMapIntensity: 2.2 })], [one.frame, new THREE.MeshStandardMaterial({ color: 0x1a1a1d, roughness: 0.34, metalness: 0.5, envMapIntensity: 2 })]] as const) {
    const m = new THREE.InstancedMesh(geo, mat, STOOLS.length);
    STOOLS.forEach((s, i) => {
      o.position.set(s.x, FLOOR, s.z);
      o.rotation.y = s.turn;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.computeBoundingSphere();
    g.add(m);
  }
  return g;
}
