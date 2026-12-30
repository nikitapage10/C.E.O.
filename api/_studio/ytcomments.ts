/**
 * The show's YouTube comments (#1391): read them, and answer one as the show, through Google's own YouTube Data API.
 * The grant is its own (`ytcomments`, exactly `youtube.force-ssl`, api/_haven/google/oauth.ts), apart from the upload
 * grant, so uploads keep their narrow one. Google has no narrower scope for comments: this one could also edit or
 * delete videos and comments, and nothing here does. Three calls only: which channel the grant is for, the channel's
 * comment threads, and one reply.
 *
 * A reply goes out only when the grant is the show's own channel (never Nikita's personal one) and the comment is on
 * the show's channel. YouTube's API has no way to like a comment. Quota: 1 unit a page and about 52 a reply, of 10,000
 * a day. Comments go back to the caller and are never kept or logged. Underscore folder: never served as a function.
 */

import { accessToken, GrantRefusedError, type HavenClient, type StoredGrant } from "../_haven/google/oauth.js";
import type { HomeVault } from "../_haven/devices/vault.js";
import { SHOW_CHANNEL } from "./youtube.js";

const API = "https://www.googleapis.com/youtube/v3";

export interface YtCommentsDeps {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  client: Pick<HavenClient, "clientId" | "clientSecret">;
  vault: HomeVault;
  now: number;
}

export interface YtComment {
  id: string;
  video: string;
  message: string;
  from: string;
  at: string;
  likes: number;
  replies: number;
  /** The show wrote it, or one of the replies YouTube sent along is the show's. */
  answered: boolean;
}

type Failure = { ok: false; error: "not-connected" | "refused" | "wrong-channel" | "not-ours" | "quota" | "youtube-down"; status: number };
type Json = Record<string, unknown>;

const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const arr = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const author = (snippet: Json) => text(obj(snippet.authorChannelId).value, 64);
const DOWN: Failure = { ok: false, error: "youtube-down", status: 502 };

async function call(deps: YtCommentsDeps, token: string, path: string, body?: unknown): Promise<{ ok: true; data: Json } | Failure> {
  const res = await deps
    .fetch(`${API}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(20_000),
      redirect: "error",
    })
    .catch(() => null);
  if (!res) return DOWN;
  const data = obj(await res.json().catch(() => null));
  if (res.ok) return { ok: true, data };
  const reason = text(arr(obj(data.error).errors)[0]?.reason, 60);
  return /quotaExceeded|dailyLimitExceeded|rateLimitExceeded/i.test(reason) ? { ok: false, error: "quota", status: 429 } : DOWN;
}

/** A token for the comments grant, once it is known to be the show's channel. */
async function open(deps: YtCommentsDeps): Promise<{ ok: true; token: string } | Failure> {
  const grant = await deps.vault.read<StoredGrant>("google-ytcomments").catch(() => null);
  if (!grant) return { ok: false, error: "not-connected", status: 409 };
  if (grant.refused) return { ok: false, error: "refused", status: 409 };
  let token: string;
  try {
    token = await accessToken(deps.fetch, deps.client, "ytcomments", grant.refresh, deps.now);
  } catch (e) {
    if (!(e instanceof GrantRefusedError)) return DOWN;
    await deps.vault.write("google-ytcomments", { ...grant, refused: true }).catch(() => undefined);
    return { ok: false, error: "refused", status: 409 };
  }
  const me = await call(deps, token, "/channels?part=id&mine=true");
  if (!me.ok) return me;
  if (arr(me.data.items)[0]?.id !== SHOW_CHANNEL) return { ok: false, error: "wrong-channel", status: 409 };
  return { ok: true, token };
}

/** One page of comments on the show's videos, newest first. */
export async function readYtComments(deps: YtCommentsDeps, page?: string): Promise<{ ok: true; comments: YtComment[]; next?: string } | Failure> {
  const at = await open(deps);
  if (!at.ok) return at;
  const r = await call(deps, at.token, `/commentThreads?part=snippet,replies&allThreadsRelatedToChannelId=${SHOW_CHANNEL}&order=time&maxResults=100&textFormat=plainText${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`);
  if (!r.ok) return r;
  const next = text(r.data.nextPageToken, 2_000);
  return {
    ok: true,
    ...(next ? { next } : {}),
    comments: arr(r.data.items).map((t) => {
      const thread = obj(t.snippet);
      const top = obj(obj(thread.topLevelComment).snippet);
      return {
        id: text(t.id, 128),
        video: text(thread.videoId, 20),
        message: text(top.textDisplay, 2_200),
        from: text(top.authorDisplayName, 100),
        at: text(top.publishedAt, 40),
        likes: num(top.likeCount),
        replies: num(thread.totalReplyCount),
        answered: author(top) === SHOW_CHANNEL || arr(obj(t.replies).comments).some((c) => author(obj(c.snippet)) === SHOW_CHANNEL),
      };
    }),
  };
}

/** Answers one comment thread on the show's channel, as the show. */
export async function replyYtComment(deps: YtCommentsDeps, thread: string, message: string): Promise<{ ok: true; id: string } | Failure> {
  const at = await open(deps);
  if (!at.ok) return at;
  const found = await call(deps, at.token, `/commentThreads?part=snippet&id=${encodeURIComponent(thread)}`);
  if (!found.ok) return found;
  if (obj(arr(found.data.items)[0]?.snippet).channelId !== SHOW_CHANNEL) return { ok: false, error: "not-ours", status: 403 };
  const sent = await call(deps, at.token, "/comments?part=snippet", { snippet: { parentId: thread, textOriginal: message } });
  return sent.ok ? { ok: true, id: text(sent.data.id, 128) } : sent;
}
