/**
 * The Studio's render kit (#1235): the episode engine and its art, kept private in the site's blob store, so a render
 * can run on Nikita's PC with its graphics card (his pick, 2026-11-25: "how do we set up number one?") and send the
 * finished cut back. No key ever sits on the PC: the Director's thread signs short-lived links for exactly the files
 * a render needs, and the PC uses only those links.
 *
 *   PUT  /api/studio-kit  (x-kit-path: ep3/engine/episode.js)   the feed key: stores one file (or one part of a pack).
 *   POST /api/studio-kit  { method: "GET" | "PUT", paths, ttl? } the feed key: signed links, one per path.
 *   GET  /api/studio-kit?p=…&e=…&s=…                            a signed link: the file. A signed link to media/<file>
 *                                                               (#1259) is a review link that needs no Desk session: tapped,
 *                                                               a player page; from the player (or with &dl=1, a download)
 *                                                               a 302 to a read-only storage link to that one file, so
 *                                                               ranges and whole files come straight from Azure (#1263, #1282).
 *   PUT  /api/studio-kit?p=out/…&e=…&s=…                        a signed upload link: a finished cut (only under out/).
 *   POST /api/studio-kit { join: "out/ep2-v8.part", count, to }  the feed key (#1243): parts out/…part00, part01, … joined
 *                                                               into one review file, media/<to>, on the server.
 *   GET  /api/studio-kit?m=ep2-v8.mp4                           a passkey session (#1243): a 302 to a six-hour read-only
 *                                                               storage link to that review file, which answers byte
 *                                                               ranges, so the Desk's players seek at once (#1282). The Desk plays
 *                                                               cuts from here; Zernio only gets one for a post draft.
 *
 * Signatures are an HMAC of the method, path and expiry with the Desk key (FOUNDRY_DESK_KEY); a link lasts two days
 * at most. The gate lets a correctly signed link through (api/_site/gate.ts) and the handler checks it again.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { createHmac, timingSafeEqual } from "node:crypto";
import { pickBlob, type BlobBackend } from "../_blob.js";
import { pickAuthStore } from "../_desk/store.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { roomKeyOf, STUDIO_KIT_PATH } from "../_site/roomkeys.js";
import { locked, reviewLinkOpened } from "../_site/gate.js";

export { STUDIO_KIT_PATH };
type Env = Record<string, string | undefined>;
const PREFIX = "studio/kit/";
/** One request's body: under the Functions host's 100 MB cap. Bigger packs go up in parts. */
export const PART_MAX = 95 * 1024 * 1024;
const TTL_MAX = 2 * 24 * 3600;
/**
 * The render PC's standing links (2026-12-08): a Windows task on the PC polls its job queue and writes its status with
 * no chat session. Only these two exact paths may be signed for up to 30 days: reading the queue (which itself holds
 * only short-lived signed job links) and writing the PC's status file. Every enqueue re-signs them, so they roll.
 */
const LONG_TTL_MAX = 30 * 24 * 3600;
const LONG_LINKS: Record<string, "GET" | "PUT"> = { "queue/pc.json": "GET", "out/pc-status.json": "PUT" };
const ttlMax = (method: string, p: string) => (LONG_LINKS[p] === method ? LONG_TTL_MAX : TTL_MAX);
const PATH = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+){0,8}$/;

export const isKitPath = (p: unknown): p is string => typeof p === "string" && p.length <= 200 && PATH.test(p);
/** A review file's name under media/ (#1243). */
const MEDIA = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}\.(mp4|m4a|mp3|jpg|png|json)$/;
export const isMediaName = (m: unknown): m is string => typeof m === "string" && MEDIA.test(m) && !m.includes("..");
/** The most one answer carries (the Functions host buffers answers): about ten seconds of a review cut. */
export const MEDIA_SLICE = 8 * 1024 * 1024;
const MEDIA_TYPE: Record<string, string> = { mp4: "video/mp4", m4a: "audio/mp4", mp3: "audio/mpeg", jpg: "image/jpeg", png: "image/png", json: "application/json" };
export const mediaType = (m: string) => MEDIA_TYPE[m.slice(m.lastIndexOf(".") + 1)] ?? "application/octet-stream";

