import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { askHere, roamsHere, useOutside } from "@ceo/engine/web/home/outside.ts";
import { setLiteChoice, useLite, useLiteChoice, type LiteChoice } from "@ceo/engine/web/lite.ts";
import { useHide } from "@ceo/engine/web/hide.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { loadPhones, type PhonesView } from "@ceo/desk/haven.ts";
import { loadGoogle, startHome, useHome, type HavenGoogle } from "@ceo/desk/homeDevices.ts";
import { handsFreeOff, handsFreeOn, handsFreeSupported, useRoomMic } from "@ceo/desk/roomvoice/roomVoice.ts";
import { PlanWatch } from "@ceo/desk/skippy/PlanWatch.tsx";
import { useSystems } from "../../../../apps/world/src/systems.ts";
import { actionOf, houseRows, HOUSE_LINKS, mtTime, quietBands, until, type Run } from "../../data/controls.ts";
import { loadKeys, type KeysView } from "../../data/keys.ts";
import { KIND_WORD, type Belt, type ToolKind } from "../../data/toolbelt.ts";
import { startEmail, useBreakers, useEmail, type BreakerSpec } from "../ControlsPage.tsx";
import { AudibleSetup, GoogleLinks, HAVEN_RESULT, KrogerSetup, PetSetup, RoborockSetup } from "../HouseSetup.tsx";
import { KeysPanel } from "../KeysPanel.tsx";
import { PhonesPanel } from "../PhonesPanel.tsx";
import { useRuns } from "../SettingsPanel.tsx";
import { useToolbelt } from "../ToolsPanel.tsx";
import { ago, PAL, Pnl, RED, Seg, tip } from "./ui.tsx";
import "./control-desk.css";

/**
 * Controls' working half (#1365): what can be switched, what runs on its own, and four doors (Keys, Phones, Accounts,
 * Skippy's tools). Each door says where it stands, and opens one drawer over the page, never a second page inside it.
 * It replaced the "Switches, keys, phones and every panel" fold, which dropped the whole old Controls page in here.
 */

export type Door = "keys" | "phones" | "accounts" | "tools";

const DOOR_FOR: Record<string, Door> = { "ct-keys": "keys", "ct-phones": "phones", "ct-house": "accounts", "ct-links": "accounts", "ct-tools": "tools" };
const SCROLL_FOR: Record<string, string> = { "ct-breakers": "cdk-switches", "ct-settings": "cdk-switches", "ct-meters": "cdk-caps" };
const HOUSE_IDS = new Set<string>(HOUSE_LINKS.map((l) => l.id));

