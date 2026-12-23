/**
 * The factory hall's threads (#1372): what each Claude thread says it is doing, for the Foundry page's belt. The site
 * can't read a thread, so a thread sends its own checklist whenever it changes (scripts/foundry-line.mjs, the feed key,
 * through POST /api/usage-feed as `{ line: [...] }`). Kept in the private store as `desk/foundry/line.json`.
 *
 * GET /api/foundry-line answers a passkey session only (401 signed out, 403 cross-site, 503 not set up): the threads with
 * their steps, and beside each its model and usage from Tokenomics' own thread totals (api/_usage/outside.ts). Titles and
 * steps are Nikita's private words, so they never leave the passkey. Never a prompt, an answer or a key.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { readJson, updateJson } from "../_haven/json.js";
import { readOutside, type OutsideKept } from "../_usage/outside.js";

export const LINE_PATH = "desk/foundry/line.json";
/** A thread that hasn't said anything for this long leaves the store. */
export const LINE_KEEP_MS = 14 * 86_400_000;
const MAX_SENT = 100;
const MAX_STEPS = 24;
const MAX_LOG = 80;

export type StepState = "done" | "now" | "todo";
export type LineState = "working" | "waiting" | "done";
export interface LineStep {
  s: StepState;
  t: string;
}
/** What a thread sends. */
export interface LineSent {
  id: string;
  title: string;
  state: LineState;
  steps: LineStep[];
  issue?: number;
  model?: string;
  usd?: number;
}
/** What is kept: the last word, when it was first heard from, and how many steps were done when (for the replay). */
export interface LineThread extends LineSent {
  first: number;
  at: number;
  log: [at: number, done: number, of: number][];
}
/** The last sign of a thread at work in the repo (scripts/foundry-beat.mjs): when, since when, and in which rooms. */
export interface LineBeat {
  at: number;
  first: number;
  rooms: string[];
}
export interface LineKept {
  threads: Record<string, LineThread>;
  beats?: Record<string, LineBeat>;
}
const NONE: LineKept = { threads: {} };

/* ── reading what is sent ── */

// eslint-disable-next-line no-control-regex
const plain = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

function readOne(raw: unknown): LineSent | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const title = plain(r.title, 120);
  if (typeof r.id !== "string" || !/^[A-Za-z0-9]{8,60}$/.test(r.id) || !title) return null;
  if (r.state !== "working" && r.state !== "waiting" && r.state !== "done") return null;
  if (!Array.isArray(r.steps) || r.steps.length > MAX_STEPS) return null;
  const steps: LineStep[] = [];
  for (const x of r.steps as unknown[]) {
    const s = (x as Record<string, unknown> | null)?.s;
    const t = plain((x as Record<string, unknown> | null)?.t, 240);
    if ((s !== "done" && s !== "now" && s !== "todo") || !t) return null;
    steps.push({ s, t });
  }
  if (r.issue !== undefined && !(Number.isSafeInteger(r.issue) && (r.issue as number) > 0)) return null;
  if (r.model !== undefined && !(typeof r.model === "string" && /^[a-z0-9][a-z0-9.-]{0,79}$/i.test(r.model))) return null;
  if (r.usd !== undefined && !(typeof r.usd === "number" && Number.isFinite(r.usd) && r.usd >= 0 && r.usd < 1e6)) return null;
  return { id: r.id, title, state: r.state, steps, ...(r.issue !== undefined && { issue: r.issue as number }), ...(r.model !== undefined && { model: r.model as string }), ...(r.usd !== undefined && { usd: r.usd as number }) };
}

/** Every entry must read, or none is kept. */
export function readLine(raw: unknown): LineSent[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_SENT) return null;
  const out = raw.map(readOne);
  return out.every((x) => x !== null) ? (out as LineSent[]) : null;
}

/* ── keeping it ── */

export function mergeLine(cur: LineKept, sent: readonly LineSent[], now: number): LineKept {
  const threads: Record<string, LineThread> = {};
  for (const [id, t] of Object.entries(cur.threads)) if (now - t.at < LINE_KEEP_MS) threads[id] = t;
  for (const s of sent) {
    const had = threads[s.id];
    const done = s.steps.filter((x) => x.s === "done").length;
    const last = had?.log.at(-1);
    const log = had?.log ?? [];
    const same = last && last[1] === done && last[2] === s.steps.length;
    // What an update leaves out (the issue, the model, the usage) stays as it was; usage never goes back down.
    threads[s.id] = { ...had, ...s, ...(had?.usd !== undefined && { usd: Math.max(had.usd, s.usd ?? 0) }), first: had?.first ?? now, at: now, log: same ? log : [...log, [now, done, s.steps.length] as [number, number, number]].slice(-MAX_LOG) };
  }
  return { ...cur, threads };
}

