// The three published four-week plans, as printed, and the day builder.
import { moves } from './more.js';
import { can, warm } from './gym.js';
import { keep, boot, alone, guest } from './store.js';
import { iso, parse, dayDate, dayOn, resume, settle } from './calendar.js';
export const by = id => moves.find(m => m.id === id);
const A = 'https://www.acefitness.org/resources/';
const MWF = [1, 3, 5], ACE = 'the American Council on Exercise';
/** `on` is the days it falls on, by week. `name` is the goal he picks it by. `plan` lays out a day, for the ones that aren't circuits. */
export const PROGRAMS = {
  strength: { name: 'Get stronger', days: 3, on: () => MWF, who: 'Pete McCall', pub: ACE, what: '4-Week Progression Workout', when: 'December 2016', url: A + 'pros/expert-articles/6185/4-week-progression-workout/', hero: 'deadlift', kit: 'Barbell, kettlebells, chin-ups',
    lead: 'Five big lifts as one circuit. Each week has more sets and fewer, heavier reps.', note: 'If you beat the reps, add weight. Get help on chin-ups if you need it: the assisted machine, for 6 to 8 hard ones.' },
  muscle: { name: 'Build muscle', days: 3, on: () => MWF, turns: ['Day 1', 'Day 2', 'Day 3'], who: 'M. Thomas and S. Burns', pub: 'the International Journal of Exercise Science', what: 'High Frequency Strength Training', when: '2016', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4836564/', hero: 'bench-press', kit: 'Machines, dumbbells, bench',
    lead: 'Every muscle, three days a week, with a different exercise each day. 3 sets of 8 to 12.', note: 'From a study of trained lifters, who did it for 8 weeks. When you get 12 reps on every set, go up by the smallest weight. Swapped for what’s in your gym: Smith squat for the hack squat, dumbbell press for the incline machine, superman for the back extension.',
    plan: (w, t) => [['bench-press', 'lat-pulldown', 'leg-press', 'calf-raise', 'shoulder-press', 'dumbbell-curl', 'triceps-pushdown', 'leg-curl'], ['machine-press', 'lat-pulldown', 'lunge', 'calf-raise', 'lateral-raise', 'dumbbell-curl', 'triceps-pushdown', 'leg-curl'], ['chest-press', 'machine-row', 'smith-squat', 'calf-raise', 'lateral-raise', 'preacher-curl', 'triceps-extension', 'superman']][t % 3].map(i => sets(i, 3, i === 'superman' ? 10 : 8, 12, 60)) },
  machines: { name: 'Machines only', days: 2, on: () => [1, 5], turns: ['Workout A', 'Workout B'], who: 'Daniel Richter', pub: 'StrengthLog', what: 'Beginner Machine Program', when: '2022', url: 'https://www.strengthlog.com/beginner-machine-program/', hero: 'leg-press', kit: 'Machines',
    lead: 'Two workouts that take turns, twice a week. Sit down, push, done.', note: 'When you finish every set, add 5 pounds next time. Swapped because your gym list doesn’t have the machine: reverse crunch for the ab machine, superman for the back extension.',
    plan: (w, t) => (t % 2 ? [['leg-press', 3], ['leg-curl', 2], ['machine-shoulder-press', 3], ['lat-pulldown', 3], ['superman', 3]] : [['leg-press', 3], ['leg-extension', 2], ['machine-press', 3], ['machine-row', 3], ['reverse-crunch', 3]]).map(([i, n]) => sets(i, n, 10, 0, 90)) },
  core: { name: 'Stronger core', days: 3, on: () => MWF, who: 'Kelley Vargo', pub: ACE, what: '4-Week Core Workout Challenge', when: 'February 2017', url: A + 'everyone/blog/6280/4-week-core-workout-challenge/', hero: 'plank-hip-raise', kit: 'No equipment',
    lead: 'Two circuits, three rounds each, three days a week. One plank every day that grows by 10 seconds.', note: 'If your back starts to arch, ACE says to drop to your knees. You can also add 5 seconds a day instead of 10.' },
  overall: { name: 'Whole body', days: 3, on: () => MWF, turns: ['Routine 1', 'Routine 2'], who: 'Jen Kates', pub: ACE, what: 'Two Free-Weight Routines', when: 'June 2020', url: A + 'everyone/blog/7600/two-free-weight-routines-for-2020/', hero: 'squat-press', kit: 'Dumbbells and a bench',
    lead: 'Two dumbbell routines that take turns. Each week you stop a little closer to your limit.', note: 'Pick a weight you could lift a few more times. In week 1 stop with 4 reps left, by week 4 with 1 left.' },
  first: { name: 'Ease back in', days: 2, on: w => w < 3 ? [1, 5] : MWF, who: 'Riana Rohmann', pub: ACE, what: 'Strength Training Workout for Beginners', when: '2014', url: A + 'pros/expert-articles/5047/strength-training-workout-for-beginners/', hero: 'goblet-squat', kit: 'Dumbbells and a bench',
    lead: 'Six moves, one for each big muscle group. Twice a week, then three times from week 3.', note: 'Start light. If a set feels steady, go heavier on the next one. Two moves are swapped, because your list has no big exercise ball: a goblet squat and a reverse crunch.',
    plan: () => ['incline-row', 'shoulder-press', 'goblet-squat', 'chest-press', 'reverse-crunch', 'lunge'].map(i => sets(i, 3, 10, i === 'lunge' ? 0 : 15, 30)) },
};
/** The core days from the Gym page he had before, with the same sets and reps. He can change those here. */
const OLD = [[/dead ?bug/, 'dead-bug'], [/pallof/, 'pallof-press'], [/knee raise|leg raise/, 'hanging-knee-raise'], [/side plank/, 'side-plank'], [/wheel|roll ?out/, 'ab-wheel'], [/chop/, 'cable-woodchop'], [/bird ?dog/, 'bird-dog'], [/plank/, 'forearm-plank'], [/crunch/, 'reverse-crunch'], [/bridge/, 'glute-bridge'], [/superman/, 'superman']];
const nameOf = t => { const l = t.toLowerCase(); return OLD.find(o => o[0].test(l))?.[1] || moves.find(m => !m.hide && l.replace(/s$/, '') === m.name.toLowerCase())?.id; };
export let mine = keep.get('mine', null) || boot?.gym?.plan && { rest: Math.round((boot.gym.plan.rest[0] + boot.gym.plan.rest[1]) / 2), days: boot.gym.plan.sessions.map(s => ({ n: s.name, l: s.exercises.map(e => ({ id: nameOf(e.name), s: e.sets, ...(e.reps ? { r: e.reps } : { t: e.seconds }) })).filter(e => e.id) })).filter(d => d.l.length) };
export const setMine = m => { mine = m; keep.set('mine', m); };
if (mine?.days?.length) PROGRAMS.mine = { name: 'My core days', days: mine.days.length, on: () => mine.days.length > 2 ? MWF : [1, 5], turns: mine.days.map(d => d.n), own: true, hero: 'dead-bug', kit: 'Mat, cable machine',
  lead: 'Your own plan from the old Gym page. Change the sets and reps right here.', note: 'Each week, add a rep or five seconds where the last set felt easy.',
  plan: (w, t) => { const d = mine.days[t % mine.days.length]; return d.l.map(e => { const m = by(e.id), side = m.sided || e.id === 'side-plank'; return { name: m.name, solo: true, rounds: e.s, after: mine.rest, list: [row(e.id, e.t ? { secs: e.t, txt: e.t + ' sec' + (side ? ' a side' : '') } : { reps: e.r, txt: e.r + ' reps' + (side || m.alt ? ' a side' : '') }, mine.rest, side ? { sides: 1 } : {})] }; }); } };
