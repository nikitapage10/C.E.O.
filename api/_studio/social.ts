/**
 * The Studio's posting line (#1225): finished zombie-guide episodes go to Instagram Reels and TikTok through Zernio
 * (zernio.com, free for two connected accounts), and the Director's thread reads the comments they get. Azure only:
 * the key is the Function App's ZERNIO_API_KEY (Key Vault `zernio-api-key`), sent only in the Authorization header.
 *
 *   POST /api/studio-social { mode: "accounts" }                                  → { accounts: [{ id, platform, username, active }] }
 *   POST /api/studio-social { mode: "presign", filename, contentType, size }      → { uploadUrl, publicUrl }  (PUT the file to uploadUrl)
 *   POST /api/studio-social { mode: "draft", caption, video, cover?, platforms, story? }  → { id, status }  (a Zernio draft, never published; story: an Instagram Story, 2026-11-26)
 *   POST /api/studio-social { mode: "carousel", caption, images, platforms }   → { id, status }  (an image carousel draft, 2 to 20 JPEG/PNG
 *                                                                                  links in order: an Instagram carousel and/or a TikTok photo post with no
 *                                                                                  music added, #1265; publish it like any other draft)
 *   POST /api/studio-social { mode: "publish", id, at?, slot? }                   → { id, status: "scheduled", at }  (only a draft this route made; `at` schedules it for a set time, up to 30 days out, 2026-11-26; with `at`, a post this route already scheduled is moved to the new time)
 *   POST /api/studio-social { mode: "cancel", id }                                → { id, cancelled: true }  (only a draft or scheduled post this route made, never a published one; 2026-11-29, Ch 8 v1 held)
 *   POST /api/studio-social { mode: "status", id }                                → { id, status, platforms: [{ platform, status, url? }] }
 *   POST /api/studio-social { mode: "comments", cursor? }                         → { posts: [{ id, accountId, platform, permalink, comments, text }], next? }  (newest first; `next` is the cursor for older Instagram posts, TikTok gives only its newest page)
 *   POST /api/studio-social { mode: "posts", page? }                              → { posts: [{ id, platform, url, at, comments, text }] }  (every published post, 50 a page; a TikTok post's id works in "thread", so older posts' comments can be read)
 *   POST /api/studio-social { mode: "yt-comments", page? }                        → { comments: [{ id, video, message, from, at, likes, replies, answered }], next? }  (the show's YouTube comments, ./ytcomments.ts)
 *   POST /api/studio-social { mode: "yt-reply", commentId, message }              → { id }  (answers one as the show)
 *   POST /api/studio-social { mode: "like", postId, accountId, commentId }        → { liked: true }  (likes a comment as the show; 409 like-not-supported where the platform's connection can't)
 *   POST /api/studio-social { mode: "reply", postId, accountId, commentId, message } → { id }  (a reply Nikita OKed, as the show)
 *   POST /api/studio-social { mode: "thread", postId, accountId, commentId? }     → { comments: [{ id, message, from, at, likes, replies, canReply, liked }] }  (`liked`: by the show, TikTok only; with `commentId`, that comment's replies)
 *   POST /api/studio-social { mode: "slot", slot } | { mode: "slots" } | { mode: "slot-state", id, state, confirmed? } | { mode: "slot-rehearse", id }
 *                                                                                   the backup poster's slots (./slots.ts, 2026-12-23): a finished post kept
 *                                                                                   for its time, so it goes out even when no Claude session is awake. Every
 *                                                                                   publish here claims its slot first (`slot` names it, else its caption
 *                                                                                   does), so a post never goes out twice
 *   POST /api/studio-social { mode: "stats" }                                     → { at, profiles, posts }  (numbers for the daily growth log, #1227)
 *
 * Who: the feed key only (SUBMIND_FEED_TOKEN, a POST with no query, api/_site/roomkeys.ts), checked by the gate and
 * again here. What it can do: make drafts, and publish a draft this route made (its externalId starts `ceo-studio-`)
 * once Nikita says "go" in the Director thread (his pick, 2026-11-25: the thread publishes on his word in chat). A
 * publish is scheduled a minute out so the upload runs in Zernio, not inside this request. It can't publish anything
 * else in the account or edit a live post. It may reply to or like a comment on one of the show's Instagram or
 * TikTok posts, as the show (Nikita, 2026-11-25: replies in his voice; automatic, with a like, since 2026-12-08). What it
 * reads back: the connected accounts' platform and username, its own drafts' status, and the comments on the show's
 * posts (public on the platforms already; they go only to the thread, never to the Lattice or a public page).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { homeKey, HomeVault } from "../_haven/devices/vault.js";
import { havenClientFrom } from "../_haven/google/oauth.js";
import { roomKeyOf, STUDIO_SOCIAL_PATH } from "../_site/roomkeys.js";
import type { YtCommentsDeps } from "./ytcomments.js";

export { STUDIO_SOCIAL_PATH };
const API = "https://zernio.com/api/v1";
/** Room for a 20-slide carousel's links and a full caption. */
const BODY_MAX = 48_000;
export const CAPTION_MAX = 2_200;
/** A reply's length: kept short on purpose (short replies read best on both platforms). */
export const REPLY_MAX = 300;
const COMMENT_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
export const PLATFORMS = ["instagram", "tiktok"] as const;
export type Platform = (typeof PLATFORMS)[number];
const UPLOAD_TYPES = ["video/mp4", "image/jpeg", "image/png"] as const;
/** 2 GB: a 3-minute 1080x1920 render is a few hundred MB; Zernio takes up to 5 GB. */
const SIZE_MAX = 2 * 1024 ** 3;
const ID = /^[A-Za-z0-9_-]{6,64}$/;
/** A backup slot's id (./slots.ts): ep24, c23-24, f2-ad1. */
const SLOT = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** The externalId every draft this route makes carries: publish refuses any post without it. */
export const MINE = "ceo-studio-";
/** How far out a publish is scheduled, so Zernio does the upload after this request has answered. */
export const PUBLISH_LEAD_MS = 60_000;
/** A carousel's slides: Instagram takes 2 to 20 (TikTok up to 35, so Instagram's cap rules both). */
export const SLIDES_MIN = 2;
export const SLIDES_MAX = 20;
const FILENAME = /^[A-Za-z0-9._-]{1,120}\.(mp4|jpe?g|png)$/;

