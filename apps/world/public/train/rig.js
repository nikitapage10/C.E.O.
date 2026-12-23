// Poses the figure. Every joint is worked out from where the hands, feet and hips are meant to be,
// so a planted hand stays planted and the angles on screen are the real ones.
import { meta } from './bones.js';
export const D = Math.PI / 180;
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => add(a, b, -1);
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(...a);
export const nor = a => mul(a, 1 / (len(a) || 1));
export const mix = (a, b, t) => Array.isArray(a) ? a.map((v, i) => mix(v, b[i], t)) : a + (b - a) * t;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
// 3x3 matrices, by row
export const mm = (a, b) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(a[i * 3] * b[j] + a[i * 3 + 1] * b[j + 3] + a[i * 3 + 2] * b[j + 6]); return o; };
export const mv = (a, v) => [a[0] * v[0] + a[1] * v[1] + a[2] * v[2], a[3] * v[0] + a[4] * v[1] + a[5] * v[2], a[6] * v[0] + a[7] * v[1] + a[8] * v[2]];
export const tr = a => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
export const cols = (x, y, z) => [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]];
export const rot = (ax, deg) => { const [x, y, z] = nor(ax), a = deg * D, c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c]; };
const frame = (d, n) => { d = nor(d); n = nor(add(n, d, -dot(n, d))); return cols(d, n, cross(d, n)); };
const between = (a, b) => { a = nor(a); b = nor(b); const c = cross(a, b), s = len(c); return s < 1e-6 ? rot([1, 0, 0], 0) : rot(c, Math.atan2(s, dot(a, b)) / D); };
const twistOf = (R, ax) => { // the part of R that turns about ax, in degrees
  ax = nor(ax); const q = [R[7] - R[5], R[2] - R[6], R[3] - R[1]], w = 1 + R[0] + R[4] + R[8]; return 2 * Math.atan2(dot(q, ax), w) / D; };
export const angle = (a, b, c) => { const u = nor(sub(a, b)), v = nor(sub(c, b)); return Math.acos(clamp(dot(u, v), -1, 1)) / D; };

export const B = meta.bones, ix = Object.fromEntries(B.map((b, i) => [b, i]));
const SP = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01'], SW = [.28, .26, .2, .15, .11];

