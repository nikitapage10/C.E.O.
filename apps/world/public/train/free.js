// The same moves with nothing in the hands, for a hotel room or any day without the gym
import { hang, KS } from './lib.js';
/** `list` is every move there is. Each of these keeps the body of the one it is made from. */
export function free(list) {
  const from = (id, x, arms) => { const m = list.find(y => y.id === id); return { ...m, bell: undefined, need: [], kit: 'No equipment', bodyOf: id, ...x, pose(...a) { const q = m.pose(...a); if (arms) for (const k of KS) q['arm' + k] = { ...hang(k), curl: 14 }; if (q.after) { const f = q.after; q.after = o => { f(o); q.bell = {}; }; } q.bell = {}; return q; } }; };
  return [
    from('goblet-squat', { id: 'air-squat', name: 'Bodyweight squat', reps: 15, url: 'https://www.acefitness.org/resources/everyone/exercise-library/135/bodyweight-squat/', why: 'The squat everything else is built on. You only need the floor.', cues: ['Hands together at your chest, elbows in.', 'Sit down until your hips are below your knees.', 'Whole foot on the floor. Knees follow your toes.'] }),
    from('lunge', { id: 'free-lunge', name: 'Forward lunge', reps: 10, fix: 'Take a shorter step and go down slower.' }, true),
    from('lateral-lunge', { id: 'side-lunge', name: 'Side lunge', reps: 10 }),
    from('single-leg-rdl', { id: 'single-leg-reach', name: 'Single-leg reach', reps: 10, why: 'One hip and one ankle do all the work. Harder than it looks.', cues: ['Stand on one leg, knee a little soft.', 'Lean from your hip as your back leg goes long behind you.', 'Reach for the floor. Keep both hips facing it.'] }),
    from('calf-raise', { id: 'free-calf-raise', name: 'Standing calf raise', reps: 15, cues: ['Feet hip width. Touch a wall if you wobble.', 'Rise onto the balls of your feet, as high as you can.', 'Hold, then lower slowly all the way.'] }, true),
  ];
}

// What stands in for each lift, best first, so a day keeps its shape: a push stays a push, a hinge stays a hinge
const LEGS = ['air-squat', 'free-lunge', 'side-lunge'], HINGE = ['single-leg-reach', 'glute-bridge', 'superman'], PUSH = ['push-up', 'plank-hip-raise', 'high-plank'], PULL = ['superman', 'bird-dog', 'rainbow-plank'], ARMS = ['push-up', 'forearm-plank', 'side-plank'];
const INSTEAD = [[LEGS, 'goblet-squat front-squat back-squat smith-squat leg-press leg-extension deadlift squat-press'], [HINGE, 'romanian-deadlift barbell-rdl single-leg-rdl kettlebell-swing dumbbell-swing leg-curl elevated-bridge'], [PUSH, 'bench-press machine-press chest-press pec-fly shoulder-press seated-press machine-shoulder-press front-raise lateral-raise bent-arm-raise diagonal-raise'], [PULL, 'chin-up lat-pulldown machine-row trx-row incline-row rear-raise rear-fly renegade-row'], [ARMS, 'dumbbell-curl preacher-curl triceps-pushdown triceps-extension'],
  [['free-lunge'], 'lunge get-up'], [['side-lunge'], 'lateral-lunge'], [['free-calf-raise'], 'calf-raise'], [['side-plank', 'rainbow-plank'], 'pallof-press cable-woodchop'], [['reverse-crunch', 'dead-bug'], 'hanging-knee-raise ab-wheel ball-slam']];
/** The move that does this one's job without equipment, leaving out the ones already in the day. */
export const instead = (id, taken) => INSTEAD.find(([, from]) => from.split(' ').includes(id))?.[0].find(x => !taken.includes(x));