/** Where an address on Controls lands: a drawer, or a panel to scroll to. Every older link in keeps working. */
export function landing(hash: string, search: string): { door: Door } | { scroll: string } | null {
  const h = hash.replace(/^#/, "");
  if (DOOR_FOR[h]) return { door: DOOR_FOR[h] };
  if (SCROLL_FOR[h]) return { scroll: SCROLL_FOR[h] };
  if (h.startsWith("link-")) {
    const id = h.slice(5);
    const kind = actionOf(id).kind;
    if (kind === "key") return { door: "keys" };
    if (kind === "gmail" || HOUSE_IDS.has(id)) return { door: "accounts" };
    return { scroll: "cdk-needs" };
  }
  const q = new URLSearchParams(search);
  return q.get("haven") || q.get("kroger") ? { door: "accounts" } : null;
}

/* ── switches ── */

function Toggle({ name, on, onFlip, busy }: { name: string; on: boolean; onFlip?: () => void; busy?: boolean }) {
  return (
    <button type="button" role="switch" className={`tg${on ? " on" : ""}${onFlip ? "" : " lock"}`} aria-checked={on} aria-label={name} disabled={!onFlip || busy} onClick={onFlip}>
      <em />
    </button>
  );
}

function SwitchRow({ name, line, state, children }: { name: string; line: string; state?: string; children: ReactNode }) {
  return (
    <div className="cdk-sw">
      <div>
        <b>{name}</b>
        <p>{line}</p>
        {state ? <small>{state}</small> : null}
      </div>
      {children}
    </div>
  );
}

const LIGHT: [LiteChoice, string][] = [["auto", "Auto"], ["on", "Light"], ["off", "Full"]];

const SKY_FROM = { device: "Where your phone or laptop says you are, to the nearest town.", trip: "The place of today's trip.", clock: "Your phone's time zone, so it is that zone's main city.", home: "Home." };

/** Whose sky the pages show (#1386), and the one tap that makes it exact. The browser asks the first time. */
function SkyRow({ signedIn }: { signedIn: boolean }) {
  const { here } = useOutside(false);
  const [said, setSaid] = useState<"" | "wait" | "no">("");
  const can = signedIn && roamsHere();
  return (
    <SwitchRow
      name="Weather and daylight" line="Every page shows the sky over the place you are in. The Haven always shows your home's."
      state={said === "no" ? "This browser isn't sharing its location. Allow it for this site in the browser's settings." : `Now from: ${here ? SKY_FROM[here.by] : "nothing read yet."}${!can && signedIn ? " Set the exact town from your phone." : ""}`}
    >
      {can && (
        <div className="sgm">
          <button type="button" disabled={said === "wait"} onClick={() => (setSaid("wait"), void askHere().then((ok) => setSaid(ok ? "" : "no")))}>
            Use my town
          </button>
        </div>
      )}
    </SwitchRow>
  );
}

function Switches({ breakers, signedIn }: { breakers: BreakerSpec[]; signedIn: boolean }) {
  const hide = useHide((s) => s.on);
  const toggleHide = useHide((s) => s.toggle);
  const hf = useRoomMic((s) => s.hf === "on");
  const lite = useLite();
  const choice = useLiteChoice();
  const canListen = signedIn && handsFreeSupported();
  return (
    <div id="cdk-switches">
      <Pnl title="Switches" sub="flip one and it takes effect straight away" a={PAL.gold}>
        {breakers
          .filter((b) => b.kind === "switch")
          .map((b) => (
            <SwitchRow key={b.id} name={b.name} line={b.line} state={b.note || b.changed}>
              <Toggle name={b.name} on={b.on === true} onFlip={b.flip} busy={b.busy} />
            </SwitchRow>
          ))}
        <SwitchRow name="Hide personal details" line="Veils every private value, for showing the Desk to someone." state="Shift+H does the same on any page.">
          <Toggle name="Hide personal details" on={hide} onFlip={toggleHide} />
        </SwitchRow>
        <SwitchRow name="Hands-free" line="Keeps listening from page to page until you stop it." state={canListen ? "The top bar shows who is listening." : signedIn ? "This browser can't listen." : "Sign in to switch it."}>
          <Toggle name="Hands-free" on={hf} onFlip={canListen ? () => (hf ? handsFreeOff() : handsFreeOn()) : undefined} />
        </SwitchRow>
        <SwitchRow name="Light version" line="Holds the 3D scenes still on a machine that struggles." state={`This device only. ${lite ? "Light" : "Full"} right now.`}>
          <div className="sgm" role="group" aria-label="Light version">
            {LIGHT.map(([id, name]) => (
              <button key={id} type="button" className={choice === id ? "on" : ""} aria-pressed={choice === id} onClick={() => choice !== id && (setLiteChoice(id), window.location.reload())}>
                {name}
              </button>
            ))}
          </div>
        </SwitchRow>
        <SkyRow signedIn={signedIn} />
        <PlanWatch className="cdk-plan" />
      </Pnl>
    </div>
  );
}

/* ── what runs on its own ── */

const DAY = 86_400_000;

function NextDay({ runs, now }: { runs: Run[]; now: number }) {
  const at = (t: number) => `${(Math.min(1, Math.max(0, (t - now) / DAY)) * 100).toFixed(2)}%`;
  return (
    <div className="cdk-day" role="img" aria-label="The next 24 hours: when pings are quiet and when each job runs next">
      <div className="cdk-day-t">
        {quietBands(now, DAY).map(([a, b]) => (
          <span key={a} className="q" style={{ left: at(a), width: `${(((b - a) / DAY) * 100).toFixed(2)}%` }} {...tip({ t: "Pings are quiet", foot: `${mtTime(a)} to ${mtTime(b)}` })} />
        ))}
        {runs
          .filter((r) => r.at < now + DAY)
          .map((r) => (
            <i key={r.key} style={{ left: at(r.at) }} {...tip({ t: r.what, foot: `${mtTime(r.at)} · ${r.who}` })} />
          ))}
      </div>
      <div className="cdk-day-x">
        {[0, 6, 12, 18].map((h) => (
          <span key={h}>{h ? mtTime(now + h * 3_600_000).replace(/:\d\d/, "") : "now"}</span>
        ))}
        <span>+24 h</span>
      </div>
    </div>
  );
}

function RunsItself({ breakers }: { breakers: BreakerSpec[] }) {
  const { now, runs } = useRuns(15_000);
  const by = (id: string) => breakers.find((b) => b.id === id);
  const quiet = by("quiet"), auto = by("auto"), party = by("party");
  return (
    <Pnl title="Runs by itself" sub="the next 24 hours · shaded is quiet, each mark a job" a={PAL.sky}>
      <NextDay runs={runs} now={now} />
      <ul className="cdk-runs">
        {runs.slice(0, 5).map((r) => (
          <li key={r.key}>
            <b>{r.what}</b>
            <small>{r.who}</small>
            <span title={mtTime(r.at)}>{until(r.at, now)}</span>
          </li>
        ))}
      </ul>
      <p className="cdk-h">Standing rules</p>
      <ul className="cdk-runs is-rules">
        {[quiet, auto, party].map((b) =>
          b ? (
            <li key={b.id}>
              <b>{b.name}</b>
              <small>{b.line}</small>
              <span className={b.on ? "on" : ""}>{b.id === "quiet" ? (b.on ? "Quiet now" : "Open now") : b.on ? "On" : "Off"}</span>
            </li>
          ) : null,
        )}
      </ul>
    </Pnl>
  );
}

/* ── the doors ── */

/** Gmail as the Systems feed reads it: live, down, or not connected. */
const useGmail = (): Acct["state"] => {
  const s = useSystems((x) => x.links.find((l) => l.id === "gmail")?.state ?? "off");
  return s === "slow" ? "ok" : s;
};

type Acct = { name: string; state: "ok" | "off" | "down" };

function useAccounts(signedIn: boolean, tick: number): Acct[] | null {
  const [g, setG] = useState<HavenGoogle | null>(null);
  const pub = useHome((s) => s.pub);
  const mail = useGmail();
  useEffect(() => startHome(), []);
  useEffect(() => startEmail(), []);
  useEffect(() => {
    if (!signedIn) return setG(null);
    let live = true;
    void loadGoogle().then((v) => live && setG(v));
    return () => {
      live = false;
    };
  }, [signedIn, tick]);
  return useMemo(() => {
    if (!signedIn || (!pub && !g)) return null;
    const grant = (x?: { connected: boolean; refused: boolean }): Acct["state"] => (x?.connected ? "ok" : x?.refused ? "down" : "off");
    const house = houseRows(pub?.vendors ?? null, pub?.links ?? null).map((r): Acct => {
      // Google's own answer is the fresher one for its two links.
      const own = r.id === "nest" ? g?.nest : r.id === "tasks" ? g?.tasks : undefined;
      return { name: r.label, state: own ? grant(own) : r.state === "ok" || r.state === "slow" ? "ok" : r.state };
    });
    return [{ name: "Gmail", state: mail }, { name: "Google Calendar", state: grant(g?.calendar) }, { name: "YouTube", state: grant(g?.youtube) }, ...house];
  }, [signedIn, pub, g, mail]);
}

const TONE: Record<Acct["state"], string> = { ok: PAL.teal, off: "#4a4740", down: RED };

function DoorCard({ id, name, big, of, line, mark, a, onOpen }: { id: Door; name: string; big: string; of?: string; line: string; mark: ReactNode; a: string; onOpen: (d: Door) => void }) {
  return (
    <button type="button" className="cd cdk-door" data-door={id} aria-haspopup="dialog" style={{ "--a": a } as CSSProperties} onClick={() => onOpen(id)}>
      <i className="gw" />
      <span className="cdk-dn">
        {name}
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
      <span className="cdk-db">
        {big}
        {of ? <small> / {of}</small> : null}
      </span>
      <span className="cdk-dm">{mark}</span>
      <span className="cdk-dl">{line}</span>
    </button>
  );
}

const Pips = ({ items }: { items: { name: string; col: string; say: string }[] }) => (
  <span className="cdk-pips">
    {items.map((x) => (
      <i key={x.name} style={{ background: x.col }} {...tip({ t: x.name, foot: x.say })} />
    ))}
  </span>
);

/* ── the drawer ── */

const TITLE: Record<Door, [string, string]> = {
  keys: ["Keys", "Paste a new one and it goes straight to the vault. Nothing here can read a key back."],
  phones: ["Phones", "Each phone gets its own key for the Skippy shortcut on its Action Button."],
  accounts: ["Connected accounts", "What C.E.O. is signed in to on your behalf. Disconnect one and it stops reading at once."],
  tools: ["Skippy's tools", "Everything he can do from a chat, room by room."],
};

function Drawer({ door, onClose, children }: { door: Door; onClose: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab" || !panel.current) return;
      const f = [...panel.current.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select, summary")].filter((x) => x.offsetParent);
      const first = f[0], last = f[f.length - 1];
      const at = document.activeElement;
      if (e.shiftKey ? at === first || at === panel.current : at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      back?.focus?.();
    };
  }, []);
  const [title, sub] = TITLE[door];
  // Out of the page: its panels blur and slide, and a fixed drawer inside one would be pinned to that panel.
  return createPortal(
    <div className="b3d cdk">
      <div className="cdk-scrim" onClick={onClose} aria-hidden="true" />
      <div className="cdk-dr" role="dialog" aria-modal="true" aria-label={title} ref={panel} tabIndex={-1}>
        <header>
          <div>
            <h2>{title}</h2>
            <p>{sub}</p>
          </div>
          <button type="button" className="cdk-x" onClick={onClose} aria-label="Close">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /></svg>
          </button>
        </header>
        <div className="cdk-body">{children}</div>
      </div>
    </div>,
    document.querySelector(".desk") ?? document.body,
  );
}

function GmailRow() {
  const view = useEmail((s) => s.view);
  const busy = useEmail((s) => s.busy);
  const error = useEmail((s) => s.error);
  const state = useGmail();
  const on = state === "ok";
  const flip = () => {
    const st = useEmail.getState();
    if (!on) return void st.connect();
    if (window.confirm("Disconnect Gmail? The email agent stops reading until you connect it again.")) void st.disconnect();
  };
  return (
    <div className="hd-connect">
      <p>
        <b>Gmail</b> {on ? "The email agent reads it." : state === "down" ? "It stopped answering." : "Not connected."}
        {view?.canConnect ? (
          <button type="button" disabled={busy} onClick={flip}>
            {on ? "Disconnect" : state === "down" ? "Reconnect Gmail" : "Connect Gmail"}
          </button>
        ) : null}
      </p>
      {error ? <small role="status">{error}</small> : null}
    </div>
  );
}

function Accounts() {
  const [said] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    return q.get("kroger") ? null : (HAVEN_RESULT[q.get("haven") ?? ""] ?? null);
  });
  return (
    <>
      {said ? <p className="cdk-said" role="status">{said}</p> : null}
      <h3>Google</h3>
      <GmailRow />
      <GoogleLinks />
      <h3>The house</h3>
      <RoborockSetup />
      <PetSetup />
      <h3>Groceries</h3>
      <KrogerSetup />
      <h3>Books</h3>
      <AudibleSetup />
    </>
  );
}

