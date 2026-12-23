// What they get up to while you rest. Short, and over before the next set starts.
// Which one comes up is worked out from where the workout is, so two phones show the same one without asking.
import { mix, nor, add, pose } from './rig.js';
import { S5, FIST, joke, places } from './extra.js';
// all of him in view, clear of the clock
const whole = { view: [-10, 3, 4.5, [.06, -.05, .90]], fit: [1.45, 1.95] };
const KS = ['L', 'R'], sg = k => k === 'L' ? 1 : -1, ape = b => b.kind === 'macaque';
const reach = (from, to, k, o) => ({ hand: add(mix(from.hand, to, k), [0, -.10, 0], Math.sin(Math.PI * k) * .7), pole: nor(mix(from.pole, o.pole, k)), scap: .3, reach: 9, palm: nor(mix(from.palm, o.palm, k)), fing: nor(mix(from.fing, o.fing, Math.max(.02, k))), curls: o.curls.map(c => mix(18, c, k)) });
const rest = (b, B, k) => ({ pole: B.q['arm' + k].pole, palm: B.q['arm' + k].palm || [-sg(k), .1, 0], fing: B.q['arm' + k].fing || [0, 0, -1], hand: B.hand(k) });

// both arms up, and he is very pleased with the left one
export const flex = { ...joke, id: 'flex', name: 'Rest', lasts: 4.4, ...whole,
  pose(b, p) { const t = p * 9, B = places(b), { q } = B, k = S5(0, .7, t) * (1 - S5(3.8, 4.4, t)), look = S5(1.0, 1.4, t) * (1 - S5(2.1, 2.4, t)), other = S5(2.2, 2.6, t) * (1 - S5(3.5, 3.9, t)), pump = Math.max(0, Math.sin((t - 1) * 5.2)) * k;
    for (const n of KS) { const s = sg(n), big = n === 'L' ? look : other; q['arm' + n] = reach(rest(b, B, n), add(B.sh(n), ape(b) ? [s * (.17 - .035 * pump * big), -.07, .25 + .02 * pump * big] : [s * (.15 - .03 * pump * big), -.05, .22]), k, { pole: [s * 1, .25, -.35], palm: [-s, .1, -.2], fing: [-s * .35, .05, 1], curls: FIST.map((c, i) => i === 2 ? 92 : c) }); }
    q.turn = 34 * look - 34 * other; q.head += 8 * (look + other); q.spine = [q.spine[0] - 7 * k, q.spine[1] + 4 * look - 4 * other, q.spine[2] + 7 * look - 7 * other]; return q; } };

// taps his wrist, then looks at you
export const watch = { ...joke, id: 'watch', name: 'Rest', lasts: 3.8, ...whole,
  pose(b, p) { const t = p * 9, B = places(b), { q } = B, k = S5(0, .6, t) * (1 - S5(3.2, 3.8, t)), look = S5(.5, .9, t) * (1 - S5(2.2, 2.5, t)), tap = Math.max(0, Math.sin((t - 1) * 8.5)) * S5(.95, 1.05, t) * (1 - S5(2.9, 3.0, t)), c = ape(b), A = B.sh('L'), at = add(A, c ? [-.05, -.38, -.20] : [-.09, -.32, -.18]);
    q.armL = reach(rest(b, B, 'L'), at, k, { pole: [1, .1, -.5], palm: [0, .35, -1], fing: [-1, -.12, .05], curls: [40, 60, 62, 64, 66] });
    q.armR = reach(rest(b, B, 'R'), add(at, c ? [-.045, -.045, .125 + .035 * tap] : [-.03, -.04, .105 + .03 * tap]), k, { pole: [-.35, .1, -1], palm: [.25, .5, -1], fing: [.75, .1, -.5], curls: [40, 4, 92, 92, 92] });
    q.head += 17 * look - 5 * (k - look); q.turn = 14 * look - 3 * (k - look); q.spine = [q.spine[0] + 4 * look, q.spine[1], q.spine[2] + 3 * look]; return q; } };

// the slowest applause in the building
export const clap = { ...joke, id: 'clap', name: 'Rest', lasts: 4.2, ...whole,
  pose(b, p) { const t = p * 9, B = places(b), { q } = B, k = S5(0, .7, t) * (1 - S5(3.6, 4.2, t)), u = Math.max(0, Math.min(2.7, t - .75)) / .9, f = u % 1, open = t < .75 ? 1 : f < .16 ? 1 - f / .16 : f < .34 ? 0 : S5(.34, .95, f), c = ape(b), M = mix(B.sh('L'), B.sh('R'), .5);
    for (const n of KS) { const s = sg(n); q['arm' + n] = reach(rest(b, B, n), add(M, [s * (.026 + .17 * open), c ? -.35 : -.30, (c ? -.24 : -.22) + s * .012]), k, { pole: [s, .2, -.55], palm: [-s, s * -.15, .05], fing: [-s * .1, -.62, .75], curls: [10, 10, 10, 12, 14] }); }
    q.head += 3 * k; q.turn = Math.sin(t * 1.6) * 7 * k; q.spine = [q.spine[0] - 2 * k, q.spine[1] + 3 * k, q.spine[2]]; return q; } };

// this much
export const tiny = { ...joke, id: 'tiny', name: 'Rest', lasts: 4.4, ...whole, wink: t => S5(2.0, 2.15, t) * (1 - S5(2.7, 2.9, t)),
  pose(b, p) { const t = p * 9, B = places(b), { q, o } = B, k = S5(.5, 1.1, t) * (1 - S5(3.8, 4.4, t)), hip = S5(.2, .8, t) * (1 - S5(3.8, 4.4, t)), c = ape(b), squeeze = Math.sin(t * 5) * .5 + .5;
    q.armR = reach(rest(b, B, 'R'), add(B.sh('R'), c ? [-.17, -.36, -.03] : [-.15, -.31, -.05]), k, { pole: [-1, .2, -.7], palm: [.2, -1, .1], fing: [.15, .1, 1], curls: [6 + 14 * squeeze, 14 + 16 * squeeze, 96, 96, 96] });
    q.armL = reach(rest(b, B, 'L'), add(o.P['upperleg01.L'], c ? [.115, -.02, .10] : [.10, -.01, .12]), hip, { pole: [1, .55, .1], palm: [-1, .2, -.2], fing: [-.25, -.7, -.7], curls: [20, 34, 38, 40, 42] });
    q.turn = -9 * k; q.head += 6 * k; q.spine = [q.spine[0], q.spine[1] + 6 * k, q.spine[2] - 5 * k]; return q; } };

const ACTS = [
  { bongo: flex, bonga: tiny, say: 'Yes. Look at it.', both: 'She’s not impressed.' },
  { bongo: clap, bonga: clap, say: 'A whole set. Wow.', both: 'A whole set. Wow.' },
  { bongo: watch, bonga: watch, say: 'Any day now.', both: 'They have places to be.' }];
export const GAGS = { flex, watch, clap, tiny };
/** What is on this many seconds before the rest ends: every third rest that is long enough, starting with the first. */
export function gagAt(steps, i, left) {
  const long = steps[i - 1]?.rest || 0; if (long < 25 || steps[i - 1].warm) return null;
  let n = 0; for (let k = 1; k < i; k++) if (steps[k - 1].rest >= 25 && !steps[k - 1].warm) n++;
  if (n % 3) return null;
  const a = ACTS[(n / 3) % ACTS.length], t = long * .72 - left; return t >= 0 && t < Math.max(a.bongo.lasts, a.bonga.lasts) ? { ...a, i, t } : null;
}
