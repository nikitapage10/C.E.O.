/**
 * The subminds' two room keys (#281; docs/SKIPPY.md, "Room keys"; docs/SECURITY.md, "The subminds' room keys").
 * Nikita approved both on 2026-10-22. Each active submind's project thread ("Skippy, the <job>") holds them as
 * environment secrets and sends one as `Authorization: Bearer <key>`:
 *
 *   SUBMIND_LOG_TOKEN    read-only. GET only, and only the room data below (LOG_READS): the Asked Skippy logs of the
 *                        four active rooms, the Green's league board, the Exchange's board and Nikita's positions, the
 *                        world feed (and one day of it), the Foundry feed, the room feed itself, the setup asks
 *                        (#324, whether Nikita approved one), and the Desk chats kept whole (#1097, GET
 *                        /api/skippy-journal?since=, for Skippy, the Magnificent's thread), and the Studio desk (#1227, GET
 *                        /api/studio-desk: pitches, stages, notes and approvals, never the profiles or comments).
 *   SUBMIND_FEED_TOKEN   write-only. PUT /api/kernel-brief, the always-on responder's private brief (#501), POST
 *                        /api/room-feed, a short room event (api/_room/feed.ts), POST /api/setup-asks,
 *                        a setup ask or its Trail line (#324, api/_room/setup.ts), and POST
 *                        /api/skippy-answer, a hand-off's answer (#312; its own check in gate.ts and api/skippy.ts,
 *                        bearer only), and PUT /api/haven-plan, the Haven's floor plan (#655; api/_haven/plan.ts,
 *                        saved so the Builder can load it with no tap; GET of it stays passkey-only, neither key
 *                        reads it), PUT /api/haven-photos, one meal photo into the Kitchen's library (#687, the
 *                        same way: an id and a byte count back, passkey-only reads), and PUT /api/haven-meals, the
 *                        meal planner's seed (#678: counts back, passkey-only reads), PUT /api/haven, the plants'
 *                        first dates (#1352: only where there are none, counts back), PUT /api/haven-train, Monkey Bars' figure
 *                        files and first settings (#1379, the same way), PUT /api/haven-library, the bookcase's GraphicAudio volumes
 *                        (#1393, counts back), PUT /api/home, items for the
 *                        Desk's Home to start with (#1360, the same way), and POST /api/skippy-memory,
 *                        a core card, fact or page into Skippy's memory (#1124: the handler refuses forget, GET stays
 *                        passkey-only), and POST /api/studio-audio, Skippy's voice, music or a sound effect from
 *                        ElevenLabs for the Studio's render line (#311, api/_studio/audio.ts: a daily cap, and it
 *                        hands back only the audio it made from that request's words), and POST
 *                        /api/studio-image, Gemini pictures for the same line (api/_studio/image.ts, the same rule), and POST
 *                        /api/studio-social, Zernio drafts of finished episodes and the comments on the show's posts
 *                        (#1225, api/_studio/social.ts: it publishes only its own drafts, after Nikita says "go" in the thread). Otherwise it reads nothing: each answer
 *                        says only that the write was kept (the plan's, counts). PUT /api/studio-desk sets an
 *                        episode's stages on the Studio desk (#1227, api/_studio/desk.ts) and answers only that it was kept.
 *                        POST /api/usage-feed adds AI usage from outside the Function App (#1359, api/_usage/feed.ts):
 *                        token counts and thread totals in, counts and states back, never a figure it already holds.
 *
 * Neither key can change a setting (no other POST, and the Desk's own writes still need a passkey session), trade
 * (positions are read through the allow-listed GETs in api/_exchange/positions.ts), send anything (no email, invoice
 * or ping route takes them; the one exception is /api/studio-social publishing its own Zernio draft after Nikita
 * says "go" in the Director thread, #1225), or reach an upstream secret (no route returns one). Both live only in the Azure Key
 * Vault (`submind-log-token`, `submind-feed-token`; infra/resources.bicep). Each must be at least 32 characters and
 * different from the other and from the site's own secrets, or it counts as unset; both are compared in constant
 * time (secretMatches, hashed first so their lengths don't show).
 *
 * The site gate (api/_site/gate.ts) lets a request through on a key only for exactly these method, path and query
 * shapes; the handlers behind it check the key again, so the same holds while the site is unlocked.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { isNeedsFilter } from "../_skippy/log.js";

type Env = Record<string, string | undefined>;

export const LOG_TOKEN = "SUBMIND_LOG_TOKEN";
export const FEED_TOKEN = "SUBMIND_FEED_TOKEN";
/** The shortest room key that counts: a shorter one is ignored, so a weak key opens nothing. */
export const MIN_ROOM_KEY = 32;

