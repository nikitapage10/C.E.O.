/**
 * The Workshop's bench (#1366): the printer, the filament, the things to print and the prints made, for /workshop.
 *
 *   GET  /api/workshop              passkey session: BenchView (./shape.ts). A read that has gone stale is started and
 *                                   the answer says `reading`, so the page asks again a few seconds on.
 *   GET  /api/workshop?cover=<id>   passkey session: a print's picture, kept here after the first look
 *   GET  /api/workshop?pic=<id>     passkey session: a job's own picture
 *   POST /api/workshop              passkey session, each answers the BenchView:
 *          { action: "code", email }              has Bambu Lab email a sign-in code
 *          { action: "signin", code }             trades it for a token, kept sealed; the first read follows
 *          { action: "signout" }                  forgets the token
 *          { action: "refresh" }                  reads now, unless it was just read
 *          { action: "printer", model }           which printer it is, until the account says
 *          { action: "job-add", job, picture? }   { action: "job-edit", id, job }   { action: "job-remove", id }
 *          { action: "job-picture", id, picture }
 *          { action: "spool-add", spool }         { action: "spool-edit", id, spool }  { action: "spool-remove", id }
 *
 * The account (./bambu.ts, ./line.ts) is only read. Pace: while the page is open and something prints, once a minute;
 * otherwise every ten; the printer's own full report and the lists, five minutes apart at least. With no page open, the
 * five-minute timer reads while something prints (to say when it is done) and every half hour when nothing does.
 *
 * The bench is sealed in the private store (workshop/bench.json) under HOME_TOKEN_KEY, pictures beside it. The printer's
 * serial and access code never leave the server; the access code isn't kept at all. Logs say states only.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import { pickBlob, type BlobBackend } from "../_blob.js";
import type { PingText } from "../_desk/pings.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { seal, unseal } from "../_email/seal.js";
import { HomeVault, homeKey } from "../_haven/devices/vault.js";
import { readJson, updateJson } from "../_haven/json.js";
import { waitUntil } from "../_waitUntil.js";
import { BambuRefused, BambuTwoStep, getLibrary, getPrinters, getPrints, getStatus, sendCode, signInWithCode, type BambuLogin, type Fetch } from "./bambu.js";
import { askPrinter, type LineAsk } from "./line.js";
import { coverOk, emptyBench, isBusy, JOBS_MAX, lengthText, liveFrom, liveWith, printerNamed, readDevices, readJob, readLibrary, readPrints, readSpool, ROW_ID, spoolLow, SPOOLS_MAX, viewOf, withRunning, type Bench, type Job, type Live, type Spool } from "./shape.js";

export const BENCH_PATH = "workshop/bench.json";
const coverPath = (id: string) => `workshop/cover/${id}`;
const picPath = (id: string) => `workshop/pic/${id}.jpg`;
const MINUTE = 60_000;
/** A read is due after this long: with a print on, with none, and for the lists and the printer's full report. */
export const BUSY_MS = MINUTE;
export const QUIET_MS = 10 * MINUTE;
export const LISTS_MS = 5 * MINUTE;
export const AWAY_MS = 30 * MINUTE - 30_000;
const PENDING_MS = 15 * MINUTE;
const PRINTS_KEEP = 200;
const PICTURE_MAX = 500 * 1024;
const COVER_MAX = 4 * 1024 * 1024;
const BODY_MAX = Math.ceil((PICTURE_MAX * 4) / 3) + 4096;
const EMAIL = /^[^\s@<>"]{1,64}@[^\s@<>"]{1,190}\.[^\s@<>".]{2,24}$/;

type Env = Record<string, string | undefined>;
/** What is kept for the account: its login, the printer it is about, and where each print's picture is. */
interface Kept extends BambuLogin {
  serial: string;
  covers: Record<string, string>;
}

export class BenchStore {
  constructor(
    readonly blob: BlobBackend,
    private readonly key: Buffer,
  ) {}
  private open(sealed: unknown): Bench {
    const got = sealed ? (unseal(this.key, sealed) as Partial<Bench> | null) : null;
    return got?.v === 1 ? { ...emptyBench(), ...got } : emptyBench();
  }
  async read(): Promise<Bench> {
    return this.open(await readJson<unknown>(this.blob, BENCH_PATH, null));
  }
  /** `change` returns the next bench, or null to write nothing. The answer is the bench as it then stands. */
  async update(change: (b: Bench) => Bench | null): Promise<Bench> {
    return updateJson<unknown, Bench>(this.blob, BENCH_PATH, null, (raw) => {
      const cur = this.open(raw), next = change(cur);
      return { next: next ? seal(this.key, next) : null, result: next ?? cur };
    });
  }
  async bytes(path: string): Promise<Uint8Array | null> {
    const got = await this.blob.get(path);
    return got ? new Uint8Array(await new Response(got.stream).arrayBuffer()) : null;
  }
}

export interface BenchDeps {
  store: BenchStore;
  vault: HomeVault;
  fetch: Fetch;
  line: (ask: LineAsk) => Promise<unknown>;
  now: number;
}

/* ── reading the account ── */

export const due = (b: Bench, now: number): boolean => (b.account.state === "ok" || b.account.state === "failing") && now - (b.account.checkedAt ?? 0) >= (b.live && isBusy(b.live.state) ? BUSY_MS : QUIET_MS) - 5_000;

/** Reads the account once, if nobody else just did. The bench as it then stands. */
export async function readAccount(deps: BenchDeps, least = BUSY_MS - 5_000): Promise<Bench> {
  const { store, vault, now } = deps;
  let mine = false;
  const before = await store.update((b) => {
    mine = b.account.state !== "none" && b.account.state !== "expired" && now - (b.account.checkedAt ?? 0) >= least;
    return mine ? { ...b, account: { ...b.account, checkedAt: now } } : null;
  });
  if (!mine) return before;
  const kept = await vault.read<Kept>("bambu-account").catch(() => null);
  if (!kept?.token) return store.update((b) => ({ ...b, account: { ...b.account, state: "none" } }));
  try {
    const [bound, status] = await Promise.all([getPrinters(deps.fetch, kept.token), getStatus(deps.fetch, kept.token).catch((e) => { if (e instanceof BambuRefused) throw e; return null; })]);
    const printers = readDevices(bound);
    // One printer (#989): the one it already knew, or the first that is on.
    const d = printers.find((p) => p.serial === kept.serial) ?? printers.find((p) => p.online) ?? printers[0];
    let live = d ? liveFrom(d, status, before.live, now) : null;
    const lists = now - (before.listsAt ?? 0) >= LISTS_MS - 5_000 || live?.state !== before.live?.state;
    const deep = d?.online && kept.uid && now - (before.live?.deepAt ?? 0) >= LISTS_MS - 5_000;
    const [tasks, shelf, report] = await Promise.all([
      lists ? getPrints(deps.fetch, kept.token).catch(() => null) : null,
      lists ? getLibrary(deps.fetch, kept.token).catch(() => null) : null,
      deep ? deps.line({ uid: kept.uid, token: kept.token, serial: d.serial }).catch(() => null) : null,
    ]);
    if (live && report) live = liveWith(live, report, now);
    const prints = tasks ? readPrints(tasks) : null;
    const covers = { ...kept.covers };
    for (const p of prints ?? []) if (p.coverUrl) covers[p.id] = p.coverUrl;
    if (d && (kept.serial !== d.serial || prints)) await vault.write("bambu-account", { ...kept, serial: d.serial, covers } satisfies Kept);
    return await store.update((b) => {
      if (b.account.state === "none") return null;
      // Newer prints over older ones: the account lists only its latest hundred.
      const fresh = prints?.map(({ coverUrl: _, ...p }) => p) ?? [];
      const all = [...fresh, ...b.prints.map((p) => (p.result === "running" ? { ...p, result: "unknown" as const } : p)).filter((p) => !fresh.some((f) => f.id === p.id))].sort((x, y) => y.startedAt - x.startedAt);
      return { ...b, live, tell: tellOf(b, live), prints: withRunning(all.slice(0, PRINTS_KEEP), live), library: shelf ? readLibrary(shelf) : b.library, listsAt: prints ? now : b.listsAt, account: { state: "ok", checkedAt: now, okAt: now } };
    });
  } catch (e) {
    const out = e instanceof BambuRefused;
    if (out) await vault.forget("bambu-account");
    return store.update((b) => (b.account.state === "none" ? null : { ...b, account: { ...b.account, state: out ? "expired" : "failing" } }));
  }
}

/* ── the pings: no title, safe on a lock screen ── */

const TELLS = { paused: "The printer paused. It may need you", finished: "Your print is done", failed: "Your print stopped early" } as const;
/** What a change of the printer's state is worth saying: a pause, or how a print it was seen making ended. */
export function tellOf(b: Pick<Bench, "live" | "tell">, after: Live | null): Bench["tell"] {
  const was = b.live?.state;
  if (!after || !was || was === after.state) return b.tell;
  if (after.state === "paused") return "paused";
  if (isBusy(was) && (after.state === "finished" || after.state === "failed")) return after.state;
  // Going again: a pause nobody heard about is over.
  return b.tell === "paused" ? null : b.tell;
}

export type TickResult = "off" | "idle" | "read" | "failing" | "expired";
/** The five-minute timer's turn: reads when it is due, then says what is worth saying, once. */
export async function runBench(deps: BenchDeps, ping: (t: PingText) => Promise<number>): Promise<TickResult> {
  let bench = await deps.store.read();
  if (bench.account.state !== "ok" && bench.account.state !== "failing") return "off";
  const read = Boolean(bench.live && isBusy(bench.live.state)) || deps.now - (bench.account.checkedAt ?? 0) >= AWAY_MS;
  if (read) bench = await readAccount(deps);
  if (bench.tell) {
    let tell: Bench["tell"] = null;
    await deps.store.update((b) => {
      tell = b.tell;
      return tell ? { ...b, tell: null } : null;
    });
    if (tell) await ping({ title: "The Workshop", body: TELLS[tell], url: "/workshop" }).catch(() => 0);
  }
  return bench.account.state === "expired" ? "expired" : bench.account.state === "failing" ? "failing" : read ? "read" : "idle";
}

/* ── for Skippy ── */

const mt = (at: number) => new Date(at).toLocaleString("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit" });
/** The bench in words. Titles came from outside, so they are quoted and said to be names only. */
export function benchText(b: Bench, now: number): string {
  const out: string[] = [];
  const L = b.live, printer = printerNamed(L?.model ?? b.printer)?.name ?? "printer";
  if (b.account.state === "none") out.push(`The Bambu Lab account isn't connected, so what the ${printer} is doing can't be read. He signs in on the Workshop page.`);
  else if (b.account.state === "expired") out.push("The Bambu Lab sign-in ran out. He signs in again on the Workshop page.");
  else if (L) {
    const old = now - L.at > 15 * MINUTE ? ` (as of ${mt(L.at)})` : "";
    if (isBusy(L.state)) out.push(`The ${printer} is ${L.state}${old}: "${L.title || "a print"}"${L.percent !== null ? `, ${Math.round(L.percent)}%` : ""}${L.layer !== null && L.layers ? `, layer ${L.layer} of ${L.layers}` : ""}${L.endsAt && L.endsAt > now ? `, done in about ${lengthText(L.endsAt - now)}, at ${mt(L.endsAt)}` : ""}.`);
    else out.push(`The ${printer} is ${L.state === "on" ? "on" : L.state}${old}${L.title ? `; last print "${L.title}"` : ""}.`);
  }
  const last = b.prints.filter((p) => p.result === "done" || p.result === "failed").slice(0, 5);
  if (last.length) out.push(`Latest prints: ${last.map((p) => `"${p.title}" (${p.result === "done" ? "finished" : "stopped early"}, ${mt(p.endedAt ?? p.startedAt)})`).join("; ")}.`);
  const spools = [...b.library, ...b.spools];
  if (spools.length) out.push(`Filament: ${spools.slice(0, 20).map((s) => `${s.name || s.type} ${s.color} about ${Math.round(s.left)} g${spoolLow(s) ? " (low)" : ""}`).join("; ")}.`);
  const jobs = b.jobs.filter((j) => j.stage !== "printed");
  out.push(jobs.length ? `To print: ${jobs.slice(0, 20).map((j) => `"${j.title}" (${j.stage})`).join("; ")}.` : "Nothing is on the to-print list.");
  return out.join("\n");
}

