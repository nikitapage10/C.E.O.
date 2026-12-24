import { useEffect, useRef } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { barsOf, spaced } from "./barcode.ts";
import { feeAt, feeClock, homeDay, HOME_ZONE, isHeld, spotText, type Inside, type ShelfPackage, type ShelfView, type Trip } from "./packages.ts";
import { CarrierMark } from "./CarrierMark.tsx";
import "./packages.css";

/**
 * What the package room (PackagesTab.tsx) and the phone's quick view (quick/PackagesQuick.tsx) both show: the words for
 * when and where, and the pass held up to the kiosk. Neither loads the 3D.
 */

const day = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
/** "today, 1:10 PM", "yesterday, 4:45 PM", "Mon, 9:00 AM", and past the week "Dec 3, 9:00 AM". */
export function whenText(at: number, now: number): string {
  const d = sameDay(at, now) ? "today" : sameDay(at, now - 86_400_000) ? "yesterday" : Math.abs(now - at) < 6 * 86_400_000 ? day.format(at) : date.format(at);
  return `${d}, ${clock.format(at)}`;
}

export const spotOf = (p: ShelfPackage) => (p.spot ? spotText(p.spot) : "A package");
export const atKiosk = (p: ShelfPackage) => (!p.kiosk ? "" : p.spot?.kind === "room" ? `Code goes in at Kiosk ${p.kiosk}` : `Kiosk ${p.kiosk}`);

/** How a package left, as sure as it is known. */
export function clearedText(p: ShelfPackage, now: number): string {
  const c = p.cleared;
  if (!c) return "";
  if (c.how === "quiet") return `Looks picked up by ${whenText(c.at, now)}: no reminder came`;
  if (c.returned) return `No longer in the locker since ${whenText(c.at, now)}`;
  return `Picked up ${whenText(c.at, now)}`;
}

const DAY = 86_400_000;
/** The past packages by the week they came, newest first. A week starts on Sunday. */
export function weeksOf(had: readonly ShelfPackage[], now: number): { name: string; packages: ShelfPackage[] }[] {
  const start = (at: number) => {
    const d = new Date(at);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay()).getTime();
  };
  const out: { at: number; name: string; packages: ShelfPackage[] }[] = [];
  for (const p of [...had].sort((a, b) => b.deliveredAt - a.deliveredAt)) {
    const at = start(p.deliveredAt);
    // Rounded: a week with a clock change in it is an hour off seven days.
    const ago = Math.round((start(now) - at) / (7 * DAY));
    const last = out.at(-1);
    if (last?.at === at) last.packages.push(p);
    else out.push({ at, name: ago <= 0 ? "This week" : ago === 1 ? "Last week" : `Week of ${date.format(at)}`, packages: [p] });
  }
  return out.map(({ name, packages }) => ({ name, packages }));
}

/** Who brought them, most first: "Amazon 14, USPS 6, UPS 2". */
export function carriersText(had: readonly ShelfPackage[]): string {
  const n = new Map<string, number>();
  for (const p of had) n.set(p.carrier || "Other", (n.get(p.carrier || "Other") ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([c, k]) => `${c} ${k}`).join(", ");
}

/** What the free days come to: until when, and what each one after costs. */
export function feeText(p: ShelfPackage, now: number): string {
  if (isHeld(p, now)) {
    const said = p.fee !== null ? `. The lockers' last email still said $${p.fee}` : "";
    return `${p.hold!.by === "hand" ? "Vacation mode is on" : `Vacation mode keeps it free until ${whenText(feeAt(p), now)}`}${said}`;
  }
  const end = whenText(feeAt(p), now), more = p.rate ? `$${p.rate} a day` : "";
  return feeClock(p, now).tone === "fee" ? `${more ? `${more} since` : "Free pickup ended"} ${end}` : `Pick it up by ${end}${more ? `, then ${more}` : ""}`;
}

/* ── away from home ── */

const wall = (at: number, timeZone?: string) => new Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "short", timeStyle: "short" }).format(at);
/** Whether this device's clock isn't the one at home, which is how the page knows he is somewhere else. */
export const awayNow = (now: number, zone?: string): boolean => wall(now, zone) !== wall(now, HOME_ZONE);

