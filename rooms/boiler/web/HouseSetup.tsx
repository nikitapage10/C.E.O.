import { useEffect, useState } from "react";
import { googleAction, loadGoogle, problemSay, useHome, VENDOR_NAME, type HavenGoogle } from "@ceo/desk/homeDevices.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { CONNECT_NOTE, groceryAction, GROCERY_NOTE, isKrogerSignIn, loadGroceries, type GAction, type Groceries } from "../../haven/web/groceries.ts";

/**
 * The house's connections (#637, #632), set up from Boiler Room > Controls (#647; Nikita, 05:53Z: connection setup
 * belongs in the Boiler Room, not on Today): Connect Nest, Connect Google Tasks, the Tasks list it reads and Check
 * now, and Connect Roborock. Moved from Today's Home chip, which keeps the readings and the device buttons. Since #664
 * also King Soopers: the ZIP, the home store and Connect King Soopers; the picks and the send are on the Haven Kitchen.
 * Petlibro and Whisker sign in from Key Vault secrets (no connect button), so they show their real state and why one
 * is down (#672).
 */

/** What Google sent back after a connect (`/?haven=nest-connected`, api/_haven/google/route.ts), in words. */
export const HAVEN_RESULT: Record<string, string> = {
  "nest-connected": "Google Nest is connected.",
  "tasks-connected": "Google Tasks is connected.",
  "youtube-connected": "YouTube is connected. The Studio can upload Shorts when you press Publish to YouTube.",
  "youtube-cancelled": "Connect YouTube was cancelled at Google. Nothing was connected.",
  "youtube-failed": "Google didn't hand over YouTube uploads. Try again, and pick the show's channel.",
  "ytcomments-connected": "YouTube comments are connected. The Studio can read and answer them.",
  "ytcomments-cancelled": "Connect YouTube comments was cancelled at Google. Nothing was connected.",
  "ytcomments-failed": "Google didn't hand over YouTube comments. Try again, and pick the show's channel.",
  "calendar-connected": "Google Calendar is connected. Skippy can say what's on and add appointments.",
  "calendar-cancelled": "Connect Google Calendar was cancelled at Google. Nothing was connected.",
  "calendar-failed": "Google didn't hand over the calendar. Try again, and leave the box for events ticked.",
  "nest-cancelled": "Connect Nest was cancelled at Google. Nothing was connected.",
  "tasks-cancelled": "Connect Google Tasks was cancelled at Google. Nothing was connected.",
  "nest-failed": "Google didn't hand over access to Nest. Try again.",
  "tasks-failed": "Google didn't hand over access to Tasks. Try again.",
  refused: "That Google link didn't match this session. Try again from here.",
};

