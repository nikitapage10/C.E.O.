// The three published four-week plans, as printed, and the day builder.
import { moves } from './more.js';
import { can, warm } from './gym.js';
import { keep } from './store.js';
export const by = id => moves.find(m => m.id === id);
const A = 'https://www.acefitness.org/resources/';
export const PROGRAMS = {
  core: { name: 'Core', days: 3, min: 25, weeks: 4, who: 'Kelley Vargo', what: '4-Week Core Workout Challenge', when: 'February 2017', url: A + 'everyone/blog/6280/4-week-core-workout-challenge/', hero: 'plank-hip-raise', kit: 'No equipment', unit: 'seconds a move', bars: [20, 25, 30, 35],
    lead: 'Two circuits, three rounds each, three days a week. One plank every day that grows by 10 seconds.', note: 'If your back starts to arch, ACE says to drop to your knees. You can also add 5 seconds a day instead of 10.' },
  strength: { name: 'Strength', days: 3, min: 55, weeks: 4, who: 'Pete McCall', what: '4-Week Progression Workout', when: 'December 2016', url: A + 'pros/expert-articles/6185/4-week-progression-workout/', hero: 'deadlift', kit: 'Barbell, kettlebells, chin-up machine', unit: 'rounds', bars: [3, 4, 4, 5],
    lead: 'Five big lifts as one circuit. Each week has more sets and fewer, heavier reps.', note: 'If you beat the reps, add weight. Get help on chin-ups if you need it: the assisted machine, for 6 to 8 hard ones.' },
  overall: { name: 'Whole body', days: 3, min: 30, weeks: 4, who: 'Jen Kates', what: 'Two Free-Weight Routines', when: 'June 2020', url: A + 'everyone/blog/7600/two-free-weight-routines-for-2020/', hero: 'squat-press', kit: 'Dumbbells and a bench', unit: 'reps left in you', bars: [4, 3, 2, 1],
    lead: 'Two dumbbell routines that take turns. Each week you stop a little closer to your limit.', note: 'Pick a weight you could lift a few more times. In week 1 stop with 4 reps left, by week 4 with 1 left.' },
};
const row = (id, dose, rest, x = {}) => ({ id, dose, rest, ...x });
// what one day looks like: blocks of moves, exactly as the plan prints them
export function dayOf(prog, week, turn = 0, day = 1) {
  const w = Math.min(3, Math.max(0, week - 1));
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
    list: { 'bench-press': { chest: 1, triceps: .5 }, 'machine-press': { chest: 1, triceps: .4 }, 'chest-press': { chest: 1, triceps: .4 }, 'push-up': { chest: .8, triceps: .5 }, 'pec-fly': { chest: 1 }, 'preacher-curl': { biceps: 1 }, 'chin-up': { biceps: .7 }, 'trx-row': { biceps: .7 }, 'triceps-pushdown': { triceps: 1 }, 'seated-press': { triceps: .5 }, 'shoulder-press': { triceps: .5 } } },
  legs: { name: 'Leg day', parts: { front: 'Front', back: 'Back', glutes: 'Glutes' }, order: ['front', 'back', 'glutes', 'any', 'any'], src: 'ACE exercise library', url: A + 'everyone/exercise-library/', why: 'Front, back and glutes each get a turn, the heaviest lift first.',
    list: { 'back-squat': { front: 1, glutes: .6 }, 'smith-squat': { front: 1, glutes: .5 }, 'leg-press': { front: .9, glutes: .5 }, 'leg-extension': { front: .9 }, 'leg-curl': { back: 1 }, 'goblet-squat': { front: 1 }, 'front-squat': { front: 1 }, 'squat-press': { front: .8 }, 'lateral-lunge': { front: .7, glutes: .5 }, 'romanian-deadlift': { back: 1 }, 'barbell-rdl': { back: 1 }, 'single-leg-rdl': { back: .8, glutes: .6 }, 'kettlebell-swing': { back: .6, glutes: .6 }, 'elevated-bridge': { glutes: 1 }, 'glute-bridge': { glutes: .8 } } },
  core: { name: 'Core day', parts: { front: 'Front', side: 'Sides', back: 'Back' }, order: ['front', 'side', 'back', 'any', 'any'], src: 'ACE exercise library', url: A + 'everyone/exercise-library/', why: 'Front, sides and back, so nothing gets left out.',
    list: { 'ball-slam': { front: .7, side: .4 }, 'dead-bug': { front: 1 }, 'forearm-plank': { front: 1 }, 'reverse-crunch': { front: 1 }, 'plank-hip-raise': { front: .8 }, 'side-plank': { side: 1 }, 'rainbow-plank': { side: .9, front: .4 }, 'renegade-row': { side: .5, front: .5 }, 'bird-dog': { back: 1 }, superman: { back: 1 }, 'glute-bridge': { back: .7 } } },
};
const MACH = ['pulldown', 'row', 'chestpress', 'shoulderpress', 'fly', 'legpress', 'legext', 'legcurl', 'smith', 'cable', 'assist'], FREE = ['bench', 'rack', 'smallbar', 'preacher', 'kettlebells', 'medball', 'trx'];
export function read(text) { // what was asked for
  const t = ' ' + text.toLowerCase() + ' ', part = /shoulder|delt/.test(t) ? 'shoulders' : /\bback\b|lats|pull/.test(t) ? 'back' : /chest|\bpecs?\b|\barms?\b|bicep|tricep/.test(t) ? 'chest' : /leg|glute|lower body|quad|ham/.test(t) ? 'legs' : /core|\babs?\b|stomach/.test(t) ? 'core' : null, mins = +(t.match(/(\d{2})\s*(?:-|–)?\s*min/) || [])[1] || 0, without = [];
  if (/no bench|without a bench/.test(t)) without.push('bench'); if (/no barbell/.test(t)) without.push('rack', 'smallbar', 'smith'); if (/no kettlebell/.test(t)) without.push('kettlebells'); if (/no machine|without machines|free weights/.test(t)) without.push(...MACH); if (/only machines|machines only|just machines/.test(t)) without.push(...FREE, 'dumbbells');
  if (/only dumbbells|dumbbells only|just dumbbells/.test(t)) without.push(...MACH, ...FREE.slice(1)); if (/no weights|no equipment|at home/.test(t)) without.push(...MACH, ...FREE, 'dumbbells');
  return { part, mins, without };
}
// too alike for one day
const TWIN = [['romanian-deadlift', 'barbell-rdl'], ['goblet-squat', 'front-squat', 'back-squat', 'smith-squat'], ['shoulder-press', 'seated-press', 'machine-shoulder-press'], ['rear-raise', 'rear-fly'], ['lat-pulldown', 'chin-up'], ['machine-row', 'trx-row'], ['bench-press', 'machine-press', 'chest-press']], alike = (a, b) => TWIN.some(t => t.includes(a) && t.includes(b));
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
function blocksOf(d) { const it = i => { const m = by(i), per = (/(an arm|a side|a leg)/.exec(m.unit || '') || [''])[0]; return row(i, m.hold ? { secs: 30, txt: '30 sec' + (i === 'side-plank' ? ' a side' : '') } : m.secs ? { secs: 30, txt: '30 sec' } : { reps: d.reps[0], txt: `${d.reps[0]} to ${d.reps[1]}${per ? ' ' + per : ''}`, hi: d.reps[1] }, d.pair ? 0 : d.rest, i === 'side-plank' ? { sides: 1 } : {}); };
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
export const WARMUP = { core: [5, 5, 5, 2], strength: [8, 8, 8, 6], overall: [5, 5, 5, 5] };
export const minutes = st => Math.round(st.reduce((a, s) => a + s.len + s.rest, 0) / 60);

// ---------- the calendar: 30 days from the first workout. The trainer's days, if there is one, stay free
const midnight = (() => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; })(), parse = t => { const [y, m, d] = t.split('-').map(Number); return new Date(y, m - 1, d); }, since = t => Math.round((midnight - parse(t)) / 864e5) + 1;
const kept = keep.get('start', null), running = !!kept && since(kept) >= 1 && since(kept) <= 30; // after 30 days a new round starts with the next workout
export const isoOf = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const start = running ? parse(kept) : midnight;
export const TODAY = running ? since(kept) : 1, date = d => new Date(start.getFullYear(), start.getMonth(), start.getDate() + d - 1);
export const trainer = keep.get('trainer', null), coached = d => !!trainer && date(d).getDay() in trainer.days, trainerAt = d => trainer?.days[date(d).getDay()];
const shifted = keep.get('moved', null); export const moved = shifted?.start === isoOf(start) ? { ...shifted.days } : {};
export const begin = () => { if (keep.get('start', null) !== isoOf(start)) keep.set('start', isoOf(start)); };
export const keepMoved = () => { begin(); keep.set('moved', { start: isoOf(start), days: { ...moved } }); };
export const session = d => d in moved ? moved[d] : [1, 3, 5].includes(date(d).getDay()) && !coached(d), weekOf = d => Math.min(4, Math.ceil(d / 7)), turnOf = d => { let n = 0; for (let i = 1; i < d; i++) if (session(i)) n++; return n; };
/** What was really done, by date. */
export const log = () => keep.get('days', {}), doneOn = d => log()[isoOf(date(d))];
export const record = x => { begin(); const all = { ...log(), [isoOf(midnight)]: x }, keys = Object.keys(all).sort(); for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete all[k]; keep.set('days', all); };
