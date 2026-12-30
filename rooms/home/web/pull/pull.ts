import { markFor, type Mark, type Marks } from "../../../../api/_home/marks.ts";
import type { Ev } from "../calendar.ts";

/**
 * Pulling the line (#1394): what on it can be pulled, and how far. How it bends to that is current/shape.ts `liftAt`. Pure. Only what has begun
 * can be pulled, so the line ahead stays level and a rise or a dip always means something he marked.
 */

/** A place on the line he can take hold of. */
export interface Grip {
  /** The key its mark is kept under. */
  k: string;
  /** Where it stands on the line, an hour of the day. */
  t: number;
  /** What it is, in his calendar's words; none for a moment of its own. */
  n?: string;
  now?: boolean;
  mark?: Mark;
}

/** Closer to level than this lets it go level. */
export const LEVEL = 0.18;
/** How far a tap on Gave or Took, or an arrow key's first press, goes. */
export const TAP = 0.7;
const minute = (t: number) => Math.round(t * 60);

/** Everything on today's line that can be pulled, in order of the day. */
export function gripsOf(evs: readonly Ev[], marks: Marks, hour: number, from = 0): Grip[] {
  const taken = new Set<string>(), out: Grip[] = [];
  for (const e of evs) {
    if (e.a > hour || e.rest || e.b < from) continue;
    const got = markFor(marks, e);
    if (got && taken.has(got[0])) continue;
    if (got) taken.add(got[0]);
    out.push({ k: got?.[0] ?? e.id, t: Math.max(from, e.a), n: e.n, ...(got && { mark: got[1] }) });
  }
  for (const [k, m] of Object.entries(marks)) if (!taken.has(k) && m.t >= from && m.t <= hour + 0.02) out.push({ k, t: m.t, ...(m.n && { n: m.n }), mark: m });
  // Now has a grip of its own, unless he marked this very moment already.
  if (!out.some((g) => g.mark && !g.n && hour - g.t < 0.25)) out.push({ k: `n${minute(hour)}`, t: hour, now: true });
  return out.sort((a, b) => a.t - b.t);
}

/** What a drag of `dy` pixels makes of where it stood, with `reach` pixels for all the way. */
export const pulled = (from: number, dy: number, reach: number): number => Math.max(-1, Math.min(1, from - dy / reach));
/** What is kept when he lets go: level again near the middle. */
export const settled = (u: number): number => (Math.abs(u) < LEVEL ? 0 : Math.round(u * 100) / 100);
