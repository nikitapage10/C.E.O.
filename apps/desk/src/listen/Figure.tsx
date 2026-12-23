import { canvasDpr } from "@ceo/engine/web/phone.ts";
import { useEffect, useRef, useState } from "react";
import type { Holo } from "../hologram/holoScene.ts";
import { personaOf } from "../hologram/persona.ts";
import type { Expression } from "../hologram/signal.ts";
import { level } from "./player.ts";
import type { ListenPhase } from "./session.ts";

const MOOD: Record<ListenPhase, Expression> = { idle: "smug", listening: "listening", thinking: "thinking", speaking: "smug" };
type Room = Parameters<typeof personaOf>[0];

/**
 * Skippy himself on the Listen page: the calls' own figure (hologram/holoScene.ts), his mouth on the answer's sound and
 * a submind's face when one chimes in. It is fetched only once the page is already listening, so it never holds up the
 * microphone; his portrait stands there until it is drawn, and stays where it can't be.
 */
export function Figure({ phase, room, colour }: { phase: ListenPhase; room: string | null; colour: string | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const holo = useRef<Holo | null>(null);
  const [ready, setReady] = useState(false);
  const inputs = useRef({ phase, room });
  inputs.current = { phase, room };

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let alive = true;
    let raf = 0;
    const lost = () => {
      cancelAnimationFrame(raf);
      setReady(false);
    };
    const fit = () => el.clientWidth && holo.current?.resize(el.clientWidth, el.clientHeight, canvasDpr(1.75));
    const watch = new ResizeObserver(fit);
    el.addEventListener("webglcontextlost", lost);
    const later = window.setTimeout(() => {
      import("../hologram/holoScene.ts")
        .then((m) => m.createHolo(el))
        .then((h) => {
          if (!alive) return h.dispose();
          holo.current = h;
          fit();
          watch.observe(el);
          let last = performance.now();
          let acc = 0;
          const tick = (t: number) => {
            raf = requestAnimationFrame(tick);
            acc += Math.min(0.1, (t - last) / 1000);
            last = t;
            // About 30 frames a second, and none while the page is away.
            if (acc < 1 / 32 || document.hidden) return;
            const i = inputs.current;
            h.frame(acc, { expr: MOOD[i.phase], persona: personaOf(i.room as Room), level: level(), speaking: i.phase === "speaking", still });
            acc = 0;
          };
          raf = requestAnimationFrame(tick);
          setReady(true);
        })
        .catch(() => undefined);
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(later);
      cancelAnimationFrame(raf);
      watch.disconnect();
      el.removeEventListener("webglcontextlost", lost);
      holo.current?.dispose();
      holo.current = null;
    };
  }, []);

  useEffect(() => holo.current?.setSpeaker(room, colour), [room, colour, ready]);

  return (
    <div className="ls__fig" data-ready={ready || undefined} aria-hidden="true">
      <img src="/desk/skippy-call.webp" alt="" width={320} height={320} />
      <canvas ref={canvas} />
    </div>
  );
}
