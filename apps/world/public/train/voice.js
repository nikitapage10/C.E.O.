// The coach out loud, in the phone's own voice, so the phone can stay on the floor. It costs nothing and works without a signal.
// It says little: what comes next, how to hold it the first time, halfway, and the last set.
const speech = globalThis.speechSynthesis, out = s => s.replace(/(\d+)\s*[–-]\s*(\d+)/g, '$1 to $2').replace(/\bsec\b/g, 'seconds').replace(/\bmin\b/g, 'minutes').replace(/\blb\b/g, 'pounds').replace(/\b1 (rep|second|minute|pound)s\b/g, '1 $1').replace(/\bRDL\b/g, 'R D L');
export const speaks = !!speech && !!globalThis.SpeechSynthesisUtterance;
/** Seconds a line takes, about. A line that would run into the count is left out. */
export const takes = t => .6 + t.length / 13;
const NUM = { 2: 'Two', 3: 'Three', 5: 'Five', 6: 'Six', 8: 'Eight' };
/** What a set is, in words: name, side, how much, how heavy, and which set. `prev` is the set before it. */
export function next(s, prev, { last, weight, brief } = {}) {
  if (s.warm) return `Warm up first. ${NUM[s.len / 60] || Math.round(s.len / 60)} easy minutes, ${s.warm.replace(/^in place$/, 'on the spot')}.`;
  const same = prev && !prev.warm && prev.m === s.m && prev.r.dose.txt === s.r.dose.txt, side = s.side ? `, ${s.side.toLowerCase()}` : '', set = last ? 'Last set.' : s.solo && s.rounds > 1 && !(same && prev.round === s.round) ? `Set ${s.round} of ${s.rounds}.` : '';
  if (same) return out(prev.round === s.round && s.side ? `Now the ${s.side.toLowerCase()}.` + (last ? ' Last set.' : '') : `Same again${side}. ${set}`.trim());
  let dose = s.side ? s.r.dose.txt.replace(/ (a|an|each) (side|arm|leg)$/, '') : s.r.dose.txt; dose = /\d$/.test(dose) ? dose + ' reps' : dose.replace(/^(\d+(?: to \d+)?) (an? (side|arm|leg))$/, '$1 reps $2').replace(/^to your limit$/, 'As many as you can');
  return out(`${prev ? 'Next' : 'First'}, ${s.m.name.toLowerCase().replace(/\btrx\b/, 'T R X')}${side}. ${brief ? '' : `${dose}${weight ? `, ${weight}` : ''}. `}${set}`.trim());
}
/** Everything there is to say at this moment of a workout, or ''. `said` remembers what was, so each is said once. */
export function line(run, said, weightOf = () => '') {
  const s = run.steps[run.i], once = k => !said.has(k) && !!said.add(k), prev = run.steps[run.i - 1], last = run.i === run.steps.length - 1 && run.i > 1;
  if (run.lead > 0) return run.lead < 3.9 && once('lead') ? next(s, null, { weight: weightOf(s) }) : '';
  if (run.rest > 0) {
    const gone = (run.restOf || run.rest) - run.rest;
    if (gone > .8 && once('n' + run.i)) for (const brief of [false, true]) { const t = next(s, prev, { last, weight: weightOf(s), brief }); if (takes(t) < run.rest - (run.restOf > 12 ? 3 : 0)) return t; }
    if (run.restOf >= 45 && run.rest < 11 && run.rest > 9.5 && once('t' + run.i)) return 'Ten seconds.';
    return '';
  }
  if (s.warm) return s.len - run.t < 31 && s.len - run.t > 28 && s.len > 90 && once('w') ? 'Thirty seconds left.' : '';
  if (run.t > 2.2 && run.t < 5 && s.len > 14 && once('c' + s.m.id)) return s.m.cues[0];
  if (s.timed) return s.len >= 40 && run.t > s.len / 2 && run.t < s.len / 2 + 2 && once('h' + run.i) ? 'Halfway.' : '';
  const reps = s.r.dose.reps || 0, each = s.len / reps; return reps >= 6 && run.t > s.len - each * 2 && run.t < s.len - each * 1.3 && once('r' + run.i) ? 'Two more.' : '';
}

let pick = null, primed = false;
// the best voice the phone has for English, never one of the joke voices
const choose = () => { const all = (speech.getVoices() || []).filter(v => /^en[-_]/i.test(v.lang)); const score = v => (/premium|natural/i.test(v.name) ? 8 : 0) + (/enhanced|online/i.test(v.name) ? 5 : 0) + (/^(samantha|daniel|google us|microsoft (aria|guy|ava|andrew))/i.test(v.name) ? 4 : 0) + (/en[-_]us/i.test(v.lang) ? 1 : 0) + (v.default ? 1 : 0); pick = all.sort((a, b) => score(b) - score(a))[0] || null; };
if (speaks) { choose(); speech.addEventListener?.('voiceschanged', choose); }
/** A phone only lets a page talk after a tap, so the first tap says nothing, silently. */
export function prime() { if (!speaks || primed) return; primed = true; const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speech.speak(u); }
export function speak(t) { if (!speaks || !t) return; speech.cancel(); const u = new SpeechSynthesisUtterance(t); if (pick) { u.voice = pick; u.lang = pick.lang; } else u.lang = 'en-US'; speech.speak(u); }
export const hush = () => { if (speaks && (speech.speaking || speech.pending)) speech.cancel(); };