export type SocialJob =
  | { mode: "accounts" }
  | { mode: "comments"; cursor?: string }
  | { mode: "posts"; page: number }
  | { mode: "stats" }
  | { mode: "presign"; filename: string; contentType: (typeof UPLOAD_TYPES)[number]; size: number }
  | { mode: "draft"; caption: string; video: string; cover?: string; platforms: Platform[]; story?: true }
  | { mode: "carousel"; caption: string; images: string[]; platforms: Platform[] }
  | { mode: "status"; id: string }
  | { mode: "publish"; id: string; at?: string; slot?: string }
  | { mode: "slot"; slot: unknown }
  | { mode: "slots" }
  | { mode: "slot-state"; id: string; state: "waiting" | "held" | "thread"; confirmed?: string }
  | { mode: "slot-rehearse"; id: string }
  | { mode: "cancel"; id: string }
  | { mode: "reply"; postId: string; accountId: string; commentId: string; message: string }
  | { mode: "yt-comments"; page?: string }
  | { mode: "yt-reply"; commentId: string; message: string }
  | { mode: "like"; postId: string; accountId: string; commentId: string }
  | { mode: "thread"; postId: string; accountId: string; commentId?: string };

export interface StudioSocialDeps {
  key: string;
  env: Record<string, string | undefined>;
  now: number;
  fetcher?: typeof fetch;
  /** Where the backup poster's slots are kept (./slots.ts). */
  blob?: BlobBackend | null;
  /** The YouTube comments grant (./ytcomments.ts), when Google is set up. */
  youtube?: YtCommentsDeps | null;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
}

const isText = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
/** A media link Zernio can fetch: https only, no credentials, a sane length. */
export function isMediaUrl(v: unknown): v is string {
  if (typeof v !== "string" || v.length > 2_000) return false;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !u.username && !u.password;
  } catch {
    return false;
  }
}

