// What a gym has, and which move needs what. Anything can be turned on or off.
import { moves } from './more.js';
import { keep } from './store.js';
export const GYM = [
  ['Free weights', [['dumbbells', 'Dumbbells', 1, 'dumb'], ['bench', '2 adjustable benches', 1, 'bench'], ['smallbar', 'Small barbells', 1, 'small bar|fixed bar'], ['rack', 'Big barbell and squat rack', 1, 'squat rack|big bar|barbell'], ['smith', '2 Smith machines', 1, 'smith'], ['preacher', 'Preacher curl bench', 1, 'preacher'], ['kettlebells', 'Kettlebells', 1, 'kettle'], ['medball', 'Medicine balls', 1, 'medicine|med ball|slam ball']]],
  ['Machines and cables', [['cable', '2 cable machines', 1, 'cable'], ['pulldown', 'Lat pulldown', 1, 'pull-?\\s?down'], ['row', 'Row', 1, 'row machine|seated row'], ['chestpress', 'Chest press', 1, 'chest press'], ['shoulderpress', 'Shoulder press', 1, 'shoulder press|military'], ['fly', 'Fly and rear delt', 1, '\\bfly\\b|rear delt|pec dec'], ['legpress', 'Leg press', 1, 'leg press'], ['legext', 'Leg extension', 1, 'leg extension'], ['legcurl', 'Leg curl', 1, 'leg curl'], ['assist', 'Assisted chin-up and dip', 1, 'chin-?\\s?up|assisted|\\bdip']]],
  ['Studio', [['mats', 'Mats', 1, '\\bmats?\\b'], ['trx', 'TRX straps', 1, 'trx|straps'], ['bag', 'Punching bag', 1, 'punching|heavy bag'], ['abwheel', 'Ab wheel', 0, 'ab wheel|roller']]],
  ['Cardio, for warming up', [['treadmill', 'Treadmills', 1, 'treadmill'], ['stairs', 'StairMasters', 1, 'stair'], ['elliptical', 'Elliptical', 1, 'elliptical'], ['rower', 'Rowing machine', 1, 'rower|rowing']]],
  ['Often in a gym like yours', [['backext', 'Back extension', 0, 'back extension|hyperextension'], ['legraise', 'Leg raise chair', 0, 'leg raise|captain'], ['thigh', 'Inner and outer thigh', 0, 'thigh|adductor|abductor'], ['abcrunch', 'Ab crunch machine', 0, 'ab crunch|ab machine|crunch machine'], ['calf', 'Calf raise', 0, 'calf'], ['hipthrust', 'Hip thrust or glute machine', 0, 'hip thrust|glute machine']]],
];
export const items = GYM.flatMap(g => g[1]);
const D = ['dumbbells'], DB = ['dumbbells', 'bench'], NEED = { 'rear-raise': DB, 'incline-row': DB, 'seated-press': DB, 'chest-press': DB, 'elevated-bridge': ['bench'], 'barbell-rdl': ['rack'], deadlift: ['rack'], 'chin-up': ['assist'], 'kettlebell-swing': ['kettlebells'], 'get-up': ['kettlebells'], 'push-up': [] };
export const needOf = m => m.need || NEED[m.id] || (m.kind === 'Core' ? [] : D);
export const uses = k => moves.filter(m => !m.hide && needOf(m).includes(k)).length;
const own = { ...keep.get('gym', {}) };
export const has = k => own[k] ?? !!items.find(i => i[0] === k)?.[2];
export const setGym = (k, v) => { own[k] = v; keep.set('gym', { ...own }); };
// what he never wants to see again, and the programs work around
export const never = () => keep.get('never', []), setNever = (id, on) => keep.set('never', on ? [...new Set([...never(), id])] : never().filter(i => i !== id));
// can this move be done here? `without` is what today's request rules out
/** Everything but the floor. */
export const NOGYM = items.map(i => i[0]).filter(k => k !== 'mats');
export const can = (m, without = []) => !never().includes(m.id) && needOf(m).every(k => has(k) && !without.includes(k));
// five easy minutes on something that is there. Never a bike
const WARM = { legs: ['treadmill', 'stairs', 'elliptical'], back: ['rower', 'elliptical', 'treadmill'], shoulders: ['rower', 'elliptical', 'treadmill'], chest: ['rower', 'elliptical', 'treadmill'], core: ['treadmill', 'elliptical', 'rower'] }, ON = { treadmill: 'walking on a treadmill', stairs: 'on a StairMaster', rower: 'on the rower', elliptical: 'on the elliptical' };
export const warm = (part, without = []) => ON[WARM[part].find(k => has(k) && !without.includes(k))] || 'marching in place';
// "there is no rower", "we do have a calf raise"
export function gymTalk(text) { const t = text.toLowerCase(); if (!/\b(gym|have|has|there|got|add|remove)\b/.test(t) || /\bday\b|workout/.test(t)) return null; const hit = items.find(i => new RegExp(i[3]).test(t)); return hit && { key: hit[0], name: hit[1], on: !/\bno\b|n['’]t|\bnot\b|remove|without/.test(t) }; }
