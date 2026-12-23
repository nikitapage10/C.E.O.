import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { playGlitchIn } from "./glitchSound.ts";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { submindOf } from "../../../../packages/simulator/src/subminds.ts";
import { useSkippy } from "../skippy/chat.ts";
import { SKIPPY_CALL_PORTRAIT } from "../skippy/SkippyAvatar.tsx";
import { clock, talkLevel, talkMute, useTalk } from "../skippy/talk.ts";
import { setHoldMuted, useHold } from "../skippy/hold.ts";
import type { Holo } from "./holoScene.ts";
import { personaOf } from "./persona.ts";
import { expressionOf, useHolo, type Expression } from "./signal.ts";
import { Strand } from "../skippy/SkippyLine.tsx";
import { RESOLVE_MS, callLost, garbleNext, garbleShape } from "./connect.ts";
import "./hologram.css";

/**
 * The call's stage (#481, #490, #538): Skippy himself, inside the chat box rather than over it. While a call is on the
 * chat makes room under its header (`useHolo.slot`): him at the top, the conversation under him, the call's controls
 * along the foot. The three are laid out by the chat's own column (hologram.css gives this region `display: contents`),
 * so the box has one edge and nothing floats beside it, on a desktop or a phone. With the chat closed mid-call only the
 * controls stay, as a small bar in the corner.
 * His face follows the call (signal.ts) and his mouth his voice. When a submind takes the mic he takes its face and its
 * room's colour, with its name under him. Until the call connects he comes through garbled, and glitches into clarity
 * once it does; a call that drops glitches out (#1053, connect.ts).
 */

const STILL = "(prefers-reduced-motion: reduce)";
/** How long the boot's glitch runs as he appears (hologram.css holo-glitch), in ms. */
const BOOT_GLITCH_MS = 1000;
/** How long the channel-switch glitch runs when the mic changes hands, in ms. */
const SWITCH_MS = 700;

const media = (q: string) => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(q).matches;