function ago(iso: string | null | undefined): string {
  if (!iso) return "not yet";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (!Number.isFinite(m)) return "not yet";
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 36 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

/** Connect Nest, Connect Google Tasks and the Tasks list it reads (#637). */
export function GoogleLinks() {
  const [g, setG] = useState<HavenGoogle | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [list, setList] = useState("");
  const [busy, setBusy] = useState(false);
  const [read, setRead] = useState(false);
  // Read on its own (/api/haven/google), whether or not any home device is set up.
  const refresh = () => void loadGoogle().then((v) => (setG(v), setRead(true), v && setList(v.tasks.list)));
  useEffect(refresh, []);
  if (!g) return <p className="hd-note">{read ? "Google Nest and Google Tasks connect on the Azure copy of the Desk; it didn't answer here." : "Reading Google's connections…"}</p>;
  const run = async (body: Parameters<typeof googleAction>[0], done?: string) => {
    setBusy(true);
    setNote(null);
    const r = await googleAction(body);
    setBusy(false);
    if (r.url) {
      window.location.assign(r.url);
      return;
    }
    setNote(r.ok ? (done ?? null) : r.error === "no-list" ? `There's no Tasks list called "${list}".` : r.error === "no-project" ? "The Device Access project isn't set up yet." : "That didn't go through. Try again.");
    refresh();
  };
  if (!g.google) return <p className="hd-note">Google Nest and Google Tasks: waiting for the Google client in the Key Vault (docs/HOME-DEVICES.md).</p>;
  return (
    <div className="hd-connect">
      <p>
        <b>Google Nest</b>{" "}
        {!g.nest.project ? (
          "waiting for the Device Access project in the Key Vault."
        ) : g.nest.connected ? (
          <button type="button" disabled={busy} onClick={() => void run({ action: "disconnect", grant: "nest" }, "Nest disconnected.")}>Disconnect</button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run({ action: "connect", grant: "nest" })}>{g.nest.refused ? "Reconnect Nest" : "Connect Nest"}</button>
        )}
      </p>
      <p>
        <b>Google Tasks</b>{" "}
        {g.tasks.connected ? (
          <>
            <button type="button" disabled={busy} onClick={() => void run({ action: "tasks-sync" }, "Checked Tasks.")}>Check now</button>{" "}
            <button type="button" disabled={busy} onClick={() => void run({ action: "disconnect", grant: "tasks" }, "Google Tasks disconnected.")}>Disconnect</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run({ action: "connect", grant: "tasks" })}>{g.tasks.refused ? "Reconnect Google Tasks" : "Connect Google Tasks"}</button>
        )}
      </p>
      <p>
        <b>YouTube</b>{" "}
        {g.youtube.connected ? (
          <>
            Uploads Shorts for the Studio.{" "}
            <button type="button" disabled={busy} onClick={() => void run({ action: "disconnect", grant: "youtube" }, "YouTube disconnected.")}>Disconnect</button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => void run({ action: "connect", grant: "youtube" })}>{g.youtube.refused ? "Reconnect YouTube" : "Connect YouTube"}</button>{" "}
            <small>At Google, pick the show's channel.</small>
          </>
        )}
      </p>
      <p>
        <b>YouTube comments</b>{" "}
        {g.ytcomments.connected ? (
          <>
            The Studio reads and answers them.{" "}
            <button type="button" disabled={busy} onClick={() => void run({ action: "disconnect", grant: "ytcomments" }, "YouTube comments disconnected.")}>Disconnect</button>
          </>
        ) : (
          <>
            <button type="button" disabled={busy} onClick={() => void run({ action: "connect", grant: "ytcomments" })}>{g.ytcomments.refused ? "Reconnect YouTube comments" : "Connect YouTube comments"}</button>{" "}
            <small>At Google, pick the show's channel. Google's wording is broad (it has no comments-only permission). The Desk only reads comments and answers them.</small>
          </>
        )}
      </p>
      <p>
        <b>Google Calendar</b>{" "}
        {g.calendar.connected ? (
          <>
            Skippy reads it and adds appointments.{" "}
            <button type="button" disabled={busy} onClick={() => void run({ action: "disconnect", grant: "calendar" }, "Google Calendar disconnected.")}>Disconnect</button>
          </>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run({ action: "connect", grant: "calendar" })}>{g.calendar.refused ? "Reconnect Google Calendar" : "Connect Google Calendar"}</button>
        )}
      </p>
      {g.tasks.connected ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void run({ action: "tasks-list", title: list }, "Saved.");
          }}
        >
          <b>Tasks list</b>
          <input aria-label="Google Tasks list to read" value={list} maxLength={60} onChange={(e) => setList(e.target.value)} />
          <button type="submit" disabled={busy || !list.trim()}>Use this list</button>
          <small>
            {g.tasks.lastRun ? `Last check ${ago(g.tasks.lastRun)}: ${g.tasks.lastResult === "no-list" ? "no such list" : `${g.tasks.lastImported} added`}.` : "Checked every five minutes."}
          </small>
        </form>
      ) : null}
      {note ? <small role="status">{note}</small> : null}
    </div>
  );
}

export function ConnectRoborock({ connected }: { connected: boolean }) {
  const connect = useHome((s) => s.connect);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async (body: Parameters<typeof connect>[0]) => {
    setBusy(true);
    setNote(null);
    const r = await connect(body);
    setBusy(false);
    return r;
  };
  if (connected) {
    return (
      <p className="hd-connect">
        Roborock is connected.{" "}
        <button type="button" disabled={busy} onClick={() => void go({ step: "disconnect" })}>Disconnect</button>
      </p>
    );
  }
  return (
    <form
      className="hd-connect"
      onSubmit={(e) => {
        e.preventDefault();
        if (step === "email") {
          void go({ step: "send", email }).then((r) => {
            if (r.ok) {
              setStep("code");
              setNote("Roborock emailed you a code. Enter it here.");
            } else setNote(r.say ?? null);
          });
        } else {
          void go({ step: "code", code }).then((r) => {
            setCode("");
            if (r.ok) {
              setEmail("");
              setStep("email");
            } else setNote(r.say ?? null);
          });
        }
      }}
    >
      <b>Connect Roborock</b>
      {step === "email" ? (
        <input type="email" autoComplete="off" placeholder="Roborock account email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      ) : (
        <input inputMode="numeric" autoComplete="one-time-code" placeholder="Code from the email" value={code} onChange={(e) => setCode(e.target.value)} required />
      )}
      <button type="submit" disabled={busy}>{step === "email" ? "Send code" : "Connect"}</button>
      {note ? <small>{note}</small> : null}
    </form>
  );
}

/**
 * King Soopers' setup (#664, api/_haven/kroger/route.ts): the ZIP the store picker searches near (kept in the private
 * store), the home store, and Connect King Soopers for the cart. Kroger sends the browser back here (?kroger=…).
 */
const KROGER_WAITING = "King Soopers: waiting for the Kroger app's keys in the Key Vault (docs/HOME-DEVICES.md).";

