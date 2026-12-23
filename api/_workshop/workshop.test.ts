import { randomBytes } from "node:crypto";
import { Duplex } from "node:stream";
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.js";
import type { PingText } from "../_desk/pings.js";
import { MemoryAuthStore } from "../_desk/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { HomeVault, homeKey, vaultPath } from "../_haven/devices/vault.js";
import { askPrinter, unpack } from "./line.js";
import { coverOk, lengthText, liveFrom, liveWith, printerFrom, readDevices, readJob, readLibrary, readPrints, readSpool, spoolLow, type BenchView } from "./shape.js";
import { BENCH_PATH, BenchStore, benchText, readAccount, runBench, tellOf, workshopGet, workshopPost } from "./workshop.js";

/** The Workshop's bench (#1366). Every name, serial and token here is made up. */

function fakeBlob() {
  const files = new Map<string, { body: Uint8Array; etag: string }>();
  let v = 0;
  const blob: BlobBackend = {
    kind: "azureblob",
    get: async (p) => { const f = files.get(p); return f ? { stream: new Response(f.body as Uint8Array<ArrayBuffer>).body!, etag: f.etag, contentType: "" } : null; },
    etag: async (p) => files.get(p)?.etag ?? null,
    put: async (p, body, o) => {
      const cur = files.get(p);
      if (o.ifMatch ? cur?.etag !== o.ifMatch : !o.allowOverwrite && cur) throw new BlobPreconditionError("changed");
      files.set(p, { body: new Uint8Array(await new Response(body as BodyInit).arrayBuffer()), etag: `e${++v}` });
      return { pathname: p };
    },
    del: async (p) => void files.delete(p),
  };
  return { blob, files, text: () => [...files.values()].map((f) => Buffer.from(f.body).toString("latin1")).join("\n") };
}

const T0 = Date.parse("2026-12-20T18:00:00Z"), MIN = 60_000;
const SERIAL = "00M00A000000001", TOKEN = "made-up-token", ACCESS = "12345678";
const COVER = "https://bbl-us-public.oss-us-west-1.aliyuncs.com/x/cover.png";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

/** A made-up account: change `now` between reads. */
function account() {
  const s = { state: "RUNNING", online: true, refuse: false, down: false, calls: [] as string[], report: null as unknown };
  const fetch = async (url: string, init?: RequestInit) => {
    const u = new URL(url), path = u.pathname;
    s.calls.push(`${init?.method} ${path}`);
    if (u.host !== "api.bambulab.com") return new Response(PNG);
    if (s.down) return new Response("nope", { status: 500 });
    if (path.endsWith("/sendemail/code")) return Response.json({});
    if (path.endsWith("/user/login")) return (JSON.parse(String(init?.body)) as { code: string }).code === "123456" ? Response.json({ accessToken: TOKEN, expiresIn: 7_776_000 }) : Response.json({ code: 2 }, { status: 400 });
    if (s.refuse || new Headers(init?.headers).get("authorization") !== `Bearer ${TOKEN}`) return new Response("{}", { status: 401 });
    if (path.endsWith("/preference")) return Response.json({ uid: 4242 });
    if (path.endsWith("/bind")) return Response.json({ devices: [{ dev_id: SERIAL, name: "Bench", online: s.online, print_status: s.state, dev_product_name: "P2S", dev_access_code: ACCESS }] });
    if (path.endsWith("/user/print")) return Response.json({ devices: [{ dev_id: SERIAL, task_name: "Wall hook.gcode.3mf", start_time: "2026-12-20T17:00:00Z", prediction: 7200, progress: 50 }] });
    if (path.endsWith("/my/tasks")) return Response.json({ hits: [{ id: 9, title: "Wall hook", status: s.state === "RUNNING" ? 4 : 2, startTime: "2026-12-20T17:00:00Z", endTime: "2026-12-20T19:00:00Z", weight: 31.4, costTime: 7200, cover: COVER, amsDetailMapping: [{ targetColor: "FF6A13FF", filamentType: "PLA" }] }, { id: 8, title: "Clip", status: 3, startTime: "2026-12-19T17:00:00Z", endTime: "2026-12-19T17:10:00Z", weight: 5 }] });
    if (path.endsWith("/filament/v2")) return Response.json({ hits: [{ id: 5, filamentVendor: "Bambu Lab", filamentType: "PLA", filamentName: "PLA Basic", color: "#FF6A13FF", netWeight: 120, totalNetWeight: 1000, inPrinter: true }] });
    return new Response("{}", { status: 404 });
  };
  return { s, fetch };
}

