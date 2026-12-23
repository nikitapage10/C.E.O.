import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import {
  DESK_SUBMINDS,
  submindOf,
} from "../../../../packages/simulator/src/subminds.ts";
import { Figure } from "./Figure.tsx";
import { unlock } from "./player.ts";
import {
  hear,
  press,
  setCutIn,
  setVoice,
  signedIn,
  start,
  stop,
  useListen,
  type ListenPhase,
} from "./session.ts";
import { Moment, momentIn, type MomentKind } from "../skippy/Moment.tsx";
import "./listen.css";

/** The submind of a room, the Haven's Steward included (it is a Desk submind, not one of the simulator's). */
const voiceOf = (room: string) =>
  DESK_SUBMINDS.find((m) => m.room === room) ??
  submindOf(room as Parameters<typeof submindOf>[0]);

const STATE: Record<ListenPhase, string> = {
  idle: "Tap to talk",
  listening: "Listening",
  thinking: "Thinking",
  speaking: "Tap to cut in",
};

/** The voice switch's speaker, its waves gone when it is off. */
const Speaker = ({ on }: { on: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    width="24"
    height="24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" />
    {on ? (
      <path d="M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />
    ) : (
      <path d="M16 9.5l5 5M21 9.5l-5 5" />
    )}
  </svg>
);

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
    // Any touch on the page frees the sound, so an answer never waits for a tap of its own.
    window.addEventListener("pointerup", unlock, { once: true });
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pagehide", () => stop());
    return () => {
      window.removeEventListener("pointerup", unlock);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [check]);

  // Signed out is said before he has talked to nobody, not after.
  useEffect(() => {
    if (status !== "out") return;
    stop();
    useListen.setState({ signedOut: true });
  }, [status]);

  useEffect(
    () =>
      void end.current?.scrollIntoView({ block: "end", behavior: "smooth" }),
    [s.lines, s.heard, s.waiting],
  );

  const last = [...s.lines].reverse().find((l) => l.who === "skippy");
  const lead = last?.voice ? voiceOf(last.voice) : null;
  // A little moment over a new answer when it calls for one (a birthday, good news): once for each answer.
  const [moment, setMoment] = useState<{ id: number; kind: MomentKind } | null>(null);
  const lastId = last?.id;
  const lastText = last?.text;
  useEffect(() => {
    const kind = lastId && lastText ? momentIn(lastText) : null;
    if (lastId && kind) setMoment({ id: lastId, kind });
  }, [lastId, lastText]);
  const momentDone = useCallback(() => setMoment(null), []);

  const lines = s.lines.length > 0 || Boolean(s.heard);
  const action =
    s.phase === "listening"
      ? s.heard
        ? "Send"
        : "Stop listening"
      : s.phase === "thinking"
        ? "Cancel"
        : STATE[s.phase];

  return (
    <main
      className="ls"
      data-phase={s.phase}
      data-talking={lines || undefined}
      data-card={last?.show ? true : undefined}
      style={lead ? ({ "--ls": lead.colour } as CSSProperties) : undefined}
    >
      <Figure
        phase={s.phase}
        room={last?.voice ?? null}
        colour={lead?.colour ?? null}
      />

      <header className="ls__top">
        <h1>
          {lead
            ? `Skippy, ${lead.name.replace(/^The /, "the ")}`
            : "Skippy the Magnificent"}
        </h1>
        <a href="/" className="ls__desk" aria-label="Open the Desk" title="Open the Desk">
          <img src="/desk/favicon.svg?v=648" alt="" width="34" height="34" />
        </a>
      </header>

      <section
        className="ls__talk"
        aria-live="polite"
        aria-label="The conversation"
      >
        <div className="ls__lines">
          {s.lines.map((l) => (
            <p
              key={l.id}
              className={`ls__line ls__line--${l.who}`}
              data-last={l === last || undefined}
              style={
                l.voice
                  ? ({ "--ls": voiceOf(l.voice).colour } as CSSProperties)
                  : undefined
              }
            >
              {l.voice && (
                <span className="ls__who">{voiceOf(l.voice).name}</span>
              )}
              <Private>{l.text}</Private>
              {l.show && (
                <span className={`ls__card ls__card--${l.show.kind}`}>
                  {l.show.title && (
                    <span className="ls__cardtitle">{l.show.title}</span>
                  )}
                  {l.show.rows.map((r, i) => (
                    <span key={i} className="ls__row">
                      <span className="ls__rowlabel">
                        <Private>{r.label}</Private>
                      </span>
                      {r.value && (
                        <span className="ls__rowvalue">
                          <Private>{r.value}</Private>
                        </span>
                      )}
                    </span>
                  ))}
                  {l.show.link &&
                    (l.show.link.url.startsWith("/") ? (
                      <a className="ls__cardlink" href={l.show.link.url}>
                        {l.show.link.label}
                      </a>
                    ) : (
                      <a
                        className="ls__cardlink"
                        href={l.show.link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {l.show.link.label}
                      </a>
                    ))}
                </span>
              )}
            </p>
          ))}
          {s.heard && (
            <p className="ls__line ls__line--nikita is-coming">
              <Private>{s.heard}</Private>
            </p>
          )}
          {s.waiting && (
            <p className="ls__line ls__line--skippy is-coming">{s.waiting}</p>
          )}
          <div ref={end} />
        </div>
      </section>

      <footer className="ls__foot">
        {s.signedOut ? (
          <>
            <p className="ls__note">
              {failed
                ? "That passkey didn't sign in. Try again."
                : "Sign in once in this browser and it opens listening from then on."}
            </p>
            <button
              type="button"
              className="ls__wide"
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
            {s.soundTap && s.voice && (
              <button
                type="button"
                className="ls__wide"
                onClick={() => void hear()}
              >
                Hear that answer
              </button>
            )}
            {s.note && <p className="ls__note">{s.note}</p>}
            <div className="ls__dock">
              <button
                type="button"
                role="switch"
                className="ls__voice"
                aria-checked={s.voice}
                aria-label="Answers out loud"
                onClick={() => setVoice(!s.voice)}
              >
                <Speaker on={s.voice} />
                {s.voice ? "Voice on" : "Voice off"}
              </button>
              <button
                type="button"
                className="ls__orb"
                onClick={press}
                aria-label={action}
              >
                <span className="ls__halo" aria-hidden="true" />
                <span className="ls__bars" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
              </button>
              <div className="ls__right">
                <p className="ls__state" aria-hidden="true">
                  {s.phase === "listening" && s.heard
                    ? "Tap to send"
                    : s.phase === "speaking" && s.cutIn
                      ? "Talk to cut in"
                      : STATE[s.phase]}
                </p>
                <button
                  type="button"
                  role="switch"
                  className="ls__cutin"
                  aria-checked={s.cutIn}
                  onClick={() => setCutIn(!s.cutIn)}
                >
                  {s.cutIn ? "Talk over him: on" : "Talk over him: off"}
                </button>
              </div>
            </div>
          </>
        )}
      </footer>
      {moment && <Moment key={moment.id} kind={moment.kind} onDone={momentDone} />}
    </main>
  );
}
