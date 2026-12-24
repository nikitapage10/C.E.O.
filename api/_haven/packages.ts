/**
 * The package shelf (#1353): the building's parcel mail and Nikita's parcel account, kept as what is waiting for him.
 *
 *   GET  /api/haven-packages   passkey session: { packages, account, mailAt }
 *   POST /api/haven-packages   passkey session:
 *          { action: "picked", ids }          he has them: cleared at once
 *          { action: "undo", ids }            put back (while the code is kept, a day)
 *          { action: "opened", ids }          the code is up at the kiosk: asked once, 20 minutes on, if nothing says so
 *          { action: "vacation", on }         his word that vacation mode is on, for when the account can't say
 *          { action: "signin", login, password }  the parcel account, tried first and kept only if it works
 *          { action: "signout" }              forgets it
 *
 * The mail comes from the Gmail minute (api/_email/tick.ts), which hands each parcel notice to `mailShelf().add` and,
 * once it has read everything up to now, calls `checked`. The account is read twice a day while something waits (Nikita,
 * 2026-12-23), and once more when it would settle a question (`runShelf`, on the Haven's five-minute timer in
 * azure/src/index.ts).
 *
 * Codes are private: the shelf is sealed in the private store (haven/packages.json) under GMAIL_TOKEN_KEY, sent only to
 * a passkey session, and never put in a log, a ping, a status or Skippy's answers.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import { pickBlob, type BlobBackend } from "../_blob.js";
import { isQuiet, type PingText } from "../_desk/pings.js";
import { BlobTodoStore, type TodoStore } from "../_today/store.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { seal, sealKey, unseal } from "../_email/seal.js";
import { HomeVault, homeKey } from "./devices/vault.js";
import { updateJson, readJson } from "./json.js";
import { syncTodo } from "./packageTodo.js";
import {
  addMail,
  addShip,
  ASK_BEFORE_MS,
  byFee,
  clearQuiet,
  emptyShelf,
  fillHistory,
  HISTORY_MS,
  feeAt,
  holdFees,
  HOUR,
  isHeld,
  MINUTE,
  OPENED_ASK_MS,
  prune,
  foundOf,
  homeDay,
  HOME_ZONE,
  nameInside,
  nextReminder,
  onWay,
  pruneTrips,
  REMINDER_LATE_MS,
  settleAccount,
  spotText,
  VACATION_MAX_MS,
  vacationOn,
  waiting,
  type Package,
  type ParcelMail,
  type Shelf,
  type ShipMail,
} from "./packageShape.js";
import { AccountRefused, readAccount, signIn, type Fetch, type StoredAccount } from "./parcelAccount.js";

export const SHELF_PATH = "haven/packages.json";
/** The account is read this often while something waits: twice a day, a beat early so it never drifts. */
export const ACCOUNT_EVERY_MS = 12 * HOUR - 5 * MINUTE;
const BODY_MAX = 4 * 1024;
export const PACKAGE_ID = /^[0-9a-f]{12}$/;
const newId = () => randomBytes(6).toString("hex");

/* ── the store ── */

/** The shelf, sealed as one file; every change is a read, a change and a write that loses no race (./json.ts). */
export class ShelfStore {
  constructor(
    private readonly blob: BlobBackend,
    private readonly key: Buffer,
  ) {}

  private open(sealed: unknown): Shelf {
    const got = sealed ? (unseal(this.key, sealed) as Partial<Shelf> | null) : null;
    return got?.v === 1 && Array.isArray(got.packages) ? { ...emptyShelf(), ...got } : emptyShelf();
  }

  async read(): Promise<Shelf> {
    return this.open(await readJson<unknown>(this.blob, SHELF_PATH, null));
  }

  /** `change` returns the next shelf, or null to write nothing. The answer is the shelf as it then stands. */
  async update(change: (cur: Shelf) => Shelf | null): Promise<Shelf> {
    return updateJson<unknown, Shelf>(this.blob, SHELF_PATH, null, (raw) => {
      const cur = this.open(raw);
      const next = change(cur);
      return { next: next ? seal(this.key, next) : null, result: next ?? cur };
    });
  }

