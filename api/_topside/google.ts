/**
 * Google's demo key for the Topside test page (#1373, apps/world/public/topside-google/). POST /api/topside-google
 * { use: "map" | "place" | "route" }, a passkey session only → { key, left } for a map, { left } for a place card or a route.
 *
 * A Google Maps key has to reach the browser that draws the map, so this route is what stands in front of it: the key
 * lives in Key Vault (`google-maps-demo-key`), is handed only to a signed-in browser, one map load at a time, and is
 * never in the repo, the page's files or a log. It is Google's free demo key: no billing account, 100 requests a day
 * for each API, then Google pauses it until the next day. The counts below stop well short of that, on Google's
 * own day (midnight Pacific). When the count can't be kept, no key is handed out.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { BlobPreconditionError, pickBlob, type BlobBackend } from "../_blob.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";

export const USES_PATH = "topside/google-uses.json";
/** How many of each a day. A place card asks Google twice (a search, then the card), each on its own API. */
export const DAILY = { map: 40, place: 40, route: 40 } as const;
export type Use = keyof typeof DAILY;

interface Uses {
  day: string;
  map: number;
  place: number;
  route: number;
}

/** The date in Google's own time zone, where its daily limits start again. */
export const googleDay = (now: number): string => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

const count = (v: unknown): number => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : 0);

/** Takes one use from today's allowance: how many are left after it, or null when there are none. Throws when it can't be kept. */
export async function takeUse(blob: BlobBackend, use: Use, now: number): Promise<number | null> {
  const day = googleDay(now);
  for (let tries = 0; tries < 4; tries++) {
    const had = await blob.get(USES_PATH);
    const was = had ? ((await new Response(had.stream).json()) as Partial<Uses>) : {};
    const uses: Uses = was.day === day ? { day, map: count(was.map), place: count(was.place), route: count(was.route) } : { day, map: 0, place: 0, route: 0 };
    if (uses[use] >= DAILY[use]) return null;
    uses[use]++;
    try {
      await blob.put(USES_PATH, JSON.stringify(uses), { contentType: "application/json", ...(had && { allowOverwrite: true, ifMatch: had.etag }) });
      return DAILY[use] - uses[use];
    } catch (e) {
      if (!(e instanceof BlobPreconditionError)) throw e;
    }
  }
  throw new Error("the count kept changing");
}

export interface TopsideDeps {
  desk: DeskDeps;
  blob: BlobBackend | null;
  key: string;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

export async function topsidePost(request: Request, deps: TopsideDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const body = (await request.json().catch(() => null)) as { use?: unknown } | null;
  const use = body?.use;
  if (use !== "map" && use !== "place" && use !== "route") return withCookie(json({ error: "bad-request" }, 400), signed);
  if (!deps.key || !deps.blob) return withCookie(json({ error: "not-set-up" }, 503), signed);
  let left: number | null;
  try {
    left = await takeUse(deps.blob, use, deps.desk.now);
  } catch {
    return withCookie(json({ error: "try-again" }, 503), signed);
  }
  if (left === null) return withCookie(json({ error: "used-up" }, 429), signed);
  return withCookie(json(use === "map" ? { key: deps.key, left } : { left }), signed);
}

export const topsideRoute = {
  POST: (request: Request) =>
    topsidePost(request, {
      desk: { deskKey: process.env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(process.env), now: Date.now() },
      blob: pickBlob(process.env),
      key: process.env.GOOGLE_MAPS_DEMO_KEY?.trim() ?? "",
    }),
};
