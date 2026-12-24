/**
 * The package shelf's shapes and rules (#1353), shared by the server (./packages.ts) and the Haven's page. Pure.
 *
 * The building's parcel lockers mail once when a package goes in, then a reminder every 24 hours, within a couple of
 * minutes of the same time, for as long as it is still there. No mail ever says "picked up". So a package clears when
 * Nikita says so, when his parcel account lists it as collected (./parcelAccount.ts), or when a reminder that was due
 * never came. The last one is an inference and is worded as one ("Looks picked up").
 *
 * One pickup code can cover several packages, so nothing here is ever matched on the code alone.
 */

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Reminders land this close to the delivery's time of day. */
export const SAME_TIME_MS = 10 * MINUTE;
/** A reminder this late never came. */
export const REMINDER_GRACE_MS = 45 * MINUTE;
/** The account's delivery time and the mail's are this close for the same package. */
export const ACCOUNT_MATCH_MS = 15 * MINUTE;
/** A reminder this late is worth asking the account about, before it counts as missing (REMINDER_GRACE_MS). */
export const REMINDER_LATE_MS = 20 * MINUTE;
/** A cleared package keeps its code this long, for Undo; the package itself is kept KEEP_MS. */
export const CODE_KEEP_MS = DAY;
export const KEEP_MS = 31 * DAY;
/** What the page's history shows (Nikita, 2026-12-23: "the last 30 days"). */
export const HISTORY_MS = 30 * DAY;
export const MAX_PACKAGES = 200;
/** The question before free pickup ends goes out this long before it. */
export const ASK_BEFORE_MS = 3 * HOUR;
/** Opened at the kiosk with no answer: asked once, this much later. */
export const OPENED_ASK_MS = 20 * MINUTE;

export type Spot = { kind: "box"; box: string; size: string } | { kind: "room" };

/** What one parcel mail says (./packageMail.ts). */
export interface ParcelMail {
  id: string;
  at: number;
  reminder: boolean;
  /** "A", "B"…, or "" when the mail didn't say it in the usual words. */
  kiosk: string;
  spot: Spot | null;
  code: string | null;
  carrier: string;
  freeDays: number;
  /** The storage fee a reminder says is being charged today, in dollars. */
  fee: number | null;
  /** What each day past the free ones costs, in dollars, when the mail says it. */
  rate?: number;
}

/** How a package left the shelf: his tap, the account, or a reminder that never came. */
export type Cleared = { how: "tap" | "account" | "quiet"; at: number; /** The account says it left the locker without being collected. */ returned?: boolean };

export interface Package {
  id: string;
  kiosk: string;
  spot: Spot | null;
  code: string | null;
  carrier: string;
  deliveredAt: number;
  freeDays: number;
  /** The last mail about it, and every mail's id (so none counts twice). */
  lastMailAt: number;
  mails: string[];
  reminders: number;
  fee: number | null;
  cleared: Cleared | null;
  /** When the account last listed it as still waiting. */
  seenAt: number | null;
  /** Pings already sent: its arrival, the question before the fee, the fee itself, the question after the kiosk. */
  pinged: boolean;
  asked: boolean;
  feePinged: boolean;
  openedAt: number | null;
  rate?: number;
  /** Vacation mode at the lockers keeps it free this long (holdFees). */
  hold?: Hold;
  /** What a shop's own delivery mail says came at that time (nameInside). An inference, worded as one. */
  inside?: Inside;
}

/* ── vacation mode ── */

/** The lockers' vacation mode: no daily fee until the end of the day after it ends. Read from the account, or his own word for it. */
export interface Vacation {
  by: "account" | "hand";
  start: number;
  /** Its last moment, or null when he only said that it is on. */
  end: number | null;
  /** When a fee can start again. */
  until: number;
}
export interface Hold {
  by: Vacation["by"];
  until: number;
}
/** The lockers allow 30 days of it at a time, so his own word for it lasts no longer. */
export const VACATION_MAX_MS = 30 * DAY;

export const vacationOn = (v: Vacation | null | undefined, now: number): v is Vacation => Boolean(v && now >= v.start && now < v.until);
/** Whether vacation mode is keeping this one free right now. */
export const isHeld = (p: { hold?: Hold }, now: number): boolean => p.hold !== undefined && now < p.hold.until;

