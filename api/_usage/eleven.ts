/**
 * ElevenLabs' own count of what it was used for (#1359, the Tokenomics tab): once a night, with the key the Function App
 * already holds, the credits spent each day by product, and the plan's credits this cycle. ElevenLabs is paid by plan,
 * so everything here is credits; no dollars are worked out from them.
 *
 *   GET https://api.elevenlabs.io/v1/usage/character-stats?start_unix=…&end_unix=…&breakdown_type=product_type
 *       &metric=credits&include_workspace_metrics=true   → { time: [unix…], usage: { "<product>": [n…] } }
 *   GET https://api.elevenlabs.io/v1/user/subscription   → the plan (api/_skippy/voice.ts, readCredits)
 *
 * ElevenLabs documents the times in milliseconds; seconds are tried when it refuses those, and either is read back. A
 * key without the usage permission is refused, and the tab says so. The key goes only in the `xi-api-key` header.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../_blob.js";
import { readJson, updateJson } from "../_haven/json.js";
import { ELEVEN_API, readCredits, type ElevenCredits } from "../_skippy/voice.js";
import { KEEP_DAYS } from "./admin.js";

/** How far back each read reaches. */
export const ELEVEN_PULL_DAYS = 120;

export const ELEVEN_PATH = "desk/usage/eleven.json";

export interface ElevenKept {
  pulledAt: number;
  ok: boolean;
  /** The HTTP status of a refused read (0 when it never answered). */
  status?: number;
  /** ElevenLabs refused because the key may not read usage. */
  permission?: boolean;
  plan: ElevenCredits | null;
  /** Day → product → credits. */
  days: Record<string, Record<string, number>>;
}

export interface ElevenDeps {
  env: Record<string, string | undefined>;
  fetcher: (url: string, init: RequestInit) => Promise<Response>;
  blob: BlobBackend | null;
  now: number;
}

const EMPTY: ElevenKept = { pulledAt: 0, ok: false, plan: null, days: {} };
const DAY_MS = 86_400_000;

/** The kept usage, or null when nothing was ever pulled. */
export async function readEleven(blob: BlobBackend): Promise<ElevenKept | null> {
  const got = await readJson<ElevenKept | null>(blob, ELEVEN_PATH, null);
  return got && typeof got === "object" && got.days ? got : null;
}

/** The answer's columns as day → product → credits (days with none left out), or null when it isn't that shape. */
export function readStats(raw: unknown): ElevenKept["days"] | null {
  const r = raw as { time?: unknown; usage?: unknown } | null;
  if (!r || !Array.isArray(r.time) || !r.usage || typeof r.usage !== "object") return null;
  const days: ElevenKept["days"] = {};
  for (const [product, values] of Object.entries(r.usage as Record<string, unknown>)) {
    if (!Array.isArray(values)) continue;
    r.time.forEach((t: unknown, i: number) => {
      const n = values[i];
      if (typeof t !== "number" || typeof n !== "number" || !Number.isFinite(n) || n <= 0) return;
      const day = new Date(t > 1e11 ? t : t * 1000).toISOString().slice(0, 10);
      const row = (days[day] ??= {});
      const key = product.slice(0, 60) || "other";
      row[key] = (row[key] ?? 0) + n;
    });
  }
  return days;
}

/** The pull: the days it reports laid over the ones kept. A refusal keeps them and is noted. */
export async function runElevenPull(deps: ElevenDeps): Promise<"pulled" | "waiting" | "refused" | "not-set-up"> {
  if (!deps.blob) return "not-set-up";
  const key = deps.env.ELEVENLABS_API_KEY?.trim();
  if (!key) return "waiting";
  const ask = (path: string) => deps.fetcher(`${ELEVEN_API}${path}`, { headers: { Accept: "application/json", "xi-api-key": key }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const start = Math.floor(deps.now / DAY_MS) * DAY_MS - (ELEVEN_PULL_DAYS - 1) * DAY_MS;
  const stats = (unit: number) => ask(`/v1/usage/character-stats?start_unix=${Math.floor(start / unit)}&end_unix=${Math.floor(deps.now / unit)}&breakdown_type=product_type&metric=credits&include_workspace_metrics=true`);

  let res = await stats(1);
  if (res && (res.status === 400 || res.status === 422)) res = await stats(1000);
  const days = res?.ok ? readStats(await res.json().catch(() => null)) : null;
  const why = res && !res.ok ? await res.text().catch(() => "") : "";
  const sub = await ask("/v1/user/subscription");
  const plan = sub?.ok ? readCredits(await sub.json().catch(() => null)) : null;

  const cutoff = new Date(deps.now - KEEP_DAYS * DAY_MS).toISOString().slice(0, 10);
  await updateJson<ElevenKept, null>(deps.blob, ELEVEN_PATH, EMPTY, (cur) => {
    const merged = Object.fromEntries(Object.entries({ ...cur.days, ...days }).filter(([d]) => d >= cutoff));
    const next: ElevenKept = { pulledAt: deps.now, ok: days !== null, plan: plan ?? cur.plan, days: merged };
    if (!days) {
      next.status = res?.status ?? 0;
      next.permission = /missing_permission|permission/i.test(why);
    }
    return { next, result: null };
  });
  return days ? "pulled" : "refused";
}