const homeClock = new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: HOME_ZONE });
/** What to send whoever picks one up for him. The building isn't named: they know it, and a message can be passed on. */
export function passText(p: ShelfPackage, now: number): string {
  const where = p.spot?.kind === "room" ? `It's in the package room. The code goes in at Kiosk ${p.kiosk}.` : `It's in ${spotOf(p).toLowerCase()}${p.kiosk ? ` at Kiosk ${p.kiosk}` : ""}.`;
  return `Could you pick up a package for me? ${where} Type ${spaced(p.code ?? "")} on the locker screen.${feeAt(p) > now && !isHeld(p, now) ? ` It's free until ${homeClock.format(feeAt(p))}.` : ""}`;
}

/** Hands the words to the phone's own share sheet, or to the clipboard where there is none, and says which. */
export async function sendPass(p: ShelfPackage): Promise<"shared" | "copied" | "no"> {
  const text = passText(p, Date.now());
  try {
    if (navigator.share) {
      await navigator.share({ text });
      return "shared";
    }
    await navigator.clipboard.writeText(text);
    return "copied";
  } catch {
    return "no";
  }
}

/* ── on the way ── */

const items = (n: number) => (n === 1 ? "1 item" : `${n} items`);
/** "2 items: Adhesives, Fasteners"; an eBay title stands alone. */
export const insideText = (i: Inside): string => (!i.what ? items(i.count) : i.count === 1 ? i.what : `${items(i.count)}: ${i.what}`);

const weekday = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
/** When a shipment is due, as the shop's mail put it: "Today, 1:45 PM to 5:45 PM", "Tomorrow", "Saturday", "Jan 4". */
export function dueText(t: Trip, now: number): string {
  if (t.stage === "delivered") return `Delivered ${whenText(t.at, now)}`;
  if (!t.due) return t.stage === "out" ? "Out for delivery" : "No day given";
  const days = Math.round((Date.parse(t.due) - Date.parse(homeDay(now))) / DAY);
  const name = (Math.abs(days) < 7 ? weekday : monthDay).format(Date.parse(t.due));
  if (days < 0) return `Was due ${name}`;
  return `${days === 0 ? "Today" : days === 1 ? "Tomorrow" : name}${t.hours ? `, ${t.hours}${awayNow(now) ? " home time" : ""}` : ""}`;
}

/** How many are due today at home. */
export const dueToday = (trips: readonly Trip[], now: number): number => trips.filter((t) => t.stage !== "delivered" && t.due === homeDay(now)).length;

/** The list's own line: "3 today, 2 later". */
export function wayCount(trips: readonly Trip[], now: number): string {
  const coming = trips.filter((t) => t.stage !== "delivered"), today = dueToday(trips, now);
  const later = coming.length - today;
  return [today && `${today} today`, later && `${later} ${today ? "later" : "coming"}`, !coming.length && "delivered elsewhere"].filter(Boolean).join(", ");
}