/**
 * Marks what vacation mode keeps free, so every date, ping and to-do that asks feeAt follows it. One whose free days end
 * before it starts isn't kept until it does. A new end asks the one question again when that end comes.
 */
export function holdFees(s: Shelf, now: number): Shelf {
  const v = s.vacation;
  const packages = s.packages.map((p): Package => {
    if (p.cleared) return p;
    // It ran out while the package waited: the fee counts from there.
    if (p.hold && now >= p.hold.until && !vacationOn(v, now)) return p;
    const raw = p.deliveredAt + p.freeDays * DAY;
    const hold = v && now < v.until && raw < v.until && (raw >= v.start || now >= v.start) ? { by: v.by, until: v.until } : null;
    if (hold?.by === p.hold?.by && hold?.until === p.hold?.until) return p;
    const { hold: _, ...rest } = p;
    return hold ? { ...rest, hold, asked: false } : rest;
  });
  return { ...s, packages };
}

/* ── on the way ── */

/** Every day here is a day at home, wherever he reads it. */
export const HOME_ZONE = "America/Denver";
const DAY_FORMAT = new Intl.DateTimeFormat("en-CA", { timeZone: HOME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
/** "2026-12-24", the day it is at home. */
export const homeDay = (at: number): string => DAY_FORMAT.format(at);

export type Stage = "shipped" | "out" | "delivered";
const STAGES: readonly Stage[] = ["shipped", "out", "delivered"];
export interface Inside {
  count: number;
  what: string;
}

/** One shipment on its way, as the shop's last mail about it left it (./shipMail.ts). */
export interface Trip {
  /** A hash of the shop's own number for it. */
  key: string;
  shop: "Amazon" | "eBay";
  stage: Stage;
  count: number;
  /** The shop's words for it: Amazon's categories, eBay's title cut short. "" when it gave none. */
  what: string;
  /** The day it is due (homeDay), and the hours when the mail gave them. */
  due: string | null;
  hours: string;
  /** When the last mail about it came. */
  at: number;
}
export type ShipMail = Trip;

export const MAX_TRIPS = 120;
/** A shipment nobody has said a word about for this long is dropped: 12 days, 2 once it was out or has come. */
const QUIET_TRIP_MS: Readonly<Record<Stage, number>> = { shipped: 12 * DAY, out: 2 * DAY, delivered: 2 * DAY };
/** A shop says "delivered" from a few minutes before the locker's own notice to about an hour after it. */
const SHOP_BEFORE_MS = 15 * MINUTE;
const SHOP_AFTER_MS = HOUR;

/** One shipping mail onto the list: a shipment only ever moves forward, whatever order its mail is read in. */
export function addShip(trips: readonly Trip[], m: ShipMail): Trip[] {
  const was = trips.find((t) => t.key === m.key);
  if (!was) return [...trips, m];
  if (STAGES.indexOf(m.stage) < STAGES.indexOf(was.stage)) return [...trips];
  return trips.map((t) => (t === was ? { ...m, what: m.what || t.what, due: m.due ?? t.due, hours: m.hours || (m.due === t.due ? t.hours : ""), at: Math.max(m.at, t.at) } : t));
}

export const pruneTrips = (trips: readonly Trip[], now: number): Trip[] =>
  trips.filter((t) => now - t.at < QUIET_TRIP_MS[t.stage]).sort((a, b) => a.at - b.at).slice(-MAX_TRIPS);

/** The parcels in the lockers that a delivered shipment could be: the right carrier, at about that time. */
function couldBe<P extends Pick<Package, "deliveredAt" | "carrier">>(t: Trip, packages: readonly P[]): P[] {
  return packages.filter((p) => {
    const after = t.at - p.deliveredAt;
    return p.carrier !== "" && /amazon/i.test(p.carrier) === (t.shop === "Amazon") && after >= -SHOP_BEFORE_MS && after <= SHOP_AFTER_MS;
  });
}

/**
 * Says what is probably in a parcel, from the shop's delivery mail of the same time. One locker notice can cover a whole
 * drop, so several shipments may name one parcel; a shipment that could be in either of two names neither.
 */
export function nameInside(packages: readonly Package[], trips: readonly Trip[]): Package[] {
  const by = new Map<Package, Trip[]>();
  const unsure = new Set<Package>();
  for (const t of trips) {
    if (t.stage !== "delivered") continue;
    const hits = couldBe(t, packages);
    if (hits.length === 1) by.set(hits[0]!, [...(by.get(hits[0]!) ?? []), t]);
    else hits.forEach((p) => unsure.add(p));
  }
  return packages.map((p) => {
    if (unsure.has(p)) {
      const { inside: _, ...rest } = p;
      return rest;
    }
    const got = by.get(p);
    if (!got) return p;
    const names = [...new Set(got.flatMap((t) => (t.shop === "Amazon" ? t.what.split(", ").map((w) => w.replace(/^and more$/i, "")) : [t.what])).filter(Boolean))];
    return { ...p, inside: { count: got.reduce((n, t) => n + t.count, 0), what: names.length > 4 ? `${names.slice(0, 4).join(", ")} and more` : names.join(", ") } };
  });
}

/** What the page lists: what is still coming, and what a shop says came with no locker notice to match. */
export function onWay(s: Pick<Shelf, "packages" | "trips">, now: number): Trip[] {
  return pruneTrips(s.trips ?? [], now)
    .filter((t) => t.stage !== "delivered" || (now - t.at > SHOP_AFTER_MS && !couldBe(t, s.packages).length))
    .sort((a, b) => STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage) || (a.due ?? "9").localeCompare(b.due ?? "9") || a.at - b.at);
}

export type AccountState = "none" | "ok" | "failing" | "refused";
export interface AccountStatus {
  state: AccountState;
  checkedAt: number | null;
  okAt: number | null;
  /** What the last good read listed: waiting now, and collected in the 30 days before it. */
  found?: { waiting: number; collected: number };
}

export interface Shelf {
  v: 1;
  packages: Package[];
  /** The last few days of parcel mail were read once (and again after a gap in Gmail's history). */
  backfilled: boolean;
  /** When the parcel mail was last known to be read right up to date. */
  mailAt: number | null;
  account: AccountStatus;
  /** The month's parcel mail was read once, and the account's own list then filled in what it knew better. */
  history?: boolean;
  /** That month was read with each day's price in it. */
  rates?: boolean;
  filled?: boolean;
  /** Shipments on their way, and whether the shops' recent mail was read once to start the list. */
  trips?: Trip[];
  shipped?: boolean;
  /** The to-do on Today that stands for what waits (./packageTodo.ts). */
  todo?: ShelfTodo;
  /** Vacation mode at the lockers, and whether the account's last answer about it could be read. */
  vacation?: Vacation;
  vacationRead?: "ok" | "failed";
}
export interface ShelfTodo {
  id: string;
  /** The packages it last stood for. */
  ids: string[];
  /** The time it was given, null for none. A different one on the to-do is his own. */
  due?: string | null;
}

export const emptyShelf = (): Shelf => ({ v: 1, packages: [], backfilled: false, mailAt: null, account: { state: "none", checkedAt: null, okAt: null } });

export const waiting = (s: Pick<Shelf, "packages">): Package[] => s.packages.filter((p) => !p.cleared);

type Clocked = Pick<Package, "deliveredAt" | "freeDays" | "hold">;
/** When free pickup ends: after the free days, or once vacation mode stops keeping it free. */
export const feeAt = (p: Clocked): number => Math.max(p.deliveredAt + p.freeDays * DAY, p.hold?.until ?? 0);

export const sameSpot = (a: Spot | null, b: Spot | null): boolean => (!a || !b ? a === b : a.kind === "box" && b.kind === "box" ? a.box === b.box : a.kind === b.kind);

/** How far `at` is from the delivery's time of day, whole days ignored. */
export function offDaily(deliveredAt: number, at: number): number {
  const r = (((at - deliveredAt) % DAY) + DAY) % DAY;
  return Math.min(r, DAY - r);
}

/** "Box 40" or "Package room". */
export const spotText = (s: Spot | null): string => (!s ? "See the email" : s.kind === "box" ? `Box ${s.box}` : "Package room");

function matches(p: Package, m: ParcelMail): boolean {
  if (m.at <= p.deliveredAt || p.kiosk !== m.kiosk || !sameSpot(p.spot, m.spot)) return false;
  if (p.code && m.code && p.code !== m.code) return false;
  return offDaily(p.deliveredAt, m.at) <= SAME_TIME_MS;
}

/**
 * One parcel mail onto the shelf. A new-parcel mail is always a new package. A reminder belongs to the package at the
 * same kiosk, spot, code and time of day (the one reminded longest ago, when two went in together), and brings it back
 * if it had been cleared before the reminder; with no match it is a package whose first mail was missed. `quiet` reads
 * old mail: nothing about it pings.
 */
export function addMail(packages: readonly Package[], m: ParcelMail, id: string, quiet = false): Package[] {
  // Read again: only a day's price that an older reading left out is taken from it.
  if (packages.some((p) => p.mails.includes(m.id))) return packages.map((p) => (p.mails.includes(m.id) && m.rate && !p.rate ? { ...p, rate: m.rate } : p));
  if (m.reminder) {
    const hit = packages.filter((p) => matches(p, m)).sort((a, b) => a.lastMailAt - b.lastMailAt || Number(!!a.cleared) - Number(!!b.cleared))[0];
    if (hit) {
      const back = hit.cleared && m.at > hit.cleared.at;
      return packages.map((p) =>
        p !== hit
          ? p
          : { ...p, code: m.code ?? p.code, lastMailAt: Math.max(p.lastMailAt, m.at), mails: [...p.mails, m.id].slice(-20), reminders: p.reminders + 1, fee: m.fee ?? p.fee, ...(m.rate && { rate: m.rate }), ...(back && { cleared: null, openedAt: null }) },
      );
    }
  }
  // The first mail of one already known by its reminders (an older stretch of the mailbox read later).
  const first = m.reminder ? undefined : packages.find((p) => p.mails.length > 0 && p.reminders === p.mails.length && Math.abs(p.deliveredAt - m.at) <= SAME_TIME_MS && p.kiosk === m.kiosk && sameSpot(p.spot, m.spot) && (!p.code || !m.code || p.code === m.code));
  if (first) return packages.map((p) => (p === first ? { ...p, deliveredAt: m.at, carrier: p.carrier || m.carrier, mails: [m.id, ...p.mails] } : p));
  const fresh: Package = {
    id,
    kiosk: m.kiosk,
    spot: m.spot,
    code: m.code,
    carrier: m.carrier,
    deliveredAt: m.reminder ? m.at - DAY : m.at,
    freeDays: m.freeDays,
    lastMailAt: m.at,
    mails: [m.id],
    reminders: m.reminder ? 1 : 0,
    fee: m.fee,
    ...(m.rate && { rate: m.rate }),
    cleared: null,
    seenAt: null,
    pinged: quiet,
    asked: false,
    feePinged: quiet,
    openedAt: null,
  };
  return [...packages, fresh];
}

/** When the next reminder is due if the package is still there. */
export function nextReminder(p: Pick<Package, "deliveredAt" | "lastMailAt">): number {
  const days = Math.floor((p.lastMailAt - p.deliveredAt + HOUR) / DAY) + 1;
  return p.deliveredAt + days * DAY;
}

/**
 * Clears what a missing reminder says is gone. Called only once every mail up to `now` has been read, so an outage
 * never clears anything. It is dated when the reminder counted as missing, however late that is noticed. A package the account listed as waiting after its reminder was due stays whatever the mail did.
 */
export function clearQuiet(packages: readonly Package[], now: number): Package[] {
  return packages.map((p) => {
    const missed = nextReminder(p) + REMINDER_GRACE_MS;
    if (p.cleared || now < missed) return p;
    if (p.seenAt !== null && p.seenAt >= nextReminder(p)) return p;
    // The lockers may send no reminders on vacation, so silence says nothing then: the account or his tap clears it.
    if (isHeld(p, now)) return p;
    return { ...p, cleared: { how: "quiet", at: missed } };
  });
}

/** Old packages dropped, and a cleared one's code once Undo is past. */
export function prune(packages: readonly Package[], now: number): Package[] {
  return packages
    .filter((p) => !p.cleared || now - p.cleared.at < KEEP_MS)
    .map((p) => (p.cleared && p.code && now - p.cleared.at >= CODE_KEEP_MS ? { ...p, code: null } : p))
    .sort((a, b) => a.deliveredAt - b.deliveredAt)
    .slice(-MAX_PACKAGES);
}

/** The account's own counts, for the page to show that it reads. */
export const foundOf = (parcels: readonly AccountParcel[], now: number) => ({ waiting: parcels.filter((p) => p.leftAt === null).length, collected: parcels.filter((p) => p.leftAt !== null && !p.returned && now - p.leftAt < HISTORY_MS).length });

/** A parcel as the account lists it. */
export interface AccountParcel {
  id: string;
  deliveredAt: number;
  /** When it left the locker, or null while it waits. */
  leftAt: number | null;
  /** Left without being collected (sent back, or lost). */
  returned: boolean;
}

/**
 * What the account proves: a waiting package it lists as collected clears, and one it lists as waiting is marked seen.
 * One that only looked picked up gets the real time, or comes back if it is in fact still there; his own tap stands.
 * Paired one to one by delivery time. A package it doesn't list at all is left alone: silence proves nothing.
 */
export function settleAccount(packages: readonly Package[], parcels: readonly AccountParcel[], now: number): Package[] {
  const pairs = packages
    .flatMap((p) => parcels.map((a) => ({ p, a, off: Math.abs(a.deliveredAt - p.deliveredAt) })).filter((x) => x.off <= ACCOUNT_MATCH_MS))
    .sort((x, y) => x.off - y.off);
  const by = new Map<string, AccountParcel>();
  const used = new Set<string>();
  for (const { p, a } of pairs) {
    if (by.has(p.id) || used.has(a.id)) continue;
    by.set(p.id, a);
    used.add(a.id);
  }
  return packages.map((p) => {
    const a = by.get(p.id);
    if (!a || (p.cleared && p.cleared.how !== "quiet")) return p;
    if (a.leftAt === null) return { ...p, seenAt: now, cleared: null };
    return { ...p, cleared: { how: "account", at: a.leftAt, ...(a.returned && { returned: true }) } };
  });
}

/** The account's parcels of the past month that no mail told of, as history: when they came and went, and no more. */
export function fillHistory(packages: readonly Package[], parcels: readonly AccountParcel[], now: number, id: () => string): Package[] {
  const free = [...packages];
  const extra: Package[] = [];
  for (const a of [...parcels].sort((x, y) => x.deliveredAt - y.deliveredAt)) {
    const near = free.map((p, i) => ({ i, off: Math.abs(p.deliveredAt - a.deliveredAt) })).filter((x) => x.off <= ACCOUNT_MATCH_MS).sort((x, y) => x.off - y.off)[0];
    if (near) free.splice(near.i, 1);
    else if (a.leftAt !== null && now - a.leftAt < HISTORY_MS)
      extra.push({ id: id(), kiosk: "", spot: null, code: null, carrier: "", deliveredAt: a.deliveredAt, freeDays: 0, lastMailAt: a.deliveredAt, mails: [], reminders: 0, fee: null, cleared: { how: "account", at: a.leftAt, ...(a.returned && { returned: true }) }, seenAt: null, pinged: true, asked: true, feePinged: true, openedAt: null });
  }
  return [...packages, ...extra];
}

export type FeeTone = "free" | "soon" | "fee";
/** The free-pickup clock: how long is left, or the fee that is running. */
export function feeClock(p: Clocked & Pick<Package, "fee">, now: number): { tone: FeeTone; text: string; left: number } {
  const left = feeAt(p) - now;
  if (left <= 0) return { tone: "fee", text: p.fee ? `$${p.fee} storage fee` : "Storage fee running", left };
  if (isHeld(p, now) && (p.hold!.by === "hand" || left > DAY)) return { tone: "free", text: "No daily fee", left };
  const h = Math.floor(left / HOUR);
  const text = left < HOUR ? `${Math.max(1, Math.floor(left / MINUTE))} min free` : h < 48 ? `${h} h free` : `${Math.floor(h / 24)} days free`;
  return { tone: left <= 6 * HOUR ? "soon" : "free", text, left };
}

/** The shelf's order: the soonest fee first. */
export const byFee = (a: Package, b: Package): number => feeAt(a) - feeAt(b) || a.deliveredAt - b.deliveredAt;