/** The job a body asks for, or null when it doesn't fit exactly. */
export function parseSocialJob(body: unknown): SocialJob | null {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const keys = Object.keys(b);
  const only = (...allowed: string[]) => keys.every((k) => allowed.includes(k));
  if ((b.mode === "accounts" || b.mode === "stats" || b.mode === "slots") && only("mode")) return { mode: b.mode };
  if (b.mode === "comments" && only("mode", "cursor")) {
    if (b.cursor !== undefined && !isText(b.cursor, 4_000)) return null;
    return { mode: "comments", ...(b.cursor ? { cursor: b.cursor as string } : {}) };
  }
  if (b.mode === "posts" && only("mode", "page")) {
    if (b.page !== undefined && !(Number.isInteger(b.page) && (b.page as number) >= 1 && (b.page as number) <= 100)) return null;
    return { mode: "posts", page: (b.page as number | undefined) ?? 1 };
  }
  if (b.mode === "presign" && only("mode", "filename", "contentType", "size")) {
    const ct = b.contentType;
    if (typeof b.filename !== "string" || !FILENAME.test(b.filename)) return null;
    if (typeof ct !== "string" || !(UPLOAD_TYPES as readonly string[]).includes(ct)) return null;
    if (typeof b.size !== "number" || !Number.isInteger(b.size) || b.size <= 0 || b.size > SIZE_MAX) return null;
    return { mode: "presign", filename: b.filename, contentType: ct as (typeof UPLOAD_TYPES)[number], size: b.size };
  }
  if (b.mode === "draft" && only("mode", "caption", "video", "cover", "platforms", "story")) {
    if (!isText(b.caption, CAPTION_MAX) || !isMediaUrl(b.video)) return null;
    if (b.cover !== undefined && !isMediaUrl(b.cover)) return null;
    const p = b.platforms;
    if (!Array.isArray(p) || p.length === 0 || p.length > PLATFORMS.length || new Set(p).size !== p.length) return null;
    if (!p.every((x) => (PLATFORMS as readonly unknown[]).includes(x))) return null;
    // A story is Instagram's alone: TikTok's posting API has no stories (Nikita's preview stories, 2026-11-26).
    if (b.story !== undefined && (b.story !== true || p.length !== 1 || p[0] !== "instagram")) return null;
    return { mode: "draft", caption: b.caption, video: b.video, ...(b.cover ? { cover: b.cover as string } : {}), platforms: p as Platform[], ...(b.story ? { story: true as const } : {}) };
  }
  if (b.mode === "carousel" && only("mode", "caption", "images", "platforms")) {
    if (!isText(b.caption, CAPTION_MAX)) return null;
    const imgs = b.images;
    if (!Array.isArray(imgs) || imgs.length < SLIDES_MIN || imgs.length > SLIDES_MAX || !imgs.every(isMediaUrl)) return null;
    const p = b.platforms;
    if (!Array.isArray(p) || p.length === 0 || p.length > PLATFORMS.length || new Set(p).size !== p.length) return null;
    if (!p.every((x) => (PLATFORMS as readonly unknown[]).includes(x))) return null;
    return { mode: "carousel", caption: b.caption, images: imgs as string[], platforms: p as Platform[] };
  }
  if (b.mode === "cancel" && only("mode", "id") && typeof b.id === "string" && ID.test(b.id)) return { mode: "cancel", id: b.id };
  if (b.mode === "status" && only("mode", "id") && typeof b.id === "string" && ID.test(b.id)) return { mode: "status", id: b.id };
  if (b.mode === "publish" && only("mode", "id", "at", "slot") && typeof b.id === "string" && ID.test(b.id)) {
    if (b.at !== undefined && !(typeof b.at === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?Z$/.test(b.at) && Number.isFinite(Date.parse(b.at)))) return null;
    if (b.slot !== undefined && !(typeof b.slot === "string" && SLOT.test(b.slot))) return null;
    return { mode: "publish", id: b.id, ...(b.at ? { at: b.at as string } : {}), ...(b.slot ? { slot: b.slot as string } : {}) };
  }
  if (b.mode === "slot" && only("mode", "slot")) return { mode: "slot", slot: b.slot };
  // "waiting" lets the backup send it, so it takes Nikita's words that the cut is finished.
  if (b.mode === "slot-state" && only("mode", "id", "state", "confirmed") && typeof b.id === "string" && SLOT.test(b.id)) {
    if (b.state === "waiting") return typeof b.confirmed === "string" && b.confirmed.trim() && b.confirmed.length <= 300 ? { mode: "slot-state", id: b.id, state: b.state, confirmed: b.confirmed.trim() } : null;
    if ((b.state === "held" || b.state === "thread") && b.confirmed === undefined) return { mode: "slot-state", id: b.id, state: b.state };
    return null;
  }
  if (b.mode === "slot-rehearse" && only("mode", "id") && typeof b.id === "string" && SLOT.test(b.id)) return { mode: "slot-rehearse", id: b.id };
  if (b.mode === "thread" && only("mode", "postId", "accountId", "commentId") && typeof b.postId === "string" && ID.test(b.postId) && typeof b.accountId === "string" && ID.test(b.accountId)) {
    if (b.commentId !== undefined && !(typeof b.commentId === "string" && COMMENT_ID.test(b.commentId))) return null;
    return { mode: "thread", postId: b.postId, accountId: b.accountId, ...(b.commentId ? { commentId: b.commentId as string } : {}) };
  }
  if (b.mode === "yt-comments" && only("mode", "page")) {
    if (b.page !== undefined && !isText(b.page, 2_000)) return null;
    return { mode: "yt-comments", ...(b.page ? { page: b.page as string } : {}) };
  }
  if (b.mode === "yt-reply" && only("mode", "commentId", "message")) {
    if (typeof b.commentId !== "string" || !COMMENT_ID.test(b.commentId) || !isText(b.message, REPLY_MAX)) return null;
    return { mode: "yt-reply", commentId: b.commentId, message: b.message };
  }
  if (b.mode === "like" && only("mode", "postId", "accountId", "commentId") && typeof b.postId === "string" && ID.test(b.postId) && typeof b.accountId === "string" && ID.test(b.accountId)) {
    if (typeof b.commentId !== "string" || !COMMENT_ID.test(b.commentId)) return null;
    return { mode: "like", postId: b.postId, accountId: b.accountId, commentId: b.commentId };
  }
  if (b.mode === "reply" && only("mode", "postId", "accountId", "commentId", "message") && typeof b.postId === "string" && ID.test(b.postId) && typeof b.accountId === "string" && ID.test(b.accountId)) {
    if (typeof b.commentId !== "string" || !COMMENT_ID.test(b.commentId) || !isText(b.message, REPLY_MAX)) return null;
    return { mode: "reply", postId: b.postId, accountId: b.accountId, commentId: b.commentId, message: b.message };
  }
  return null;
}

