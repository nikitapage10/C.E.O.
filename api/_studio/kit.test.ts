import { describe, expect, it } from "vitest";
import type { BlobBackend, StoredBlob } from "../_blob.ts";
import { decide } from "../_site/gate.ts";
import { FEED_TOKEN } from "../_site/roomkeys.ts";
import { isMediaName, kitGet, MEDIA_SLICE, kitPost, kitPut, kitSig, kitSigned, parseRange, type KitDeps, playerPage } from "./kit.ts";

const NOW = Date.parse("2026-11-25T20:00:00Z");
const FEED = "f".repeat(40);
const env = { FOUNDRY_DESK_KEY: "desk-key-".padEnd(40, "x"), [FEED_TOKEN]: FEED };
const URL_ = "https://ceo.test/api/studio-kit";

function mem(): BlobBackend & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>();
  return {
    kind: "vercel",
    files,
    async get(p) {
      const f = files.get(p);
      if (!f) return null;
      return { stream: new Response(new Blob([f as BlobPart])).body!, etag: "1", contentType: "application/octet-stream" } as StoredBlob;
    },
    async etag(p) {
      return files.has(p) ? "1" : null;
    },
    async put(p, body) {
      files.set(p, typeof body === "string" ? new TextEncoder().encode(body) : new Uint8Array(body as ArrayBuffer));
      return { pathname: p };
    },
    async del(p) {
      files.delete(p);
    },
  };
}
const deps = (blob = mem()): KitDeps & { blob: ReturnType<typeof mem> } => ({ env, blob, now: NOW, origin: "https://ceo.test" });

