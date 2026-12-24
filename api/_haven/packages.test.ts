import { randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.js";
import type { PingText } from "../_desk/pings.js";
import { MemoryAuthStore } from "../_desk/store.js";
import { MemoryTodoStore } from "../_today/store.js";
import { signedInCookie } from "../_desk/testing.js";
import { sealKey } from "../_email/seal.js";
import { parcelOf } from "../_email/tick.js";
import { HomeVault, homeKey, vaultPath } from "./devices/vault.js";
import { isParcelMail, readParcelMail } from "./packageMail.js";
import { addMail, clearQuiet, fillHistory, DAY, feeAt, feeClock, holdFees, HOUR, MINUTE, prune, settleAccount, VACATION_MAX_MS, waiting, type Package, type ParcelMail } from "./packageShape.js";
import { arrivedPing, askAt, endingPing, feePing, mailShelf, markPicked, packagesGet, packagesPost, runShelf, SHELF_PATH, shelfText, ShelfStore, viewOf, type ShelfView } from "./packages.js";
import { syncTodo } from "./packageTodo.js";
import { readParcels, readVacation, PARCEL_HOST, type StoredAccount } from "./parcelAccount.js";

/** The package shelf (#1353). Every code, box and time here is made up. */

const CODE = "10203040";
/** The private store in memory, with the ETag rules the real one keeps. */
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

const SECRET = randomBytes(32).toString("base64url");
/** A Tuesday, 2 PM Mountain. */
const T0 = Date.parse("2026-11-10T21:00:00Z");

const words = (o: { spot?: string; code?: string; by?: string; lead?: string; kiosk?: string } = {}) =>
  `Hello\n${o.lead ?? "Avoid storage fees of $5.00 per day by picking up within 2 day(s)"}\nLOCATION:\n${o.kiosk ?? "Kiosk B - Kiosk B (Lounge)"}\n${o.spot ?? "Your parcel is stored in a box M. Box number: 12."}\nTap or scan your pickup code on the locker screen.\n${o.code ?? CODE}\nDELIVERED BY:\n${o.by ?? "Amazon Master"}\nQuestions? Contact us`;
const NEW = "You have a parcel pending";
const REMIND = "REMINDER - You have a parcel pending";

let n = 0;
const mail = (at: number, o: Partial<ParcelMail> = {}): ParcelMail => ({ id: `m${++n}`, at, reminder: false, kiosk: "B", spot: { kind: "box", box: "12", size: "M" }, code: CODE, carrier: "Amazon", freeDays: 2, fee: null, ...o });
const shelve = (...ms: ParcelMail[]): Package[] => ms.reduce<Package[]>((ps, m, i) => addMail(ps, m, String(i + 1).padStart(12, "0")), []);

describe("reading the parcel mail", () => {
  it("knows the two notices, and nothing else from that sender or dressed up as it", () => {
    const from = "Parcel Pending <no-reply@parcelpending.com>";
    expect(isParcelMail(from, NEW)).toBe(true);
    expect(isParcelMail(from, REMIND)).toBe(true);
    expect(isParcelMail(from, "Your credit card needs attention")).toBe(false);
    expect(isParcelMail('"no-reply@parcelpending.com" <x@evil.example>', NEW)).toBe(false);
    expect(isParcelMail("no-reply@parcelpending.com.evil.example", NEW)).toBe(false);
  });

  it("reads a box, the package room, the carrier and the free days", () => {
    expect(readParcelMail({ id: "a", at: T0, subject: NEW }, words())).toEqual({ id: "a", at: T0, reminder: false, kiosk: "B", spot: { kind: "box", box: "12", size: "M" }, code: CODE, carrier: "Amazon", freeDays: 2, fee: null, rate: 5 });
    const room = readParcelMail({ id: "b", at: T0, subject: NEW }, words({ spot: "Your parcel is stored in the package room.", by: "USPS Master", kiosk: "Kiosk A - Lobby", lead: "Avoid storage fees of $5.00 per day by picking up within 1 day(s)" }));
    expect(room).toMatchObject({ kiosk: "A", spot: { kind: "room" }, carrier: "USPS", freeDays: 1 });
  });

  it("reads a reminder's fee and its own wording of the free days", () => {
    const r = readParcelMail({ id: "c", at: T0, subject: REMIND }, words({ lead: "Avoid storage fees by picking up before 2 day(s) after the first delivery notification. You are being charged a $15.00 fee for storing this parcel today" }));
    expect(r).toMatchObject({ reminder: true, freeDays: 2, fee: 15 });
  });

  it("leaves out what it can't find instead of guessing", () => {
    const odd = readParcelMail({ id: "d", at: T0, subject: NEW }, "Your parcel has arrived. Order 99887766 is here.");
    expect(odd).toMatchObject({ kiosk: "", spot: null, code: null, carrier: "" });
    expect(readParcelMail({ id: "e", at: T0, subject: NEW }, words({ code: "1234567890" })).code).toBeNull();
  });

  it("comes from the raw message, and never past the private skip list", () => {
    const raw = { id: "abc123def456", internalDate: String(T0), payload: { headers: [{ name: "From", value: "PP <no-reply@parcelpending.com>" }, { name: "Subject", value: NEW }], mimeType: "text/html", body: { data: Buffer.from(`<div>${words().replace(/\n/g, "</div><div>")}</div>`).toString("base64url") } } };
    expect(parcelOf([], raw)).toMatchObject({ code: CODE, spot: { kind: "box", box: "12" } });
    expect(parcelOf(["lounge"], raw)).toBeNull();
  });
});

describe("what is still on the shelf", () => {
  it("keeps two packages that share a code apart", () => {
    const ps = shelve(mail(T0), mail(T0 + HOUR, { spot: { kind: "box", box: "13", size: "S" } }));
    expect(ps).toHaveLength(2);
    const after = addMail(ps, mail(T0 + DAY + MINUTE, { reminder: true }), "x");
    expect(after.map((p) => p.reminders)).toEqual([1, 0]);
  });

  it("shares reminders out when two went into the same room together", () => {
    const room = { spot: { kind: "room" as const } };
    let ps = shelve(mail(T0, room), mail(T0 + MINUTE, room));
    ps = addMail(ps, mail(T0 + DAY, { ...room, reminder: true }), "x");
    ps = addMail(ps, mail(T0 + DAY + 2 * MINUTE, { ...room, reminder: true }), "y");
    expect(ps.map((p) => p.reminders)).toEqual([1, 1]);
  });

  it("counts a mail once", () => {
    const m = mail(T0);
    expect(addMail(shelve(m), m, "x")).toHaveLength(1);
  });

  it("clears one whose reminder never came, 45 minutes after it was due", () => {
    const ps = shelve(mail(T0));
    expect(clearQuiet(ps, T0 + DAY + 44 * MINUTE)[0]!.cleared).toBeNull();
    expect(clearQuiet(ps, T0 + DAY + 46 * MINUTE)[0]!.cleared).toEqual({ how: "quiet", at: T0 + DAY + 45 * MINUTE });
    const reminded = addMail(ps, mail(T0 + DAY + 2 * MINUTE, { reminder: true }), "x");
    expect(clearQuiet(reminded, T0 + 2 * DAY)[0]!.cleared).toBeNull();
    expect(clearQuiet(reminded, T0 + 2 * DAY + HOUR)[0]!.cleared?.how).toBe("quiet");
  });

  it("brings one back when a reminder comes after all", () => {
    const tapped = shelve(mail(T0)).map((p) => ({ ...p, cleared: { how: "tap" as const, at: T0 + HOUR } }));
    expect(addMail(tapped, mail(T0 + DAY, { reminder: true }), "x")).toMatchObject([{ cleared: null, reminders: 1 }]);
    const collectedLater = tapped.map((p) => ({ ...p, cleared: { how: "account" as const, at: T0 + DAY + HOUR } }));
    expect(addMail(collectedLater, mail(T0 + DAY, { reminder: true }), "x")[0]!.cleared).not.toBeNull();
  });

  it("dates a package whose first mail was missed back a day", () => {
    expect(shelve(mail(T0, { reminder: true }))[0]).toMatchObject({ deliveredAt: T0 - DAY, reminders: 1 });
  });

  it("drops a cleared code after a day and the package after a month", () => {
    const ps = shelve(mail(T0)).map((p) => ({ ...p, cleared: { how: "tap" as const, at: T0 } }));
    expect(prune(ps, T0 + HOUR)[0]!.code).toBe(CODE);
    expect(prune(ps, T0 + DAY)[0]!.code).toBeNull();
    expect(prune(ps, T0 + 30 * DAY)).toHaveLength(1);
    expect(prune(ps, T0 + 31 * DAY)).toEqual([]);
  });

  it("says how long is free, then the fee", () => {
    const [p] = shelve(mail(T0));
    expect(feeAt(p!)).toBe(T0 + 2 * DAY);
    expect(feeClock(p!, T0 + HOUR)).toMatchObject({ tone: "free", text: "47 h free" });
    expect(feeClock(p!, T0 + 2 * DAY - 30 * MINUTE)).toMatchObject({ tone: "soon", text: "30 min free" });
    expect(feeClock({ ...p!, fee: 5 }, T0 + 3 * DAY)).toMatchObject({ tone: "fee", text: "$5 storage fee" });
  });
});

const parcel = (id: string, at: number, events: [string, number][] = []) => ({ _id: id, _source: { events: [{ status: "LIVCFP", occurredAt: new Date(at).toISOString() }, ...events.map(([status, t]) => ({ status, occurredAt: new Date(t).toISOString() }))] } });

describe("what the parcel account proves", () => {
  it("reads the lists as the web app does", () => {
    const got = readParcels({ data: [parcel("a", T0), parcel("b", T0, [["COLCFM", T0 + HOUR]]), parcel("c", T0, [["ENDCFP", T0 + DAY]]), { _id: 7 }, { _id: "d", _source: {} }] });
    expect(got).toEqual([
      { id: "a", deliveredAt: T0, leftAt: null, returned: false },
      { id: "b", deliveredAt: T0, leftAt: T0 + HOUR, returned: false },
      { id: "c", deliveredAt: T0, leftAt: T0 + DAY, returned: true },
    ]);
    expect(() => readParcels({ error: "x" })).toThrow();
  });

  it("clears a collected one, marks a waiting one, and leaves one it doesn't list alone", () => {
    const ps = shelve(mail(T0), mail(T0 + HOUR), mail(T0 + 5 * HOUR));
    const got = settleAccount(ps, [{ id: "a", deliveredAt: T0 - MINUTE, leftAt: T0 + 30 * MINUTE, returned: false }, { id: "b", deliveredAt: T0 + HOUR, leftAt: null, returned: false }], T0 + 6 * HOUR);
    expect(got[0]!.cleared).toEqual({ how: "account", at: T0 + 30 * MINUTE });
    expect(got[1]).toMatchObject({ cleared: null, seenAt: T0 + 6 * HOUR });
    expect(got[2]).toMatchObject({ cleared: null, seenAt: null });
  });

  it("gives a guessed pickup its real time, brings back one still there, and leaves his tap alone", () => {
    const quiet = { how: "quiet" as const, at: T0 + DAY }, tap = { how: "tap" as const, at: T0 + HOUR };
    const [a, b, c] = shelve(mail(T0), mail(T0 + HOUR), mail(T0 + 5 * HOUR));
    const got = settleAccount([{ ...a!, cleared: quiet }, { ...b!, cleared: quiet }, { ...c!, cleared: tap }], [{ id: "a", deliveredAt: T0, leftAt: T0 + 20 * MINUTE, returned: false }, { id: "b", deliveredAt: T0 + HOUR, leftAt: null, returned: false }, { id: "c", deliveredAt: T0 + 5 * HOUR, leftAt: T0 + 6 * HOUR, returned: false }], T0 + 2 * DAY);
    expect(got.map((p) => p.cleared)).toEqual([{ how: "account", at: T0 + 20 * MINUTE }, null, tap]);
  });

  it("adds what no mail told of to the history, once, and nothing older than it shows", () => {
    const ps = shelve(mail(T0)), now = T0 + 2 * DAY;
    const parcels = [{ id: "a", deliveredAt: T0, leftAt: T0 + HOUR, returned: false }, { id: "b", deliveredAt: T0 + 3 * MINUTE, leftAt: T0 + HOUR, returned: false }, { id: "c", deliveredAt: T0 - 40 * DAY, leftAt: T0 - 39 * DAY, returned: false }];
    const got = fillHistory(ps, parcels, now, () => "x");
    expect(got).toHaveLength(2);
    expect(got[1]).toMatchObject({ spot: null, code: null, deliveredAt: T0 + 3 * MINUTE, cleared: { how: "account", at: T0 + HOUR } });
    expect(fillHistory(got, parcels, now, () => "y")).toHaveLength(2);
  });

  it("outranks a missing reminder once it was read after the reminder was due", () => {
    const [p] = shelve(mail(T0));
    const now = T0 + DAY + 2 * HOUR;
    expect(clearQuiet([{ ...p!, seenAt: T0 + DAY + 21 * MINUTE }], now)[0]!.cleared).toBeNull();
    expect(clearQuiet([{ ...p!, seenAt: T0 + DAY - HOUR }], now)[0]!.cleared).not.toBeNull();
  });
});

const setup = () => {
  const blob = fakeBlob();
  const store = new ShelfStore(blob, sealKey(SECRET, "packages")!);
  const vault = new HomeVault(blob, homeKey(SECRET, "seal")!);
  const pings: PingText[] = [];
  const ping = async (t: PingText) => pings.push(t);
  return { blob, store, vault, pings, ping, shelf: mailShelf(store, ping) };
};

describe("the shelf's store and pings", () => {
  it("keeps nothing readable at rest", async () => {
    const { blob, store, shelf } = setup();
    await shelf.add(mail(T0));
    const raw = await new Response((await blob.get(SHELF_PATH))!.stream).text();
    expect(raw).not.toContain(CODE);
    expect(raw).not.toContain("Amazon");
    expect((await store.read()).packages[0]!.code).toBe(CODE);
  });

  it("pings an arrival once, one ping for several, and holds it through the night", async () => {
    const { shelf, pings } = setup();
    await shelf.add(mail(T0));
    await shelf.add(mail(T0 + MINUTE, { spot: { kind: "room" } }));
    await shelf.checked(T0 + 2 * MINUTE);
    await shelf.checked(T0 + 3 * MINUTE);
    expect(pings.map((p) => p.body)).toEqual(["2 packages are waiting. The first is free until Thu 2:00\u202fPM MT".replace("\u202f", " ")]);
    const late = setup();
    const night = Date.parse("2026-11-11T06:00:00Z");
    await late.shelf.add(mail(night));
    await late.shelf.checked(night + MINUTE);
    expect(late.pings).toEqual([]);
    await late.shelf.checked(Date.parse("2026-11-11T14:01:00Z"));
    expect(late.pings).toEqual([arrivedPing((await late.store.read()).packages)]);
  });

  it("reads a month of mail in one go: the old ones land in the history, never as waiting, and ping nothing", async () => {
    const { shelf, store, vault, ping, pings } = setup();
    const now = T0 + 20 * DAY, room = { spot: { kind: "room" as const } };
    // One known already, by a reminder alone: its first mail joins it.
    await shelf.add(mail(T0 + 19 * DAY + 2 * HOUR, { reminder: true }), true);
    expect(await shelf.needsBackfill()).toBe(true);
    const mails = [mail(T0), mail(T0 + DAY, { reminder: true }), mail(T0 + 9 * DAY, room), mail(T0 + 18 * DAY + 2 * HOUR), mail(now - MINUTE, room)];
    await shelf.backfill(mails.map((m) => ({ mail: m, quiet: now - m.at > 2 * HOUR })), now);
    expect(await shelf.needsBackfill()).toBe(false);
    const s = await store.read();
    expect(s.packages.map((p) => [p.reminders, p.cleared?.at ?? null])).toEqual([[1, T0 + 2 * DAY + 45 * MINUTE], [0, T0 + 10 * DAY + 45 * MINUTE], [1, null], [0, null]]);
    await shelf.checked(now);
    expect(pings).toEqual([arrivedPing((await store.read()).packages.slice(-1))]);
    // The account is then read once for the real times, and what it alone knows.
    await vault.write("parcel-account", { login: "someone@example.com", password: "made-up-1", token: "t1" } satisfies StoredAccount);
    await store.update((c) => ({ ...c, account: { state: "ok", checkedAt: now, okAt: now, found: { waiting: 0, collected: 0 } } }));
    const fetch = vi.fn(async (url: string) => Response.json({ data: url.includes("COLCFM") ? [parcel("a", T0, [["COLCFM", T0 + DAY + HOUR]]), parcel("z", T0 + 3 * DAY, [["COLCFM", T0 + 4 * DAY]])] : [] }));
    expect(await runShelf({ store, vault, ping, fetch, now })).toBe("checked");
    const view = viewOf(await store.read(), now).packages.filter((p) => p.cleared);
    expect(view.map((p) => p.cleared!.at)).toEqual([T0 + DAY + HOUR, T0 + 10 * DAY + 45 * MINUTE, T0 + 4 * DAY]);
    await runShelf({ store, vault, ping, fetch, now: now + 5 * MINUTE });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks before the fee, never in the quiet hours, and says nothing private", async () => {
    // Delivered at 7 AM: free pickup ends at 7 AM, so the question goes out the evening before.
    const [p] = shelve(mail(Date.parse("2026-11-10T14:00:00Z")));
    expect(new Date(askAt(p!)).toISOString()).toBe("2026-11-12T04:45:00.000Z");
    const { store, vault, ping, pings, shelf } = setup();
    await shelf.add(mail(T0), true);
    const now = T0 + 2 * DAY - 2 * HOUR;
    const deps = { store, vault, ping, fetch: vi.fn() };
    await runShelf({ ...deps, now: T0 + DAY });
    expect(pings).toEqual([]);
    await runShelf({ ...deps, now });
    await runShelf({ ...deps, now: now + 5 * MINUTE });
    expect(pings).toHaveLength(1);
    expect(pings[0]!.body).toMatch(/^Did you get your package\? Free until Thu 2:00\sPM MT$/);
    expect(pings[0]!.ask).toEqual([(await store.read()).packages[0]!.id]);
    expect(JSON.stringify(pings)).not.toMatch(/10203040|Amazon|12\b/);
    expect(deps.fetch).not.toHaveBeenCalled();
  });

  it("checks the account before asking, and doesn't ask about one he already has", async () => {
    const { blob, store, vault, ping, pings, shelf } = setup();
    await shelf.add(mail(T0), true);
    await vault.write("parcel-account", { login: "someone@example.com", password: "made-up-1", token: "t1" } satisfies StoredAccount);
    await store.update((s) => ({ ...s, account: { state: "ok", checkedAt: 0, okAt: 0 } }));
    const calls: string[] = [];
    const fetch = async (url: string) => {
      calls.push(url);
      const history = url.includes("COLCFM");
      return Response.json({ data: history ? [parcel("a", T0, [["COLCFM", T0 + HOUR]])] : [] });
    };
    expect(await runShelf({ store, vault, ping, fetch, now: T0 + 2 * DAY - 2 * HOUR })).toBe("checked");
    expect(pings).toEqual([]);
    expect(waiting(await store.read())).toEqual([]);
    expect((await store.read()).account.found).toEqual({ waiting: 0, collected: 1 });
    expect(calls.every((u) => u.startsWith(`${PARCEL_HOST}/api/consumer/tracking-parcel/parcels?`))).toBe(true);
    calls.length = 0;
    // Nothing waiting: the account is left alone.
    expect(await runShelf({ store, vault, ping, fetch, now: T0 + 3 * DAY })).toBe("idle");
    expect(calls).toEqual([]);
    expect(await blob.get(vaultPath("parcel-account"))).not.toBeNull();
  });

  it("signs in again when the token ran out, and forgets a login that is refused", async () => {
    const { store, vault, ping, shelf } = setup();
    await shelf.add(mail(T0), true);
    await store.update((s) => ({ ...s, account: { state: "ok", checkedAt: 0, okAt: 0 } }));
    const kept: StoredAccount = { login: "someone@example.com", password: "made-up-1", token: "old" };
    await vault.write("parcel-account", kept);
    let refuse = false;
    let logins = 0;
    const fetch = async (url: string, init?: RequestInit) => {
      if (url.endsWith("/login")) {
        logins += 1;
        return refuse ? new Response("", { status: 401 }) : Response.json({ token: "new" });
      }
      return new Headers(init?.headers).get("authorization") === "Bearer new" && !refuse ? Response.json({ data: [parcel("a", T0)] }) : new Response("", { status: 401 });
    };
    expect(await runShelf({ store, vault, ping, fetch, now: T0 + HOUR })).toBe("checked");
    expect((await vault.read<StoredAccount>("parcel-account"))!.token).toBe("new");
    expect((await store.read()).packages[0]!.seenAt).toBe(T0 + HOUR);
    refuse = true;
    expect(await runShelf({ store, vault, ping, fetch, now: T0 + 13 * HOUR })).toBe("refused");
    expect(await runShelf({ store, vault, ping, fetch, now: T0 + 14 * HOUR })).toBe("idle");
    expect(logins).toBe(2);
    expect(await vault.read("parcel-account")).toBeNull();
    expect((await store.read()).account.state).toBe("refused");
  });

  it("reads the account twice a day, and once more when a reminder is late", async () => {
    const { store, vault, ping, shelf } = setup();
    await shelf.add(mail(T0), true);
    await vault.write("parcel-account", { login: "someone@example.com", password: "made-up-1", token: "t1" } satisfies StoredAccount);
    await store.update((s) => ({ ...s, vacationRead: "ok", account: { state: "ok", checkedAt: T0, okAt: T0, found: { waiting: 1, collected: 0 } } }));
    const fetch = async () => Response.json({ data: [] });
    const read: number[] = [];
    for (let now = T0; now < T0 + DAY + 2 * HOUR; now += 5 * MINUTE) if ((await runShelf({ store, vault, ping, fetch, now })) === "checked") read.push(now - T0);
    // Two on the clock, then one for the reminder that never came.
    expect(read).toEqual([12 * HOUR - 5 * MINUTE, DAY - 10 * MINUTE, DAY + 20 * MINUTE]);
  });

  it("asks once, 20 minutes after the code was up at the kiosk", async () => {
    const { store, vault, ping, pings, shelf } = setup();
    await shelf.add(mail(T0), true);
    await store.update((s) => ({ ...s, packages: s.packages.map((p) => ({ ...p, openedAt: T0 + HOUR })) }));
    const deps = { store, vault, ping, fetch: vi.fn() };
    await runShelf({ ...deps, now: T0 + HOUR + 15 * MINUTE });
    expect(pings).toEqual([]);
    await runShelf({ ...deps, now: T0 + HOUR + 20 * MINUTE });
    await runShelf({ ...deps, now: T0 + HOUR + 25 * MINUTE });
    expect(pings.map((p) => p.body)).toEqual(["Did you get your package?"]);
  });

  it("gives Skippy places and times, never a code", async () => {
    const { store, shelf } = setup();
    await shelf.add(mail(T0));
    const text = shelfText(await store.read(), T0 + HOUR);
    expect(text).toContain("Kiosk B, box 12, Amazon");
    expect(text).toContain("not confirmed");
    expect(text).not.toContain(CODE);
    expect(await markPicked(store, "all", T0 + HOUR)).toBe(1);
    expect(shelfText(await store.read(), T0 + HOUR)).toBe("No packages are waiting.");
    // The page gets no code for one he already has.
    expect(viewOf(await store.read(), T0 + HOUR).packages[0]).toMatchObject({ code: null, undo: true });
  });

  it("says still waiting only when the account just said so", () => {
    const ps = shelve(mail(T0));
    expect(endingPing(ps, true).body).toMatch(/^A package is still waiting\. Free until Thu 2:00\sPM MT$/);
    expect(endingPing([{ ...ps[0]!, rate: 5 }], true).body).toMatch(/MT, then \$5 a day$/);
    expect(endingPing(ps, false).body).toMatch(/^Did you get/);
  });
});

describe("the endpoint", () => {
  const DESK = "a test desk key, not a real one";
  const world = async (fetch: (url: string, init?: RequestInit) => Promise<Response> = async () => new Response("", { status: 500 })) => {
    const w = setup();
    const auth = new MemoryAuthStore();
    const desk = { deskKey: DESK, store: auth, now: T0 + HOUR };
    const cookie = await signedInCookie(DESK, T0 + HOUR, auth);
    const logs: string[] = [];
    const deps = { desk, store: w.store, vault: w.vault, fetch, log: (l: string) => void logs.push(l) };
    const post = (body: unknown, signed = true) =>
      packagesPost(new Request("https://ceo.test/api/haven-packages", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://ceo.test", ...(signed && { cookie }) }, body: JSON.stringify(body) }), deps);
    const get = (signed = true) => packagesGet(new Request("https://ceo.test/api/haven-packages", { headers: signed ? { cookie } : {} }), deps);
    return { ...w, post, get, logs };
  };

  it("answers only a passkey session, and is never cached", async () => {
    const w = await world();
    await w.shelf.add(mail(T0));
    expect((await w.get(false)).status).toBe(401);
    expect((await w.post({ action: "picked", ids: ["000000000001"] }, false)).status).toBe(401);
    const res = await w.get();
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(((await res.json()) as ShelfView).packages[0]!.code).toBe(CODE);
  });

  it("clears on a tap, and puts it back on Undo", async () => {
    const w = await world();
    await w.shelf.add(mail(T0));
    const { id } = (await w.store.read()).packages[0]!;
    const picked = (await (await w.post({ action: "picked", ids: [id] })).json()) as ShelfView;
    expect(picked.packages[0]).toMatchObject({ code: null, cleared: { how: "tap" } });
    const back = (await (await w.post({ action: "undo", ids: [id] })).json()) as ShelfView;
    expect(back.packages[0]).toMatchObject({ code: CODE, cleared: null });
    expect((await w.post({ action: "picked", ids: ["../x"] })).status).toBe(400);
  });

  it("takes his word for vacation mode and back, but never over the account's own", async () => {
    const w = await world();
    await w.shelf.add(mail(T0));
    const say = async (on: unknown) => (await (await w.post({ action: "vacation", on })).json()) as ShelfView;
    expect(await say(true)).toMatchObject({ vacation: { by: "hand", end: null }, packages: [{ hold: { by: "hand" } }] });
    const back = await say(false);
    expect(back.vacation).toBeNull();
    expect(back.packages[0]).not.toHaveProperty("hold");
    expect((await w.post({ action: "vacation", on: "yes" })).status).toBe(400);
    const own = { by: "account" as const, start: T0, end: T0 + DAY, until: T0 + 2 * DAY };
    await w.store.update((s) => ({ ...s, vacation: own }));
    expect((await say(false)).vacation).toEqual(own);
  });

  it("keeps the parcel account's login only once it works, and never logs it", async () => {
    let ok = false;
    const w = await world(async (url) => (url.endsWith("/login") ? (ok ? Response.json({ token: "t" }) : new Response("", { status: 401 })) : Response.json({ data: [] })));
    const body = { action: "signin", login: "someone@example.com", password: "made-up-1" };
    expect((await w.post(body)).status).toBe(422);
    expect(await w.vault.read("parcel-account")).toBeNull();
    ok = true;
    const res = await w.post(body);
    const said = await res.text();
    expect(JSON.parse(said)).toMatchObject({ account: { state: "ok" } });
    expect(said).not.toMatch(/made-up-1|someone@/);
    expect(w.logs.join("\n")).not.toMatch(/made-up-1|someone@/);
    expect(await w.vault.read("parcel-account")).toMatchObject({ login: "someone@example.com" });
    await w.post({ action: "signout" });
    expect(await w.vault.read("parcel-account")).toBeNull();
  });
});

it("a mail read again gives a package the day's price it was missing, and nothing else", () => {
  const m = mail(T0), had = shelve(m);
  expect(addMail(had, { ...m, rate: 5 }, "x")).toEqual([{ ...had[0], rate: 5 }]);
  expect(addMail(had, m, "x")).toEqual(had);
});

describe("what is on its way", () => {
  it("is read once, sealed, sent to the page, and told to Skippy as counts and days only", async () => {
    const blob = fakeBlob(), store = new ShelfStore(blob, sealKey(SECRET, "packages")!);
    const shelf = mailShelf(store, async () => 1);
    expect(await shelf.needsShips()).toBe(true);
    const trip = { key: "a", shop: "Amazon" as const, stage: "out" as const, count: 1, what: "Desk Lamps", due: "2026-11-10", hours: "", at: T0 };
    await shelf.ship([trip], T0, true);
    expect(await shelf.needsShips()).toBe(false);
    expect(await new Response((await blob.get(SHELF_PATH))!.stream).text()).not.toContain("Lamps");
    const s = await store.read();
    expect(viewOf(s, T0).onWay).toEqual([trip]);
    expect(shelfText(s, T0)).toContain("1, 1 of them due today");
    expect(shelfText(s, T0)).not.toContain("Lamps");
    // Its locker notice and the shop's own word meet on the package, whichever comes first.
    await shelf.ship([{ ...trip, stage: "delivered", at: T0 + MINUTE }], T0 + MINUTE);
    await shelf.add(mail(T0));
    expect(viewOf(await store.read(), T0 + 2 * HOUR)).toMatchObject({ onWay: [], packages: [{ inside: { count: 1, what: "Desk Lamps" } }] });
    await shelf.gap();
    expect(await shelf.needsShips()).toBe(true);
  });
});

describe("vacation mode at the lockers", () => {
  const iso = (at: number) => new Date(at).toISOString();
  const plans = (start: number, end: number) => [{ id: "p", status: "VACATION", vacation: { start: iso(start), end: iso(end) } }];
  const token = `x.${Buffer.from(JSON.stringify({ id: "holder-1" })).toString("base64url")}.x`;
  const world = async (answer: () => Response) => {
    const w = setup();
    await w.shelf.add(mail(T0), true);
    await w.vault.write("parcel-account", { login: "someone@example.com", password: "made-up-1", token } satisfies StoredAccount);
    await w.store.update((s) => ({ ...s, account: { state: "ok", checkedAt: T0, okAt: T0, found: { waiting: 1, collected: 0 } } }));
    const calls: [string, string | undefined][] = [];
    const fetch = async (url: string, init?: RequestInit) => {
      calls.push([url, init?.method]);
      if (url.includes("/account-holders/")) return answer();
      return Response.json({ data: url.includes("COLCFM") ? [] : [parcel("a", T0, [])] });
    };
    return { ...w, fetch, calls };
  };

  it("reads the dates, and nothing it isn't sure of", () => {
    const end = T0 + 5 * DAY;
    expect(readVacation(plans(T0, end), T0)).toEqual({ by: "account", start: T0, end, until: end + DAY });
    expect(readVacation([{ status: "ACTIVE", vacation: {} }], T0)).toBeNull();
    expect(readVacation(plans(T0, end), end + 2 * DAY)).toBeNull();
    expect(readVacation([{ status: "VACATION", vacation: null }], T0)).toBeUndefined();
    expect(readVacation([{ ...plans(T0, end)[0], status: "CLOSED" }], T0)).toBeUndefined();
    expect(readVacation({ error: "x" }, T0)).toBeUndefined();
  });

  it("read from the account, once at the next beat, it moves the fee, the question and the to-do", async () => {
    const end = T0 + 5 * DAY;
    const { store, vault, ping, pings, fetch, calls } = await world(() => Response.json(plans(T0 - DAY, end))), todos = new MemoryTodoStore();
    await syncTodo(store, todos, T0);
    expect(await runShelf({ store, vault, ping, fetch, now: T0 + HOUR })).toBe("checked");
    expect(calls.at(-1)).toEqual([`${PARCEL_HOST}/api/consumer/account-holders/holder-1/plans`, "GET"]);
    expect(calls.every(([, m]) => m === "GET")).toBe(true);
    await syncTodo(store, todos, T0 + HOUR);
    expect((await todos.load(T0)).todos[0]!.due).toBe(iso(end + DAY));
    const p = (await store.read()).packages[0]!;
    expect(feeAt(p)).toBe(end + DAY);
    expect(feeClock(p, T0 + 3 * DAY)).toMatchObject({ tone: "free", text: "No daily fee" });
    expect(await runShelf({ store, vault, ping, fetch, now: T0 + 2 * DAY - 2 * HOUR })).toBe("checked");
    expect(pings).toEqual([]);
    await runShelf({ store, vault, ping, fetch, now: askAt(p) });
    expect(pings).toHaveLength(1);
  });

  it("silence clears nothing while it is on, and an arrival says there is no fee", async () => {
    const { store, vault, ping, pings, fetch, shelf } = await world(() => Response.json(plans(T0 - DAY, T0 + 5 * DAY)));
    await runShelf({ store, vault, ping, fetch, now: T0 + HOUR });
    await shelf.add(mail(T0 + 2 * HOUR, { spot: { kind: "room" } }));
    await shelf.checked(T0 + 2 * HOUR);
    expect(pings.map((p) => p.body)).toEqual(["A package is waiting. No daily fee while vacation mode is on"]);
    await shelf.checked(T0 + 3 * DAY);
    expect(waiting(await store.read())).toHaveLength(2);
  });

  it("his own word stands while the account can't say or says off, and off again puts the fee back", async () => {
    let off = false;
    const { store, vault, ping, pings, fetch } = await world(() => (off ? Response.json([{ status: "ACTIVE" }]) : new Response("", { status: 500 }))), todos = new MemoryTodoStore();
    await syncTodo(store, todos, T0);
    await runShelf({ store, vault, ping, fetch, now: T0 + HOUR });
    expect(viewOf(await store.read(), T0 + HOUR)).toMatchObject({ vacation: null, vacationRead: "failed", account: { state: "ok" } });
    await store.update((s) => holdFees({ ...s, vacation: { by: "hand", start: T0 + HOUR, end: null, until: T0 + HOUR + VACATION_MAX_MS } }, T0 + HOUR));
    await syncTodo(store, todos, T0 + HOUR);
    expect((await todos.load(T0)).todos[0]!.due).toBeUndefined();
    off = true;
    await store.update((s) => ({ ...s, packages: s.packages.map((p) => ({ ...p, fee: 5, feePinged: false })) }));
    await runShelf({ store, vault, ping, fetch, now: T0 + 2 * DAY + HOUR });
    expect(viewOf(await store.read(), T0 + 2 * DAY + HOUR)).toMatchObject({ vacation: { by: "hand" }, vacationRead: "ok" });
    expect(pings).toEqual([]);
    expect(shelfText(await store.read(), T0 + 2 * DAY + HOUR)).toContain("no daily fee");
    await store.update(({ vacation: _, ...s }) => holdFees(s, T0 + 2 * DAY + 2 * HOUR));
    await syncTodo(store, todos, T0 + 2 * DAY + 2 * HOUR);
    expect((await todos.load(T0)).todos[0]!.due).toBe(iso(T0 + 2 * DAY));
    await runShelf({ store, vault, ping, fetch, now: T0 + 2 * DAY + 2 * HOUR });
    expect(pings).toEqual([feePing(1)]);
  });
});

describe("the to-do on Today", () => {
  const todoOf = async (todos: MemoryTodoStore, now: number) => (await todos.load(now)).todos.map((t) => ({ text: t.text, due: t.due, done: Boolean(t.done) }));
  const world = async () => {
    const { store, shelf } = setup(), todos = new MemoryTodoStore();
    await shelf.add(mail(T0));
    await syncTodo(store, todos, T0 + MINUTE);
    return { store, shelf, todos };
  };
  const due = new Date(T0 + 2 * DAY).toISOString();

  it("appears with the first package, follows the count, never pings, and holds no code or place", async () => {
    const { store, shelf, todos } = await world();
    expect(await todoOf(todos, T0)).toEqual([{ text: "Pick up a package from the lockers", due, done: false }]);
    await shelf.add(mail(T0 + HOUR));
    await syncTodo(store, todos, T0 + HOUR);
    expect(await todoOf(todos, T0)).toEqual([{ text: "Pick up 2 packages from the lockers", due, done: false }]);
    const { todos: kept } = await todos.load(T0);
    expect(kept.every((t) => t.pinged)).toBe(true);
    expect(JSON.stringify(kept)).not.toMatch(/10203040|Amazon|Box|Kiosk/i);
  });

  it("ticks itself off when they are picked up", async () => {
    const { store, todos } = await world();
    await markPicked(store, "all", T0 + HOUR);
    await syncTodo(store, todos, T0 + HOUR);
    expect(await todoOf(todos, T0 + HOUR)).toMatchObject([{ done: true }]);
    expect((await store.read()).todo).toBeUndefined();
  });

  it("ticked by him, clears what it stood for and leaves one that came since", async () => {
    const { store, shelf, todos } = await world();
    todos.raw = { todos: (await todos.load(T0)).todos.map((t) => ({ ...t, done: new Date(T0 + HOUR).toISOString() })) };
    await shelf.add(mail(T0 + HOUR, { spot: { kind: "room" } }));
    await syncTodo(store, todos, T0 + 2 * HOUR);
    expect((await store.read()).packages.map((p) => p.cleared?.how ?? null)).toEqual(["tap", null]);
    expect(await todoOf(todos, T0 + 2 * HOUR)).toMatchObject([{ done: true }, { text: "Pick up a package from the lockers", done: false }]);
  });

  it("taken off the list, stays off until another package comes", async () => {
    const { store, shelf, todos } = await world();
    todos.raw = {};
    await syncTodo(store, todos, T0 + HOUR);
    expect(await todoOf(todos, T0 + HOUR)).toEqual([]);
    expect(waiting(await store.read())).toHaveLength(1);
    await shelf.add(mail(T0 + 2 * HOUR, { spot: { kind: "room" } }));
    await syncTodo(store, todos, T0 + 2 * HOUR);
    expect(await todoOf(todos, T0 + 2 * HOUR)).toMatchObject([{ text: "Pick up 2 packages from the lockers" }]);
  });

  it("put off by him, keeps his time until another package comes", async () => {
    const { store, shelf, todos } = await world(), later = new Date(T0 + 3 * DAY).toISOString();
    todos.raw = { todos: (await todos.load(T0)).todos.map((t) => ({ ...t, due: later })) };
    await syncTodo(store, todos, T0 + HOUR);
    expect(await todoOf(todos, T0 + HOUR)).toMatchObject([{ due: later }]);
    await shelf.add(mail(T0 + 2 * HOUR, { spot: { kind: "room" } }));
    await syncTodo(store, todos, T0 + 2 * HOUR);
    expect(await todoOf(todos, T0 + 2 * HOUR)).toMatchObject([{ text: "Pick up 2 packages from the lockers", due }]);
  });

  it("writes nothing when nothing changed", async () => {
    const { store, todos } = await world();
    const was = structuredClone(todos.raw), write = vi.spyOn(store, "update");
    await syncTodo(store, todos, T0 + HOUR);
    expect(write).not.toHaveBeenCalled();
    expect(todos.raw).toEqual(was);
  });
});
