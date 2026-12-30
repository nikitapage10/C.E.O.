import { describe, expect, it } from "vitest";
import { isFeedWrite } from "../_site/roomkeys.ts";
import { draftBody, parseSocialJob, studioSocial, type Platform, type SocialJob } from "./social.ts";

/** The Studio's posting line (#1225). Every key, id and link here is made up. */

const ORIGIN = "https://ceo.test";
const NOW = Date.parse("2026-11-25T05:00:00Z");
const FEED = "test-feed-key-not-a-real-one-0123456789abcdef";
const LOG = "test-log-key-not-a-real-one-0123456789abcdef";
const ENV = { SUBMIND_FEED_TOKEN: FEED, SUBMIND_LOG_TOKEN: LOG };
const VIDEO = "https://media.zernio.test/u/ep3.mp4";

type Call = { url: string; method: string; auth: string | null; body: unknown };

function fakeZernio(routes: Record<string, unknown>) {
  const calls: Call[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({ url, method, auth: new Headers(init?.headers).get("authorization"), body: init?.body ? JSON.parse(String(init.body)) : undefined });
    const path = url.replace("https://zernio.com/api/v1", "").split("?")[0];
    const hit = routes[`${method} ${path}`];
    if (hit === undefined) return new Response("{}", { status: 404 });
    if (typeof hit === "number") return new Response("{}", { status: hit });
    return new Response(JSON.stringify(hit), { status: 200 });
  }) as typeof fetch;
  return { fetcher, calls };
}

const ACCOUNTS = { accounts: [{ _id: "acc_ig_0001", platform: "instagram", username: "show", isActive: true }, { _id: "acc_tt_0001", platform: "tiktok", username: "show", isActive: true }] };

function post(body: unknown, fetcher: typeof fetch, key = FEED, zkey = "test-zernio-key") {
  return studioSocial(new Request(`${ORIGIN}/api/studio-social`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify(body) }), { key: zkey, env: ENV, now: NOW, fetcher });
}

