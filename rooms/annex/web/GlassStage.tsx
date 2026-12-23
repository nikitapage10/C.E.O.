import { useEffect, useRef, useState, type ReactNode } from "react";
import { reducedMotion } from "@ceo/engine/sigils/wvCanvas.ts";
import { isLite } from "@ceo/engine/web/lite.ts";
import { isPhone } from "@ceo/engine/web/phone.ts";
import { useSceneReady } from "@ceo/engine/web/roomReady.ts";
import type { GlassFocus, GlassHit, GlassView, Glasshouse as Scene, Weather } from "./glasshouse.ts";

/**
 * The Annex's stage (#1375): the inside of the Glasshouse in 3D (glasshouse.ts, lazy loaded with three.js), a name
 * riding each thing that grows, and a tag at the pointer over a lantern or a jar. On a device without WebGL a picture
 * of the same house stands in; everything in it is still reached from the rail and the cards the page lays over it.
 */

type GL = "idle" | "loading" | "on" | "off";

export interface StageName {
  /** What it rides: a pop-up's id, `nursery` or `idea:<id>` (glasshouse.ts `onPlace`). */
  id: string;
  name: string;
  note?: string;
  onPick: () => void;
}

export interface Tip {
  title: string;
  line: string;
  mark?: string;
}

export interface StageProps {
  view: GlassView;
  focus: GlassFocus;
  /** A pane lies over the house: it holds still under it. */
  paused: boolean;
  names: StageName[];
  /** The weather outside, or null for none known. */
  weather: Weather | null;
  /** The words for what the pointer is over; null for nothing to say. */
  tip: (hit: GlassHit) => Tip | null;
  onPick: (hit: GlassHit) => void;
  children?: ReactNode;
}

const hourNow = () => {
  const d = new Date();
  return d.getHours() + d.getMinutes() / 60;
};

/** How far the clock may run on, hours, before the light in the house is wrong. */
const DRIFT = 1;

/** The stage at the hour it is: left open for a while, it is made again in the new light the next time it is looked at,
 *  but never under a card or a pane somebody is using. */
export function GlassStage(props: StageProps) {
  const [made, setMade] = useState(0);
  const at = useRef(Date.now());
  const busy = useRef(false);
  busy.current = props.paused || !!props.focus;
  useEffect(() => {
    const look = () => {
      if (busy.current || document.visibilityState !== "visible" || Date.now() - at.current < DRIFT * 3_600_000) return;
      at.current = Date.now();
      setMade((n) => n + 1);
    };
    const timer = window.setInterval(look, 5 * 60_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return <Stage key={made} {...props} />;
}

function Stage({ view, focus, paused, names, weather, tip, onPick, children }: StageProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const at = useRef(new Map<string, [number, number, boolean]>());
  const [gl, setGl] = useState<GL>("idle");
  const [over, setOver] = useState<{ tip: Tip; x: number; y: number } | null>(null);
  useSceneReady(gl === "on" || gl === "off");
  const live = useRef({ view, focus, paused, tip, onPick });
  live.current = { view, focus, paused, tip, onPick };

  // The names ride what they name, and one that would cover a name already placed steps aside until there is room.
  const settle = useRef(0);
  const spread = useRef(() => {});
  spread.current = () => {
    settle.current = 0;
    const boxes: { l: number; r: number; t: number; b: number }[] = [];
    const wide = host.current?.clientWidth ?? 0;
    // Never over the room's own name.
    const head = host.current?.parentElement?.querySelector<HTMLElement>(".an-head");
    if (head) boxes.push({ l: head.offsetLeft, r: head.offsetLeft + head.offsetWidth, t: head.offsetTop, b: head.offsetTop + head.offsetHeight });
    for (const [id, el] of els.current) {
      const p = at.current.get(id);
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      // Whole on the screen, even when what it names stands half out of it.
      const x = p ? Math.max(w / 2 + 6, Math.min(wide - w / 2 - 6, p[0])) : 0;
      const box = p && { l: x - w / 2, r: x + w / 2, t: p[1] - h, b: p[1] };
      const ok = !!p?.[2] && !!box && box.t > 0 && !boxes.some((o) => o.l < box.r && box.l < o.r && o.t < box.b && box.t < o.b);
      if (ok) boxes.push(box);
      el.classList.toggle("is-away", !ok);
      if (p) el.style.transform = `translate(${Math.round(x)}px, ${Math.round(p[1])}px) translate(-50%, -100%)`;
    }
  };
  const respread = () => {
    if (!settle.current) settle.current = requestAnimationFrame(() => spread.current());
  };

  useEffect(() => {
    const cv = canvas.current;
    const el = host.current;
    if (!cv || !el) return;
    let dead = false;
    const start = () => {
      if (dead) return;
      setGl("loading");
      void import("./glasshouse.ts")
        .then((m) => {
          if (!m.canDraw3D()) throw new Error("no WebGL");
          return m.createGlasshouse(el, cv, {
            phone: isPhone(),
            reduce: reducedMotion(),
            lite: isLite(),
            view: live.current.view,
            hour: hourNow(),
            onPlace: (id, x, y, on) => {
              at.current.set(id, [x, y, on]);
              respread();
            },
            onPick: (hit) => live.current.onPick(hit),
            onHover: (hit, x, y) => {
              const t = hit && live.current.tip(hit);
              setOver(t ? { tip: t, x, y } : null);
            },
          });
        })
        .then((s) => {
          if (dead) return s.dispose();
          scene.current = s;
          if (live.current.focus) s.focus(live.current.focus);
          s.pause(live.current.paused);
          setGl("on");
        })
        .catch(() => !dead && setGl("off"));
    };
    const viaIdle = typeof window.requestIdleCallback === "function";
    const idle = viaIdle ? window.requestIdleCallback(start, { timeout: 600 }) : window.setTimeout(start, 120);
    return () => {
      dead = true;
      cancelAnimationFrame(settle.current);
      settle.current = 0;
      if (viaIdle) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const sig = JSON.stringify(view);
  useEffect(() => scene.current?.set(live.current.view), [sig, gl]);
  const where = JSON.stringify(focus);
  useEffect(() => {
    if (gl === "on") scene.current?.focus(live.current.focus);
    setOver(null);
  }, [where, gl]);
  const sky = JSON.stringify(weather);
  useEffect(() => scene.current?.weather(sky === "null" ? null : (JSON.parse(sky) as Weather)), [sky, gl]);
  useEffect(() => scene.current?.pause(paused), [paused, gl]);

  return (
    <section className="an-gh" data-gl={gl} data-near={focus ? focus.kind : "home"} data-held={paused || undefined} aria-label="The Glasshouse, from inside">
      {gl === "off" && <img className="an-gh-still" src="/desk/annex-still.webp" alt="" />}
      <div ref={host} className="an-gh-host">
        <canvas ref={canvas} className="an-gh-gl" aria-hidden="true" />
      </div>
      {gl === "on" && (
        <ul className="an-names">
          {names.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                className="an-name is-away"
                ref={(el) => {
                  if (!el) return void els.current.delete(n.id);
                  els.current.set(n.id, el);
                  respread();
                }}
                onClick={n.onPick}
              >
                <b>{n.name}</b>
                {n.note && <small>{n.note}</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {over && (
        <div className="an-tip" role="status" style={{ transform: `translate(${Math.round(over.x)}px, ${Math.round(over.y)}px) translate(-50%, calc(-100% - 18px))` }}>
          <b>{over.tip.title}</b>
          <span>{over.tip.line}</span>
          {over.tip.mark && <em>{over.tip.mark}</em>}
        </div>
      )}
      {children}
    </section>
  );
}
