import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useHide } from "@ceo/engine/web/hide.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { barsOf, spaced } from "./barcode.ts";
import { byFee, feeClock, loadPackages, sendPackages, spotText, type Package, type ShelfLoad, type ShelfPackage, type ShelfSent, type ShelfView } from "./packages.ts";
import type { PackageScene, SceneInsets } from "./packageScene.ts";
import "./packages.css";

/**
 * The Haven's package room (#1353): what waits in the building's lockers, each one a parcel to pick up and turn, with
 * the kiosk's code on its label. "Show at the kiosk" fills the screen with the barcode. What was collected clears by
 * itself from the parcel account, or from a reminder that never came, which is worded as the guess it is.
 *
 * Passkey only. Codes are never kept in the browser, and Hide blanks the label too.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const REREAD_MS = 60_000;

const day = new Intl.DateTimeFormat("en-US", { weekday: "short" });
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const clock = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
/** "today, 1:10 PM", "yesterday, 4:45 PM", "Mon, 9:00 AM", and past the week "Dec 3, 9:00 AM". */
export function whenText(at: number, now: number): string {
  const d = sameDay(at, now) ? "today" : sameDay(at, now - 86_400_000) ? "yesterday" : now - at < 6 * 86_400_000 ? day.format(at) : date.format(at);
  return `${d}, ${clock.format(at)}`;
}

const spotOf = (p: ShelfPackage) => (p.spot ? spotText(p.spot) : "A package");
const atKiosk = (p: ShelfPackage) => (!p.kiosk ? "" : p.spot?.kind === "room" ? `Code goes in at Kiosk ${p.kiosk}` : `Kiosk ${p.kiosk}`);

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