  async clear(): Promise<void> {
    await this.blob.del(SHELF_PATH);
  }
}

type Env = Record<string, string | undefined>;

export function shelfFromEnv(env: Env = process.env): ShelfStore | null {
  const blob = pickBlob(env);
  const key = sealKey(env.GMAIL_TOKEN_KEY, "packages");
  return blob && key ? new ShelfStore(blob, key) : null;
}

const todosFromEnv = (env: Env): TodoStore | null => {
  const blob = pickBlob(env);
  return blob ? new BlobTodoStore(blob) : null;
};

const vaultFromEnv = (env: Env): HomeVault | null => {
  const blob = pickBlob(env);
  const key = homeKey(env.HOME_TOKEN_KEY, "seal");
  return blob && key ? new HomeVault(blob, key) : null;
};

/* ── the words of the pings: counts only, safe on a lock screen ── */

const PAGE = "/haven/packages";
const byWhen = new Intl.DateTimeFormat("en-US", { timeZone: HOME_ZONE, weekday: "short", hour: "numeric", minute: "2-digit" });
/** "Thu 10:47 AM MT, then $5 a day": when the first of them stops being free, and the price when the mail gave it. */
function until(ps: readonly Package[]): string {
  const first = [...ps].sort(byFee)[0]!;
  return `${byWhen.format(feeAt(first)).replace(",", "")} MT${first.rate ? `, then $${first.rate} a day` : ""}`;
}
export const arrivedPing = (ps: readonly Package[], now = 0): PingText => ({ title: "The Haven", body: ps.every((p) => isHeld(p, now)) ? `${ps.length === 1 ? "A package is" : `${ps.length} packages are`} waiting. No daily fee while vacation mode is on` : `${ps.length === 1 ? "A package is waiting. Free" : `${ps.length} packages are waiting. The first is free`} until ${until(ps)}`, url: PAGE });
/** Asks, unless the account just said it is still there. */
export function endingPing(ps: readonly Package[], sure: boolean): PingText {
  const one = ps.length === 1;
  const body = sure ? `${one ? "A package is" : `${ps.length} packages are`} still waiting. Free until ${until(ps)}` : `Did you get your ${one ? "package" : `${ps.length} packages`}? Free until ${until(ps)}`;
  return { title: "The Haven", body, url: PAGE, ask: ps.map((p) => p.id) };
}
export const gotItPing = (ps: readonly Package[]): PingText => ({ title: "The Haven", body: ps.length === 1 ? "Did you get your package?" : `Did you get your ${ps.length} packages?`, url: PAGE, ask: ps.map((p) => p.id) });
export const feePing = (n: number): PingText => ({ title: "The Haven", body: n === 1 ? "A package is now charging storage" : `${n} packages are now charging storage`, url: PAGE });

/** When the question before the fee goes out: three hours before, moved ahead of the quiet hours. */
export function askAt(p: Pick<Package, "deliveredAt" | "freeDays" | "hold">): number {
  let at = feeAt(p) - ASK_BEFORE_MS;
  for (let i = 0; i < 48 && isQuiet(at); i++) at -= 15 * MINUTE;
  return at;
}

/* ── the mail side, for the Gmail minute ── */

export interface MailShelf {
  /** Whether the past month's parcel mail still has to be read once. */
  needsBackfill(): Promise<boolean>;
  add(mail: ParcelMail, quiet?: boolean): Promise<void>;
  /** The past month's parcel mail, all of it up to now, oldest first. In one write, so old packages never show as waiting. */
  backfill(mails: readonly { mail: ParcelMail; quiet: boolean }[], now: number): Promise<void>;
  /** Everything in the mailbox up to now has been read: missing reminders count, new arrivals ping. */
  checked(now: number): Promise<void>;
  /** Whether the shops' recent shipping mail still has to be read once. */
  needsShips(): Promise<boolean>;
  /** What the shops say is on its way or has come. `first` marks that one read done. */
  ship(mails: readonly ShipMail[], now: number, first?: boolean): Promise<void>;
  /** Some of Gmail's history was lost: the month is read again. */
  gap(): Promise<void>;
}

