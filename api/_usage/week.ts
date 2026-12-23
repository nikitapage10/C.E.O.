/**
 * What is left of Claude's week (the Tokenomics tab). No website can ask Claude how much of the Max plan's week is
 * used, but the Claude app on his PC can read it. A daily task there keeps the number in a small file, and the render
 * queue's status file, which the PC already sends here every two minutes (../_studio/kit.ts), carries it as
 * `claude_week`: { used, resetsAt, at }. The newest reading wins and is shown as it was read, with its age. Without one,
 * Nikita types the two things Claude's own Settings page shows: the percent used and when it resets. From then on the
 * threads' readings (./outside.ts) carry it forward as an estimate: how many dollars at list price one percent came to,
 * against what the threads have used since. With nothing to learn from yet, the tab shows what he typed and says when.
 * Kept in the private store as `desk/usage/claude-week.json`.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import { claudeReport, type OutsideKept } from "./outside.js";

export const WEEK_PATH = "desk/usage/claude-week.json";
export const WEEK_MS = 7 * 86_400_000;
/** How many readings are kept: about two months of one a day. */
const LOG_MAX = 60;
/** Readings closer together than this aren't both written down. */
const LOG_EVERY = 3_600_000;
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
  /** Read by the Claude app on his PC; absent when he typed it. */
  from?: "pc";
  /** The readings before and including this one, oldest first, for the week's line and to learn a rate from. */
  log?: WeekReading[];
}

export interface WeekReading {
  at: number;
  used: number;
  resetsAt: number;
  total: number;
}

/** A reading of Claude's own number, and when it was taken (ms). */
export interface PcWeek {
  used: number;
  resetsAt: number;
  at: number;
}

export interface ClaudeWeek {
  /** "said": as he typed it or the PC read it. "estimate": carried forward from it. "ask": nothing typed for this week, and no rate yet. */
  state: "said" | "estimate" | "ask";
  /** Percent of the week left, 0 to 100. */
  left: number | null;
  saidAt: number | null;
  /** Where that number came from. */
  from: "you" | "pc" | null;
  resetsAt: number | null;
  /** The threads' value this week (the last seven days when no reset is known). */
  usd: number;
  /** This week's readings, oldest first: when, and the percent used. */
  readings: { at: number; used: number }[];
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

/** The status file the render PC sends, inside the Studio's kit. */
export const PC_STATUS_PATH = "studio/kit/out/pc-status.json";

/** The PC's reading out of its status file, or null when there is none that makes sense. */
export function readPcWeek(status: unknown, now: number): PcWeek | null {
  const w = status && typeof status === "object" ? (status as Record<string, unknown>).claude_week : null;
  if (!w || typeof w !== "object") return null;
  const { used, resetsAt, at } = w as Record<string, unknown>;
  if (typeof at !== "number" || !(at > now - 2 * WEEK_MS && at <= now + 300_000)) return null;
  const said = readWeekInput({ used, resetsAt }, at);
  return said && { ...said, at };
}

const totalOf = (claude: Claude) => Object.values(claude?.threads ?? {}).reduce((s, t) => s + t.usd, 0);

/** The threads since a moment, by whole UTC days; `whole` when no older thread's share is missing. */
function since(claude: Claude, start: number, now: number): { usd: number; whole: boolean } {
  const days: string[] = [];
  for (let at = Date.parse(new Date(start).toISOString().slice(0, 10)); at <= now; at += 86_400_000) days.push(new Date(at).toISOString().slice(0, 10));
  const r = claudeReport(claude, days);
  return { usd: r?.usd ?? 0, whole: !!r && !r.undated };
}

const entry = ({ at, used, resetsAt, total }: WeekReading): WeekReading => ({ at, used, resetsAt, total });
const sameWeek = (a: number, b: number) => Math.abs(a - b) < 86_400_000;
const logOf = (kept: WeekKept | null): WeekReading[] => kept?.log ?? (kept ? [entry(kept)] : []);

/** A reading, with the rate it teaches: against the first one in the same week, else against the week so far. */
export function nextWeek(cur: WeekKept | null, said: { used: number; resetsAt: number }, claude: Claude, now: number): WeekKept {
  const total = totalOf(claude);
  let perPct = cur?.perPct ?? null;
  const log = logOf(cur);
  const first = log.find((l) => sameWeek(l.resetsAt, said.resetsAt));
  const more = first ? { pct: said.used - first.used, usd: total - first.total } : null;
  const week = since(claude, said.resetsAt - WEEK_MS, now);
  if (more && more.pct >= LEARN_PCT && more.usd > 0) perPct = more.usd / more.pct;
  else if (said.used >= LEARN_PCT && week.whole && week.usd > 0) perPct = week.usd / said.used;
  const next = { at: now, ...said, total };
  return { ...next, perPct, log: [...log, next].slice(-LOG_MAX) };
}

/**
 * What is known of the week: the PC's reading when it is newer than what is kept, else what is kept. Each daily reading is
 * written down once, so most reads of the tab write nothing.
 */
export async function readWeek(blob: BlobBackend, claude: Claude, now: number): Promise<WeekKept | null> {
  const [kept, status] = await Promise.all([readJson<WeekKept | null>(blob, WEEK_PATH, null), readJson<unknown>(blob, PC_STATUS_PATH, null).catch(() => null)]);
  const pc = readPcWeek(status, now);
  if (!pc || (kept && kept.at >= pc.at)) return kept;
  const next = (cur: WeekKept | null): WeekKept => ({ ...nextWeek(cur, { used: pc.used, resetsAt: pc.resetsAt }, claude, pc.at), from: "pc" });
  if (!kept || kept.from !== "pc" || pc.at - kept.at >= LOG_EVERY) {
    await updateJson<WeekKept | null, null>(blob, WEEK_PATH, null, (cur) => ({ next: cur && cur.at >= pc.at ? null : next(cur), result: null })).catch(() => null);
  }
  return next(kept);
}

export function saveWeek(blob: BlobBackend, said: { used: number; resetsAt: number }, claude: Claude, now: number): Promise<null> {
  return updateJson<WeekKept | null, null>(blob, WEEK_PATH, null, (cur) => ({ next: nextWeek(cur, said, claude, now), result: null }));
}

export function claudeWeek(kept: WeekKept | null, claude: Claude, now: number): ClaudeWeek | null {
  if (!kept) return claude ? { state: "ask", left: null, saidAt: null, from: null, resetsAt: null, usd: since(claude, now - WEEK_MS + 86_400_000, now).usd, readings: [] } : null;
  const weeksOn = now < kept.resetsAt ? 0 : Math.floor((now - kept.resetsAt) / WEEK_MS) + 1;
  const resetsAt = kept.resetsAt + weeksOn * WEEK_MS;
  const usd = since(claude, resetsAt - WEEK_MS, now).usd;
  const readings = logOf(kept).filter((l) => sameWeek(l.resetsAt, resetsAt)).map(({ at, used }) => ({ at, used }));
  const base = { saidAt: kept.at, from: kept.from ?? ("you" as const), resetsAt, usd, readings };
  const left = (used: number) => Math.round(Math.min(100, Math.max(0, 100 - used)));
  if (weeksOn) return kept.perPct ? { state: "estimate", left: left(usd / kept.perPct), ...base } : { state: "ask", left: null, ...base };
  // Claude's own number stands as it was read: it counts more than the threads do.
  const more = kept.from === "pc" ? 0 : totalOf(claude) - kept.total;
  return kept.perPct && more > 0 ? { state: "estimate", left: left(kept.used + more / kept.perPct), ...base } : { state: "said", left: left(kept.used), ...base };
}
