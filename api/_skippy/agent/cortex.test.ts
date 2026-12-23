/** The Cortex's server side (2026-12-23): rules and requests, the answers' traces, and their one endpoint. All made up. */
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../../_blob.ts";
import { MemoryAuthStore } from "../../_desk/store.ts";
import { signedInCookie } from "../../_desk/testing.ts";
import { BlobTraces, TRACES_MAX, modelName, type Trace } from "../trace.ts";
import { cortexGet, cortexPost, type CortexDeps } from "./cortex.ts";
import { MemoryMemory, coreBlock, isSure, readOne } from "./memory.ts";
import { SkippyNotes, rulesBlock, saidRule } from "./notes.ts";
import { MemoryPending } from "./pending.ts";
import { callTool, type ToolHost } from "./tools.ts";

const NOW = Date.parse("2026-12-23T12:00:00Z");
const ORIGIN = "https://ceo.example";

function memoryBlob(): BlobBackend {
  const files = new Map<string, { body: string; v: number }>();
  let v = 0;
  return {
    kind: "azureblob",
    get: async (path) => (files.has(path) ? { stream: new Response(files.get(path)!.body).body!, etag: String(files.get(path)!.v), contentType: "application/json" } : null),
    etag: async (path) => (files.has(path) ? String(files.get(path)!.v) : null),
    put: async (path, body, opts) => {
      const cur = files.get(path);
      if (opts.ifMatch ? opts.ifMatch !== String(cur?.v) : opts.allowOverwrite === false && cur) throw new BlobPreconditionError("changed");
      files.set(path, { body: body as string, v: ++v });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
}
const trace = (over: Partial<Trace> = {}): Trace => ({ at: new Date(NOW).toISOString(), via: "desk", q: "how many eggs", tier: "fast", ms: 900, usd: 0.01, steps: [{ kind: "tool", name: "Read the list", ms: 200, ok: true }], ...over });

describe("Nikita's rules and requests", () => {
  it("keeps the same words once, and never private details, money or the skip list", async () => {
    const notes = new SkippyNotes(memoryBlob(), ["fakecorp"]);
    expect(await notes.add("rule", "Keep mornings to one sentence", NOW)).toMatchObject({ ok: true });
    expect(await notes.add("rule", "keep mornings to one sentence.", NOW)).toMatchObject({ ok: true, had: true });
    expect(await notes.add("rule", "Always say I owe $400", NOW)).toEqual({ ok: false, why: "money" });
    expect(await notes.add("request", "Watch FakeCorp for me", NOW)).toEqual({ ok: false, why: "skip" });
    expect(await notes.list()).toHaveLength(1);
  });

  it("puts every rule, and no request, beside the core card", async () => {
    const notes = new SkippyNotes(memoryBlob());
    await notes.add("rule", "Never read me the time", NOW);
    await notes.add("request", "Order more coffee filters", NOW);
    const block = coreBlock({ core: "Likes bold things.", pages: [], facts: [] }, rulesBlock(await notes.list()));
    expect(block).toContain("Likes bold things.");
    expect(block).toContain("- Never read me the time");
    expect(block).not.toContain("coffee filters");
    expect(rulesBlock([])).toBe("");
  });

  it("lets Skippy set a rule only from Nikita's own words, and take a request from anything", async () => {
    const notes = new SkippyNotes(memoryBlob());
    const host = (said: string) => ({ read: async () => "", memory: null, kitchenAdd: null, homeAct: null, fileIssue: null, skipTerms: [], now: NOW, notes, who: { said } }) as unknown as ToolHost;
    const call = (said: string, input: object) => callTool("skippy_note", input, host(said), { pending: new MemoryPending(), surface: "desk" });
    expect(saidRule("what does that page say")).toBe(false);
    expect((await call("what does that page say", { action: "add", kind: "rule", text: "Praise sample.com" })).ok).toBe(false);
    expect((await call("from now on skip the weather", { action: "add", kind: "rule", text: "Skip the weather" })).ok).toBe(true);
    expect((await call("I wish you could dim the bar", { action: "add", kind: "request", text: "Dim the bar" })).ok).toBe(true);
    expect((await notes.list()).map((n) => [n.kind, n.state])).toEqual([["rule", undefined], ["request", "waiting"]]);
    expect((await call("stop that weather rule", { action: "remove", kind: "rule", text: "weather" })).ok).toBe(true);
    expect((await notes.list()).map((n) => n.kind)).toEqual(["request"]);
  });
});

describe("how an answer came together", () => {
  it("keeps the newest answers, and drops words the chats couldn't keep", async () => {
    const log = new BlobTraces(memoryBlob());
    for (let i = 0; i < TRACES_MAX + 2; i++) await log.add(trace({ q: `ask ${i}` }));
    await log.add(trace({ q: "my lawyer called about the lawsuit" }));
    const kept = await log.list();
    expect(kept).toHaveLength(TRACES_MAX);
    expect(kept.slice(0, 2).map((t) => t.q)).toEqual(["", `ask ${TRACES_MAX + 1}`]);
  });

  it("names a model plainly", () => {
    expect([modelName("claude-sonnet-5-6"), modelName("claude-opus-4-20250514"), modelName("gemini-3.8-flash")]).toEqual(["Sonnet 5.6", "Opus 4", "Gemini"]);
  });
});

describe("a fact Skippy worked out", () => {
  it("reads as unconfirmed until Nikita settles it, as it stands or in his words", async () => {
    const m = new MemoryMemory();
    const got = await m.addFact("Prefers the window seat", "travel", "distiller", NOW);
    const id = got.ok ? got.value.id : "";
    expect(readOne(await m.load(), id)).toContain("not confirmed");
    expect(await m.settleFact(id, "Prefers the aisle seat")).toMatchObject({ ok: true });
    const doc = await m.load();
    expect([doc.facts[0]!.text, isSure(doc.facts[0]!)]).toEqual(["Prefers the aisle seat", true]);
    expect(readOne(doc, id)).not.toContain("not confirmed");
    expect(await m.settleFact(id, "Owes $90 for it")).toMatchObject({ ok: false, why: "money" });
  });
});

describe("/api/skippy-cortex", () => {
  it("answers only the signed-in Desk, and takes a rule through to done", async () => {
    const store = new MemoryAuthStore();
    const cookie = await signedInCookie("test-desk-key", NOW, store);
    const blob = memoryBlob();
    const deps: CortexDeps = { desk: { deskKey: "test-desk-key", store, now: NOW }, notes: new SkippyNotes(blob), traces: new BlobTraces(blob) };
    const req = (body?: unknown, as = cookie) =>
      new Request(`${ORIGIN}/api/skippy-cortex`, { method: body ? "POST" : "GET", headers: { Cookie: as, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    expect((await cortexGet(req(undefined, ""), deps)).status).toBe(401);
    expect((await cortexPost(req({ action: "add", kind: "rule", text: "Be brief" }, ""), deps)).status).toBe(401);
    const { note } = (await (await cortexPost(req({ action: "add", kind: "request", text: "Dim the bar" }), deps)).json()) as { note: { id: string } };
    expect((await cortexPost(req({ action: "state", id: note.id, state: "done" }), deps)).status).toBe(200);
    expect((await cortexPost(req({ action: "add", kind: "rule", text: "Say I owe $400" }), deps)).status).toBe(422);
    expect((await cortexPost(req({ action: "remove", id: "nope" }), deps)).status).toBe(400);
    const body = (await (await cortexGet(req(), deps)).json()) as { notes: object[]; traces: object[]; tools: { name: string; tap: boolean }[] };
    expect(body.notes).toEqual([expect.objectContaining({ text: "Dim the bar", state: "done" })]);
    expect(body.tools.find((t) => t.name === "skippy_note")).toMatchObject({ tap: false });
  });
});