const row = (id, dose, rest, x = {}) => ({ id, dose, rest, ...x });
const per = m => (/(an arm|a side|a leg)/.exec(m.unit || '') || [''])[0];
// straight sets of one move
function sets(id, n, a, b, rest) { const m = by(id), u = per(m) ? ' ' + per(m) : ''; return { name: m.name, solo: true, rounds: n, after: rest, list: [row(id, { reps: a, txt: b ? `${a} to ${b}${u}` : `${a} reps${u}`, ...(b && { hi: b }) }, rest)] }; }
// what one day looks like: blocks of moves, exactly as the plan prints them
export function dayOf(prog, week, turn = 0, day = 1) {
  const w = Math.min(3, Math.max(0, week - 1));
  const P = PROGRAMS[prog]; if (P.plan) return P.plan(w, turn, day);
  if (prog === 'core') { const s = [20, 25, 30, 35][w], d = { secs: s, txt: s + ' sec' };
    return [{ name: 'Daily plank', rounds: 1, list: [row('forearm-plank', { secs: day * 10, txt: day * 10 + ' sec' }, 30)] }, { name: 'Circuit 1', rounds: 3, list: ['forearm-plank', 'rainbow-plank', 'plank-hip-raise'].map(i => row(i, d, 10)) }, { name: 'Circuit 2', rounds: 3, list: [row('side-plank', d, 10, { side: 'L' }), row('side-plank', d, 10, { side: 'R' }), row('superman', d, 10)] }]; }
  if (prog === 'strength') { const tg = [4, 4, 5, 5][w], rd = [8, 6, 5, 5][w], sw = [25, 25, 30, 30][w], n = [3, 4, 4, 5][w];
    return [{ name: 'One circuit', rounds: n, after: 150, list: [row('get-up', { reps: tg, txt: tg + ' a side' }, 90, { sides: 1 }), row('barbell-rdl', { reps: rd, txt: rd + ' reps' }, 60), row('chin-up', { reps: 6, txt: 'to your limit' }, 60), row('deadlift', { reps: rd, txt: rd + ' reps' }, 60), row('kettlebell-swing', { secs: sw, txt: sw + ' sec' }, 60)] }]; }
  const r = (a, b, u = '') => ({ reps: a, txt: `${a} to ${b}${u}`, hi: b });
  return turn % 2 === 0 ? [{ name: 'Routine 1', cap: 20, rounds: 2, after: 45, list: [row('front-squat', r(10, 20), 0), row('diagonal-raise', r(5, 20, ' an arm'), 0), row('dumbbell-swing', r(10, 20), 0), row('lateral-lunge', r(5, 20, ' a side'), 0), row('squat-press', r(5, 20), 0), row('reverse-crunch', r(10, 20), 0), row('elevated-bridge', r(10, 20), 0)] }]
    : [{ name: 'Block A', cap: 8, rounds: 2, after: 120, list: [row('single-leg-rdl', r(8, 20, ' a leg'), 0), row('front-raise', r(8, 20, ' an arm'), 0), row('chest-press', r(8, 20, ' a side'), 0)] }, { name: 'Block B', cap: 8, rounds: 2, list: [row('renegade-row', r(5, 20, ' an arm'), 0), row('lateral-raise', r(8, 20), 0), row('seated-press', r(8, 20, ' an arm'), 0)] }];
}

