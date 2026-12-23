// Short tones, so nobody has to look at the phone from a plank: three ticks and a go, and two notes when a set is over.
import { prime, speaks } from './voice.js';
let ac = null, mode = localStorage.getItem('mb.sound') || (localStorage.getItem('mb.mute') === '1' ? 'off' : '');
/** 'voice' also talks, 'ticks' only marks the time, 'off' is silent. Two phones in one room don't both talk, so a guest's starts on ticks. */
export const sound = guest => mode || (guest || !speaks ? 'ticks' : 'voice'), sounding = () => ac?.state === 'running';
export const setSound = v => { mode = v; try { localStorage.setItem('mb.sound', v); } catch { /* private window */ } };
// a phone only lets a page make a sound after a tap on it. 'transient' plays over his music instead of stopping it
export function wake() { prime(); try { if (navigator.audioSession) navigator.audioSession.type = 'transient'; ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') return ac.resume(); } catch { ac = null; } }
addEventListener('pointerup', wake, { passive: true });
function note(f, at, long, loud = .16) { if (mode === 'off' || !sounding()) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(loud, t + .008); g.gain.exponentialRampToValueAtTime(.0008, t + long); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + long + .02); }
const SAY = { tick: () => note(660, 0, .12), go: () => note(1174, 0, .42, .2), rest: () => { note(784, 0, .2); note(523, .15, .4); }, done: () => [523, 659, 784, 1046].forEach((f, i) => note(f, i * .13, i > 2 ? .8 : .24)) };
let was = '', sec = 0;
/** Called every frame of a workout with its part (lead, rest, work), the set, and the seconds left in that part. */
export function hear(part, i, left) {
  const key = part + i, n = Math.ceil(left);
  if (key !== was) { if (was) { if (part === 'work') SAY.go(); else if (part === 'rest') SAY.rest(); else if (part === 'done') SAY.done(); } was = part === 'done' || part === 'off' ? '' : key; sec = n; return; }
  if (n !== sec) { sec = n; if (n > 0 && n < 4) SAY.tick(); }
}
