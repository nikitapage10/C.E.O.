import { lazy, Suspense, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { runAction } from "./actions.ts";
import { AnswerCard } from "./AnswerCard.tsx";
import { handedName } from "./asked.ts";
import { canSpeak, docUrl, stopSpeaking, useSkippy, type ActionState, type Confirm, type SkippyAction, type Turn } from "./chat.ts";
import { useHide } from "@ceo/engine/web/hide.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { SkippyComposer } from "./SkippyChat.tsx";
import { SKIPPY_CALL_PORTRAIT } from "./SkippyAvatar.tsx";
import { Moment } from "./Moment.tsx";
import { momentIn, type MomentKind } from "./moments.ts";
import { ShowCard, Stressed } from "./ShowCard.tsx";
import { SkippyLine, TalkUsage } from "./SkippyLine.tsx";
import { navigateTo } from "../../../world/src/route.ts";
import { texting } from "./rooms.ts";
import { useTalk } from "./talk.ts";
import { DESK_SUBMINDS, submindOf } from "../../../../packages/simulator/src/subminds.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { spokenShare } from "../hologram/captions.ts";
import { useHolo } from "../hologram/signal.ts";
import { stripTags } from "../hologram/tags.ts";
import "./skippy.css";
import "./chat.css";

/** The open dialogue, its own download: the Desk loads it the first time Skippy is opened (first-load budget). */

/** A text's card (#536): the Relay's, plugged in by the Desk (rooms.ts) and loaded by the time a turn carries one. */
function TextCard({ id }: { id: string }) {
  const Card = texting()?.Card;
  return Card ? <Card id={id} /> : null;
}

/** A turn as it reads: a voice line's audio tags ("[smug]", #490) are for the voice, not the transcript. */
const spoken = (t: Turn) => (t.who === "nikita" ? t.text : stripTags(t.text));

const ACTION_DONE: Record<ActionState, string> = { busy: "Sending…", done: "Done", held: "Held back", "signed-out": "Sign in first", failed: "Didn't work" };

function ActionChips({ turn }: { turn: Turn }) {
  const mark = useSkippy((s) => s.mark);
  const [held, setHeld] = useState("");
  const hidden = useHide((s) => s.on);
  const tap = async (a: SkippyAction, i: number) => {
    mark(turn.id, i, "busy");
    const state = await runAction(a, setHeld);
    mark(turn.id, i, state);
    if (state === "done" && (a.kind === "open" || a.kind === "lattice")) useSkippy.getState().setOpen(false);
  };
  if (!turn.actions?.some((a) => a.kind !== "text")) return null;
  return (
    <div className="skp-chips">
      {turn.actions.map((a, i) => {
        const state = turn.done?.[i];
        const writes = a.kind === "idea" || a.kind === "answer";
        return (
          <button
            key={i}
            type="button"
            className={`skp-chip skp-chip--${a.kind}${state ? ` skp-chip--${state}` : ""}`}
            disabled={state === "busy" || (writes && state === "done")}
            onClick={() => void tap(a, i)}
            title={hidden ? undefined : a.kind === "idea" ? `Files this as an idea for Rivet to shape: ${a.text}` : a.kind === "answer" ? `Answers Rivet on #${a.issue}: ${a.text}` : undefined}
          >
            <span>{a.label}</span>
            {state && state !== "busy" && writes && <em>{ACTION_DONE[state]}</em>}
            {state === "busy" && <em>{ACTION_DONE.busy}</em>}
          </button>
        );
      })}
      {turn.actions.some((a) => a.kind === "idea" || a.kind === "answer") && <p className="skp-chips__note">Nothing is sent until you tap.</p>}
      {held && <p className="skp-compose__err">{held}</p>}
    </div>
  );
}

/**
 * What the agent read and changed for an answer (#646): "looked at" chips in the Kernel's ice, "did" chips in the
 * admiral's gold, as one quiet line of instrument readouts under the reply. Words only, never the data itself.
 */
function TraceChips({ turn }: { turn: Turn }) {
  if (!turn.looked?.length && !turn.did?.length) return null;
  return (
    <ul className="skp-trace" aria-label="What Skippy looked at and did">
      {turn.looked?.map((l) => (
        <li key={`l${l}`} className="skp-trace__chip skp-trace__chip--looked">
          <span className="skp-trace__k" aria-hidden="true">
            looked
          </span>
          <Private>{l}</Private>
        </li>
      ))}
      {turn.did?.map((d) => (
        <li key={`d${d}`} className="skp-trace__chip skp-trace__chip--did">
          <span className="skp-trace__k" aria-hidden="true">
            did
          </span>
          <Private>{d}</Private>
        </li>
      ))}
    </ul>
  );
}

/** Which library page an answer came from (#1153): "from: <section title>", linked to the doc on GitHub. Display only. */
function Sources({ turn }: { turn: Turn }) {
  if (!turn.sources?.length) return null;
  return (
    <p className="skp-from">
      <span className="skp-from__k">from:</span>{" "}
      {turn.sources.map((s, i) => (
        <span key={s.path + s.title}>
          {i > 0 && ", "}
          <a href={docUrl(s.path)} target="_blank" rel="noopener noreferrer">
            {s.title}
          </a>
        </span>
      ))}
    </p>
  );
}

const CONFIRM_STATE: Record<NonNullable<Confirm["state"]>, string> = { busy: "Doing it…", done: "Done", declined: "Left alone", failed: "Didn't work" };

/** The calls waiting for Nikita's Yes (#646): exactly what will happen, and the two buttons. Nothing runs without the tap. */
function ConfirmCards({ turn }: { turn: Turn }) {
  const tap = useSkippy((s) => s.tap);
  if (!turn.confirm?.length) return null;
  return (
    <div className="skp-confirms">
      {turn.confirm.map((c) => (
        <div key={c.id} className={`skp-confirm${c.state ? ` skp-confirm--${c.state}` : ""}`} role="group" aria-label={`Waiting for your tap: ${c.label}`}>
          <p className="skp-confirm__what">
            <Private>{c.summary}</Private>
          </p>
          {c.state && c.state !== "busy" ? (
            <p className="skp-confirm__done">
              <em>{CONFIRM_STATE[c.state]}</em> {c.result && <Private>{c.result}</Private>}
            </p>
          ) : (
            <div className="skp-confirm__btns">
              <button type="button" className="btn btn--go btn--sm" disabled={c.state === "busy"} onClick={() => void tap(turn.id, c.id, true)}>
                {c.state === "busy" ? CONFIRM_STATE.busy : c.label}
              </button>
              <button type="button" className="btn btn--sm" disabled={c.state === "busy"} onClick={() => void tap(turn.id, c.id, false)}>
                No
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

const usd = (n: number, digits = 2) => `$${n.toFixed(digits)}`;

/** Skippy's month against his cap (#646): a thin gauge under his name; amber past the warning, red at the stop. */
function SpendGauge() {
  const spend = useSkippy((s) => s.spend);
  if (!spend || spend.cap <= 0) return null;
  const share = Math.min(1, spend.usd / spend.cap);
  const state = spend.usd + 0.01 >= spend.cap ? "stop" : spend.usd >= spend.warn ? "warn" : "ok";
  return (
    <p className={`skp-gauge skp-gauge--${state}`} title={`Skippy's month: ${usd(spend.usd)} of his ${usd(spend.cap, 0)} cap (warns at ${usd(spend.warn, 0)})`}>
      <span className="skp-gauge__bar" aria-hidden="true">
        <i style={{ width: `${(share * 100).toFixed(1)}%` }} />
        <b style={{ left: `${((spend.warn / spend.cap) * 100).toFixed(1)}%` }} />
      </span>
      <Private>
        <span className="skp-gauge__n">
          {usd(spend.usd)} <span>of {usd(spend.cap, 0)}</span>
        </span>
      </Private>
    </p>
  );
}

/** What Skippy keeps of Nikita (#646), its own download: opened from the header. */
const MemoryPanel = lazy(() => import("./MemoryPanel.tsx"));
/** Call history (#1160), its own download: opened from the header's clock. */
const HistoryPanel = lazy(() => import("./HistoryPanel.tsx"));

/** The submind of a room, the Haven's Steward included (it is a Desk submind, not one of the simulator's). */
const voiceOf = (room: string) => DESK_SUBMINDS.find((m) => m.room === room) ?? submindOf(room as Parameters<typeof submindOf>[0]);

const setSlot = (slot: HTMLDivElement | null) => useHolo.setState({ slot });

/**
 * On a call the conversation follows the speech (#952): a line longer than the list scrolls as it is spoken, so what
 * he is saying is what is in view. It moves only while he speaks, and not once Nikita has scrolled away himself.
 */
function useFollowSpeech(list: React.RefObject<HTMLOListElement | null>, talking: boolean, turns: Turn[]) {
  const last = turns.at(-1);
  const id = last?.who === "skippy" && !last.note ? last.id : 0;
  const chars = id ? spoken(last!).length : 0;
  useEffect(() => {
    if (!talking || !id) return;
    let said = 0;
    let put = -1;
    const timer = window.setInterval(() => {
      const el = list.current;
      const turn = el?.lastElementChild;
      if (!el || !(turn instanceof HTMLElement) || turn.offsetHeight <= el.clientHeight - 24) return;
      if (useTalk.getState().mode !== "speaking" && put >= 0) return;
      if (put >= 0 && Math.abs(el.scrollTop - put) > 4) return;
      said += 200;
      const top = turn.offsetTop - 12;
      const line = 24;
      const lines = Math.floor((spokenShare(said, chars) * turn.offsetHeight) / line) * line - el.clientHeight / 2;
      el.scrollTop = Math.min(el.scrollHeight - el.clientHeight, top + Math.max(0, lines));
      put = el.scrollTop;
    }, 200);
    return () => window.clearInterval(timer);
  }, [list, talking, id, chars]);
}

export interface SkippyChatProps {
  /** Where it sits: "dock" floats over the page's corner (a sheet at phone width), "inline" fills its container. */
  placement?: "dock" | "inline";
  /** Shown when the store says it's open; an inline chat is always shown. */
  className?: string;
  /** Where focus goes back to when it closes (the avatar that opened it). */
  returnFocus?: React.RefObject<HTMLElement | null>;
}

/**
 * The dialogue with Skippy: what was said, his buttons, and the text box with a mic. Optional spoken replies (the
 * browser's own voice) with a toggle. Esc closes it and focus goes back where it came from.
 */
export function SkippyChat({ placement = "dock", className = "", returnFocus }: SkippyChatProps) {
  const open = useSkippy((s) => s.open);
  const turns = useSkippy((s) => s.turns);
  const busy = useSkippy((s) => s.busy);
  const voice = useSkippy((s) => s.voice);
  const setVoice = useSkippy((s) => s.setVoice);
  const setOpen = useSkippy((s) => s.setOpen);
  const clear = useSkippy((s) => s.clear);
  const list = useRef<HTMLOListElement>(null);
  const titleId = useId();
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyBtn = useRef<HTMLButtonElement>(null);
  const shown = placement === "inline" || open;
  const talking = useTalk((s) => s.phase !== "idle");
  const calling = useTalk((s) => s.phase === "starting");
  const hearing = useTalk((s) => s.hearing);
  const staged = useHolo((s) => s.staged);
  useFollowSpeech(list, talking, turns);
  // A little moment over a new answer that calls for one, once, while the chat is open: never for what was said before.
  const [moment, setMoment] = useState<{ id: number; kind: MomentKind } | null>(null);
  const momentDone = useCallback(() => setMoment(null), []);
  const newest = turns.at(-1);
  const seen = useRef(newest?.id ?? 0);
  useEffect(() => {
    if (!newest || newest.id <= seen.current) return;
    seen.current = newest.id;
    const kind = newest.who === "skippy" && !newest.note ? (newest.moment ?? momentIn(newest.text)) : null;
    if (kind && shown) setMoment({ id: newest.id, kind });
  }, [newest, shown]);
  const signedIn = useDeskAuth((s) => s.auth.status === "in");
  // Whether talking is set up and the plan's credits (#434, #532), asked for when the chat opens signed in.
  useEffect(() => {
    if (shown && signedIn) void useTalk.getState().refresh();
  }, [shown, signedIn]);

  useLayoutEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, busy, shown, historyOpen, hearing]);
  // When the call's stage takes room (or gives it back), the newest line stays in view.
  useEffect(() => {
    const el = list.current;
    if (!el || typeof ResizeObserver !== "function") return;
    let foot = el.scrollHeight - el.clientHeight;
    const watch = new ResizeObserver(() => {
      const next = el.scrollHeight - el.clientHeight;
      if (el.scrollTop >= foot - 40) el.scrollTop = next;
      foot = next;
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [shown, historyOpen]);
  const closeHistory = () => {
    setHistoryOpen(false);
    historyBtn.current?.focus();
  };
  const toggleHistory = () => {
    if (historyOpen) return closeHistory();
    setHistoryOpen(true);
    setMemoryOpen(false);
  };

  const close = () => {
    void useTalk.getState().end();
    setOpen(false);
    stopSpeaking();
    returnFocus?.current?.focus();
  };
  useEffect(() => {
    if (!shown || placement === "inline") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!shown) return null;
  const dialog = (
    <section id="skippy-chat" className={`skp-chat skp-chat--${placement}${talking ? " skp-chat--call" : ""} ${className}`} role="dialog" aria-modal="false" data-shot-skip="" aria-labelledby={titleId}>
      <header className="skp-chat__head">
        <img className="skp-chat__face" src={SKIPPY_CALL_PORTRAIT} alt="" width={44} height={44} />
        <div className="skp-chat__who">
          <h2 id={titleId} aria-label="Skippy, the Magnificent">
            Skippy<span className="skp-chat__rank">, the Magnificent</span>
          </h2>
          <p>{calling ? "Calling…" : talking ? "On the line" : busy ? "Thinking…" : "Ask me anything"}</p>
        </div>
        {signedIn && !talking && (
          <button
            type="button"
            ref={historyBtn}
            className={`skp-chat__icon${historyOpen ? " on" : ""}`}
            aria-pressed={historyOpen}
            onClick={toggleHistory}
            title="Call history: past calls and chats"
            aria-label="Call history"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v3.6h3.6M12 8v4.3l2.8 1.7" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        {signedIn && !talking && (
          <button
            type="button"
            className={`skp-chat__icon${memoryOpen ? " on" : ""}`}
            aria-pressed={memoryOpen}
            onClick={() => {
              setMemoryOpen(!memoryOpen);
              setHistoryOpen(false);
            }}
            title="What Skippy remembers about you"
            aria-label="What Skippy remembers"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M12 3l7 4v10l-7 4-7-4V7z M12 3v18 M5 7l7 4 7-4" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        {canSpeak() && !talking && (
          <button
            type="button"
            className={`skp-chat__icon${voice ? " on" : ""}`}
            aria-pressed={voice}
            onClick={() => setVoice(!voice)}
            title={voice ? "Stop reading replies aloud" : "Read replies aloud"}
            aria-label="Read replies aloud"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
              {voice ? (
                <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              ) : (
                <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              )}
            </svg>
          </button>
        )}
        {turns.length > 0 && !talking && (
          <button type="button" className="skp-chat__icon" onClick={clear} title="Start over" aria-label="Start a new conversation">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M5 12a7 7 0 1 0 2.1-5M5 4v4h4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        {placement === "dock" && (
          <button type="button" className="skp-chat__icon" onClick={close} aria-label="Close the chat" title="Close (Esc)">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </header>
      {/* Where he stands on a call (hologram/HologramStage.tsx): empty, and no height at all, the rest of the time. */}
      <div className="skp-chat__slot" ref={setSlot} />
      {memoryOpen && signedIn && !talking && (
        <Suspense fallback={<p className="skp-mem skp-mem--loading">Opening the vault…</p>}>
          <MemoryPanel onClose={() => setMemoryOpen(false)} />
        </Suspense>
      )}
      {historyOpen && signedIn && !talking ? (
        <Suspense fallback={<p className="skp-hist__muted skp-hist--loading">Pulling up the history…</p>}>
          <HistoryPanel onClose={closeHistory} />
        </Suspense>
      ) : (
        <ol className="skp-chat__list" ref={list} aria-live="polite" aria-relevant="additions" tabIndex={0} aria-label="Conversation">
          {turns.length === 0 && (
            <li className="skp-turn skp-turn--skippy skp-turn--hello">
              <p>Ah, the C.E.O. Ask me what's waiting, what's building, or tell me an idea and I'll route it. Magnificently.</p>
            </li>
          )}
          {turns.map((t) => (
            <li
              key={t.id}
              className={`skp-turn skp-turn--${t.who}${t.note ? " skp-turn--note" : ""}${t.pending ? " skp-turn--pending" : ""}${t.from ? " skp-turn--answer" : ""}`}
              aria-busy={t.pending ? true : undefined}
              style={t.voice ? ({ "--turn": voiceOf(t.voice).colour } as React.CSSProperties) : undefined}
            >
              <span className="skp-sr">{t.who === "nikita" ? "You:" : t.note ? "Desk:" : t.from ? (t.from === "skippy" ? "Skippy:" : `${handedName(t.from)}:`) : t.voice ? `Skippy, the ${voiceOf(t.voice).job}:` : "Skippy:"}</span>
              {t.from && t.from !== "skippy" && (
                <p className="skp-turn__from" aria-hidden="true">
                  {handedName(t.from)} {t.pending ? "says, still pondering" : "answered"}
                </p>
              )}
              {/* A submind that chimes in on a call is named on its own line, in its room's colour. */}
              {t.voice && (
                <p className="skp-turn__from" aria-hidden="true">
                  The {voiceOf(t.voice).job}
                </p>
              )}
              {t.text && <p>{t.note || (t.pending && !t.from) ? t.text : <Private><Stressed text={spoken(t)} stress={t.stress} /></Private>}</p>}
              {t.show && <ShowCard show={t.show} go={navigateTo} />}
              {t.compose && <TextCard id={t.compose} />}
              {t.card && (
                <Private block as="div">
                  <AnswerCard card={t.card} />
                </Private>
              )}
              {t.who === "skippy" && !t.pending && <ConfirmCards turn={t} />}
              {t.who === "skippy" && !t.pending && <ActionChips turn={t} />}
              {t.who === "skippy" && !t.pending && <Sources turn={t} />}
              {t.who === "skippy" && !t.pending && <TraceChips turn={t} />}
            </li>
          ))}
          {/* His own line, typing itself as he says it; the finished one takes its place. */}
          {talking && hearing && (
            <li className="skp-turn skp-turn--nikita skp-turn--hearing" aria-hidden="true">
              <p>
                <Private>{hearing}</Private>
              </p>
            </li>
          )}
          {busy && (
            <li className="skp-turn skp-turn--skippy skp-turn--typing" aria-label="Skippy is thinking">
              <i />
              <i />
              <i />
            </li>
          )}
        </ol>
      )}
      {talking ? (
        !staged && <SkippyLine />
      ) : historyOpen && signedIn ? null : (
        <>
          <SkippyComposer autoFocus />
          {signedIn && (
            <footer className="skp-foot">
              <TalkUsage />
              <SpendGauge />
            </footer>
          )}
        </>
      )}
      {moment && <Moment key={moment.id} kind={moment.kind} onDone={momentDone} />}
    </section>
  );
  // The dock floats over the viewport, so it lives at the Desk's root (its tokens and resets, none of its panels):
  // a panel's backdrop-filter would otherwise pin "fixed" to that panel instead of the screen. Off the Desk, the body.
  if (placement !== "dock" || typeof document === "undefined") return dialog;
  return createPortal(dialog, document.querySelector(".desk") ?? document.body);
}