function Barcode({ code }: { code: string }) {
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
function Kiosk({ p, busy, onGot, onClose }: { p: ShelfPackage; busy: boolean; onGot: () => void; onClose: () => void }) {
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

const SIGNIN_SAYS: Record<string, string> = {
  refused: "That email and password didn't work. Nothing was kept.",
  unreachable: "Parcel Pending didn't answer. Nothing was kept; try again in a minute.",
  "not-set-up": "The private store isn't set up on this copy.",
};

/** The parcel account: typed once, sealed on the server, read only. */
function Account({ view, now, send }: { view: ShelfView; now: number; send: (b: Parameters<typeof sendPackages>[0]) => Promise<ShelfSent> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const on = view.account.state === "ok" || view.account.state === "failing";
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setNote(null);
    const r = await send({ action: "signin", login: String(data.get("login") ?? ""), password: String(data.get("password") ?? "") });
    setBusy(false);
    if (!r.ok) return setNote(SIGNIN_SAYS[r.error] ?? "That didn't go through. Try again.");
    form.reset();
    setOpen(false);
    setNote(r.view.account.state === "ok" ? "Signed in. Pickups now clear by themselves." : "Signed in, but the package list couldn't be read yet. It tries again while something is waiting.");
  };
  return (
    <section className="pk-acct" aria-label="Parcel account">
      <p>{accountLine(view, now)}.</p>
      {on ? (
        <button type="button" className="pk-link" disabled={busy} onClick={() => void send({ action: "signout" }).then((r) => setNote(r.ok ? "Signed out. The login is gone from here." : "That didn't go through. Try again."))}>
          Sign out of Parcel Pending
        </button>
      ) : open ? (
        <form onSubmit={(e) => void submit(e)}>
          <p>Your Parcel Pending login, so packages clear by themselves after pickup. It is encrypted, only ever used to read your package list, and only about twice a day while something waits.</p>
          <label>
            Email
            <input name="login" type="email" autoComplete="off" required maxLength={200} />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete="off" required maxLength={200} />
          </label>
          <div className="pk-acts">
            <button type="submit" className="pk-btn" disabled={busy}>
              {busy ? "Signing in…" : "Sign in"}
            </button>
            <button type="button" className="pk-btn is-quiet" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button type="button" className="pk-link" onClick={() => setOpen(true)}>
          Sign in to Parcel Pending
        </button>
      )}
      {note && (
        <p role="status" className="pk-note">
          {note}
        </p>
      )}
    </section>
  );
}

export function PackagesTab({ onCount }: { onCount?: (n: number) => void }) {
  const [load, setLoad] = useState<ShelfLoad>({ state: "idle" });
  const refresh = useCallback(async () => {
    const l = await loadPackages();
    if (l.state === "out") return useDeskAuth.getState().lost();
    setLoad((cur) => (l.state === "failed" && cur.state === "ready" ? cur : l));
  }, []);
  const send = useCallback(async (body: Parameters<typeof sendPackages>[0]) => {
    const r = await sendPackages(body);
    if (r.ok) setLoad({ state: "ready", view: r.view });
    else if (r.error === "out") useDeskAuth.getState().lost();
    return r;
  }, []);
  useEffect(() => {
    void refresh();
    const seen = () => document.visibilityState === "visible" && void refresh();
    const t = window.setInterval(seen, REREAD_MS);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [refresh]);
  const n = load.state === "ready" ? load.view.packages.filter((p) => !p.cleared).length : null;
  useEffect(() => void (n !== null && onCount?.(n)), [n, onCount]);
  if (load.state !== "ready") {
    return (
      <div className="pk pk-plain">
        <p>{load.state === "off" ? "The package room isn't set up on this copy of the Desk." : load.state === "failed" ? "The package room didn't load. It tries again by itself in a minute." : "Opening the package room…"}</p>
      </div>
    );
  }
  return <PackageRoom view={load.view} send={send} />;
}

/** The room itself, from a view: the page's, or a preview's samples. */
export function PackageRoom({ view, send, foot }: { view: ShelfView; send: (b: Parameters<typeof sendPackages>[0]) => Promise<ShelfSent>; foot?: ReactNode }) {
  const now = Date.now();
  const hide = useHide((s) => s.on);
  const shown = useRoomShown();
  const open = useMemo(() => view.packages.filter((p) => !p.cleared).sort((a, b) => byFee(a as unknown as Package, b as unknown as Package)), [view]);
  const had = useMemo(() => view.packages.filter((p) => p.cleared).sort((a, b) => b.cleared!.at - a.cleared!.at), [view]);
  const [pick, setPick] = useState<string | null>(null);
  const [kiosk, setKiosk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const chosen = open.find((p) => p.id === pick) ?? open[0] ?? null;
  const pickId = chosen?.id ?? null;

  /* ── the stage ── */
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const scene = useRef<PackageScene | null>(null);
  const [gl, setGl] = useState<"idle" | "on" | "none">("idle");
  const insets = useCallback((): SceneInsets => {
    const r = root.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect(), h = head.current?.getBoundingClientRect();
    if (!r || !p || !h) return { top: 0, right: 0, bottom: 0, left: 0 };
    const beside = p.width < r.width * 0.7;
    return beside ? { top: 0, right: r.right - p.left, bottom: 0, left: 0 } : { top: h.bottom - r.top, right: 0, bottom: Math.max(0, r.bottom - p.top), left: 0 };
  }, []);
  useEffect(() => {
    let gone = false;
    let ro: ResizeObserver | null = null;
    void import("./packageScene.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const s = new m.PackageScene(canvas.current, { onPick: setPick }, reduce());
        scene.current = s;
        s.setInsets(insets());
        ro = new ResizeObserver(() => s.setInsets(insets()));
        for (const el of [root.current, panel.current, head.current]) if (el) ro.observe(el);
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      ro?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [insets]);
  useEffect(() => scene.current?.setShown(shown && !kiosk), [shown, kiosk, gl]);
  useEffect(() => {
    scene.current?.set(
      open.map((p) => ({ id: p.id, kiosk: p.kiosk, box: p.spot?.kind === "box" ? p.spot.box : null, size: p.spot?.kind === "box" ? p.spot.size : "", code: p.code, place: p.spot ? [p.kiosk && `Kiosk ${p.kiosk}`, spotText(p.spot)].filter(Boolean).join(" · ") : "A package", carrier: p.carrier, when: whenText(p.deliveredAt, Date.now()) })),
      pickId,
      hide,
    );
  }, [open, pickId, hide, gl]);

  /* ── the hands ── */
  const got = async (p: ShelfPackage) => {
    setBusy(true);
    setNote(null);
    const r = await send({ action: "picked", ids: [p.id] });
    setBusy(false);
    if (!r.ok) return setNote("That didn't save. Try again.");
    setKiosk(false);
    setUndo(p.id);
  };
  const back = async (id: string) => {
    setBusy(true);
    const r = await send({ action: "undo", ids: [id] });
    setBusy(false);
    setUndo(null);
    if (r.ok) setPick(id);
    else setNote("That didn't save. Try again.");
  };
  const close = useCallback(() => setKiosk(false), []);
  const show = (p: ShelfPackage) => {
    setKiosk(true);
    void send({ action: "opened", ids: [p.id] });
  };
  const fee = chosen ? feeClock(chosen, now) : null;

  return (
    <div className="pk" ref={root} data-gl={gl} data-empty={!open.length || undefined}>
      <canvas ref={canvas} className="pk-gl" aria-hidden="true" />
      <header className="pk-head" ref={head}>
        <h2>{open.length === 0 ? "Nothing waiting" : open.length === 1 ? "One package waiting" : `${open.length} packages waiting`}</h2>
        {open.length > 1 && (
          <div className="pk-tabs" role="group" aria-label="Packages">
            {open.map((p) => {
              const c = feeClock(p, now);
              return (
                <button key={p.id} type="button" aria-pressed={p.id === pickId} data-tone={c.tone} onClick={() => setPick(p.id)}>
                  <Private>{spotOf(p)}</Private>
                  <small>{c.text}</small>
                </button>
              );
            })}
          </div>
        )}
      </header>
      <div className="pk-panel" ref={panel}>
        {chosen && fee ? (
          <section className="pk-now" aria-live="polite">
            <h3>
              <Private>{spotOf(chosen)}</Private>
            </h3>
            <p className="pk-where">{[atKiosk(chosen), chosen.carrier && `from ${chosen.carrier}`, `in since ${whenText(chosen.deliveredAt, now)}`].filter(Boolean).join(", ")}</p>
            <p className="pk-fee" data-tone={fee.tone}>
              <b>{fee.text}</b>
              <span>{fee.tone === "fee" ? `Free pickup ended ${whenText(chosen.deliveredAt + chosen.freeDays * 86_400_000, now)}` : `Pick it up by ${whenText(chosen.deliveredAt + chosen.freeDays * 86_400_000, now)}`}</span>
            </p>
            {/* The label carries the code; without the 3D it is written out. */}
            {chosen.code && gl !== "none" ? null : chosen.code ? (
              <Private as="p" className="pk-code">
                {spaced(chosen.code)}
              </Private>
            ) : (
              <p>This one's email didn't read cleanly. Its code is in the email from Parcel Pending.</p>
            )}
            <div className="pk-acts">
              {chosen.code && (
                <button type="button" className="pk-btn" onClick={() => show(chosen)}>
                  Show at the kiosk
                </button>
              )}
              <button type="button" className="pk-btn is-quiet" disabled={busy} onClick={() => void got(chosen)}>
                Got it
              </button>
            </div>
          </section>
        ) : (
          <p className="pk-where">{view.ready ? "The lockers are shut. The next delivery opens one here and pings your phone." : "Reading the past month of parcel emails. It takes a minute."}</p>
        )}
        {(undo || note) && (
          <p className="pk-note" role="status">
            {note ?? "Off the shelf. "}
            {undo && !note && (
              <button type="button" className="pk-link" disabled={busy} onClick={() => void back(undo)}>
                Undo
              </button>
            )}
          </p>
        )}
        {had.length > 0 && (
          <details className="pk-had">
            <summary>
              Last 30 days <small>{had.length === 1 ? "1 package" : `${had.length} packages`}</small>
            </summary>
            <ul>
              {had.map((p) => (
                <li key={p.id}>
                  <span>
                    <Private>{[spotOf(p), p.kiosk && `Kiosk ${p.kiosk}`, p.carrier].filter(Boolean).join(" · ")}</Private>
                    <small>{clearedText(p, now)}</small>
                    <small>Arrived {whenText(p.deliveredAt, now)}</small>
                  </span>
                  {p.undo && (
                    <button type="button" className="pk-link" disabled={busy} onClick={() => void back(p.id)}>
                      Still there
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
        {foot ?? <Account view={view} now={now} send={send} />}
      </div>
      {kiosk && chosen?.code && <Kiosk p={chosen} busy={busy} onGot={() => void got(chosen)} onClose={close} />}
    </div>
  );
}
