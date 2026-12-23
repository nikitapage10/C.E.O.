/**
 * Skippy looks back through everything they have ever said (one Skippy, Nikita 2026-12-23: "I don't want it to ever be
 * deleted"; "all of the conversations should be stored and accessible and recallable"). The archive keeps every kept
 * turn for good, one file a month (../chatlog.ts); this reads it newest month first and scores each turn by the words
 * asked for, so "what did we decide about the desk lamp?" finds the day it came up.
 *
 * Read-only, behind the same passkey as the chat. A turn the chats never kept (his money, legal matters, private
 * details; ../chatlog.ts keepable) isn't in the archive, so it can't come back from here.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { ChatLog, ChatTurn } from "../chatlog.js";
import { words } from "./memory.js";

/** The most months one search reads, newest first: each is one private-store read. */
export const RECALL_MONTHS = 12;
/** The most turns one search returns. */
export const RECALL_HITS = 6;
const Q_MAX = 300;
const A_MAX = 500;
const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/;

export interface Recalled {
  at: string;
  via: ChatTurn["via"];
  q: string;
  a: string;
  score: number;
}

/** A turn's score for the words asked: each word once, what he said weighing more than the answer. */
function scoreOf(t: ChatTurn, q: readonly string[]): number {
  const said = new Set(words(t.q));
  const answered = new Set(words(t.a));
  const has = (set: Set<string>, term: string) => set.has(term) || [...set].some((x) => x.length > 4 && (x.startsWith(term) || term.startsWith(x)));
  let s = 0;
  for (const term of q) s += has(said, term) ? 2 : has(answered, term) ? 1 : 0;
  return s;
}

/**
 * The turns that best match, best first and newer first among equals. `month` ("2026-11") reads only that month. A turn
 * counts only when it has at least half the words asked for, so one common word doesn't bring back the whole year.
 */
export async function recall(log: ChatLog, query: string, month?: string): Promise<Recalled[]> {
  const q = [...new Set(words(query))];
  if (!q.length || !log.months || !log.month) return [];
  const all = await log.months();
  const months = month && MONTH.test(month) ? all.filter((m) => m === month) : all.slice(-RECALL_MONTHS).reverse();
  const need = Math.max(1, Math.ceil(q.length / 2));
  const hits: Recalled[] = [];
  for (const m of months) {
    for (const t of await log.month(m).catch(() => [])) {
      const score = scoreOf(t, q);
      if (score >= need) hits.push({ at: t.at, via: t.via, q: t.q, a: t.a, score });
    }
  }
  return hits.sort((a, b) => b.score - a.score || b.at.localeCompare(a.at)).slice(0, RECALL_HITS);
}

const cut = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/** The search as the model reads it: the day, where it was said, and both sides, cut short. */
export function recallText(hits: readonly Recalled[]): string {
  if (!hits.length) return "Nothing in our past conversations on that.";
  return hits.map((h) => `[${h.at.slice(0, 10)}, ${h.via}] Nikita: ${cut(h.q.replace(/\s+/g, " "), Q_MAX)}\nSkippy: ${cut(h.a.replace(/\s+/g, " "), A_MAX)}`).join("\n\n");
}