export async function addJob(store: BenchStore, title: string, now: number): Promise<string | null> {
  const job = readJob({ title });
  if (!job?.title) return null;
  let ok = false;
  await store.update((b) => {
    ok = b.jobs.length < JOBS_MAX;
    return ok ? { ...b, jobs: [newJob(job, now), ...b.jobs] } : null;
  });
  return ok ? job.title : null;
}

/* ── the endpoint ── */

const newJob = (j: Partial<Job>, now: number): Job => ({ title: "", stage: "idea", link: "", note: "", grams: null, ...j, id: `j${randomBytes(6).toString("hex")}`, picture: false, addedAt: now, movedAt: now });

export interface RouteDeps {
  desk: DeskDeps;
  store: BenchStore | null;
  vault: HomeVault | null;
  fetch: Fetch;
  line: (ask: LineAsk) => Promise<unknown>;
  log: (line: string) => void;
  /** Work that carries on after the answer. */
  later: (work: Promise<unknown>) => void;
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });

/** What kind of picture the bytes really are. */
export function pictureKind(b: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && Buffer.from(b.subarray(0, 4)).toString("latin1") === "RIFF" && Buffer.from(b.subarray(8, 12)).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

async function cover(id: string, deps: RouteDeps & { store: BenchStore; vault: HomeVault }): Promise<Uint8Array | null> {
  const have = await deps.store.bytes(coverPath(id)).catch(() => null);
  if (have) return have;
  const url = (await deps.vault.read<Kept>("bambu-account").catch(() => null))?.covers[id];
  if (!url || !coverOk(url)) return null;
  const res = await deps.fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000) }).catch(() => null);
  if (!res?.ok || Number(res.headers.get("content-length") ?? 0) > COVER_MAX) return null;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > COVER_MAX || !pictureKind(bytes)) return null;
  await deps.store.blob.put(coverPath(id), bytes, { contentType: "application/octet-stream", addRandomSuffix: false, allowOverwrite: true }).catch(() => undefined);
  return bytes;
}