export function mailShelf(store: ShelfStore, ping: (text: PingText) => Promise<number>): MailShelf {
  return {
    needsBackfill: async () => {
      const s = await store.read();
      return !s.backfilled || !s.history || !s.rates;
    },
    backfill: async (mails, now) => {
      await store.update((s) => {
        const packages = mails.reduce((ps, { mail, quiet }) => addMail(ps, mail, newId(), quiet), s.packages);
        return { ...s, packages: prune(clearQuiet(packages, now), now), backfilled: true, history: true, rates: true };
      });
    },
    add: async (mail, quiet = false) => {
      await store.update((s) => ({ ...s, packages: nameInside(addMail(s.packages, mail, newId(), quiet), s.trips ?? []) }));
    },
    needsShips: async () => !(await store.read()).shipped,
    ship: async (mails, now, first = false) => {
      await store.update((s) => {
        const trips = [...mails].sort((a, b) => a.at - b.at).reduce(addShip, s.trips ?? []);
        return { ...s, packages: nameInside(s.packages, trips), trips: pruneTrips(trips, now), ...(first && { shipped: true }) };
      });
    },
    gap: async () => {
      await store.update((s) => (s.backfilled || s.shipped ? { ...s, backfilled: false, shipped: false } : null));
    },
    checked: async (now) => {
      let fresh: Package[] = [];
      await store.update((s) => {
        const packages = prune(clearQuiet(holdFees(s, now).packages, now), now);
        const due = isQuiet(now) ? [] : packages.filter((p) => !p.cleared && !p.pinged);
        fresh = due;
        const next: Shelf = { ...s, mailAt: now, packages: packages.map((p) => (due.includes(p) ? { ...p, pinged: true } : p)) };
        // Nothing waiting and nothing changed: the minute writes nothing.
        const same = JSON.stringify(next.packages) === JSON.stringify(s.packages);
        return same && (!waiting(s).length || now - (s.mailAt ?? 0) < 5 * MINUTE) ? null : next;
      });
      if (fresh.length) await ping(arrivedPing(fresh, now)).catch(() => 0);
    },
  };
}

/** The live mail side, or null when the store isn't set up here. */
export function liveMailShelf(ping: (text: PingText) => Promise<number>, env: Env = process.env): MailShelf | null {
  const store = shelfFromEnv(env);
  return store ? mailShelf(store, ping) : null;
}

/* ── the five-minute beat: the account, then the questions ── */

export interface ShelfDeps {
  store: ShelfStore;
  vault: HomeVault | null;
  fetch: Fetch;
  ping: (text: PingText) => Promise<number>;
  now: number;
}

/** Reads the account and settles the shelf with it. */
export async function checkAccount(deps: Pick<ShelfDeps, "store" | "vault" | "fetch" | "now">): Promise<Shelf> {
  const got = deps.vault ? await readAccount(deps.fetch, deps.vault, deps.now) : { state: "none" as const };
  return deps.store.update((s) => {
    // No login kept: a refusal stays on the page until he signs in again.
    if (got.state === "none") return s.account.state === "none" || s.account.state === "refused" ? null : { ...s, account: { state: "none", checkedAt: null, okAt: null } };
    if (got.state !== "ok") return { ...s, account: { ...s.account, state: got.state, checkedAt: deps.now } };
    const settled = settleAccount(s.packages, got.parcels, deps.now);
    // The mail is read first: only then is a parcel it doesn't have really one it never told of.
    const { vacation: had, ...rest } = s;
    // The account's word for vacation mode wins. Off, or unreadable, his own stands until it runs out.
    const kept = got.vacation === undefined ? had : (got.vacation ?? (had?.by === "hand" ? had : undefined));
    const vacation = kept && deps.now < kept.until ? kept : undefined;
    return holdFees({ ...rest, ...(vacation && { vacation }), vacationRead: got.vacation === undefined ? "failed" : "ok", account: { state: "ok", checkedAt: deps.now, okAt: deps.now, found: foundOf(got.parcels, deps.now) }, filled: Boolean(s.history), packages: s.history ? fillHistory(settled, got.parcels, deps.now, newId) : settled }, deps.now);
  });
}

