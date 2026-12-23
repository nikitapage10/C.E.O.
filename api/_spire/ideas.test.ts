import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.js";
import { MemoryAuthStore } from "../_desk/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { homeKey } from "../_haven/devices/vault.js";
import { IDEAS_PATH, IdeaStore, ideasGet, ideasPost, ideasText, noteIdea } from "./ideas.js";
import { answered, firstIdeas, IDEAS_MAX, readIdea, type Idea } from "./shape.js";

/** The Spire's ideas (#1374). Every idea here is made up. */

function fakeBlob() {
  const files = new Map<string, { body: string; etag: string }>();
  let v = 0;
  const blob = {
    kind: "azureblob",
    get: async (p: string) => { const f = files.get(p); return f ? { stream: new Response(f.body).body!, etag: f.etag, contentType: "" } : null; },
    etag: async (p: string) => files.get(p)?.etag ?? null,
    put: async (p: string, body: unknown, o: { ifMatch?: string; allowOverwrite?: boolean }) => {
      const cur = files.get(p);
      if (o.ifMatch ? cur?.etag !== o.ifMatch : !o.allowOverwrite && cur) throw new BlobPreconditionError("changed");
      files.set(p, { body: String(body), etag: `e${++v}` });
      return { pathname: p };
    },
    del: async (p: string) => void files.delete(p),
  } as unknown as BlobBackend;
  return { blob, files };
}

const NOW = Date.parse("2026-12-23T18:00:00Z"), KEY = "a test desk key, not a real one";
async function world() {
  const { blob, files } = fakeBlob(), auth = new MemoryAuthStore();
  const store = new IdeaStore(blob, homeKey(randomBytes(32).toString("base64url"), "seal")!);
  const cookie = await signedInCookie(KEY, NOW, auth);
  const deps = { desk: { deskKey: KEY, store: auth, now: NOW }, store };
  const req = (body?: unknown, signed = true) => new Request("https://ceo.test/api/spire-ideas", { ...(body !== undefined && { method: "POST", body: JSON.stringify(body) }), headers: { "Content-Type": "application/json", Origin: "https://ceo.test", ...(signed && { cookie }) } });
  const post = async (body: unknown) => {
    const res = await ideasPost(req(body), deps);
    return { status: res.status, ideas: ((await res.json()) as { ideas?: Idea[] }).ideas ?? [] };
  };
  return { store, files, deps, req, post };
}

describe("the Spire's ideas (#1374)", () => {
  it("answers only a passkey session", async () => {
    const w = await world();
    expect((await ideasGet(w.req(undefined, false), w.deps)).status).toBe(401);
    expect((await ideasPost(w.req({ action: "add", idea: { title: "A" } }, false), w.deps)).status).toBe(401);
    expect(w.files.size).toBe(0);
  });

  it("opens with the old shelf, then keeps what he adds, changes and takes off, sealed", async () => {
    const w = await world();
    const got = (await (await ideasGet(w.req(), w.deps)).json()) as { ideas: Idea[] };
    expect(got.ideas).toEqual(firstIdeas().ideas);
    const { ideas } = await w.post({ action: "add", idea: { title: "Lamp hire", pitch: "Lamps for <b>shoots</b>" } });
    expect(ideas).toHaveLength(8);
    expect(ideas[0]).toMatchObject({ title: "Lamp hire", pitch: "Lamps for b shoots /b", stage: "spark", movedAt: NOW });
    const id = ideas[0]!.id;
    const after = await w.post({ action: "edit", id, idea: { stage: "test", cost: "Forty dollars" } });
    expect(after.ideas[0]).toMatchObject({ title: "Lamp hire", stage: "test", cost: "Forty dollars" });
    expect((await w.post({ action: "remove", id })).ideas).toHaveLength(7);
    expect(w.files.get(IDEAS_PATH)!.body).not.toContain("print shop");
  });

  it("refuses what isn't an idea, and a floor that's full", async () => {
    const w = await world();
    for (const bad of [null, [], { action: "add" }, { action: "add", idea: { title: "  " } }, { action: "edit", id: "../x", idea: { title: "A" } }, { action: "edit", id: "i1", idea: { stage: "rich" } }, { action: "add", idea: { title: 4 } }]) expect((await w.post(bad)).status).toBe(400);
    await w.store.update((ideas) => Array.from({ length: IDEAS_MAX }, (_, i) => ({ ...ideas[0]!, id: `i${i}` })));
    expect((await w.post({ action: "add", idea: { title: "One more" } })).status).toBe(409);
  });

  it("never takes a file it can't open for an empty floor", async () => {
    const w = await world();
    await w.post({ action: "remove", id: "i1" });
    w.files.set(IDEAS_PATH, { body: JSON.stringify("nonsense"), etag: "x" });
    expect((await ideasGet(w.req(), w.deps)).status).toBe(502);
    expect((await w.post({ action: "remove", id: "i2" })).status).toBe(502);
    expect(w.files.get(IDEAS_PATH)!.body).toBe(JSON.stringify("nonsense"));
  });

  it("lets Skippy add one, then fill it in by its name without losing an answer", async () => {
    const w = await world();
    expect(await noteIdea(w.store, { title: "the PRINT shop", cost: "One spool" }, NOW)).toEqual({ title: "The print shop", new: false, answered: 1 });
    expect(await noteIdea(w.store, { title: "The print shop", cost: "", first: "List three things" }, NOW)).toMatchObject({ answered: 2 });
    expect(await noteIdea(w.store, { title: "Lamp hire" }, NOW)).toEqual({ title: "Lamp hire", new: true, answered: 0 });
    expect(await noteIdea(w.store, { pitch: "no name" }, NOW)).toBeNull();
    const text = ideasText(await w.store.read());
    expect(text).toContain(`"The print shop" (an idea, 2 of 3 questions answered): Selling what the Workshop prints Cost to try: One spool.`);
    expect(answered((await w.store.read())[0]!)).toBe(0);
    expect(readIdea({ title: "x".repeat(200) })!.title).toHaveLength(80);
  });
});
