/**
 * GET /api/boiler-usage?span=month (day, week, month or all) or ?days=30 (#1142): the Boiler Room's Tokenomics tab. The Desk's passkey session only
 * (requireSession, before anything is read: 401 signed out, 403 cross-site, 503 not set up), like the room's other
 * private reads. It reads the usage ledger's day files (./meter.ts) for the window and this month, and the providers'
 * own totals (./admin.ts) and what is used outside the Function App (./outside.ts), and answers with the report (./aggregate.ts): dollars, tokens, models, feature ids and
 * plain-language flags. POST { claudeWeek: { used, resetsAt } } in the same session keeps what he read about Claude's
 * week (./week.ts). ElevenLabs' plan is read live, so what is left is its own number now. Never a prompt, an answer or a key; the ledger holds none.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { readTruth, type Truth } from "./admin.js";
import { buildReport, LEDGER_FROM, monthDays, readLine, spanDays, SPANS, windowDays, type UsageSpan } from "./aggregate.js";
import { usagePath, type UsageLine } from "./meter.js";
import { creditsReader, type ElevenCredits } from "../_skippy/voice.js";
import { readOutside, type OutsideRead } from "./outside.js";
import { readWeekInput, saveWeek } from "./week.js";

type Env = Record<string, string | undefined>;

export const DAYS_DEFAULT = 30;
export const DAYS_MAX = 90;

/** The window asked for: 1 to 90 days, 30 when unsaid or unreadable. */
export function daysOf(raw: string | null): number {
  const n = Number(raw);
  return raw && Number.isInteger(n) && n >= 1 ? Math.min(n, DAYS_MAX) : DAYS_DEFAULT;
}

/** The span asked for by name, or null when none was. */
export const spanOf = (raw: string | null): UsageSpan | null => SPANS.find((s) => s === raw) ?? null;

/** Where the route reads from: the private store, or fakes in tests. */
export interface UsageReader {
  day(day: string): Promise<UsageLine[]>;
  truth(): Promise<Truth>;
  /** What is used outside the Function App (./outside.ts). */
  outside(): Promise<OutsideRead>;
  /** Keeps what he typed about Claude's week. */
  week(said: { used: number; resetsAt: number }, now: number): Promise<void>;
}

export class BlobUsageReader implements UsageReader {
  constructor(private readonly blob: BlobBackend) {}
  async day(day: string): Promise<UsageLine[]> {
    const found = await this.blob.get(usagePath(day));
    if (!found) return [];
    const text = await new Response(found.stream).text();
    return text.split("\n").flatMap((raw) => {
      const l = raw.trim() ? readLine(raw) : null;
      return l ? [l] : [];
    });
  }
  truth(): Promise<Truth> {
    return readTruth(this.blob);
  }
  outside(): Promise<OutsideRead> {
    return readOutside(this.blob);
  }
  async week(said: { used: number; resetsAt: number }, now: number): Promise<void> {
    await saveWeek(this.blob, said, (await readOutside(this.blob)).claude, now);
  }
}

export interface UsageDeps {
  desk: DeskDeps;
  reader: UsageReader | null;
  env: Env;
  /** ElevenLabs' plan as it stands now; null when it doesn't answer. */
  credits?: () => Promise<ElevenCredits | null>;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
}

export async function usageGet(request: Request, deps: UsageDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const send = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  if (!deps.reader) return send({ error: "not-set-up" }, 503);
  const now = deps.desk.now;
  const asked = new URL(request.url).searchParams;
  const days = daysOf(asked.get("days"));
  const span = spanOf(asked.get("span"));
  // The ledger has no file before its first day, so none is asked for.
  const window = span ? spanDays(now, span).filter((d) => d >= LEDGER_FROM) : windowDays(now, days);
  const want = [...new Set([...window, ...monthDays(now)])];
  try {
    const reader = deps.reader;
    const [lines, truth, outside, plan] = await Promise.all([Promise.all(want.map((d) => reader.day(d).catch(() => [] as UsageLine[]))).then((all) => all.flat()), reader.truth().catch(() => ({}) as Truth), reader.outside().catch(() => undefined), deps.credits?.().catch(() => null) ?? null]);
    if (plan && outside?.eleven) outside.eleven = { ...outside.eleven, plan };
    return send(buildReport(lines, truth, { now, days, ...(span && { span }), env: deps.env, ...(outside && { outside }) }));
  } catch {
    return send({ error: "unreadable" }, 502);
  }
}

export async function usagePost(request: Request, deps: UsageDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const send = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  if (!deps.reader) return send({ error: "not-set-up" }, 503);
  const text = await request.text().catch(() => "");
  let body: unknown = null;
  try {
    body = text.length <= 500 ? JSON.parse(text) : null;
  } catch {
    // Not JSON: refused below.
  }
  const said = body && typeof body === "object" && Object.keys(body).length === 1 ? readWeekInput((body as Record<string, unknown>).claudeWeek, deps.desk.now) : null;
  if (!said) return send({ error: "shape" }, 400);
  try {
    await deps.reader.week(said, deps.desk.now);
    return send({ ok: true });
  } catch {
    return send({ error: "not-kept" }, 502);
  }
}

function live(): UsageDeps {
  const env = process.env;
  const blob = pickBlob(env);
  const eleven = env.ELEVENLABS_API_KEY?.trim();
  return { desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() }, reader: blob ? new BlobUsageReader(blob) : null, env, ...(eleven && { credits: creditsReader(eleven) }) };
}

export const usageRoute = {
  GET: (request: Request) => usageGet(request, live()),
  POST: (request: Request) => usagePost(request, live()),
};