// ---------- "I want a shoulder day": covers every side of the body part, and differs from the last one
const POOL = {
  shoulders: { name: 'Shoulder day', parts: { rear: 'Back', side: 'Side', front: 'Front' }, order: ['rear', 'side', 'front', 'any', 'any'], src: 'ACE and University of Wisconsin, La Crosse shoulder study', url: A + 'pros/expert-articles/9074/smart-shoulder-solutions-an-evidence-based-approach-to-training-the-deltoids/', why: 'Starts with the back of the shoulder, the part most workouts miss.',
    list: { 'rear-raise': { rear: 1 }, 'rear-fly': { rear: 1 }, 'machine-shoulder-press': { front: 1 }, 'incline-row': { rear: .8, side: .8 }, 'lateral-raise': { side: 1 }, 'bent-arm-raise': { side: 1 }, 'diagonal-raise': { front: .5, side: .6 }, 'shoulder-press': { front: 1 }, 'seated-press': { front: 1 }, 'front-raise': { front: .8 }, 'push-up': { front: .4 }, 'renegade-row': { rear: .4 }, 'squat-press': { front: .7 } } },
  back: { name: 'Back day', parts: { lats: 'Lats', upper: 'Upper', low: 'Lower' }, order: ['lats', 'upper', 'low', 'any', 'any'], src: 'ACE exercise library', url: A + 'everyone/exercise-library/', why: 'One pull for each part of your back, then two more.',
    list: { 'chin-up': { lats: 1 }, 'lat-pulldown': { lats: 1 }, 'machine-row': { upper: 1, lats: .5 }, 'trx-row': { upper: .9, lats: .4 }, 'rear-fly': { upper: .7 }, 'renegade-row': { lats: .8, upper: .3 }, 'incline-row': { upper: 1, lats: .4 }, 'rear-raise': { upper: .8 }, superman: { low: 1 }, 'barbell-rdl': { low: .7 }, deadlift: { low: .8, lats: .3 }, 'romanian-deadlift': { low: .7 }, 'bird-dog': { low: .6 } } },
  chest: { name: 'Chest and arms', parts: { chest: 'Chest', biceps: 'Biceps', triceps: 'Triceps' }, order: ['chest', 'chest', 'biceps', 'triceps', 'any'], src: 'ACE exercise library and Western University', url: A + 'everyone/exercise-library/', why: 'Chest first, while your arms are fresh. Then one curl and one pushdown.',
    list: { 'bench-press': { chest: 1, triceps: .5 }, 'machine-press': { chest: 1, triceps: .4 }, 'chest-press': { chest: 1, triceps: .4 }, 'push-up': { chest: .8, triceps: .5 }, 'pec-fly': { chest: 1 }, 'preacher-curl': { biceps: 1 }, 'chin-up': { biceps: .7 }, 'trx-row': { biceps: .7 }, 'triceps-pushdown': { triceps: 1 }, 'triceps-extension': { triceps: 1 }, 'dumbbell-curl': { biceps: 1 }, 'seated-press': { triceps: .5 }, 'shoulder-press': { triceps: .5 } } },
  legs: { name: 'Leg day', parts: { front: 'Front', back: 'Back', glutes: 'Glutes' }, order: ['front', 'back', 'glutes', 'any', 'any'], src: 'ACE exercise library', url: A + 'everyone/exercise-library/', why: 'Front, back and glutes each get a turn, the heaviest lift first.',
    list: { 'back-squat': { front: 1, glutes: .6 }, 'smith-squat': { front: 1, glutes: .5 }, 'leg-press': { front: .9, glutes: .5 }, 'leg-extension': { front: .9 }, 'leg-curl': { back: 1 }, 'goblet-squat': { front: 1 }, 'front-squat': { front: 1 }, 'squat-press': { front: .8 }, 'lateral-lunge': { front: .7, glutes: .5 }, lunge: { front: .9, glutes: .7 }, 'romanian-deadlift': { back: 1 }, 'barbell-rdl': { back: 1 }, 'single-leg-rdl': { back: .8, glutes: .6 }, 'kettlebell-swing': { back: .6, glutes: .6 }, 'elevated-bridge': { glutes: 1 }, 'glute-bridge': { glutes: .8 } } },
  core: { name: 'Core day', parts: { front: 'Front', side: 'Sides', back: 'Back' }, order: ['front', 'side', 'back', 'any', 'any'], src: 'ACE exercise library', url: A + 'everyone/exercise-library/', why: 'Front, sides and back, so nothing gets left out.',
    list: { 'pallof-press': { side: 1 }, 'cable-woodchop': { side: 1, front: .4 }, 'hanging-knee-raise': { front: 1 }, 'ab-wheel': { front: 1 }, 'ball-slam': { front: .7, side: .4 }, 'dead-bug': { front: 1 }, 'forearm-plank': { front: 1 }, 'reverse-crunch': { front: 1 }, 'plank-hip-raise': { front: .8 }, 'side-plank': { side: 1 }, 'rainbow-plank': { side: .9, front: .4 }, 'renegade-row': { side: .5, front: .5 }, 'bird-dog': { back: 1 }, superman: { back: 1 }, 'glute-bridge': { back: .7 } } },
};
const MACH = ['pulldown', 'row', 'chestpress', 'shoulderpress', 'fly', 'legpress', 'legext', 'legcurl', 'smith', 'cable', 'assist'], FREE = ['bench', 'rack', 'smallbar', 'preacher', 'kettlebells', 'medball', 'trx'];
export function read(text) { // what was asked for
  const t = ' ' + text.toLowerCase() + ' ', part = /shoulder|delt/.test(t) ? 'shoulders' : /\bback\b|lats|pull/.test(t) ? 'back' : /chest|\bpecs?\b|\barms?\b|bicep|tricep/.test(t) ? 'chest' : /leg|glute|lower body|quad|ham/.test(t) ? 'legs' : /core|\babs?\b|stomach/.test(t) ? 'core' : null, mins = +(t.match(/(\d{2})\s*(?:-|–)?\s*min/) || [])[1] || 0, without = [];
  if (/no bench|without a bench/.test(t)) without.push('bench'); if (/no barbell/.test(t)) without.push('rack', 'smallbar', 'smith'); if (/no kettlebell/.test(t)) without.push('kettlebells'); if (/no machine|without machines|free weights/.test(t)) without.push(...MACH); if (/only machines|machines only|just machines/.test(t)) without.push(...FREE, 'dumbbells');
  if (/only dumbbells|dumbbells only|just dumbbells/.test(t)) without.push(...MACH, ...FREE.slice(1)); if (/no weights|no equipment|at home/.test(t)) without.push(...MACH, ...FREE, 'dumbbells');
  return { part, mins, without };
}
// too alike for one day
const TWIN = [['dumbbell-curl', 'preacher-curl'], ['triceps-pushdown', 'triceps-extension'], ['lunge', 'lateral-lunge'], ['pallof-press', 'cable-woodchop'], ['romanian-deadlift', 'barbell-rdl'], ['goblet-squat', 'front-squat', 'back-squat', 'smith-squat'], ['shoulder-press', 'seated-press', 'machine-shoulder-press'], ['rear-raise', 'rear-fly'], ['lat-pulldown', 'chin-up'], ['machine-row', 'trx-row'], ['bench-press', 'machine-press', 'chest-press']], alike = (a, b) => TWIN.some(t => t.includes(a) && t.includes(b));
const FIRST = ['back-squat', 'deadlift', 'smith-squat', 'bench-press', 'barbell-rdl', 'leg-press', 'machine-press', 'chest-press', 'front-squat']; // the heaviest lift comes while he is fresh
const STYLES = [{ name: 'Straight sets', sets: 3, reps: [8, 12], rest: 60, txt: 'Finish all sets of one move, then the next.' }, { name: 'Pairs', sets: 3, reps: [8, 15], rest: 120, pair: true, txt: 'Two moves back to back, then rest 2 minutes.' }, { name: 'Heavier', sets: 4, reps: [6, 8], rest: 90, txt: 'More weight, fewer reps, longer rests.' }];
export function build({ part, mins = 0, without = [] }, last, rnd = Math.random) {
  const total = mins || (part === 'core' ? 18 : 50), wm = total <= 20 ? 3 : 5; mins = Math.max(8, total - wm); const P = POOL[part], was = new Set(last?.ids || []), ids = Object.keys(P.list).filter(i => can(by(i), without)); let best = null;
  for (let k = 0; k < 60; k++) { // try many, keep the one that covers most and repeats least
    const pick = []; for (const slot of P.order.slice(0, mins <= 20 ? 4 : 5).concat(mins >= 40 ? ['any'] : [])) { const free = ids.filter(i => !pick.includes(i) && !pick.some(j => alike(i, j))); let c = free.filter(i => slot === 'any' || (P.list[i][slot] || 0) >= .7); if (!c.length) c = free; if (c.length) pick.push(c[Math.floor(rnd() * c.length)]); }
    const cover = Object.fromEntries(Object.keys(P.parts).map(q => [q, pick.reduce((a, i) => a + (P.list[i][q] || 0), 0)])), fresh = pick.filter(i => !was.has(i)).length, score = Math.min(...Object.values(cover), 1.6) * 2 + fresh * 1.3 - (Math.max(...Object.values(cover)) - Math.min(...Object.values(cover))) * .5 - (pick.join() === last?.ids?.join() ? 99 : 0) + rnd() * .8; if (!best || score > best.score) best = { ids: pick, cover, fresh, score };
  }
  if (part === 'legs' || part === 'chest') best.ids.sort((a, b) => (FIRST.indexOf(a) + 99) % 99 - (FIRST.indexOf(b) + 99) % 99);
  const styles = STYLES.filter(s => s.name !== last?.style && !(mins && mins <= 20 && s.name === 'Heavier')), st = part === 'core' ? { name: 'Straight sets', sets: 3, reps: [10, 12], rest: 40, txt: 'Finish all sets of one move, then the next.' } : styles[Math.floor(rnd() * styles.length)], sets = mins && mins <= 20 ? Math.max(2, st.sets - 1) : st.sets;
  const day = { part, name: P.name, ids: best.ids, cover: best.cover, parts: P.parts, fresh: best.fresh, same: best.ids.filter(i => was.has(i)), style: st.name, styleTxt: st.txt, sets, reps: st.reps, rest: st.rest, pair: st.pair, src: P.src, url: P.url, why: P.why, warm: warm(part, without), wm, last };
  if (mins) { let b = 0, bd = 1e9; for (let k = 2; k <= 5; k++) { day.sets = k; const v = minutes(steps(blocksOf(day))) - mins, d = v > 0 ? v * 2 : -v; if (d < bd) { bd = d; b = k; } } day.sets = b; while (minutes(steps(blocksOf(day))) > mins + 1 && day.ids.length > 3) day.ids = day.ids.slice(0, -1); }
  day.blocks = blocksOf(day); day.min = minutes(steps(day.blocks)) + wm; day.thin = Object.keys(day.cover).filter(k => day.cover[k] < .7).map(k => P.parts[k]); return day;
}
export function reset(d, sets) { const day = { ...d, sets }, P = POOL[d.part]; day.blocks = blocksOf(day); day.min = minutes(steps(day.blocks)) + d.wm; day.cover = Object.fromEntries(Object.keys(P.parts).map(q => [q, day.ids.reduce((a, i) => a + (P.list[i]?.[q] || 0), 0)])); day.thin = []; return day; }
function blocksOf(d) { const it = i => { const m = by(i); return row(i, m.hold ? { secs: 30, txt: '30 sec' + (i === 'side-plank' ? ' a side' : '') } : m.secs ? { secs: 30, txt: '30 sec' } : { reps: d.reps[0], txt: `${d.reps[0]} to ${d.reps[1]}${per(m) || m.sided ? ' ' + (per(m) || 'a side') : ''}`, hi: d.reps[1] }, d.pair ? 0 : d.rest, i === 'side-plank' || m.sided ? { sides: 1 } : {}); };
  if (!d.pair) return d.ids.map(i => ({ name: by(i).name, solo: true, rounds: d.sets, after: d.rest, list: [it(i)] }));
  const out = []; for (let i = 0; i < d.ids.length; i += 2) out.push({ name: d.ids[i + 1] ? 'Pair ' + (i / 2 + 1) : 'Last one', rounds: d.sets, after: d.rest, list: d.ids.slice(i, i + 2).map(it) }); return out; }

