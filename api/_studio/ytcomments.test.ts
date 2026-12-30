import { beforeEach, describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.ts";
import { HomeVault, homeKey } from "../_haven/devices/vault.ts";
import { forgetTokens } from "../_haven/google/oauth.ts";
import { parseSocialJob } from "./social.ts";
import { SHOW_CHANNEL } from "./youtube.ts";
import { readYtComments, replyYtComment, type YtCommentsDeps } from "./ytcomments.ts";

/** The show's YouTube comments (#1391). Google is mocked; every token and id is made up, the show's public channel id aside. */

const SEAL = homeKey("a-test-home-token-key-that-is-long-enough-0123", "seal")!;

function vaultOf(): HomeVault {
  const files = new Map<string, string>();
  const blob = {
    kind: "azureblob",
    get: async (p: string) => (files.has(p) ? { stream: new Response(files.get(p)!).body!, etag: "1", contentType: "application/json" } : null),
    etag: async () => "1",
    put: async (p: string, body: unknown) => (files.set(p, await new Response(body as BodyInit).text()), { pathname: p }),
    del: async (p: string) => void files.delete(p),
  } as unknown as BlobBackend;
  return new HomeVault(blob, SEAL);
}

const thread = (id: string, by: string, replyBy?: string) => ({
  id,
  snippet: { channelId: SHOW_CHANNEL, videoId: "vid0000001", totalReplyCount: replyBy ? 1 : 0, topLevelComment: { snippet: { textDisplay: "do taxes", authorDisplayName: "@fan", authorChannelId: { value: by }, publishedAt: "2026-12-11T00:00:00Z", likeCount: 2 } } },
  ...(replyBy ? { replies: { comments: [{ snippet: { authorChannelId: { value: replyBy } } }] } } : {}),
});

async function setup(over: { mine?: string; thread?: unknown; connect?: boolean } = {}) {
  const calls: { url: string; method: string; body?: string }[] = [];
  const answer = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  const deps: YtCommentsDeps = {
    client: { clientId: "test-client", clientSecret: "test-secret" },
    vault: vaultOf(),
    now: 1_000,
    fetch: async (url, init) => {
      calls.push({ url, method: init?.method ?? "GET", body: init?.body as string | undefined });
      if (url.includes("oauth2.googleapis.com/token")) return answer({ access_token: "test-access", expires_in: 3_599 });
      if (url.includes("/channels?")) return answer({ items: [{ id: over.mine ?? SHOW_CHANNEL }] });
      if (url.includes("/commentThreads?") && url.includes("&id=")) return answer({ items: [over.thread ?? thread("c1", "UCfan")] });
      if (url.includes("/commentThreads?")) return answer({ nextPageToken: "p2", items: [thread("c1", "UCfan"), thread("c2", "UCfan", SHOW_CHANNEL), thread("c3", SHOW_CHANNEL)] });
      if (url.includes("/comments?")) return answer({ id: "r1" });
      return answer({}, 404);
    },
  };
  if (over.connect !== false) await deps.vault.write("google-ytcomments", { refresh: "test-refresh-ytc", connectedAt: 1 });
  return { deps, calls };
}

describe("the show's YouTube comments", () => {
  beforeEach(() => forgetTokens());

  it("reads them and says which the show already answered", async () => {
    const { deps } = await setup();
    const got = await readYtComments(deps);
    expect(got).toMatchObject({ ok: true, next: "p2" });
    if (!got.ok) return;
    expect(got.comments[0]).toEqual({ id: "c1", video: "vid0000001", message: "do taxes", from: "@fan", at: "2026-12-11T00:00:00Z", likes: 2, replies: 0, answered: false });
    expect(got.comments.map((c) => c.answered)).toEqual([false, true, true]);
  });

  it("answers a comment on the show's channel", async () => {
    const { deps, calls } = await setup();
    expect(await replyYtComment(deps, "c1", "Taxes are on the list.")).toEqual({ ok: true, id: "r1" });
    expect(JSON.parse(calls.at(-1)!.body!)).toEqual({ snippet: { parentId: "c1", textOriginal: "Taxes are on the list." } });
  });

  it("never posts as another channel, on another channel, or without the grant", async () => {
    const personal = await setup({ mine: "UCpersonal" });
    expect(await replyYtComment(personal.deps, "c1", "hi")).toMatchObject({ error: "wrong-channel" });
    forgetTokens();
    const elsewhere = await setup({ thread: { id: "c9", snippet: { channelId: "UCother" } } });
    expect(await replyYtComment(elsewhere.deps, "c9", "hi")).toMatchObject({ error: "not-ours" });
    const none = await setup({ connect: false });
    expect(await replyYtComment(none.deps, "c1", "hi")).toMatchObject({ error: "not-connected" });
    for (const s of [personal, elsewhere, none]) expect(s.calls.some((c) => c.url.includes("/comments?"))).toBe(false);
  });

  it("parses only the closed shapes", () => {
    expect(parseSocialJob({ mode: "yt-comments" })).toEqual({ mode: "yt-comments" });
    expect(parseSocialJob({ mode: "yt-reply", commentId: "c1", message: "x".repeat(301) })).toBeNull();
    expect(parseSocialJob({ mode: "yt-reply", commentId: "c1", message: "hi", video: "v" })).toBeNull();
  });
});