const REPORT = { print: { command: "push_status", gcode_state: "RUNNING", subtask_name: "Wall hook", mc_percent: 62, mc_remaining_time: 41, layer_num: 88, total_layer_num: 140, nozzle_temper: 219.6, bed_temper: 55.1, ams: { tray_now: "1", ams: [{ id: "0", tray: [{ id: "0" }, { id: "1", tray_type: "PLA", tray_color: "FF6A13FF", remain: 12, tray_uuid: "A1" }] }] }, vt_tray: { tray_type: "" } } };

async function world() {
  const f = fakeBlob(), key = homeKey(randomBytes(32).toString("base64url"), "seal")!;
  const store = new BenchStore(f.blob, key), vault = new HomeVault(f.blob, key), a = account(), auth = new MemoryAuthStore();
  const logs: string[] = [], later: Promise<unknown>[] = [], pings: PingText[] = [];
  const at = { now: T0 }, line = async () => a.s.report;
  const bench = () => ({ store, vault, fetch: a.fetch, line, now: at.now });
  const cookieAt = () => signedInCookie("a test desk key, not a real one", at.now, auth);
  const deps = () => ({ desk: { deskKey: "a test desk key, not a real one", store: auth, now: at.now }, store, vault, fetch: a.fetch, line, log: (l: string) => void logs.push(l), later: (p: Promise<unknown>) => void later.push(p) });
  const req = async (q: string, init: RequestInit = {}, signed = true) => new Request(`https://ceo.test/api/workshop${q}`, { ...init, headers: { "Content-Type": "application/json", Origin: "https://ceo.test", ...(signed && { cookie: await cookieAt() }) } });
  const post = async (body: unknown, signed = true) => workshopPost(await req("", { method: "POST", body: JSON.stringify(body) }, signed), deps());
  const get = async (q = "", signed = true) => workshopGet(await req(q, {}, signed), deps());
  const signIn = async () => { await post({ action: "code", email: "someone@example.com" }); return (await (await post({ action: "signin", code: "123 456" })).json()) as BenchView; };
  const tick = () => runBench(bench(), async (t) => pings.push(t));
  return { ...f, store, vault, a: a.s, at, bench, post, get, signIn, tick, logs, later, pings };
}

describe("reading what the account sends", () => {
  it("knows the printers by their product names", () => {
    expect(["P2S", "Bambu Lab A1 mini", "X1 Carbon", "BL-P001", "A1", "Prusa"].map((n) => printerFrom(n)?.id ?? null)).toEqual(["p2s", "a1mini", "x1c", "x1c", "a1", null]);
  });

  it("takes the printer's own report over the account's word", () => {
    const d = { serial: SERIAL, name: "Bench", product: "P2S", online: true, status: "RUNNING" };
    const first = liveFrom(d, { devices: [{ dev_id: SERIAL, task_name: "Wall hook", start_time: "2026-12-20T17:00:00Z", prediction: 7200, progress: 50 }] }, null, T0);
    expect(first).toMatchObject({ state: "printing", percent: 50, endsAt: T0 + 60 * MIN, layer: null });
    const deep = liveWith(first, REPORT, T0);
    expect(deep).toMatchObject({ percent: 62, layer: 88, layers: 140, nozzle: 220, bed: 55, endsAt: T0 + 41 * MIN, trays: [{ slot: "A2", type: "PLA", color: "#ff6a13", left: 12, now: true }] });
    // A new job drops the last one's layers; a printer switched off says nothing is under way.
    expect(liveFrom(d, { devices: [{ dev_id: SERIAL, task_name: "Other" }] }, deep, T0 + MIN)).toMatchObject({ title: "Other", layer: null, endsAt: null });
    expect(liveFrom({ ...d, online: false }, null, deep, T0 + MIN)).toMatchObject({ state: "offline", percent: null, nozzle: null });
    expect(liveFrom({ ...d, status: "SOMETHING_NEW" }, null, null, T0).state).toBe("on");
  });

  it("survives rubbish, and keeps markup and strange picture addresses out", () => {
    for (const junk of [null, 7, "x", [], { hits: 3 }, { hits: [null, 4, {}] }, { devices: [{}] }]) {
      expect(readPrints(junk)).toEqual([]);
      expect(readLibrary(junk)).toEqual([]);
      expect(readDevices(junk)).toEqual([]);
    }
    const [p] = readPrints({ hits: [{ id: "../9", title: "<img src=x>hook\n", startTime: "2026-12-20T17:00:00Z", cover: "https://evil.example/x.png", weight: -4 }] });
    expect(p).toMatchObject({ id: "9", title: "img src=x hook", cover: false, grams: null, result: "unknown" });
    expect([COVER, "https://public-cdn.bblmw.com/a.png", "http://bblmw.com/a", "https://bbl.evil.com/a", "https://evil.s3.amazonaws.com/a", "https://x@bblmw.com/a"].map(coverOk)).toEqual([true, true, false, false, false, false]);
  });

  it("checks what is typed", () => {
    expect(readJob({ title: " Hook ", link: "https://makerworld.com/x", grams: "31" })).toEqual({ title: "Hook", link: "https://makerworld.com/x", grams: 31 });
    expect([{ title: " " }, { link: "javascript:alert(1)" }, { stage: "sold" }, 4].map(readJob)).toEqual([null, null, null, null]);
    expect(readSpool({ type: "PETG", full: 1000, left: 4000, color: "0a0" })).toMatchObject({ left: 1000, color: "#8a8f98" });
    expect(readSpool({ type: "", full: 1000, left: 1 })).toBeNull();
    expect([spoolLow({ left: 120, full: 1000 }), spoolLow({ left: 60, full: 250 })]).toEqual([true, false]);
    expect([lengthText(41 * MIN), lengthText(125 * MIN), lengthText(120 * MIN)]).toEqual(["41 min", "2 h 5 min", "2 h"]);
  });
});

