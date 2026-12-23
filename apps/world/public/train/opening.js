// How the app opens: Bongo and a set of real monkey bars. Three short acts, timed in seconds, and a tap skips them.
// He travels to the right (+x), so his left hand is the far one. The app's name is on the page right under his floor.
import { D, add, sub, mix, clamp, rot, mm, nor, pose } from './rig.js';
import { X, Y, Z, KS, sg, GH, GP } from './lib.js';
const LONG = 9, I = [1, 0, 0, 0, 1, 0, 0, 0, 1], sm = x => { x = clamp(x); return x * x * (3 - 2 * x); }, at = (a, b, t) => sm((t - a) / (b - a)), FIST = [70, 88, 90, 90, 90];
const base = { hide: true, kind: 'Strength', cycle: LONG, beat: [LONG], unit: '', why: '', cues: [''], work: {}, stress: [], tags: () => [], view: [0, 4, 6, [0, 0, 1.0]], fit: [2.3, 2.25] };
const arm = b => b.limb.L.au + b.limb.L.al, trunk = b => sub([b.r('upperarm01.L')[0], 0, b.r('upperarm01.L')[2]], [b.r('upperarm01.L')[0], 0, b.r('upperleg01.L')[2]])[2];
/** How high the bars are when his feet hang clear of the floor, and when they don't. */
const high = b => b.ah + b.legLen + trunk(b) + arm(b) + GH(b) + .10, low = b => b.ah + b.legLen + trunk(b) + arm(b) * .80 + GH(b);
// the ladder: rungs at the given places, and how far each end has come down
function ladder(q, H, xs, W = 1.02, fall = [0, 0], cx = 0) {
  xs = xs.map(x => x - cx); const y = .24, z = fall.map(f => Math.max(.03, H * (1 - f))), out = z.map(v => W + Math.sqrt(Math.max(0, H * H - v * v)) * .55), top = (x, s) => [x + cx, s * y, mix(z[0], z[1], (x + W) / (2 * W))]; q.draw = [];
  for (const s of [-1, 1]) { q.draw.push(['t', top(-W, s), top(W, s), .021, 'frame']); [-1, 1].forEach((e, i) => q.draw.push(['t', [e * out[i] + cx, s * (y + .02), .02], top(e * W, s), .024, 'frame'])); }
  for (const x of xs) q.draw.push(['t', top(x, -1), top(x, 1), .0135, 'steel']); return q; }