// ---------- turn blocks into steps that play in order
export const beatT = m => m.beat ? m.beat.reduce((a, b) => a + b, 0) : 0;
export function steps(blocks) { const out = [];
  blocks.forEach((b, bi) => { const once = [];
    for (const r of b.list) { const m = by(r.id), len = r.dose.secs || r.dose.reps * beatT(m) * (m.alt ? 2 : 1), base = { m, r, len, timed: !!r.dose.secs, reps: r.dose.reps * (m.alt && !/a side|a leg|an arm/.test(r.dose.txt) ? 1 : m.alt ? 2 : 1), rest: r.rest };
      if (r.sides || r.side) { const L = { ...base, side: r.id === 'get-up' ? 'Left arm' : 'Left side', rest: r.sides ? 10 : r.rest }, R = { ...base, side: r.id === 'get-up' ? 'Right arm' : 'Right side', flip: -1 }; r.side === 'L' ? once.push(L) : r.side === 'R' ? once.push(R) : once.push(L, R); } else once.push(base); }
    let n = b.rounds; if (b.cap) { const t = once.reduce((a, s) => a + s.len + 6, 0); n = Math.max(1, Math.round(b.cap * 60 / (t + (b.after && b.after < 100 ? b.after : 0)))); }
    for (let k = 0; k < n; k++) once.forEach((s, i) => { const lastIn = i === once.length - 1; out.push({ ...s, round: k + 1, rounds: n, block: b.name, solo: b.solo, cap: b.cap, bi, rest: lastIn ? (k === n - 1 && b.cap ? 120 : b.cap && (b.after || 0) >= 100 ? 15 : b.after ?? s.rest) : (s.rest || 6) }); }); });
  if (out.length) out[out.length - 1].rest = 0; return out; }
