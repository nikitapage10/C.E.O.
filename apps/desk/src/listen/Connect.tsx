import { useCallback, useEffect, useState } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import "./listen.css";

/**
 * The plain connect page (/connect, 2026-12-23): the buttons that link Google Calendar and Google Drive to Skippy. Nikita couldn't
 * reach the house setup in the Boiler Room on his phone ("it's just so slow. It doesn't even let me get to the
 * connectors"), so this loads none of the Desk and no 3D: the passkey sign-in, the state, the button. The connect
 * itself is the house setup's own (POST /api/haven/google), and Google sends him back here.
 */
type State = "loading" | "out" | "ready" | "unavailable";
type Grant = "calendar" | "drive";
type Link = "off" | "on" | "refused";
const SERVICES: { grant: Grant; name: string; what: string }[] = [
  {
    grant: "calendar",
    name: "Google Calendar",
    what: "Lets Skippy read your calendar and add events you ask for. He can't delete anything.",
  },
  {
    grant: "drive",
    name: "Google Drive",
    what: "Lets Skippy find and read your files. Read only: he can't change, share or delete one, and money, legal and health files stay out of his sight.",
  },
];
const RESULT: Record<string, string> = {
  "calendar-connected":
    "Connected. Skippy can read your calendar and add to it now.",
  "calendar-cancelled": "Nothing was connected. Tap the button to try again.",
  "calendar-failed":
    "Google didn't finish the connect. Tap the button to try again.",
  "drive-connected":
    "Connected. Skippy can find and read your Drive files now.",
  "drive-cancelled": "Nothing was connected. Tap the button to try again.",
  "drive-failed":
    "Google didn't finish the connect. Tap the button to try again.",
  refused: "That link had expired. Tap the button to try again.",
};

export function Connect() {
  const check = useDeskAuth((a) => a.check);
  const signIn = useDeskAuth((a) => a.signIn);
  const status = useDeskAuth((a) => a.auth.status);
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState<Grant | null>(null);
  const [links, setLinks] = useState<Record<Grant, Link>>({
    calendar: "off",
    drive: "off",
  });
  const [note, setNote] = useState(
    () => RESULT[new URLSearchParams(location.search).get("haven") ?? ""] ?? "",
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/haven/google", {
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.status === 401) return setState("out");
      type G = { connected?: unknown; refused?: unknown };
      const body = (res.ok ? await res.json().catch(() => null) : null) as {
        google?: unknown;
        calendar?: G;
        drive?: G;
      } | null;
      if (!body || body.google !== true) return setState("unavailable");
      const of = (g?: G): Link =>
        g?.refused === true ? "refused" : g?.connected === true ? "on" : "off";
      setLinks({ calendar: of(body.calendar), drive: of(body.drive) });
      setState("ready");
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

  const connect = async (grant: Grant) => {
    setBusy(grant);
    setNote("");
    try {
      const res = await fetch("/api/haven/google", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        credentials: "same-origin",
        body: JSON.stringify({ action: "connect", grant }),
      });
      const got = (await res.json().catch(() => ({}))) as { url?: unknown };
      if (res.status === 401) return setState("out");
      if (
        typeof got.url === "string" &&
        got.url.startsWith("https://accounts.google.com/")
      )
        return void (location.href = got.url);
      setNote("That didn't start. Try again in a moment.");
    } catch {
      setNote("That didn't start. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  };

  const line =
    state === "loading"
      ? "Checking…"
      : state === "out"
        ? "Sign in with your passkey first."
        : state === "unavailable"
          ? "The connect isn't reachable right now. Reload in a moment."
          : "";
  const said: Record<Link, string> = {
    on: "Connected.",
    off: "Not connected yet.",
    refused: "Google stopped accepting the old connection. Connect it again.",
  };

  return (
    <main className="ls ls--plain">
      {(note || line) && (
        <p className="ls__note" role="status">
          {note || line}
        </p>
      )}
      {state === "out" && (
        <button
          type="button"
          className="ls__wide"
          onClick={() =>
            void signIn().then((r) =>
              r === "ok"
                ? load()
                : setNote("That passkey didn't sign in. Try again."),
            )
          }
        >
          Sign in
        </button>
      )}
      {SERVICES.map((sv) => (
        <section key={sv.grant} className="ls__plainbody">
          <header className="ls__plainhead">
            <h1>{sv.name}</h1>
            <p>{sv.what}</p>
          </header>
          {state === "ready" && (
            <>
              <p className="ls__note">{said[links[sv.grant]]}</p>
              <button
                type="button"
                className="ls__wide"
                disabled={busy !== null}
                onClick={() => void connect(sv.grant)}
              >
                {busy === sv.grant
                  ? "Opening Google…"
                  : links[sv.grant] === "on"
                    ? "Connect again"
                    : `Connect ${sv.name}`}
              </button>
            </>
          )}
        </section>
      ))}
      <a className="ls__plainlink" href="/listen">
        Talk to Skippy
      </a>
    </main>
  );
}
