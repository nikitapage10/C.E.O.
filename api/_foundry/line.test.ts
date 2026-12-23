import { describe, expect, it } from "vitest";
import { MemoryAuthStore } from "../_desk/store.ts";
import { signedInCookie } from "../_desk/testing.ts";
import { mergeThreads, type ClaudeThread } from "../_usage/outside.ts";
import { usageFeed } from "../_usage/feed.ts";
import { memoryBlob } from "../_usage/testing.ts";
import { hallRead, LINE_KEEP_MS, LINE_PATH, lineGet, mergeBeat, mergeLine, readBeat, readLine, type LineKept, type LineSent } from "./line.ts";
// @ts-expect-error a plain node script, with no types of its own
import { entry, steps } from "../../scripts/foundry-line.mjs";
// @ts-expect-error the same
import { roomsOf, threadOf } from "../../scripts/foundry-beat.mjs";

/** What each thread says it is doing (#1372). Every title, step and key is made up. */

const NOW = Date.parse("2026-12-23T12:00:00Z");
const DESK = "a test desk key, not a real one";
const FEED = "test-feed-key-not-a-real-one-0123456789abcdef";
const sent = (p: Partial<LineSent> = {}): LineSent => ({ id: "threadAAAA1", title: "Paint the shed", state: "working", steps: [{ s: "done", t: "Buy paint" }, { s: "now", t: "Paint it" }], ...p });
const NONE: LineKept = { threads: {} };

describe("the script that sends a checklist", () => {
  it("reads the marked lines, and leaves the header out", () => {
    expect(steps("Paint the shed\n\n✓ Buy paint\n✱ Paint it\n○ Clean up\n")).toEqual([{ s: "done", t: "Buy paint" }, { s: "now", t: "Paint it" }, { s: "todo", t: "Clean up" }]);
  });

  it("builds an entry the feed takes, for this thread unless another is named", () => {
    const e = entry(["--title", "Paint the shed", "--issue", "12", "--waiting", "--model", "claude-opus-5-6[1m]"], "✱ Paint it", { CLAUDE_CODE_REMOTE_SESSION_ID: "cse_threadAAAA1" });
    expect(e).toEqual({ id: "threadAAAA1", title: "Paint the shed", state: "waiting", steps: [{ s: "now", t: "Paint it" }], issue: 12, model: "claude-opus-5-6" });
    expect(readLine([e])).toEqual([e]);
    expect(() => entry(["--title", "x"], "", {})).toThrow();
  });
});

describe("the sign that a thread is at work", () => {
  it("is sent from a Claude cloud thread only, with room names and nothing else about the files", () => {
    expect(threadOf({ CLAUDE_CODE_REMOTE_SESSION_ID: "cse_threadAAAA1" })).toBe("threadAAAA1");
    expect(threadOf({})).toBeNull();
    expect(threadOf({ CLAUDE_CODE_REMOTE_SESSION_ID: "cse_threadAAAA1", CI: "true" })).toBeNull();
    expect(roomsOf(["rooms/green/web/Green.tsx", "api/_green/news.ts", "rooms/exchange/room.ts", "docs/HAVEN.md", "rooms/nowhere/x.ts"])).toEqual(["exchange", "green"]);
  });

  it("reads or is refused, starts a new round after a gap, and leaves the checklists alone", () => {
    for (const bad of [null, { id: "../x", rooms: [] }, { id: "threadAAAA1" }, { id: "threadAAAA1", rooms: ["<b>"] }]) expect(readBeat(bad)).toBeNull();
    const a = mergeBeat(mergeLine(NONE, [sent()], NOW), { id: "threadAAAA1", rooms: ["green"] }, NOW);
    const b = mergeBeat(a, { id: "threadAAAA1", rooms: [] }, NOW + 1000);
    expect(b.beats!.threadAAAA1).toEqual({ at: NOW + 1000, first: NOW, rooms: ["green"] });
    expect(mergeBeat(b, { id: "threadAAAA1", rooms: [] }, NOW + 9 * 3_600_000).beats!.threadAAAA1).toMatchObject({ first: NOW + 9 * 3_600_000, rooms: [] });
    expect(mergeLine(b, [sent()], NOW + 2000).beats).toEqual(b.beats);
    expect(hallRead(b, undefined as never, NOW + 2000).threads[0]).toMatchObject({ title: "Paint the shed", beat: { rooms: ["green"] } });
  });
});

