import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.js";
import { MemoryAuthStore } from "../_desk/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { homeGet, homePost, homePut, type HomeDeps } from "./route.js";
import { isKey, ITEMS_MAX, mergeItem, mergeItems, readItems, VALUE_MAX, type Items } from "./shape.js";

/** Home's private store (#1360). Every habit and trip here is made up. */

const NOW = Date.parse("2026-12-23T18:00:00Z");
const DAY = 86_400_000;

function fakeBlob(): BlobBackend {
  const files = new Map<string, { body: string; etag: string }>();
  let v = 0;
  return {
    kind: "azureblob",
    get: async (path) => {
      const f = files.get(path);
      return f ? { stream: new Response(f.body).body!, etag: f.etag, contentType: "application/json" } : null;
    },
    etag: async (path) => files.get(path)?.etag ?? null,
    put: async (path, body, opts) => {
      const cur = files.get(path);
      if (opts.ifMatch ? cur?.etag !== opts.ifMatch : !opts.allowOverwrite && cur) throw new BlobPreconditionError("changed");
      files.set(path, { body: String(body), etag: `e${++v}` });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
}

describe("what Home keeps", () => {
  it("takes its own kinds of key and no other", () => {
    for (const k of ["habit:water", "day:2026-12-23", "task:todo-abc-12", "ui:home"]) expect(isKey(k)).toBe(true);
    for (const k of ["day:2026-13-40", "day:soon", "note:x", "habit:", "habit:a b", "__proto__", "habit:../x"]) expect(isKey(k)).toBe(false);
  });

  it("drops what isn't an item, and one that is too big, and keeps the rest", () => {
    const got = readItems({ "habit:a": { v: { n: "A" }, at: 5 }, "habit:b": { v: "words", at: 5 }, "habit:c": { v: { n: "x".repeat(VALUE_MAX) }, at: 5 }, "habit:d": { v: null, at: 5 }, "habit:e": { v: {} }, bad: { v: {}, at: 5 } }, NOW);
    expect(Object.keys(got)).toEqual(["habit:a", "habit:d"]);
    expect(readItems({ "habit:a": { v: {}, at: NOW + 10 * DAY } }, NOW)["habit:a"]!.at).toBeLessThan(NOW + DAY);
  });

  it("lets the newer copy win, and joins a day habit by habit", () => {
    expect(mergeItem("goal:a", { v: { n: "new" }, at: 9 }, { v: { n: "old" }, at: 3 }).v).toEqual({ n: "new" });
    const day = mergeItem("day:2026-12-23", { v: { mood: 2, h: { water: 3, gym: 1 } }, at: 9 }, { v: { h: { water: 1, read: 1 } }, at: 3 });
    expect(day).toEqual({ v: { mood: 2, h: { water: 3, gym: 1, read: 1 } }, at: 9 });
  });

  it("forgets old removals and says when it is full", () => {
    const got = mergeItems({ "goal:gone": { v: null, at: NOW - 90 * DAY } }, { "goal:here": { v: {}, at: NOW } }, NOW);
    expect(Object.keys(got!)).toEqual(["goal:here"]);
    const many: Items = Object.fromEntries(Array.from({ length: ITEMS_MAX }, (_, i) => [`task:t${i}`, { v: {}, at: NOW }]));
    expect(mergeItems(many, { "goal:one": { v: {}, at: NOW } }, NOW)).toBeNull();
  });
});

describe("/api/home", () => {
  const FEED = randomBytes(32).toString("base64url");
  const setup = async () => {
    const deskKey = randomBytes(32).toString("base64url");
    const store = new MemoryAuthStore();
    const cookie = await signedInCookie(deskKey, NOW, store);
    const deps: HomeDeps = { env: { SUBMIND_FEED_TOKEN: FEED, FOUNDRY_DESK_KEY: deskKey }, desk: { deskKey, store, now: NOW }, blob: fakeBlob() };
    const req = (method: string, o: { items?: unknown; cookie?: boolean; key?: string } = {}) =>
      new Request("https://ceo.example/api/home", {
        method,
        headers: { "Content-Type": "application/json", Origin: "https://ceo.example", ...(o.cookie !== false && { Cookie: cookie }), ...(o.key && { Authorization: `Bearer ${o.key}` }) },
        ...(method !== "GET" && { body: JSON.stringify({ items: o.items }) }),
      });
    return { deps, req };
  };
  const water = { "habit:water": { v: { n: "Water" }, at: NOW } };

  it("gives nothing to someone who isn't signed in", async () => {
    const { deps, req } = await setup();
    expect((await homeGet(req("GET", { cookie: false }), deps)).status).toBe(401);
    expect((await homePost(req("POST", { cookie: false, items: water }), deps)).status).toBe(401);
    expect((await homePost(req("POST", { cookie: false, items: water, key: FEED }), deps)).status).toBe(401);
    expect((await homeGet(req("GET", { cookie: false, key: FEED }), deps)).status).toBe(401);
    expect((await homePut(req("PUT", { items: water }), deps)).status).toBe(401);
  });

  it("saves and reads back", async () => {
    const { deps, req } = await setup();
    const saved = await homePost(req("POST", { items: water }), deps);
    expect(saved.status).toBe(200);
    expect(await (await homeGet(req("GET"), deps)).json()).toEqual({ items: water });
    expect((await homePost(req("POST", { items: { nope: 1 } }), deps)).status).toBe(400);
  });

  it("starts items off with the feed key, never over one that is there", async () => {
    const { deps, req } = await setup();
    await homePost(req("POST", { items: { "habit:water": { v: { n: "Mine" }, at: 5 }, "habit:gone": { v: null, at: NOW } } }), deps);
    const put = await homePut(req("PUT", { cookie: false, key: FEED, items: { ...water, "habit:gone": { v: { n: "Back" }, at: NOW }, "habit:read": { v: { n: "Read" }, at: NOW } } }), deps);
    expect(await put.json()).toEqual({ ok: true, added: 1, kept: 2 });
    const { items } = (await (await homeGet(req("GET"), deps)).json()) as { items: Items };
    expect(items["habit:water"]!.v).toEqual({ n: "Mine" });
    expect(items["habit:gone"]!.v).toBeNull();
    expect(items["habit:read"]!.v).toEqual({ n: "Read" });
  });
});