export function body(J, palm, kind = 'human') {
  const r = n => J[ix[n]], o = { J, r, limb: {} };
  for (const s of ['L', 'R']) {
    const sd = s === 'L' ? 1 : -1, A = r('upperarm01.' + s), E = r('lowerarm01.' + s), H = r('wrist.' + s), hip = r('upperleg01.' + s), k = r('lowerleg01.' + s), an = r('foot.' + s), to = r('toe.' + s);
    const ha = nor(sub(H, A)), hp = add(sub(E, A), ha, -dot(sub(E, A), ha)), la = nor(sub(an, hip)), lp = add([0, -1, 0], la, la[1]);
    const f2 = r('finger2-1.' + s), f5 = r('finger5-1.' + s), hd = nor(sub(r('finger3-1.' + s), H));
    let pn = nor(cross(sub(f5, f2), hd)); if (dot(pn, [-sd, 0, -.6]) < 0) pn = mul(pn, -1);
    if (palm) pn = [palm[0] * sd, palm[1], palm[2]];
    const fd = kind === 'macaque' ? [0, -1, 0] : nor([to[0] - an[0], to[1] - an[1], 0]);
    o.limb[s] = { sd, au: len(sub(E, A)), al: len(sub(H, E)), lu: len(sub(k, hip)), ll: len(sub(an, k)),
      FA: tr(frame(sub(E, A), cross(hp, ha))), FF: tr(frame(sub(H, E), cross(hp, ha))), FT: tr(frame(sub(k, hip), cross(lp, la))), FS: tr(frame(sub(an, k), cross(lp, la))),
      hd, pn, fd, FH: tr(frame(hd, pn)), FO: tr(frame(fd, [0, 0, 1])), foot: sub(to, an), fl: len(sub(to, an)) };
  }
  const lz = r('foot.L')[2]; o.kind = kind; o.ah = palm ? lz : .083; o.v = (h, g, m) => kind === 'gorilla' ? g : kind === 'macaque' ? m : h; o.legLen = o.limb.L.lu + o.limb.L.ll; return o;
}
// a limb eases into being straight. Without that the knee or elbow snaps through the last few degrees
const ik = (S, T, a, b, pole) => {
  const v = sub(T, S), L = a + b, sf = L * .013, d0 = L * .9995 - sf, far = Math.max(len(v), Math.abs(a - b) + .01), d = far > d0 ? d0 + sf * (1 - Math.exp((d0 - far) / sf)) : far, out = Math.min(far, L * 1.015), ax = nor(v), p = nor(add(pole, ax, -dot(pole, ax)));
  const c = (a * a + d * d - b * b) / (2 * d), s = Math.sqrt(Math.max(0, a * a - c * c)); const mid = add(add(S, ax, c * out / d), p, s), end = add(S, ax, out);
  return { mid, end, h: cross(p, ax) };
};
export function pose(bd, q) {
  const { r } = bd, R = {}, P = {}, I = [1, 0, 0, 0, 1, 0, 0, 0, 1]; let off = [0, 0, 0];
  const child = (n, p, M) => { R[n] = M; P[n] = add(P[p], mv(R[p], sub(r(n), r(p)))); };
  // trunk
  R.root = q.B; P.root = [0, 0, 0]; let c = 0, prev = 'root'; const [fx, sb, tw] = q.spine || [0, 0, 0], sw = q.spineW || SW;
  SP.forEach((n, i) => { c += sw[i]; child(n, prev, mm(q.B, mm(rot([1, 0, 0], fx * c), mm(rot([0, 1, 0], sb * c), rot([0, 0, 1], tw * c))))); prev = n; });
  const Th = R.spine01; child('neck01', 'spine01', mm(Th, rot([1, 0, 0], q.neck || 0))); child('head', 'neck01', mm(R.neck01, mm(rot([1, 0, 0], q.head || 0), rot([0, 0, 1], q.turn || 0))));
  if (q.pin) { // slide the whole trunk so one point of it sits where it should
    let at = [0, 0, 0]; if (q.pin.b) at = add(P[q.pin.b], mv(R[q.pin.b], sub(q.pin.p, r(q.pin.b)))); else for (const s of ['L', 'R']) { const n = 'clavicle.' + s; at = add(at, add(P.spine01, mv(Th, sub(r('upperarm01.' + s), r('spine01')))), .5); }
    off = sub(q.pin.at, at);
  } else off = q.pel || off;
  for (const k in P) P[k] = add(P[k], off);
  for (const s of ['L', 'R']) {
    const m = bd.limb[s], sd = m.sd, n = b => b + '.' + s;
    // ---- arm
    const a = q['arm' + s] || {}, S0 = add(P.spine01, mv(Th, sub(r(n('upperarm01')), r('spine01'))));
    const aim = nor(a.hand ? sub(a.hand, S0) : a.dir), up = Math.acos(clamp(dot(aim, mv(Th, [0, 0, -1])), -1, 1)) / D;
    const lift = clamp((up - 40) / 140) * 30 * (a.scap ?? 1) + (a.shrug || 0);
    child(n('clavicle'), 'spine01', mm(Th, mm(rot([0, 1, 0], -sd * lift), rot([0, 0, 1], -sd * (a.reach || 0)))));
    P[n('upperarm01')] = add(P[n('clavicle')], mv(R[n('clavicle')], sub(r(n('upperarm01')), r(n('clavicle')))));
    const S = P[n('upperarm01')]; let mid, end, h;
    if (a.hand) ({ mid, end, h } = ik(S, a.hand, m.au, m.al, a.pole)); else { const p = nor(add(a.pole, a.dir, -dot(a.pole, nor(a.dir)))); h = cross(p, nor(a.dir)); mid = add(S, nor(a.dir), m.au); end = add(mid, mv(rot(h, a.bend || 0), nor(a.dir)), m.al); }
    const RU = mm(frame(sub(mid, S), h), m.FA), RF = mm(frame(sub(end, mid), h), m.FF), ua = sub(r(n('lowerarm01')), r(n('upperarm01'))), fa = sub(r(n('wrist')), r(n('lowerarm01')));
    const sw0 = mm(between(mv(R[n('clavicle')], ua), sub(mid, S)), R[n('clavicle')]), tw0 = twistOf(mm(tr(sw0), RU), ua);
    R[n('upperarm01')] = mm(sw0, rot(ua, tw0 * .5)); P[n('upperarm02')] = add(S, mv(RU, sub(r(n('upperarm02')), r(n('upperarm01'))))); R[n('upperarm02')] = mm(sw0, rot(ua, tw0 * .85));
    R[n('lowerarm01')] = RF; P[n('lowerarm01')] = mid;
    const RH = a.palm ? mm(frame(a.fing || sub(end, mid), a.palm), m.FH) : RF, tw1 = twistOf(mm(tr(RF), RH), fa);
    R[n('lowerarm02')] = mm(RF, rot(fa, tw1 * .6)); P[n('lowerarm02')] = add(mid, mv(RF, sub(r(n('lowerarm02')), r(n('lowerarm01'))))); R[n('wrist')] = RH; P[n('wrist')] = end;
    const cs = a.curls, cu0 = (a.curl ?? 14) * (bd.kind === 'gorilla' && a.curl > 50 && (q.draw || q.bell?.bar) ? 1.32 : 1); // big hands close further round a thin bar
    for (let i = 1; i < 6; i++) { const cu = cs ? cs[i - 1] : cu0; let pr = n('wrist'); for (let j = 1; j < 4; j++) { const f = `finger${i}-${j}.` + s, nx = r(j < 3 ? `finger${i}-${j + 1}.` + s : f), d = j < 3 ? sub(nx, r(f)) : sub(r(f), r(`finger${i}-2.` + s)); const ax = i === 1 ? cross(d, add(m.pn, sub(r('finger3-1.' + s), r('finger1-1.' + s)), 6)) : cross(d, m.pn); child(f, pr, mm(R[pr], rot(ax, i === 1 ? cu * .38 : cu * (j === 1 ? .9 : 1)))); pr = f; } }
    // ---- leg
    const l = q['leg' + s], H = add(P.root, mv(q.B, sub(r(n('upperleg01')), r('root')))); let lm, le, lh; P[n('upperleg01')] = H;
    let T = l.ankle, RO = l.foot ? mm(frame(l.foot[0], l.foot[1]), m.FO) : null; if (l.toeAt) T = sub(l.toeAt, mv(RO, m.foot));
    if (T) ({ mid: lm, end: le, h: lh } = ik(H, T, m.lu, m.ll, l.pole)); else { const d = nor(l.dir), p = nor(add(l.pole, d, -dot(l.pole, d))); lh = cross(p, d); lm = add(H, d, m.lu); le = add(lm, mv(rot(lh, l.bend || 0), d), m.ll); }
    const RT = mm(frame(sub(lm, H), lh), m.FT), RS = mm(frame(sub(le, lm), lh), m.FS), ta = sub(r(n('lowerleg01')), r(n('upperleg01'))), s0 = mm(between(mv(q.B, ta), sub(lm, H)), q.B), t0 = twistOf(mm(tr(s0), RT), ta);
    R[n('upperleg01')] = mm(s0, rot(ta, t0 * .5)); R[n('upperleg02')] = RT; P[n('upperleg02')] = add(H, mv(RT, sub(r(n('upperleg02')), r(n('upperleg01')))));
    R[n('lowerleg01')] = R[n('lowerleg02')] = RS; P[n('lowerleg01')] = lm; P[n('lowerleg02')] = add(lm, mv(RS, sub(r(n('lowerleg02')), r(n('lowerleg01')))));
    R[n('foot')] = RO || mm(RS, rot([1, 0, 0], l.point || 0)); P[n('foot')] = le; child(n('toe'), n('foot'), l.toeFlat ? mm(frame(l.toeFlat, [0, 0, 1]), m.FO) : mm(R[n('foot')], rot([1, 0, 0], l.toe || 0)));
  }
  return { R, P };
}
