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
  filled?: boolean;
}

export const emptyShelf = (): Shelf => ({ v: 1, packages: [], backfilled: false, mailAt: null, account: { state: "none", checkedAt: null, okAt: null } });

export const waiting = (s: Pick<Shelf, "packages">): Package[] => s.packages.filter((p) => !p.cleared);

/** When free pickup ends. */
export const feeAt = (p: Pick<Package, "deliveredAt" | "freeDays">): number => p.deliveredAt + p.freeDays * DAY;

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
  if (packages.some((p) => p.mails.includes(m.id))) return [...packages];
  if (m.reminder) {
    const hit = packages.filter((p) => matches(p, m)).sort((a, b) => a.lastMailAt - b.lastMailAt || Number(!!a.cleared) - Number(!!b.cleared))[0];
    if (hit) {
      const back = hit.cleared && m.at > hit.cleared.at;
      return packages.map((p) =>
        p !== hit
          ? p
          : { ...p, code: m.code ?? p.code, lastMailAt: Math.max(p.lastMailAt, m.at), mails: [...p.mails, m.id].slice(-20), reminders: p.reminders + 1, fee: m.fee ?? p.fee, ...(back && { cleared: null, openedAt: null }) },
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
export function feeClock(p: Pick<Package, "deliveredAt" | "freeDays" | "fee">, now: number): { tone: FeeTone; text: string; left: number } {
  const left = feeAt(p) - now;
  if (left <= 0) return { tone: "fee", text: p.fee ? `$${p.fee} storage fee` : "Storage fee running", left };
  const h = Math.floor(left / HOUR);
  const text = left < HOUR ? `${Math.max(1, Math.floor(left / MINUTE))} min free` : h < 48 ? `${h} h free` : `${Math.floor(h / 24)} days free`;
  return { tone: left <= 6 * HOUR ? "soon" : "free", text, left };
}

/** The shelf's order: the soonest fee first. */
export const byFee = (a: Package, b: Package): number => feeAt(a) - feeAt(b) || a.deliveredAt - b.deliveredAt;
