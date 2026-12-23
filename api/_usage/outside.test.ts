import { describe, expect, it } from "vitest";
import { roomKeyPass } from "../_site/roomkeys.ts";
// @ts-expect-error a plain node script, with no types of its own
import { studioRows, threadRows } from "../../scripts/usage-sync.mjs";
import { buildReport, windowDays } from "./aggregate.ts";
import { runElevenPull, readEleven, readStats } from "./eleven.ts";
import { usageFeed } from "./feed.ts";
import { claudeReport, mergeStudio, mergeThreads, readOutside, readStudioRows, readThreads, studioLines, type ClaudeThread, type StudioDay } from "./outside.ts";
import { memoryBlob } from "./testing.ts";

/** AI usage from outside the Function App (#1359). Every figure, title and key is made up. */

const NOW = Date.parse("2026-12-20T18:00:00Z");
const FEED = "test-feed-key-not-a-real-one-0123456789abcdef";
const LOG = "test-log-key-not-a-real-one-0123456789abcdef";
const ENV = { SUBMIND_FEED_TOKEN: FEED, SUBMIND_LOG_TOKEN: LOG };

const row = (p: Partial<StudioDay> = {}): StudioDay => ({ day: "2026-12-19", model: "gpt-image-2.6-sunburst", calls: 2, uncounted: 0, tokensIn: 1_000_000, imageIn: 400_000, cacheRead: 0, tokensOut: 1_000_000, ...p });
const thread = (p: Partial<ClaudeThread> = {}): ClaudeThread => ({ id: "threadAAAA1", title: "Paint the shed", model: "claude-opus-5-6", created: "2026-12-01T00:00:00.000Z", last: "2026-12-19T00:00:00.000Z", tokensIn: 10, tokensOut: 20, cacheRead: 70, cacheWrite: 0, usd: 5, ...p });
const post = (body: unknown, key = FEED, path = "/api/usage-feed") => new Request(`https://ceo.test${path}`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: typeof body === "string" ? body : JSON.stringify(body) });

describe("the Studio's image days", () => {
  it("prices text, pictures in and pictures out at their own rates, and counts every call", () => {
    const [l] = studioLines([row()]);
    expect(l!.usd).toBeCloseTo(0.6 * 5 + 0.4 * 8 + 30);
    const r = buildReport([], {}, { now: NOW, days: 7, env: {}, outside: { studioLines: [l!], studio: null, claude: null, eleven: null } });
    expect(r.month).toMatchObject({ calls: 2 });
    expect(r.byFeature[0]).toMatchObject({ key: "studio.images", calls: 2, provider: "openai" });
    expect(r.byDay.find((d) => d.day === "2026-12-19")).toMatchObject({ calls: 2 });
    // A day's total is not one oversized call.
    expect(r.flags).toEqual([]);
  });

  it("replaces a day sent again instead of adding to it", () => {
    const first = mergeStudio(null, [row(), row({ day: "2026-12-18" })], NOW);
    const again = mergeStudio(first, [row({ calls: 3 })], NOW + 1);
    expect(again.rows.map((r) => [r.day, r.calls])).toEqual([["2026-12-18", 2], ["2026-12-19", 3]]);
  });

  it("refuses a batch with any row that doesn't read", () => {
    expect(readStudioRows([row(), row({ calls: -1 })])).toBeNull();
    expect(readStudioRows([row({ day: "2026-13-45" })])).toBeNull();
    expect(readStudioRows([row({ imageIn: 2_000_000 })])).toBeNull();
    expect(readStudioRows([])).toBeNull();
  });
});

describe("the Claude threads", () => {
  it("puts no days on the first reading, then what changed since on the day it was read", () => {
    const first = mergeThreads(null, [thread()], NOW);
    expect(first.growth).toEqual({});
    const next = mergeThreads(first, [thread({ tokensOut: 50, usd: 7 }), thread({ id: "threadBBBB2", created: "2026-12-20T20:00:00.000Z", usd: 1 }), thread({ id: "threadCCCC3", created: "2026-11-01T00:00:00.000Z", usd: 100 })], NOW + 86_400_000);
    // The old thread only just found adds to the total, not to the day.
    expect(next.growth["2026-12-21"]).toMatchObject({ usd: 3, tokens: 130 });
    const all = windowDays(NOW + 86_400_000, 60);
    expect(claudeReport(next, all)).toMatchObject({ count: 3, usd: 108, undated: 0, from: "2026-11-01T00:00:00.000Z", growth: [{ day: "2026-12-21", usd: 3, tokens: 130 }] });
    // One day: only what that day's reading added, thread by thread.
    expect(claudeReport(next, ["2026-12-21"])).toMatchObject({ count: 2, usd: 3, written: 50, read: 80, top: [{ id: "threadAAAA1", usd: 2 }, { id: "threadBBBB2", usd: 1 }] });
    // From Dec 10 the shed thread counts only its dated part, and is said to be short; the one begun since counts whole.
    expect(claudeReport(next, windowDays(NOW + 86_400_000, 12))).toMatchObject({ count: 2, usd: 3, undated: 2 });
  });

  it("never lets a total go back down, and reads only the shape it knows", () => {
    const first = mergeThreads(null, [thread()], NOW);
    expect(mergeThreads(first, [thread({ tokensOut: 1, usd: 1 })], NOW + 1).threads.threadAAAA1!.usd).toBe(5);
    expect(readThreads([{ ...thread(), id: "../x" }])).toBeNull();
    expect(readThreads([{ ...thread(), usd: "5" }])).toBeNull();
    expect(readThreads([{ ...thread(), prompt: "extra" }])![0]).not.toHaveProperty("prompt");
  });

  it("stays out of the dollars spent", () => {
    const outside = { studioLines: [], studio: null, claude: mergeThreads(null, [thread({ usd: 900 })], NOW), eleven: null };
    const r = buildReport([], {}, { now: NOW, days: 30, env: {}, outside });
    expect(r.month.usd).toBe(0);
    expect(r.claude!.usd).toBe(900);
  });
});