const KIND_COL: Record<ToolKind, string> = { reads: PAL.teal, changes: PAL.gold, asks: PAL.coral };
const KIND_SAY: Record<ToolKind, string> = { reads: "only looks", changes: "changes the Desk's own lists", asks: "waits for your Yes" };

function Tools({ belt }: { belt: Belt | null }) {
  if (!belt?.total) return <p className="cdk-note">{belt ? "No room has plugged its tools in." : "Reading Skippy's tools…"}</p>;
  return (
    <>
      <ul className="cdk-key">
        {(["reads", "changes", "asks"] as const).map((k) => (
          <li key={k}>
            <i style={{ background: KIND_COL[k] }} />
            <b>{belt[k]}</b> {KIND_WORD[k]} <small>{KIND_SAY[k]}</small>
          </li>
        ))}
      </ul>
      {belt.rooms.map((r) => (
        <details key={r.room} className="cdk-room">
          <summary>
            <b>{r.name}</b>
            <Pips items={r.tools.map((t) => ({ name: t.title, col: KIND_COL[t.kind], say: KIND_SAY[t.kind] }))} />
            <small>{r.tools.length}</small>
          </summary>
          <ul>
            {r.tools.map((t) => (
              <li key={t.name}>
                <i style={{ background: KIND_COL[t.kind] }} />
                <span>{t.title}</span>
                <small>{t.spoken ? "works on a call" : "Desk only"}</small>
              </li>
            ))}
          </ul>
        </details>
      ))}
      <p className="cdk-note">Anything that sends, spends or deletes waits for your Yes on the Desk, so a call never gets those. Once something from the web is in the conversation, he can only look.</p>
    </>
  );
}

