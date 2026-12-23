/**
 * Live traffic for Frontier (#1381): `/api/frontier-traffic?z=&x=&y=`, Azure only (azure/src/index.ts), a passkey
 * session only. One square of TomTom's Vector Flow Tiles, passed on as it is: how fast each street moves now against how
 * fast it moves when it is empty. The key (TOMTOM_API_KEY) stays here. TomTom is told the number of a map square and
 * nothing else.
 *
 * Nothing is kept here: TomTom lets only the browser keep a square, for as long as its own headers say. Their free amount
 * is 200,000 squares a month, after which they answer 429; ours stops at 60,000, counted in one private file. Each
 * instance takes its share of the count a batch at a time, so the count is never behind the truth.
 *
 * Refused: 401 no session, 400 a bad square, 503 no key, 429 our own month is used up, 502 TomTom did not answer.
 * Underscore folder: never served as a function on Vercel.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { updateJson } from "../_haven/json.js";

type Env = Record<string, string | undefined>;
export const TRAFFIC_STORE = "desk/frontier/traffic.json";
export const MONTH_CAP = 60_000;
export const BATCH = 50;
const FLOW = "https://api.tomtom.com/traffic/map/4/tile/flow/relative";

export interface TrafficDeps {
  env: Env;
  desk: DeskDeps;
  blob: BlobBackend | null;
  fetcher: typeof fetch;
  share: Share;
}
/** What this instance may still ask for, out of the month's count. */
export interface Share {
  month: string;
  left: number;
  going: Promise<void> | null;
}
const mine: Share = { month: "", left: 0, going: null };

const live = (): TrafficDeps => {
  const env = process.env;
  return { env, desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() }, blob: pickBlob(env), fetcher: fetch, share: mine };
};
const say = (error: string, status: number) => new Response(JSON.stringify({ error }), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** True when one more square fits in the month. A count that can't be read or written counts as full. */
export async function takeOne(blob: BlobBackend, share: Share, now: number): Promise<boolean> {
  const month = new Date(now).toISOString().slice(0, 7);
  if (share.month !== month) Object.assign(share, { month, left: 0 });
  if (share.left < 1) {
    share.going ??= updateJson<{ month?: string; n?: number }, number>(blob, TRAFFIC_STORE, {}, (cur) => {
      const n = cur.month === month && typeof cur.n === "number" ? cur.n : 0;
      const take = Math.max(0, Math.min(BATCH, MONTH_CAP - n));
      return { next: take ? { month, n: n + take } : null, result: take };
    })
      .then((take) => void (share.left += take))
      .catch(() => undefined)
      .finally(() => (share.going = null));
    await share.going;
  }
  if (share.left < 1) return false;
  share.left--;
  return true;
}

export async function trafficGet(request: Request, deps: TrafficDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const done = (r: Response) => withCookie(r, signed);
  const q = new URL(request.url).searchParams;
  const [z, x, y] = ["z", "x", "y"].map((k) => (/^\d{1,5}$/.test(q.get(k) ?? "") ? Number(q.get(k)) : -1)) as [number, number, number];
  if ([...q.keys()].length !== 3 || z < 6 || z > 13 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z) return done(say("bad-request", 400));
  const key = deps.env.TOMTOM_API_KEY?.trim();
  if (!key || !deps.blob) return done(say("not-set-up", 503));
  if (!(await takeOne(deps.blob, deps.share, deps.desk.now))) return done(say("month-full", 429));
  try {
    const res = await deps.fetcher(`${FLOW}/${z}/${x}/${y}.pbf?key=${encodeURIComponent(key)}`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return done(say(res.status === 429 ? "month-full" : "no-answer", res.status === 429 ? 429 : 502));
    const body = await res.arrayBuffer();
    const age = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 0);
    return done(new Response(body, { headers: { "Content-Type": "application/x-protobuf", "Cache-Control": age ? `private, max-age=${age}` : "no-store" } }));
  } catch {
    // Never the error itself: its words can hold the address, and the address holds the key.
    return done(say("no-answer", 502));
  }
}

export const trafficRoute = { GET: (request: Request) => trafficGet(request, live()) };