// a hand closed over a rung, seen from the side he is going
const onRung = (b, k, x, H) => ({ hand: add([x - GP(b), sg(k) * .095, H], Z, -GH(b)), pole: nor([-.35, sg(k) * .5, -.8]), palm: X, fing: Z, curls: FIST, scap: .9, reach: 4 });
// hips so that the middle of his shoulders is at a place
// limbs that only matter for finding where the shoulders are
const DOWN = { armL: { dir: [0, 0, -1], pole: Y }, armR: { dir: [0, 0, -1], pole: Y }, legL: { dir: [0, 0, -1], pole: X }, legR: { dir: [0, 0, -1], pole: X } };
const shoulders = (b, q, to) => { const o = pose(b, { ...DOWN, ...q, pel: [0, 0, 0] }), m = mix(o.P['upperarm01.L'], o.P['upperarm01.R'], .5); q.pel = sub(to, m); return q; };
const face = (yaw, lean = 0) => mm(rot(Z, yaw), rot(X, lean)), dangling = (b, k, back, bend, out = .05) => ({ dir: nor([-back, sg(k) * out, -1]), pole: nor([1, sg(k) * .2, .1]), bend, point: 30 });
// ---------- hand over hand. x runs from rung to rung, one every T seconds
const T = .46, GAP = .37, X0 = -.96, rung = n => X0 + n * GAP;
function travel(b, t, H, last) {
  const L = arm(b), n = Math.min(last, Math.floor(t / T)), u = clamp(t / T - n), e = .5 - .5 * Math.cos(Math.PI * u), hold = n % 2 ? 'R' : 'L', free = hold === 'L' ? 'R' : 'L', px = rung(n + 1), sx = px + (e - .5) * GAP, sway = Math.cos(Math.PI * u), side = sg(hold);
  const q = { B: mm(rot(Y, 17 * sway + 2), face(90 + side * 20 * Math.sin(Math.PI * u), 2)), spine: [4, side * -5 * Math.sin(Math.PI * u), side * 9 * Math.sin(Math.PI * u)], neck: -10, head: -8, turn: 0 };
  shoulders(b, q, [sx, side * .05 * Math.sin(Math.PI * u), H - GH(b) - Math.sqrt(Math.max(.01, (L * .985) ** 2 - (sx - px) ** 2 - .01))]);
  q['arm' + hold] = onRung(b, hold, px, H); const a = onRung(b, free, 0, H), h = a.hand; a.hand = [mix(rung(n), rung(n + 2), e) - GP(b), h[1] + sg(free) * .05 * Math.sin(Math.PI * u), h[2] - .30 * Math.sin(Math.PI * u) ** 1.4]; const op = Math.sin(Math.PI * clamp(u * 1.05)); a.curls = FIST.map(c => mix(c, 22, op)); q['arm' + free] = a;
  KS.forEach((k, i) => { q['leg' + k] = dangling(b, k, .12 + .34 * sway + (i ? .10 : -.06), 46 + 16 * sway + i * 14); }); return q; }
const sit = (b, x, yaw) => { const q = { B: face(yaw, -6), spine: [22, 0, 0], neck: -6, head: -8, turn: 0, pel: [x, 0, b.v(.10, .16, .09)] }, R = rot(Z, yaw), W = v => nor([R[0] * v[0] + R[1] * v[1], R[3] * v[0] + R[4] * v[1], v[2]]); for (const k of KS) { const s = sg(k); q['leg' + k] = { dir: W([s * .42, -1, .28]), pole: W([s * .5, -.2, 1]), bend: 52, point: -20 }; q['arm' + k] = { dir: W([s * .55, .30, -1]), pole: W([s * .5, 1, 0]), bend: 14, curl: 12, scap: 0 }; } return q; };
// joins two poses. Limbs are mixed as where the hands and feet end up, so nothing flips
const ends = (b, q) => { const o = pose(b, q), r = { ...q }; for (const k of KS) { const m = b.limb[k], H = o.R['wrist.' + k], F = o.R['foot.' + k], mv = (M, v) => [0, 3, 6].map(i => M[i] * v[0] + M[i + 1] * v[1] + M[i + 2] * v[2]), a = q['arm' + k], l = q['leg' + k], bow = (A, B, C) => sub(o.P[B + '.' + k], mix(o.P[A + '.' + k], o.P[C + '.' + k], .5)), c = a.curl ?? 14; r['arm' + k] = { hand: o.P['wrist.' + k], pole: nor(add(bow('upperarm01', 'lowerarm01', 'wrist'), nor(a.pole), .01)), palm: mv(H, m.pn), fing: mv(H, m.hd), curls: a.curls || [c, c, c, c, c], scap: a.scap ?? 1, reach: a.reach || 0 }; r['leg' + k] = { ankle: o.P['foot.' + k], pole: nor(add(bow('upperleg01', 'lowerleg01', 'foot'), nor(l.pole), .01)), foot: [mv(F, m.fd), mv(F, Z)] }; } return r; };
const blend = (b, p, r, k) => { if (k <= 0) return p; if (k >= 1) return r; const A = ends(b, p), C = ends(b, r), q = { B: A.B.map((v, i) => mix(v, C.B[i], k)), pel: mix(A.pel, C.pel, k), spine: mix(A.spine, C.spine, k) }; for (const n of ['neck', 'head', 'turn']) q[n] = mix(A[n] || 0, C[n] || 0, k); for (const k2 of KS) for (const g of ['arm', 'leg']) { const x = A[g + k2], y = C[g + k2], v = {}; for (const n in y) v[n] = n === 'foot' ? y.foot.map((w, i) => nor(mix(x.foot[i], w, k))) : mix(x[n], y[n], k); q[g + k2] = v; }
  const c0 = nor([q.B[0], q.B[3], q.B[6]]), y0 = [q.B[1], q.B[4], q.B[7]], d = c0[0] * y0[0] + c0[1] * y0[1] + c0[2] * y0[2], c1 = nor(add(y0, c0, -d)), c2 = [c0[1] * c1[2] - c0[2] * c1[1], c0[2] * c1[0] - c0[0] * c1[2], c0[0] * c1[1] - c0[1] * c1[0]]; q.B = [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]]; return q; };
