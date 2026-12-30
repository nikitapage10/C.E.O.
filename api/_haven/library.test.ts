import { createVerify, generateKeyPairSync, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.js";
import { MemoryAuthStore } from "../_desk/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { beginSignIn, codeFrom, readLibrary, signedHeaders, type AudibleDevice } from "./audible.js";
import { graphicShelf, isGraphicOrder, keyOf, readOrder } from "./graphic.js";
import { HomeVault, homeKey, vaultPath } from "./devices/vault.js";
import { EVERY_MS, libraryGet, libraryPost, libraryPut, PENDING_MS, REFRESH_MS, RETRY_MS, runLibrary, type LibraryDeps } from "./library.js";
import { readBook, type LibraryView } from "./libraryShape.js";

/** The bookcase (#1393). Every title, code and key here is made up. */

function fakeBlob() {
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
      if (opts.ifMatch ? cur?.etag !== opts.ifMatch : !opts.allowOverwrite && cur) throw new BlobPreconditionError("changed");
      files.set(path, { body: String(body), etag: `e${++v}` });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
  return { blob, files };
}

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs1", format: "pem" } });
const device: AudibleDevice = { adpToken: "{enc:made-up}", privateKey, refreshToken: "made-up-refresh" };
const T0 = Date.parse("2026-12-30T18:00:00Z");
const LANDED = "https://www.amazon.com/ap/maplanding?openid.mode=id_res&openid.oa2.authorization_code=MADEUPcode123";
const FEED = randomBytes(32).toString("base64url");
const DESK_KEY = randomBytes(32).toString("base64url");

const title = (n: number, more: object = {}) => ({
  asin: `B${String(n).padStart(9, "0")}`,
  title: `Book ${n}`,
  authors: [{ name: "A. Writer" }],
  narrators: [{ name: "A. Reader" }],
  series: [{ title: "A Series", sequence: "2" }],
  product_images: { "500": "https://m.media-amazon.com/images/I/x.jpg" },
  runtime_length_min: 600,
  percent_complete: 40.5,
  is_finished: false,
  purchase_date: "2026-01-02T03:04:05Z",
  content_type: "Product",
  ...more,
});

interface Call {
  url: string;
  body: string;
}
function world(answers: { register?: () => Response; library?: (page: number) => Response } = {}) {
  const { blob, files } = fakeBlob();
  const vault = new HomeVault(blob, homeKey(randomBytes(32).toString("base64url"), "seal")!);
  const store = new MemoryAuthStore();
  const calls: Call[] = [];
  const logs: string[] = [];
  const f: LibraryDeps["fetch"] = async (url, init) => {
    calls.push({ url, body: String(init?.body ?? "") });
    if (url.endsWith("/auth/register")) return answers.register?.() ?? Response.json({ response: { success: { tokens: { mac_dms: { adp_token: device.adpToken, device_private_key: privateKey }, bearer: { access_token: "a", refresh_token: device.refreshToken }, website_cookies: [{ Name: "session", Value: "COOKIE" }] }, extensions: { customer_info: { name: "PRIVATE NAME" } } } } });
    if (url.endsWith("/auth/token")) return Response.json({ access_token: "made-up-access" });
    if (url.endsWith("/auth/deregister")) return Response.json({});
    return answers.library?.(Number(new URL(url).searchParams.get("page"))) ?? Response.json({ items: [title(1), title(2, { is_finished: true })] });
  };
  const deps = (now = T0): LibraryDeps => ({ desk: { deskKey: DESK_KEY, store, now }, blob, vault, fetch: f, log: (l) => logs.push(l), env: { SUBMIND_FEED_TOKEN: FEED } });
  const post = async (body: unknown, now = T0) => {
    const cookie = await signedInCookie(DESK_KEY, now, store);
    const res = await libraryPost(new Request("https://desk.test/api/haven-library", { method: "POST", headers: { "Content-Type": "application/json", cookie }, body: JSON.stringify(body) }), deps(now));
    return { status: res.status, body: (await res.json()) as LibraryView & { url?: string; error?: string; removed?: boolean } };
  };
  return { blob, files, vault, store, calls, logs, f, deps, post };
}

describe("reading a title", () => {
  it("takes what the bookcase shows", () => {
    expect(readBook(title(7))).toEqual({ id: "B000000007", source: "audible", title: "Book 7", subtitle: null, part: null, authors: ["A. Writer"], narrators: ["A. Reader"], series: { name: "A Series", at: "2" }, cover: "https://m.media-amazon.com/images/I/x.jpg", about: null, minutes: 600, percent: 40.5, left: 357, finished: false, finishedAt: null, addedAt: Date.parse("2026-01-02T03:04:05Z") });
    expect(readBook(title(8, { is_finished: true, percent_complete: 97 }))).toMatchObject({ finished: true, percent: 100, left: 0 });
  });
  it("leaves out podcasts, nameless titles and pictures from anywhere else", () => {
    expect(readBook(title(1, { content_type: "Podcast" }))).toBeNull();
    expect(readBook(title(1, { title: " " }))).toBeNull();
    expect(readBook(title(1, { product_images: { "500": "https://m.media-amazon.com.evil.example/x.jpg" } }))?.cover).toBeNull();
    expect(readBook(null)).toBeNull();
  });
});

describe("the sign-in", () => {
  it("opens Amazon's own page and never repeats a secret", () => {
    const a = beginSignIn(T0);
    expect(a.url).toMatch(/^https:\/\/www\.amazon\.com\/ap\/signin\?/);
    expect(a.url).not.toContain(a.pending.verifier);
    expect(beginSignIn(T0).pending.verifier).not.toBe(a.pending.verifier);
  });
  it("takes the code only from Amazon's landing page", () => {
    expect(codeFrom(` ${LANDED} `)).toBe("MADEUPcode123");
    for (const bad of ["", "MADEUPcode123", LANDED.replace("https", "http"), LANDED.replace("www.amazon.com", "www.amazon.com.evil.example"), LANDED.replace("maplanding", "signin"), "https://www.amazon.com/ap/maplanding"]) expect(codeFrom(bad), bad).toBeNull();
  });
  it("signs a request so that Audible can check it", () => {
    const h = signedHeaders(device, "GET", "/1.0/library?page=1", T0);
    const [sig, ...date] = h["x-adp-signature"]!.split(":");
    expect(date.join(":")).toBe("2026-12-30T18:00:00.000Z");
    expect(createVerify("RSA-SHA256").update(`GET\n/1.0/library?page=1\n2026-12-30T18:00:00.000Z\n\n${device.adpToken}`).verify(publicKey, sig!, "base64")).toBe(true);
  });
  it("connects, reads the books, and keeps no cookie, name or plain key", async () => {
    const w = world();
    expect((await w.post({ action: "start" })).body.url).toContain("amazon.com/ap/signin");
    const r = await w.post({ action: "finish", address: LANDED });
    expect(r.body).toMatchObject({ state: "ok", pending: false, readAt: T0 });
    expect(r.body.books.map((b) => b.finished)).toEqual([false, true, false]);
    // The book standing in to be tried, last.
    expect(r.body.books.at(-1)).toMatchObject({ title: "Dune", guest: true });
    const kept = [...w.files.values()].map((x) => x.body).join("");
    for (const secret of ["COOKIE", "PRIVATE NAME", "PRIVATE KEY", device.refreshToken, "MADEUPcode123"]) {
      expect(kept).not.toContain(secret);
      expect(w.logs.join()).not.toContain(secret);
    }
    expect(w.files.has(vaultPath("audible-pending"))).toBe(false);
  });
  it("needs a sign-in started here, in time, and says when Amazon refuses", async () => {
    const w = world({ register: () => Response.json({}, { status: 400 }) });
    expect(await w.post({ action: "finish", address: LANDED })).toMatchObject({ status: 409, body: { error: "expired" } });
    await w.post({ action: "start" });
    expect(await w.post({ action: "finish", address: "https://www.amazon.com/" })).toMatchObject({ status: 400, body: { error: "wrong-address" } });
    expect(await w.post({ action: "finish", address: LANDED }, T0 + PENDING_MS)).toMatchObject({ status: 409 });
    expect(await w.post({ action: "finish", address: LANDED })).toMatchObject({ status: 422, body: { error: "refused" } });
    expect(await w.vault.read("audible")).toBeNull();
  });
  it("answers nobody without a passkey session", async () => {
    const w = world();
    expect((await libraryGet(new Request("https://desk.test/api/haven-library"), w.deps())).status).toBe(401);
    expect((await libraryPost(new Request("https://desk.test/api/haven-library", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"action":"start"}' }), w.deps())).status).toBe(401);
    expect(w.calls).toEqual([]);
  });
  it("takes only its own device off the account", async () => {
    const w = world();
    await w.post({ action: "start" });
    await w.post({ action: "finish", address: LANDED });
    expect((await w.post({ action: "disconnect" })).body).toMatchObject({ state: "none", books: [], removed: true });
    expect(w.calls.at(-1)).toMatchObject({ url: "https://api.amazon.com/auth/deregister", body: '{"deregister_all_existing_accounts":false}' });
    expect(await w.vault.read("audible")).toBeNull();
  });
});

describe("the daily read", () => {
  it("reads every page once", async () => {
    const w = world({ library: (p) => Response.json({ items: p === 1 ? Array.from({ length: 200 }, (_, i) => title(i)) : [title(500)] }) });
    expect(await readLibrary(w.f, device)).toHaveLength(201);
    expect(w.calls).toHaveLength(2);
  });
  it("waits a day, an hour after a failure, and for him after a refusal, keeping the books", async () => {
    let status = 200;
    const w = world({ library: () => (status === 200 ? Response.json({ items: [title(1)] }) : new Response("", { status })) });
    const beat = (now: number) => runLibrary({ blob: w.blob, vault: w.vault, fetch: w.f, now });
    expect(await beat(T0)).toBe("idle");
    await w.post({ action: "start" });
    await w.post({ action: "finish", address: LANDED });
    expect(await beat(T0 + EVERY_MS - 1)).toBe("idle");
    status = 500;
    let at = T0 + EVERY_MS;
    expect(await beat(at)).toBe("failing");
    expect(await beat(at + RETRY_MS - 1)).toBe("idle");
    status = 401;
    at += RETRY_MS;
    expect(await beat(at)).toBe("refused");
    expect(await beat(at + 10 * EVERY_MS)).toBe("idle");
    const cookie = await signedInCookie(DESK_KEY, at, w.store);
    const view = (await (await libraryGet(new Request("https://desk.test/api/haven-library", { headers: { cookie } }), w.deps(at))).json()) as LibraryView;
    expect(view).toMatchObject({ state: "refused", readAt: T0 });
    expect(view.books.filter((b) => !b.guest)).toHaveLength(1);
  });
  it("doesn't read again within ten minutes of the last", async () => {
    const w = world();
    await w.post({ action: "start" });
    await w.post({ action: "finish", address: LANDED });
    const before = w.calls.length;
    await w.post({ action: "refresh" }, T0 + REFRESH_MS - 1);
    expect(w.calls).toHaveLength(before);
    await w.post({ action: "refresh" }, T0 + REFRESH_MS);
    expect(w.calls).toHaveLength(before + 1);
  });
});

const ORDER = (items: string) => `Thank you for your order!\n# Your Order #1 Placed on May 1, 2026\nBilling Info A. Person 1 Any Street\nCredit Card Number | xxxx-0000\n| Items | Qty | Price |\n${items}\n| Subtotal | $31.00 |`;

describe("GraphicAudio", () => {
  it("knows its order mail by the exact sender and subject", () => {
    expect(isGraphicOrder("GraphicAudio Sales <sales@graphicaudio.net>", "GraphicAudio: New Order # 1000000001")).toBe(true);
    expect(isGraphicOrder('"sales@graphicaudio.net" <a@evil.example>', "GraphicAudio: New Order # 1000000001")).toBe(false);
    expect(isGraphicOrder("sales@graphicaudio.net", "GraphicAudio: 50% off")).toBe(false);
  });
  it("takes the volumes and nothing else", () => {
    const got = readOrder(T0, ORDER("| A Saga 5: The Long Night 3 of 3 SKU: SAGA0503 *Digital Formats* Listen with the app | 1 | $15.50 |\n| Side Tale 2.5: Small Hours SKU: SAGA0205 | 1 | $9.99 |\n| Alone (1 of 2) SKU: ALONE01 | 1 | $9.99 |"));
    expect(got).toEqual([
      { sku: "SAGA0503", title: "The Long Night", series: { name: "A Saga", at: "5" }, part: { n: 3, of: 3 }, at: T0 },
      { sku: "SAGA0205", title: "Small Hours", series: { name: "Side Tale", at: "2.5" }, part: null, at: T0 },
      { sku: "ALONE01", title: "Alone", series: null, part: { n: 1, of: 2 }, at: T0 },
    ]);
    expect(JSON.stringify(got)).not.toMatch(/Street|xxxx|\$/);
    expect(readOrder(T0, "Nothing here")).toEqual([]);
    // The mail's own page has the name on a line of its own.
    expect(readOrder(T0, "Items\nQty\nPrice\nA Saga 5: The Long Night 1 of 3\nSKU: SAGA0501\nDigital Formats\n1\n$15.50")).toMatchObject([{ sku: "SAGA0501", title: "The Long Night", part: { n: 1, of: 3 } }]);
  });
  it("opens a set into its volumes, beside what else was bought", () => {
    const got = readOrder(T0, ORDER("| A Saga: Era 1 (Download Set) SKU: SAGAERA1-SET | 1 | $110.27 |\n| *1: Dawn (1 of 2)* |\n| 1 x A Saga 1: Dawn 1 of 2 $0.00 |\n| *1: Dawn (2 of 2)* |\n| 1 x A Saga 1: Dawn 2 of 2 $0.00 |\n| *Format* MP3 Zip |\n| A Saga: Small Hours SKU: SAGA0205 | 1 | $9.99 |"));
    expect(got.map((v) => [v.sku, v.series?.name, v.series?.at, v.title, v.part?.n])).toEqual([
      ["SAGAERA1-SET.1", "A Saga", "1", "Dawn", 1],
      ["SAGAERA1-SET.2", "A Saga", "1", "Dawn", 2],
      ["SAGA0205", "A Saga", null, "Small Hours", undefined],
    ]);
  });
  it("shows a volume bought twice once, and keeps what a seed says of it", async () => {
    const w = world();
    const shelf = graphicShelf(w.blob);
    const [a] = readOrder(T0, ORDER("| A Saga 5: The Long Night 3 of 3 SKU: SAGA0503 | 1 | $15.50 |"));
    await shelf.add([a!], true);
    await shelf.add([{ ...a!, sku: "OTHER", at: T0 + 5 }]);
    expect(await shelf.needsBackfill()).toBe(false);
    expect(await shelf.books()).toMatchObject([{ id: "SAGA0503", source: "graphic", percent: null, left: null, cover: null, finished: false }]);
    const put = (key: string, volumes: unknown) => libraryPut(new Request("https://desk.test/api/haven-library", { method: "PUT", headers: { "Content-Type": "application/json", "x-ceo-room-key": key }, body: JSON.stringify({ volumes }) }), w.deps());
    const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString("base64");
    expect((await put("wrong", [])).status).toBe(401);
    expect(await (await put(FEED, [{ title: "The Long Night", part: 3, left: 6, cover: jpg }, { title: "Script", cover: Buffer.from("<svg>").toString("base64") }])).json()).toEqual({ ok: true, volumes: 1, covers: 1, jackets: { tried: 0, found: 0 }, audible: { state: "none", readAt: null, triedAt: null, books: 0, finished: 0, covers: 0 }, graphic: { books: 1, finished: 1, covers: 1 } });
    const key = keyOf("The Long Night", 3);
    expect(await shelf.books()).toMatchObject([{ percent: 100, left: 6, finished: true, cover: `/api/haven-library?cover=${key}` }]);
    const cookie = await signedInCookie(DESK_KEY, T0, w.store);
    const get = (q: string, headers: Record<string, string> = { cookie }) => libraryGet(new Request(`https://desk.test/api/haven-library${q}`, { headers }), w.deps());
    expect((await get(`?cover=${key}`)).headers.get("content-type")).toBe("image/jpeg");
    expect((await get("?cover=..%2Flibrary")).status).toBe(404);
    expect((await get(`?cover=${key}`, {})).status).toBe(401);
    expect(((await (await get("")).json()) as LibraryView).books.filter((b) => !b.guest)).toHaveLength(1);
    expect(w.logs.join()).not.toContain("Long Night");
  });
});