/** The settings a room key may never equal: a copy of one of these would make the room key a master key. */
const OTHER_SECRETS = ["FOUNDRY_DESK_KEY", "SITE_BYPASS_TOKEN", "SITE_SESSION_SECRET", "DESK_PINGS_SECRET", "GMAIL_TOKEN_KEY", "BUILDER_READ_KEY"] as const;

export type RoomKey = "log" | "feed";

/**
 * The rooms whose Asked Skippy log the read key may see: the five with an active submind (the Studio since #1227). Never Relay's (its asks can
 * touch messages; the Messenger is active since #322 but its asks stay Desk-only) or "none".
 */
export const KEY_LOG_ROOMS = ["green", "exchange", "boiler", "foundry", "studio"] as const;

/**
 * The Asked Skippy logs the read key may see: those four and "kernel" (#480), Skippy, the Magnificent's own thread,
 * whose watcher reads its hand-offs (scripts/submind-watch.sh kernel). The room feed and the setup asks stay the four.
 */
export const KEY_ASKED_ROOMS = [...KEY_LOG_ROOMS, "kernel"] as const;

/** The room feed's address (api/_room/feed.ts). */
export const ROOM_FEED_PATH = "/api/room-feed";
/** The setup asks' address (#324, api/_room/setup.ts): the read key reads them, the feed key posts and closes them. */
export const SETUP_ASKS_PATH = "/api/setup-asks";

/** Skippy's private memory (#1124, api/_skippy/agent/routes.ts): the feed key may add to it, never read or forget. */
export const SKIPPY_MEMORY_PATH = "/api/skippy-memory";

/** The Studio's audio line (#311, api/_studio/audio.ts): the feed key may ask ElevenLabs for audio and fetch what it made. */
export const STUDIO_AUDIO_PATH = "/api/studio-audio";
/** The Studio's Gemini pictures (#311, api/_studio/image.ts): the same shape, a prompt and reference pictures in. */
export const STUDIO_IMAGE_PATH = "/api/studio-image";
/** The Studio's posting line (#1225, api/_studio/social.ts): Zernio drafts of finished episodes, publishing its own drafts on Nikita's go, and the comments they get. */
export const STUDIO_SOCIAL_PATH = "/api/studio-social";
/** The Studio desk (#1227, api/_studio/desk.ts): the read key sees the pitches, stages and notes (never the profiles); the feed key PUTs a stage. */
export const STUDIO_DESK_PATH = "/api/studio-desk";
/** The Studio's render kit (#1235, api/_studio/kit.ts): the feed key PUTs a file (no query) and POSTs for signed links. */
export const STUDIO_KIT_PATH = "/api/studio-kit";

/** Usage outside the Function App (#1359, api/_usage/feed.ts): the feed key adds token counts and thread totals; only a passkey session reads them. */
export const USAGE_FEED_PATH = "/api/usage-feed";

/** The paths the feed key may POST to, with no query. */
export const FEED_WRITES: readonly string[] = [ROOM_FEED_PATH, SETUP_ASKS_PATH, SKIPPY_MEMORY_PATH, STUDIO_AUDIO_PATH, STUDIO_IMAGE_PATH, STUDIO_SOCIAL_PATH, STUDIO_KIT_PATH, USAGE_FEED_PATH];