// the finger, wherever he is: the same hand shape as when a set is skipped
const finger = (b, q, k) => { if (k <= 0) return q; const A = pose(b, q).P['upperarm01.R'], a = ends(b, q).armR, to = { hand: add(A, b.v([-.15, -.30, .04], [-.2, -.4, .06], [-.17, -.34, .10])), pole: nor([-1, .15, -.75]), palm: nor([.12, 1, .05]), fing: nor([-.08, -.08, 1]), curls: [74, 92, 0, 92, 92], scap: .3, reach: 9 }, v = {}; for (const n in to) v[n] = mix(a[n], to[n], k); v.hand = add(v.hand, [-.06, -.14, 0], Math.sin(Math.PI * k)); for (const n of ['pole', 'palm', 'fing']) v[n] = nor(v[n]); q.armR = v; return q; };

// ---------- act one: he misses the last bar
const N = 2, MISS = (N + 1) * T, DROP = MISS + .62, HIT = DROP + .42, OUT = rung(N + 2) + .12;
export const miss = { ...base, id: 'open-miss', snap: .035, view: [0, 4, 6, [-.12, 0, 1.0]], hit: HIT, lasts: HIT + 2.0, bumps: [[HIT, OUT, 1.5, .3]], rude: HIT + .62, last: 1,
  pose(b, p) { const t = p * LONG, H = high(b), xs = [0, 1, 2, 3].map(rung), q0 = travel(b, Math.min(t, MISS - .001), H, N); let q = q0;
    if (t > MISS - .12) { // nothing there. He hangs in the air and has a look at the camera first
      const k = at(MISS - .12, MISS + .06, t), z = H - GH(b) - arm(b) * .97, air = { B: face(90 - 34 * at(MISS, MISS + .3, t), 3), spine: [2, 0, 0], neck: -4, head: 4 * at(MISS, DROP, t), turn: -50 * at(MISS + .08, MISS + .34, t) }, w = Math.sin(t * 26) * at(MISS, MISS + .1, t);
      shoulders(b, air, [OUT, 0, z]); const grab_ = Math.sin(t * 19) * .5 + .5; for (const k2 of KS) { const s = sg(k2), a = onRung(b, k2, OUT + .20 + s * .03, H); a.hand[2] -= .05; a.curls = FIST.map(c => mix(12, c, grab_)); air['arm' + k2] = a; air['leg' + k2] = dangling(b, k2, .10 + s * .42 * w, 40 + 26 * s * w); } q = blend(b, q0, air, k);
      if (t > DROP) { const f = clamp((t - DROP) / (HIT - DROP)), down = sit(b, OUT, 14), g = f * f, mid = blend(b, air, down, clamp(sm(f * 1.05), .0001, .9999)); mid.pel = [OUT, 0, mix(air.pel[2], down.pel[2], g)]; const up = Math.sin(Math.PI * at(HIT, HIT + .26, t)) * .055; if (f < 1) for (const k2 of KS) { mid['arm' + k2] = { ...mid['arm' + k2], hand: add(mid['arm' + k2].hand, Z, (1 - f) * .25 + (mid.pel[2] - mix(air.pel[2], down.pel[2], sm(f * 1.05)))) }; mid['leg' + k2] = { ...mid['leg' + k2], ankle: add(mid['leg' + k2].ankle, Z, mid.pel[2] - mix(air.pel[2], down.pel[2], sm(f * 1.05))) }; }
        q = f < 1 ? mid : down; if (f >= 1) { const thud = 1 - at(HIT, HIT + .32, t), nod = at(HIT + .3, HIT + .55, t); q.pel = add(q.pel, Z, up); q.spine = [22 + 22 * thud, 0, 0]; q.head = -8 + 22 * thud - 4 * nod; q.turn = 6 * Math.sin(t * 7) * (1 - nod); if (!miss.nice) q = finger(b, q, at(HIT + .62, HIT + .98, t)); } } }
    return ladder(q, H, xs, .74, [0, 0], -.42); } };

