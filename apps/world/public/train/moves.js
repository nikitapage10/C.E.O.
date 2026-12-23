// The seven moves. z is up, the floor is z = 0, lengths are the figure's own.
// `p` runs 0 (start) to 1 (the working end); `e` blends in the common mistake, 0 to 1.
import { lift, setHip } from './lib.js';
import { D, add, sub, mul, mix, clamp, cols, mm, rot, mv, angle, len, nor, dot } from './rig.js';
// how high the hips sit for a given knee bend
const hipZ = (m, hip, ank, kn) => { const d2 = m.lu ** 2 + m.ll ** 2 - 2 * m.lu * m.ll * Math.cos(kn * D); return ank[2] + Math.sqrt(Math.max(0, d2 - (hip[0] - ank[0]) ** 2 - (hip[1] - ank[1]) ** 2)); };
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], n = a => mul(a, -1);
const dirXZ = a => [Math.cos(a * D), 0, Math.sin(a * D)];
const PL = -2, SL = 9, GP1 = -6, GS1 = 13;
export const TN = { pl: -7, sl: 10, sy: .04, gb: -3, qy: .22, ry: .2 }; // the macaque's own // plank and side plank tilts that measure straightest
const S = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const deg = v => Math.round(v) + '°';
// joint angles read back off the posed figure
const J = (o, a) => o.P[a], knee = (o, s) => angle(J(o, 'upperleg01.' + s), J(o, 'lowerleg01.' + s), J(o, 'foot.' + s)), mid = (o, a) => mix(J(o, a + '.L'), J(o, a + '.R'), .5);
const lineOf = o => angle(mid(o, 'upperarm01'), mid(o, 'upperleg01'), mid(o, 'foot'));
const hipAng = o => angle(mid(o, 'upperarm01'), mid(o, 'upperleg01'), mid(o, 'lowerleg01'));
const SUPINE = cols(n(Y), n(Z), X), PRONE = cols(Y, Z, X), PSTAND = cols([1, 0, 0], Y, Z);

