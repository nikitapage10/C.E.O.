// Bongo's own head, sculpted and painted by its artist, and the coat on the body under it.
import * as THREE from './three.js';
import { figure as file, picture } from './files.js';
const paints = ['bongo-paint.jpg', 'bongo-bumps.jpg'].map(async u => [u, await new THREE.TextureLoader().loadAsync(await picture(u))]);
const [{ meta: H, data: hdata }, { meta: M, data }, { meta: K, data: kdata }] = await Promise.all(['bongo-head', 'bongo-hair', 'bongo-scalp'].map(file));
const un = d => Uint8Array.from(atob(d), c => c.charCodeAt(0)).buffer, raw = un(data), hraw = un(hdata), kraw = un(kdata), at = (T, k) => new T(raw, M.off[k][0], M.off[k][1]), hat = (T, k) => new T(hraw, H.off[k][0], H.off[k][1]);
const pics = Object.fromEntries(await Promise.all(paints)); for (const u in pics) { pics[u].flipY = false; pics[u].anisotropy = 4; } pics['bongo-paint.jpg'].colorSpace = THREE.SRGBColorSpace;
const touch = matchMedia('(pointer:coarse)').matches;
// how much of his body hair is left, so the coat is short where the work shows, and how flat it lies
export const trim = { value: .66 }, lay = { value: .74 };
// what the hair is lit by. The engine fills these in every frame
export const LIT = { keyAt: { value: new THREE.Vector3() }, keyI: { value: 105 }, rimL: { value: new THREE.Vector3() }, rimR: { value: new THREE.Vector3() }, shade: { value: null }, shadeM: { value: new THREE.Matrix4() }, shadeOn: { value: 0 } };
// Hair is lit along the strand, the way real hair catches light, and worked out once for each point of a strand and not for each pixel: far cheaper, so a phone gets all of it
const hairMat = (act, str, wide, drag, tint) => new THREE.ShaderMaterial({ side: 2, uniforms: { act: { value: act }, str: { value: str }, wide, drag, tint, trim, flatK: lay, ...LIT },
  vertexShader: `uniform float act[40]; uniform float str[40]; uniform float wide, trim, flatK, keyI, shadeOn; uniform vec3 tint, keyAt, rimL, rimR, drag; uniform sampler2D shade; uniform mat4 shadeM;
    attribute vec3 root; attribute vec4 c1; attribute vec4 c2; attribute vec4 c3; attribute vec4 mus; attribute vec3 color; varying vec3 vCol;
    #include <common>
    #include <packing>
    #include <skinning_pars_vertex>
    float cutK; vec3 strand(float t){ float u = 1. - t; vec3 d = 3. * u * u * t * c1.xyz + 3. * u * t * t * c2.xyz + t * t * t * c3.xyz; if (abs(c1.w) < .5) { float dn = dot(d, normal); d += normal * (max(dn * (1. - flatK * t), .22 * length(d)) - dn); } return root * ${M.scale.toFixed(3)} + d * cutK * HS; }
    float lit(vec3 p){ if (shadeOn < .5) return 1.; vec4 q = shadeM * vec4(p, 1.); q.xyz /= q.w; if (q.x < 0. || q.x > 1. || q.y < 0. || q.y > 1.) return 1.; float s = 0., e = 1.6 / 2048.; for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -e : e, i == 0 || i == 2 ? -e : e); s += step(q.z - .0012, unpackRGBAToDepth(textureLod(shade, q.xy + o, 0.))); } return s * .25; }
    float glint(vec3 T, vec3 H, float n){ float d = dot(T, H); return smoothstep(-1., 0., d) * pow(max(0., 1. - d * d), n); }
    void main(){
      bool body = abs(c1.w) < .5; int id = int(mus.x + .5); float w0 = mus.y / 255., work = clamp(act[id] * w0, 0., 1.2), hurt = str[id] * w0, t = position.y; cutK = (body ? trim : 1.) * (1. - .26 * min(1., work));
      vec3 p = strand(t), tn = normalize(strand(min(t + .12, 1.)) - strand(max(t - .12, 0.)) + vec3(1e-5)), objectNormal = normal;
      #include <skinbase_vertex>
      if (body) p += normal * w0 * (.003 + .009 * act[id]);
      vec3 transformed = (skinMatrix * vec4(p, 1.)).xyz, T = normalize(mat3(skinMatrix) * tn), N = normalize(mat3(skinMatrix) * objectNormal); float len = cutK * length(c3.xyz) * HS;
      transformed.z -= t * t * len * .14; transformed += drag * t * t * len; if (transformed.z < .006) transformed.z = .006 + (transformed.z - .006) * .03;
      vec4 wp = modelMatrix * vec4(transformed, 1.); T = normalize(mat3(modelMatrix) * T); N = normalize(mat3(modelMatrix) * N); vec3 V = normalize(cameraPosition - wp.xyz), L = keyAt - wp.xyz; float d2 = dot(L, L); L /= sqrt(d2);
      float r0 = fract(abs(c2.w) * 7.31), r1 = fract(abs(c2.w) * 23.7), on = lit(wp.xyz + N * .010), root0 = smoothstep(-.1, .75, t);
      vec3 coat = min(color, vec3(.046, .035, .029)) * tint * mix(.45, 1.4, r0) * mix(vec3(1.), vec3(1.25, .98, .78), r1 * t);
      vec3 T1 = normalize(T + N * (.10 + .22 * (r0 - .5))), T2 = normalize(T - N * (.14 + .22 * (r1 - .5))), H = normalize(L + V);
      float tl = dot(T, L), dif = clamp(dot(N, L) * .62 + .38, 0., 1.) * mix(.55, 1., sqrt(max(0., 1. - tl * tl))), key = keyI / d2 * .3183 * on;
      vec3 c = coat * key * dif * 1.15 + key * clamp(dot(N, L) * .8 + .3, 0., 1.) * (vec3(.034, .032, .030) * glint(T1, H, 90.) + coat * 1.1 * glint(T2, H, 16.));
      float edge = pow(max(0., 1. - abs(dot(N, V))), 2.2);
      c += (vec3(.62, .74, .96) * clamp(dot(N, rimL) * .7 + .3, 0., 1.) * 2.3 + vec3(1., .72, .45) * clamp(dot(N, rimR) * .7 + .3, 0., 1.) * 1.9) * (coat * .32 + vec3(.028) * edge * t);
      c += coat * mix(vec3(.10, .11, .14), vec3(.42, .46, .56), N.y * .5 + .5);
      c *= mix(.26, 1., root0);
      // working muscle glows up through the roots, and the tips stay hair
      float hh = smoothstep(.02, .8, work); vec3 hot = mix(vec3(.70, .13, .02), vec3(1., .36, .065), hh); float low = 1. - t; c += hot * hh * (low * low * low * 1.25 + (.06 + .15 * r0) * hh) + vec3(1., .07, .02) * hurt * (low * .9 + .15);
      vCol = min(max(c, vec3(0.)), vec3(6.));
      vec4 mv = viewMatrix * wp; vec3 tv = mat3(viewMatrix) * T, sd = cross(tv, mv.xyz); sd /= length(sd) + 1e-6; float w = (c1.w > .5 ? .00072 : c1.w < -.5 ? .0003 : .00082) * wide * mix(.75, 1.2, r1) * (1. - .72 * t * t); w = max(w, -mv.z * .00019 * wide); mv.xyz += sd * position.x * w; gl_Position = projectionMatrix * mv;
    }`, fragmentShader: 'varying vec3 vCol; void main(){ gl_FragColor = vec4(vCol, 1.); }' });