// ---------- act two: the bars are low, and he is walking
const STOP = 1.75, SEEN = 2.55;
export const cheat = { ...base, id: 'open-cheat', snap: .04, hit: SEEN + .1, lasts: 4.3, fit: [2.3, 2.0], view: [0, 4, 6, [0, 0, .86]],
  pose(b, p) { const t = p * LONG, H = low(b), xs = [0, 1, 2, 3, 4, 5].map(rung), go = t < STOP ? t : STOP, v = .62, x = -.62 + v * (go - .12 * at(STOP - .4, STOP, t)), st = .52, up = at(SEEN, SEEN + .16, t), look = at(STOP + .12, STOP + .42, t) * (1 - at(SEEN + .75, SEEN + 1.15, t)), innocent = at(SEEN + .7, SEEN + 1.2, t), sw = up * Math.sin((t - SEEN) * 4.6) * Math.exp(-(t - SEEN) * .5) * .5;
    const q = { B: mm(rot(Y, -sw * 12), face(90 - 16 * look - 60 * up * (1 - .1 * innocent), mix(5, 1, up))), spine: [6, 0, 0], neck: -8, head: mix(-6, 2, look) - 12 * innocent, turn: -58 * look * (1 - up) + 16 * innocent }, L = arm(b), hz = b.ah + b.legLen * .965, bob = Math.abs(Math.sin(go / st * Math.PI)) * .014 * (1 - at(STOP - .2, STOP, t)); q.pel = [x + sw * .04, 0, hz - bob];
    const S0 = pose(b, { ...DOWN, ...q }), sh = mix(S0.P['upperarm01.L'], S0.P['upperarm01.R'], .5); if (up > 0) shoulders(b, q, [x + sw * .03, 0, mix(sh[2], H - GH(b) - L * .985, up)]);
    KS.forEach((k, i) => { const s = sg(k), u = go / (st * 2) + i * .5, n = Math.floor(u), f = u - n, land = m => -.62 + v * ((m - i * .5) * st * 2 + st * .55), g = sm((f - .52) / .48), done = t >= STOP, fx = done ? x + (i ? -.10 : .10) : mix(land(n), land(n + 1), g), rest = { ankle: [mix(fx, x + (i ? -.10 : .10), at(STOP - .25, STOP + .15, t)), s * .085, b.ah + (done ? 0 : Math.sin(Math.PI * g) * .07)], pole: nor([1, s * .1, 0]), foot: [X, Z] };
      const tuck = { ankle: add(q.pel, [s * .085, .13 + i * .03, -b.legLen * .60 + i * .035]), pole: nor([s * .28, -1, .4]), foot: [nor([0, .35, -1]), nor([0, -1, -.35])] }; q['leg' + k] = { ankle: mix(rest.ankle, tuck.ankle, up), pole: nor(mix(rest.pole, tuck.pole, up)), foot: rest.foot.map((w, j) => nor(mix(w, tuck.foot[j], up))) };
      // he pats each rung as he goes by
      const j = 1 - i, h = go / (GAP / v * 2) + j * .5, hn = Math.floor(h), hf = h - hn, hg = sm((hf - .55) / .45), R0 = m => rung(Math.round((-.62 + v * ((m - j * .5) * GAP / v * 2) - X0) / GAP) + 1), a = onRung(b, k, mix(R0(hn), R0(hn + 1), hg), H); a.hand[2] -= .10 * Math.sin(Math.PI * hg); a.curls = FIST.map(c => mix(c, 25, Math.sin(Math.PI * hg))); q['arm' + k] = a; });
    return ladder(q, H, xs); } };