export async function workshopGet(request: Request, deps: RouteDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const { store, vault } = deps, { now } = deps.desk;
  if (!store || !vault) return withCookie(json({ error: "not-set-up" }, 503), signed);
  const q = new URL(request.url).searchParams, print = q.get("cover"), pic = q.get("pic");
  if (print !== null || pic !== null) {
    const bytes = print !== null ? (/^[A-Za-z0-9_-]{1,40}$/.test(print) ? await cover(print, { ...deps, store, vault }) : null) : ROW_ID.test(pic!) ? await store.bytes(picPath(pic!)).catch(() => null) : null;
    const kind = bytes && pictureKind(bytes);
    if (!kind) return withCookie(json({ error: "not-found" }, 404), signed);
    return withCookie(new Response(bytes as Uint8Array<ArrayBuffer>, { headers: { "Content-Type": kind, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } }), signed);
  }
  const bench = await store.read().catch(() => null);
  if (!bench) return withCookie(json({ error: "store" }, 503), signed);
  const reading = due(bench, now);
  if (reading) deps.later(readAccount({ store, vault, fetch: deps.fetch, line: deps.line, now }).catch(() => undefined));
  return withCookie(json(viewOf(bench, reading)), signed);
}

const picture = (v: unknown): Uint8Array | null => {
  if (typeof v !== "string") return null;
  const b = new Uint8Array(Buffer.from(v.replace(/^data:image\/jpeg;base64,/, ""), "base64"));
  return b.length <= PICTURE_MAX && pictureKind(b) === "image/jpeg" ? b : null;
};

