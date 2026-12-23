/**
 * POST /api/usage-feed (#1359): the project's threads send in the AI usage the Function App never sees. The feed key alone
 * (api/_site/roomkeys.ts), no query, one closed shape, at most 1 MB:
 *
 *   { studio?: StudioDay[], threads?: ClaudeThread[] }   counts by day and model, and threads' running totals (./outside.ts)
 *   { beat: { id, rooms } }                              a thread at work in the repo, for the same hall
 *   { line: LineSent[] }                                the threads' own checklists, for the Foundry's hall (../_foundry/line.ts)
 *   { pull: true }                                       read the providers' own numbers now instead of tonight
 *
 * The answer is counts and states only ({ ok, threads, studioDays } or each provider's "pulled", "waiting", "failed"…),
 * never a figure, a title or a key: reading the usage stays behind the passkey (GET /api/boiler-usage).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { readBeat, readLine, saveBeat, saveLine } from "../_foundry/line.js";
import { roomKeyOf } from "../_site/roomkeys.js";
import { runUsagePull } from "./admin.js";
import { readEleven, runElevenPull } from "./eleven.js";
import { readOutside, readStudioRows, readThreads, saveOutside } from "./outside.js";

type Env = Record<string, string | undefined>;

export const FEED_MAX_BYTES = 1_000_000;

export interface FeedDeps {
  env: Env;
  blob: BlobBackend | null;
  now: number;
  fetcher: (url: string, init: RequestInit) => Promise<Response>;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

export async function usageFeed(request: Request, deps: FeedDeps): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (roomKeyOf(request, deps.env) !== "feed") return json({ error: "unauthorized" }, 401);
  if (new URL(request.url).search) return json({ error: "query" }, 400);
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  const text = await request.text().catch(() => "");
  if (text.length > FEED_MAX_BYTES) return json({ error: "too-large" }, 413);
  let body: Record<string, unknown>;
  try {
    const got: unknown = JSON.parse(text);
    if (!got || typeof got !== "object" || Array.isArray(got)) return json({ error: "body" }, 400);
    body = got as Record<string, unknown>;
  } catch {
    return json({ error: "body" }, 400);
  }
  const keys = Object.keys(body);

  if (keys.length === 1 && body.pull === true) {
    const truth = await runUsagePull(deps).catch(() => "failed" as const);
    const eleven = await runElevenPull(deps).catch(() => "failed" as const);
    const kept = eleven === "refused" ? await readEleven(deps.blob).catch(() => null) : null;
    return json({ ok: true, ...(typeof truth === "string" ? { providers: truth } : truth), eleven, ...(kept && { elevenStatus: kept.status, elevenPermission: kept.permission === true }) });
  }

  if (!keys.length || keys.some((k) => k !== "studio" && k !== "threads" && k !== "line" && k !== "beat")) return json({ error: "shape" }, 400);
  const studio = "studio" in body ? readStudioRows(body.studio) : undefined;
  const threads = "threads" in body ? readThreads(body.threads) : undefined;
  const line = "line" in body ? readLine(body.line) : undefined;
  if (line === null) return json({ error: "line" }, 400);
  const beat = "beat" in body ? readBeat(body.beat) : undefined;
  if (beat === null) return json({ error: "beat" }, 400);
  if (studio === null) return json({ error: "studio" }, 400);
  if (threads === null) return json({ error: "threads" }, 400);
  try {
    const kept = studio || threads ? await saveOutside(deps.blob, { ...(studio && { studio }), ...(threads && { threads }) }, deps.now) : {};
    // The daily send also writes down the PC's reading of Claude's week, so no day is missed when nobody opens the tab.
    if (threads) await readOutside(deps.blob, deps.now).catch(() => null);
    if (beat) await saveBeat(deps.blob, beat, deps.now);
    return json({ ok: true, ...kept, ...(line && { line: await saveLine(deps.blob, line, deps.now) }) });
  } catch {
    return json({ error: "not-kept" }, 502);
  }
}

export const usageFeedRoute = {
  POST: (request: Request) => usageFeed(request, { env: process.env, blob: pickBlob(process.env), now: Date.now(), fetcher: (url, init) => fetch(url, init) }),
};