/** A query rule: which keys a read may carry, and what each must look like. Absent keys are fine unless required. */
type QueryRule = { [key: string]: { required?: boolean; ok: (v: string) => boolean } };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Everything the read key opens: the path, exactly, and the query it may carry (nothing more). GET only. */
export const LOG_READS: Readonly<Record<string, QueryRule>> = {
  // `needs` (#312): only the turns handed off to that thread and still open, as the Desk's own read.
  "/api/skippy-log": { room: { required: true, ok: (v) => (KEY_ASKED_ROOMS as readonly string[]).includes(v) }, needs: { ok: (v) => isNeedsFilter(v) } },
  "/api/green-league": {},
  "/api/exchange-markets": {},
  "/api/exchange-positions": {},
  "/api/world": { day: { ok: (v) => DAY.test(v) } },
  "/api/foundry-feed": {},
  [ROOM_FEED_PATH]: {},
  // The Studio desk (#1227): Nikita's pitches, notes and approvals, so the Director's thread knows what to make next.
  [STUDIO_DESK_PATH]: {},
  // Desk chats kept whole (#1097, api/_skippy/chatlog.ts), for Skippy, the Magnificent's thread: since a time.
  "/api/skippy-journal": { since: { ok: (v) => v.length <= 40 && !Number.isNaN(Date.parse(v)) } },
  // What Skippy wrote down to be built (api/_skippy/agent/cortex.ts requestsGet), for the project that builds him.
  "/api/skippy-requests": {},
  // The setup asks (#324): whether Nikita approved one, so the thread knows when to go on.
  [SETUP_ASKS_PATH]: { room: { ok: (v) => (KEY_LOG_ROOMS as readonly string[]).includes(v) } },
};

/** Two secrets compared in constant time (both hashed first, so their lengths don't show). */
function same(given: string, want: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(want).digest();
  return timingSafeEqual(a, b);
}

/**
 * A room key's value from the environment, or null when it doesn't count: unset, shorter than 32 characters, the
 * same as the other room key, or the same as one of the site's own secrets.
 */
export function roomKeyValue(env: Env, which: RoomKey): string | null {
  const want = env[which === "log" ? LOG_TOKEN : FEED_TOKEN]?.trim();
  if (!want || want.length < MIN_ROOM_KEY) return null;
  const other = env[which === "log" ? FEED_TOKEN : LOG_TOKEN]?.trim();
  if (other && same(other, want)) return null;
  const others = OTHER_SECRETS.map((name) => env[name]?.trim()).filter((v): v is string => Boolean(v));
  if (others.some((v) => same(v, want))) return null;
  return want;
}

/**
 * The header a room key travels in. Its own header first, as the live watch's bypass does: the Static Web App's proxy
 * in front of the functions may keep `Authorization` for its own sign-in. `Authorization: Bearer <key>` works too
 * (on the Function App's own address, or Vercel).
 */
export const ROOM_KEY_HEADER = "x-ceo-room-key";

/** The room key a request carries (its own header, else a bearer token), or null. */
export function bearerOf(request: Request): string | null {
  const own = request.headers.get(ROOM_KEY_HEADER)?.trim();
  if (own) return own;
  const auth = request.headers.get("authorization") ?? "";
  if (!/^Bearer /i.test(auth)) return null;
  const token = auth.slice(7).trim();
  return token || null;
}

/** Every room-key value a request carries: its own header and the bearer token (the proxy sends both, #361). */
function givenKeys(request: Request): string[] {
  const out: string[] = [];
  const own = request.headers.get(ROOM_KEY_HEADER)?.trim();
  if (own) out.push(own);
  const auth = request.headers.get("authorization") ?? "";
  if (/^Bearer /i.test(auth)) {
    const token = auth.slice(7).trim();
    if (token) out.push(token);
  }
  return out;
}

/**
 * Which room key a request carries, if any (all compared, in constant time). The environment's proxy puts both headers
 * on every request to the site (#361): `x-ceo-room-key` with the read key and `Authorization: Bearer` with the feed
 * key. A read (GET, HEAD) counts the read key wherever it sits and is not broken by the feed key's presence; a write
 * counts the feed key and is not broken by the read key's. A key only ever counts as its own kind, so a second
 * header can't make a request more than the keys it holds already allow (roomKeyPass checks the method and path).
 */
export function roomKeyOf(request: Request, env: Env): RoomKey | null {
  const given = givenKeys(request);
  if (given.length === 0) return null;
  const log = roomKeyValue(env, "log");
  const feed = roomKeyValue(env, "feed");
  // Every value is compared against both keys, so the time taken doesn't say which key (if either) was close.
  let isLog = false;
  let isFeed = false;
  for (const g of given) {
    if (log && same(g, log)) isLog = true;
    if (feed && same(g, feed)) isFeed = true;
  }
  const read = request.method === "GET" || request.method === "HEAD";
  if (read) return isLog ? "log" : isFeed ? "feed" : null;
  return isFeed ? "feed" : isLog ? "log" : null;
}