export type ShelfRun = "idle" | "checked" | "failing" | "refused";

/** One beat: the account while anything waits, then the one question due (never in the quiet hours). */
export async function runShelf(deps: ShelfDeps): Promise<ShelfRun> {
  const { now } = deps;
  let shelf = await deps.store.read();
  // Nothing waiting: the account is left alone, but for the one read that says what it lists and fills in the history.
  const owed = shelf.account.state === "ok" && (!shelf.account.found || (Boolean(shelf.history) && !shelf.filled) || (!shelf.vacationRead && waiting(shelf).length > 0));
  if (!waiting(shelf).length && !owed) return "idle";
  const ending = (p: Package) => !p.cleared && !p.asked && p.hold?.by !== "hand" && now >= askAt(p) && now < feeAt(p);
  const opened = (p: Package) => !p.cleared && p.openedAt !== null && now >= p.openedAt + OPENED_ASK_MS;
  const charged = (p: Package) => !p.cleared && !p.feePinged && p.fee !== null && !isHeld(p, now);
  const quiet = isQuiet(now);
  const due = !quiet && shelf.packages.some((p) => ending(p) || opened(p) || charged(p));
  // A reminder that is late: collected, or just slow. The account knows, so it is asked once.
  const read = shelf.account.checkedAt ?? 0;
  const late = shelf.packages.some((p) => !p.cleared && now >= nextReminder(p) + REMINDER_LATE_MS && read < nextReminder(p) + REMINDER_LATE_MS);
  let run: ShelfRun = "idle";
  if (shelf.account.state !== "none" && shelf.account.state !== "refused" && (due || late || owed || now - read >= ACCOUNT_EVERY_MS)) {
    shelf = await checkAccount(deps);
    run = shelf.account.state === "ok" ? "checked" : shelf.account.state === "none" ? "idle" : shelf.account.state;
  }
  if (quiet) return run;

  // What goes out is written down first, so a second beat never sends it again.
  const out: { text: PingText | null } = { text: null };
  await deps.store.update((s) => {
    const sure = (p: Package) => p.seenAt === now;
    const end = s.packages.filter(ending);
    const open = s.packages.filter((p) => opened(p) && !ending(p));
    const fee = s.packages.filter(charged);
    if (!end.length && !open.length && !fee.length) return null;
    // Still in the locker by the account: he opened the code and walked away, so there is nothing to ask.
    const ask = open.filter((p) => !sure(p));
    out.text = end.length ? endingPing(end, end.every(sure)) : ask.length ? gotItPing(ask) : fee.length ? feePing(fee.length) : null;
    return { ...s, packages: s.packages.map((p) => ({ ...p, ...(end.includes(p) && { asked: true }), ...((open.includes(p) || end.includes(p)) && { openedAt: null }), ...(!end.length && !ask.length && fee.includes(p) && { feePinged: true }) })) };
  });
  if (out.text) await deps.ping(out.text).catch(() => 0);
  return run;
}

export async function runShelfTick(ping: (text: PingText) => Promise<number>, env: Env = process.env): Promise<ShelfRun> {
  const store = shelfFromEnv(env);
  if (!store) return "idle";
  const run = await runShelf({ store, vault: vaultFromEnv(env), fetch: (u, i) => fetch(u, i), ping, now: Date.now() });
  const todos = todosFromEnv(env);
  if (todos) await syncTodo(store, todos, Date.now());
  return run;
}

/* ── Skippy: counts, places and time left, never a code ── */

const KNOWN = /^(amazon|usps|ups|fedex|dhl|ontrac|lasership|doordash|walmart|target)\b/i;
const mt = (at: number) => new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit" }).format(at);

