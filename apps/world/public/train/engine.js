import { isLite, mac, tired } from './lite.js';
import * as THREE from './three.js';
import { drawn, bell, kettle, barbell, bench, tower, post as beam, M as MAT } from './iron.js';
import { EffectComposer, RenderPass, UnrealBloomPass, OutputPass } from './three.js';
import { figure as file } from './files.js';
import { body, pose, mv, add, sub, mul, mix, clamp, cross, nor } from './rig.js';
import { moves } from './more.js';
import { quat } from './life.js';
import { solve, phase, STAND } from './motion.js';
export { phase, STAND };

export const $ = s => document.querySelector(s), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
export const MUS = { rectus: 'Abs', oblique: 'Obliques', serratus: 'Serratus', pec: 'Chest', delt: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearm: 'Forearms', trap: 'Traps', lat: 'Lats', erector: 'Lower back', rhomboid: 'Upper back', glutemax: 'Glutes', glutemed: 'Side glutes', quad: 'Quads', adductor: 'Inner thighs', ham: 'Hamstrings', calf: 'Calves', tibialis: 'Shins' };

// ---------- the figure
// Joints turn as whole turns (dual quaternions), so a bent elbow, knee or shoulder keeps its thickness instead of pinching
Object.assign(THREE.ShaderChunk, {
  skinning_pars_vertex: '#ifdef USE_SKINNING\nuniform highp sampler2D boneTexture;\nvoid boneQ(const in float i, out vec4 r, out vec4 d){ int size = textureSize(boneTexture, 0).x, j = int(i) * 4, x = j % size, y = j / size; r = texelFetch(boneTexture, ivec2(x, y), 0); d = texelFetch(boneTexture, ivec2(x + 1, y), 0); }\nmat4 stiff(vec4 r, vec4 d){ vec3 t = 2. * (r.w * d.xyz - d.w * r.xyz + cross(r.xyz, d.xyz)), q2 = r.xyz + r.xyz; float xx = r.x * q2.x, yy = r.y * q2.y, zz = r.z * q2.z, xy = r.x * q2.y, xz = r.x * q2.z, yz = r.y * q2.z, wx = r.w * q2.x, wy = r.w * q2.y, wz = r.w * q2.z; return mat4(1. - yy - zz, xy + wz, xz - wy, 0., xy - wz, 1. - xx - zz, yz + wx, 0., xz + wy, yz - wx, 1. - xx - yy, 0., t, 1.); }\n#endif',
  skinbase_vertex: `#ifdef USE_SKINNING
    vec4 qr = vec4(0.), qd = vec4(0.), q0 = vec4(0.); float core = 0.; mat4 flat4 = mat4(0.);
    for (int i = 0; i < 4; i++) { float w = skinWeight[i]; if (w <= 0.) continue; vec4 q, d; boneQ(skinIndex[i], q, d); if (dot(q, q) > 2.) { q *= .5; d *= .5; core += w; } flat4 += stiff(q, d) * w; if (i == 0) q0 = q; w *= dot(q0, q) < 0. ? -1. : 1.; qr += q * w; qd += d * w; }
    float ql = 1. / length(qr); mat4 skinMatrix = stiff(qr * ql, qd * ql); core = smoothstep(0., .22, core); skinMatrix = skinMatrix * (1. - core) + flat4 * core; // round where a limb bends, plain where it joins the trunk
  #endif`,
  skinnormal_vertex: '#ifdef USE_SKINNING\n objectNormal = mat3(skinMatrix) * objectNormal;\n#endif', skinning_vertex: '#ifdef USE_SKINNING\n transformed = (skinMatrix * vec4(transformed, 1.)).xyz;\n#endif' });
function unpack(meta, data) {
  const raw = Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer, off = meta.off, nv = meta.nv, u8 = (k, n) => new Uint8Array(raw, off[k][0], n);
  return { meta, nv, i16: k => new Int16Array(raw, off[k][0], nv * 3), si: u8('si', nv * 4), sw: u8('sw', nv * 4), mu: u8('mu', nv * 4), ct: u8('ct', nv), co: off.co && u8('co', nv * 4), idx: new Uint16Array(raw, off.ix[0], off.ix[1]) };
}
const SRC = {}, HAIR = { bongo: .006, bonga: .006 }; let mane = null, her = null; const furry = w => w === 'bongo' || w === 'bonga';
// the other two coaches are fetched the first time they are asked for
export async function need(who) { if (SRC[who]) return; if (who === 'human') { const H = await file('body'); SRC.human ||= unpack(H.meta, H.data); } else { const [M, N] = await Promise.all([file('bongo'), import('./coat.js')]); mane = N; SRC.bongo ||= unpack(M.meta, M.data);
  if (who === 'bonga') { her = await import('./bonga.js'); const o = SRC.bongo, a = o.i16('pa'), b = her.shape.body, move = her.shape.move = new Int16Array(b.length); for (let i = 0; i < b.length; i++) move[i] = b[i] - a[i]; SRC.bonga ||= { ...o, meta: { ...o.meta, ja: her.shape.ja }, i16: () => b }; } } }
