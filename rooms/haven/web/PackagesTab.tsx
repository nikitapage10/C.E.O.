import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useHide } from "@ceo/engine/web/hide.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { isLite } from "@ceo/engine/web/lite.ts";
import { isPhone } from "@ceo/engine/web/phone.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { spaced } from "./barcode.ts";
import { accountLine, atKiosk, carriersText, awayNow, clearedText, dueToday, feeText, insideText, Kiosk, OnWay, sendPass, spotOf, vacationText, weeksOf, whenText } from "./packageParts.tsx";
import { byFee, feeClock, loadPackages, sendPackages, spotText, vacationOn, type Package, type ShelfLoad, type ShelfPackage, type ShelfSent, type ShelfView } from "./packages.ts";
import { CarrierMark } from "./CarrierMark.tsx";
import { Parcel } from "./Parcel.tsx";
import type { PackageScene, SceneInsets } from "./packageScene.ts";
import "./packages.css";

/**
 * The Haven's package room (#1353): what waits in the building's lockers, each one a parcel to pick up and turn, with
 * the kiosk's code on its label. "Show at the kiosk" fills the screen with the barcode. What was collected clears by
 * itself from the parcel account, or from a reminder that never came, which is worded as the guess it is.
 *
 * On a phone, and in the light version, it opens on a picture of the place with a parcel in CSS before it (Parcel.tsx),
 * and "See the lobby" brings the 3D, which fades in over the picture from the same view (Nikita, 2026-12-23: quick access
 * first, a simple animation, the detailed version a tap away). The phone's quick view
 * (@ceo/desk/quick) shows this same component in a sheet.
 *
 * Passkey only. Codes are never kept in the browser, and Hide blanks the label too.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const REREAD_MS = 60_000;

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

/**
 * The lockers' vacation mode, as the account says it. When it can't be read, or reads as off and he knows better, the switch
 * is his own word: it only quiets the Desk's fee warnings and changes nothing at Parcel Pending.
 */
