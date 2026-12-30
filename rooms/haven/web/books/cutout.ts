import * as THREE from "three";
import { isLite } from "@ceo/engine/web/lite.ts";
import { isPhone } from "@ceo/engine/web/phone.ts";
import { PX, type Cloth } from "./felt.ts";

/**
 * Painted felt (felt.ts) made into a thing that stands in a book's little world (#1393): thick, its edge padded, lit as the scene is.
 */

/** How many books' worlds are kept made at a time. */
export const KEPT = isLite() || isPhone() ? 2 : 4;
/** How many slices make up a piece's thickness: fewer where each costs more. */
const slices = () => (isPhone() || isLite() ? 3 : 5);

/** Where the light on the felt comes from, and the colour the scene throws on its edges. */
export interface FeltLight { uFrom: { value: THREE.Vector3 }; uGlow: { value: THREE.Color } }
export type FeltMesh = THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

/** One picture for every piece cut from the same cloth. */
export function printed(c: Cloth): THREE.DataTexture {
  const map = new THREE.DataTexture(c.dots, c.w, c.h);
  map.colorSpace = THREE.SRGBColorSpace;
  map.flipY = map.generateMipmaps = true;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}
const lit = (light: FeltLight, s: THREE.WebGLProgramParametersWithUniforms, at: THREE.IUniform<THREE.Vector2>) => {
  Object.assign(s.uniforms, light, { uFine: at });
  s.fragmentShader = `uniform vec3 uFrom, uGlow; uniform vec2 uFine;\n${s.fragmentShader}`.replace("#include <color_fragment>", `
    // Most of a cloth is empty, and all but the front slice only show as a dark side: neither is worth lighting.
    if (diffuseColor.a < .004) discard;
    if (vColor.r < .9) diffuseColor.rgb *= .9; else {
    // How far in from the cut edge this is, from a small blurred copy of the piece: that is how high the padding stands.
    vec2 e = uFine.x / vec2(textureSize(map, 0)); float hx = textureLod(map, vMapUv + vec2(e.x, 0.), uFine.y).a - textureLod(map, vMapUv - vec2(e.x, 0.), uFine.y).a, hy = textureLod(map, vMapUv + vec2(0., e.y), uFine.y).a - textureLod(map, vMapUv - vec2(0., e.y), uFine.y).a;
    vec3 nn = normalize(vec3(-hx * 1.5, -hy * 1.5, .62)); float key = dot(nn, normalize(uFrom)), rim = pow(1. - nn.z, 1.6);
    diffuseColor.rgb *= .50 + .66 * smoothstep(-.1, .95, key); diffuseColor.rgb += uGlow * rim * max(0., dot(nn.xy, vec2(.35, .8)) + .35) * .55; }
    #include <color_fragment>`);
};
/** The piece itself: padded, so light rolls over its edge, and `thick` through, its sides darker than its face. `snug` leaves out the empty cloth around it. */
export function piece(cloth: Cloth, map: THREE.Texture, at: number, light: FeltLight, thick = 0.03, snug = false): FeltMesh {
  const [bl, bb, br, bt] = cloth.box, [l, b, r, t] = snug ? cloth.used : cloth.box, geo = new THREE.PlaneGeometry(r - l, t - b).translate((l + r) / 2, (b + t) / 2, 0), uv = geo.getAttribute("uv"), n = !thick ? 1 : thick < 0.01 ? 2 : slices();
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (l + uv.getX(i) * (r - l) - bl) / (br - bl), (b + uv.getY(i) * (t - b) - bb) / (bt - bb));
  // One pass and one program for all felt, however fine: each program more is one more wait when a book is opened.
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false }), fine = { value: new THREE.Vector2((9 * cloth.px) / PX, Math.max(0, 3.6 + Math.log2(cloth.px / PX))) };
  mat.onBeforeCompile = (s) => lit(light, s, fine);
  mat.customProgramCacheKey = () => "felt";
  const m = new THREE.InstancedMesh(geo, mat, n), at4 = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    m.setMatrixAt(i, at4.makeTranslation(0, 0, (i - n + 1) * (thick / Math.max(1, n - 1))));
    m.setColorAt(i, c.setScalar(i === n - 1 ? 1 : 0.3 + 0.07 * i));
  }
  m.renderOrder = 5 + at / 100;
  m.userData.at = at;
  m.position.z = at * 0.013;
  m.frustumCulled = false;
  return m;
}