describe("what a thread may send", () => {
  it("refuses a batch with any entry that doesn't read", () => {
    for (const bad of [{ id: "../etc" }, { title: " " }, { state: "asleep" }, { steps: [{ s: "maybe", t: "x" }] }, { issue: -1 }, { usd: Number.NaN }, { model: "<b>" }, { steps: Array.from({ length: 25 }, () => ({ s: "todo", t: "x" })) }])
      expect(readLine([sent(), { ...sent(), ...bad }]), JSON.stringify(bad)).toBeNull();
    expect(readLine([])).toBeNull();
    expect(readLine({})).toBeNull();
  });

  it("is kept through the feed key only", async () => {
    const blob = memoryBlob();
    const post = (key: string | null) => usageFeed(new Request("https://ceo.test/api/usage-feed", { method: "POST", headers: key === null ? {} : { Authorization: `Bearer ${key}` }, body: JSON.stringify({ line: [sent()] }) }), { blob, env: { SUBMIND_FEED_TOKEN: FEED }, now: NOW, fetcher: async () => new Response("{}") });
    // The script is public, the key is not: with none, or a wrong one, nothing is read and nothing is kept.
    expect((await post(null)).status).toBe(401);
    expect((await post("wrong-key-0123456789abcdef0123456789abcdef")).status).toBeGreaterThanOrEqual(401);
    expect(blob.files.size).toBe(0);
    expect((await post(FEED)).status).toBe(200);
    expect(blob.files.has(LINE_PATH)).toBe(true);
  });
});

describe("what is kept", () => {
  it("keeps the issue and the higher usage when an update leaves them out, and logs a step only when it changes", () => {
    const a = mergeLine(NONE, [sent({ issue: 12, usd: 9 })], NOW);
    const b = mergeLine(a, [sent({ usd: 4 })], NOW + 1000);
    expect(b.threads.threadAAAA1).toMatchObject({ issue: 12, usd: 9, first: NOW, at: NOW + 1000, log: [[NOW, 1, 2]] });
    const c = mergeLine(b, [sent({ steps: [{ s: "done", t: "Buy paint" }, { s: "done", t: "Paint it" }] })], NOW + 2000);
    expect(c.threads.threadAAAA1!.log).toEqual([[NOW, 1, 2], [NOW + 2000, 2, 2]]);
  });

  it("lets go of a thread that has said nothing for two weeks", () => {
    const a = mergeLine(NONE, [sent()], NOW);
    expect(Object.keys(mergeLine(a, [sent({ id: "threadBBBB2" })], NOW + LINE_KEEP_MS).threads)).toEqual(["threadBBBB2"]);
  });
});

describe("what the hall reads", () => {
  const used = (p: Partial<ClaudeThread> = {}): ClaudeThread => ({ id: "threadAAAA1", title: "Paint the shed", model: "claude-opus-5-6", created: "2026-12-22T00:00:00.000Z", last: "2026-12-23T00:00:00.000Z", tokensIn: 10, tokensOut: 20, cacheRead: 70, cacheWrite: 0, usd: 5, ...p });

  it("puts a thread's steps beside its model and usage, and the days beside both", () => {
    const first = mergeThreads(null, [used()], NOW - 86_400_000), claude = mergeThreads(first, [used({ usd: 8, tokensOut: 50 })], NOW);
    const r = hallRead(mergeLine(NONE, [sent()], NOW), claude, NOW);
    expect(r.threads).toHaveLength(1);
    expect(r.threads[0]).toMatchObject({ title: "Paint the shed", state: "working", model: "claude-opus-5-6", usd: 8, tokens: 130 });
    expect(r.days.at(-1)).toMatchObject({ day: "2026-12-23", by: [{ title: "Paint the shed" }] });
    expect(r.days.at(-1)!.usd).toBeCloseTo(3);
  });

  it("says nothing about usage it hasn't read", () => {
    expect(hallRead(mergeLine(NONE, [sent()], NOW), null, NOW)).toMatchObject({ threads: [{ usd: null, usdAt: null, tokens: null, model: null }], days: [], usageAt: null });
  });

  it("answers a passkey session only", async () => {
    const store = new MemoryAuthStore(), blob = memoryBlob();
    const deps = { desk: { deskKey: DESK, store, now: NOW }, blob };
    const ask = (headers: Record<string, string> = {}, d: Parameters<typeof lineGet>[1] = deps) => lineGet(new Request("https://ceo.test/api/foundry-line", { headers }), d);
    expect((await ask()).status).toBe(401);
    const Cookie = await signedInCookie(DESK, NOW, store);
    expect((await ask({ Cookie, Origin: "https://elsewhere.test" })).status).toBe(403);
    expect((await ask({ Cookie }, { ...deps, blob: null })).status).toBe(503);
    const ok = await ask({ Cookie });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toContain("no-store");
    expect(await ok.json()).toEqual({ threads: [], days: [], usageAt: null });
  });
});