describe("ElevenLabs' own count", () => {
  const at = Date.parse("2026-12-19T00:00:00Z");
  it("reads its columns in milliseconds or seconds", () => {
    const want = { "2026-12-19": { TTS: 120 } };
    expect(readStats({ time: [at - 86_400_000, at], usage: { TTS: [0, 120] } })).toEqual(want);
    expect(readStats({ time: [at / 1000], usage: { TTS: [120] } })).toEqual(want);
    expect(readStats({ detail: "no" })).toBeNull();
  });

  it("keeps the days it has when a later read is refused, and says why without the key", async () => {
    const blob = memoryBlob();
    const plan = { character_count: 500, character_limit: 1000, tier: "creator" };
    const answer = (stats: () => Response) => async (url: string) => (url.includes("/subscription") ? Response.json(plan) : stats());
    const env = { ELEVENLABS_API_KEY: "a-made-up-key" };
    expect(await runElevenPull({ env: {}, blob, now: NOW, fetcher: answer(() => Response.json({})) })).toBe("waiting");
    expect(await runElevenPull({ env, blob, now: NOW, fetcher: answer(() => Response.json({ time: [at], usage: { TTS: [120] } })) })).toBe("pulled");
    expect(await runElevenPull({ env, blob, now: NOW + 1, fetcher: answer(() => Response.json({ detail: { status: "missing_permissions" } }, { status: 401 })) })).toBe("refused");
    const kept = await readEleven(blob);
    expect(kept).toMatchObject({ ok: false, status: 401, permission: true, days: { "2026-12-19": { TTS: 120 } }, plan: { used: 500 } });
    expect(JSON.stringify(kept)).not.toContain("a-made-up-key");
  });
});

describe("POST /api/usage-feed", () => {
  const deps = () => ({ env: ENV, blob: memoryBlob(), now: NOW, fetcher: async () => new Response("", { status: 500 }) });

  it("opens to the feed key alone, for that one write", async () => {
    expect(roomKeyPass(post({}), ENV)).toBe("room-feed");
    expect(roomKeyPass(post({}, LOG), ENV)).toBeNull();
    expect(roomKeyPass(post({}, FEED, "/api/usage-feed?x=1"), ENV)).toBeNull();
    expect(roomKeyPass(new Request("https://ceo.test/api/usage-feed", { headers: { Authorization: `Bearer ${FEED}` } }), ENV)).toBeNull();
    expect((await usageFeed(post({ threads: [thread()] }, LOG), deps())).status).toBe(401);
    expect((await usageFeed(post({ threads: [thread()] }, FEED, "/api/usage-feed?x=1"), deps())).status).toBe(400);
  });

  it("keeps what is sent and answers with counts only", async () => {
    const d = deps();
    const res = await usageFeed(post({ studio: [row()], threads: [thread()] }), d);
    expect(await res.json()).toEqual({ ok: true, threads: 1, studioDays: 1 });
    const got = await readOutside(d.blob);
    expect(got.studio).toMatchObject({ calls: 2 });
    expect(got.claude!.threads.threadAAAA1!.title).toBe("Paint the shed");
  });

  it("refuses any other shape, and a pull says only how each went", async () => {
    for (const body of ["nope", [], {}, { studio: [] }, { threads: [{}] }, { threads: [thread()], more: 1 }, { pull: true, threads: [thread()] }]) expect((await usageFeed(post(body), deps())).status).toBe(400);
    expect(await (await usageFeed(post({ pull: true }), deps())).json()).toEqual({ ok: true, anthropic: "waiting", openai: "waiting", eleven: "waiting" });
  });
});

describe("scripts/usage-sync.mjs", () => {
  it("sums the ledger by day, and says which calls had no count", () => {
    const line = (o: object) => JSON.stringify({ kind: "image", model: "gpt-image-2.6-sunburst", ...o });
    const text = [line({ t: "2026-12-19T01:00:00Z", usage: { input_tokens: 100, input_tokens_details: { image_tokens: 60, text_tokens: 40 }, output_tokens: 9 } }), line({}), JSON.stringify({ kind: "audio", t: "2026-12-19T02:00:00Z" }), "broken"].join("\n");
    expect(studioRows(text)).toEqual([{ day: "2026-12-19", model: "gpt-image-2.6-sunburst", calls: 2, uncounted: 1, tokensIn: 100, imageIn: 60, cacheRead: 0, tokensOut: 9 }]);
  });
  it("takes the later line for a thread", () => {
    const l = (usd: number) => `threadAAAA1|A|2026-12-01T00:00:00Z|2026-12-02T00:00:00Z|claude-opus-5-6|1|2|3|4|${usd}`;
    expect(readThreads(threadRows(`${l(1)}\n${l(2)}\n`))).toMatchObject([{ usd: 2 }]);
  });
});
