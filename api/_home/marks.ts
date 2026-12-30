/**
 * The check-in on Home's gold line (#1394): a moment of a day pulled up when it gave him something, or down when it
 * took something, with a word if he likes. Kept on that day's item (`day:2026-12-30`, field `m`), one mark by key, so
 * two devices merge mark by mark (./shape.ts). Private like everything on Home. Pure, shared by the browser
 * (rooms/home/web/pull/) and Skippy's tools (./feel.ts).
 *
 * A key is the plan's own id, `n<minutes>` for a moment of its own, or `s<minutes>` for one Skippy was told about.
 *
 * Underscore folder: never served as a function.
 */

export interface Mark {
  /** How far it was pulled: above 0 gave, below 0 took, at most 1 either way. */
  u: number;
  /** The hour of the day it stands at, 0 to 24. */
  t: number;
  /** What it was, as it was called then: the plan may be gone from the calendar when it is counted. */
  n?: string;
  w?: string;
}
export type Marks = Record<string, Mark>;

/** The words offered for each way, the first the most common. */
export const GAVE = ["Fun", "Calm", "Proud", "Excited"] as const;
export const TOOK = ["Tired", "Tense", "Bored", "Sad"] as const;
/** The longest a mark says of itself, for keeping room. */
export const WORDIEST = "gave, excited";
export const wordsFor = (u: number): readonly string[] => (u > 0 ? GAVE : TOOK);
/** The word as it is kept: only one that fits the way it was pulled. */
export const wordOf = (v: unknown, u: number): string | undefined => (typeof v === "string" ? wordsFor(u).find((w) => w.toLowerCase() === v.trim().toLowerCase()) : undefined);

/** Marks on one day, no more than this. */
export const MARKS_MAX = 40;
const KEY = /^[^\s]{1,160}$/;

/** A day's marks as kept, checked one by one. One taken off is null there, and not here. */
export function marksOf(v: Record<string, unknown> | null | undefined): Marks {
  const m = v?.m;
  if (!m || typeof m !== "object" || Array.isArray(m)) return {};
  const out: Marks = {};
  for (const [k, raw] of Object.entries(m).slice(0, 200)) {
    const x = (raw && typeof raw === "object" ? raw : {}) as Partial<Mark>;
    if (!KEY.test(k) || typeof x.u !== "number" || typeof x.t !== "number" || !x.u || !(Math.abs(x.u) <= 1) || !(x.t >= 0 && x.t <= 24)) continue;
    const w = wordOf(x.w, x.u);
    out[k] = { u: x.u, t: x.t, ...(typeof x.n === "string" && x.n && { n: x.n.slice(0, 80) }), ...(w && { w }) };
  }
  return out;
}

const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const SMALL = new Set("the and with for from that was our his her their then this today".split(" "));
const words = (s: string) => plain(s).split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !SMALL.has(w));

/**
 * The mark that belongs to a plan: its own, or one Skippy was told about that shares a word with its name and stands
 * inside it, give or take an hour.
 */
export function markFor(marks: Marks, e: { id: string; n: string; a: number; b: number }): [key: string, mark: Mark] | null {
  if (marks[e.id]) return [e.id, marks[e.id]!];
  const name = words(e.n);
  for (const [k, m] of Object.entries(marks)) if (/^s\d+$/.test(k) && m.t >= e.a - 1 && m.t <= e.b + 1 && words(m.n ?? "").some((w) => name.includes(w))) return [k, m];
  return null;
}

/** One mark in words: `"Call with the label" took, tense`. */
export const markWords = (m: Mark): string => `${m.n ? `"${m.n.replace(/"/g, "'")}"` : "that moment"} ${m.u > 0 ? "gave him something" : "took something out of him"}${m.w ? `, ${m.w.toLowerCase()}` : ""}`;