/* ── the whole ── */

export function ControlDesk({ now }: { now: number }) {
  const signedIn = useDeskAuth((s) => s.auth.status === "in");
  const breakers = useBreakers(now, signedIn);
  const belt = useToolbelt();
  const [open, setOpen] = useState<Door | null>(null);
  // Read again when a drawer closes: a key may just have been set, a phone added, an account connected.
  const [tick, setTick] = useState(0);
  const [keys, setKeys] = useState<KeysView | null>(null);
  const [phones, setPhones] = useState<PhonesView | null>(null);
  const accounts = useAccounts(signedIn, tick);

  useEffect(() => {
    if (!signedIn) {
      setKeys(null);
      setPhones(null);
      return;
    }
    let live = true;
    void loadKeys().then((l) => live && setKeys(l.state === "ready" ? l.view : null));
    void loadPhones().then((l) => live && setPhones(l.state === "ready" ? l.view : null));
    return () => {
      live = false;
    };
  }, [signedIn, tick]);

  useEffect(() => {
    const go = () => {
      const to = landing(window.location.hash, window.location.search);
      if (!to) return;
      if ("door" in to) setOpen(to.door);
      else requestAnimationFrame(() => document.getElementById(to.scroll)?.scrollIntoView({ block: "center" }));
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  const close = () => {
    setOpen(null);
    setTick((t) => t + 1);
    // The address that opened it is spent, so a reload doesn't open it again and the same link works twice.
    if (landing(window.location.hash, window.location.search)) window.history.replaceState(window.history.state, "", window.location.pathname);
  };

  const live = phones?.phones.filter((p) => !p.revoked) ?? [];
  const lastUsed = live.reduce<number | null>((a, p) => (p.lastUsed ? Math.max(a ?? 0, Date.parse(p.lastUsed)) : a), null);
  const missing = keys?.keys.filter((k) => k.set === false) ?? [];
  const set = keys?.keys.filter((k) => k.set).length ?? 0;
  const ok = accounts?.filter((a) => a.state === "ok").length ?? 0;
  const down = accounts?.filter((a) => a.state === "down") ?? [];
  const wait = signedIn ? "Not answering right now." : "Sign in to see it.";

  return (
    <>
      <div className="cdk-two">
        <Switches breakers={breakers} signedIn={signedIn} />
        <RunsItself breakers={breakers} />
      </div>
      <div className="cdk-doors">
        <DoorCard
          id="keys" name="Keys" a={PAL.gold} onOpen={setOpen}
          big={keys ? String(set) : "–"} of={keys ? String(keys.keys.length) : undefined}
          line={!keys ? wait : missing.length ? `${missing.map((k) => k.label).slice(0, 2).join(", ")}${missing.length > 2 ? ` and ${missing.length - 2} more` : ""} not set` : "Every key is in the vault."}
          mark={<Pips items={(keys?.keys ?? []).map((k) => ({ name: k.label, col: k.set ? PAL.gold : k.set === false ? PAL.amber : "#4a4740", say: k.set ? "set" : k.set === false ? "not set" : "couldn't be read" }))} />}
        />
        <DoorCard
          id="accounts" name="Accounts" a={PAL.teal} onOpen={setOpen}
          big={accounts ? String(ok) : "–"} of={accounts ? String(accounts.length) : undefined}
          line={!accounts ? wait : down.length ? `${down[0]!.name} needs signing in again` : ok === accounts.length ? "Everything is connected." : `${accounts.filter((a) => a.state === "off").map((a) => a.name).slice(0, 2).join(", ")} not connected`}
          mark={<Pips items={(accounts ?? []).map((a) => ({ name: a.name, col: TONE[a.state], say: a.state === "ok" ? "connected" : a.state === "down" ? "needs signing in again" : "not connected" }))} />}
        />
        <DoorCard
          id="phones" name="Phones" a={PAL.sky} onOpen={setOpen}
          big={phones ? String(live.length) : "–"}
          line={!phones ? wait : !live.length ? "No phone can talk to Skippy yet." : lastUsed ? `Last used ${ago(lastUsed, now)}` : "Not used yet"}
          mark={live.length ? <span className="cdk-names"><Private>{live.map((p) => p.label).slice(0, 2).join(", ")}</Private></span> : null}
        />
        <DoorCard
          id="tools" name="Skippy's tools" a={PAL.violet} onOpen={setOpen}
          big={belt ? String(belt.total) : "–"}
          line={belt ? `${belt.asks} of them wait for your Yes` : "Reading the registry."}
          mark={belt ? <Seg parts={(["reads", "changes", "asks"] as const).map((k) => [KIND_WORD[k], belt[k], KIND_COL[k]])} /> : null}
        />
      </div>
      {open ? (
        <Drawer key={open} door={open} onClose={close}>
          {open === "tools" ? <Tools belt={belt} /> : !signedIn ? <p className="cdk-note">Sign in with your passkey to open this.</p> : open === "keys" ? <KeysPanel now={now} /> : open === "phones" ? <PhonesPanel now={now} /> : <Accounts />}
        </Drawer>
      ) : null}
    </>
  );
}
