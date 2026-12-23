import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { MemoryAuthStore } from "../_desk/store.ts";
import { slotYoutube, type StudioDeskDeps } from "./desk.ts";
import { BACKUP_GRACE_MS, BACKUP_LATE_MS, guardedPublish, keepSlot, lastBeat, listSlots, matchSlot, readSlot, rehearseSlot, runSlots, setSlot, type Slot, type SlotsDeps } from "./slots.ts";
import { parseSocialJob, studioSocial } from "./social.ts";

/** The backup poster. Every id, link and caption here is made up. */

const AT = Date.parse("2026-12-24T17:00:00Z");
const MIN = 60_000;
const FEED = "test-feed-key-not-a-real-one-0123456789abcdef";

function store(): BlobBackend & { files: Map<string, { body: string; v: number }> } {
  const files = new Map<string, { body: string; v: number }>();
  return {
    kind: "azureblob",
    files,
    get: async (p) => (files.has(p) ? { stream: new Response(files.get(p)!.body).body!, etag: String(files.get(p)!.v), contentType: "" } : null),
    etag: async (p) => (files.has(p) ? String(files.get(p)!.v) : null),
    put: async (p, body, opts) => {
      const cur = files.get(p);
      if (opts.ifMatch && String(cur?.v) !== opts.ifMatch) throw new BlobPreconditionError("changed");
      if (opts.allowOverwrite === false && cur) throw new BlobPreconditionError("there");
      files.set(p, { body: String(body), v: (cur?.v ?? 0) + 1 });
      return { pathname: p };
    },
    del: async (p) => void files.delete(p),
    range: async (p) => (files.has(p) ? { stream: new Response(files.get(p)!.body).body!, size: files.get(p)!.body.length, start: 0, end: files.get(p)!.body.length - 1, contentType: "" } : null),
  };
}

/** A Zernio that keeps its posts. `fail` breaks calls by "METHOD path-prefix"; each entry is used up once per call. */
function zernio() {
  const posts = new Map<string, { status: string; content: string; externalId: string; body: Record<string, unknown> }>();
  const puts: string[] = [];
  const fail: Array<{ on: string; status: number; after?: () => void }> = [];
  let n = 0;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const path = url.replace("https://zernio.com/api/v1", "");
    const hit = fail.findIndex((f) => `${method} ${path}`.startsWith(f.on));
    if (hit >= 0) {
      const f = fail.splice(hit, 1)[0]!;
      if (f.after) f.after();
      if (f.status === 0) throw new Error("no answer");
      return new Response("{}", { status: f.status });
    }
    const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.startsWith("https://up.test/")) {
      puts.push(url.slice(16));
      return ok({});
    }
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {};
    if (path === "/accounts") return ok({ accounts: ["instagram", "tiktok"].map((p) => ({ _id: `acc_${p}`, platform: p, isActive: true })) });
    if (path === "/media/presign") return ok({ uploadUrl: `https://up.test/${String(body.filename)}`, publicUrl: `https://media.test/${String(body.filename)}` });
    if (method === "POST" && path === "/posts") {
      const id = `post_${String(++n).padStart(4, "0")}`;
      posts.set(id, { status: "draft", content: String(body.content), externalId: String(body.externalId), body });
      return ok({ post: { _id: id, status: "draft" } });
    }
    const id = path.replace("/posts/", "");
    const p = posts.get(id);
    if (!p) return new Response("{}", { status: 404 });
    if (method === "PUT") p.status = "scheduled";
    if (method === "DELETE") posts.delete(id);
    return ok({ post: { _id: id, ...p } });
  }) as typeof fetch;
  const live = () => [...posts.values()].filter((p) => p.status !== "draft");
  const draft = (content: string) => {
    const id = `post_${String(++n).padStart(4, "0")}`;
    posts.set(id, { status: "draft", content, externalId: "ceo-studio-1", body: {} });
    return id;
  };
  return { fetcher, posts, puts, fail, live, draft };
}