/** Whether `url`'s query fits a rule exactly: no other key, no key twice, every value in shape, the required ones there. */
function queryFits(url: URL, rule: QueryRule): boolean {
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length) return false;
  for (const k of keys) {
    const r = rule[k];
    if (!r || !r.ok(url.searchParams.get(k) ?? "")) return false;
  }
  return Object.entries(rule).every(([k, r]) => !r.required || url.searchParams.has(k));
}

/** A plain path: nothing encoded, no dot segments, no trailing slash games. */
const plain = (pathname: string) => !pathname.includes("%") && !pathname.includes("..") && !pathname.includes("//");

/** Whether a request is one of the reads the read key opens (method, path and query; not the key itself). */
export function isLogRead(request: Request): boolean {
  if (request.method !== "GET") return false;
  const url = new URL(request.url);
  if (!plain(url.pathname) || !Object.hasOwn(LOG_READS, url.pathname)) return false;
  return queryFits(url, LOG_READS[url.pathname]!);
}

/** The always-on responder's two routes (#501, api/_skippy/kernelroute.ts): the private brief, and the run itself. */
export const KERNEL_BRIEF_PATH = "/api/kernel-brief";
export const KERNEL_AGENT_PATH = "/api/kernel-agent";
/** The Haven's floor plan (#655, api/_haven/plan.ts): the feed key may PUT it; nothing but a passkey session reads it. */
export const HAVEN_PLAN_PATH = "/api/haven-plan";
/** The Kitchen's meal photo library (#687, api/_haven/photos.ts): the feed key may PUT one photo; only a passkey session reads them. */
export const HAVEN_PHOTOS_PATH = "/api/haven-photos";
/** The Kitchen's meal planner (#678, api/_haven/meals.ts): the feed key may PUT a seed; only a passkey session reads it. */
export const HAVEN_MEALS_PATH = "/api/haven-meals";
/** The Haven itself (#1352, api/_haven/plants.ts): the feed key may PUT the plants' first dates, where there are none. */
export const HAVEN_PATH = "/api/haven";
/** The Desk's Home (#1360, api/_home/route.ts): the feed key may PUT items to start with, only where there are none; it never reads one. */
export const HOME_PATH = "/api/home";
/** Monkey Bars (#1379, api/_haven/train.ts): the feed key may PUT a figure file, or first settings where there are none; it reads nothing. */
export const TRAIN_PATH = "/api/haven-train";
/** The bookcase (#1393, api/_haven/library.ts): the feed key may PUT what is known of GraphicAudio volumes; only a passkey session reads them. */
export const HAVEN_LIBRARY_PATH = "/api/haven-library";
/** The paths the feed key may PUT to, with no query. */
const FEED_PUTS: readonly string[] = [KERNEL_BRIEF_PATH, HOME_PATH, HAVEN_PATH, HAVEN_PLAN_PATH, HAVEN_PHOTOS_PATH, HAVEN_MEALS_PATH, HAVEN_LIBRARY_PATH, TRAIN_PATH, STUDIO_DESK_PATH, STUDIO_KIT_PATH];

/**
 * Whether a request is one of the writes the feed key opens: POST /api/room-feed, /api/setup-asks or /api/skippy-memory, PUT
 * /api/kernel-brief, /api/haven-plan, /api/haven-photos (#687), /api/haven-meals (#678), /api/haven (#1352), /api/haven-train (#1379), /api/haven-library (#1393) or /api/studio-desk (#1227), or POST /api/kernel-agent (#501), with no query.
 */
export function isFeedWrite(request: Request): boolean {
  const url = new URL(request.url);
  if (url.search !== "") return false;
  if (request.method === "PUT") return FEED_PUTS.includes(url.pathname);
  return request.method === "POST" && (FEED_WRITES.includes(url.pathname) || url.pathname === KERNEL_AGENT_PATH);
}

/**
 * The gate's question: does this request carry a room key, and is it one of that key's own requests? "room-log" for
 * a read with the read key, "room-feed" for the write with the feed key; null for everything else (the wrong key for
 * the request, a key on any other route or method, no key).
 */
export function roomKeyPass(request: Request, env: Env): "room-log" | "room-feed" | null {
  const key = roomKeyOf(request, env);
  if (key === "log" && isLogRead(request)) return "room-log";
  if (key === "feed" && isFeedWrite(request)) return "room-feed";
  return null;
}

/** For a handler: whether this GET carries the read key (the handler already knows it is one of its own reads). */
export function readsWithLogKey(request: Request, env: Env): boolean {
  return request.method === "GET" && roomKeyOf(request, env) === "log";
}