export async function workshopPost(request: Request, deps: RouteDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const reply = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  const { store, vault } = deps, { now } = deps.desk;
  if (!store || !vault) return reply({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  let body: Record<string, unknown> | null = null;
  try {
    const got: unknown = raw.length <= BODY_MAX ? JSON.parse(raw) : null;
    if (got && typeof got === "object" && !Array.isArray(got)) body = got as Record<string, unknown>;
  } catch {
    body = null;
  }
  const bad = () => reply({ error: "bad-request" }, 400);
  if (!body) return bad();
  const bench = { store, vault, fetch: deps.fetch, line: deps.line, now };
  const done = async (change?: (b: Bench) => Bench | null) => reply(viewOf(change ? await store.update(change) : await store.read()));
  const id = typeof body.id === "string" && ROW_ID.test(body.id) ? body.id : "";

  switch (body.action) {
    case "code": {
      const email = typeof body.email === "string" ? body.email.trim() : "";
      if (!EMAIL.test(email)) return bad();
      const last = await vault.read<{ at: number }>("bambu-pending").catch(() => null);
      if (last && now - last.at < 45_000) return reply({ error: "wait" }, 429);
      try {
        await sendCode(deps.fetch, email);
      } catch (e) {
        deps.log(`workshop: code ${e instanceof BambuRefused ? "refused" : "failed"}`);
        return reply({ error: e instanceof BambuRefused ? "email" : "unreachable" }, e instanceof BambuRefused ? 422 : 502);
      }
      await vault.write("bambu-pending", { email, at: now });
      return done();
    }
    case "signin": {
      const code = typeof body.code === "string" ? body.code.replace(/\s/g, "") : "";
      if (!/^\d{4,8}$/.test(code)) return bad();
      const wait = await vault.read<{ email: string; at: number }>("bambu-pending").catch(() => null);
      if (!wait || now - wait.at > PENDING_MS) return reply({ error: "late" }, 422);
      try {
        const login = await signInWithCode(deps.fetch, wait.email, code, now);
        await vault.write("bambu-account", { ...login, serial: "", covers: {} } satisfies Kept);
      } catch (e) {
        const why = e instanceof BambuTwoStep ? "two-step" : e instanceof BambuRefused ? "code" : "unreachable";
        deps.log(`workshop: sign-in ${why}`);
        return reply({ error: why }, why === "unreachable" ? 502 : 422);
      }
      await vault.forget("bambu-pending");
      await store.update((b) => ({ ...b, account: { state: "ok", checkedAt: null, okAt: null }, live: null, listsAt: null, tell: null }));
      const after = await readAccount(bench);
      deps.log(`workshop: account connected, first read ${after.account.state}`);
      return reply(viewOf(after));
    }
    case "signout":
      await vault.forget("bambu-account");
      return done((b) => ({ ...b, account: { state: "none", checkedAt: null, okAt: null }, live: null, library: [], listsAt: null, tell: null }));
    case "refresh":
      return reply(viewOf(await readAccount(bench, 20_000)));
    case "printer": {
      const m = printerNamed(typeof body.model === "string" ? body.model : null);
      return m ? done((b) => ({ ...b, printer: m.id })) : bad();
    }
    case "job-add": {
      const job = readJob(body.job);
      const pic = body.picture === undefined ? null : picture(body.picture);
      if (!job?.title || (body.picture !== undefined && !pic)) return bad();
      const made = newJob(job, now);
      if (pic) await store.blob.put(picPath(made.id), pic, { contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true });
      return done((b) => (b.jobs.length < JOBS_MAX ? { ...b, jobs: [{ ...made, picture: Boolean(pic) }, ...b.jobs] } : null));
    }
    case "job-edit": {
      const job = readJob(body.job);
      if (!id || !job) return bad();
      return done((b) => ({ ...b, jobs: b.jobs.map((j) => (j.id === id ? { ...j, ...job, movedAt: job.stage && job.stage !== j.stage ? now : j.movedAt } : j)) }));
    }
    case "job-picture": {
      const pic = picture(body.picture);
      if (!id || !pic || !(await store.read()).jobs.some((j) => j.id === id)) return bad();
      await store.blob.put(picPath(id), pic, { contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true });
      return done((b) => ({ ...b, jobs: b.jobs.map((j) => (j.id === id ? { ...j, picture: true, movedAt: now } : j)) }));
    }
    case "job-remove":
      if (!id) return bad();
      await store.blob.del(picPath(id)).catch(() => undefined);
      return done((b) => ({ ...b, jobs: b.jobs.filter((j) => j.id !== id) }));
    case "spool-add":
    case "spool-edit": {
      const s = readSpool(body.spool);
      if (!s || (body.action === "spool-edit" && !id)) return bad();
      if (body.action === "spool-edit") return done((b) => ({ ...b, spools: b.spools.map((x) => (x.id === id ? { ...x, ...s } : x)) }));
      const made: Spool = { ...s, id: `m${randomBytes(6).toString("hex")}`, from: "hand", loaded: false };
      return done((b) => (b.spools.length < SPOOLS_MAX ? { ...b, spools: [...b.spools, made] } : null));
    }
    case "spool-remove":
      return id ? done((b) => ({ ...b, spools: b.spools.filter((x) => x.id !== id) })) : bad();
    default:
      return bad();
  }
}

/* ── wired to the real things ── */

export function benchFromEnv(env: Env = process.env): BenchStore | null {
  const blob = pickBlob(env), key = homeKey(env.HOME_TOKEN_KEY, "seal");
  return blob && key ? new BenchStore(blob, key) : null;
}
const vaultFromEnv = (env: Env): HomeVault | null => {
  const blob = pickBlob(env), key = homeKey(env.HOME_TOKEN_KEY, "seal");
  return blob && key ? new HomeVault(blob, key) : null;
};
const net: Fetch = (u, i) => fetch(u, i);

export async function runBenchTick(ping: (t: PingText) => Promise<number>, env: Env = process.env): Promise<TickResult> {
  const store = benchFromEnv(env), vault = vaultFromEnv(env);
  return store && vault ? runBench({ store, vault, fetch: net, line: askPrinter, now: Date.now() }, ping) : "off";
}

const liveDeps = (env: Env = process.env): RouteDeps => ({
  desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() },
  store: benchFromEnv(env),
  vault: vaultFromEnv(env),
  fetch: net,
  line: askPrinter,
  log: (l) => console.log(l),
  later: waitUntil,
});
export const workshopRoute = {
  GET: (request: Request) => workshopGet(request, liveDeps()),
  POST: (request: Request) => workshopPost(request, liveDeps()),
};
