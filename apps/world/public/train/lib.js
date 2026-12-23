// Shared pieces for the moves: how a squat, a hinge, a plank or a raised arm is worked out for any of the bodies.
import { D, add, sub, mul, mix, clamp, cols, mm, rot, mv, angle, len, nor, dot } from './rig.js';
import { FIT } from './fit.js';
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], n = a => mul(a, -1), I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const dirXZ = a => [Math.cos(a * D), 0, Math.sin(a * D)], S = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, deg = v => Math.round(v) + '°';
export const J = (o, a) => o.P[a], mid = (o, a) => mix(J(o, a + '.L'), J(o, a + '.R'), .5), knee = (o, s) => angle(J(o, 'upperleg01.' + s), J(o, 'lowerleg01.' + s), J(o, 'foot.' + s)), elbow = (o, s) => angle(J(o, 'upperarm01.' + s), J(o, 'lowerarm01.' + s), J(o, 'wrist.' + s));
export const lineOf = o => angle(mid(o, 'upperarm01'), mid(o, 'upperleg01'), mid(o, 'foot')), hipAng = o => angle(mid(o, 'upperarm01'), mid(o, 'upperleg01'), mid(o, 'lowerleg01'));
export const SUPINE = cols(n(Y), n(Z), X), PRONE = cols(Y, Z, X), KS = ['L', 'R'], sg = k => k === 'L' ? 1 : -1;
export const hipZ = (m, hip, ank, kn) => { const d2 = m.lu ** 2 + m.ll ** 2 - 2 * m.lu * m.ll * Math.cos(kn * D); return ank[2] + Math.sqrt(Math.max(0, d2 - (hip[0] - ank[0]) ** 2 - (hip[1] - ank[1]) ** 2)); };
// put the trunk where the hip joints are at height z and depth y
export const setHip = (b, q, y, z, x = 0) => { const h = sub(b.r('upperleg01.L'), b.r('root')), t = mv(q.B, [0, h[1], h[2]]); q.pel = [x - t[0], y - t[1], z - t[2]]; return q; };
export const shRel = b => { const a = mul(add(b.r('upperarm01.L'), b.r('upperarm01.R')), .5), h = mul(add(b.r('upperleg01.L'), b.r('upperleg01.R')), .5); return sub(a, h); };
// grip: where the middle of a held handle sits, measured from the wrist
export const GH = b => b.v(.088, .125, .088), GP = b => b.v(.032, .045, .032), RAD = b => b.v(.062, .084, .062);
// small measured corrections that keep a resting back or hip exactly on its surface
export const lift = (b, id, p) => { if (b.raw) return 0; const f = FIT[id]?.[b.her ? 'bonga' : b.kind]; if (!f) return 0; const x = clamp(p) * (f.length - 1), i = Math.min(f.length - 2, Math.floor(x)); return mix(f[i], f[i + 1], x - i); };
export const feet = (b, q, w, out = 6, y = .02) => { for (const k of KS) { const sd = sg(k), f = [sd * Math.sin(out * D), -Math.cos(out * D), 0]; q['leg' + k] = { ankle: [sd * w, y, b.ah], pole: [sd * Math.sin(out * D) * 1.2, -1, 0], foot: [f, Z] }; } return q; };
export const stand = (b, q = {}, w = b.v(.15, .23, .15), kn = 173, lean = 0, py = .02) => { q.B = q.B || rot(X, lean); q.spine = q.spine || [0, 0, 0]; feet(b, q, w); return setHip(b, q, py, hipZ(b.limb.L, [b.r('upperleg01.L')[0], py], [w, .02, b.ah], kn)); };
export const hang = (k, a = .13) => ({ dir: nor([sg(k) * a, -.03, -1]), pole: [sg(k) * .4, 1, 0], bend: 10, palm: [-sg(k), 0, 0], curl: 66, scap: 0 });
export function squat(b, p, ez) {
  const m = b.limb.L, w = b.v(.215, .265, .205), out = b.v(17, 24, 20), lean = mix(2, 37, S(0, 1, p)) + 9 * ez, q = { spine: [mix(0, -3, p) + 26 * ez, 0, 0], neck: mix(0, -12, p) - 6 * ez, head: mix(0, -9, p) - 6 * ez }; q.B = rot(X, lean);
  const py = mix(.03, b.v(.245, .29, .22), S(0, 1, p)) - .05 * ez, hx = b.r('upperleg01.L')[0], z = hipZ(m, [hx, py], [w, .035, b.ah + .06 * ez], mix(172, b.v(51, 51, 56), p) + 6 * ez); if (b.kind === 'macaque') setHip(b, q, py, z); else q.pel = [0, py, z];
  for (const k of KS) { const sd = sg(k), f = [sd * Math.sin(out * D), -Math.cos(out * D), 0], hl = 20 * ez, ff = mv(rot([-f[1], f[0], 0], hl), f), fu = mv(rot([-f[1], f[0], 0], hl), Z), y = .035;
    q['leg' + k] = { pole: add(mix([sd * .34, -1, 0], [sd * .52, -1, 0], p), [-sd * .75, 0, 0], ez), foot: [ff, fu], toeAt: add([sd * w, y, b.ah], [f[0] * m.fl * .85, f[1] * m.fl * .85, b.r('toe.L')[2] - b.r('foot.L')[2]]), toeFlat: f }; }
  return q;
}
// face down on hands or forearms and toes. `sh` is shoulder height, `pike` lifts the hips by moving the shoulders back over the hands
export function plank(b, sh, { drop = 0, br = 0, back = 0, roll = 0, w = .8, tilt } = {}) {
  const m = b.limb.L, ha = m.fl * .93 + b.v(.03, .03, .08), s = shRel(b), T = len(s), Lg = m.lu + m.ll, L = len(sub(mul(add(b.r('upperarm01.L'), b.r('upperarm01.R')), .5), mul(add(b.r('foot.L'), b.r('foot.R')), .5))), q = { neck: 2, head: 3 };
  const L0 = Math.cos(Math.asin((sh - ha) / L)) * L, A = [-(plank.fix || L0), 0, ha], at = [-back, 0, sh]; const d = Math.hypot(at[0] - A[0], at[2] - ha), pit = Math.asin((sh - ha) / d) / D;
  let up = 0; if (back > 0) { const dd = Math.min(d, T + Lg * .999), c = (T * T + dd * dd - (Lg * .998) ** 2) / (2 * T * dd); up = Math.acos(clamp(c)) / D; }
  q.up = up; q.B = mm(rot(X, roll), mm(rot(Y, -pit + up - drop * .3 + (tilt ?? b.v(-2, -6, FIT.pl)) * (1 - clamp(up / 20))), PRONE)); q.spine = [br * .6 - drop * 1.15 + up * .12, 0, -roll]; q.pin = { at };
  for (const k of KS) { const sd = sg(k), x = b.r('upperleg01.L')[0] * w, fy = Math.sin(roll * D) * .5; q['leg' + k] = { ankle: [A[0] - .02, sd * x, A[2]], pole: [0, -fy * 1.2, -1], foot: [nor([1, 0, -11]), nor([-1, -fy, 0])], toeFlat: X }; }
  return q;
}
// a hand flat on the floor, or closed round a dumbbell that stands on the floor
export const flatHand = (b, x, y, sd) => ({ hand: [x, sd * y, b.v(.07, .12, .055)], pole: [-1, sd * .5, 0], palm: n(Z), fing: X, curl: -5, scap: .2, reach: 5 });
export const onBell = (b, x, y, sd) => ({ hand: [x, sd * y, RAD(b) + GH(b)], pole: [-1, sd * .5, 0], palm: [0, -sd, 0], fing: n(Z), curl: 66, scap: .2, reach: 5 });
// hands follow the shoulders: run after the trunk is known
export const after = (q, f) => { q.after = o => { for (const k of KS) { const r = f(k, sg(k), o.P['upperarm01.' + k], o); if (r) q['arm' + k] = r; } }; for (const k of KS) q['arm' + k] ||= { dir: n(Z), pole: Y }; return q; };
export const both = q => { q.bell = { ...(q.bell || {}), pair: KS.map(hand => ({ hand })) }; return q; };