/** What is on its way, as counts and days: what is in it stays on the page. */
function comingText(shelf: Shelf, now: number): string[] {
  const trips = onWay(shelf, now).filter((t) => t.stage !== "delivered");
  if (!trips.length) return [];
  const today = homeDay(now);
  const due = trips.filter((t) => t.due === today).length;
  const dated = [...new Set(trips.map((t) => t.due).filter((d): d is string => d !== null && d > today))].sort();
  return [`On the way by the shops' own emails: ${trips.length}, ${due} of them due today${dated.length ? `; the next day after that is ${dated[0]}` : ""}.`];
}

export function shelfText(shelf: Shelf, now: number): string {
  const open = waiting(shelf).sort(byFee);
  const coming = comingText(shelf, now);
  if (!open.length) return ["No packages are waiting.", ...coming].join("\n");
  const lines = open.map((p) => {
    const left = feeAt(p) - now;
    const carrier = KNOWN.exec(p.carrier)?.[0];
    return `- ${p.kiosk ? `Kiosk ${p.kiosk}, ` : ""}${spotText(p.spot).toLowerCase()}${carrier ? `, ${carrier}` : ""}, delivered ${mt(p.deliveredAt)}; ${isHeld(p, now) ? "no daily fee, the lockers' vacation mode is on" : left > 0 ? `free until ${mt(feeAt(p))}` : "past its free pickup"}`;
  });
  const sure = shelf.account.state === "ok" && shelf.account.okAt !== null && now - shelf.account.okAt < HOUR;
  return [`${open.length} package${open.length === 1 ? "" : "s"} on the shelf${sure ? ", checked with the parcel account" : " (not confirmed: he may have picked them up already)"}:`, ...lines, "The pickup codes are on the Haven's Packages page; never read them out.", ...coming].join("\n");
}

export async function markPicked(store: ShelfStore, ids: readonly string[] | "all", now: number): Promise<number> {
  let n = 0;
  await store.update((s) => {
    const hit = (p: Package) => !p.cleared && (ids === "all" || ids.includes(p.id));
    n = s.packages.filter(hit).length;
    return n ? { ...s, packages: s.packages.map((p) => (hit(p) ? { ...p, cleared: { how: "tap", at: now } } : p)) } : null;
  });
  return n;
}

/* ── the endpoint ── */

export interface PackagesDeps {
  desk: DeskDeps;
  store: ShelfStore | null;
  vault: HomeVault | null;
  /** Today's to-dos, brought in step as soon as he marks one here; the five-minute beat does it otherwise. */
  todos?: TodoStore | null;
  fetch: Fetch;
  log: (line: string) => void;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
}

/** What the page gets: the waiting ones with their codes, thirty days of the ones he has, and what is on its way. */
export function viewOf(s: Shelf, now: number) {
  const packages = s.packages
    .filter((p) => !p.cleared || now - p.cleared.at < HISTORY_MS)
    .map((p) => ({ id: p.id, kiosk: p.kiosk, spot: p.spot, code: p.cleared ? null : p.code, undo: Boolean(p.cleared && p.code), carrier: p.carrier, deliveredAt: p.deliveredAt, freeDays: p.freeDays, fee: p.fee, ...(p.rate && !p.cleared && { rate: p.rate }), ...(p.hold && !p.cleared && { hold: p.hold }), cleared: p.cleared, seenAt: p.seenAt, ...(p.inside && { inside: p.inside }) }));
  return { packages, onWay: onWay(s, now), account: s.account, ready: s.backfilled, vacation: s.vacation && now < s.vacation.until ? s.vacation : null, vacationRead: s.vacationRead ?? null };
}
export type ShelfView = ReturnType<typeof viewOf>;

export async function packagesGet(request: Request, deps: PackagesDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!deps.store) return withCookie(json({ error: "not-set-up" }, 503), signed);
  const shelf = await deps.store.read().catch(() => null);
  return withCookie(shelf ? json(viewOf(shelf, deps.desk.now)) : json({ error: "store" }, 503), signed);
}

