import { useCallback, useEffect, useState } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import "./listen.css";

/**
 * The plain connect page (/connect, 2026-12-23): one button that links Google Calendar to Skippy. Nikita couldn't
 * reach the house setup in the Boiler Room on his phone ("it's just so slow. It doesn't even let me get to the
 * connectors"), so this loads none of the Desk and no 3D: the passkey sign-in, the state, the button. The connect
 * itself is the house setup's own (POST /api/haven/google), and Google sends him back here.
 */
type State = "loading" | "out" | "off" | "on" | "refused" | "unavailable";
const RESULT: Record<string, string> = {
  "calendar-connected": "Connected. Skippy can read your calendar and add to it now.",
  "calendar-cancelled": "Nothing was connected. Tap the button to try again.",
  "calendar-failed": "Google didn't finish the connect. Tap the button to try again.",
  refused: "That link had expired. Tap the button to try again.",
};

export function Connect() {
  const check = useDeskAuth((a) => a.check);
  const signIn = useDeskAuth((a) => a.signIn);
  const status = useDeskAuth((a) => a.auth.status);
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(() => RESULT[new URLSearchParams(location.search).get("haven") ?? ""] ?? "");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/haven/google", { headers: { Accept: "application/json" }, credentials: "same-origin", cache: "no-store" });
      if (res.status === 401) return setState("out");
      const body = (res.ok ? await res.json().catch(() => null) : null) as { google?: unknown; calendar?: { connected?: unknown; refused?: unknown } } | null;
      if (!body || body.google !== true) return setState("unavailable");
      setState(body.calendar?.refused === true ? "refused" : body.calendar?.connected === true ? "on" : "off");
    } catch {
      setState("unavailable");
    }
  }, []);

  useEffect(() => {
    void check();
    void load();
  }, [check, load]);
  useEffect(() => {
    if (status === "out") setState("out");
  }, [status]);

  const connect = async () => {
    setBusy(true);
    setNote("");
    try {
      const res = await fetch("/api/haven/google", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({ action: "connect", grant: "calendar" }),
      });
      const got = (await res.json().catch(() => ({}))) as { url?: unknown };
      if (res.status === 401) return setState("out");
      if (typeof got.url === "string" && got.url.startsWith("https://accounts.google.com/")) return void (location.href = got.url);
      setNote("That didn't start. Try again in a moment.");
    } catch {
      setNote("That didn't start. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const line =
    state === "loading" ? "Checking…" : state === "out" ? "Sign in with your passkey first." : state === "on" ? "Google Calendar is connected." : state === "refused" ? "Google stopped accepting the old connection. Connect it again." : state === "unavailable" ? "The connect isn't reachable right now. Reload in a moment." : "Not connected yet.";

  return (
    <main className="ls ls--plain">
      <header className="ls__plainhead">
        <h1>Google Calendar</h1>
        <p>Lets Skippy read your calendar and add events you ask for. He can't delete anything.</p>
      </header>
      <section className="ls__plainbody">
        <p className="ls__note" role="status">
          {note || line}
        </p>
        {state === "out" ? (
          <button type="button" className="ls__wide" onClick={() => void signIn().then((r) => (r === "ok" ? load() : setNote("That passkey didn't sign in. Try again.")))}>
            Sign in
          </button>
        ) : state === "off" || state === "refused" || state === "on" ? (
          <button type="button" className="ls__wide" disabled={busy} onClick={() => void connect()}>
            {busy ? "Opening Google…" : state === "on" ? "Connect again" : "Connect Google Calendar"}
          </button>
        ) : null}
        <a className="ls__plainlink" href="/listen">
          Talk to Skippy
        </a>
      </section>
    </main>
  );
}