export function dress(mesh, sk, g, act, str, headBone, her, neck) {
  const add = (geo, mat, o = {}) => { const m = new THREE.SkinnedMesh(geo, mat); m.bindMode = 'detached'; m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; Object.assign(m, o); mesh.add(m); return m; };
  const pick = (name, idx, n, norm) => { const a = g.attributes[name], out = new a.array.constructor(idx.length * n); for (let i = 0; i < idx.length; i++) for (let k = 0; k < n; k++) out[i * n + k] = a.array[idx[i] * n + k]; return [out, n, norm ?? a.normalized]; };
  // head: it follows the head bone, and the neck near the join
  { const f = new THREE.BufferGeometry(), q = her ? her.head : hat(Int16Array, 'p'), p = new Float32Array(q.length), nv = H.nv, w = hat(Uint8Array, 'w'), si = new Uint8Array(nv * 4), sw = new Uint8Array(nv * 4), sh = new Float32Array(nv * 3), ear = (i, k) => 1 - .34 * Math.min(1, Math.max(0, (Math.abs(p[i * 3]) - .150) / .02)); for (let i = 0; i < p.length; i++) p[i] = q[i] / 32767 * H.scale; for (let i = 0; i < nv; i++) { si[i * 4] = headBone; si[i * 4 + 1] = headBone - 1; sw[i * 4] = 255; for (let k = 0; k < 3; k++) sh[i * 3 + k] = w[i] / 255 * ear(i) * (her ? her.tone[i * 3 + k] / 127 : 1); } f.setAttribute('color', new THREE.BufferAttribute(sh, 3));
    f.setAttribute('position', new THREE.BufferAttribute(p, 3)); f.setAttribute('normal', new THREE.BufferAttribute((her ? her.headN : hat(Int8Array, 'n')).slice(0, nv * 3), 3, true)); f.setAttribute('uv', new THREE.BufferAttribute(hat(Uint16Array, 'uv'), 2, true)); f.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); f.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); f.setIndex(new THREE.BufferAttribute(hat(Uint32Array, 'ix'), 1));
    const face = new THREE.MeshPhysicalMaterial({ vertexColors: true, map: pics['bongo-paint.jpg'], normalMap: pics['bongo-bumps.jpg'], roughness: .56, side: 2, normalScale: new THREE.Vector2(her ? .35 : 1, her ? .35 : 1) }); const under = her ? '4.6, 2.9, 2.1' : '1., 1., 1.'; face.customProgramCacheKey = () => under; face.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = mix(nonPerturbedNormal, normal, smoothstep(.45, .75, dot(normal, nonPerturbedNormal))); normal = normalize(normal); if (!gl_FrontFacing) diffuseColor.rgb *= .25;').replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n float hairy = 1. - smoothstep(.035, .085, dot(diffuseColor.rgb, vec3(.3, .59, .11))); diffuseColor.rgb *= mix(vec3(1.), .38 * vec3(${under}), hairy); roughnessFactor = mix(roughnessFactor, .95, hairy); // the sculpted hair is only the shadow under the real strands`); }; add(f, face).castShadow = true; }
  // the throat: closes the gap under the chin, in the same dark as the shadow there
  { const b = new THREE.SphereGeometry(1, 28, 20), n = b.attributes.position.count, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = headBone - 1; si[i * 4 + 1] = headBone; sw[i * 4] = 170; sw[i * 4 + 1] = 85; } b.scale(.088, .066, .115); b.translate(neck[0], neck[1] + .055, neck[2] - .125); b.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); b.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); add(b, new THREE.MeshStandardMaterial({ color: her ? 0x2a1a12 : 0x15110f, roughness: 1 })); }
  // hair: the coat, and the hair on his head
  const SEG = touch ? 3 : 4, v = [], ix = []; for (let i = 0; i < SEG; i++) v.push(-1, i / SEG, 0, 1, i / SEG, 0); v.push(0, 1, 0); for (let i = 0; i < SEG - 1; i++) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } ix.push(SEG * 2 - 2, SEG * 2 - 1, SEG * 2);
  const strands = (n, root, hc, w1, sets, hs, share, dragK, tint) => { const h = new THREE.InstancedBufferGeometry(), I = (k, a, w, z) => h.setAttribute(k, new THREE.InstancedBufferAttribute(a, w, z)), c = [0, 1, 2].map(() => new Int8Array(n * 4)), wide = { value: 1 }; h.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); h.setIndex(ix); I('root', root, 3, true);
    for (let i = 0; i < n; i++) { for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) c[j][i * 4 + k] = hc[i * 9 + j * 3 + k]; c[0][i * 4 + 3] = w1(i); c[1][i * 4 + 3] = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 127; } c.forEach((a, j) => I('c' + (j + 1), a, 4, true)); for (const [k, a, w, z] of sets) I(k, a, w, z);
    const mat = hairMat(act, str, wide, dragK, { value: tint }); mat.defines = { HS: hs.toFixed(3) }; const o = add(h, mat, { renderOrder: 1, castShadow: false }), few = k => { h.instanceCount = Math.floor(n * share * k); wide.value = Math.min(1.7, Math.pow(1 / (share * k), .5)); }; few(1); o.userData.hair = few; return o; };
  const bi = at(Uint16Array, 'hi'), hk = at(Uint8Array, 'hk'), dB = { value: new THREE.Vector3() }, dH = { value: new THREE.Vector3() }; mesh.userData.drag = [dB, dH];
  let hr = at(Int16Array, 'hr'), hc = at(Int8Array, 'hc'); const plain = new THREE.Color(1, 1, 1);
  if (her) { hr = hr.slice(); hc = hc.slice(); for (let i = 0; i < M.n; i++) for (let k = 0; k < 3; k++) hr[i * 3 + k] += her.move[bi[i] * 3 + k]; for (let i = 0; i < hc.length; i++) hc[i] = Math.round(hc[i] * (hk[i / 9 | 0] === 0 && hr[(i / 9 | 0) * 3 + 1] < -.03 / M.scale * 32767 ? .45 : .82)); } // the same coat, moved onto her and kept a little shorter
  strands(M.n, hr, hc, i => hk[i] === 0 ? 127 : hk[i] === 2 ? -127 : 0, [['skinIndex', 4], ['skinWeight', 4], ['mus', 4], ['normal', 3], ['color', 3]].map(([k, w]) => [k, ...pick(k, bi, w)]), M.hs, touch ? .72 : 1, dB, her ? her.coat : plain);
  const [Q, qraw] = her ? her.scalp : [K, kraw], kt = (T, k) => new T(qraw, Q.off[k][0], Q.off[k][1]), n = Q.n, si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4), co = new Float32Array(n * 3); for (let i = 0; i < n; i++) { si[i * 4] = headBone; sw[i * 4] = 255; co[i * 3] = .050; co[i * 3 + 1] = .039; co[i * 3 + 2] = .033; }
  strands(n, kt(Int16Array, 'hr'), kt(Int8Array, 'hc'), () => 127, [['skinIndex', si, 4], ['skinWeight', sw, 4, true], ['mus', new Uint8Array(n * 4), 4], ['normal', kt(Int8Array, 'hn').slice(0, n * 3), 3, true], ['color', co, 3]], Q.hs, touch ? .8 : 1, dH, her ? her.crown : plain);
}