const CAP = "Why brands burn stock.\n\nChapter 24 of SO, THEY'RE EATING YOUR NEIGHBORS.";
const EP = { id: "ep24", at: "2026-12-24T17:00:00Z", caption: CAP, platforms: ["instagram", "tiktok"], video: "slot-ep24-a.mp4", cover: "slot-ep24-b.jpg" };
const YT = { n: 24, title: "Why Brands Burn Stock", description: "Why.", cover: "slot-ep24-c.jpg" };
const CAR = { id: "c24-25", at: "2026-12-25T00:00:00Z", caption: "Myth or fact?", platforms: ["instagram", "tiktok"], images: ["slot-1.jpg", "slot-2.jpg"] };

async function setup(...posts: unknown[]) {
  const blob = store();
  const z = zernio();
  for (const raw of posts) {
    const p = readSlot(raw)!;
    for (const f of [p.video, p.cover, p.youtube?.cover, ...(p.images ?? [])]) if (f) blob.files.set(`studio/kit/media/${f}`, { body: `bytes of ${f}`, v: 1 });
    expect(await keepSlot(blob, p, AT - 60 * MIN)).toMatchObject({ ok: true, slot: { state: "held" } });
    expect(await setSlot(blob, p.id, "waiting", AT - 60 * MIN, OK)).toMatchObject({ ok: true });
  }
  let now = AT;
  const deps: SlotsDeps = { zernio: { key: "k", now, fetcher: z.fetcher }, blob, now: () => now };
  const at = (ms: number) => ((now = ms), { ...deps, zernio: { ...deps.zernio, now } });
  const state = async (id = "ep24") => (await listSlots(blob)).find((s) => s.id === id);
  return { blob, z, at, state };
}
const OK = "Nikita 2026-12-22: good to go";
const DUE = AT + BACKUP_GRACE_MS;