/** A Range header's one span ("bytes=a-b", "bytes=a-" or "bytes=-n") against a size, or null for none or one we don't serve. */
export function parseRange(h: string | null, size: number): { start: number; end: number } | null {
  const m = h ? /^bytes=(\d*)-(\d*)$/.exec(h.trim()) : null;
  if (!m || (m[1] === "" && m[2] === "") || size <= 0) return null;
  if (m[1] === "") { const n = Math.min(Number(m[2]), size); return n > 0 ? { start: size - n, end: size - 1 } : null; }
  const start = Number(m[1]);
  const end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  return start <= end && start < size ? { start, end } : null;
}

/** The signature for a link: method, path and expiry (seconds since 1970) under the Desk key. */
export function kitSig(method: "GET" | "PUT", path: string, exp: number, key: string): string {
  return createHmac("sha256", key).update(`studio-kit|${method}|${path}|${exp}`).digest("base64url").slice(0, 43);
}

/** Whether this request is a signed kit link, unexpired, for its own method (a PUT only under out/). */
export function kitSigned(request: Request, env: Env, now: number): boolean {
  const url = new URL(request.url);
  if (url.pathname !== STUDIO_KIT_PATH) return false;
  const key = env.FOUNDRY_DESK_KEY?.trim();
  if (!key) return false;
  const keys = [...url.searchParams.keys()].sort().join(",");
  // `dl=1` only asks for a download of a GET (#1263); it isn't signed and changes nothing else.
  if (keys !== "e,p,s" && !(keys === "dl,e,p,s" && url.searchParams.get("dl") === "1")) return false;
  const method = request.method === "HEAD" ? "GET" : request.method;
  if (method !== "GET" && method !== "PUT") return false;
  const p = url.searchParams.get("p") ?? "";
  const e = Number(url.searchParams.get("e"));
  const s = url.searchParams.get("s") ?? "";
  if (!isKitPath(p) || !Number.isInteger(e) || e * 1000 < now || e * 1000 > now + ttlMax(method, p) * 1000 + 60_000) return false;
  if (method === "PUT" && !p.startsWith("out/")) return false;
  const want = Buffer.from(kitSig(method, p, e, key));
  const got = Buffer.from(s);
  return got.length === want.length && timingSafeEqual(got, want);
}

export interface KitDeps {
  env: Env;
  blob: BlobBackend | null;
  now: number;
  origin?: string;
  /** The passkey session check, for the review files (#1243). */
  desk?: DeskDeps;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function store(blob: BlobBackend, path: string, request: Request): Promise<Response> {
  const len = Number(request.headers.get("content-length") ?? "0");
  if (len > PART_MAX) return json({ error: "too-big" }, 413);
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength === 0 || body.byteLength > PART_MAX) return json({ error: body.byteLength ? "too-big" : "empty" }, body.byteLength ? 413 : 400);
  await blob.put(PREFIX + path, body, { contentType: "application/octet-stream", allowOverwrite: true });
  return json({ ok: true, path, bytes: body.byteLength });
}