describe("the Studio's render kit (#1235)", () => {
  it("takes a file with the feed key and hands it back only on a signed link", async () => {
    const d = deps();
    const put = await kitPut(new Request(URL_, { method: "PUT", headers: { Authorization: `Bearer ${FEED}`, "x-kit-path": "ep3/engine/episode.js" }, body: "let a = 1;" }), d);
    expect(put.status).toBe(200);
    expect((await kitPut(new Request(URL_, { method: "PUT", headers: { "x-kit-path": "a.js" }, body: "x" }), d)).status).toBe(401);
    expect((await kitPut(new Request(URL_, { method: "PUT", headers: { Authorization: `Bearer ${FEED}`, "x-kit-path": "../etc/passwd" }, body: "x" }), d)).status).toBe(400);
    const signed = await (await kitPost(new Request(URL_, { method: "POST", headers: { Authorization: `Bearer ${FEED}` }, body: JSON.stringify({ method: "GET", paths: ["ep3/engine/episode.js"] }) }), d)).json();
    const link = signed.urls["ep3/engine/episode.js"] as string;
    expect(link.startsWith("https://ceo.test/api/studio-kit?p=")).toBe(true);
    const got = await kitGet(new Request(link), d);
    expect(await got.text()).toBe("let a = 1;");
    // Tampered, expired, or the wrong method: no.
    expect((await kitGet(new Request(link.replace("episode.js", "other.js")), d)).status).toBe(401);
    expect((await kitGet(new Request(link), { ...d, now: NOW + 3 * 24 * 3600_000 })).status).toBe(401);
    expect((await kitPut(new Request(link, { method: "PUT", body: "x" }), d)).status).toBe(401);
  });

  it("signs uploads only under out/, and the gate lets a signed link through", async () => {
    const d = deps();
    const bad = await kitPost(new Request(URL_, { method: "POST", headers: { Authorization: `Bearer ${FEED}` }, body: JSON.stringify({ method: "PUT", paths: ["ep3/engine/episode.js"] }) }), d);
    expect(bad.status).toBe(400);
    const { urls } = await (await kitPost(new Request(URL_, { method: "POST", headers: { Authorization: `Bearer ${FEED}` }, body: JSON.stringify({ method: "PUT", paths: ["out/ep3-v6.mp4"] }) }), d)).json();
    const up = new Request(urls["out/ep3-v6.mp4"], { method: "PUT", body: new Uint8Array([1, 2, 3]) });
    expect(kitSigned(up, env, NOW)).toBe(true);
    expect((await kitPut(up, d)).status).toBe(200);
    expect(d.blob.files.get("studio/kit/out/ep3-v6.mp4")).toEqual(new Uint8Array([1, 2, 3]));
    const state = { on: true } as Parameters<typeof decide>[1]["state"];
    const exp = Math.floor(NOW / 1000) + 3600;
    const ok = new Request(`${URL_}?p=a.js&e=${exp}&s=${kitSig("GET", "a.js", exp, env.FOUNDRY_DESK_KEY)}`);
    expect(decide(ok, { state, keys: null, env, now: NOW })).toMatchObject({ allow: true, why: "kit-link" });
    const forged = new Request(`${URL_}?p=a.js&e=${exp}&s=${"A".repeat(43)}`);
    expect(decide(forged, { state, keys: null, env, now: NOW }).allow).toBe(false);
  });

  it("signs only the render PC's queue read and status write for up to 30 days (2026-12-08)", async () => {
    const d = deps();
    const ask = (method: string, paths: string[], ttl: number) =>
      kitPost(new Request(URL_, { method: "POST", headers: { Authorization: `Bearer ${FEED}` }, body: JSON.stringify({ method, paths, ttl }) }), d);
    const month = 30 * 24 * 3600;
    expect((await ask("GET", ["queue/pc.json", "a.js"], month)).status).toBe(400);
    expect((await ask("PUT", ["queue/pc.json"], month)).status).toBe(400);
    expect((await ask("GET", ["out/pc-status.json"], month)).status).toBe(400);
    expect((await ask("GET", ["queue/pc.json"], month + 3600)).status).toBe(400);
    const { urls } = await (await ask("GET", ["queue/pc.json"], month)).json();
    d.blob.files.set("studio/kit/queue/pc.json", new TextEncoder().encode("{}"));
    expect(kitSigned(new Request(urls["queue/pc.json"]), env, NOW + 29 * 24 * 3600 * 1000)).toBe(true);
    expect((await kitGet(new Request(urls["queue/pc.json"]), d)).status).toBe(200);
    const put = (await (await ask("PUT", ["out/pc-status.json"], month)).json()).urls["out/pc-status.json"];
    expect(kitSigned(new Request(put, { method: "PUT", body: "{}" }), env, NOW)).toBe(true);
    const exp = Math.floor(NOW / 1000) + month;
    const forgedLong = new Request(`${URL_}?p=a.js&e=${exp}&s=${kitSig("GET", "a.js", exp, env.FOUNDRY_DESK_KEY)}`);
    expect(kitSigned(forgedLong, env, NOW)).toBe(false);
  });

  it("joins a cut's upload parts into one review file, feed key only (#1243)", async () => {
    const d = deps();
    d.blob.join = async (path, sources, _ct) => {
      const parts = sources.map((p) => d.blob.files.get(p)!);
      const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
      let at = 0;
      for (const p of parts) {
        out.set(p, at);
        at += p.length;
      }
      d.blob.files.set(path, out);
      return { bytes: out.length };
    };
    d.blob.files.set("studio/kit/out/ep2-v8.part00", new Uint8Array([1, 2]));
    d.blob.files.set("studio/kit/out/ep2-v8.part01", new Uint8Array([3]));
    const ask = (body: unknown, auth = true) => kitPost(new Request(URL_, { method: "POST", headers: auth ? { Authorization: `Bearer ${FEED}` } : {}, body: JSON.stringify(body) }), d);
    expect((await ask({ join: "out/ep2-v8.part", count: 2, to: "ep2-v8.mp4" }, false)).status).toBe(401);
    expect((await ask({ join: "ep2/engine/x", count: 2, to: "ep2-v8.mp4" })).status).toBe(400);
    expect((await ask({ join: "out/ep2-v8.part", count: 2, to: "../x.mp4" })).status).toBe(400);
    expect((await ask({ join: "out/ep2-v8.part", count: 3, to: "ep2-v8.mp4" })).status).toBe(404);
    const done = await (await ask({ join: "out/ep2-v8.part", count: 2, to: "ep2-v8.mp4" })).json();
    expect(done).toMatchObject({ ok: true, bytes: 3, url: "https://ceo.test/api/studio-kit?m=ep2-v8.mp4" });
    expect(d.blob.files.get("studio/kit/media/ep2-v8.mp4")).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("plays review files only to a signed-in Desk, in byte ranges (#1243)", async () => {
    const d = deps();
    expect((await kitGet(new Request(`${URL_}?m=ep2-v8.mp4`), d)).status).toBe(503);
    const signedOut = await kitGet(new Request(`${URL_}?m=ep2-v8.mp4`), { ...d, desk: { deskKey: env.FOUNDRY_DESK_KEY, store: { passkeys: async () => [] } as never, now: NOW } });
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.get("content-type")).toContain("application/json");
    // Tapped as a page with no Desk session (the Claude app's browser): the passkey login page, back to the file after.
    const tapped = await kitGet(new Request(`${URL_}?m=ep2-v8.mp4`, { headers: { "sec-fetch-dest": "document", accept: "text/html" } }), { ...d, desk: { deskKey: env.FOUNDRY_DESK_KEY, store: { passkeys: async () => [] } as never, now: NOW } });
    expect(tapped.status).toBe(401);
    expect(tapped.headers.get("content-type")).toContain("text/html");
    expect(await tapped.text()).toContain('data-next="/api/studio-kit?m=ep2-v8.mp4"');
    expect((await kitGet(new Request(`${URL_}?m=../secrets.json`), d)).status).toBe(400);
    expect(isMediaName("ep3-v7.mp4")).toBe(true);
    expect(isMediaName("a/b.mp4")).toBe(false);
    const page = playerPage("ep4d-v4.mp4");
    expect(page.headers.get("content-type")).toContain("text/html");
    expect(await page.text()).toContain('<video src="/api/studio-kit?m=ep4d-v4.mp4" controls playsinline');
    expect(parseRange("bytes=0-", 10)).toEqual({ start: 0, end: 9 });
    expect(parseRange("bytes=2-4", 10)).toEqual({ start: 2, end: 4 });
    expect(parseRange("bytes=-3", 10)).toEqual({ start: 7, end: 9 });
    expect(parseRange("bytes=8-100", 10)).toEqual({ start: 8, end: 9 });
    expect(parseRange("bytes=12-", 10)).toBeNull();
    expect(parseRange("bytes=0-1,4-5", 10)).toBeNull();
  });

  it("hands a long review file out in slices (#1243)", async () => {
    const d = deps();
    const big = new Uint8Array(MEDIA_SLICE + 10).map((_, i) => i % 251);
    d.blob.files.set("studio/kit/media/ep2-v8.mp4", big);
    d.blob.range = async (p, start, end) => {
      const f = d.blob.files.get(p);
      if (!f) return null;
      const last = Math.min(end ?? f.length - 1, f.length - 1);
      return { stream: new Response(f.slice(start, last + 1)).body!, size: f.length, start, end: last, contentType: "video/mp4" };
    };
    const desk = { deskKey: env.FOUNDRY_DESK_KEY, store: { passkeys: async () => [] } as never, now: NOW };
    // Signed out stays out, even with a Range.
    expect((await kitGet(new Request(`${URL_}?m=ep2-v8.mp4`, { headers: { Range: "bytes=0-" } }), { ...d, desk })).status).toBe(401);
    // The Desk's ask for the direct storage link (#1284) needs the same session; any other extra key isn't a Desk ask.
    expect((await kitGet(new Request(`${URL_}?m=ep2-v8.mp4&to=1`), { ...d, desk })).status).toBe(401);
    expect((await kitGet(new Request(`${URL_}?m=ep2-v8.mp4&to=2`), { ...d, desk })).status).toBe(401);
    expect(isMediaName("ep2-v8-proxy.mp4")).toBe(true);
  });
  it("plays a signed review link with no Desk session: a player page when tapped, byte ranges for the player (#1259)", async () => {
    const d = deps();
    const big = new Uint8Array(MEDIA_SLICE + 10).map((_, i) => i % 251);
    d.blob.files.set("studio/kit/media/ep6-v1-proxy.mp4", big);
    d.blob.range = async (p, start, end) => {
      const f = d.blob.files.get(p);
      if (!f) return null;
      const last = Math.min(end ?? f.length - 1, f.length - 1);
      return { stream: new Response(f.slice(start, last + 1)).body!, size: f.length, start, end: last, contentType: "video/mp4" };
    };
    const exp = Math.floor(NOW / 1000) + 3600, path = "media/ep6-v1-proxy.mp4";
    const link = `${URL_}?p=${encodeURIComponent(path)}&e=${exp}&s=${kitSig("GET", path, exp, env.FOUNDRY_DESK_KEY)}`;
    const tapped = await kitGet(new Request(link, { headers: { "sec-fetch-dest": "document", accept: "text/html" } }), d);
    expect(tapped.status).toBe(200);
    const html = await tapped.text();
    expect(html).toContain('<video src="/api/studio-kit?p=media%2Fep6-v1-proxy.mp4&amp;e=');
    expect(tapped.headers.get("set-cookie")).toBeNull();
    const ranged = await kitGet(new Request(link, { headers: { "sec-fetch-dest": "video", Range: "bytes=0-1" } }), d);
    expect(ranged.status).toBe(206);
    expect(ranged.headers.get("content-type")).toBe("video/mp4");
    expect(ranged.headers.get("content-range")).toBe(`bytes 0-1/${big.length}`);
    const open = await kitGet(new Request(link, { headers: { "sec-fetch-dest": "video", Range: "bytes=0-" } }), d);
    expect(open.headers.get("content-range")).toBe(`bytes 0-${MEDIA_SLICE - 1}/${big.length}`);
    // A bad signature stays out.
    expect((await kitGet(new Request(link.replace(/s=[^&]+$/, "s=" + "x".repeat(43)), { headers: { Range: "bytes=0-1" } }), d)).status).toBe(401);
  });

  it("hands the whole file over a short-lived store link when asked without a Range, and as a download with dl=1 (#1263)", async () => {
    const d = deps();
    d.blob.files.set("studio/kit/media/ep6-v1.mp4", new Uint8Array(MEDIA_SLICE + 10));
    d.blob.range = async (p, start, end) => {
      const f = d.blob.files.get(p)!;
      const last = Math.min(end ?? f.length - 1, f.length - 1);
      return { stream: new Response(f.slice(start, last + 1)).body!, size: f.length, start, end: last, contentType: "video/mp4" };
    };
    const asked: { p: string; ttl: number; name?: string }[] = [];
    d.blob.readUrl = async (p, ttl, o) => (asked.push({ p, ttl, name: o?.filename }), `https://acct.blob.core.windows.net/ceo-state/${p}?sig`);
    const exp = Math.floor(NOW / 1000) + 3600, path = "media/ep6-v1.mp4";
    const link = `${URL_}?p=${encodeURIComponent(path)}&e=${exp}&s=${kitSig("GET", path, exp, env.FOUNDRY_DESK_KEY)}`;
    const whole = await kitGet(new Request(link), d);
    expect(whole.status).toBe(302);
    expect(whole.headers.get("location")).toBe("https://acct.blob.core.windows.net/ceo-state/studio/kit/media/ep6-v1.mp4?sig");
    const dl = await kitGet(new Request(`${link}&dl=1`, { headers: { "sec-fetch-dest": "document", accept: "text/html" } }), d);
    expect(dl.status).toBe(302);
    expect(asked[1]).toMatchObject({ p: "studio/kit/media/ep6-v1.mp4", name: "ep6-v1.mp4" });
    expect(kitSigned(new Request(`${link}&dl=1`), env, NOW)).toBe(true);
    expect(kitSigned(new Request(`${link}&dl=2`), env, NOW)).toBe(false);
    // The player's ranges go straight to storage too (#1282), on a link that ends no later than the signed one.
    const ranged = await kitGet(new Request(link, { headers: { "sec-fetch-dest": "video", Range: "bytes=0-1" } }), d);
    expect(ranged.status).toBe(302);
    expect(asked[2]).toMatchObject({ p: "studio/kit/media/ep6-v1.mp4", ttl: 3600, name: undefined });
    expect(ranged.headers.get("cache-control")).toBe("private, max-age=600");
    // A HEAD, or a store that can't sign, still gets ranges through the Function.
    expect((await kitGet(new Request(link, { method: "HEAD", headers: { Range: "bytes=0-1" } }), d)).status).toBe(206);
    d.blob.readUrl = async () => null;
    expect((await kitGet(new Request(link, { headers: { "sec-fetch-dest": "video", Range: "bytes=0-1" } }), d)).status).toBe(206);
  });

  it("plays a signed out/ cut inline with its real type instead of downloading \"studio-kit\"", async () => {
    const d = deps();
    d.blob.files.set("studio/kit/out/ep24-v2-720p.mp4", new Uint8Array(10));
    const asked: { p: string; o?: { filename?: string; contentType?: string; inline?: boolean } }[] = [];
    d.blob.readUrl = async (p, _ttl, o) => (asked.push({ p, o }), `https://acct.blob.core.windows.net/ceo-state/${p}?sig`);
    const exp = Math.floor(NOW / 1000) + 3600, path = "out/ep24-v2-720p.mp4";
    const link = `${URL_}?p=${encodeURIComponent(path)}&e=${exp}&s=${kitSig("GET", path, exp, env.FOUNDRY_DESK_KEY)}`;
    const tapped = await kitGet(new Request(link, { headers: { "sec-fetch-dest": "document", accept: "text/html" } }), d);
    expect(tapped.headers.get("content-type")).toContain("text/html");
    expect(await tapped.text()).toContain("<video src=");
    const played = await kitGet(new Request(link, { headers: { "sec-fetch-dest": "video", Range: "bytes=0-1" } }), d);
    expect(played.status).toBe(302);
    expect(asked[0]).toEqual({ p: "studio/kit/out/ep24-v2-720p.mp4", o: { filename: "ep24-v2-720p.mp4", contentType: "video/mp4", inline: true } });
    d.blob.readUrl = async () => null;
    const direct = await kitGet(new Request(link), d);
    expect(direct.headers.get("content-type")).toBe("video/mp4");
    // Non-media parts still come back as bytes.
    d.blob.files.set("studio/kit/out/ep24.mp4.part00", new Uint8Array(3));
    const pp = "out/ep24.mp4.part00";
    const part = await kitGet(new Request(`${URL_}?p=${encodeURIComponent(pp)}&e=${exp}&s=${kitSig("GET", pp, exp, env.FOUNDRY_DESK_KEY)}`), d);
    expect(part.headers.get("content-type")).toBe("application/octet-stream");
  });
});