describe("the printer's line", () => {
  const frame = (head: number, body: Buffer) => Buffer.concat([Buffer.from(body.length < 128 ? [head, body.length] : [head, (body.length % 128) | 128, body.length >> 7]), body]);
  /** The other end: answers the sign-in and the subscribe, and sends the report in small pieces once asked. */
  function broker(refuse = false) {
    const asked: string[] = [];
    let buf: Buffer = Buffer.alloc(0);
    const sock: Duplex = new Duplex({
      read() {},
      write(chunk: Buffer, _e, cb) {
        const got = unpack(Buffer.concat([buf, chunk]));
        buf = got.rest;
        for (const p of got.packets) {
          asked.push(p.body.toString("latin1"));
          if (p.type === 1) sock.push(frame(0x20, Buffer.from([0, refuse ? 5 : 0])));
          if (p.type === 8) sock.push(frame(0x90, Buffer.from([0, 1, 0])));
          if (p.type === 3) {
            const topic = Buffer.from(`device/${SERIAL}/report`), say = (o: unknown) => frame(0x30, Buffer.concat([Buffer.from([0, topic.length]), topic, Buffer.from(JSON.stringify(o))]));
            const all = Buffer.concat([say({ print: { command: "push_status", mc_percent: 61 } }), say(REPORT)]);
            for (let i = 0; i < all.length; i += 50) sock.push(all.subarray(i, i + 50));
          }
        }
        cb();
      },
    });
    return { sock, asked };
  }
  const ask = { uid: "4242", token: TOKEN, serial: SERIAL };

  it("signs in, asks once, and waits for the full answer", async () => {
    const b = broker();
    expect(await askPrinter(ask, 500, () => b.sock)).toEqual(REPORT);
    expect(b.asked[0]).toContain("u_4242");
    // Read only: the one thing it ever sends the printer is "say everything".
    expect(b.asked.filter((a) => a.includes("/request"))).toEqual([expect.stringContaining('"command":"pushall"')]);
  });

  it("gives up quietly when turned away or left hanging", async () => {
    expect(await askPrinter(ask, 500, () => broker(true).sock)).toBeNull();
    expect(await askPrinter(ask, 30, () => new Duplex({ read() {}, write: (_c, _e, cb) => cb() }))).toBeNull();
    expect(() => unpack(Buffer.from([0x30, 0xff, 0xff, 0xff, 0xff, 0x7f]))).toThrow();
  });
});