// ---------- act three: a perfect dismount. The bars see it differently
const LET = 1.18, LAND = 1.86, BREAK = 2.62;
export const dismount = { ...base, id: 'open-dismount', snap: .035, hit: BREAK + .34, lasts: 4.6, bumps: [[LAND, rung(3.5), .5, .12], [BREAK + .34, -.9, 1.1, .3], [BREAK + .58, .9, 1.3, .3]], fit: [2.45, 2.3],
  pose(b, p) { const t = p * LONG, H = high(b), xs = [0, 1, 2, 3, 4, 5].map(rung), px = -.52, L = arm(b) * .985, a = -46 * Math.sin(t / LET * Math.PI * 1.5) * (.55 + .45 * at(0, LET, t)) * D; let q;
    const hang = (ang, x) => { const h = { B: mm(rot(Y, -ang / D * .9), face(90, 0)), spine: [-6 * Math.cos(t / LET * Math.PI * 1.5), 0, 0], neck: -6, head: -6, turn: 0 }; shoulders(b, h, [x + Math.sin(ang) * L, 0, H - GH(b) - Math.cos(ang) * L]); for (const k of KS) { h['arm' + k] = onRung(b, k, x, H); const w = -ang * .9; h['leg' + k] = { dir: nor([Math.sin(ang * 1.35), sg(k) * .04, -Math.cos(ang * 1.35)]), pole: nor([1, 0, .2]), bend: 16 + 24 * Math.max(0, w), point: 40 }; } return h; };
    const stood = (x, crouch, yaw, arms) => { const h = { B: face(yaw, 4 + 26 * crouch), spine: [4 + 10 * crouch - 6 * arms, 0, 0], neck: -6, head: -6 - 4 * arms, turn: 0, pel: [x, .02 + .06 * crouch, b.ah + b.legLen * mix(.985, .66, crouch)] }, R = rot(Z, yaw), W = v => [R[0] * v[0] + R[1] * v[1], R[3] * v[0] + R[4] * v[1], v[2]]; for (const k of KS) { const s = sg(k), f = W([s * .11, .02, 0]); h['leg' + k] = { ankle: [x + f[0], f[1], b.ah], pole: W(nor([s * .3, -1, 0])), foot: [W(nor([s * .3, -1, 0])), Z] }; h['arm' + k] = { dir: nor(mix(W([s * .35, -.5, -.8]), W([s * .36, -.06, .95]), arms)), pole: W(nor([s * .6, .5, -.4])), bend: mix(24, 10, arms), curl: mix(20, 4, arms), scap: arms }; } return h; };
    const xl = rung(3.5); // where he lands is between two rungs, and that saves him
    if (t < LET) q = hang(a, px); else if (t < LAND) { // let go, once round in the air
      const f = (t - LET) / (LAND - LET), h = hang(-46 * Math.sin(Math.PI * 1.5) * D, px), end = stood(xl, .9, 90, 0), tuck = Math.sin(Math.PI * clamp(f * 1.02)) ** .8, z = mix(h.pel[2], end.pel[2], f) + 4 * .30 * f * (1 - f), a0 = 46 * .9; q = { B: mm(rot(Y, mix(-a0, -360 + 30, sm(f * .97)) + (f > .9 ? -30 * (f - .9) * 10 : 0)), face(90, 0)), spine: [38 * tuck, 0, 0], neck: 10 * tuck, head: 10 * tuck, turn: 0, pel: [mix(h.pel[0], xl, f), 0, z] };
      const F = v => [0, 3, 6].map(i => q.B[i] * v[0] + q.B[i + 1] * v[1] + q.B[i + 2] * v[2]); for (const k of KS) { const s = sg(k); q['leg' + k] = { dir: F(nor([s * .12, -1.0 * tuck, -1 + tuck * .9])), pole: F(nor([s * .1, -1, .6])), bend: 16 + 112 * tuck, point: 20 }; q['arm' + k] = { dir: F(nor([s * .25, mix(-.2, -.9, tuck), mix(1, -.45, sm(f * 2.6))])), pole: F(nor([s, .6, -.2])), bend: 20 + 50 * tuck, curl: 40, scap: .4 }; } }
    else { const rise = at(LAND + .12, LAND + .5, t), turn_ = at(LAND + .1, LAND + .55, t), up = at(LAND + .28, LAND + .6, t) * (1 - at(BREAK + .75, BREAK + 1.05, t)); q = stood(xl, .9 * (1 - rise), mix(90, 6, turn_), up); const hear = at(BREAK + .45, BREAK + .75, t) * (1 - at(BREAK + 1.15, BREAK + 1.4, t)); q.turn = -52 * hear; const duck = Math.sin(Math.PI * at(BREAK + .26, BREAK + .62, t)); q.pel[2] -= .035 * duck; q.head += 10 * duck; }
    // first one end comes down, then the other
    const drop = (t0, d) => { const u = clamp((t - t0) / d), k = u * u; return t > t0 + d ? 1 - .05 * Math.abs(Math.sin((t - t0 - d) * 13)) * Math.exp(-(t - t0 - d) * 6) : k; }; return ladder(q, H, xs, 1.02, [drop(BREAK, .34), drop(BREAK + .22, .36)]); } };
