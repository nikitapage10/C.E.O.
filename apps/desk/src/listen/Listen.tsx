import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { DESK_SUBMINDS, submindOf } from "../../../../packages/simulator/src/subminds.ts";
import { hear, press, signedIn, start, stop, useListen, type ListenPhase } from "./session.ts";
import "./listen.css";

/** The submind of a room, the Haven's Steward included (it is a Desk submind, not one of the simulator's). */
const voiceOf = (room: string) => DESK_SUBMINDS.find((m) => m.room === room) ?? submindOf(room as Parameters<typeof submindOf>[0]);

const BUTTON: Record<ListenPhase, string> = { idle: "Tap to talk", listening: "Listening", thinking: "Thinking", speaking: "Tap to cut in" };

/** The Listen page (/listen): Skippy, already listening, from the iPhone's Action Button (session.ts). */
export function Listen() {
  const s = useListen();
  const check = useDeskAuth((a) => a.check);
  const signIn = useDeskAuth((a) => a.signIn);
  const status = useDeskAuth((a) => a.auth.status);
  const [failed, setFailed] = useState(false);
  const end = useRef<HTMLDivElement | null>(null);

  // Listening from the first moment, and again whenever the page comes back to the front; never behind his back.
  useEffect(() => {
    start();
    void check();
    const seen = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pagehide", () => stop());
    return () => document.removeEventListener("visibilitychange", seen);
  }, [check]);

  // Signed out is said before he has talked to nobody, not after.
  useEffect(() => {
    if (status !== "out") return;
    stop();
    useListen.setState({ signedOut: true });
  }, [status]);

  useEffect(() => void end.current?.scrollIntoView({ block: "end", behavior: "smooth" }), [s.lines, s.heard, s.waiting]);

  const last = [...s.lines].reverse().find((l) => l.who === "skippy");
  const lead = last?.voice ? voiceOf(last.voice) : null;

  return (
    <main className="ls" data-phase={s.phase} style={lead ? ({ "--ls": lead.colour } as CSSProperties) : undefined}>
      <header className="ls__top">
        <h1>{lead ? lead.name : "Skippy"}</h1>
        <a href="/">Open the Desk</a>
      </header>

      <div className="ls__face" data-small={s.lines.length > 0 || undefined}>
        <span className="ls__ring" aria-hidden="true" />
        <img src="/desk/skippy-call.webp" alt="" width={320} height={320} />
      </div>

      <section className="ls__talk" aria-live="polite" aria-label="The conversation">
        {s.lines.map((l) => (
          <p key={l.id} className={`ls__line ls__line--${l.who}`} style={l.voice ? ({ "--ls": voiceOf(l.voice).colour } as CSSProperties) : undefined}>
            {l.voice && <span className="ls__who">{voiceOf(l.voice).name}</span>}
            <Private>{l.text}</Private>
          </p>
        ))}
        {s.heard && (
          <p className="ls__line ls__line--nikita is-coming">
            <Private>{s.heard}</Private>
          </p>
        )}
        {s.waiting && <p className="ls__line ls__line--skippy is-coming">{s.waiting}</p>}
        <div ref={end} />
      </section>

      <footer className="ls__foot">
        {s.signedOut ? (
          <>
            <p className="ls__note">{failed ? "That passkey didn't sign in. Try again." : "Sign in once in this browser and it opens listening from then on."}</p>
            <button
              type="button"
              className="ls__go"
              onClick={() =>
                void signIn().then((r) => {
                  setFailed(r !== "ok");
                  if (r === "ok") signedIn();
                })
              }
            >
              Sign in
            </button>
          </>
        ) : (
          <>
            {s.soundTap && (
              <button type="button" className="ls__sound" onClick={() => void hear()}>
                Hear that answer
              </button>
            )}
            {s.note && <p className="ls__note">{s.note}</p>}
            <button type="button" className="ls__go" onClick={press} aria-label={s.phase === "listening" ? (s.heard ? "Send" : "Stop listening") : s.phase === "thinking" ? "Cancel" : BUTTON[s.phase]}>
              <span className="ls__bars" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
              {s.phase === "listening" && s.heard ? "Tap to send" : BUTTON[s.phase]}
            </button>
          </>
        )}
      </footer>
    </main>
  );
}
