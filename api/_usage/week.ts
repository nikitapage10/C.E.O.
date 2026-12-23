/**
 * What is left of Claude's week (the Tokenomics tab). Claude tells no program outside itself how much of the Max plan's
 * week is used, so Nikita types the two things Claude's own Settings page shows: the percent used and when it resets.
 * From then on the threads' readings (./outside.ts) carry it forward as an estimate: how many dollars at list price one
 * percent came to, learned from what he types, against what the threads have used since. With nothing to learn from yet,
 * the tab shows what he typed and says when. Kept in the private store as `desk/usage/claude-week.json`.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import { claudeReport, type OutsideKept } from "./outside.js";

export const WEEK_PATH = "desk/usage/claude-week.json";
export const WEEK_MS = 7 * 86_400_000;
/** The least change in percent worth learning a rate from: under it, rounding is most of the number. */
const LEARN_PCT = 5;

export interface WeekKept {
  /** When he typed it, the percent used he read, and the reset it named (ms). */
  at: number;
  used: number;
  resetsAt: number;
  /** All the threads' value at that moment, to count from. */
  total: number;
  /** Dollars at list price to one percent, when it could be learned. */
  perPct: number | null;
}

export interface ClaudeWeek {
  /** "said": as he typed it. "estimate": carried forward from it. "ask": nothing typed for this week, and no rate yet. */
  state: "said" | "estimate" | "ask";
  /** Percent of the week left, 0 to 100. */
  left: number | null;
  saidAt: number | null;
  resetsAt: number | null;
  /** The threads' value this week (the last seven days when no reset is known). */
  usd: number;
}

type Claude = OutsideKept["claude"];

/** The percent used (0 to 100) and a reset within the coming week, or null. */
export function readWeekInput(raw: unknown, now: number): { used: number; resetsAt: number } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { used, resetsAt, ...rest } = raw as Record<string, unknown>;
  if (Object.keys(rest).length || typeof used !== "number" || !(used >= 0 && used <= 100)) return null;
  if (typeof resetsAt !== "number" || !(resetsAt > now && resetsAt <= now + WEEK_MS + 3_600_000)) return null;
  return { used, resetsAt };
}

const totalOf = (claude: Claude) => Object.values(claude?.threads ?? {}).reduce((s, t) => s + t.usd, 0);

/** The threads since a moment, by whole UTC days; `whole` when no older thread's share is missing. */
function since(claude: Claude, start: number, now: number): { usd: number; whole: boolean } {
  const days: string[] = [];
  for (let at = Date.parse(new Date(start).toISOString().slice(0, 10)); at <= now; at += 86_400_000) days.push(new Date(at).toISOString().slice(0, 10));
  const r = claudeReport(claude, days);
  return { usd: r?.usd ?? 0, whole: !!r && !r.undated };
}

/** What he typed, with the rate it teaches: against his last entry in the same week, else against the week so far. */
export function nextWeek(cur: WeekKept | null, said: { used: number; resetsAt: number }, claude: Claude, now: number): WeekKept {
  const total = totalOf(claude);
  let perPct = cur?.perPct ?? null;
  const more = cur && Math.abs(cur.resetsAt - said.resetsAt) < 86_400_000 ? { pct: said.used - cur.used, usd: total - cur.total } : null;
  const week = since(claude, said.resetsAt - WEEK_MS, now);
  if (more && more.pct >= LEARN_PCT && more.usd > 0) perPct = more.usd / more.pct;
  else if (said.used >= LEARN_PCT && week.whole && week.usd > 0) perPct = week.usd / said.used;
  return { at: now, ...said, total, perPct };
}

export const readWeek = (blob: BlobBackend): Promise<WeekKept | null> => readJson<WeekKept | null>(blob, WEEK_PATH, null);

export function saveWeek(blob: BlobBackend, said: { used: number; resetsAt: number }, claude: Claude, now: number): Promise<null> {
  return updateJson<WeekKept | null, null>(blob, WEEK_PATH, null, (cur) => ({ next: nextWeek(cur, said, claude, now), result: null }));
}

export function claudeWeek(kept: WeekKept | null, claude: Claude, now: number): ClaudeWeek | null {
  if (!kept) return claude ? { state: "ask", left: null, saidAt: null, resetsAt: null, usd: since(claude, now - WEEK_MS + 86_400_000, now).usd } : null;
  const weeksOn = now < kept.resetsAt ? 0 : Math.floor((now - kept.resetsAt) / WEEK_MS) + 1;
  const resetsAt = kept.resetsAt + weeksOn * WEEK_MS;
  const usd = since(claude, resetsAt - WEEK_MS, now).usd;
  const base = { saidAt: kept.at, resetsAt, usd };
  const left = (used: number) => Math.round(Math.min(100, Math.max(0, 100 - used)));
  if (weeksOn) return kept.perPct ? { state: "estimate", left: left(usd / kept.perPct), ...base } : { state: "ask", left: null, ...base };
  const more = totalOf(claude) - kept.total;
  return kept.perPct && more > 0 ? { state: "estimate", left: left(kept.used + more / kept.perPct), ...base } : { state: "said", left: left(kept.used), ...base };
}
