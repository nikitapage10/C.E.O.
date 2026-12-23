import { Fragment, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { duckable } from "@ceo/engine/web/siteSound.ts";
import { wordsOf, type Tale } from "../../../api/_haven/plantShape.ts";

/**
 * A tale read aloud (#1352): the recording plays, each word lights as it is said, and the panel scrolls to keep up. The
 * words are lit straight in the page (React draws them once), a frame at a time from the player's own clock.
 */

/** After a scroll by hand, the panel is left alone this long. */
const HANDS_OFF = 6_000;
/** How far down the panel the line being read sits. */
const LINE_AT = 0.36;

/** How many words have started by `t`. */
export function saidBy(starts: readonly number[], t: number): number {
  let lo = 0, hi = starts.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (starts[mid]! <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export type Telling = "off" | "loading" | "on" | "paused" | "failed";

export function useTale(id: string | null, tale: Tale | undefined, panel: RefObject<HTMLElement | null>): { state: Telling; toggle: () => void; clock: () => { t: number; on: boolean } } {
  const [state, setState] = useState<Telling>("off");
  const audio = useRef<HTMLAudioElement | null>(null);
  const on = tale ? id : null, at = tale?.at;

  // Another plant, or the page closed: the reading stops.
  useEffect(() => {
    setState("off");
    return () => {
      const a = audio.current;
      audio.current = null;
      if (!a) return;
      a.pause();
      a.removeAttribute("src");
      a.load();
    };
  }, [on, at]);

  const toggle = useCallback(() => {
    if (!on) return;
    const had = audio.current;
    if (had && !had.error) return void (had.paused ? had.play().catch(() => setState("failed")) : had.pause());
    const a = duckable(new Audio(`/api/haven?view=tale&id=${encodeURIComponent(on)}&v=${at}`));
    audio.current = a;
    const mine = (s: Telling) => () => audio.current === a && setState(s);
    // On a slow page these can land after he has paused it, and must not undo that.
    a.addEventListener("playing", () => !a.paused && mine("on")());
    a.addEventListener("waiting", () => !a.paused && mine("loading")());
    a.addEventListener("pause", () => !a.ended && mine("paused")());
    a.addEventListener("ended", mine("off"));
    a.addEventListener("error", mine("failed"));
    setState("loading");
    a.play().catch(() => a.error === null && mine("paused")());
  }, [on, at]);

  const running = state === "on" || state === "loading" || state === "paused";
  useEffect(() => {
    const box = panel.current;
    if (!running || !box || !tale) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let words: HTMLElement[] = [], lit = 0, frame = 0, top = box.scrollTop, hands = 0, then = 0;
    const hand = () => void (hands = performance.now());
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const dt = Math.min(0.25, (now - then) / 1000);
      then = now;
      const a = audio.current;
      if (!a) return;
      if (!words[0]?.isConnected) [words, lit] = [[...box.querySelectorAll<HTMLElement>(".pl-w")], 0];
      const n = Math.min(words.length, saidBy(tale.starts, a.currentTime));
      if (n !== lit) {
        words[lit - 1]?.classList.remove("is-now");
        for (; lit < n; lit++) words[lit]!.classList.add("is-said");
        for (; lit > n; lit--) words[lit - 1]!.classList.remove("is-said");
        words[n - 1]?.classList.add("is-now");
      }
      const line = words[Math.max(0, n - 1)];
      if (!line || a.paused || performance.now() - hands < HANDS_OFF) return void (top = box.scrollTop);
      const want = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, box.scrollTop + line.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight * LINE_AT));
      // More than a screen away (the tale has just begun): there at once. Otherwise by the clock, however slow the frames.
      top = still || Math.abs(want - top) < 0.5 || Math.abs(want - top) > box.clientHeight ? want : top + (want - top) * (1 - Math.exp(-dt * 3.7));
      box.scrollTop = top;
    };
    frame = requestAnimationFrame(step);
    for (const e of ["wheel", "touchmove", "pointerdown", "keydown"]) box.addEventListener(e, hand, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      for (const e of ["wheel", "touchmove", "pointerdown", "keydown"]) box.removeEventListener(e, hand);
      for (const w of words) w.classList.remove("is-said", "is-now");
    };
  }, [running, tale, panel]);

  const clock = useCallback(() => { const a = audio.current; return { t: a?.currentTime ?? 0, on: !!a && !a.paused && a.readyState > 2 }; }, []);
  return { state: on ? state : "off", toggle, clock };
}

export function TellButton({ state, secs, onTap }: { state: Telling; secs: number; onTap: () => void }) {
  const playing = state === "on" || state === "loading";
  return (
    <button type="button" className="pl-tell" data-state={state} onClick={onTap}>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d={playing ? "M5 4h3.4v12H5zM11.6 4H15v12h-3.4z" : "M6 3.6v12.8L16.4 10z"} />
      </svg>
      <span>
        {playing ? "Pause the tale" : state === "paused" ? "Go on with the tale" : state === "failed" ? "It didn't play. Try again" : "Tell the tale"}
      </span>
      {state === "off" && <small>{Math.floor(secs / 60)}:{String(Math.round(secs) % 60).padStart(2, "0")}</small>}
    </button>
  );
}

/** A tale's paragraphs, word by word when there is a recording to follow. */
export function TaleText({ text, told }: { text: readonly string[]; told: boolean }) {
  return text.map((t) => (
    <p key={t}>
      {told
        ? wordsOf(t).map((w, i) => (
            <Fragment key={i}>
              {i > 0 && " "}
              <span className="pl-w">{w}</span>
            </Fragment>
          ))
        : t}
    </p>
  ));
}
