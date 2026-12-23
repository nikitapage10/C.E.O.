import { useEffect, useRef } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { barsOf, spaced } from "./barcode.ts";
import { spotText, type ShelfPackage, type ShelfView } from "./packages.ts";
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
  const d = sameDay(at, now) ? "today" : sameDay(at, now - 86_400_000) ? "yesterday" : now - at < 6 * 86_400_000 ? day.format(at) : date.format(at);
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

/** The whole screen as the pass: white, the barcode as wide as the phone, kept awake while it is up. */
export function Kiosk({ p, busy, onGot, onClose }: { p: ShelfPackage; busy: boolean; onGot: () => void; onClose: () => void }) {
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
    <div className="pk-kiosk" role="dialog" aria-modal="true" aria-label="Pickup code" ref={box}>
      <button type="button" className="pk-x" onClick={onClose} aria-label="Close">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M5 5l14 14M19 5L5 19" />
        </svg>
      </button>
      <p className="pk-kPlace">
        <Private>{spotOf(p)}</Private>
        <span>{atKiosk(p)}</span>
      </p>
      <Private as="div" block className="pk-kCode">
        <Barcode code={p.code ?? ""} />
        <strong>{spaced(p.code ?? "")}</strong>
      </Private>
      <p className="pk-kHint">Tap or scan it at the locker screen.</p>
      <button type="button" className="pk-btn is-dark" disabled={busy} onClick={onGot}>
        Got it
      </button>
    </div>
  );
}