export const ACTS = [miss, cheat, dismount];

const SAY = { 'open-miss': [[HIT + .75, 'Who moved that bar?']], 'open-cheat': [[STOP + .2, 'Very good form so far.'], [SEEN + .25, 'Nobody saw that.']], 'open-dismount': [[LAND + .4, 'Perfect landing.'], [BREAK + .6, 'It was like that already.']] };
/** Which act is next. They take turns, and one that was seen in the last few minutes is not played again. */
export function nextAct() { try { const last_ = +localStorage.getItem('mb.opened') || 0, n = +localStorage.getItem('mb.act') || 0; localStorage.setItem('mb.opened', Date.now()); if (Date.now() - last_ < 3e5) return null; localStorage.setItem('mb.act', n + 1); return ACTS[n % ACTS.length]; } catch { return ACTS[Math.floor(Math.random() * ACTS.length)]; } }
/** Plays one act on the page's own stage. `tick` is called every frame, and says when it is over. */
export function play(S, act, box, nice) {
  const el = document.querySelector('#loading'), wake = el.querySelector('#wake'), lines = SAY[act.id]; let said = -1, hit = false, over = false; act.nice = nice;
  Object.assign(S, { move: act, load: null, still: null, duo: false, joke: null, tags: false, spin: false, turn: 0, goY: 0, goP: 0, flip: 1, speed: 1, paused: false, err: 0, errTo: 0, t: 0, box });
  el.classList.add('act'); wake.textContent = ''; const end = () => { if (over) return; over = true; el.classList.add('gone'); setTimeout(() => el.remove(), 450); }; el.onclick = end;
  return { end, get over() { return over; }, tick() { if (over) return true; if (!hit && S.t >= act.hit) { hit = true; el.classList.add('hit'); } const n = lines.findLastIndex(l => S.t >= l[0]); if (n !== said) { said = n; wake.textContent = lines[n][1]; } if (S.t >= act.lasts) end(); return over; } };
}