export default function HologramStage({ leaving = false }: { leaving?: boolean }) {
  const phase = useTalk((s) => s.phase);
  const mode = useTalk((s) => s.mode);
  const elapsed = useTalk((s) => s.elapsed);
  const end = useTalk((s) => s.end);
  const reason = useTalk((s) => s.reason);
  const speaker = useHolo((s) => s.speaker);
  const muted = useHolo((s) => s.muted);
  const hidden = useHolo((s) => s.hidden);
  const holding = useHold((s) => s.playing);
  const holdMuted = useHold((s) => s.muted);
  const aside = useHold((s) => s.aside);
  const dockOpen = useSkippy((s) => s.open);
  const turns = useSkippy((s) => s.turns);
  const firstTurn = useHolo((s) => s.fromTurn);
  const line = [...turns].reverse().find((t) => t.who === "skippy" && !t.note && t.id > firstTurn)?.text ?? "";

  const swappedAt = useHolo((s) => s.swappedAt);
  const slot = useHolo((s) => s.slot);
  const [switching, setSwitching] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [expr, setExpr] = useState<Expression>("thinking");
  const canvas = useRef<HTMLCanvasElement>(null);
  const holo = useRef<Holo | null>(null);
  const connecting = phase === "starting" && !leaving;
  const lost = leaving && callLost(reason);
  const [clearing, setClearing] = useState(false);
  const inputs = useRef({ phase, mode, line, lost });
  inputs.current = { phase, mode, line, lost };
  // The chat's plain line steps aside while the stage carries the call's controls.
  useEffect(() => {
    useHolo.setState({ staged: true });
    return () => useHolo.setState({ staged: false });
  }, []);

  // He glitches into being (#1093): the boot's glitch (hologram.css holo-glitch, one second) with its sound.
  useEffect(() => {
    playGlitchIn(BOOT_GLITCH_MS);
  }, []);

  // Connected (#1053): the garble clears over RESOLVE_MS, the projection settling with it.
  const wasPhase = useRef(phase);
  useEffect(() => {
    const was = wasPhase.current;
    wasPhase.current = phase;
    if (was !== "starting" || phase !== "live") return;
    setClearing(true);
    // The glitch into clarity is heard as well as seen (#1093).
    playGlitchIn(RESOLVE_MS, 0.7);
    const t = window.setTimeout(() => setClearing(false), RESOLVE_MS + 100);
    return () => window.clearTimeout(t);
  }, [phase]);

  // The channel switch (#490): a short glitch whenever the mic changes hands.
  useEffect(() => {
    if (!swappedAt) return;
    setSwitching(true);
    const t = window.setTimeout(() => setSwitching(false), SWITCH_MS);
    return () => window.clearTimeout(t);
  }, [swappedAt]);

  // Skippy himself: three.js and his model, fetched now and not before. Again if the chat closes and opens mid-call.
  useEffect(() => {
    const el = canvas.current;
    if (!slot || !el) return;
    let alive = true;
    // A phone short of memory can take the picture away: his portrait stands in and the call carries on.
    const gone = () => {
      setReady(false);
      setFailed(true);
    };
    el.addEventListener("webglcontextlost", gone);
    const fit = () => holo.current?.resize(el.clientWidth, el.clientHeight, canvasDpr(1.75));
    const watch = new ResizeObserver(() => el.clientWidth && fit());
    import("./holoScene.ts")
      .then((m) => m.createHolo(el))
      .then((h) => {
        if (!alive) return h.dispose();
        holo.current = h;
        const who = useHolo.getState().speaker;
        h.setSpeaker(who, who ? submindOf(who).colour : null);
        fit();
        watch.observe(el);
        setFailed(false);
        setReady(true);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      watch.disconnect();
      el.removeEventListener("webglcontextlost", gone);
      holo.current?.dispose();
      holo.current = null;
      setReady(false);
    };
  }, [slot]);

  useEffect(() => {
    holo.current?.setSpeaker(speaker, speaker ? submindOf(speaker).colour : null);
  }, [speaker, ready]);

  // The loop: ~30 frames a second while the page is in view.
  useEffect(() => {
    const still = media(STILL);
    let raf = 0;
    let last = performance.now();
    let acc = 0;
    let shown: Expression | "" = "";
    // He comes through garbled until the call connects (#1053): counted only once the projection is up.
    let garble = 1;
    // Counted in wall time, so a slow device still clears in RESOLVE_MS rather than after so many frames.
    let wall = performance.now();
    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      acc += dt;
      if (acc < 1 / 32 || document.hidden) return;
      const step = acc;
      acc = 0;
      const s = useHolo.getState();
      const i = inputs.current;
      const e = expressionOf({ phase: i.phase, mode: i.mode, tools: s.tools, thinking: s.thinking, swappedAt: s.swappedAt, interruptedAt: s.interruptedAt, line: i.line, now: Date.now() });
      if (e !== shown) {
        shown = e;
        setExpr(e);
      }
      const level = i.phase === "live" ? talkLevel() : 0;
      if (holo.current) garble = garbleNext(garble, (t - wall) / 1000, i.phase === "starting" || i.lost);
      wall = t;
      if (!s.hidden) holo.current?.frame(step, { expr: e, persona: personaOf(s.speaker), level, speaking: i.mode === "speaking", still, garble: garbleShape(garble) });
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const who = speaker ? `Skippy, the ${submindOf(speaker).job}` : "Skippy, the Magnificent";
  const tint = speaker ? submindOf(speaker).colour : undefined;
  const live = phase === "live";
  const style = (tint ? { "--holo": tint } : undefined) as CSSProperties | undefined;
  const closed = !slot;
  // The chat is open but not in the page yet: nowhere to stand for a moment.
  if (closed && dockOpen) return null;

  const region = (
    <div
      className={`holo${closed ? " holo--closed" : ""}${leaving ? " holo--leaving" : ""}${hidden ? " holo--hidden" : ""}${ready ? " holo--ready" : ""}${failed ? " holo--failed" : ""}${switching ? " holo--switch" : ""}${connecting ? " holo--connecting" : ""}${clearing && !leaving ? " holo--clear" : ""}${lost ? " holo--lost" : ""}`}
      style={style}
      role="region"
      aria-label={`Call with ${who}`}
      data-expr={expr}
      data-speaker={speaker ?? "skippy"}
      data-face={personaOf(speaker).faces[expr]}
      data-manner={personaOf(speaker).manner}
      data-hold={holding ? "playing" : holdMuted ? "muted" : "ready"}
      data-link={lost ? "lost" : leaving ? "ended" : connecting ? "connecting" : "live"}
    >
      {!closed && (
        <div className="holo__stage">
          <div className="holo__fig" aria-hidden="true">
            <img className="holo__still" src={SKIPPY_CALL_PORTRAIT} alt="" />
            <canvas ref={canvas} className="holo__cv" />
          </div>
          {!ready && !failed && !leaving && <span className="holo__wait">Waking him up</span>}
          {/* Named only when it isn't Skippy: the chat's header already has his. */}
          <p className={`holo__name${speaker ? "" : " skp-sr"}`} aria-live="polite">
            {who}
          </p>
          {/* Hold music (#546): a small note while it plays, and his rare aside (voicing it would cost credits). */}
          {holding && !leaving && (
            <p className="holo__hold" aria-live="polite">
              <span className="holo__hold-note" aria-hidden="true">
                ♪
              </span>
              <span>{aside ? `“${aside}”` : "On hold"}</span>
            </p>
          )}
        </div>
      )}
      <div className="holo__bar">
        {!closed && <Strand ink={speaker ? tint : undefined} />}
        <div className="holo__pill">
          <p className="holo__state">
            <span className="holo__live">{leaving ? "Ended" : live ? "Live" : "Calling"}</span>
            {live && <span className="holo__clock">{clock(elapsed)}</span>}
          </p>
          {closed && (
            <button type="button" className="holo__btn" onClick={() => useSkippy.getState().setOpen(true)} aria-label="Open the chat" title="Open the chat">
              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
                <path d="M5 5h14v10h-8l-4 4v-4H5z" stroke="currentColor" strokeWidth="1.6" fill="none" strokeLinejoin="round" />
              </svg>
            </button>
          )}
          <button
            type="button"
            className={`holo__btn${muted ? " is-on" : ""}`}
            aria-pressed={muted}
            aria-label={muted ? "Unmute your microphone" : "Mute your microphone"}
            title={muted ? "Unmute" : "Mute"}
            disabled={!live}
            onClick={() => {
              const next = !muted;
              talkMute(next);
              useHolo.setState({ muted: next });
            }}
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
              <path d="M6 11a6 6 0 0 0 12 0M12 17v4M9 21h6" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
              {muted && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
            </svg>
          </button>
          <button
            type="button"
            className={`holo__btn holo__hold-btn${holdMuted ? " is-on" : ""}`}
            aria-pressed={holdMuted}
            aria-label={holdMuted ? "Turn hold music on" : "Mute hold music"}
            title={holdMuted ? "Hold music: off" : "Hold music: on"}
            onClick={() => setHoldMuted(!holdMuted)}
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path d="M9 17V6l10-2v11" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinejoin="round" />
              <circle cx="6.5" cy="17" r="2.5" fill="currentColor" />
              <circle cx="16.5" cy="15" r="2.5" fill="currentColor" />
              {holdMuted && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
            </svg>
          </button>
          {!closed && <button
            type="button"
            className="holo__btn"
            aria-pressed={hidden}
            aria-label={hidden ? "Show the hologram" : "Hide the hologram (the call carries on)"}
            title={hidden ? "Show him" : "Hide him"}
            onClick={() => useHolo.setState({ hidden: !hidden })}
          >
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12z" stroke="currentColor" strokeWidth="1.6" fill="none" />
              <circle cx="12" cy="12" r="2.6" fill="currentColor" />
              {!hidden && <path d="M4 4l16 16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />}
            </svg>
          </button>}
          <button type="button" className="holo__btn holo__end" onClick={() => void end()} aria-label="End the call">
            <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true">
              <path d="M3 14c5-5 13-5 18 0l-2.5 2.5-3.5-1.5v-2.5a10 10 0 0 0-6 0V15l-3.5 1.5z" fill="currentColor" />
            </svg>
            <span>End</span>
          </button>
        </div>
      </div>
    </div>
  );
  return createPortal(region, slot ?? document.querySelector(".desk") ?? document.body);
}