function VacationRow({ view, now, away, send }: { view: ShelfView; now: number; away: boolean; send: (b: Parameters<typeof sendPackages>[0]) => Promise<ShelfSent> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const v = view.vacation ?? null;
  const on = vacationOn(v, now);
  const read = v?.by === "account";
  const says = vacationText(view, now);
  const flip = async () => {
    setBusy(true);
    const r = await send({ action: "vacation", on: !on });
    setBusy(false);
    setFailed(!r.ok);
  };
  return (
    <div className="pk-vac">
      <p>
        <b>Vacation mode</b>
        <span role="status">{failed ? "That didn't save. Try again." : says}</span>
        {!on && away && (
          <a href="https://myaccount.us.parcelpending.com/login" target="_blank" rel="noreferrer">
            Set it in Parcel Pending
          </a>
        )}
      </p>
      {read && on ? <strong>On</strong> : <button type="button" className="pk-switch" role="switch" aria-checked={on} aria-label="Vacation mode is on" disabled={busy} onClick={() => void flip()} />}
    </div>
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
  const had = useMemo(() => view.packages.filter((p) => p.cleared).sort((a, b) => b.deliveredAt - a.deliveredAt), [view]);
  const [pick, setPick] = useState<string | null>(null);
  /** The kiosk whose codes are up, filling the screen. */
  const [kiosk, setKiosk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [undo, setUndo] = useState<string[]>([]);
  /** The one just taken, while its box leaves the picture. */
  const [gone, setGone] = useState<ShelfPackage | null>(null);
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
  // On a phone, and in the light version, the 3D waits to be asked for; the picture stays up until it has drawn.
  const [light, setLight] = useState(() => isPhone() || isLite());
  const fromPicture = useRef(light).current;
  const [picture, setPicture] = useState(light);
  const insets = useCallback((): SceneInsets => {
    const r = root.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect(), h = head.current?.getBoundingClientRect();
    if (!r || !p || !h) return { top: 0, right: 0, bottom: 0, left: 0 };
    const beside = p.width < r.width * 0.7;
    return beside ? { top: 0, right: r.right - p.left, bottom: 0, left: 0 } : { top: h.bottom - r.top, right: 0, bottom: Math.max(0, r.bottom - p.top), left: 0 };
  }, []);
  useEffect(() => {
    if (light) return;
    let left = false;
    let ro: ResizeObserver | null = null;
    void import("./packageScene.ts")
      .then((m) => (canvas.current ? m.PackageScene.open(canvas.current, { onPick: setPick, onDrawn: () => setGl("on") }, reduce(), fromPicture, () => !left) : null))
      .then((s) => {
        if (!s) return;
        scene.current = s;
        s.setInsets(insets());
        ro = new ResizeObserver(() => s.setInsets(insets()));
        for (const el of [root.current, panel.current, head.current]) if (el) ro.observe(el);
      })
      .catch(() => !left && setGl("none"));
    return () => {
      left = true;
      ro?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [insets, light, fromPicture]);
  useEffect(() => {
    if (gl !== "on") return;
    scene.current?.setInsets(insets());
    const t = window.setTimeout(() => setPicture(false), 650);
    return () => window.clearTimeout(t);
  }, [gl, insets]);
  useEffect(() => scene.current?.setShown(shown && kiosk === null), [shown, kiosk, gl]);
  useEffect(() => {
    scene.current?.set(
      open.map((p) => ({ id: p.id, kiosk: p.kiosk, box: p.spot?.kind === "box" ? p.spot.box : null, size: p.spot?.kind === "box" ? p.spot.size : "", code: p.code, place: p.spot ? [p.kiosk && `Kiosk ${p.kiosk}`, spotText(p.spot)].filter(Boolean).join(" · ") : "A package", carrier: p.carrier, when: whenText(p.deliveredAt, Date.now()) })),
      pickId,
      hide,
    );
  }, [open, pickId, hide, gl]);

  /* ── the hands ── */
  // Every code for the kiosk he stands at, so several come out without leaving the pass.
  const codes = kiosk === null ? [] : open.filter((p) => p.code && p.kiosk === kiosk);
  const up = codes.find((p) => p.id === pickId) ?? codes[0] ?? null;
  const show = (p: ShelfPackage) => {
    setPick(p.id);
    setKiosk(p.kiosk);
    void send({ action: "opened", ids: [p.id] });
  };
  const got = async (p: ShelfPackage) => {
    setBusy(true);
    setNote(null);
    const r = await send({ action: "picked", ids: [p.id] });
    setBusy(false);
    if (!r.ok) return setNote("That didn't save. Try again.");
    if (kiosk === null) {
      setUndo([p.id]);
      setGone(p);
      return;
    }
    setUndo((was) => [...was, p.id]);
    const next = codes[(codes.indexOf(p) + 1) % codes.length];
    if (next && next !== p) show(next);
    else setKiosk(null);
  };
  useEffect(() => {
    if (!gone) return;
    const t = window.setTimeout(() => setGone(null), reduce() ? 0 : 620);
    return () => window.clearTimeout(t);
  }, [gone]);
  const back = async (ids: string[]) => {
    setBusy(true);
    const r = await send({ action: "undo", ids });
    setBusy(false);
    setUndo([]);
    if (r.ok) setPick(ids[0]!);
    else setNote("That didn't save. Try again.");
  };
  const close = useCallback(() => setKiosk(null), []);
  const fee = chosen ? feeClock(chosen, now) : null;
  // His clock isn't the one at home, and something is there or coming.
  const away = awayNow(now) && (open.length > 0 || view.onWay.some((t) => t.stage !== "delivered"));
  const today = dueToday(view.onWay, now);

  return (
    <div className="pk" ref={root} data-gl={gl} data-light={picture || undefined} data-leaving={(picture && gl === "on") || undefined} data-empty={!open.length || undefined}>
      {!light && <canvas ref={canvas} className="pk-gl" aria-hidden="true" />}
      <header className="pk-head" ref={head}>
        <div className="pk-title">
          <h2>{open.length === 0 ? "Nothing waiting" : open.length === 1 ? "One package waiting" : `${open.length} packages waiting`}</h2>
          {picture && (
            <button type="button" className="pk-3d" disabled={!light} onPointerDown={() => void import("./packageScene.ts").catch(() => undefined)} onClick={() => setLight(false)}>
              {light ? "See the lobby" : gl === "none" ? "No 3D here" : "Opening…"}
            </button>
          )}
        </div>
        {open.length > 1 && (
          <div className="pk-tabs" role="group" aria-label="Packages">
            {open.map((p) => {
              const c = feeClock(p, now);
              return (
                <button key={p.id} type="button" aria-pressed={p.id === pickId} data-tone={c.tone} onClick={() => setPick(p.id)}>
                  <CarrierMark name={p.carrier} />
                  <span>
                    <Private>{spotOf(p)}</Private>
                    <small>{c.text}</small>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </header>
      {picture && (
        <div className="pk-stage">
          <Parcel p={gone ?? chosen} going={gone !== null} />
        </div>
      )}
      <div className="pk-panel" ref={panel}>
        {chosen && fee ? (
          <section className="pk-now" aria-live="polite">
            <div className="pk-who">
              <h3>
                <Private>{spotOf(chosen)}</Private>
              </h3>
              <CarrierMark name={chosen.carrier} say />
            </div>
            <p className="pk-where">{[atKiosk(chosen), chosen.carrier && `from ${chosen.carrier}`, `in since ${whenText(chosen.deliveredAt, now)}`].filter(Boolean).join(", ")}</p>
            {chosen.inside && (
              <p className="pk-inside">
                Probably <Private>{insideText(chosen.inside)}</Private>
              </p>
            )}
            <p className="pk-fee" data-tone={fee.tone}>
              <b>{fee.text}</b>
              <span>{feeText(chosen, now)}</span>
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
                <button type="button" className="pk-btn" onClick={() => (setUndo([]), show(chosen))}>
                  Show at the kiosk
                </button>
              )}
              <button type="button" className="pk-btn is-quiet" disabled={busy} onClick={() => void got(chosen)}>
                Got it
              </button>
            </div>
            {chosen.code && (
              <button type="button" className="pk-link pk-send" onClick={() => void sendPass(chosen).then((r) => r === "copied" && setNote("Copied. Paste it to whoever is picking it up."))}>
                Have someone else pick it up
              </button>
            )}
          </section>
        ) : (
          <p className="pk-where">{view.ready ? today > 0 ? `${today === 1 ? "One package is" : `${today} packages are`} due today. A locker opens here and your phone is pinged when ${today === 1 ? "it lands" : "one lands"}.` : "The lockers are shut. The next delivery opens one here and pings your phone." : "Reading the past month of parcel emails. It takes a minute."}</p>
        )}
        {(undo.length > 0 || note) && (
          <p className="pk-note" role="status">
            {note ?? (undo.length > 1 ? `${undo.length} off the shelf. ` : "Off the shelf. ")}
            {undo.length > 0 && !note && (
              <button type="button" className="pk-link" disabled={busy} onClick={() => void back(undo)}>
                Undo
              </button>
            )}
          </p>
        )}
        {(open.length > 0 || away || view.vacation) && <VacationRow view={view} now={now} away={away} send={send} />}
        <OnWay trips={view.onWay} now={now} open={!open.length} />
        {had.length > 0 && (
          <details className="pk-had">
            <summary>
              Last 30 days <small>{had.length === 1 ? "1 package" : `${had.length} packages`}</small>
            </summary>
            <div className="pk-weeks">
              <p>{carriersText(had)}</p>
              {weeksOf(had, now).map((w) => (
                <section key={w.name}>
                  <h4>{w.name}</h4>
                  <ul>
                    {w.packages.map((p) => (
                      <li key={p.id}>
                        <CarrierMark name={p.carrier} />
                        <span>
                          <Private>{[spotOf(p), p.kiosk && `Kiosk ${p.kiosk}`, p.carrier].filter(Boolean).join(" · ")}</Private>
                          {p.inside?.what && (
                            <small>
                              Probably <Private>{insideText(p.inside)}</Private>
                            </small>
                          )}
                          <small>{clearedText(p, now)}</small>
                          <small>Arrived {whenText(p.deliveredAt, now)}</small>
                        </span>
                        {p.undo && (
                          <button type="button" className="pk-link" disabled={busy} onClick={() => void back([p.id])}>
                            Still there
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          </details>
        )}
        {foot ?? <Account view={view} now={now} send={send} />}
      </div>
      {up && <Kiosk p={up} all={codes} busy={busy} note={note} onShow={show} onGot={() => void got(up)} onClose={close} />}
    </div>
  );
}