type Account = { _id?: unknown; platform?: unknown; username?: unknown; isActive?: unknown };

/** What a Zernio call needs: the key, the clock, and a fetch to fake in tests. */
export type ZernioDeps = { key: string; now: number; fetcher?: typeof fetch };

/** One Zernio call. The key goes only in the header, never in a URL, a log or an error. */
export async function zernio(deps: ZernioDeps, method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<{ ok: true; data: unknown } | { ok: false; status: number }> {
  const res = await (deps.fetcher ?? fetch)(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${deps.key}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true, data: await res.json().catch(() => null) };
}

const str = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

async function accounts(deps: ZernioDeps) {
  const r = await zernio(deps, "GET", "/accounts");
  if (!r.ok) return r;
  const list = ((r.data as { accounts?: Account[] } | null)?.accounts ?? []).filter((a) => a && typeof a === "object");
  return { ok: true as const, data: list.map((a) => ({ id: str(a._id) ?? "", platform: str(a.platform) ?? "", username: str(a.username) ?? "", active: a.isActive !== false })) };
}

/** The Zernio post a draft becomes: always `isDraft`, TikTok public with comments on and the AI label set honestly. */
export function draftBody(job: SocialJob & { mode: "draft" }, accountIds: Record<Platform, string>, now: number) {
  return {
    content: job.caption,
    isDraft: true,
    externalId: `${MINE}${now}`,
    mediaItems: [{ type: "video", url: job.video, ...(job.cover ? { thumbnail: job.cover, instagramThumbnail: job.cover } : {}) }],
    platforms: job.platforms.map((platform) => ({ platform, accountId: accountIds[platform], ...(job.story ? { platformSpecificData: { contentType: "story" } } : {}) })),
    ...(job.platforms.includes("tiktok")
      ? {
          tiktokSettings: {
            privacyLevel: "PUBLIC_TO_EVERYONE",
            allowComment: true,
            allowDuet: true,
            allowStitch: true,
            commercialContentType: "none",
            contentPreviewConfirmed: true,
            expressConsentGiven: true,
            mediaType: "video",
            videoMadeWithAi: true,
            ...(job.cover ? { videoCoverImageUrl: job.cover } : {}),
          },
        }
      : {}),
  };
}

/**
 * The Zernio post a carousel becomes (#1265): always `isDraft`, the slides as images in order. On TikTok it's a photo
 * post: public, comments on, the first slide as its cover, and no music added (the carousels run silent).
 */
export function carouselBody(job: SocialJob & { mode: "carousel" }, accountIds: Record<Platform, string>, now: number) {
  return {
    content: job.caption,
    isDraft: true,
    externalId: `${MINE}${now}`,
    mediaItems: job.images.map((url) => ({ type: "image", url })),
    platforms: job.platforms.map((platform) => ({ platform, accountId: accountIds[platform] })),
    ...(job.platforms.includes("tiktok")
      ? {
          tiktokSettings: {
            privacyLevel: "PUBLIC_TO_EVERYONE",
            allowComment: true,
            commercialContentType: "none",
            contentPreviewConfirmed: true,
            expressConsentGiven: true,
            mediaType: "photo",
            photoCoverIndex: 0,
            autoAddMusic: false,
          },
        }
      : {}),
  };
}

/** Make a draft of a video or a carousel in Zernio: never published here. */
export async function makeDraft(deps: ZernioDeps, job: SocialJob & { mode: "draft" | "carousel" }): Promise<{ ok: true; id: string; status: string } | { ok: false; error: string; status: number }> {
  const no = (status: number) => ({ ok: false as const, error: `zernio-${status}`, status: status === 401 || status === 403 ? 503 : 502 });
  const r = await accounts(deps);
  if (!r.ok) return no(r.status);
  const ids = {} as Record<Platform, string>;
  for (const p of job.platforms) {
    const found = r.data.find((a) => a.platform === p && a.active && a.id);
    if (!found) return { ok: false, error: `no-${p}-account`, status: 409 };
    ids[p] = found.id;
  }
  const made = await zernio(deps, "POST", "/posts", job.mode === "draft" ? draftBody(job, ids, deps.now) : carouselBody(job, ids, deps.now));
  if (!made.ok) return no(made.status);
  const post = (made.data as { post?: { _id?: unknown; status?: unknown } } | null)?.post;
  return { ok: true, id: str(post?._id) ?? "", status: str(post?.status) ?? "draft" };
}

/** Publish one of this route's own drafts, a minute out or at a set time (at most 30 days ahead). Refuses anything else in the account. */
export async function publishDraft(deps: ZernioDeps, id: string, when?: string): Promise<{ ok: true; at: string } | { ok: false; error: string; status: number }> {
  if (!ID.test(id)) return { ok: false, error: "bad-request", status: 400 };
  const set = when === undefined ? null : Date.parse(when);
  if (set !== null && (!Number.isFinite(set) || set < deps.now + PUBLISH_LEAD_MS || set > deps.now + 30 * 86_400_000)) return { ok: false, error: "bad-time", status: 400 };
  const r = await zernio(deps, "GET", `/posts/${encodeURIComponent(id)}`);
  if (!r.ok) return { ok: false, error: `zernio-${r.status}`, status: r.status === 401 || r.status === 403 ? 503 : 502 };
  const d = r.data as { post?: Record<string, unknown> } & Record<string, unknown>;
  const post = (d?.post ?? d ?? {}) as { status?: unknown; externalId?: unknown };
  if (typeof post.externalId !== "string" || !post.externalId.startsWith(MINE)) return { ok: false, error: "not-ours", status: 403 };
  // A post already scheduled by this route can be moved to a new set time (Nikita 2026-11-28: re-slot a carousel); it is never published early.
  if (post.status !== "draft" && !(post.status === "scheduled" && set !== null)) return { ok: false, error: "not-a-draft", status: 409 };
  const at = new Date(set ?? deps.now + PUBLISH_LEAD_MS).toISOString();
  const put = await zernio(deps, "PUT", `/posts/${encodeURIComponent(id)}`, { isDraft: false, scheduledFor: at });
  if (!put.ok) return { ok: false, error: `zernio-${put.status}`, status: put.status === 401 || put.status === 403 ? 503 : 502 };
  console.log(JSON.stringify({ at: new Date(deps.now).toISOString(), event: "studio.social.publish", id, scheduledFor: at }));
  return { ok: true, at };
}

/** Cancel one of this route's own posts that hasn't gone out (a draft or scheduled post); a published post is refused. */
export async function cancelPost(deps: ZernioDeps, id: string): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  if (!ID.test(id)) return { ok: false, error: "bad-request", status: 400 };
  const r = await zernio(deps, "GET", `/posts/${encodeURIComponent(id)}`);
  if (!r.ok) return { ok: false, error: `zernio-${r.status}`, status: r.status === 401 || r.status === 403 ? 503 : 502 };
  const d = r.data as { post?: Record<string, unknown> } & Record<string, unknown>;
  const post = (d?.post ?? d ?? {}) as { status?: unknown; externalId?: unknown };
  if (typeof post.externalId !== "string" || !post.externalId.startsWith(MINE)) return { ok: false, error: "not-ours", status: 403 };
  if (post.status !== "draft" && post.status !== "scheduled") return { ok: false, error: "already-out", status: 409 };
  const del = await zernio(deps, "DELETE", `/posts/${encodeURIComponent(id)}`);
  if (!del.ok) return { ok: false, error: `zernio-${del.status}`, status: del.status === 401 || del.status === 403 ? 503 : 502 };
  console.log(JSON.stringify({ at: new Date(deps.now).toISOString(), event: "studio.social.cancel", id }));
  return { ok: true };
}