describe("the backup poster", () => {
  it("reads only an exact slot", () => {
    expect(readSlot(EP)).toMatchObject({ id: "ep24", at: "2026-12-24T17:00:00.000Z" });
    expect(readSlot(CAR)).toMatchObject({ images: CAR.images });
    expect(readSlot({ ...EP, video: "../x.mp4" })).toBeNull();
    expect(readSlot({ ...EP, video: "https://x.test/a.mp4" })).toBeNull();
    expect(readSlot({ ...EP, images: CAR.images })).toBeNull();
    expect(readSlot({ ...EP, extra: 1 })).toBeNull();
    expect(readSlot({ ...EP, after: "ep24" })).toBeNull();
    expect(readSlot({ ...EP, at: "tomorrow" })).toBeNull();
  });

  it("keeps a slot only when its files are there and its time isn't past", async () => {
    const blob = store();
    expect(await keepSlot(blob, readSlot(EP)!, AT)).toMatchObject({ ok: false, status: 404 });
    expect(await keepSlot(blob, readSlot(EP)!, DUE + 1)).toMatchObject({ error: "slot-passed" });
  });

  it("waits out the grace, then posts once and never again", async () => {
    const { z, at, state } = await setup(EP);
    expect(await runSlots(at(DUE - 1))).toEqual([]);
    expect(z.posts.size).toBe(0);
    expect(await runSlots(at(DUE))).toEqual(["ep24 sent"]);
    expect(z.puts).toEqual(["slot-ep24-a.mp4", "slot-ep24-b.jpg"]);
    expect(z.live()).toHaveLength(1);
    expect(z.live()[0]).toMatchObject({ content: CAP });
    expect(await state()).toMatchObject({ state: "backup" });
    for (let i = 1; i < 20; i++) await runSlots(at(DUE + i * 5 * MIN));
    expect(z.posts.size).toBe(1);
  });

  it("leaves a beat each run, even with nothing due", async () => {
    const { blob, at } = await setup(EP);
    expect(await lastBeat(blob)).toBeNull();
    await runSlots(at(AT));
    expect(await lastBeat(blob)).toBe("2026-12-24T17:00:00.000Z");
  });

  it("posts a carousel's slides in order", async () => {
    const { z, at } = await setup(CAR);
    await runSlots(at(Date.parse(CAR.at) + BACKUP_GRACE_MS));
    expect(z.live()[0]!.body.mediaItems).toEqual([{ type: "image", url: "https://media.test/slot-1.jpg" }, { type: "image", url: "https://media.test/slot-2.jpg" }]);
  });

  it("leaves a slot its thread sent, by id, caption or chapter number", async () => {
    for (const [caption, slot] of [["anything", "ep24"], [CAP, undefined], ["A new hook. Chapter 24 of SO, THEY\u2019RE EATING YOUR NEIGHBORS.", undefined]] as const) {
      const { blob, z, at, state } = await setup(EP);
      const id = z.draft(caption);
      expect(await guardedPublish(at(AT).zernio, blob, id, undefined, slot)).toMatchObject({ ok: true });
      expect(await state()).toMatchObject({ state: "thread", postId: id });
      expect(await runSlots(at(DUE))).toEqual([]);
      expect(z.live()).toHaveLength(1);
    }
  });

  it("refuses a thread that wakes up after the backup sent it, or while it is sending", async () => {
    const { blob, z, at } = await setup(EP);
    const late = z.draft(CAP);
    await runSlots(at(DUE));
    expect(await guardedPublish(at(DUE + 60 * MIN).zernio, blob, late)).toEqual({ ok: false, error: "already-posted", status: 409 });
    expect(z.live()).toHaveLength(1);
  });

  it("lets only one of a thread and the backup win at the same moment", async () => {
    for (let i = 0; i < 20; i++) {
      const { blob, z, at } = await setup(EP);
      const id = z.draft(CAP);
      const d = at(DUE);
      await Promise.all(i % 2 ? [guardedPublish(d.zernio, blob, id), runSlots(d)] : [runSlots(d), guardedPublish(d.zernio, blob, id)]);
      expect(z.live()).toHaveLength(1);
    }
  });

  it("refuses a thread's second post for the same slot, and lets it re-time its own", async () => {
    const { blob, z, at } = await setup(EP);
    const a = z.draft(CAP);
    const d = at(AT).zernio;
    expect(await guardedPublish(d, blob, a)).toMatchObject({ ok: true });
    expect(await guardedPublish(d, blob, z.draft(CAP))).toMatchObject({ error: "already-posted" });
    expect(await guardedPublish(d, blob, a, "2026-12-24T18:00:00Z")).toMatchObject({ ok: true });
    expect(z.live()).toHaveLength(1);
  });

  it("refuses a publish for a slot marked posted by hand", async () => {
    const { blob, z, at } = await setup(EP);
    await setSlot(blob, "ep24", "thread", AT);
    expect(await guardedPublish(at(AT).zernio, blob, z.draft(CAP))).toMatchObject({ error: "already-posted" });
    expect(await runSlots(at(DUE))).toEqual([]);
    expect(z.live()).toHaveLength(0);
  });

  it("publishes a post with no slot as before, and nothing while the slots can't be read", async () => {
    const { blob, z, at } = await setup(EP);
    expect(await guardedPublish(at(AT).zernio, blob, z.draft("A story"))).toMatchObject({ ok: true });
    const down = { ...blob, get: () => Promise.reject(new Error("down")) };
    expect(await guardedPublish(at(AT).zernio, down, z.draft(CAP))).toMatchObject({ error: "slots-down" });
    expect(z.live()).toHaveLength(1);
  });

  it("gives the slot back when Zernio refuses the thread", async () => {
    const { blob, z, at, state } = await setup(EP);
    const id = z.draft(CAP);
    z.fail.push({ on: `PUT /posts/${id}`, status: 500 });
    expect(await guardedPublish(at(AT).zernio, blob, id)).toMatchObject({ ok: false });
    expect(await state()).toMatchObject({ state: "waiting" });
    expect(await runSlots(at(DUE))).toEqual(["ep24 sent"]);
    expect(z.live()).toHaveLength(1);
  });

  it("finishes the thread's own post when the thread died mid-publish", async () => {
    const { blob, z, at } = await setup(EP);
    const id = z.draft(CAP);
    z.fail.push({ on: `PUT /posts/${id}`, status: 0 });
    expect(await guardedPublish(at(AT).zernio, blob, id)).toMatchObject({ error: "zernio-down" });
    expect(await runSlots(at(DUE))).toEqual(["ep24 finished for its thread"]);
    expect([...z.posts.keys()]).toEqual([id]);
    expect(z.live()).toHaveLength(1);
  });

  it("never makes a second post when Zernio took the publish but the answer was lost", async () => {
    const { z, at, state } = await setup(EP);
    z.fail.push({ on: "PUT /posts/", status: 0, after: () => z.posts.forEach((p) => (p.status = "scheduled")) });
    await runSlots(at(DUE));
    expect(await state()).toMatchObject({ state: "sending" });
    expect(await runSlots(at(DUE + 5 * MIN))).toEqual(["ep24 sent"]);
    expect(z.posts.size).toBe(1);
  });

  it("tries again after an upload fails, and gives up after five tries", async () => {
    const { z, at, state } = await setup(EP);
    z.fail.push({ on: "POST /media/presign", status: 500 });
    await runSlots(at(DUE));
    expect(await state()).toMatchObject({ state: "waiting", error: "presign 500" });
    for (let i = 0; i < 9; i++) z.fail.push({ on: "POST /media/presign", status: 500 });
    for (let i = 1; i < 9; i++) await runSlots(at(DUE + i * 5 * MIN));
    expect(await state()).toMatchObject({ state: "failed", tries: 5 });
    expect(z.posts.size).toBe(0);
  });

  it("holds, keeps a hold through a new version, and won't touch a sent slot", async () => {
    const { blob, z, at, state } = await setup(EP);
    expect(await setSlot(blob, "ep24", "held", AT)).toMatchObject({ ok: true });
    await keepSlot(blob, readSlot({ ...EP, caption: "New" })!, AT);
    expect(await state()).toMatchObject({ state: "held", caption: "New" });
    expect(await runSlots(at(DUE))).toEqual([]);
    await setSlot(blob, "ep24", "waiting", DUE, OK);
    expect(await runSlots(at(DUE))).toEqual(["ep24 sent"]);
    expect(await setSlot(blob, "ep24", "waiting", DUE, OK)).toMatchObject({ error: "gone-or-sent" });
    expect(await keepSlot(blob, readSlot(EP)!, AT)).toMatchObject({ error: "already-posted" });
    expect(z.live()).toHaveLength(1);
  });

  it("never sends a cut nobody confirmed, and a new cut has to be confirmed again", async () => {
    const { blob, z, at, state } = await setup(EP);
    blob.files.set("studio/kit/media/slot-ep24-new.mp4", { body: "new cut", v: 1 });
    // The same cut keeps its yes through a new caption or time.
    await keepSlot(blob, readSlot({ ...EP, caption: "New" })!, AT);
    expect(await state()).toMatchObject({ state: "waiting", confirmed: OK });
    await keepSlot(blob, readSlot({ ...EP, video: "slot-ep24-new.mp4" })!, AT);
    expect(await state()).toMatchObject({ state: "held" });
    expect((await state())!.confirmed).toBeUndefined();
    expect(await setSlot(blob, "ep24", "waiting", AT)).toMatchObject({ error: "not-confirmed" });
    expect(await setSlot(blob, "ep24", "waiting", AT, " ")).toMatchObject({ error: "not-confirmed" });
    expect(await runSlots(at(DUE))).toEqual([]);
    expect(z.posts.size).toBe(0);
    // Its own thread still can.
    expect(await guardedPublish(at(DUE).zernio, blob, z.draft(CAP), undefined, "ep24")).toMatchObject({ ok: true });
    expect(z.live()).toHaveLength(1);
  });

  it("skips a stale slot, and an ad whose chapter never went out", async () => {
    const ad = { ...EP, id: "f2-ad2", at: "2026-12-25T04:00:00Z", caption: "Later Card", after: "ep24" };
    const a = await setup(EP);
    expect(await runSlots(a.at(AT + BACKUP_LATE_MS + 1))).toEqual(["ep24 missed"]);
    const b = await setup(EP, ad);
    await setSlot(b.blob, "ep24", "held", AT);
    expect(await runSlots(b.at(Date.parse(ad.at) + BACKUP_GRACE_MS))).toEqual(["f2-ad2 missed"]);
    const c = await setup(EP, ad);
    await runSlots(c.at(DUE));
    expect(await runSlots(c.at(Date.parse(ad.at) + BACKUP_GRACE_MS))).toEqual(["f2-ad2 sent"]);
  });

  it("rehearses without publishing or keeping a draft", async () => {
    const { z, at, state } = await setup(EP);
    expect(await rehearseSlot(at(AT), "ep24")).toEqual({ ok: true, detail: "draft made (draft), caption matches, deleted" });
    expect(z.posts.size).toBe(0);
    expect(z.puts).toHaveLength(2);
    expect(await state()).toMatchObject({ state: "waiting" });
  });

  it("sends a chapter to YouTube once, after Instagram and TikTok", async () => {
    const { at, state } = await setup({ ...EP, youtube: YT });
    const seen: string[] = [];
    const answers = ["failed", "done"] as const;
    const youtube = async (s: Slot, cover: string) => (seen.push(`${s.state} ${cover}`), answers[seen.length - 1]!);
    expect(await runSlots({ ...at(DUE), youtube })).toEqual(["ep24 sent", "ep24 youtube failed"]);
    expect(await runSlots({ ...at(DUE + 5 * MIN), youtube })).toEqual(["ep24 youtube done"]);
    expect(await runSlots({ ...at(DUE + 10 * MIN), youtube })).toEqual([]);
    expect(seen).toEqual(["backup https://media.test/slot-ep24-c.jpg", "backup https://media.test/slot-ep24-c.jpg"]);
    expect(await state()).toMatchObject({ yt: "done" });
  });

  it("leaves a chapter alone that is already on YouTube", async () => {
    const { blob, at } = await setup({ ...EP, youtube: YT });
    blob.files.set("studio/desk.json", { body: JSON.stringify({ youtube: [{ episode: "ep24", state: "up", at: 1, id: "abcdef" }] }), v: 1 });
    const d: StudioDeskDeps = { desk: { deskKey: "x", store: new MemoryAuthStore(), now: AT }, blob, env: {}, zernio: at(AT).zernio };
    const slot = (await listSlots(blob))[0]! as Slot & { youtube: typeof YT };
    expect(await slotYoutube(d, slot, "https://media.test/c.jpg", "https://ceo.test")).toBe("done");
  });

  it("matches nothing for an unknown caption", () => {
    expect(matchSlot([{ ...readSlot(EP)!, state: "waiting", since: 0 }], undefined, "Chapter 25 of SO, THEY'RE EATING YOUR NEIGHBORS.")).toBeNull();
    expect(matchSlot([{ ...readSlot(EP)!, state: "waiting", since: 0 }], undefined, "")).toBeNull();
  });

  it("takes its orders from the feed key's route, and a cancelled post holds its slot", async () => {
    const { blob, z, at, state } = await setup(EP);
    const call = async (body: unknown) => {
      const res = await studioSocial(new Request("https://ceo.test/api/studio-social", { method: "POST", headers: { Authorization: `Bearer ${FEED}` }, body: JSON.stringify(body) }), { key: "k", env: { SUBMIND_FEED_TOKEN: FEED }, now: at(AT).zernio.now, fetcher: z.fetcher, blob });
      return { status: res.status, body: (await res.json()) as Record<string, unknown> };
    };
    expect((await call({ mode: "slots" })).body.slots).toHaveLength(1);
    expect(await call({ mode: "slot", slot: { ...EP, caption: "Newer" } })).toMatchObject({ status: 200, body: { state: "waiting" } });
    expect((await call({ mode: "slot", slot: { id: "x" } })).status).toBe(400);
    expect((await call({ mode: "slot-rehearse", id: "ep24" })).body.ok).toBe(true);
    const id = z.draft("whatever");
    expect((await call({ mode: "publish", id, slot: "ep24" })).status).toBe(200);
    expect((await call({ mode: "cancel", id })).status).toBe(200);
    expect(await state()).toMatchObject({ state: "held" });
    expect(parseSocialJob({ mode: "publish", id: "post_0001", slot: "NO" })).toBeNull();
    expect(parseSocialJob({ mode: "slot-state", id: "ep24", state: "backup" })).toBeNull();
    expect(parseSocialJob({ mode: "slot-state", id: "ep24", state: "waiting" })).toBeNull();
    expect(parseSocialJob({ mode: "slot-state", id: "ep24", state: "held", confirmed: OK })).toBeNull();
    expect(await call({ mode: "slot-state", id: "ep24", state: "waiting", confirmed: OK })).toMatchObject({ status: 200, body: { state: "waiting" } });
  });
});
