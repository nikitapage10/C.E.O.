import { useCallback, useEffect, useRef, useState } from "react";
import { askRoom, handsFreeSupported, listen, recall, remember, setOwnVoice, silentWav, speakLine, useRoomMic, type Listener } from "@ceo/desk/roomvoice/roomVoice.ts";
import { useTalk } from "@ceo/desk/skippy/talk.ts";
import { duckable } from "@ceo/engine/web/siteSound.ts";
import { orderOf, type Order } from "./order.ts";

/** This much quiet after the last word, and what was said counts. */
const QUIET_MS = 900;
/** A gap between words this long starts a new thing said. */
const BREATH_MS = 600;
const SHOWN_MS = 9_000;

/**
 * Hands-free in the cook view: on from one tap, it listens until it's turned off or cooking closes. The words are read on
 * the device (order.ts); only something said to Skippy by name that the counter can't do itself goes to him.
 */
export function useEar(act: (o: Order) => void) {
  const [on, setOn] = useState(false);
  /** What's being heard, or what was answered. */
  const [line, setLine] = useState<{ text: string; from: "him" | "skippy" | "note" } | null>(null);
  const run = useRef(act);
  useEffect(() => {
    run.current = act;
  });
  const player = useRef<HTMLAudioElement | null>(null);
  const speaking = useRef(false);
  const wake = useRef<() => void>(() => undefined);
  const live = useRef(0);

  /** Shows it, and says it in Skippy's voice. The ear is shut meanwhile, so it never hears itself. */
  const say = useCallback(async (text: string, audio?: string) => {
    const n = ++live.current;
    setLine({ text, from: "skippy" });
    const done = () => {
      if (n !== live.current) return;
      speaking.current = false;
      wake.current();
      window.setTimeout(() => n === live.current && setLine(null), SHOWN_MS);
    };
    const a = player.current;
    const sound = a ? (audio ?? (await speakLine("haven", text))) : undefined;
    if (n !== live.current) return;
    if (!a || !sound) return done();
    speaking.current = true;
    wake.current();
    a.onended = done;
    a.onerror = done;
    a.src = `data:audio/mpeg;base64,${sound}`;
    a.play().catch(done);
  }, []);

  const ask = useCallback(
    async (text: string) => {
      const n = ++live.current;
      setLine({ text: "One moment", from: "note" });
      const { turns, last } = recall("haven");
      const got = await askRoom("haven", { text }, turns, last);
      if (n !== live.current) return;
      if (got.ok) remember("haven", text, got.say, got.kind);
      await say(got.say, got.audio);
    },
    [say],
  );

  const toggle = useCallback(() => {
    if (!on) {
      // Inside the tap, so the phone lets an answer play later.
      player.current ??= duckable(new Audio());
      player.current.src = silentWav();
      player.current.play().catch(() => undefined);
      setLine({ text: "Say next, back, read it or start the timer. For anything else, start with Skippy.", from: "note" });
    } else setLine(null);
    setOn(!on);
  }, [on]);

  useEffect(() => {
    if (!on) return;
    const turn = live;
    let ear: Listener | null = null;
    let quiet: number | undefined;
    let again: number | undefined;
    let used = 0;
    let fails = 0;
    let opened = 0;
    const shut = () => {
      window.clearTimeout(quiet);
      window.clearTimeout(again);
      ear?.cancel();
      ear = null;
    };
    const free = () => !speaking.current && document.visibilityState === "visible" && useRoomMic.getState().phase !== "listening" && useTalk.getState().phase === "idle";
    const open = () => {
      window.clearTimeout(again);
      if (ear) return;
      if (!free()) return void (again = window.setTimeout(open, 1_000));
      used = 0;
      // Where the last breath was: "next" right after a chat with someone still counts.
      let breath = 0;
      let length = 0;
      let heardAt = -Infinity;
      opened = performance.now();
      let mine: Listener | null = null;
      let over = false;
      mine = listen(
        (words) => {
          if (ear !== mine) return;
          fails = 0;
          if (words.length < used) used = breath = 0;
          if (performance.now() - heardAt > BREATH_MS) breath = Math.min(length, words.length);
          heardAt = performance.now();
          length = words.length;
          const said = words.slice(used).trim();
          if (!said) return;
          const n = ++live.current;
          setLine({ text: said, from: "him" });
          window.clearTimeout(quiet);
          quiet = window.setTimeout(() => {
            used = words.length;
            const o = orderOf(said) ?? orderOf(words.slice(breath));
            if (o) {
              setLine(null);
              run.current(o);
            } else window.setTimeout(() => n === live.current && setLine(null), 600);
          }, QUIET_MS);
        },
        () => {
          // The phone ends a listen now and then. Start the next, unless it never really opened.
          over = true;
          if (ear !== mine && ear) return;
          ear = null;
          fails = performance.now() - opened < 1_200 ? fails + 1 : 0;
          if (fails > 4) {
            setOn(false);
            setLine({ text: "I can't hear you here. Check that the microphone is allowed for this site.", from: "note" });
            return;
          }
          again = window.setTimeout(open, 300);
        },
      );
      ear = over ? null : mine;
    };
    wake.current = () => {
      if (speaking.current) shut();
      else open();
    };
    const back = () => (document.visibilityState === "visible" ? open() : shut());
    document.addEventListener("visibilitychange", back);
    setOwnVoice({ space: false, listening: true });
    open();
    return () => {
      document.removeEventListener("visibilitychange", back);
      wake.current = () => undefined;
      shut();
      setOwnVoice(null);
      turn.current++;
      speaking.current = false;
      player.current?.pause();
    };
  }, [on]);

  return { on, line, toggle, say, ask, hide: () => setLine(null), can: handsFreeSupported() };
}