// five easy minutes first, less when the session is short
export const warmStep = (min, on, march) => ({ m: march, r: { id: 'march', rest: 0, dose: { secs: min * 60, txt: min + ' min' } }, len: min * 60, timed: true, reps: 0, rest: 10, round: 1, rounds: 1, block: 'Warm up', bi: -1, warm: on });
const WARMUP = { core: [5, 5, 5, 2], strength: [8, 8, 8, 6], mine: [3, 3, 3, 3] };
export const warmFor = (prog, week) => WARMUP[prog]?.[week - 1] ?? 5;
export const minutes = st => Math.round(st.reduce((a, s) => a + s.len + s.rest, 0) / 60);

// ---------- the calendar: 30 days from the day a program starts. The trainer's days, if there is one, stay free
const midnight = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })();
export const isoOf = iso, NOW = iso(midnight);
// where he is in each program: see calendar.js. `off` is the day it was on when he put it aside
const plans = { ...keep.get('plans', {}) };
{ const was = keep.get('start', null), k = keep.get('prog', null); if (was && k && !keep.get('plans', null) && PROGRAMS[k]) { plans[k] = { s: was, moved: keep.get('moved', null)?.start === was ? keep.get('moved', null).days : {} }; keep.set('plans', plans); keep.set('moved', null); keep.set('start', null); } }
/** The program he is on, or null. TODAY is which of its 30 days it is. `ended` is one that just ran out. */
export let prog = null, TODAY = 1, ended = null, moved = {};
let at_ = { s: NOW };
export function arrange() { const k = keep.get('prog', null), p = plans[k]; prog = PROGRAMS[k] && p && !p.off ? k : null; ended = null; at_ = { s: NOW }; TODAY = 1; moved = {};
  if (prog && dayOn(p, NOW) > 30) { ended = prog; prog = null; } if (prog) { at_ = p; TODAY = Math.max(1, dayOn(p, NOW)); moved = { ...p.moved }; } }
