// A program's 30 days on the real calendar, and what happens when a day is missed. Dates go in and come out as '2027-03-01'.
// A plan: s is the date of day 1, `was` the earlier starts ({ to: the last day counted from s }), `moved` the days that shifted,
// `late` which day's workout a make-up day holds.
export const parse = t => { const [y, m, d] = t.split('-').map(Number); return new Date(y, m - 1, d); };
export const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const dayDate = (p, d) => { const s = parse(p.was?.find(w => d <= w.to)?.s || p.s); return new Date(s.getFullYear(), s.getMonth(), s.getDate() + d - 1); };
export const dayOn = (p, today) => Math.round((parse(today) - parse(p.s)) / 864e5) + 1;
const from = (today, n) => { const d = parse(today); return iso(new Date(d.getFullYear(), d.getMonth(), d.getDate() - n + 1)); };
/** The plan going on from day n today. What was done before stays on its own dates. */
export const resume = (p, n, today) => ({ s: from(today, n), ...(n > 1 && { was: [...(p.was || []), { to: n - 1, s: p.s }] }) });

/**
 * Nothing to do for him: the plan looks after itself. `is(p, d)` says if day d has a workout, `did(p, d)` if it was done,
 * `busy(p, d)` if that day is the trainer's. Returns the plan to keep, with `why` it changed, or null.
 * Away for a week or more: it goes on from where he stopped, by whole weeks, so each workout keeps its weekday.
 * One missed: it moves to today, if today and tomorrow are free. The one after it isn't moved, so it never piles up.
 */
export function settle(p, today, { is, did, busy }) {
  let now = dayOn(p, today), last = 0; for (let d = Math.min(now - 1, 30); d > 0 && !last; d--) if (did(p, d)) last = d;
  const seen = Math.max(last, p.was?.at(-1)?.to || 0), missed = []; for (let d = seen + 1; d < Math.min(now, 60); d++) if (is(p, d)) missed.push(d);
  const weeks = Math.floor((now - 1 - seen) / 7);
  if (weeks > 0 && missed.length > 1 && seen < 26) { const n = now - weeks * 7; if (n <= 30) { const next = { s: from(today, n), was: [...(p.was || []), ...(seen ? [{ to: seen, s: p.s }] : [])], moved: {} }; for (let d = seen + 1; d < n; d++) next.moved[d] = false; return { plan: next, why: 'away', weeks }; } }
  const y = missed.at(-1), first = p.late?.[y] || y;
  if (!y || now > 30 || now - first > 3 || is(p, now) || now in (p.moved || {}) || busy(p, now) || is(p, now + 1) || busy(p, now + 1) || did(p, now)) return null;
  return { plan: { ...p, moved: { ...p.moved, [y]: false, [now]: true }, late: { [now]: first } }, why: 'missed', day: first };
}