describe("studio-social", () => {
  it("is a feed-key write the gate lets through", () => {
    expect(isFeedWrite(new Request(`${ORIGIN}/api/studio-social`, { method: "POST" }))).toBe(true);
  });

  it("refuses the read key, other methods and a query", async () => {
    const { fetcher, calls } = fakeZernio({ "GET /accounts": ACCOUNTS });
    expect((await post({ mode: "accounts" }, fetcher, LOG)).status).toBe(401);
    expect((await studioSocial(new Request(`${ORIGIN}/api/studio-social`, { method: "GET" }), { key: "k", env: ENV, now: NOW, fetcher })).status).toBe(405);
    expect((await studioSocial(new Request(`${ORIGIN}/api/studio-social?x=1`, { method: "POST", headers: { Authorization: `Bearer ${FEED}` }, body: "{}" }), { key: "k", env: ENV, now: NOW, fetcher })).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("answers not-set-up without a Zernio key", async () => {
    const { fetcher } = fakeZernio({});
    expect((await post({ mode: "accounts" }, fetcher, FEED, "")).status).toBe(503);
  });

  it("lists accounts with the key only in the header", async () => {
    const { fetcher, calls } = fakeZernio({ "GET /accounts": ACCOUNTS });
    const res = await post({ mode: "accounts" }, fetcher);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ accounts: [{ id: "acc_ig_0001", platform: "instagram", username: "show", active: true }, { id: "acc_tt_0001", platform: "tiktok", username: "show", active: true }] });
    expect(calls[0]?.auth).toBe("Bearer test-zernio-key");
    expect(calls[0]?.url).not.toContain("test-zernio-key");
  });

  it("makes a draft, never a published post", async () => {
    const { fetcher, calls } = fakeZernio({ "GET /accounts": ACCOUNTS, "POST /posts": { post: { _id: "post_0001", status: "draft" } } });
    const res = await post({ mode: "draft", caption: "They're eating your neighbors.", video: VIDEO, platforms: ["instagram", "tiktok"] }, fetcher);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: "post_0001", status: "draft" });
    const made = calls.find((c) => c.method === "POST")!.body as Record<string, unknown>;
    expect(made.isDraft).toBe(true);
    expect(made.externalId).toBe(`ceo-studio-${NOW}`);
    expect(made.publishNow).toBeUndefined();
    expect(made.scheduledFor).toBeUndefined();
    expect(made.platforms).toEqual([{ platform: "instagram", accountId: "acc_ig_0001" }, { platform: "tiktok", accountId: "acc_tt_0001" }]);
  });

  it("makes a carousel draft of 2 to 20 slides in order, a silent TikTok photo post (#1265)", async () => {
    const { fetcher, calls } = fakeZernio({ "GET /accounts": ACCOUNTS, "POST /posts": { post: { _id: "post_0002", status: "draft" } } });
    const slides = [1, 2, 3].map((i) => `https://media.zernio.test/u/slide-${i}.jpg`);
    const res = await post({ mode: "carousel", caption: "He escaped the trading floor.", images: slides, platforms: ["instagram", "tiktok"] }, fetcher);
    expect(res.status).toBe(201);
    const made = calls.find((c) => c.method === "POST")!.body as Record<string, unknown>;
    expect(made).toMatchObject({ isDraft: true, externalId: `ceo-studio-${NOW}`, content: "He escaped the trading floor." });
    expect(made.scheduledFor).toBeUndefined();
    expect(made.mediaItems).toEqual(slides.map((url) => ({ type: "image", url })));
    expect(made.tiktokSettings).toMatchObject({ mediaType: "photo", photoCoverIndex: 0, autoAddMusic: false, privacyLevel: "PUBLIC_TO_EVERYONE" });
    const igOnly = await post({ mode: "carousel", caption: "c", images: slides, platforms: ["instagram"] }, fetcher);
    expect(igOnly.status).toBe(201);
    expect((calls.filter((c) => c.method === "POST")[1]!.body as Record<string, unknown>).tiktokSettings).toBeUndefined();
    expect(parseSocialJob({ mode: "carousel", caption: "c", images: [slides[0]], platforms: ["instagram"] })).toBeNull();
    expect(parseSocialJob({ mode: "carousel", caption: "c", images: Array(21).fill(slides[0]), platforms: ["instagram"] })).toBeNull();
    expect(parseSocialJob({ mode: "carousel", caption: "c", images: ["http://x.test/a.jpg", slides[0]], platforms: ["instagram"] })).toBeNull();
    expect(parseSocialJob({ mode: "carousel", caption: "c", images: slides, platforms: ["instagram"], story: true })).toBeNull();
  });

  it("publishes only its own drafts, a minute out", async () => {
    const { fetcher, calls } = fakeZernio({
      "GET /posts/post_mine1": { post: { _id: "post_mine1", status: "draft", externalId: "ceo-studio-1" } },
      "PUT /posts/post_mine1": { post: { _id: "post_mine1", status: "scheduled" } },
      "GET /posts/post_other": { post: { _id: "post_other", status: "draft", externalId: "someone-else" } },
      "GET /posts/post_live1": { post: { _id: "post_live1", status: "published", externalId: "ceo-studio-2" } },
    });
    const ok = await post({ mode: "publish", id: "post_mine1" }, fetcher);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ id: "post_mine1", status: "scheduled", at: "2026-11-25T05:01:00.000Z" });
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ isDraft: false, scheduledFor: "2026-11-25T05:01:00.000Z" });
    expect((await post({ mode: "publish", id: "post_other" }, fetcher)).status).toBe(403);
    expect((await post({ mode: "publish", id: "post_live1" }, fetcher)).status).toBe(409);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("makes an Instagram Story draft, and refuses a story anywhere else (2026-11-26)", () => {
    const job = parseSocialJob({ mode: "draft", caption: "New chapter out.", video: VIDEO, platforms: ["instagram"], story: true });
    expect(job).toMatchObject({ story: true });
    const body = draftBody(job as SocialJob & { mode: "draft" }, { instagram: "acc_ig", tiktok: "acc_tt" } as Record<Platform, string>, NOW);
    expect(body.platforms).toEqual([{ platform: "instagram", accountId: "acc_ig", platformSpecificData: { contentType: "story" } }]);
    expect(body.isDraft).toBe(true);
    expect(parseSocialJob({ mode: "draft", caption: "x", video: VIDEO, platforms: ["tiktok"], story: true })).toBeNull();
    expect(parseSocialJob({ mode: "draft", caption: "x", video: VIDEO, platforms: ["instagram", "tiktok"], story: true })).toBeNull();
    expect(parseSocialJob({ mode: "draft", caption: "x", video: VIDEO, platforms: ["instagram"], story: "yes" })).toBeNull();
  });

  it("schedules its own draft for a set time, within 30 days (2026-11-26)", async () => {
    const { fetcher, calls } = fakeZernio({
      "GET /posts/post_mine1": { post: { _id: "post_mine1", status: "draft", externalId: "ceo-studio-1" } },
      "PUT /posts/post_mine1": { post: { _id: "post_mine1", status: "scheduled" } },
    });
    const ok = await post({ mode: "publish", id: "post_mine1", at: "2026-11-26T15:00:00Z" }, fetcher);
    expect(await ok.json()).toEqual({ id: "post_mine1", status: "scheduled", at: "2026-11-26T15:00:00.000Z" });
    expect(calls.find((c) => c.method === "PUT")?.body).toEqual({ isDraft: false, scheduledFor: "2026-11-26T15:00:00.000Z" });
    expect((await post({ mode: "publish", id: "post_mine1", at: "2026-11-25T04:00:00Z" }, fetcher)).status).toBe(400);
    expect((await post({ mode: "publish", id: "post_mine1", at: "2027-02-01T00:00:00Z" }, fetcher)).status).toBe(400);
    expect((await post({ mode: "publish", id: "post_mine1", at: "tomorrow" }, fetcher)).status).toBe(400);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("moves its own scheduled post to a new time, never without one (2026-11-28)", async () => {
    const { fetcher, calls } = fakeZernio({
      "GET /posts/post_sched": { post: { _id: "post_sched", status: "scheduled", externalId: "ceo-studio-3" } },
      "PUT /posts/post_sched": { post: { _id: "post_sched", status: "scheduled" } },
      "GET /posts/post_othr2": { post: { _id: "post_othr2", status: "scheduled", externalId: "someone-else" } },
    });
    const ok = await post({ mode: "publish", id: "post_sched", at: "2026-11-26T00:00:00Z" }, fetcher);
    expect(await ok.json()).toEqual({ id: "post_sched", status: "scheduled", at: "2026-11-26T00:00:00.000Z" });
    expect((await post({ mode: "publish", id: "post_sched" }, fetcher)).status).toBe(409);
    expect((await post({ mode: "publish", id: "post_othr2", at: "2026-11-26T00:00:00Z" }, fetcher)).status).toBe(403);
    expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1);
  });

  it("cancels only its own posts that haven't gone out (2026-11-29)", async () => {
    const { fetcher, calls } = fakeZernio({
      "GET /posts/post_held1": { post: { _id: "post_held1", status: "scheduled", externalId: "ceo-studio-8" } },
      "DELETE /posts/post_held1": { ok: true },
      "GET /posts/post_live1": { post: { _id: "post_live1", status: "published", externalId: "ceo-studio-7" } },
      "GET /posts/post_othr3": { post: { _id: "post_othr3", status: "scheduled", externalId: "someone-else" } },
    });
    expect(await (await post({ mode: "cancel", id: "post_held1" }, fetcher)).json()).toEqual({ id: "post_held1", cancelled: true });
    expect((await post({ mode: "cancel", id: "post_live1" }, fetcher)).status).toBe(409);
    expect((await post({ mode: "cancel", id: "post_othr3" }, fetcher)).status).toBe(403);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
  });

  it("replies only from the show's own accounts, short", async () => {
    const { fetcher, calls } = fakeZernio({ "GET /accounts": ACCOUNTS, "POST /inbox/comments/p1aaaa": { success: true, data: { commentId: "r1" } } });
    const ok = await post({ mode: "reply", postId: "p1aaaa", accountId: "acc_tt_0001", commentId: "c1", message: "Taxes are on the list." }, fetcher);
    expect(ok.status).toBe(201);
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ accountId: "acc_tt_0001", commentId: "c1", message: "Taxes are on the list." });
    expect((await post({ mode: "reply", postId: "p1aaaa", accountId: "acc_xx_0001", commentId: "c1", message: "hi" }, fetcher)).status).toBe(403);
    expect(parseSocialJob({ mode: "reply", postId: "p1aaaa", accountId: "acc_tt_0001", commentId: "c1", message: "x".repeat(301) })).toBeNull();
  });

  it("likes a comment as the show, and says so when the connection can't", async () => {
    const like = { mode: "like", postId: "p1aaaa", accountId: "acc_tt_0001", commentId: "c1" };
    const { fetcher, calls } = fakeZernio({ "GET /accounts": ACCOUNTS, "POST /inbox/comments/p1aaaa/c1/like": { liked: true } });
    const ok = await post(like, fetcher);
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ liked: true });
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ accountId: "acc_tt_0001" });
    expect((await post({ ...like, accountId: "acc_xx_0001" }, fetcher)).status).toBe(403);
    const no = await post(like, fakeZernio({ "GET /accounts": ACCOUNTS, "POST /inbox/comments/p1aaaa/c1/like": 400 }).fetcher);
    expect(no.status).toBe(409);
    expect(parseSocialJob({ ...like, commentId: "../x" })).toBeNull();
  });

  it("pages back to older posts", async () => {
    const { fetcher, calls } = fakeZernio({
      "GET /inbox/comments": { data: [], pagination: { hasMore: true, nextCursor: "abc=" } },
      "GET /analytics": { posts: [{ platform: "tiktok", content: "Ep 1", publishedAt: "2026-11-20T01:00:00Z", platformPostUrl: "https://www.tiktok.com/@show/video/7710000000000000001", analytics: { comments: 3 } }] },
    });
    expect(await (await post({ mode: "comments", cursor: "x&y" }, fetcher)).json()).toEqual({ next: "abc=", posts: [] });
    expect(calls[0]?.url).toContain("&cursor=x%26y");
    expect((await (await post({ mode: "posts", page: 2 }, fetcher)).json()).posts[0]).toMatchObject({ id: "7710000000000000001", comments: 3 });
    expect(calls[1]?.url).toContain("&page=2&");
    expect(parseSocialJob({ mode: "posts", page: 0 })).toBeNull();
  });

  it("says which account is missing", async () => {
    const { fetcher } = fakeZernio({ "GET /accounts": { accounts: [] } });
    const res = await post({ mode: "draft", caption: "x", video: VIDEO, platforms: ["tiktok"] }, fetcher);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: "no-tiktok-account" });
  });

  it("parses only the closed shapes", () => {
    expect(parseSocialJob({ mode: "accounts", extra: 1 })).toBeNull();
    expect(parseSocialJob({ mode: "draft", caption: "x", video: "http://plain.test/v.mp4", platforms: ["instagram"] })).toBeNull();
    expect(parseSocialJob({ mode: "draft", caption: "x", video: VIDEO, platforms: ["twitter"] })).toBeNull();
    expect(parseSocialJob({ mode: "draft", caption: "x", video: VIDEO, platforms: ["tiktok", "tiktok"] })).toBeNull();
    expect(parseSocialJob({ mode: "draft", caption: "x", video: VIDEO, platforms: ["tiktok"], publishNow: true })).toBeNull();
    expect(parseSocialJob({ mode: "presign", filename: "ep3.mp4", contentType: "video/mp4", size: 300_000_000 })).toEqual({ mode: "presign", filename: "ep3.mp4", contentType: "video/mp4", size: 300_000_000 });
    expect(parseSocialJob({ mode: "presign", filename: "../ep3.mp4", contentType: "video/mp4", size: 1 })).toBeNull();
    expect(parseSocialJob({ mode: "thread", postId: "post_0001", accountId: "acc_tt_0001" })).toEqual({ mode: "thread", postId: "post_0001", accountId: "acc_tt_0001" });
  });

  it("labels TikTok drafts as AI-made and public with comments on", () => {
    const body = draftBody({ mode: "draft", caption: "x", video: VIDEO, cover: "https://media.zernio.test/u/c.jpg", platforms: ["tiktok"] }, { instagram: "", tiktok: "acc_tt_0001" }, NOW);
    expect(body.tiktokSettings).toMatchObject({ privacyLevel: "PUBLIC_TO_EVERYONE", allowComment: true, videoMadeWithAi: true, videoCoverImageUrl: "https://media.zernio.test/u/c.jpg" });
  });

  it("reads comments for the thread only from Instagram and TikTok", async () => {
    const { fetcher } = fakeZernio({
      "GET /inbox/comments": { data: [{ id: "p1aaaa", accountId: "acc_tt_0001", platform: "tiktok", commentCount: 3, content: "Ep 3", permalink: "https://tiktok.test/v/1" }, { id: "p2aaaa", platform: "twitter", commentCount: 9 }] },
      "GET /inbox/comments/p1aaaa": { comments: [{ id: "c1", message: "do taxes next", from: { username: "fan" }, createdTime: "2026-11-25T05:00:00Z", likeCount: 2, replyCount: 0, canReply: true }] },
    });
    const list = await (await post({ mode: "comments" }, fetcher)).json();
    expect(list.posts).toHaveLength(1);
    const thread = await (await post({ mode: "thread", postId: "p1aaaa", accountId: "acc_tt_0001" }, fetcher)).json();
    expect(thread.comments[0]).toEqual({ id: "c1", message: "do taxes next", from: "fan", at: "2026-11-25T05:00:00Z", likes: 2, replies: 0, canReply: true, liked: false });
  });

  it("hands the thread both profiles' numbers for the growth log, never the comments", async () => {
    const { fetcher } = fakeZernio({
      "GET /accounts": { accounts: [{ _id: "acc_tt_0001", platform: "tiktok", username: "show", metadata: { profileData: { followersCount: 900, extraData: { videoCount: 2 } } } }] },
      "GET /analytics": { posts: [{ platform: "tiktok", content: "Ep 1", publishedAt: "2026-11-24T01:00:00Z", analytics: { views: 8000, likes: 400, comments: 12, shares: 9, saves: 3, follows: 40 } }] },
      "GET /inbox/comments": { data: [] },
    });
    const got = await (await post({ mode: "stats" }, fetcher)).json();
    expect(got.profiles[0]).toMatchObject({ platform: "tiktok", followers: 900 });
    expect(got.posts[0]).toMatchObject({ views: 8000, follows: 40 });
    expect(got.comments).toBeUndefined();
  });

  it("hides Zernio's failures behind a short code", async () => {
    const { fetcher } = fakeZernio({ "GET /accounts": 401 });
    const res = await post({ mode: "accounts" }, fetcher);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "zernio-401" });
  });
});
