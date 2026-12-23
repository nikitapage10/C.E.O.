// Bonga, who joins when a guest does. Her build and face live in bonga-shape.js. Here are her eyes, her lashes and her bow
import * as THREE from './three.js';
import { figure as file } from './files.js';
const [{ meta: G, data }, { meta: K, data: kdata }] = await Promise.all([file('bonga-shape'), file('bonga-scalp')]);
const un = d => Uint8Array.from(atob(d), c => c.charCodeAt(0)).buffer, raw = un(data), at = (T, k) => new T(raw, G.off[k][0], G.off[k][1]);
export const shape = { ja: G.ja, pn: G.pn, body: at(Int16Array, 'b'), head: at(Int16Array, 'h'), headN: at(Int8Array, 'hn'), tone: at(Uint8Array, 'tn'), scalp: [K, un(kdata)], coat: new THREE.Color(1.75, 1.18, .86), crown: new THREE.Color(1.45, .98, .74) };
const R = .0166, rad = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t;
// a sheet of skin or cloth from a function of two numbers
function sheet(nu, nv, at, shade) { const p = [], c = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...at(i / nu, j / nv)); if (shade) c.push(...shade(i / nu, j / nv)); if (i < nu && j < nv) { const a = j * (nu + 1) + i; ix.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); if (shade) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g; }
const on = (r, side, up) => [Math.sin(side) * Math.cos(up) * r, -Math.cos(side) * Math.cos(up) * r, Math.sin(up) * r];
function eye(x, y, z, out) { // out: 1 for the eye on her left, whose outer corner is toward +x
  const g = new THREE.Group(); g.position.set(x, y, z); const wide = 62 * rad, bend = s => Math.pow(Math.max(0, 1 - (s / wide) ** 2), .62);
  // the ball: rings of colour round the front
  const b = new THREE.SphereGeometry(R, 48, 64), q = b.attributes.position, col = []; for (let i = 0; i < q.count; i++) { const a = Math.acos(THREE.MathUtils.clamp(q.getY(i) / R, -1, 1)) / rad, t = Math.atan2(q.getZ(i), q.getX(i)), f = .82 + .18 * Math.sin(t * 23) * Math.sin(t * 9 + 1); let c; if (a < 15) c = [.004, .003, .003]; else if (a < 39) { const k = (a - 15) / 24; c = [mix(.30, .11, k) * f, mix(.135, .040, k) * f, mix(.045, .014, k) * f]; if (a > 35.5) c = c.map(v => v * .35); } else { const k = Math.min(1, (a - 39) / 20); c = [mix(.42, .16, k), mix(.36, .11, k), mix(.31, .08, k)]; } col.push(...c); }
  b.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); const ball = new THREE.Mesh(b, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .22, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.3 })); ball.rotation.x = Math.PI - .15; g.add(ball);
  const skin = new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: .7, envMapIntensity: .5, side: 2 }), tone = [.17, .078, .050], deep = [.085, .038, .028];
  // lids: an almond opening, a touch higher at the outer corner
  const top = s => (5 * out * s / wide + 30 * bend(s)) * rad, low = s => (5 * out * s / wide - 22 * bend(s)) * rad, S = u => (u * 2 - 1) * 96 * rad, sh = (v, u) => tone.map((t, i) => mix(deep[i], t, Math.min(1, v * 3.2 + .1)));
  const upper = new THREE.Group(), r1 = v => R * (1.055 + .045 * Math.sin(Math.min(1, v * 5) * Math.PI / 2)); upper.add(new THREE.Mesh(sheet(48, 20, (u, v) => { const s = S(u); return on(r1(v), s * mix(1, .7, v), mix(top(s), 118 * rad, v)); }, (u, v) => sh(v, u)), skin)); g.add(upper);
  g.add(new THREE.Mesh(sheet(48, 14, (u, v) => { const s = S(u); return on(r1(v) - R * .01, s * mix(1, .7, v), mix(low(s), -100 * rad, v)); }, (u, v) => sh(v, u)), skin));
  // lashes: fine tapering hairs, longer toward the outer corner, and the dark line they grow from
  const ink = new THREE.MeshStandardMaterial({ color: 0x0b0706, roughness: .7, side: 2 });
  upper.add(new THREE.Mesh(sheet(40, 1, (u, v) => { const s = (u * 2 - 1) * wide * 1.02; return on(R * 1.066, s, top(s) + (v * 3.4 - .8) * rad * (.45 + .55 * bend(s))); }), ink));
  const N = 34; for (let i = 0; i < N; i++) { const s = mix(-.90, .97, i / (N - 1)) * wide, o = s * out / wide * .5 + .5, L = R * mix(.26, .62, o) * (.86 + .28 * ((i * 7) % 5) / 5), base = on(R * 1.06, s, top(s)), dir = new THREE.Vector3(Math.sin(s) * .7 + out * (.15 + .55 * o), -.82, .16), a = new THREE.Vector3(...base); upper.add(new THREE.Mesh(sheet(1, 6, (u, v) => { const p = a.clone().addScaledVector(dir, L * v * (1 - .22 * v)); p.z += L * .72 * v * v; p.x += (u - .5) * R * .062 * (1 - v * .94); return [p.x, p.y, p.z]; }), ink)); }
  g.userData.lid = upper; return g;
}
function bow() {
  const g = new THREE.Group(), satin = new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xffffff, roughness: .42, side: 2, sheen: 1, sheenRoughness: .35, sheenColor: 0xffb3a6, clearcoat: .12, clearcoatRoughness: .5 }), base = [.42, .045, .062], hem = v => { const e = Math.min(v, 1 - v); return e < .045 ? .62 : e < .075 ? 1.15 : 1; }, tint = k => base.map(c => c * k);
  const add = (geo, turn = 0, sx = 1) => { const m = new THREE.Mesh(geo, satin); m.rotation.y = turn; m.scale.x = sx; m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  // x runs along the bow, y stands off her head, z is across the ribbon
  const L = .054, H = .030, W = .050; for (const s of [1, -1]) add(sheet(72, 28, (u, v) => { const o = Math.sin(Math.PI * u), x = L * Math.pow(o, .82), w = W * (.26 + .74 * Math.pow(o, .75)), k = 1 - x / L, c = v * 2 - 1, fold = Math.cos(c * 8.2 + s) * .0036 * k * k + Math.cos(c * 3.1 + .6) * .0022 * k, y = H * Math.sin(2 * Math.PI * u) * .52 * (1 - .20 * c * c) + .013 + .010 * x / L + fold; return [s * (x + .0035 * c * c * (o > .9 ? 1 : 0) * 0 + .004), y, c * w / 2 + .004 * Math.sin(u * 5) * k]; }, (u, v) => tint(hem(v))), s * .10);
  // two tails, cut in a notch, lying down along the hair
  for (const s of [1, -1]) add(sheet(12, 34, (u, v) => { const c = u * 2 - 1, w = mix(.012, .034, Math.pow(v, .7)), len = (s > 0 ? .082 : .070) * (v - .16 * v ** 8 * (1 - Math.abs(c))), sw = .004 * Math.sin(v * 6 + s); return [s * (.006 + .030 * v) + c * w / 2 + sw, .012 - .004 * v + .0045 * Math.sin(v * 7.5 + s) + .003 * Math.cos(c * 3 + v * 2) * (1 - v * .5), len]; }, (u, v) => tint(hem(u) * (v > .97 ? .7 : 1))));
  // the knot
  add(sheet(40, 24, (u, v) => { const a = u * 2 * Math.PI, c = v * 2 - 1, r = 1 - .22 * c * c * c * c, f = 1 + .055 * Math.cos(c * 9); return [Math.cos(a) * .0112 * r * f, .015 + Math.sin(a) * .0105 * r * f, c * .0165]; }, (u, v) => tint(.92 * hem(v))));
  return g;
}
export function face(head) { // everything here rides on the head bone
  const g = new THREE.Group(), l = eye(head[0] + .0345, head[1] - .1135, head[2] + .0585, 1), r = eye(head[0] - .0575, head[1] - .1145, head[2] + .0605, -1), b = bow(); g.add(l, r);
  const n = new THREE.Vector3(-.80, -.18, .57).normalize(), x = new THREE.Vector3(.12, -.98, -.06), z = new THREE.Vector3().crossVectors(x, n).normalize(); x.crossVectors(n, z).normalize(); if (z.z > 0) { z.negate(); x.negate(); } b.matrixAutoUpdate = false; b.matrix.makeBasis(x, n, z).setPosition(head[0] - .105 + n.x * .030, head[1] - .052 + n.y * .030, head[2] + .172 + n.z * .030); g.add(b);
  g.traverse(m => { m.frustumCulled = false; }); g.matrixAutoUpdate = false; const lids = [l.userData.lid, r.userData.lid];
  g.userData.blink = (t, wink = 0) => { const k = (t + 1.3) % 4.3, dbl = Math.floor((t + 1.3) / 4.3) % 3 === 1 && k > .30 ? k - .30 : k, c = dbl < .17 ? Math.sin(Math.PI * dbl / .17) : 0; lids.forEach((o, i) => { o.rotation.x = Math.max(c, i ? 0 : wink) * 46 * rad; }); };
  return g;
}