describe("the bench", () => {
  it("answers only a passkey session", async () => {
    const w = await world();
    expect((await w.get("", false)).status).toBe(401);
    expect((await w.post({ action: "refresh" }, false)).status).toBe(401);
    expect((await w.get()).headers.get("cache-control")).toBe("private, no-store");
  });

  it("signs in with the emailed code, and shows, stores and logs nothing it shouldn't", async () => {
    const w = await world();
    w.a.report = REPORT;
    expect((await w.post({ action: "signin", code: "123456" })).status).toBe(422);
    await w.post({ action: "code", email: "someone@example.com" });
    expect((await w.post({ action: "code", email: "someone@example.com" })).status).toBe(429);
    const wrong = await w.post({ action: "signin", code: "999999" });
    expect([wrong.status, await wrong.json()]).toEqual([422, { error: "code" }]);
    const res = await w.post({ action: "signin", code: "123456" }), said = await res.text(), v = JSON.parse(said) as BenchView;
    expect(v).toMatchObject({ printer: "p2s", printerFrom: "account", account: { state: "ok" }, live: { state: "printing", layer: 88 } });
    expect(v.prints.map((p) => p.result)).toEqual(["running", "failed"]);
    expect(v.spools).toMatchObject([{ from: "account", left: 120, loaded: true }]);
    for (const secret of [TOKEN, SERIAL, ACCESS, "someone@example.com", COVER]) for (const where of [said, w.text(), w.logs.join()]) expect(where).not.toContain(secret);
    expect(w.files.has(vaultPath("bambu-pending"))).toBe(false);
    // Only sign-in posts; everything else is a read.
    expect(w.a.calls.filter((c) => c.startsWith("POST")).every((c) => /login|sendemail/.test(c))).toBe(true);
  });

  it("keeps the pace: once a minute while printing, lists every five, and one reader at a time", async () => {
    const w = await world();
    await w.signIn();
    w.a.calls.length = 0;
    w.at.now += 20_000;
    expect(((await (await w.get()).json()) as BenchView).reading).toBe(false);
    w.at.now += 45_000;
    expect(((await (await w.get()).json()) as BenchView).reading).toBe(true);
    await Promise.all([...w.later, readAccount(w.bench()), readAccount(w.bench())]);
    expect(w.a.calls.map((c) => c.split("/").pop())).toEqual(["bind", "print"]);
  });

  it("tells the phone once when a print ends or pauses, with no title", async () => {
    const w = await world();
    await w.signIn();
    w.a.state = "PAUSE";
    w.at.now += 5 * MIN;
    await w.tick();
    w.a.state = "FINISH";
    w.at.now += 5 * MIN;
    await w.tick();
    w.at.now += 5 * MIN;
    expect(await w.tick()).toBe("idle");
    expect(w.pings.map((p) => p.body)).toEqual(["The printer paused. It may need you", "Your print is done"]);
    expect(JSON.stringify(w.pings)).not.toContain("hook");
    expect(tellOf({ live: { ...emptyLive(), state: "idle" }, tell: null }, { ...emptyLive(), state: "finished" })).toBeNull();
  });

  it("keeps what it knew when the account fails, and signs out when it is refused", async () => {
    const w = await world();
    await w.signIn();
    w.a.down = true;
    w.at.now += 5 * MIN;
    expect(await w.tick()).toBe("failing");
    expect((await w.store.read()).live?.title).toBe("Wall hook");
    w.a.down = false;
    w.a.refuse = true;
    w.at.now += 5 * MIN;
    expect(await w.tick()).toBe("expired");
    expect(w.files.has(vaultPath("bambu-account"))).toBe(false);
    expect(await w.tick()).toBe("off");
  });

  it("keeps a print's picture after the first look", async () => {
    const w = await world();
    await w.signIn();
    expect((await w.get("?cover=9")).headers.get("content-type")).toBe("image/png");
    const n = w.a.calls.length;
    expect((await w.get("?cover=9")).status).toBe(200);
    expect(w.a.calls.length).toBe(n);
    expect((await w.get("?cover=../bench")).status).toBe(404);
  });

  it("keeps the to-print list and typed spools, without the account", async () => {
    const w = await world();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 1]).toString("base64");
    const v = (await (await w.post({ action: "job-add", job: { title: "Hook" }, picture: jpeg })).json()) as BenchView;
    const id = v.jobs[0]!.id;
    expect(v.jobs[0]).toMatchObject({ stage: "idea", picture: true });
    expect((await w.get(`?pic=${id}`)).headers.get("content-type")).toBe("image/jpeg");
    w.at.now += MIN;
    expect(((await (await w.post({ action: "job-edit", id, job: { stage: "sliced" } })).json()) as BenchView).jobs[0]).toMatchObject({ title: "Hook", stage: "sliced", movedAt: T0 + MIN });
    expect((await w.post({ action: "job-add", job: { title: "x" }, picture: Buffer.from("<svg>").toString("base64") })).status).toBe(400);
    const s = (await (await w.post({ action: "spool-add", spool: { type: "PETG", full: 1000, left: 90, color: "#112233" } })).json()) as BenchView;
    expect(s.spools[0]).toMatchObject({ from: "hand", left: 90 });
    expect(((await (await w.post({ action: "job-remove", id })).json()) as BenchView).jobs).toEqual([]);
    expect(w.files.has(BENCH_PATH)).toBe(true);
    expect(benchText(await w.store.read(), w.at.now)).toMatch(/isn't connected[\s\S]*PETG[\s\S]*low/);
  });
});

const emptyLive = () => ({ ...liveFrom({ serial: "x", name: "", product: "", online: true, status: "IDLE" }, null, null, 0) });