const fail = (status: number) => json({ error: `zernio-${status}` }, status === 401 || status === 403 ? 503 : 502);

/** POST /api/studio-social: the feed key only. */
export async function studioSocial(request: Request, deps: StudioSocialDeps): Promise<Response> {
  if (request.method !== "POST") return json({ error: "method" }, 405);
  if (new URL(request.url).search !== "") return json({ error: "bad-request" }, 400);
  if (roomKeyOf(request, deps.env) !== "feed") return json({ error: "unauthorized" }, 401);
  if (!deps.key) return json({ error: "not-set-up" }, 503);
  const raw = await request.text();
  if (raw.length > BODY_MAX) return json({ error: "too-big" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad-request" }, 400);
  }
  const job = parseSocialJob(body);
  if (!job) return json({ error: "bad-request" }, 400);

  try {
    if (job.mode === "accounts") {
      const r = await accounts(deps);
      return r.ok ? json({ accounts: r.data }) : fail(r.status);
    }
    if (job.mode === "stats") {
      const { readSocial } = await import("./stats.js");
      const got = await readSocial(deps);
      if (!got) return json({ error: "zernio-down" }, 502);
      return json({ at: new Date(deps.now).toISOString(), profiles: got.profiles, posts: got.posts });
    }
    if (job.mode === "cancel") {
      const r = await cancelPost(deps, job.id);
      if (r.ok && deps.blob) await (await import("./slots.js")).holdCancelled(deps.blob, job.id, deps.now).catch(() => undefined);
      return r.ok ? json({ id: job.id, cancelled: true }) : json({ error: r.error }, r.status);
    }
    if (job.mode === "slot" || job.mode === "slots" || job.mode === "slot-state" || job.mode === "slot-rehearse") {
      if (!deps.blob) return json({ error: "not-set-up" }, 503);
      const slots = await import("./slots.js");
      if (job.mode === "slots") return json({ slots: await slots.listSlots(deps.blob), beat: await slots.lastBeat(deps.blob) });
      if (job.mode === "slot-rehearse") {
        const got = await slots.rehearseSlot({ zernio: deps, blob: deps.blob, now: Date.now }, job.id);
        return json(got, got.ok ? 200 : 502);
      }
      const post = job.mode === "slot" ? slots.readSlot(job.slot) : null;
      if (job.mode === "slot" && !post) return json({ error: "bad-slot" }, 400);
      const got = post ? await slots.keepSlot(deps.blob, post, deps.now) : job.mode === "slot-state" ? await slots.setSlot(deps.blob, job.id, job.state, deps.now, job.confirmed) : null;
      if (!got) return json({ error: "bad-request" }, 400);
      return got.ok ? json({ ok: true, id: got.slot.id, state: got.slot.state, at: got.slot.at }) : json({ error: got.error }, got.status);
    }
    if (job.mode === "presign") {
      const r = await zernio(deps, "POST", "/media/presign", { filename: job.filename, contentType: job.contentType, size: job.size });
      if (!r.ok) return fail(r.status);
      const d = r.data as { uploadUrl?: unknown; publicUrl?: unknown } | null;
      if (!isMediaUrl(d?.uploadUrl) || !isMediaUrl(d?.publicUrl)) return json({ error: "zernio-shape" }, 502);
      return json({ uploadUrl: d.uploadUrl, publicUrl: d.publicUrl });
    }
    if (job.mode === "draft" || job.mode === "carousel") {
      const made = await makeDraft(deps, job);
      return made.ok ? json({ id: made.id, status: made.status }, 201) : json({ error: made.error }, made.status);
    }
    if (job.mode === "publish") {
      const { guardedPublish } = await import("./slots.js");
      const r = await guardedPublish(deps, deps.blob, job.id, job.at, job.slot);
      return r.ok ? json({ id: job.id, status: "scheduled", at: r.at }) : json({ error: r.error }, r.status);
    }
    if (job.mode === "reply") {
      const r = await accounts(deps);
      if (!r.ok) return fail(r.status);
      const acct = r.data.find((a) => a.id === job.accountId && a.active);
      if (!acct || !(PLATFORMS as readonly string[]).includes(acct.platform)) return json({ error: "not-ours" }, 403);
      const sent = await zernio(deps, "POST", `/inbox/comments/${encodeURIComponent(job.postId)}`, { accountId: job.accountId, commentId: job.commentId, message: job.message });
      if (!sent.ok) return fail(sent.status);
      console.log(JSON.stringify({ at: new Date(deps.now).toISOString(), event: "studio.social.reply", platform: acct.platform, postId: job.postId }));
      return json({ id: str((sent.data as { data?: { commentId?: unknown } } | null)?.data?.commentId) ?? "" }, 201);
    }
    if (job.mode === "yt-comments" || job.mode === "yt-reply") {
      if (!deps.youtube) return json({ error: "not-set-up" }, 503);
      const { readYtComments, replyYtComment } = await import("./ytcomments.js");
      if (job.mode === "yt-comments") {
        const r = await readYtComments(deps.youtube, job.page);
        return r.ok ? json({ comments: r.comments, ...(r.next ? { next: r.next } : {}) }) : json({ error: r.error }, r.status);
      }
      const r = await replyYtComment(deps.youtube, job.commentId, job.message);
      if (!r.ok) return json({ error: r.error }, r.status);
      console.log(JSON.stringify({ at: new Date(deps.now).toISOString(), event: "studio.social.reply", platform: "youtube" }));
      return json({ id: r.id }, 201);
    }
    if (job.mode === "like") {
      const r = await accounts(deps);
      if (!r.ok) return fail(r.status);
      const acct = r.data.find((a) => a.id === job.accountId && a.active);
      if (!acct || !(PLATFORMS as readonly string[]).includes(acct.platform)) return json({ error: "not-ours" }, 403);
      const sent = await zernio(deps, "POST", `/inbox/comments/${encodeURIComponent(job.postId)}/${encodeURIComponent(job.commentId)}/like`, { accountId: job.accountId });
      // Zernio's 400: this connection can't like (TikTok outside its Business app, Instagram without Facebook Login).
      if (!sent.ok) return sent.status === 400 ? json({ error: "like-not-supported" }, 409) : fail(sent.status);
      console.log(JSON.stringify({ at: new Date(deps.now).toISOString(), event: "studio.social.like", platform: acct.platform, postId: job.postId }));
      return json({ liked: true });
    }
    if (job.mode === "posts") {
      const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
      const r = await zernio(deps, "GET", `/analytics?limit=50&page=${job.page}&sortBy=date&order=desc&fromDate=${day(deps.now - 360 * 86_400_000)}&toDate=${day(deps.now + 86_400_000)}`);
      if (!r.ok) return fail(r.status);
      const list = ((r.data as { posts?: Record<string, unknown>[] } | null)?.posts ?? []).filter((p) => p && (p.platform === "instagram" || p.platform === "tiktok") && isMediaUrl(p.platformPostUrl));
      return json({
        posts: list.map((p) => {
          const url = p.platformPostUrl as string;
          return { id: str(p.platformPostId) ?? /\/(?:video|photo)\/(\d+)/.exec(url)?.[1] ?? "", platform: str(p.platform) ?? "", url, at: str(p.publishedAt) ?? "", comments: num((p.analytics as Record<string, unknown> | undefined)?.comments), text: (str(p.content) ?? "").slice(0, 200) };
        }),
      });
    }
    if (job.mode === "status") {
      const r = await zernio(deps, "GET", `/posts/${encodeURIComponent(job.id)}`);
      if (!r.ok) return fail(r.status);
      const d = r.data as { post?: Record<string, unknown> } & Record<string, unknown>;
      const post = (d?.post ?? d ?? {}) as { _id?: unknown; status?: unknown; platforms?: { platform?: unknown; status?: unknown; platformPostUrl?: unknown }[] };
      const platforms = (Array.isArray(post.platforms) ? post.platforms : []).map((p) => ({ platform: str(p.platform) ?? "", status: str(p.status) ?? "", ...(isMediaUrl(p.platformPostUrl) ? { url: p.platformPostUrl } : {}) }));
      return json({ id: job.id, status: str(post.status) ?? "", platforms });
    }
    if (job.mode === "comments") {
      const r = await zernio(deps, "GET", `/inbox/comments?limit=50&sortBy=date&sortOrder=desc${job.cursor ? `&cursor=${encodeURIComponent(job.cursor)}` : ""}`);
      if (!r.ok) return fail(r.status);
      const list = ((r.data as { data?: Record<string, unknown>[] } | null)?.data ?? []).filter((p) => p && (p.platform === "instagram" || p.platform === "tiktok"));
      const page = (r.data as { pagination?: { hasMore?: unknown; nextCursor?: unknown } } | null)?.pagination;
      const next = page?.hasMore === true ? str(page.nextCursor) : undefined;
      return json({
        ...(next ? { next } : {}),
        posts: list.map((p) => ({ id: str(p.id) ?? "", accountId: str(p.accountId) ?? "", platform: str(p.platform) ?? "", permalink: isMediaUrl(p.permalink) ? p.permalink : undefined, comments: num(p.commentCount), text: (str(p.content) ?? "").slice(0, 200) })),
      });
    }
    const r = await zernio(deps, "GET", `/inbox/comments/${encodeURIComponent(job.postId)}?accountId=${encodeURIComponent(job.accountId)}&limit=100${job.commentId ? `&commentId=${encodeURIComponent(job.commentId)}` : ""}`);
    if (!r.ok) return fail(r.status);
    const list = ((r.data as { comments?: Record<string, unknown>[] } | null)?.comments ?? []).filter((c) => c && typeof c === "object");
    return json({
      comments: list.map((c) => {
        const from = c.from as { username?: unknown; name?: unknown } | undefined;
        return { id: str(c.id) ?? "", message: (str(c.message) ?? "").slice(0, 2_200), from: str(from?.username) ?? str(from?.name) ?? "", at: str(c.createdTime) ?? "", likes: num(c.likeCount), replies: num(c.replyCount), canReply: c.canReply === true, liked: c.isLiked === true };
      }),
    });
  } catch {
    return json({ error: "zernio-down" }, 502);
  }
}

export function POST(request: Request): Promise<Response> {
  const env = process.env;
  const now = Date.now();
  const blob = pickBlob(env);
  const sealKey = homeKey(env.HOME_TOKEN_KEY, "seal");
  const client = havenClientFrom(env);
  const youtube = blob && sealKey && client ? { fetch: (u: string, i?: RequestInit) => fetch(u, i), client, vault: new HomeVault(blob, sealKey), now } : null;
  return studioSocial(request, { key: env.ZERNIO_API_KEY?.trim() ?? "", env, now, blob, youtube });
}