const put = (k, v) => { if (v) plans[k] = v; else delete plans[k]; keep.set('plans', { ...plans }); };
/** Puts the running program aside. It keeps its place. */
export const pause = () => { if (!prog) return; put(prog, { s: plans[prog].s, was: plans[prog].was, off: TODAY }); keep.set('prog', null); arrange(); };
/** Starts a program today, or goes on from the day it was put aside on. */
export const begin = (k, fresh) => { if (prog === k && !fresh) return; const off = !fresh && plans[k]?.off; pause(); put(k, off ? resume(plans[k], off, NOW) : { s: NOW }); keep.set('prog', k); arrange(); };
export const drop = k => { put(k, null); if (keep.get('prog', null) === k) keep.set('prog', null); arrange(); };
export const asideOn = k => k !== prog && plans[k]?.off || 0;
/** Everything about programs as it is now, to put back with Undo. */
export const snap = () => { const p = JSON.stringify(plans), k = keep.get('prog', null); return () => { for (const x in plans) delete plans[x]; Object.assign(plans, JSON.parse(p)); keep.set('plans', { ...plans }); keep.set('prog', k); arrange(); }; };
export const date = d => dayDate(at_, d);
export const trainer = keep.get('trainer', null), coached = d => !!trainer && date(d).getDay() in trainer.days, trainerAt = d => trainer?.days[date(d).getDay()];
export const keepMoved = () => { if (prog) put(prog, { ...plans[prog], moved: { ...moved } }); };
export const weekOf = d => Math.min(4, Math.ceil(d / 7)), session = d => !!prog && (d in moved ? moved[d] : PROGRAMS[prog].on(weekOf(d)).includes(date(d).getDay()) && !coached(d)), turnOf = d => { let n = 0; for (let i = 1; i < d; i++) if (i < TODAY ? didOn(i) : session(i)) n++; return n; }; // a missed day doesn't use up its turn
const didOn = d => doneOn(d)?.p === prog;
/** The day whose workout moved to today because it was missed, or 0. */
export const lateFrom = () => prog && plans[prog].late?.[TODAY] || 0;
/** The next day with a workout after day d, or 0. */
export const nextAfter = d => { for (let i = d + 1; i <= 30; i++) if (session(i)) return i; return 0; };
/** What was really done, by date. */
export const log = () => keep.get('days', {}), doneOn = d => log()[isoOf(date(d))], doneNow = () => log()[NOW];
/** A finished workout. A second one on the same day is added to the first. */
export const record = x => { const all = { ...log() }, was = all[NOW]; all[NOW] = was ? { n: was.n.includes(x.n) ? was.n : `${was.n} and ${x.n}`.slice(0, 80), min: was.min + x.min, sets: was.sets + x.sets, lb: was.lb + x.lb, ...((x.p || was.p) && { p: x.p || was.p }) } : x; const keys = Object.keys(all).sort(); for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete all[k]; keep.set('days', all); };
/** The best set of the day for each lift, so the weights can be shown over time. */
/** A light first weight for each lift, in pounds, for someone who has trained before. From then on the app goes by what he did. */
const START = { 'goblet-squat': 20, 'romanian-deadlift': 20, 'get-up': 10, deadlift: 65, 'barbell-rdl': 45, 'kettlebell-swing': 15, 'front-squat': 15, 'squat-press': 10, 'dumbbell-swing': 15, 'diagonal-raise': 5, 'lateral-lunge': 10, 'elevated-bridge': 15, 'single-leg-rdl': 10, 'front-raise': 5, 'chest-press': 15, 'renegade-row': 10, 'lateral-raise': 5, 'bent-arm-raise': 5, 'seated-press': 10, 'shoulder-press': 10, 'incline-row': 15, 'rear-raise': 5, 'lat-pulldown': 50, 'machine-row': 50, 'machine-press': 40, 'machine-shoulder-press': 30, 'pec-fly': 40, 'rear-fly': 30, 'leg-press': 90, 'leg-extension': 40, 'leg-curl': 40, 'back-squat': 45, 'smith-squat': 45, 'bench-press': 45, 'triceps-pushdown': 30, 'preacher-curl': 20, 'ball-slam': 10, lunge: 10, 'dumbbell-curl': 10, 'triceps-extension': 10, 'calf-raise': 15 };
export const weightOf = id => keep.get('lb', {})[id] ?? START[id] ?? 0;
export const setWeight = (id, lb) => keep.set('lb', { ...keep.get('lb', {}), [id]: lb });
/** After a workout: the lifts that are ready for 5 pounds more. Two workouts at one weight, or four for a light one, where 5 pounds is a big step. */
export const ready = ids => ids.filter(id => { const h = lifts()[id] || [], w = h.at(-1)?.[1]; if (!w) return false; let n = 0; while (n < h.length && h[h.length - 1 - n][1] === w) n++; return n >= (w < 25 ? 4 : 2); });
export const lifts = () => keep.get('lifts', {});
export const recordLifts = sets => { const all = { ...lifts() }; for (const x of sets) { if (!x.lb) continue; const l = [...(all[x.id] || [])], t = l.at(-1); if (t?.[0] === NOW) { if (x.lb > t[1] || x.lb === t[1] && x.reps > t[2]) l[l.length - 1] = [NOW, x.lb, x.reps]; } else l.push([NOW, x.lb, x.reps]); all[x.id] = l.slice(-24); } keep.set('lifts', all); };
/** Every workout there is, newest first: the ones done here, and the ones logged on the old Gym page or by voice. */
export const past = () => [...Object.entries(log()).map(([d, x]) => ({ d, ...x })), ...(boot?.gym?.log || []).map(x => ({ d: x.d, n: x.n }))].sort((a, b) => a.d < b.d ? 1 : -1);
/** Workouts in each of the last 8 weeks, Monday to Sunday, this week last. */
export const weeks8 = () => { const mon = new Date(midnight); mon.setDate(mon.getDate() - (mon.getDay() + 6) % 7); const out = Array(8).fill(0); for (const x of past()) { const w = Math.floor(Math.round((mon - parse(x.d)) / 864e5 + 6) / 7); if (w >= 0 && w < 8) out[7 - w]++; } return out; };
export const nice = iso => iso === NOW ? 'Today' : parse(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
arrange();
/** What the plan did by itself this morning: a missed workout moved to today, or weeks away it waited out. */
export const settled = (() => { const k = keep.get('prog', null), p = plans[k], P = PROGRAMS[k]; if (guest || alone || !P || !p || p.off) return null; const wd = (q, d) => dayDate(q, d).getDay(), busy = (q, d) => !!trainer && wd(q, d) in trainer.days;
  const got = settle(p, NOW, { busy, did: (q, d) => log()[iso(dayDate(q, d))]?.p === k, is: (q, d) => d in (q.moved || {}) ? q.moved[d] : P.on(weekOf(d)).includes(wd(q, d)) && !busy(q, d) }); if (got) { put(k, got.plan); arrange(); } return got; })();