export async function packagesPost(request: Request, deps: PackagesDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const reply = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  const { store, vault } = deps;
  const { now } = deps.desk;
  if (!store) return reply({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  let body: Record<string, unknown> | null = null;
  try {
    const got: unknown = raw.length <= BODY_MAX ? JSON.parse(raw) : null;
    if (got && typeof got === "object" && !Array.isArray(got)) body = got as Record<string, unknown>;
  } catch {
    body = null;
  }
  if (!body) return reply({ error: "bad-request" }, 400);

  if (body.action === "signin") {
    const login = typeof body.login === "string" ? body.login.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!login || !password || login.length > 200 || password.length > 200) return reply({ error: "bad-request" }, 400);
    if (!vault) return reply({ error: "not-set-up" }, 503);
    let token: string;
    try {
      token = await signIn(deps.fetch, login, password);
    } catch (e) {
      const refused = e instanceof AccountRefused;
      deps.log(`haven packages: account sign-in ${refused ? "refused" : "failed"}`);
      return reply({ error: refused ? "refused" : "unreachable" }, refused ? 422 : 502);
    }
    await vault.write("parcel-account", { login, password, token } satisfies StoredAccount);
    const shelf = await checkAccount({ store, vault, fetch: deps.fetch, now });
    deps.log(`haven packages: account connected, first read ${shelf.account.state}`);
    return reply(viewOf(shelf, now));
  }
  if (body.action === "signout") {
    await vault?.forget("parcel-account");
    const shelf = await store.update(({ vacationRead: _, ...s }) => ({ ...s, account: { state: "none", checkedAt: null, okAt: null } }));
    return reply(viewOf(shelf, now));
  }
  if (body.action === "vacation") {
    if (typeof body.on !== "boolean") return reply({ error: "bad-request" }, 400);
    const on = body.on;
    const shelf = await store.update((s) => {
      // What the account says itself is changed there, not here.
      if (s.vacation?.by === "account" && vacationOn(s.vacation, now)) return null;
      const { vacation: had, ...rest } = s;
      const planned = had?.by === "account" ? had : undefined;
      const vacation = on ? { by: "hand" as const, start: now, end: null, until: now + VACATION_MAX_MS } : planned;
      return holdFees({ ...rest, ...(vacation && { vacation }) }, now);
    });
    if (deps.todos) await syncTodo(store, deps.todos, now).catch(() => undefined);
    return reply(viewOf(shelf, now));
  }

  const ids = Array.isArray(body.ids) ? body.ids.filter((i): i is string => typeof i === "string" && PACKAGE_ID.test(i)).slice(0, 60) : [];
  if (!ids.length) return reply({ error: "bad-request" }, 400);
  if (body.action === "picked") {
    await markPicked(store, ids, now);
  } else if (body.action === "undo") {
    await store.update((s) => ({ ...s, packages: s.packages.map((p) => (ids.includes(p.id) && p.cleared && p.code ? { ...p, cleared: null, openedAt: null, lastMailAt: p.cleared.how === "quiet" ? Math.max(p.lastMailAt, now - HOUR) : p.lastMailAt } : p)) }));
  } else if (body.action === "opened") {
    await store.update((s) => (s.packages.some((p) => ids.includes(p.id) && !p.cleared && p.openedAt === null) ? { ...s, packages: s.packages.map((p) => (ids.includes(p.id) && !p.cleared ? { ...p, openedAt: p.openedAt ?? now } : p)) } : null));
  } else {
    return reply({ error: "bad-request" }, 400);
  }
  if (deps.todos && body.action !== "opened") await syncTodo(store, deps.todos, now).catch(() => undefined);
  return reply(viewOf(await store.read(), now));
}

function liveDeps(env: Env = process.env): PackagesDeps {
  return {
    desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() },
    store: shelfFromEnv(env),
    vault: vaultFromEnv(env),
    todos: todosFromEnv(env),
    fetch: (u, i) => fetch(u, i),
    log: (line) => console.log(line),
  };
}

export const packagesRoute = {
  GET: (request: Request) => packagesGet(request, liveDeps()),
  POST: (request: Request) => packagesPost(request, liveDeps()),
};