export const moves = [
{ id: 'dead-bug', fit: [2.95, 1.6], name: 'Dead bug', kind: 'Core', reps: 10, unit: 'reps, alternating', beat: [1.7, .5, 1.5, .35], alt: true, view: [16, 6, 2.95, [-.02, 0, .42]], src: 'NASM',
  why: 'Your abs hold your back still while an arm and a leg pull away from it.',
  cues: ['Press your low back into the floor and keep it there.', 'Reach one arm back as the opposite leg goes long.', 'Stop just short of the floor, then come back slowly.'],
  wrong: 'Low back lifts off the floor', fix: 'Reach less far. The rep ends where your back wants to lift.',
  work: { rectus: 1, oblique: .75, quad: .28, delt: .2 }, stress: ['erector'],
  pose(b, p, e, s) {
    const f = s === 'L' ? 'R' : 'L', q = { neck: 6, head: 4 }, reach = p * (1 + .06 * e), ar = p * e; const tilt = 3 - 31 * ar; q.B = mm(rot(Y, tilt), SUPINE); q.spine = [tilt + 1, 0, 0]; q.spineW = [.4, .32, .18, .06, .04];
    q.pin = { b: 'spine01', p: b.v([0, .118, .70], [0, .115, 1.53], [0, .07, 1.24]), at: [.42, 0, -.004 + lift(b, 'dead-bug', p)] };
    // the working leg (side s) and the opposite arm
    q['leg' + s] = { dir: dirXZ(mix(90, 168.5 + 2.5 * e, reach)), pole: mix([.2, 0, 1], Z, p), bend: mix(90, 7, p), point: mix(4, 16, p) }; q['leg' + f] = { dir: dirXZ(90), pole: X, bend: 90, point: 4 };
    const y = b.r('upperarm01.L')[0] * .96, side = k => k === 'L' ? -1 : 1;
    q['arm' + f] = { dir: nor(add(dirXZ(mix(90, 17, p)), Y, side(f) * .10 * p)), pole: add(mul(Y, side(f)), Z, -.6 * p), bend: 7, palm: nor(add(mul(Y, -side(f)), X, .1)), scap: .8 }; q['arm' + s] = { dir: Z, pole: mul(Y, side(s)), bend: 7, palm: mul(Y, -side(s)), scap: .3 }; return q; },
  tags: (o, s, e) => [['Low back', e > .5 ? 'lifting' : 'flat', add(J(o, 'spine04'), Z, -.09), 1, -1], ['Hip and knee', deg(knee(o, s === 'L' ? 'R' : 'L')), J(o, 'lowerleg01.' + (s === 'L' ? 'R' : 'L')), 0, 1]] },

{ id: 'forearm-plank', name: 'Forearm plank', kind: 'Core', hold: 40, unit: 'second hold', view: [-12, 10, 3.05, [-.62, 0, .3]], src: 'ACE',
  why: 'One stiff line from head to heels. Nothing moves, so everything works.',
  cues: ['Elbows straight under your shoulders, palms down.', 'Squeeze your thighs and glutes so your knees stay straight.', 'Keep breathing. Look at the floor just ahead of your hands.'],
  wrong: 'Hips sag, low back dips', fix: 'Tuck your hips and squeeze your glutes. If it still sags, drop to your knees.',
  work: { rectus: 1, oblique: .7, glutemax: .5, quad: .5, serratus: .55, delt: .4, erector: .25 }, stress: ['erector'],
  pose(b, p, e, s, br = 0) {
    const m = b.limb.L, up = p, sh = m.au + (b.v(.046, .115, .05)), ha = m.fl * .93 + b.v(.03, .03, .08), L = len(sub(mul(add(b.r('upperarm01.L'), b.r('upperarm01.R')), .5), mul(add(b.r('foot.L'), b.r('foot.R')), .5)));
    const pit = Math.asin((sh - ha) / L) / D, base = [-Math.cos(pit * D) * L, 0, ha], q = { neck: 2, head: 3 };
    const drop = 15 * Math.max(e, .75 * (1 - up)); q.B = mm(rot(Y, -pit - drop * .3 + (b.v(PL, GP1, TN.pl))), PRONE); q.spine = [br * .6 - drop * 1.15, 0, 0]; q.pin = { at: [0, 0, sh] };
    for (const k of ['L', 'R']) { const sd = k === 'L' ? 1 : -1, x = b.r('upperleg01.L')[0] * .8;
      const flat = nor([1, 0, -11]), an = [base[0] - .02, sd * x, base[2]]; q['leg' + k] = { ankle: an, pole: mix(n(Z), [.4, 0, -1], 1 - up), foot: [flat, [-1, 0, 0]], toeFlat: X };
      const y = b.r('upperarm01.L')[0] * sd; q['arm' + k] = { hand: [m.al * .985, y * .86, b.v(.056, .095, .05)], pole: [-.25, sd * .12, -1], palm: b.v(n(Z), [0, -sd, 0], n(Z)), fing: X, curl: -5, scap: .25, reach: 6 }; }
    return q; },
  tags: (o, s, e) => [['Body line', deg(lineOf(o)), add(mid(o, 'upperleg01'), Z, .11), 0, 1], ['Elbow', 'under shoulder', J(o, 'lowerarm01.R'), 1, -1]], plumb: 'R' },

{ id: 'side-plank', name: 'Side plank', kind: 'Core', hold: 30, unit: 'seconds a side', view: [0, 9, 3.05, [-.62, 0, .5]], src: 'NASM',
  why: 'The muscles down your side hold you up, without any bending or twisting.',
  cues: ['Elbow straight under your shoulder.', 'Lift your hips until you make one straight line.', 'Stack your shoulders. Don’t roll forward or back.'],
  wrong: 'Hips drop toward the floor', fix: 'Push the floor away and lift from your side. Put your top foot in front if you wobble.',
  work: { obliqueL: 1, obliqueR: .3, glutemedL: .85, deltL: .5, rectus: .5, serratus: .4, latL: .4, erector: .3 }, stress: ['deltL', 'trap'],
  pose(b, p, e) {
    const m = b.limb.L, sh = m.au + (b.v(.05, .09, .05)), x = b.r('upperarm01.L')[0], w = b.r('upperleg01.L')[0], dz = b.r('upperarm01.L')[2] - b.r('foot.L')[2], anx = .055; // body: left side down, chest to the camera
    const base = cols(n(Z), Y, X), low = 10 * Math.max(1 - p, e); const pit = Math.asin((sh - anx - (x - w * .0) * .55) / dz) / D + (b.v(SL, GS1, TN.sl));
    const q = { B: mm(rot(Y, -pit - low * .9), base), spine: [0, -low * 1.75, 0], neck: 0, head: 0, pin: { b: 'spine01', p: b.r('upperarm01.L'), at: [0, 0, sh] } };
    const fx = -Math.cos(pit * D) * dz, fd = nor([-.12, -1, 0]);
    q.legL = { ankle: [fx, b.v(.02, .11, TN.sy), anx], pole: n(Y), foot: [fd, [.99, -.1, .06]] }; q.legR = { ankle: [fx + .012, b.v(-.005, .085, TN.sy - .025), anx + .098], pole: n(Y), foot: [fd, [.99, -.1, .12]] };
    q.armL = { hand: [.03, -m.al * .985, b.v(.066, .10, .055)], pole: [0, .22, -1], palm: n(Z), fing: nor([.05, -1, 0]), curl: -5, scap: .1 };
    q.armR = { dir: mix([-.12, .05, 1], [-.05, .02, 1], p), pole: [-1, .2, 0], bend: 6, palm: n(Y), scap: .5 }; return q; },
  tags: (o, s, e) => [['Body line', deg(lineOf(o)), add(J(o, 'upperleg01.R'), Z, .1), -1, 1], ['Elbow', 'under shoulder', J(o, 'lowerarm01.L'), -1, -1]], plumb: 'L' },

{ id: 'bird-dog', name: 'Bird dog', kind: 'Core', reps: 8, unit: 'reps, alternating', beat: [1.7, 1.1, 1.5, .4], alt: true, view: [-20, 10, 3.0, [-.38, 0, .5]], src: 'ACE',
  why: 'Your back stays level while an arm and a leg reach away from each other.',
  cues: ['Hands under shoulders, knees under hips.', 'Reach until your arm and leg are level with the floor, no higher.', 'Keep both hips facing the floor.'],
  wrong: 'Leg too high, back arches, hip opens', fix: 'Lower the leg. Think long, not high.',
  work: { erector: .9, glutemax: .85, ham: .5, rectus: .55, oblique: .6, delt: .4, trap: .3 }, stress: ['erector'],
  pose(b, p, e, s) {
    const f = s === 'L' ? 'R' : 'L', m = b.limb.L, sg = k => k === 'L' ? 1 : -1, arm = m.au + m.al, shz = b.v(arm * .985 + .07, arm * .95 + .12, arm * .985 + .05), hipz = m.lu + .062, dl = b.r('upperarm01.L')[2] - b.r('upperleg01.L')[2];
    const ar = p * e, pit = Math.asin((shz - hipz) / dl) / D, hx = -Math.cos(pit * D) * dl; const q = { neck: 1, head: 2 };
    q.B = mm(rot(X, sg(s) * 15 * ar), mm(rot(Y, -pit + 15 * ar), PRONE)); q.spine = [-30 * ar, 0, -sg(s) * 9 * ar]; const w = b.r('upperleg01.L')[0]; q.pin = { b: 'root', p: b.r('upperleg01.' + f), at: [hx, sg(f) * w, hipz + .01] }; const y = b.r('upperarm01.L')[0], down = { ankle: [hx - m.ll * .998, sg(f) * w, .052], pole: [.6, 0, -1], foot: [nor([-1, 0, -.12]), nor([.12, 0, -1])], toe: 0 };
    q['leg' + f] = down; const a0 = dirXZ(-90), kn = mix(90, 3, S(0, .85, p)) + b.v(0, 34, 40) * Math.sin(Math.PI * p);
    q['leg' + s] = { dir: dirXZ(mix(-90, -179 - 24 * e, S(0, 1, p))), pole: mix([1, 0, -.001], [.0, sg(s) * .5 * ar, -1], S(.0, .6, p)), bend: kn, point: mix(58, 14, p) };
    const hz = b.v(.07, .12, .055), hand = [0.0, sg(s) * y, hz], fl = { palm: n(Z), fing: X }; q['arm' + s] = { hand, pole: [-1, sg(s) * .5, 0], ...fl, curl: -5, scap: .2, reach: 5 };
    const go = S(0, 1, p), dn = [0, 0, -1], L = arm * .985; q.after = o => { const A = o.P['upperarm01.' + f], far = add(A, nor([1, sg(f) * .04, -.02 + .12 * e]), L), h = add(mix([0, sg(f) * y, hz], far, go), [.10, sg(f) * .02, -.05], Math.sin(Math.PI * go) * (go < .5 ? go * .8 : .4)); h[2] = Math.max(h[2], hz + .10 * Math.sin(Math.PI * Math.min(1, go * 1.1)));
      q['arm' + f] = { hand: h, pole: nor(mix([-1, sg(f) * .5, 0], [0, sg(f), -.4], go)), palm: nor(mix(fl.palm, [0, -sg(f), -.15], S(.1, .9, p))), fing: nor(mix(X, nor(sub(h, A)), S(.05, .6, p))), curl: mix(-5, 12, go), scap: .85 * go + .2 * (1 - go), reach: 5 }; }; q['arm' + f] = { dir: dn, pole: [-1, 0, 0] }; return q; },
  tags: (o, s, e) => [['Back', e > .5 ? 'arching' : 'level', add(J(o, 'spine03'), Z, .1), 0, 1], ['Leg', e > .5 ? 'too high' : Math.abs(J(o, 'foot.' + s)[2] - J(o, 'upperleg01.' + s)[2]) < .09 ? 'level with hip' : 'reaching', J(o, 'foot.' + s), 0, 1]] },

{ id: 'glute-bridge', name: 'Glute bridge', kind: 'Core', reps: 12, unit: 'reps', beat: [1.2, .9, 1.7, .35], view: [16, 9, 2.85, [-.02, 0, .32]], src: 'ACE',
  why: 'Your glutes lift you. Your abs stop your low back doing it for them.',
  cues: ['Feet flat, hip width apart.', 'Press through your heels and squeeze your glutes.', 'Stop when knees, hips and shoulders make one line.'],
  wrong: 'Hips pushed too high, back arches', fix: 'Stop at the straight line and keep your ribs down.',
  work: { glutemax: 1, ham: .65, rectus: .35, erector: .3, quad: .2 }, stress: ['erector'],
  pose(b, p, e) {
    const m = b.limb.L, GP = b.v(m.lu > .49 ? -2 : -7, -3, TN.gb), pe = p * e, q = {}, pel = mix(-2, 33, p) + GP * p - 6 * pe, th = mix(-1, 28, p) + GP * p + 12 * pe; q.B = mm(rot(Y, pel), SUPINE); q.spine = [pel - th, 0, 0]; q.spineW = [.34, .28, .18, .12, .08]; q.neck = th * .62 + 5; q.head = th * .3 + 3;
    q.pin = { b: 'spine01', p: b.v([0, .118 - .02 * p, mix(.70, .775, p)], [0, .115 - .02 * p, mix(1.53, 1.60, p)], [0, .07 - .02 * p, mix(1.24, 1.31, p)]), at: [mix(.42, .47, p), 0, mix(-.004, -.022, p) + lift(b, 'glute-bridge', p)] };
    for (const k of ['L', 'R']) { const sd = k === 'L' ? -1 : 1, x = b.r('upperleg01.L')[0]; q['leg' + k] = { ankle: [-(b.v(1.22, 1.34, 1.2)) * m.lu, sd * x, b.ah], pole: [-.35, sd * .02, 1], foot: [[-1, sd * .1, 0], Z] };
      q['arm' + k] = { hand: b.v([-.09, sd * .33, .062], [-.12, sd * .47, .10], [-.0, sd * .28, .055]), pole: [.1, sd * .9, -.3], palm: n(Z), fing: [-1, sd * .1, 0], curl: -4, scap: 0 }; }
    return q; },
  tags: (o, s, e) => [['Shoulder to knee', deg(hipAng(o)), add(J(o, 'upperleg01.R'), Z, .1), 0, 1], ['Knee', deg(knee(o, 'R')), J(o, 'lowerleg01.R'), -1, 1]] },

{ id: 'goblet-squat', name: 'Goblet squat', kind: 'Strength', reps: 10, unit: 'reps', beat: [1.9, .35, 1.3, .4], view: [-38, 6, 4.5, [0, .02, .88]], src: 'ACE', bell: 'goblet',
  why: 'The weight in front lets you sit deep with your chest up.',
  cues: ['Hold the dumbbell against your chest, elbows in.', 'Sit down until your hips are below your knees.', 'Whole foot on the floor. Knees follow your toes.'],
  wrong: 'Heels lift, back rounds, knees cave in', fix: 'Go only as deep as your heels allow, and push your knees out.',
  work: { quad: 1, glutemax: .85, adductor: .5, erector: .45, rectus: .4, ham: .3, delt: .25, biceps: .3 }, stress: ['erector'],
  pose(b, p, e) {
    const m = b.limb.L, w = b.v(.215, .265, .205), out = b.v(17, 24, 20), ez = p * e;
    const lean = mix(2, 37, S(0, 1, p)) + 9 * ez, q = { spine: [mix(0, -3, p) + 26 * ez, 0, 0], neck: mix(0, -12, p) - 6 * ez, head: mix(0, -9, p) - 6 * ez }; q.B = rot(X, lean);
    const py = mix(.03, b.v(.245, .29, TN.qy), S(0, 1, p)) - .05 * ez, hx = b.r('upperleg01.L')[0]; const hz = hipZ(m, [hx, py], [w, .035, b.ah + .06 * ez], mix(172, b.v(51, 51, 56), p) + 6 * ez); if (b.kind === 'macaque') setHip(b, q, py, hz); else q.pel = [0, py, hz];
    const an = .035;
    for (const k of ['L', 'R']) { const sd = k === 'L' ? 1 : -1, f = [sd * Math.sin(out * D), -Math.cos(out * D), 0], hl = 20 * ez, ff = mv(rot([-f[1], f[0], 0], hl), f), fu = mv(rot([-f[1], f[0], 0], hl), Z);
      q['leg' + k] = { pole: add(mix([sd * .34, -1, 0], [sd * .52, -1, 0], p), [-sd * .75, 0, 0], ez), foot: [ff, fu], toeAt: add([sd * w, an, b.ah], [f[0] * m.fl * .85, f[1] * m.fl * .85, b.r('toe.L')[2] - b.r('foot.L')[2]]), toeFlat: f }; }
    q.goblet = true; const T = mm(q.B, rot(X, q.spine[0] * .9));
    q.after = o => { const c = add(o.P.spine01, mv(o.R.spine01, b.v([0, -.306, -.035], [0, -.40, -.06], [0, -.235, -.05]))), up = nor(mix(mv(o.R.spine01, Z), Z, .75)); q.bell = { at: c, up };
      for (const k of ['L', 'R']) { const sd = k === 'L' ? 1 : -1; q['arm' + k] = { hand: add(add(c, up, -.012), [sd * .078, .03, 0]), pole: [sd * .28, -.05, -1], palm: nor(add(mul(up, .75), [-sd * .7, -.15, 0])), fing: nor(add(mul(up, .62), [-sd * .25, -.75, 0])), curl: 9, scap: 0 }; } };
    q.armL = { dir: [0, 0, -1], pole: Y }; q.armR = { dir: [0, 0, -1], pole: Y }; return q; },
  tags: (o, s, e) => [['Hips', J(o, 'upperleg01.R')[2] < J(o, 'lowerleg01.R')[2] - .005 ? 'below knees' : 'above knees', J(o, 'upperleg01.R'), -1, 0], ['Heels', e > .5 ? 'lifting' : 'down', add(J(o, 'foot.R'), Z, -.05), -1, 0], ['Knee', deg(knee(o, 'L')), J(o, 'lowerleg01.L'), 1, 1]] },

{ id: 'romanian-deadlift', name: 'Romanian deadlift', kind: 'Strength', reps: 10, unit: 'reps', beat: [2.1, .35, 1.4, .4], view: [-68, 6, 4.5, [0, .02, .88]], src: 'ACE', bell: 'pair',
  why: 'Your hips do the travelling. Your hamstrings feel the stretch.',
  cues: ['Soft knees, flat back.', 'Push your hips back as the weights slide down your legs.', 'Go until you feel the pull, then drive your heels down.'],
  wrong: 'Back rounds to reach lower', fix: 'Stop where your back stays flat, even if that is only knee height.',
  work: { ham: 1, glutemax: .9, erector: .7, lat: .4, forearm: .4, trap: .3, rhomboid: .3 }, stress: ['erector'],
  pose(b, p, e) {
    const m = b.limb.L, w = b.v(.125, .19, .15), ez = p * e, q = { spine: [mix(0, -3, p) + 62 * ez, 0, 0], neck: mix(0, -10, p) + 12 * ez, head: mix(0, -8, p) }; q.B = rot(X, mix(1, b.v(72, 64, 68), p) - 16 * ez); const py = mix(.02, b.v(.235, .31, TN.ry), p) - .05 * ez; const hz = hipZ(m, [b.r('upperleg01.L')[0], py], [w, .02, b.ah], mix(172, 154, p)); if (b.kind === 'macaque') setHip(b, q, py, hz); else q.pel = [0, py, hz];
    for (const k of ['L', 'R']) { const sd = k === 'L' ? 1 : -1; q['leg' + k] = { ankle: [sd * w, .02, b.ah], pole: [sd * .1, -1, 0], foot: [[sd * .1, -1, 0], Z] }; }
    q.armL = { dir: [0, 0, -1], pole: Y }; q.armR = { dir: [0, 0, -1], pole: Y };
    q.after = o => { q.bell = { pair: [] }; for (const k of ['L', 'R']) { const sd = k === 'L' ? 1 : -1, sh = o.P['upperarm01.' + k], L = m.au + m.al; const lo = [sd * (b.v(.20, .33, .205)), mix(-.125, Math.min(-.135, sh[1] + .06), p), 0], dy = lo[1] - sh[1], dx = lo[0] - sh[0]; lo[2] = sh[2] - Math.sqrt((L * .992) ** 2 - dx * dx - dy * dy); q['arm' + k] = { hand: lo, pole: [sd * .5, 1, 0], palm: [0, 1, 0], fing: [0, -.06, -1], curl: 66, scap: 0 }; q.bell.pair.push({ hand: k }); } }; return q; },
  tags: (o, s, e) => [['Back', e > .5 ? 'rounding' : 'flat', add(J(o, 'spine02'), Y, .09), -1, 1], ['Knee', deg(knee(o, 'R')), J(o, 'lowerleg01.R'), -1, 0]] },
];
