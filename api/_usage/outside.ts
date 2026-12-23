/**
 * AI usage the Function App never sees (#1359, the Tokenomics tab), kept in the private store as
 * `desk/usage/outside.json` and sent in by the project's threads (./feed.ts):
 *
 *   studio   The Studio's image calls, which its threads make straight to OpenAI: each day's calls and tokens by model,
 *            from the token counts OpenAI answered with. Priced here (./prices.ts) and counted with the rest of the
 *            API dollars. A day sent again replaces that day, so nothing counts twice.
 *   claude   The project's Claude threads, which run on Nikita's Claude plan. Each thread's running totals as Claude Code
 *            reports them, with what the same tokens would cost at list price. Nothing is billed by the token, so these
 *            dollars are a value and stay apart from the spend. A thread only reports its total so far, so the days
 *            before the first reading can't be split; from then on each reading adds what changed since the last.
 *
 * ElevenLabs' credits come from ElevenLabs itself (./eleven.ts). Titles are private and stay behind the passkey. Never a
 * prompt, an answer or a key.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import type { ElevenCredits } from "../_skippy/voice.js";
import { readEleven, type ElevenKept } from "./eleven.js";
import type { UsageLine } from "./meter.js";
import { priceCall, type Tokens } from "./prices.js";
import { readWeek, type WeekKept } from "./week.js";

export const OUTSIDE_PATH = "desk/usage/outside.json";
export const STUDIO_FEATURE = "studio.images";

/** One day's Studio image calls on one model. `imageIn` is part of `tokensIn`; `uncounted` calls had no token count. */
export interface StudioDay {
  day: string;
  model: string;
  calls: number;
  uncounted: number;
  tokensIn: number;
  imageIn: number;
  cacheRead: number;
  tokensOut: number;
}

/** One Claude thread's running totals. */
export interface ClaudeThread {
  id: string;
  title: string;
  model: string;
  created: string;
  last: string;
  tokensIn: number;
  tokensOut: number;
  cacheRead: number;
  cacheWrite: number;
  /** What the tokens would cost at list price. */
  usd: number;
}

/** What the threads added on one day. `by`: thread by thread (days kept before #1360 have only the sum). */
export interface GrowthDay {
  usd: number;
  tokens: number;
  by?: Record<string, { usd: number; tokens: number; out: number }>;
}

export interface OutsideKept {
  studio: { at: number; rows: StudioDay[] } | null;
  claude: { at: number; since: number; threads: Record<string, ClaudeThread>; growth: Record<string, GrowthDay> } | null;
}

export interface OutsideRead {
  studioLines: UsageLine[];
  studio: { at: number; calls: number; uncounted: number } | null;
  claude: OutsideKept["claude"];
  eleven: ElevenKept | null;
  /** What he last typed about Claude's week (./week.ts). */
  week?: WeekKept | null;
}

const NONE: OutsideKept = { studio: null, claude: null };
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MODEL = /^[a-z0-9][a-z0-9.-]{0,79}$/i;
const MAX_ROWS = 2_000;
const MAX_THREADS = 2_000;
const r6 = (n: number) => Math.round(n * 1e6) / 1e6;
const allTokens = (t: Pick<ClaudeThread, "tokensIn" | "tokensOut" | "cacheRead" | "cacheWrite">) => t.tokensIn + t.tokensOut + t.cacheRead + t.cacheWrite;

/* ── reading what is sent ── */

type Json = Record<string, unknown>;
const count = (v: unknown): number | null => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : null);
const time = (v: unknown): string | null => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
const realDay = (v: unknown): v is string => typeof v === "string" && DAY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

function readStudioRow(raw: unknown): StudioDay | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Json;
  const [calls, uncounted, tokensIn, imageIn, cacheRead, tokensOut] = [r.calls, r.uncounted, r.tokensIn, r.imageIn, r.cacheRead, r.tokensOut].map(count);
  if (!realDay(r.day) || typeof r.model !== "string" || !MODEL.test(r.model)) return null;
  if (calls == null || uncounted == null || tokensIn == null || imageIn == null || cacheRead == null || tokensOut == null) return null;
  if (uncounted > calls || imageIn > tokensIn) return null;
  return { day: r.day, model: r.model, calls, uncounted, tokensIn, imageIn, cacheRead, tokensOut };
}

function readThread(raw: unknown): ClaudeThread | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Json;
  const [tokensIn, tokensOut, cacheRead, cacheWrite] = [r.tokensIn, r.tokensOut, r.cacheRead, r.cacheWrite].map(count);
  const created = time(r.created);
  const last = time(r.last);
  if (typeof r.id !== "string" || !/^[A-Za-z0-9]{8,60}$/.test(r.id) || typeof r.title !== "string" || typeof r.model !== "string" || !MODEL.test(r.model)) return null;
  if (tokensIn == null || tokensOut == null || cacheRead == null || cacheWrite == null || !created || !last) return null;
  if (typeof r.usd !== "number" || !Number.isFinite(r.usd) || r.usd < 0 || r.usd > 1e6) return null;
  // eslint-disable-next-line no-control-regex
  return { id: r.id, title: r.title.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 120) || "Untitled thread", model: r.model, created, last, tokensIn, tokensOut, cacheRead, cacheWrite, usd: r6(r.usd) };
}

