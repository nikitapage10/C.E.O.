// What Skippy can change here. Set phrases for now: the Desk's own Skippy doesn't reach into this page yet.
import { moves } from './more.js';
import { can, gymTalk, items } from './gym.js';
import { by, read, PROGRAMS, TODAY, date, coached, session, trainer, trainerAt } from './programs.js';
const GYMS = t => { const hit = items.find(i => new RegExp(i[3]).test(t)); return hit && { key: hit[0], name: hit[1] }; };
const flat = s => ' ' + s.toLowerCase().replace(/[-–]/g, ' ').replace(/[^a-z0-9’' ]/g, ' ').replace(/\s+/g, ' ') + ' ', stem = w => w.replace(/(?<=[a-z]{3})(es|s)$/, m => m === 'es' ? 'e' : '').replace(/e$/, ''), words = s => flat(s).trim().split(' ').filter(w => w.length > 1 && !['the', 'and', 'with', 'on', 'to', 'my', 'arm'].includes(w)).map(stem);
// the move someone means. Moves in today's list win a tie
export function findMove(text, first = []) { const t = words(text); let best = null; for (const m of moves) { if (m.hide) continue; const n = words(m.name), k = n.filter(w => t.includes(w)).length; if (!k) continue; const s = k * 2 - (n.length - k) * .5 + (first.includes(m.id) ? 1.2 : 0) + (t.includes(n.at(-1)) ? .8 : 0); if (!best || s > best.s) best = { m, s }; } return best && best.s > .6 ? best.m : null; }
// the move that works the same muscles, with what the gym has
const vec = m => { const v = {}; for (const k in m.work) { const b = k.replace(/[LR]$/, ''); v[b] = Math.max(v[b] || 0, m.work[k]); } return v; };
export function like(id, skip = [], without = []) { const a = vec(by(id)), len = v => Math.hypot(...Object.values(v)), fit = m => { const v = vec(m); return Object.keys(v).reduce((s, k) => s + v[k] * (a[k] || 0), 0) / len(v) / len(a); }; return moves.filter(m => !m.hide && m.id !== id && !skip.includes(m.id) && can(m, without)).sort((x, y) => fit(y) - fit(x))[0]; }
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'], nextOn = (w, from = TODAY) => { for (let d = from; d <= 30; d++) if (date(d).getDay() === w) return d; return 0; };
const PROG = [['mine', /my (old )?core|core days/], ['machines', /machine/], ['muscle', /muscle|bigger|hypertrophy/], ['first', /first|beginner|ease|easy start/], ['strength', /strength|heavy|lifting/], ['core', /\bcore\b|\babs?\b/], ['overall', /whole body|full body|overall/]];
// text in, one thing to do out
export function understand(text, ctx) {
  const t = flat(text), change = /switch|change|move me|put me|go (to|back)|start|\bdo\b|use/.test(t);
  if (/^ (undo|never mind|put it back|go back)/.test(t)) return { do: 'undo' };
  if (/hurt|pain|\bsore\b|injur|tweaked/.test(t)) return { do: 'hurt', part: read(text).part };
  if (/^ (pause|stop|quit) (the |my |this )?(program|plan) $/.test(t)) return { do: 'pause' };
  if (/\bnever\b|\bban\b|don[’']?t (ever )?(give|show) me/.test(t)) { const x = findMove(t, ctx.ids); if (x) return { do: 'never', id: x.id }; const g = GYMS(t); if (g) return { do: 'gym', ...g, on: false }; }
  const pr = /program|plan/.test(t) && change && PROG.find(p => p[1].test(t)); if (pr) return { do: 'program', to: pr[0] in PROGRAMS ? pr[0] : 'core' };
  if (/human|person|\bman\b/.test(t) && /coach|show|switch|change|use/.test(t)) return { do: 'coach', to: 'human' }; if (/monkey|bongo|chimp/.test(t) && /coach|show|switch|change|use|back/.test(t)) return { do: 'coach', to: 'bongo' };
  if (ctx.names?.some(n => t.includes(flat(n))) || /\bguest\b|(train|work ?out) (with|together)/.test(t)) return { do: 'duo', to: !/\bnot?\b|without|n[’']t/.test(t) };
  const dd = DAYS.map((d, i) => [i, t.indexOf(' ' + d)]).filter(x => x[1] >= 0).sort((a, b) => a[1] - b[1]), today = t.indexOf(' today'), tom = t.indexOf(' tomorrow');
  if (/\bmove\b|push|shift|instead of|skip|can[’']?t (make|do) (it |today|mon|wed|fri)|reschedule/.test(t) && (dd.length || today >= 0) && !/for something/.test(t)) { const at = [...dd.map(([w, i]) => [nextOn(w), i]), ...(today >= 0 ? [[TODAY, today]] : []), ...(tom >= 0 ? [[TODAY + 1, tom]] : [])].sort((a, b) => a[1] - b[1]).map(x => x[0]); return { do: 'day', from: at[0], to: at[1] ? (at[1] < at[0] && at[1] + 7 <= 30 ? at[1] + 7 : at[1]) : 0 }; }
  if (/swap|replace|instead of|something else|trade|can[’']?t do|hate|don[’']?t like|skip the/.test(t)) { const [a, b] = /instead of/.test(t) ? t.split('instead of').reverse() : t.split(/ (?:for|with) /), x = findMove(a, ctx.ids); if (x) { const y = b && !/something|else|another/.test(b) ? findMove(b) : null; return { do: 'swap', from: x.id, to: y?.id }; } }
  const g = gymTalk(text); if (g) return { do: 'gym', ...g };
  if (/(?:^| )(add|build|make|create|want|need|can you|could you|feature|wish)\b/.test(t) && !read(text).part && !/shorter|longer|easier|harder|minute/.test(t)) return { do: 'request', text: text.trim().replace(/^(hey |ok |please )*(skippy,? )?/i, '').replace(/^(can|could) you (please )?/i, '').replace(/^(i want|i need|i wish) (it |the app )?(to )?/i, '').replace(/[.?!]+$/, '') };
  if (/shorter|quicker|less time|in a hurry|easier|too hard|tired/.test(t)) return { do: 'rounds', by: -1 }; if (/longer|harder|too easy|more sets|one more round/.test(t)) return { do: 'rounds', by: 1 };
  if (trainer && t.includes('when') && t.includes(flat(trainer.name).trim())) { const next = [...Array(14).keys()].map(i => TODAY + i).filter(coached).slice(0, 2).map(d => `${d === TODAY ? 'today' : d === TODAY + 1 ? 'tomorrow' : date(d).toLocaleDateString('en-US', { weekday: 'long' })} at ${trainerAt(d)}`); return { do: 'say', text: `${trainer.name} is ${next.join(', then ')}.` }; }
  if (/what.*(today|now)|today.*what/.test(t)) return { do: 'today' };
  const r = read(text); if (r.part) return { do: 'build' }; return { do: 'none' };
}
export const freeDay = (d, from) => d >= TODAY && d <= 30 && !coached(d) && (d === from || !session(d));
