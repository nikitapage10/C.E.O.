/**
 * GET /api/boiler-usage?span=month (day, week, month or all) or ?days=30 (#1142): the Boiler Room's Tokenomics tab. The Desk's passkey session only
 * (requireSession, before anything is read: 401 signed out, 403 cross-site, 503 not set up), like the room's other
 * private reads. It reads the usage ledger's day files (./meter.ts) for the window and this month, and the providers'
 * own totals (./admin.ts) and what is used outside the Function App (./outside.ts), and answers with the report (./aggregate.ts): dollars, tokens, models, feature ids and
 * plain-language flags. Never a prompt, an answer or a key; the ledger holds none.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { readTruth, type Truth } from "./admin.js";
import { buildReport, LEDGER_FROM, monthDays, readLine, spanDays, SPANS, windowDays, type UsageSpan } from "./aggregate.js";
import { usagePath, type UsageLine } from "./meter.js";
import { readOutside, type OutsideRead } from "./outside.js";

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
}

export interface UsageDeps {
  desk: DeskDeps;
  reader: UsageReader | null;
  env: Env;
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
    const [lines, truth, outside] = await Promise.all([Promise.all(want.map((d) => reader.day(d).catch(() => [] as UsageLine[]))).then((all) => all.flat()), reader.truth().catch(() => ({}) as Truth), reader.outside().catch(() => undefined)]);
    return send(buildReport(lines, truth, { now, days, ...(span && { span }), env: deps.env, ...(outside && { outside }) }));
  } catch {
    return send({ error: "unreadable" }, 502);
  }
}

export const usageRoute = {
  GET: (request: Request) => {
    const env = process.env;
    const blob = pickBlob(env);
    return usageGet(request, { desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() }, reader: blob ? new BlobUsageReader(blob) : null, env });
  },
};