/** A list where every entry must read, or null: a half-read batch would leave a quiet gap. */
function all<T>(raw: unknown, max: number, read: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > max) return null;
  const out = raw.map(read);
  return out.every((x) => x !== null) ? (out as T[]) : null;
}
export const readStudioRows = (raw: unknown) => all(raw, MAX_ROWS, readStudioRow);
export const readThreads = (raw: unknown) => all(raw, MAX_THREADS, readThread);

/* ── keeping it ── */

/** The Studio's days with the ones sent laid over them, whole days at a time. */
export function mergeStudio(cur: OutsideKept["studio"], rows: StudioDay[], now: number): NonNullable<OutsideKept["studio"]> {
  const sent = new Set(rows.map((r) => r.day));
  return { at: now, rows: [...(cur?.rows ?? []).filter((r) => !sent.has(r.day)), ...rows].sort((a, b) => a.day.localeCompare(b.day)) };
}

/**
 * The threads with the ones sent laid over them, and what changed since the last reading put on today. A thread seen for
 * the first time counts as today's change only when it was started after the last reading; an older one was simply
 * missed, and its past can't be dated. A total never goes back down.
 */
export function mergeThreads(cur: OutsideKept["claude"], sent: ClaudeThread[], now: number): NonNullable<OutsideKept["claude"]> {
  const threads = { ...cur?.threads };
  const day = new Date(now).toISOString().slice(0, 10);
  let usd = 0;
  let tokens = 0;
  const by = { ...cur?.growth[day]?.by };
  for (const t of sent) {
    const had = threads[t.id];
    if (had && allTokens(t) < allTokens(had)) continue;
    if (had || (cur && Date.parse(t.created) >= cur.at)) {
      const more = { usd: Math.max(0, t.usd - (had?.usd ?? 0)), tokens: allTokens(t) - (had ? allTokens(had) : 0), out: Math.max(0, t.tokensOut - (had?.tokensOut ?? 0)) };
      usd += more.usd;
      tokens += more.tokens;
      const was = by[t.id] ?? { usd: 0, tokens: 0, out: 0 };
      if (more.tokens > 0) by[t.id] = { usd: r6(was.usd + more.usd), tokens: was.tokens + more.tokens, out: was.out + more.out };
    }
    threads[t.id] = t;
  }
  const growth = { ...cur?.growth };
  if (cur) growth[day] = { usd: r6((growth[day]?.usd ?? 0) + usd), tokens: (growth[day]?.tokens ?? 0) + tokens, by };
  return { at: now, since: cur?.since ?? now, threads, growth };
}

export async function saveOutside(blob: BlobBackend, sent: { studio?: StudioDay[]; threads?: ClaudeThread[] }, now: number): Promise<{ threads: number; studioDays: number }> {
  return updateJson<OutsideKept, { threads: number; studioDays: number }>(blob, OUTSIDE_PATH, NONE, (cur) => {
    const next: OutsideKept = {
      studio: sent.studio ? mergeStudio(cur.studio, sent.studio, now) : cur.studio,
      claude: sent.threads ? mergeThreads(cur.claude, sent.threads, now) : cur.claude,
    };
    return { next, result: { threads: Object.keys(next.claude?.threads ?? {}).length, studioDays: new Set(next.studio?.rows.map((r) => r.day)).size } };
  });
}

/* ── reading it back for the report ── */

/** The Studio's days as ledger lines, each summing its day's calls. */
export function studioLines(rows: readonly StudioDay[]): UsageLine[] {
  return rows.map((r) => {
    const t: Tokens = { tokensIn: r.tokensIn, imageIn: r.imageIn, tokensOut: r.tokensOut, cacheRead: r.cacheRead, cacheWrite: 0, searches: 0 };
    return { at: Date.parse(`${r.day}T12:00:00Z`), provider: "openai", model: r.model, feature: STUDIO_FEATURE, ...t, usd: r6(priceCall("openai", r.model, t)), ms: 0, ok: true, calls: r.calls };
  });
}

export async function readOutside(blob: BlobBackend, now = Date.now()): Promise<OutsideRead> {
  const [kept, eleven] = await Promise.all([readJson<OutsideKept>(blob, OUTSIDE_PATH, NONE), readEleven(blob).catch(() => null)]);
  const week = await readWeek(blob, kept.claude ?? null, now).catch(() => null);
  const rows = kept.studio?.rows ?? [];
  return {
    studioLines: studioLines(rows),
    studio: kept.studio ? { at: kept.studio.at, calls: rows.reduce((s, r) => s + r.calls, 0), uncounted: rows.reduce((s, r) => s + r.uncounted, 0) } : null,
    claude: kept.claude ?? null,
    eleven,
    week,
  };
}