/** `{ id, rooms }`, or null when it doesn't read. */
export function readBeat(raw: unknown): { id: string; rooms: string[] } | null {
  const r = raw as { id?: unknown; rooms?: unknown } | null;
  if (!r || typeof r !== "object" || typeof r.id !== "string" || !/^[A-Za-z0-9]{8,60}$/.test(r.id)) return null;
  if (!Array.isArray(r.rooms) || r.rooms.length > 4 || !r.rooms.every((x) => typeof x === "string" && /^[a-z][a-z-]{1,19}$/.test(x))) return null;
  return { id: r.id, rooms: r.rooms as string[] };
}
/** Signs further apart than this are two rounds of work. */
const ROUND_MS = 2 * 3_600_000;
const MAX_BEATS = 200;
export function mergeBeat(cur: LineKept, sent: { id: string; rooms: string[] }, now: number): LineKept {
  const kept = Object.entries(cur.beats ?? {}).filter(([id, b]) => id !== sent.id && now - b.at < LINE_KEEP_MS).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_BEATS - 1);
  const had = cur.beats?.[sent.id], same = had && now - had.at < ROUND_MS;
  return { ...cur, beats: { ...Object.fromEntries(kept), [sent.id]: { at: now, first: same ? had.first : now, rooms: sent.rooms.length || !same ? sent.rooms : had.rooms } } };
}
export const saveBeat = (blob: BlobBackend, sent: { id: string; rooms: string[] }, now: number): Promise<true> =>
  updateJson<LineKept, true>(blob, LINE_PATH, NONE, (cur) => ({ next: mergeBeat(cur, sent, now), result: true }));

export async function saveLine(blob: BlobBackend, sent: readonly LineSent[], now: number): Promise<number> {
  return updateJson<LineKept, number>(blob, LINE_PATH, NONE, (cur) => {
    const next = mergeLine(cur, sent, now);
    return { next, result: Object.keys(next.threads).length };
  });
}

/* ── reading it back ── */

/** One thread as the hall shows it. */
export interface HallThread {
  id: string;
  title: string;
  state: LineState | null;
  steps: LineStep[];
  log: LineThread["log"];
  issue: number | null;
  model: string | null;
  /** What its tokens would cost at list price, and when that was read; null when never read. */
  usd: number | null;
  usdAt: number | null;
  tokens: number | null;
  started: number;
  /** When it last sent its steps; null when only its usage is known. */
  at: number | null;
  /** When it last showed it was at work in the repo, since when, and in which rooms; it needs no checklist for that. */
  beat?: LineBeat | null;
}
export interface HallRead {
  threads: HallThread[];
  /** What the threads used, day by day (UTC), from the first reading on. */
  days: { day: string; usd: number; by: { id: string; title: string; usd: number }[] }[];
  usageAt: number | null;
}

const SEEN_MS = 7 * 86_400_000;
const DAYS = 14;

/** The threads heard from in the last week, their steps and their usage together. */
export function hallRead(line: LineKept, claude: OutsideKept["claude"], now: number): HallRead {
  const threads: HallThread[] = [];
  const used = claude?.threads ?? {};
  for (const id of new Set([...Object.keys(line.threads), ...Object.keys(used), ...Object.keys(line.beats ?? {})])) {
    const l = line.threads[id], beat = line.beats?.[id] ?? null;
    const u = used[id];
    const last = Math.max(l?.at ?? 0, u ? Date.parse(u.last) : 0, beat?.at ?? 0);
    if (now - last > SEEN_MS) continue;
    // Its own word on usage counts when it is the higher one: a running total only grows.
    const own = l?.usd !== undefined && l.usd >= (u?.usd ?? 0);
    threads.push({
      id,
      title: l?.title ?? u?.title ?? "",
      state: l?.state ?? null,
      steps: l?.steps ?? [],
      log: l?.log ?? [],
      issue: l?.issue ?? null,
      model: l?.model ?? u?.model ?? null,
      usd: own ? l!.usd! : (u?.usd ?? null),
      usdAt: own ? l!.at : u ? (claude?.at ?? null) : null,
      tokens: u ? u.tokensIn + u.tokensOut + u.cacheRead + u.cacheWrite : null,
      started: u ? Date.parse(u.created) : (l?.first ?? beat!.first),
      at: l?.at ?? null,
      beat,
    });
  }
  const growth = claude?.growth ?? {};
  const days = Object.keys(growth)
    .sort()
    .slice(-DAYS)
    .map((day) => ({
      day,
      usd: growth[day]!.usd,
      by: Object.entries(growth[day]!.by ?? {})
        .map(([id, g]) => ({ id, title: used[id]?.title ?? "Untitled thread", usd: g.usd }))
        .sort((a, b) => b.usd - a.usd)
        .slice(0, 12),
    }));
  return { threads: threads.sort((a, b) => b.started - a.started), days, usageAt: claude?.at ?? null };
}

export interface LineDeps {
  desk: DeskDeps;
  blob: BlobBackend | null;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

export async function lineGet(request: Request, deps: LineDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const send = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  if (!deps.blob) return send({ error: "not-set-up" }, 503);
  try {
    const [line, outside] = await Promise.all([readJson<LineKept>(deps.blob, LINE_PATH, NONE), readOutside(deps.blob, deps.desk.now).catch(() => null)]);
    return send(hallRead(line, outside?.claude ?? null, deps.desk.now));
  } catch {
    return send({ error: "unreadable" }, 502);
  }
}

export const foundryLineRoute = {
  GET: (request: Request) => lineGet(request, { desk: { deskKey: process.env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(process.env), now: Date.now() }, blob: pickBlob(process.env) }),
};
