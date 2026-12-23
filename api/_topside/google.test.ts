import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.js";
import { MemoryAuthStore } from "../_desk/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { DAILY, googleDay, takeUse, topsidePost, USES_PATH } from "./google.js";

/** Google's demo key for the Topside test page. The key here is made up. */

const KEY = "made-up-demo-key";
const SECRET = randomBytes(32).toString("base64url");
const T0 = Date.parse("2026-12-23T19:00:00Z");

function fakeBlob(clashes = 0) {
  const files = new Map<string, { body: string; etag: string }>();
  let v = 0;
  const blob: BlobBackend = {
    kind: "azureblob",
    get: async (path) => {
      const f = files.get(path);
      return f ? { stream: new Response(f.body).body!, etag: f.etag, contentType: "application/json" } : null;
    },
    etag: async (path) => files.get(path)?.etag ?? null,
    put: async (path, body, opts) => {
      const cur = files.get(path);
      if (clashes-- > 0 || (opts.ifMatch ? cur?.etag !== opts.ifMatch : !opts.allowOverwrite && cur)) throw new BlobPreconditionError();
      files.set(path, { body: String(body), etag: `e${++v}` });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
  return { blob, files };
}

async function setup(o: { key?: string; blob?: BlobBackend | null; signedIn?: boolean } = {}) {
  const store = new MemoryAuthStore();
  const cookie = await signedInCookie(SECRET, T0, store);
  const deps = { desk: { deskKey: SECRET, store, now: T0 }, blob: o.blob === undefined ? fakeBlob().blob : o.blob, key: o.key ?? KEY };
  return (body: unknown, headers: Record<string, string> = {}) =>
    topsidePost(new Request("https://ceo.example/api/topside-google", { method: "POST", headers: { "Content-Type": "application/json", ...(o.signedIn !== false && { cookie }), ...headers }, body: JSON.stringify(body) }), deps);
}

describe("the Topside test page's Google key", () => {
  it("goes only to a signed-in browser on this site", async () => {
    const out = await (await setup({ signedIn: false }))({ use: "map" });
    expect(out.status).toBe(401);
    expect(await out.text()).not.toContain(KEY);
    const elsewhere = await (await setup())({ use: "map" }, { origin: "https://evil.example" });
    expect(elsewhere.status).toBeGreaterThanOrEqual(400);
    expect(await elsewhere.text()).not.toContain(KEY);
  });

  it("is handed out for a map, never kept by a cache, and not repeated for a place card", async () => {
    const ask = await setup();
    const map = await ask({ use: "map" });
    expect(map.headers.get("cache-control")).toContain("no-store");
    expect(await map.json()).toEqual({ key: KEY, left: DAILY.map - 1 });
    expect(await (await ask({ use: "place" })).json()).toEqual({ left: DAILY.place - 1 });
    expect(await (await ask({ use: "route" })).json()).toEqual({ left: DAILY.route - 1 });
    expect((await ask({ use: "anything" })).status).toBe(400);
  });

  it("stops well short of Google's 100 a day, and starts again on Google's next day", async () => {
    expect(Math.max(DAILY.map, DAILY.place, DAILY.route)).toBeLessThan(50);
    const { blob } = fakeBlob();
    for (let i = 1; i <= DAILY.map; i++) expect(await takeUse(blob, "map", T0)).toBe(DAILY.map - i);
    expect(await takeUse(blob, "map", T0)).toBeNull();
    expect(await takeUse(blob, "place", T0)).toBe(DAILY.place - 1);
    const out = await (await setup({ blob }))({ use: "map" });
    expect(out.status).toBe(429);
    expect(await out.text()).not.toContain(KEY);
    expect(await takeUse(blob, "map", Date.parse("2026-12-24T07:59:00Z"))).toBeNull();
    expect(await takeUse(blob, "map", Date.parse("2026-12-24T08:01:00Z"))).toBe(DAILY.map - 1);
    expect(googleDay(T0)).toBe("2026-12-23");
  });

  it("counts two loads at once, and gives no key when it can't count", async () => {
    const { blob, files } = fakeBlob(2);
    expect(await takeUse(blob, "map", T0)).toBe(DAILY.map - 1);
    expect(files.get(USES_PATH)?.body).not.toContain(KEY);
    for (const [o, status] of [[{ blob: fakeBlob(99).blob }, 503], [{ blob: null }, 503], [{ key: "" }, 503]] as const) {
      const out = await (await setup(o))({ use: "map" });
      expect(out.status).toBe(status);
      expect(await out.text()).not.toContain(KEY);
    }
  });
});