/** What the shops' mail says is coming. Each has its own rail: shipped, out for delivery, here. */
export function OnWay({ trips, now, open }: { trips: readonly Trip[]; now: number; open: boolean }) {
  if (!trips.length) return null;
  return (
    <details className="pk-had pk-way" open={open || undefined}>
      <summary>
        On the way <small>{wayCount(trips, now)}</small>
      </summary>
      <ul>
        {trips.map((t) => (
          <li key={t.key}>
            <CarrierMark name={t.shop} />
            <span className="pk-wayIn" data-stage={t.stage}>
              <Private>{t.what || `${t.shop} order`}</Private>
              <small>
                {dueText(t, now)}
                {t.stage === "delivered" ? ", but no locker notice came. Try the mailbox or the front desk." : ` · ${t.shop}${t.count > 1 ? `, ${items(t.count)}` : ""}`}
              </small>
              <i className="pk-rail" role="img" aria-label={t.stage === "out" ? "Out for delivery" : t.stage === "shipped" ? "Shipped" : "Delivered"} />
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

const homeDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: HOME_ZONE });
/** Where vacation mode stands, and who says so. */
export function vacationText(v: Pick<ShelfView, "vacation" | "vacationRead">, now: number): string {
  const a = v.vacation;
  if (a?.by === "account" && a.end !== null) return now < a.start ? `Starts ${homeDate.format(a.start)}, from your Parcel Pending account` : `Until ${homeDate.format(a.end)}, from your Parcel Pending account`;
  if (a) return "On, as you said. No fee warnings";
  return v.vacationRead === "ok" ? "Off, says your Parcel Pending account" : "Parcel Pending hasn't told the Desk. Switch it on here if it's on";
}

/** What the page can say about pickups, in one line. */
export function accountLine(v: ShelfView, now: number): string {
  const a = v.account;
  if (a.state === "ok" && a.okAt !== null) return `Connected to Parcel Pending, last read ${whenText(a.okAt, now)}${a.found ? `: ${a.found.waiting} waiting, ${a.found.collected} picked up in the past 30 days` : ""}`;
  if (a.state === "failing") return `The parcel account isn't answering${a.okAt ? ` (last checked ${whenText(a.okAt, now)})` : ""}, so pickups aren't confirmed`;
  if (a.state === "refused") return "The parcel account turned the sign-in down. Sign in again to confirm pickups";
  return "Pickups aren't confirmed: they clear when a daily reminder stops coming";
}

export function Barcode({ code }: { code: string }) {
  const { bars, width } = barsOf(code);
  return (
    <svg className="pk-bars" viewBox={`-10 0 ${width + 20} 40`} preserveAspectRatio="none" role="img" aria-label="Pickup barcode">
      {bars.map(([x, w]) => (
        <rect key={x} x={x} width={w} height="40" />
      ))}
    </svg>
  );
}

/**
 * The whole screen as the pass: white, the barcode as wide as the phone, kept awake while it is up. `all` are the codes for
 * this kiosk: a swipe or Next brings another up, and Got it goes on to the next by itself.
 */
export function Kiosk({ p, all, busy, note, onShow, onGot, onClose }: { p: ShelfPackage; all: readonly ShelfPackage[]; busy: boolean; note: string | null; onShow: (p: ShelfPackage) => void; onGot: () => void; onClose: () => void }) {
  const at = all.indexOf(p);
  const step = (by: number) => {
    const to = all[(at + by + all.length) % all.length];
    if (to && to !== p) onShow(to);
  };
  const from = useRef<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    box.current?.querySelector("button")?.focus();
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    void navigator.wakeLock?.request("screen").then((l) => (gone ? void l.release() : (lock = l))).catch(() => undefined);
    // Captured, so Escape puts the pass away and not the whole page.
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", key, true);
    return () => {
      gone = true;
      void lock?.release().catch(() => undefined);
      window.removeEventListener("keydown", key, true);
      was?.focus();
    };
  }, [onClose]);
  return (
    <div className="pk-kiosk" role="dialog" aria-modal="true" aria-label="Pickup code" ref={box} onTouchStart={(e) => void (from.current = e.touches.length === 1 ? e.touches[0]!.clientX : null)} onTouchEnd={(e) => {
      const by = e.changedTouches[0]!.clientX - (from.current ?? e.changedTouches[0]!.clientX);
      from.current = null;
      if (Math.abs(by) > 60) step(by < 0 ? 1 : -1);
    }}>
      <button type="button" className="pk-x" onClick={onClose} aria-label="Close">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 5l14 14M19 5L5 19" />
        </svg>
      </button>
      <p className="pk-kPlace">
        <Private>{spotOf(p)}</Private>
        <span>{atKiosk(p)}</span>
      </p>
      {all.length > 1 && (
        <p className="pk-kOf" aria-live="polite">
          {at + 1} of {all.length} at this kiosk
        </p>
      )}
      <Private as="div" block className="pk-kCode" key={p.id}>
        <Barcode code={p.code ?? ""} />
        <strong>{spaced(p.code ?? "")}</strong>
      </Private>
      <p className="pk-kHint">Tap or scan it at the locker screen.</p>
      {note && (
        <p className="pk-kHint" role="status">
          {note}
        </p>
      )}
      <div className="pk-kActs">
        <button type="button" className="pk-btn is-dark" disabled={busy} onClick={onGot}>
          Got it
        </button>
        {all.length > 1 && (
          <button type="button" className="pk-btn is-line" onClick={() => step(1)}>
            Next code
          </button>
        )}
      </div>
    </div>
  );
}