// hair: thin copies of the skin, each a little further out, cut into strands that lie down the body
const furGLSL = `float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }\n`;
const FUR = matchMedia('(pointer:coarse)').matches ? 8 : 12;
const heatGLSL = `uniform float act[40]; uniform float str[40]; attribute vec4 mus; attribute float cloth; varying float vHeat; varying float vStr; varying float vW; varying float vFib; varying float vCloth; varying float vSil; varying vec3 vRest;\n`;
const silv = { value: 1 }; // how much of the back has turned silver, 0 to 1
// one material for skin, muscle glow and hair. `lay` is null for skin, or 0 to 1 for a layer of hair
function skinMat(ape, act, str, lay, tint) {
  const hair = lay !== null, mat = new THREE.MeshPhysicalMaterial(ape ? { color: tint, roughness: .7, metalness: 0, vertexColors: true, clearcoat: 0, specularIntensity: furry(ape) ? .35 : 1, sheen: hair ? (furry(ape) ? .12 : .5) : 0, sheenRoughness: .45, sheenColor: 0x8a94a8, transparent: hair, depthWrite: !hair } : { color: 0x464c55, roughness: .52, metalness: .2, clearcoat: .25, clearcoatRoughness: .5 });
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, { act: { value: act }, str: { value: str }, silv, lay: { value: lay || 0 }, hairLen: { value: HAIR[ape] || 0 } });
    s.vertexShader = heatGLSL + 'uniform float lay; uniform float hairLen; attribute float rough; varying float vRough;\n' + s.vertexShader
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${furry(ape) ? 'transformed += objectNormal * mus.y / 255. * (.003 + .009 * act[int(mus.x + .5)]);' : ''} // a working muscle fills out
        ${hair ? 'vec3 comb = vec3(0., .25, -1.); comb -= objectNormal * dot(comb, objectNormal); float hl = hairLen * cloth; transformed += objectNormal * hl * lay * .8 + comb * hl * lay * lay * .75;' : ''}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
      if (transformed.z < .004) transformed.z = .004 + (transformed.z - .004) * .04; // skin flattens against the floor
      int id = int(mus.x + .5); vW = mus.y / 255.; vHeat = act[id] * vW${ape ? ' * .74' : ''}; vStr = str[id] * vW; vFib = (mus.z - 128.) / 100.; vCloth = cloth; vRest = position; vRough = rough; vSil = mus.w / 255.;`);
    s.fragmentShader = 'varying float vHeat; varying float vStr; varying float vW; varying float vFib; varying float vCloth; varying float vSil; varying vec3 vRest; varying float vRough; uniform float silv; uniform float lay;\n' + (ape ? furGLSL : '') + s.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + (!ape ? `float cl = smoothstep(.45, .55, vCloth); diffuseColor.rgb = mix(diffuseColor.rgb * mix(.62, 1.12, vW), vec3(.022, .027, .038), cl);` : `float cl = 0.; vec3 q = vRest; q.xy += .010 * (vec2(vn(vRest * 16.), vn(vRest * 16. + 9.)) - .5);
        float px = length(fwidth(vRest)), fine = 1. - smoothstep(.0022, .009, px), st = vn(q * vec3(420., 420., 60.)), tuft = vn(q * vec3(95., 95., 24.)); st = mix(.5, st, fine) * .62 + tuft * .38;
        float sv = smoothstep(.95 - silv * .95, 1.6 - silv * .95, vSil + (tuft - .5) * .5) * smoothstep(.04, .35, vSil); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.46, .475, .50), sv * .9);
        ${hair ? 'if (vCloth < .06) discard; float cut = mix(.12, .78, pow(lay, .8)); diffuseColor.a = smoothstep(cut - .10, cut + .16, st) * smoothstep(.05, .3, vCloth) * mix(1., .55, lay); if (diffuseColor.a < .02) discard; diffuseColor.rgb *= mix(.34, 1.28, lay) * mix(.75, 1.25, tuft); diffuseColor.rgb *= 1. - .72 * clamp(vHeat * 1.3, 0., 1.);' : 'diffuseColor.rgb *= mix(1., .55, smoothstep(.1, .8, vCloth));'}${furry(ape) ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.016, .013, .012), .9 * smoothstep(.15, .5, vCloth)); // under the coat it is dark' : ''}`))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + (ape ? 'roughnessFactor = vRough;' : 'roughnessFactor = mix(roughnessFactor, .82, cl);'))
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float fw = fwidth(vFib) * 9.; float fib = mix(.5 + .5 * sin(vFib * 27.), .5, clamp(fw * 1.6, 0., 1.)); float k = mix(.42, 1.15, fib) * mix(1., .5, cl);
        float h = clamp(vHeat, 0., 1.2); vec3 hot = mix(vec3(.62, .13, .025), vec3(1., .46, .10), smoothstep(.15, .95, h));
        ${hair ? 'float lit = mix(.5, 1.5, lay) * mix(.45, 1.45, tuft);' : ape ? 'float lit = mix(1., .35, smoothstep(.1, .8, vCloth));' : 'float lit = 1.;'}
        totalEmissiveRadiance += (hot * h * k * .58 + vec3(1., .07, .02) * vStr * k * .8) * lit;
        ${ape ? '' : 'float edge = smoothstep(.30, .5, vCloth) * (1. - smoothstep(.5, .72, vCloth)); totalEmissiveRadiance += vec3(.55, .40, .2) * edge * .12;'}`);
  };
  mat.customProgramCacheKey = () => (ape ? 'ape' : 'human') + hair; return mat;
}
function figure(who, two) {
  const src = SRC[who], { meta, nv, si, sw, mu, ct, co, idx, i16 } = src, ape = who === 'human' ? '' : who, which = !ape && two ? 'b' : 'a', q = i16('p' + which), pos = new Float32Array(nv * 3); for (let i = 0; i < pos.length; i++) pos[i] = q[i] / 32767 * meta.scale;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals();
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4, true)); g.setAttribute('mus', new THREE.BufferAttribute(mu, 4));
  const cl = new Uint8Array(nv), ro = new Uint8Array(nv); for (let i = 0; i < nv; i++) { cl[i] = ape || which === 'b' ? ct[i] : mu[i * 4 + 3]; ro[i] = co ? co[i * 4 + 3] : 128; } g.setAttribute('cloth', new THREE.BufferAttribute(cl, 1, true)); g.setAttribute('rough', new THREE.BufferAttribute(ro, 1, true));
  if (co) { const c = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = (co[i * 4 + k] / 255) ** 2.0; g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const act = new Float32Array(40), str = new Float32Array(40), bones = meta.bones.map(() => new THREE.Bone()), sk = new THREE.Skeleton(bones, bones.map(() => new THREE.Matrix4())), mesh = new THREE.Group();
  const layer = (lay, geo) => { const m = new THREE.SkinnedMesh(geo, skinMat(ape, act, str, lay, furry(who) ? lay === null ? who === 'bonga' ? 0xffc096 : 0x8f8680 : who === 'bonga' ? 0xc08f70 : 0x7a7774 : 0xffffff)); m.bindMode = 'detached'; m.bind(sk, new THREE.Matrix4()); m.frustumCulled = false; m.receiveShadow = true; m.castShadow = lay === null || lay > .7 && lay < .8; mesh.add(m); return m; };
  const skin = g;
  layer(null, skin); const LAYERS = furry(who) ? FUR === 8 ? 1 : 3 : FUR;
  if (ape) { const keep = []; for (let i = 0; i < idx.length; i += 3) if (ct[idx[i]] + ct[idx[i + 1]] + ct[idx[i + 2]] > 24) keep.push(idx[i], idx[i + 1], idx[i + 2]); const hg = new THREE.BufferGeometry(); for (const k in g.attributes) hg.setAttribute(k, g.attributes[k]); hg.setIndex(new THREE.BufferAttribute(new Uint16Array(keep), 1)); for (let i = 1; i <= LAYERS; i++) layer(i / LAYERS, hg).renderOrder = i; }
  if (furry(who)) mane.dress(mesh, sk, g, act, str, meta.bones.indexOf('head'), who === 'bonga' ? her.shape : null, meta['j' + which][meta.bones.indexOf('head')]);
  const J = meta['j' + which], bd = body(J, meta.pn, furry(who) ? 'macaque' : who), f = { src, mesh, act, str, bd, pos, nor: g.attributes.normal.array, now: null, J };
  if (who === 'bonga') { bd.her = true; const x = f.face = her.face(J[meta.bones.indexOf('head')]); mesh.add(x); }
  sk.update = () => { const o = f.now; if (!o) return;  const m = sk.boneMatrices; meta.bones.forEach((b, i) => { const R = o.R[b], P = o.P[b], t = sub(P, mv(R, J[i])), k = i * 16; const q = quat(R), l = 1 / Math.hypot(...q), x = q[0] * l, y = q[1] * l, z = q[2] * l, w = q[3] * l; m[k] = x; m[k + 1] = y; m[k + 2] = z; m[k + 3] = w; m[k + 4] = .5 * (t[0] * w + t[1] * z - t[2] * y); m[k + 5] = .5 * (t[1] * w + t[2] * x - t[0] * z); m[k + 6] = .5 * (t[2] * w + t[0] * y - t[1] * x); m[k + 7] = -.5 * (t[0] * x + t[1] * y + t[2] * z); if (/root|spine|clav|neck|head/.test(b)) for (let h = 0; h < 8; h++) m[k + h] *= 2; }); if (sk.boneTexture) sk.boneTexture.needsUpdate = true; };
  return f;
}
const skinPt = (f, v) => { const { si, sw, meta } = f.src, x = [f.pos[v * 3], f.pos[v * 3 + 1], f.pos[v * 3 + 2]], n = [f.nor[v * 3], f.nor[v * 3 + 1], f.nor[v * 3 + 2]]; let p = [0, 0, 0], m = [0, 0, 0]; for (let k = 0; k < 4; k++) { const w = sw[v * 4 + k] / 255; if (!w) continue; const b = si[v * 4 + k], nm = meta.bones[b], R = f.now.R[nm]; p = add(p, add(f.now.P[nm], mv(R, sub(x, f.J[b]))), w); m = add(m, mv(R, n), w); } return [p, m]; };

// ---------- the room
const R = new THREE.WebGLRenderer({ preserveDrawingBuffer: false, canvas: $('#c'), antialias: false, powerPreference: 'high-performance' }); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.15;
const scene = new THREE.Scene(); { const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d'), g = x.createRadialGradient(64, 92, 4, 64, 104, 150); g.addColorStop(0, '#2b3341'); g.addColorStop(.45, '#151a23'); g.addColorStop(1, '#07090d'); x.fillStyle = g; x.fillRect(0, 0, 128, 256); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; scene.background = t; scene.backgroundIntensity = .8; } const world = new THREE.Group(); world.rotation.x = -Math.PI / 2; scene.add(world);
{ // soft boxes to reflect
  const e = new THREE.Scene(), box = (c, i, w, h, p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(...p); m.lookAt(0, 0, 0); e.add(m); };
  e.background = new THREE.Color(0x04060a); box(0xfff2dc, 7, 5, 2.2, [0, 6, 2]); box(0x9fbbe8, 5, 1.4, 6, [-6, 2, -3]); box(0xffc27a, 4, 1.2, 5, [6, 1.6, -3.4]); box(0xcfd8e8, .7, 6, 3, [0, 1, 8]);
  const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(e, .03).texture; }
const key = new THREE.SpotLight(0xffeeda, 105, 14, .52, .9, 2); key.position.set(-1.7, 4.6, 2.4); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.camera.near = 2; key.shadow.camera.far = 8; key.shadow.bias = -.0004; key.shadow.normalBias = .012; key.shadow.radius = 5; scene.add(key, key.target);
const rimL = new THREE.DirectionalLight(0x9dbdf5, 2.3); rimL.position.set(-3, .7, -4); const rimR = new THREE.DirectionalLight(0xffb872, 1.9); rimR.position.set(3.5, .55, -3.4); scene.add(rimL, rimR);
const ringK = { value: 1 }, floor = new THREE.Mesh(new THREE.CircleGeometry(7, 64), new THREE.MeshStandardMaterial({ color: 0x191b20, roughness: .95, metalness: 0, envMapIntensity: .1, transparent: true }));
floor.material.onBeforeCompile = s => { s.vertexShader = 'varying vec2 vP;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP=position.xy;'); s.uniforms.ringK = ringK; s.fragmentShader = 'varying vec2 vP;uniform float ringK;\n' + s.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n float r=length(vP); float a=atan(vP.y,vP.x),tk=abs(fract(a*28.6479)-.5),w=.0016+fwidth(r)*.35,maj=step(.5,fract(a*28.6479/10.+.05))*0.; float ring=(1.-smoothstep(w,w*2.5,abs(r-1.42)))*.55+(1.-smoothstep(.03,.06,.5-tk))*step(1.45,r)*step(r,1.49)*.5; float sp=fract(sin(dot(floor(vP*210.),vec2(12.9898,78.233)))*43758.5453); gl_FragColor.rgb*=.86+.3*sp; gl_FragColor.rgb+=vec3(.95,.72,.38)*ring*.30*ringK; gl_FragColor.a=1.-smoothstep(.9,3.6,r);'); };
floor.receiveShadow = true; world.add(floor);
const crew = {}, get = (who, two) => crew[who + two] ||= (f => { world.add(f.mesh); if (lite) f.mesh.children.forEach(m => m.userData.hair?.(STEPS[lvl][1])); return f; })(figure(who, two)); let A = null, Bf = null; export const A_ = () => A;
// equipment: one set for each figure, in the figure's own space
const YU = new THREE.Vector3(0, 1, 0);
const kit = [0, 1].map(() => { const all = new THREE.Group(); world.add(all); const K = { all, one: bell(.19, .082, .085), pair: [bell(.20, .062, .075), bell(.20, .062, .075)], ket: [kettle(), kettle()], bar: [barbell(false), barbell(true)], bench: bench(), tower: tower() }; for (const o of [K.one, ...K.pair, ...K.ket, ...K.bar, K.bench, K.tower]) { o.visible = false; all.add(o); } return K; });
// small signs that lift off working muscle
const GL = '01{}<>/=+*ᚠᚱᛟᛉᛞᛝ∆◇', sigN = 150, at = document.createElement('canvas'); at.width = 512; at.height = 64; { const x = at.getContext('2d'); x.fillStyle = '#fff'; x.font = '300 44px Jost,sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; for (let i = 0; i < 8; i++) x.fillText([...'01{}ᚱᛟᛞ◇'][i], 32 + i * 64, 34); }
const pg = new THREE.BufferGeometry(), pp = new Float32Array(sigN * 3), pa = new Float32Array(sigN * 2); pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('a', new THREE.BufferAttribute(pa, 2));
const pm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: new THREE.CanvasTexture(at) }, s: { value: 9 } }, vertexShader: 'attribute vec2 a;varying vec2 v;uniform float s;void main(){v=a;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=s*3./-p.z;}', fragmentShader: 'uniform sampler2D t;varying vec2 v;void main(){float k=texture2D(t,vec2((v.y+gl_PointCoord.x)/8.,1.-gl_PointCoord.y)).a;gl_FragColor=vec4(1.,.72,.34,k*v.x);}' });
// dust: a heavy thing meets the floor, a little of it comes up, and the camera feels it
const DUST = 110, dg = new THREE.BufferGeometry(), dp = new Float32Array(DUST * 3).fill(-9), dc = new Float32Array(DUST * 3), dust = Array.from({ length: DUST }, () => ({ t: 1, l: 1, p: [0, 0, -9], v: [0, 0, 0], g: 0 })); let dustAt = 0, shake = 0; dg.setAttribute('position', new THREE.BufferAttribute(dp, 3)); dg.setAttribute('color', new THREE.BufferAttribute(dc, 3));
const puffs = new THREE.Points(dg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { s: { value: 9 } }, vertexShader: 'attribute vec3 color;varying vec3 v;uniform float s;void main(){v=color;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=s*24./-p.z;}', fragmentShader: 'varying vec3 v;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(v*pow(max(0.,1.-r),1.7),1.);}' })); puffs.frustumCulled = false; world.add(puffs);
export function thud(x, y, k = 1, wide = .15) { if (calm) return; shake = Math.max(shake, .02 * k); for (let i = 0; i < 34 * k; i++) { const d = dust[dustAt++ % DUST], a = Math.random() * 6.283, s = (.35 + Math.random() * .75) * (.6 + .4 * k); Object.assign(d, { t: 0, l: .7 + Math.random() * .8, p: [x + Math.cos(a) * wide * Math.random(), y + Math.sin(a) * wide * Math.random(), .03], v: [Math.cos(a) * s, Math.sin(a) * s, .12 + Math.random() * .4], g: .05 + Math.random() * .08 }); } }
function settle(dt) { shake *= Math.exp(-dt * 8); for (let i = 0; i < DUST; i++) { const d = dust[i]; if (d.t >= 1) { dc[i * 3] = dc[i * 3 + 1] = dc[i * 3 + 2] = 0; continue; } d.t += dt / d.l; const f = Math.exp(-dt * 3.6); d.v = [d.v[0] * f, d.v[1] * f, d.v[2] * f]; for (let k = 0; k < 3; k++) dp[i * 3 + k] = d.p[k] += d.v[k] * dt; const g = d.g * Math.max(0, 1 - d.t) * Math.min(1, d.t * 9); dc[i * 3] = g; dc[i * 3 + 1] = g * .9; dc[i * 3 + 2] = g * .78; } dg.attributes.position.needsUpdate = dg.attributes.color.needsUpdate = true; }
// the ball and the big bar: low now, and coming down a moment ago
const heavy = {}; function lands(f, m, dt) { const ball = f.q.draw?.find(d => d[0] === 'b'), bar = f.q.bell?.bar, at = ball ? [ball[1], ball[1][2] - ball[2]] : bar ? [bar, bar[2] - .225] : null, h = at?.[1], was = heavy.m === m ? heavy.h : null; if (dt && at && was !== null && h < .035 && was >= .035 && (was - h) / dt > .12) { const hard = Math.min(1, (was - h) / dt / 2.4); if (ball) thud(at[0][0], at[0][1], .35 + .55 * hard, .1); else for (const s of [-1, 1]) thud(s * .62, at[0][1], .22 + .3 * hard, .08); } heavy.m = m; heavy.h = h ?? null; }
const pts = new THREE.Points(pg, pm); pts.frustumCulled = false; world.add(pts); const sig = Array.from({ length: sigN }, (_, i) => ({ t: Math.random(), v: 0, d: .4 + Math.random() * .6, g: i % 8 }));

const cam = new THREE.PerspectiveCamera(30, 1, .1, 40); const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }), comp = new EffectComposer(R, rt); comp.addPass(new RenderPass(scene, cam)); const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), .42, .55, .62); { const f = bloom.setSize.bind(bloom); bloom.setSize = (w, h) => f(Math.round(w / 2), Math.round(h / 2)); } comp.addPass(bloom); comp.addPass(new OutputPass());
// on a Mac that can't keep up: fewer pixels, no glow, softer work for the shadow
export let lite = isLite(R.getContext()); const lighten = () => { lite = true; document.body.classList.add('lite'); bloom.enabled = false; key.shadow.mapSize.set(1024, 1024); key.shadow.map?.dispose(); key.shadow.map = null; for (const t of [comp.renderTarget1, comp.renderTarget2]) { t.samples = 2; t.dispose(); } }; if (lite) lighten();
// the glow is soft, so half size looks the same
let W = 393, H = 852, Q = 1, slow = 0, seen = 0, sc0 = 1;
// the canvas follows the phone's own size, whether that is the drawn one or a real one
const HI = matchMedia('(pointer:coarse)').matches ? 2.5 : 2.25;
// Keeps it smooth without letting him go fuzzy: a little less sharp, then a few less hairs, and both come back when there is time to spare. Loading and one-off hitches don't count, and nor does the 30 a second of Low Power Mode
const FULL = [[1, 1], [.88, 1], [.8, .85], [.74, .7]], LITE = [[1, .45], [.8, .4], [.66, .3], [.52, .2]]; let STEPS = lite ? LITE : FULL, lvl = 0, wait = 0, spare = 0;
function setLevel(n) { lvl = clamp(n, 0, STEPS.length - 1); Q = STEPS[lvl][0]; size(W, H, sc0); hairs(); }
const hairs = () => { for (const k in crew) crew[k].mesh.children.forEach(m => m.userData.hair?.(STEPS[lvl][1])); };
let probe = 0, fixed = false, bad = 0; // probe: how slow it was before the last step down
function pace(now, dt) { if (lite) { slow += dt; if (++seen < 24) return; const ms = slow / seen * 1000; slow = seen = 0; if (wait-- > 0) return; if (ms > 52 && lvl < STEPS.length - 1) { setLevel(lvl + 1); wait = 1; } return; } if (dt < .05) bad = 0; else if (++bad < 20) { slow = seen = 0; return; } slow += dt; if (++seen < 90) return; const ms = slow / seen * 1000; slow = seen = 0; if (wait-- > 0) return;
  if (probe) { const was = probe; probe = 0; if (ms > was * .9) { fixed = ms < 37; if (fixed) { setLevel(lvl - 1); wait = 1; return; } } } // no faster for it: the phone itself is holding it at that speed, so keep him sharp
  if (ms > 37 && mac && tired()) { lighten(); STEPS = LITE; setLevel(0); wait = 1; return; } if ((ms > 37 || ms > 21 && !fixed) && lvl < STEPS.length - 1) { probe = ms; setLevel(lvl + 1); wait = 1; spare = 0; } else if (ms < 17.5 && lvl && ++spare > 8) { setLevel(lvl - 1); wait = 1; spare = -30; } }
// never more pixels than the machine can fill
export function size(w, h, scale = 1) { W = w; H = h; sc0 = scale; const most = lite ? 1.25e6 : mac ? 4.2e6 : 1e9, r = Math.min(devicePixelRatio * scale, HI, Math.sqrt(most / Math.max(1, w * h))) * Q;  R.setPixelRatio(r); comp.setPixelRatio(r); R.setSize(w, h, false); comp.setSize(w, h); pm.uniforms.s.value = 7 * r; puffs.material.uniforms.s.value = 11 * r; $('#lines').setAttribute('viewBox', `0 0 ${w} ${h}`); }

const meta = { muscles: ['rectus', 'oblique', 'serratus', 'pec', 'delt', 'biceps', 'triceps', 'forearm', 'trap', 'lat', 'erector', 'rhomboid', 'glutemax', 'glutemed', 'quad', 'adductor', 'ham', 'calf', 'tibialis'] };
// ---------- what is on show: the page sets these
export const S = { who: 'bongo', move: null, box: [0, 0, 100, 100], tags: true, err: 0, errTo: 0, duo: false, t: 0, speed: 1, paused: false, load: null, still: null, goY: 0, goP: 0, turn: 0, spin: true, flip: 1, silver: 1 };
const step = (f, m, ph, e, dt, flip, t = S.t) => { const o = solve(f, m, ph, e, dt, { still: S.still, clock: S.clock, t, flip }); S.clock = null; return o; };
const acts = (f, m, ph, e) => { f.act.fill(0); f.str.fill(0); const lvl = m.hold ? .82 + .1 * ph.br : .34 + .66 * ph.p; meta.muscles.forEach((n, i) => { for (const [s, o] of [['L', 0], ['R', 20]]) { const w = m.work[n + s] ?? m.work[n] ?? 0; f.act[i + 1 + o] = w * lvl * (1 - .72 * e); if (m.stress.includes(n) || m.stress.includes(n + s)) f.str[i + 1 + o] = e * (.75 + .25 * ph.p); } }); };
function gear(f, k) {
  const b = f.q.bell || {}, K = kit[k], big = f.bd.kind === 'gorilla', aim = (o, d) => o.quaternion.setFromUnitVectors(YU, new THREE.Vector3(...nor(d))), o = f.now, prop = f.q.prop || {};
  const grip = h => { const l = f.bd.limb[h], RH = o.R['wrist.' + h]; return { c: add(o.P['wrist.' + h], mv(RH, big ? add(mul(l.hd, .125), l.pn, .045) : add(mul(l.hd, .088), l.pn, .032))), ax: mv(RH, nor(cross(l.hd, l.pn))), dn: mv(RH, l.hd) }; };
  K.one.visible = !!b.at; if (b.at) { K.one.scale.setScalar(big ? 1.3 : 1); K.one.position.set(...add(b.at, b.up, -.045)); aim(K.one, b.up); K.one.rotateY(.52); }
  K.pair.forEach((g, i) => { const p = b.pts?.[i], h = b.pair?.[i]; g.visible = !!(p || h); g.scale.setScalar(big ? 1.35 : 1); if (p) { g.position.set(...p.at); aim(g, p.ax); } else if (h) { const q = grip(h.hand); g.position.set(...q.c); aim(g, q.ax); } });
  K.ket.forEach((g, i) => { g.visible = !!b.kettle?.[i]; if (!g.visible) return; g.scale.setScalar(big ? 1.25 : f.bd.kind === 'bongo' ? .92 : 1.08); const q = grip(b.kettle[i]), y = mul(b.hang ? b.hang[i] : q.dn, -1), z = nor(cross(q.ax, y)), x = cross(y, z); g.position.set(...q.c); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(...y), new THREE.Vector3(...z))); });
  K.bar.forEach((g, i) => { g.visible = !!b.bar && !!b.plates === !!i; if (g.visible) { g.position.set(...b.bar); aim(g, b.barAx || [1, 0, 0]); } });
  drawn(K, f.q.draw || []);
  K.tower.visible = !!b.rack; if (b.rack && K.th !== b.rack) K.tower.build(K.th = b.rack);
  const B = K.bench, P = B.pads; B.visible = !!f.q.prop; if (!f.q.prop) return; P.flat.visible = !!prop.bench; P.back.visible = !!(prop.back || prop.incline);
  if (prop.bench) { const L = prop.back || prop.short ? .46 : 1.16, key = prop.bench.toFixed(3) + L; if (B.key !== key) P.flat.build(prop.bench, L), B.key = key; P.flat.position.set(prop.x || 0, prop.y || 0, 0); P.flat.rotation.z = prop.seat || prop.across ? Math.PI / 2 : 0; }
  if (prop.back) { P.back.position.set(0, prop.back + .045, prop.bench + .42); P.back.rotation.x = -.087; }
  if (prop.incline) { const T = o.R.spine01, u = mv(T, [0, 0, 1]), n = mv(T, [0, -1, 0]), c = add(add(o.P.spine01, n, prop.incline + .03), u, -.10); f.pad ||= {}; const key = f.bd.kind; if (!f.pad.c) f.pad = { c, a: Math.atan2(-u[1], u[2]) }; P.back.position.set(...f.pad.c); P.back.rotation.x = f.pad.a; if (B.post !== key) { P.post.clear(); const q = f.pad.c, t = [Math.sin(f.pad.a), Math.cos(f.pad.a)], hi = [0, q[1] - t[0] * .16 - .04, q[2] + t[1] * .16 - .05], lo = [0, q[1] + t[0] * .28 - .04, q[2] - t[1] * .28 - .05]; beam(P.post, hi, [0, hi[1] - .10, .05], .024); beam(P.post, lo, [0, lo[1] + .02, .05], .024); beam(P.post, [0, hi[1] - .16, .05], [0, lo[1] + .1, .05], .026); for (const y of [hi[1] - .12, lo[1] + .05]) beam(P.post, [-.25, y, .03], [.25, y, .03], .024); B.post = key; } P.post.visible = true; } else P.post.visible = false;
}

// ---------- labels pinned to the body
const V = new THREE.Vector3(), scr = p => { V.set(p[0] * S.flip, p[2], -p[1]).project(cam); return [(V.x * .5 + .5) * W, (-V.y * .5 + .5) * H]; };
let tagEls = []; const NS = 'http://www.w3.org/2000/svg', el = (n, c) => { const e = document.createElementNS(NS, n); if (c) e.setAttribute('class', c); $('#lines').append(e); return e; };
const plumb = el('line', 'pl');
// where the coach is on the screen, so a label never sits on him
function outline() { const h = A.now.P.head, u = Math.abs(scr(h)[1] - scr([h[0], h[1], h[2] + .5])[1]) * 2; return Object.entries(A.now.P).map(([k, p]) => { const q = scr(k === 'head' ? [p[0], p[1], p[2] + .06] : p); return [q[0], q[1], u * (k === 'head' ? .17 : /spine|root/.test(k) ? .13 : .06)]; }); }
function clear(P, x, y, w, h, dx, dy) {
  const top = () => { for (const [a, b, r] of P) if (a + r > x - 4 && a - r < x + w + 4) y = Math.min(y, b - r - h - 6); y = Math.max(y, 70); };
  if (!dx) { x = clamp(x, 14, W - w - 14); if (dy > 0) top(); return [x, y]; }
  for (const [a, b, r] of P) if (b + r > y && b - r < y + h) x = dx > 0 ? Math.max(x, a + r + 12) : Math.min(x, a - r - w - 12);
  const in_ = clamp(x, 14, W - w - 14); if (Math.abs(in_ - x) > 10 && dy >= 0) { x = in_; top(); } return [in_, y];
}
function tags(m, ph, on) {
  const T = on ? m.tags(A.now, ph.s, S.err) : []; while (tagEls.length < T.length) { const d = document.createElement('div'); d.className = 'tag'; $('#tags').append(d); tagEls.push({ d, l: el('line'), c: el('circle'), fresh: true }); }
  const body_ = T.length ? outline() : null; tagEls.forEach((g, i) => { const x = T[i], show = !!x; if (!show) g.fresh = true; g.d.style.opacity = show ? 1 : 0; g.l.style.display = g.c.style.display = show ? '' : 'none'; if (!show) return;
    const [lab, val, at, dx, dy] = x, a = scr(at), r = 44, bad = S.err > .5 && i === (m.wrongTag ?? (m.tags === moves[5].tags || m.id === 'front-squat' || m.id === 'squat-press' ? 1 : m.id === 'seated-press' || m.id === 'shoulder-press' || m.id === 'lateral-raise' || m.id === 'bent-arm-raise' || m.id === 'chest-press' ? 1 : 0)); let ex = a[0] + dx * r * .9, ey = a[1] - dy * r - (dy ? 0 : 8); const h = `${lab}<b>${val}</b>`; if (g.h !== h) { g.d.innerHTML = h; g.h = h; g.w = g.d.offsetWidth; g.H = g.d.offsetHeight; }
    let lx = dx < 0 ? ex - g.w - 10 : dx > 0 ? ex + 10 : ex + 10, ly = dy > 0 ? ey - g.H + 12 : ey - 12; [lx, ly] = clear(body_, lx, ly, g.w, g.H, dx, dy); if (g.fresh) { g.x = lx; g.y = ly; g.fresh = false; } const ease = S.still ? 1 : .16; lx = g.x += (lx - g.x) * ease; ly = g.y += (ly - g.y) * ease; ey = ly + 12; ex = dx < 0 ? lx + g.w + 10 : lx - 10; if (lx < ex && dx >= 0) ex = lx + g.w > ex ? lx - 6 : ex;
    g.d.style.transform = `translate(${lx.toFixed(1)}px,${ly.toFixed(1)}px)`; g.d.classList.toggle('x', bad); g.l.setAttribute('class', bad ? 'x' : ''); g.l.setAttribute('x1', a[0]); g.l.setAttribute('y1', a[1]); g.l.setAttribute('x2', ex); g.l.setAttribute('y2', ey); g.c.setAttribute('cx', a[0]); g.c.setAttribute('cy', a[1]); g.c.setAttribute('r', 2.5); });
  const pl = on && m.plumb; plumb.style.display = pl ? '' : 'none'; if (pl) { const s = scr(A.now.P['upperarm01.' + m.plumb]), q = A.now.P['lowerarm01.' + m.plumb], e = scr([A.now.P['upperarm01.' + m.plumb][0], q[1], 0]); plumb.setAttribute('x1', s[0]); plumb.setAttribute('y1', s[1]); plumb.setAttribute('x2', e[0]); plumb.setAttribute('y2', e[1]); }
}


// ---------- drawing
// the coat trails behind when he moves off and settles when he stops
function sway(f, dt) { const d = f.mesh.userData.drag; if (!d) return; ['spine02', 'head'].forEach((n, i) => { const P = f.now.P[n], w = (f.sway ||= [])[i] ||= { p: P, s: [0, 0, 0], v: [0, 0, 0] }; if (dt) { const v = mul(sub(P, w.p), 1 / dt); w.p = P; if (Math.hypot(...v) < 9) for (let j = 0; j < 3; j++) { w.v[j] += ((clamp(-v[j] * .45, -.7, .7) - w.s[j]) * 160 - w.v[j] * 13) * dt; w.s[j] = clamp(w.s[j] + w.v[j] * dt, -.8, .8); } } d[i].value.set(...w.s); }); }
let C = null, last = 0, yaw = 0, pit = 0;
export const cut = () => { C = null; yaw = S.goY; pit = S.goP; };
export function frame(now) {
  const dt = Math.max(0, Math.min(lite ? .12 : .05, (now - last) / 1000 || 0)); last = now; if (!S.still && dt && !S.dry) pace(now, dt); if (!S.paused && !S.still) S.t += dt * S.speed; S.err += (S.errTo - S.err) * (1 - Math.exp(-dt * 5)); if (Math.abs(S.errTo - S.err) < .002) S.err = S.errTo; if (S.still) S.err = S.errTo = S.still.e || 0;
  const body = !!S.load, m = body ? STAND : S.move, ph = body ? { p: 0, s: 'L', br: 0 } : S.still || phase(m, S.t), e = body ? 0 : S.err;
  A = get(S.who, 0); for (const k in crew) crew[k].mesh.visible = crew[k] === A; if (A.mv !== m) { A.pad = null; kit[0].bench.post = null; A.mv = m; A.since = now; } const { nv, mu } = A.src;
  step(A, m, ph, e, dt); if (body) { kit[0].all.visible = false; A.str.fill(0); meta.muscles.forEach((n, i) => A.act[i + 1] = A.act[i + 21] = (S.load[n] || 0) * .5); } else { acts(A, m, ph, e); kit[0].all.visible = true; gear(A, 0); }
  const two = S.duo && !body, other = { ...ph, s: ph.s === 'L' ? 'R' : 'L' }; if (two) { Bf = get(S.mate && SRC[S.mate] ? S.mate : S.who, 1); const j = S.joke, mb = j ? j.m : m, pb = j ? phase(mb, j.t += S.still ? 0 : dt) : other; if (Bf.mv !== mb) { Bf.pad = null; kit[1].bench.post = null; Bf.mv = mb; } step(Bf, mb, pb, 0, dt, !j, j ? j.t : S.t); acts(Bf, mb, pb, 0); gear(Bf, 1); }
  if (!body && !S.still) { if (!two) lands(A, m, dt); if (m.bumps) for (const [t, x, k, w] of m.bumps) if (S.t >= t && S.t - dt * S.speed < t) thud(x, 0, k, w); } settle(dt);
  const gap = Math.max(.96, (m.fit?.[0] || 1.2) * .72);
  const stand = body || m.kind === 'Strength' && !m.lie, fitW = !body && m.fit, dA = two ? (stand ? [-gap / 2, 0, 0] : [0, -.42, 0]) : [0, 0, 0], dB = stand ? [gap / 2 + .04, .1, 0] : [0, .62, 0];
  A.mesh.position.set(...dA); A.mesh.scale.x = S.flip; kit[0].all.position.set(...dA); kit[0].all.scale.x = S.flip; kit[1].all.visible = two; if (Bf) { Bf.mesh.visible = two; if (two) { Bf.mesh.position.set(...dB); kit[1].all.position.set(...dB); } }
  // fit the whole movement inside the clear part of the screen
  const ape = 0, bo = furry(S.who), v = body ? [S.turn + (S.spin ? now / 90 % 360 : 0), 4, 0, bo && !S.still ? [(A.now.P.root[0] + A.now.P.head[0]) * .45, (A.now.P.root[1] + A.now.P.head[1]) * .3, .88] : [0, 0, bo ? .88 : .96]] : m.view, wide = fitW ? (two && stand ? fitW[0] + gap : fitW[0] * 1.02) : stand ? (two ? 2.05 : 1.2) : bo ? (two ? 2.75 : 2.35) : 2.5, tall = body ? (bo ? 1.90 : 1.92) : fitW ? fitW[1] * .97 : stand ? (bo ? 1.98 : 2.1) : m.id === 'side-plank' ? (ape ? 2.45 : 1.75) : two ? 1.7 : 1.25, asp = W / H, fov = Math.tan(cam.fov * Math.PI / 360), [bt, br, bb, bl] = S.box, w1 = W - bl - br, h1 = H - bt - bb, d = S.look ? S.near || 1.1 : Math.max(tall / (2 * fov * h1 / H), wide / (2 * fov * asp * w1 / W));
  const want = S.keepCam && C ? { y: C.y, p: C.p, d: C.d, t: C.t, ox: C.ox, oy: C.oy } : { y: v[0], p: v[1] + (two && !stand ? 9 : 0), d, t: S.look || (two && m.lasts ? [v[3][0] + .24, v[3][1], v[3][2]] : v[3]), ox: (br - bl) / 2, oy: (bb - bt) / 2 }; if (!C || C.W !== W) { C = { ...want, body, W }; if (S.tour && !calm) C.d *= 1.13; } else { const k = 1 - Math.exp(-dt * 3.4); C.y = body ? want.y : C.y + ((want.y - C.y + 540) % 360 - 180) * k; for (const q of ['p', 'd', 'ox', 'oy']) C[q] += (want[q] - C[q]) * k; C.t = mix(C.t, want.t, k); } silv.value += (S.silver - silv.value) * .12;
  yaw += (S.goY - yaw) * .18; pit += (S.goP - pit) * .18; const y = (C.y + yaw + (S.tour && !calm ? 9 * Math.sin(now / 3600) : 0)) * Math.PI / 180, p = clamp(C.p + pit, 2, 80) * Math.PI / 180, T = [C.t[0] * S.flip, C.t[1], C.t[2]];
  cam.position.set(T[0] + Math.sin(y) * Math.cos(p) * C.d, T[2] + Math.sin(p) * C.d, -T[1] + Math.cos(y) * Math.cos(p) * C.d); cam.lookAt(T[0], T[2], -T[1]); if (shake > .0004) { cam.position.y += Math.sin(now * .071) * shake; cam.position.x += Math.sin(now * .053) * shake * .6; } cam.aspect = asp; cam.setViewOffset(W, H, C.ox, C.oy, W, H); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  key.target.position.set(T[0], .2, -T[1]); if (body) key.position.set(T[0] + Math.sin(y - .75) * 2.7, 4.3, -T[1] + Math.cos(y - .75) * 2.7); else key.position.set(T[0] - 1.5, 4.7, -T[1] + 2.2); floor.position.set(T[0], T[1], 0); // walking round him, the light comes along
  for (let i = 0; i < sigN; i++) { const s = sig[i]; s.t += dt * .32 * s.d; if (s.t > 1 || !s.v) { s.t = s.v ? 0 : s.t % 1; for (let k = 0; k < 30; k++) { s.v = Math.floor(Math.random() * nv); if (A.act[mu[s.v * 4]] * mu[s.v * 4 + 1] / 255 > .45) break; } } const h = (A.act[mu[s.v * 4]] + A.str[mu[s.v * 4]]) * mu[s.v * 4 + 1] / 255, [q, n] = skinPt(A, s.v), l = s.t * .13 * s.d; pp[i * 3] = (q[0] + n[0] * l) * S.flip + dA[0]; pp[i * 3 + 1] = q[1] + n[1] * l + dA[1]; pp[i * 3 + 2] = Math.max(.02, q[2] + n[2] * l + s.t * .05); pa[i * 2] = h > .3 ? Math.sin(Math.PI * s.t) * .75 * h : 0; pa[i * 2 + 1] = s.g; } pg.attributes.position.needsUpdate = pg.attributes.a.needsUpdate = true;
  if (mane) { const L = mane.LIT; L.keyAt.value.copy(key.position); L.rimL.value.copy(rimL.position).normalize(); L.rimR.value.copy(rimR.position).normalize(); L.shadeM.value = key.shadow.matrix; L.shade.value = key.shadow.map?.texture || null; L.shadeOn.value = key.shadow.map ? 1 : 0; for (const f of two ? [A, Bf] : [A]) sway(f, dt); }
  for (const f of two ? [A, Bf] : [A]) if (f.face) { const h = f.now.R.head, c = f.J[f.src.meta.bones.indexOf('head')], t = sub(f.now.P.head, mv(h, c)); f.face.matrix.set(h[0], h[1], h[2], t[0], h[3], h[4], h[5], t[1], h[6], h[7], h[8], t[2], 0, 0, 0, 1); f.face.matrixWorldNeedsUpdate = true; f.face.userData.blink(S.still ? 2 : last / 1000, f.mv?.wink ? f.mv.wink(S.joke ? S.joke.t : S.still ? S.still.p * f.mv.cycle : S.t) : 0); } // her eyes and bow go where her head goes
  if (!S.dry) comp.render(); tags(m, ph, S.tags && !body && !two && (S.still || now - A.since > 1100)); return { dt, ph };
}

/** Builds everything the first picture needs off to the side, so the page keeps moving. Drawn after four seconds either way. */
export async function prepare() {
  const dry = S.dry; S.dry = 1; frame(performance.now()); S.dry = dry;
  const was = R.getRenderTarget(); R.setRenderTarget(comp.readBuffer); const off = []; scene.traverse(o => { const kids = o.children.filter(k => !k.visible); if (kids.length) off.push([o, o.children]); }); for (const [o, all] of off) o.children = all.filter(k => k.visible);
  let p; try { p = R.compileAsync(scene, cam); } catch { p = null; } for (const [o, all] of off) o.children = all; R.setRenderTarget(was);
  await Promise.race([p, new Promise(f => setTimeout(f, 4000))]).catch(() => {});
}
/** The rest of the equipment, once the first picture is up. */
export function rest() { const was = R.getRenderTarget(); R.setRenderTarget(comp.readBuffer); try { R.compileAsync(scene, cam).catch(() => {}); } catch { /* it is built when it's needed */ } R.setRenderTarget(was); }
const PEAK = { 'goblet-squat': .8, 'front-squat': .85, 'squat-press': .06, 'get-up': .76, deadlift: .72, 'reverse-crunch': .8, 'push-up': .6, 'kettlebell-swing': .86, 'dumbbell-swing': .86, 'chin-up': .8, 'seated-press': .9 };
// small stills of every move, for lists
export function stills(list, w, h) {
  const keep = { ...S }, kw = W, kh = H, ks = sc0, out = []; size(w, h, 1); for (const m of list) { Object.assign(S, { move: m, load: null, still: { p: PEAK[m.id] ?? 1, s: m.id === 'renegade-row' ? 'R' : 'L', n: 0, br: 0, e: 0 }, tags: false, duo: false, flip: 1, box: [10, 8, 8, 8], goY: 0, goP: 0 }); cut(); frame(last); frame(last); out.push($('#c').toDataURL('image/jpeg', .85)); }
  Object.assign(S, keep); size(kw, kh, ks); cut(); return out;
}