/** How many threads the report names; the rest are summed. */
export const TOP_THREADS = 12;

export interface ClaudeReport {
  /** The latest reading, and the first (days can be told apart only from then on). */
  at: number;
  since: number;
  /** The first thread's start. */
  from: string;
  /** The threads that can be put in the window, and what they used in it: written, and everything else (read). */
  count: number;
  usd: number;
  written: number;
  read: number;
  top: Pick<ClaudeThread, "id" | "title" | "model" | "created" | "last" | "usd" | "tokensOut">[];
  /** Threads that ran in the window but began before it, before days could be told apart: their share isn't known. */
  undated: number;
  /** The window's days with a reading, and what changed since the reading before. */
  growth: { day: string; usd: number; tokens: number }[];
}

/**
 * The threads over the window. A thread begun inside it counts whole; an older one counts what its readings added on the
 * window's days. What an older thread used before the first reading has no day, so it is only said to be missing.
 */
export function claudeReport(kept: OutsideKept["claude"], days: readonly string[]): ClaudeReport | null {
  const threads = Object.values(kept?.threads ?? {});
  if (!kept || !threads.length) return null;
  const start = days[0] ?? "";
  const since = new Date(kept.since).toISOString().slice(0, 10);
  const used = threads.flatMap((t) => {
    if (t.created.slice(0, 10) >= start) return [{ t, usd: t.usd, out: t.tokensOut, tokens: allTokens(t) }];
    const u = { t, usd: 0, out: 0, tokens: 0 };
    for (const day of days) {
      const g = kept.growth[day]?.by?.[t.id];
      if (g) {
        u.usd += g.usd;
        u.out += g.out;
        u.tokens += g.tokens;
      }
    }
    return u.tokens > 0 ? [u] : [];
  });
  const sum = (f: (u: (typeof used)[number]) => number) => used.reduce((s, u) => s + f(u), 0);
  const written = sum((u) => u.out);
  return {
    at: kept.at,
    since: kept.since,
    from: threads.reduce((a, t) => (t.created < a ? t.created : a), threads[0]!.created),
    count: used.length,
    usd: r6(sum((u) => u.usd)),
    written,
    read: sum((u) => u.tokens) - written,
    top: [...used].sort((a, b) => b.usd - a.usd).slice(0, TOP_THREADS).map(({ t, usd, out }) => ({ id: t.id, title: t.title, model: t.model, created: t.created, last: t.last, usd: r6(usd), tokensOut: out })),
    undated: start <= since ? threads.filter((t) => t.created.slice(0, 10) < start && t.last.slice(0, 10) >= start && t.last.slice(0, 10) <= since).length : 0,
    growth: days.flatMap((day) => (kept.growth[day] ? [{ day, usd: kept.growth[day].usd, tokens: kept.growth[day].tokens }] : [])),
  };
}

export interface ElevenReport {
  /** "ok": ElevenLabs' own numbers are in; "refused": the last read was turned away (older days may still be here). */
  state: "ok" | "refused";
  permission: boolean;
  status?: number;
  pulledAt: number;
  plan: ElevenCredits | null;
  /** Credits spent this month and over the window. */
  month: number;
  total: number;
  /** Credits a day over the last seven whole days, for how long the rest will last. */
  perDay: number;
  byProduct: { product: string; credits: number }[];
  byDay: { day: string; credits: number }[];
}

export function elevenReport(kept: ElevenKept | null, days: readonly string[], month: readonly string[], lastWeek: readonly string[]): ElevenReport | null {
  if (!kept) return null;
  const dayTotal = (day: string) => Math.round(Object.values(kept.days[day] ?? {}).reduce((s, n) => s + n, 0));
  const products = new Map<string, number>();
  for (const d of days) for (const [p, n] of Object.entries(kept.days[d] ?? {})) products.set(p, (products.get(p) ?? 0) + n);
  const byDay = days.map((day) => ({ day, credits: dayTotal(day) }));
  return {
    state: kept.ok ? "ok" : "refused",
    permission: kept.permission === true,
    ...(kept.status !== undefined && { status: kept.status }),
    pulledAt: kept.pulledAt,
    plan: kept.plan,
    month: month.reduce((s, d) => s + dayTotal(d), 0),
    perDay: Math.round(lastWeek.reduce((s, d) => s + dayTotal(d), 0) / Math.max(1, lastWeek.length)),
    total: byDay.reduce((s, d) => s + d.credits, 0),
    byProduct: [...products].map(([product, n]) => ({ product, credits: Math.round(n) })).sort((a, b) => b.credits - a.credits),
    byDay,
  };
}
