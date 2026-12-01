import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { MemoryAuthStore } from "../_desk/store.ts";
import { signedInCookie } from "../_desk/testing.ts";
import { FEED_TOKEN, LOG_TOKEN } from "../_site/roomkeys.ts";
import { deskGet, deskPost, deskPut, type StudioDeskDeps } from "./desk.ts";
import { mergeScript, mixOf, readScript } from "./script.ts";

/** The Writer's Desk (#1297). Every key and line here is made up. */

const DESK = "a test desk key, not a real one";
const LOG = "test-log-key-not-a-real-one-0123456789abcdef";
const FEED = "test-feed-key-not-a-real-one-0123456789abcdef";
const NOW = Date.parse("2026-12-01T02:00:00Z");
const URL_ = "https://ceo.test/api/studio-desk";

function memoryBlob(): BlobBackend {
  const files = new Map<string, { body: string; v: number }>();
  return {
    kind: "azureblob",
    get: async (path) => (files.has(path) ? { stream: new Response(files.get(path)!.body).body!, etag: String(files.get(path)!.v), contentType: "application/json" } : null),
    etag: async (path) => (files.has(path) ? String(files.get(path)!.v) : null),
    put: async (path, body, opts) => {
      const cur = files.get(path);
      if (opts.ifMatch && String(cur?.v) !== opts.ifMatch) throw new BlobPreconditionError("changed");
      if (opts.allowOverwrite === false && cur) throw new BlobPreconditionError("there");
      files.set(path, { body: typeof body === "string" ? body : new TextDecoder().decode(body as Uint8Array), v: (cur?.v ?? 0) + 1 });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
}

function deps() {
  const store = new MemoryAuthStore();
  const d: StudioDeskDeps = { desk: { deskKey: DESK, store, now: NOW }, blob: memoryBlob(), env: { [LOG_TOKEN]: LOG, [FEED_TOKEN]: FEED }, zernio: { key: "", now: NOW } };
  return { d, store };
}
const req = (method: string, body?: unknown, headers: Record<string, string> = {}) => new Request(URL_, { method, headers: { "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const bearer = (k: string) => ({ Authorization: `Bearer ${k}` });

const SCRIPT = {
  episode: "ep11",
  title: "Ch 11: Weather",
  beats: ["Cold open", "Bridge", "Cut-off"],
  takes: [
    { n: 1, note: "House voice", lines: ["In 1900, a storm.", "He went with the guide.", "It starts with—"] },
    { n: 2, note: "Tighter", lines: ["1900. Storm.", "He trusted the book.", "Step one—"] },
  ],
  facts: ["Line 1: Galveston, 1900."],
  scenes: [{ before: 0, label: "Setting", text: "Grey morning.", options: ["Grey morning.", "Dawn inside.", "Wind first."] }],
  runtime: "About 2:40.",
};

describe("the Writer's Desk", () => {
  it("reads a script exactly, and refuses loose shapes", () => {
    expect(readScript(SCRIPT)?.beats).toHaveLength(3);
    expect(readScript({ ...SCRIPT, extra: 1 })).toBeNull();
    expect(readScript({ ...SCRIPT, takes: [{ n: 1, lines: ["only one"] }] })).toBeNull();
    expect(readScript({ ...SCRIPT, beats: ["a", "a", "b"] })).toBeNull();
    expect(readScript({ ...SCRIPT, scenes: [{ before: 9, label: "x", text: "y" }] })).toBeNull();
    expect(readScript({ ...SCRIPT, seed: { picks: { "Cold open": { n: 1, text: "kept" } }, off: { "2": true } } })?.seed).toEqual({ picks: { "Cold open": { n: 1, text: "kept" } }, notes: {}, off: [2] });
  });

  it("never drops his picks when a new round of takes lands", () => {
    const first = mergeScript(undefined, readScript({ ...SCRIPT, seed: { picks: { "Cold open": { n: 1, text: "His exact line." }, "scene:Setting": { n: 2, text: "Dawn inside." } }, notes: { Bridge: "Funnier." } } })!, NOW);
    expect(first.v).toBe(1);
    const second = mergeScript({ ...first, revise: { Bridge: { at: NOW } }, locks: ["Cold open"] }, readScript({ ...SCRIPT, takes: [{ n: 1, lines: ["New 1", "New 2", "New 3"] }], revised: ["Bridge"] })!, NOW + 1);
    expect(second.v).toBe(2);
    expect(second.picks["Cold open"]).toEqual({ n: 1, text: "His exact line." });
    expect(second.notes.Bridge).toBe("Funnier.");
    expect(second.locks).toEqual(["Cold open"]);
    expect(second.revise).toEqual({});
    const mix = mixOf(second);
    expect(mix.picked).toBe(1);
    expect(mix.text).toContain("[Scene: Setting] option B: Dawn inside.");
    expect(mix.text).toContain("1. Cold open [T1, locked]: His exact line.");
    expect(mix.text).toContain("2. Bridge: (not picked) NOTE: Funnier.");
  });

  it("takes the takes and the docs with the feed key, and the marks from a passkey session", async () => {
    const { d, store } = deps();
    const cookie = { Cookie: await signedInCookie(DESK, NOW, store) };
    expect((await deskPut(req("PUT", { action: "script", script: SCRIPT }, bearer(LOG)), d)).status).toBe(401);
    expect(await (await deskPut(req("PUT", { action: "script", script: SCRIPT }, bearer(FEED)), d)).json()).toEqual({ ok: true, v: 1, picks: 0 });
    expect((await deskPut(req("PUT", { action: "doc", doc: { id: "rules", title: "Rulebook", markdown: "# Rules\n\n## 1. The show\n\n- Under 3:00." } }, bearer(FEED)), d)).status).toBe(200);
    expect((await deskPut(req("PUT", { action: "doc", doc: { id: "secrets", title: "No", markdown: "x" } }, bearer(FEED)), d)).status).toBe(400);
    // A big doc fits a PUT, but not a POST.
    const big = "x".repeat(100_000);
    expect((await deskPut(req("PUT", { action: "doc", doc: { id: "schedule", title: "Schedule", markdown: big } }, bearer(FEED)), d)).status).toBe(200);
    expect((await deskPut(req("PUT", { action: "idea", id: big, status: "new" }, bearer(FEED)), d)).status).toBe(413);

    expect((await deskPost(req("POST", { action: "script-pick", episode: "ep11", key: "Cold open", n: 2 }), d)).status).toBe(401);
    expect((await deskPost(req("POST", { action: "script-pick", episode: "ep11", key: "Cold open", n: 2 }, cookie), d)).status).toBe(200);
    expect((await deskPost(req("POST", { action: "script-pick", episode: "ep11", key: "scene:Setting", n: 3 }, cookie), d)).status).toBe(200);
    expect((await deskPost(req("POST", { action: "script-pick", episode: "ep11", key: "Nope", n: 1 }, cookie), d)).status).toBe(409);
    expect((await deskPost(req("POST", { action: "script-pick", episode: "ep99", key: "Cold open", n: 1 }, cookie), d)).status).toBe(404);
    // A lock needs a pick, and holds the pick.
    expect((await deskPost(req("POST", { action: "script-lock", episode: "ep11", key: "Bridge", on: true }, cookie), d)).status).toBe(409);
    expect((await deskPost(req("POST", { action: "script-lock", episode: "ep11", key: "Cold open", on: true }, cookie), d)).status).toBe(200);
    const locked = await deskPost(req("POST", { action: "script-pick", episode: "ep11", key: "Cold open", n: 1 }, cookie), d);
    expect(locked.status).toBe(409);
    expect(await locked.json()).toEqual({ error: "locked" });
    expect((await deskPost(req("POST", { action: "script-revise", episode: "ep11", key: "Bridge", on: true, text: "Make it about the dog." }, cookie), d)).status).toBe(200);
    expect((await deskPost(req("POST", { action: "script-note", episode: "ep11", key: "Cut-off", text: "End on a year." }, cookie), d)).status).toBe(200);
    expect((await deskPost(req("POST", { action: "script-off", episode: "ep11", off: [1, 2] }, cookie), d)).status).toBe(409);
    expect((await deskPost(req("POST", { action: "script-off", episode: "ep11", off: [2] }, cookie), d)).status).toBe(200);

    const mine = await (await deskPost(req("POST", { action: "writers" }, cookie), d)).json();
    expect(mine.scripts[0].takes).toHaveLength(2);
    expect(mine.docs.map((x: { id: string }) => x.id).sort()).toEqual(["rules", "schedule"]);

    const read = await (await deskGet(req("GET", undefined, bearer(LOG)), d)).json();
    const s = read.scripts[0];
    expect(s.takes).toBeUndefined();
    expect(s.picks["Cold open"]).toMatchObject({ n: 2, text: "1900. Storm." });
    expect(s.mix.text).toContain("[Scene: Setting] option C: Wind first.");
    expect(s.mix.text).toContain("2. Bridge: (not picked) REWRITE: Make it about the dog.");
    expect(s.mix.text).toContain("NOTE: End on a year.");
    expect(s.off).toEqual([2]);
  });
});