/** The player page for a tapped review link: the file in a full-screen <video>, nothing else. */
export function playerPage(name: string, src = `${STUDIO_KIT_PATH}?m=${encodeURIComponent(name)}`): Response {
  const tag = /\.mp4$/.test(name) ? "video" : "audio";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${name}</title>` +
    `<style>html,body{margin:0;height:100%;background:#000}${tag}{width:100%;height:100%;object-fit:contain;display:block}</style></head>` +
    `<body><${tag} src="${src.replace(/&/g, "&amp;")}" controls playsinline preload="metadata"></${tag}></body></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; media-src 'self' https://*.blob.core.windows.net; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" } });
}

/** GET /api/studio-kit?m=…: a review file for the signed-in Desk, in byte ranges when asked (Safari's player always asks). */
async function media(request: Request, deps: KitDeps, name: string): Promise<Response> {
  if (!deps.desk) return json({ error: "not-set-up" }, 503);
  const signed = await requireSession(request, deps.desk);
  // A review link tapped in a browser with the site cookie but no Desk session (the Claude app's own browser): the
  // passkey login page, which signs the Desk in too and comes back to the file. The player's fetches keep the JSON.
  if (!signed.ok) return reviewLinkOpened(request) ? locked(request) : signed.response;
  // Opened as a page (a tapped link): a plain player page around the same link, so the file plays in a <video> like
  // the Desk's. Safari's own full-page media view kept reloading in the Claude app's browser.
  // The Desk's player asks once for the storage link (#1284) and plays it directly, so a seek is one range request to
  // Azure, not a hop through this Function (0.6-1.3 s) before every range.
  if (new URL(request.url).searchParams.get("to") === "1") {
    // A full master plays from its light proxy when one exists (#1286): seeks stay small on a 700 MB cut.
    const proxy = name.replace(/\.mp4$/, "-proxy.mp4");
    let pick = name;
    if (proxy !== name && !name.endsWith("-proxy.mp4") && deps.blob?.range) {
      const got = await deps.blob.range(PREFIX + "media/" + proxy, 0, 0).catch(() => null);
      if (got) { await got.stream.cancel().catch(() => undefined); pick = proxy; }
    }
    const url = deps.blob?.readUrl ? await deps.blob.readUrl(PREFIX + "media/" + pick, PLAY_TTL, {}) : null;
    return withCookie(url ? json({ url }) : json({ error: "gone" }, 404), signed);
  }
  if (reviewLinkOpened(request) && /\.(mp4|m4a|mp3)$/.test(name)) {
    const direct = deps.blob?.readUrl ? await deps.blob.readUrl(PREFIX + "media/" + name, PLAY_TTL, {}) : null;
    return withCookie(direct ? playerPage(name, direct) : playerPage(name), signed);
  }
  return withCookie(await serveMedia(request, deps, name), signed);
}

/** How long a player's storage link lasts (the Azure backend allows at most six hours). */
export const PLAY_TTL = 6 * 3600;

/**
 * A player's fetch of a review file (#1282): a 302 to a short read-only storage link, so the player reads the file
 * straight from Azure, which answers byte ranges at once. Through the Function every seek came as an 8 MB slice the
 * host buffered first, so previews loaded and seeked slowly. Storage allows any origin for GET (infra/resources.bicep),
 * which the Desk's player needs: it asks crossorigin, for the soundstage's video texture. Null when the store can't sign.
 */
async function playLink(deps: KitDeps, name: string, ttl: number, dl = false, path = PREFIX + "media/" + name): Promise<Response | null> {
  if (!deps.blob?.readUrl) return null;
  // Files outside media/ (uploaded parts, joined cuts under out/) are stored as octet-stream, so the link names the type
  // and an inline .mp4 filename: otherwise iOS saves a file called "studio-kit" instead of playing it.
  const base = name.slice(name.lastIndexOf("/") + 1);
  const opts = path === PREFIX + "media/" + name ? (dl ? { filename: name } : {}) : { filename: base, contentType: mediaType(base), inline: !dl };
  const to = await deps.blob.readUrl(path, ttl, opts);
  if (!to) return null;
  return new Response(null, { status: 302, headers: { Location: to, "Cache-Control": dl ? "no-store" : "private, max-age=600", "Referrer-Policy": "no-referrer" } });
}

/** A review file out of media/, a slice at a time in byte ranges (Safari's player always asks for ranges). */
async function serveMedia(request: Request, deps: KitDeps, name: string): Promise<Response> {
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  if (request.method === "GET") {
    const to = await playLink(deps, name, PLAY_TTL);
    if (to) return to;
  }
  const path = PREFIX + "media/" + name;
  const head = { "Content-Type": mediaType(name), "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" };
  const want = request.headers.get("range");
  if (deps.blob.range) {
    const first = await deps.blob.range(path, 0, 0);
    if (!first) return json({ error: "gone" }, 404);
    await first.stream.cancel().catch(() => undefined);
    const size = first.size;
    const r = want ? parseRange(want, size) : null;
    if (want && !r) return new Response(null, { status: 416, headers: { ...head, "Content-Range": `bytes */${size}` } });
    // The Functions host holds a whole answer in memory, so a long cut goes out a slice at a time: players ask again.
    const start = r?.start ?? 0;
    const end = Math.min(r?.end ?? size - 1, start + MEDIA_SLICE - 1);
    const partial = Boolean(r) || end < size - 1;
    const got = await deps.blob.range(path, start, end);
    if (!got) return json({ error: "gone" }, 404);
    const headers = { ...head, "Content-Length": String(got.end - got.start + 1), ...(partial ? { "Content-Range": `bytes ${got.start}-${got.end}/${size}` } : {}) };
    return new Response(request.method === "HEAD" ? null : got.stream, { status: partial ? 206 : 200, headers });
  }
  const got = await deps.blob.get(path);
  if (!got) return json({ error: "gone" }, 404);
  return new Response(got.stream, { headers: head });
}

/** Whether a request is a page load (a tapped link) rather than a player's or script's fetch. */
const pageLoad = (request: Request) => { const dest = request.headers.get("sec-fetch-dest"); return dest ? dest === "document" : (request.headers.get("accept") ?? "").includes("text/html"); };

export async function kitGet(request: Request, deps: KitDeps): Promise<Response> {
  const url = new URL(request.url);
  const keys = [...url.searchParams.keys()].join(",");
  if (keys === "m" || (keys === "m,to" && url.searchParams.get("to") === "1")) {
    const m = url.searchParams.get("m");
    return isMediaName(m) ? media(request, deps, m) : json({ error: "bad-request" }, 400);
  }
  if (!kitSigned(request, deps.env, deps.now)) return json({ error: "unauthorized" }, 401);
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  const p = new URL(request.url).searchParams.get("p")!;
  // A signed review link (#1259): plays with no Desk session, for the Claude app's browser, which doesn't keep one.
  const name = p.startsWith("media/") ? p.slice(6) : "";
  if (isMediaName(name)) {
    const dl = url.searchParams.get("dl") === "1";
    if (!dl && pageLoad(request) && /\.(mp4|m4a|mp3)$/.test(name)) return playerPage(name, url.pathname + url.search);
    // Any GET (a download, a whole-file fetch #1263, or a player's ranges #1282) comes straight from storage on a short
    // read-only link that ends no later than this signed link does.
    if (request.method === "GET") {
      const left = Number(url.searchParams.get("e")) - Math.floor(deps.now / 1000);
      const to = await playLink(deps, name, Math.max(60, Math.min(PLAY_TTL, left)), dl);
      if (to) return to;
    }
    return serveMedia(request, deps, name);
  }
  // A signed link to a playable file elsewhere in the kit (out/ep24-v2-720p.mp4): the same player page and storage link
  // as a review file, with its real type, so phones play it instead of downloading "studio-kit".
  if (PLAYABLE.test(p) && !p.includes("..")) {
    const dl = url.searchParams.get("dl") === "1";
    if (!dl && pageLoad(request) && /\.(mp4|m4a|mp3)$/.test(p)) return playerPage(p.slice(p.lastIndexOf("/") + 1), url.pathname + url.search);
    if (request.method === "GET") {
      const left = Number(url.searchParams.get("e")) - Math.floor(deps.now / 1000);
      const to = await playLink(deps, p, Math.max(60, Math.min(PLAY_TTL, left)), dl, PREFIX + p);
      if (to) return to;
    }
  }
  const got = await deps.blob.get(PREFIX + p);
  if (!got) return json({ error: "gone" }, 404);
  const type = PLAYABLE.test(p) ? mediaType(p) : "application/octet-stream";
  return new Response(got.stream, { headers: { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
const PLAYABLE = /\.(mp4|m4a|mp3|jpg|png)$/;

export async function kitPut(request: Request, deps: KitDeps): Promise<Response> {
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  const url = new URL(request.url);
  if (url.search !== "") {
    if (!kitSigned(request, deps.env, deps.now)) return json({ error: "unauthorized" }, 401);
    return store(deps.blob, url.searchParams.get("p")!, request);
  }
  if (roomKeyOf(request, deps.env) !== "feed") return json({ error: "unauthorized" }, 401);
  const p = request.headers.get("x-kit-path");
  if (!isKitPath(p)) return json({ error: "bad-path" }, 400);
  return store(deps.blob, p, request);
}

export async function kitPost(request: Request, deps: KitDeps): Promise<Response> {
  const url = new URL(request.url);
  if (url.search !== "" || roomKeyOf(request, deps.env) !== "feed") return json({ error: "unauthorized" }, 401);
  const key = deps.env.FOUNDRY_DESK_KEY?.trim();
  if (!key) return json({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  if (raw.length > 64_000) return json({ error: "too-big" }, 413);
  let b: Record<string, unknown>;
  try {
    b = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return json({ error: "bad-request" }, 400);
  }
  if (b.join !== undefined) return join(b, deps, url);
  const method = b.method === "PUT" ? "PUT" : b.method === "GET" ? "GET" : null;
  const paths = b.paths;
  const ttl = b.ttl === undefined ? 24 * 3600 : b.ttl;
  if (!method || !Array.isArray(paths) || paths.length === 0 || paths.length > 400 || !paths.every(isKitPath) || typeof ttl !== "number" || ttl < 60 || !paths.every((p) => ttl <= ttlMax(method, p))) return json({ error: "bad-request" }, 400);
  if (method === "PUT" && !paths.every((p) => p.startsWith("out/"))) return json({ error: "bad-request" }, 400);
  const exp = Math.floor(deps.now / 1000) + Math.floor(ttl);
  const origin = deps.origin ?? url.origin;
  const urls: Record<string, string> = {};
  for (const p of paths) urls[p] = `${origin}${STUDIO_KIT_PATH}?p=${encodeURIComponent(p)}&e=${exp}&s=${kitSig(method, p, exp, key)}`;
  return json({ ok: true, exp, urls });
}

/** The feed key's join (#1243): out/<join>00 … out/<join>NN become media/<to>, one block each, on the server. */
async function join(b: Record<string, unknown>, deps: KitDeps, url: URL): Promise<Response> {
  const { join: prefix, count, to } = b;
  if (!isKitPath(prefix) || !prefix.startsWith("out/") || typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 100 || !isMediaName(to)) return json({ error: "bad-request" }, 400);
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  if (!deps.blob.join) return json({ error: "not-supported" }, 501);
  const sources = Array.from({ length: count }, (_, i) => PREFIX + prefix + String(i).padStart(2, "0"));
  for (const s of sources) if (!(await deps.blob.etag(s))) return json({ error: "missing-part", part: s.slice(PREFIX.length) }, 404);
  const done = await deps.blob.join(PREFIX + "media/" + to, sources, mediaType(to));
  const origin = deps.origin ?? url.origin;
  return json({ ok: true, bytes: done.bytes, url: `${origin}${STUDIO_KIT_PATH}?m=${encodeURIComponent(to)}` });
}

const live = (request: Request): KitDeps => {
  const env = process.env;
  const now = Date.now();
  return { env, blob: pickBlob(env), now, origin: env.SITE_ORIGIN?.trim() || new URL(request.url).origin, desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now } };
};
export const GET = (request: Request) => kitGet(request, live(request));
export const PUT = (request: Request) => kitPut(request, live(request));
export const POST = (request: Request) => kitPost(request, live(request));