export function KrogerSetup() {
  const [v, setV] = useState<Groceries | null>(null);
  const [read, setRead] = useState<"idle" | "off" | "failed" | "ready">("idle");
  const [zip, setZip] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(() => {
    try {
      return CONNECT_NOTE[new URLSearchParams(window.location.search).get("kroger") ?? ""] ?? null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    void loadGroceries().then((l) => {
      if (l.state === "ready") {
        setV(l.view);
        setZip(l.view.zip);
      }
      setRead(l.state === "out" ? "failed" : l.state);
    });
  }, []);
  if (read === "off") return <p className="hd-note">King Soopers connects on the Azure copy of the Desk.</p>;
  if (!v) return <p className="hd-note">{read === "failed" ? "King Soopers didn't answer here." : "Reading King Soopers…"}</p>;
  if (!v.ready) {
    return <p className="hd-note">{KROGER_WAITING}</p>;
  }
  const run = async (body: GAction, done?: string) => {
    setBusy(true);
    setNote(null);
    const r = await groceryAction(body);
    setBusy(false);
    if (r.view) setV(r.view);
    if (r.ok && body.action === "connect" && r.url && isKrogerSignIn(r.url)) {
      window.location.assign(r.url);
      return r;
    }
    setNote(r.ok ? (done ?? null) : (GROCERY_NOTE[r.error ?? "failed"] ?? GROCERY_NOTE.failed!));
    return r;
  };
  return (
    <div className="hd-connect">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void (async () => {
            if (zip !== v.zip && !(await run({ action: "set-zip", zip })).ok) return;
            await run({ action: "find-stores" });
          })();
        }}
      >
        <b>King Soopers</b>
        <input inputMode="numeric" pattern="\d{5}" maxLength={5} placeholder="ZIP" value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))} aria-label="ZIP to find King Soopers stores near" />
        <button type="submit" disabled={busy || zip.length !== 5}>Find stores</button>
        <small>
          {v.store ? <>Home store: <Private>{v.store.name}{v.store.line ? ` · ${v.store.line}, ${v.store.city}` : ""}</Private>. </> : "No home store yet. "}
          The ZIP and the store stay in the private store, only for your passkey.
        </small>
      </form>
      {v.found.length ? (
        <ul className="hd-stores" aria-label="King Soopers stores near the ZIP">
          {v.found.map((s) => (
            <li key={s.id}>
              <Private>{s.name}{s.line ? ` · ${s.line}, ${s.city}` : ""}</Private>
              <button type="button" disabled={busy || v.store?.id === s.id} onClick={() => void run({ action: "pick-store", id: s.id }, "Home store saved. Match the list on the Haven's Kitchen.")}>
                {v.store?.id === s.id ? "Home store" : "Use this"}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <p>
        <b>King Soopers cart</b>{" "}
        {v.connected ? (
          <button type="button" disabled={busy} onClick={() => void run({ action: "disconnect" }, "King Soopers disconnected.")}>Disconnect</button>
        ) : (
          <button type="button" disabled={busy} onClick={() => void run({ action: "connect" })}>{v.refused ? "Reconnect King Soopers" : "Connect King Soopers"}</button>
        )}
        <a href="/haven/kitchen">Picks and send on the Haven Kitchen →</a>
      </p>
      {note ? <small role="status">{note}</small> : null}
    </div>
  );
}

/** Roborock's connect, once the home devices route answers; it holds the account's login on the server. */
export function RoborockSetup() {
  const view = useHome((s) => s.view);
  const load = useHome((s) => s.load);
  if (!view) return <p className="hd-note">Roborock: {load === "off" ? "the home devices route runs on the Azure copy." : "reading the home devices…"}</p>;
  return <ConnectRoborock connected={view.roborockConnected} />;
}

/**
 * Petlibro and Whisker (#672): no connect flow (their email and digest are Key Vault secrets, set by the setup paste
 * in docs/HOME-DEVICES.md), so each shows its real state, how many devices it reads, and, when it is down, why.
 */
export function PetSetup() {
  const view = useHome((s) => s.view);
  const load = useHome((s) => s.load);
  if (!view) return <p className="hd-note">Petlibro and Whisker: {load === "off" ? "the home devices route runs on the Azure copy." : "reading the home devices…"}</p>;
  return (
    <div className="hd-connect">
      {(["petlibro", "whisker"] as const).map((v) => {
        const st = view.vendors[v];
        const n = view.devices.filter((d) => d.vendor === v).length;
        return (
          <p key={v}>
            <b>{VENDOR_NAME[v]}</b>{" "}
            {st === "live"
              ? `Live, reading ${n} ${n === 1 ? "device" : "devices"}.`
              : st === "down"
                ? `Down. ${problemSay(v, view.problems[v])}`
                : "Waiting for its email and digest in the Key Vault (the setup paste, docs/HOME-DEVICES.md)."}
          </p>
        );
      })}
    </div>
  );
}
