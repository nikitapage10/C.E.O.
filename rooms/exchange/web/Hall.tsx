import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { reducedMotion } from "@ceo/engine/sigils/wvCanvas.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useSceneReady } from "@ceo/engine/web/roomReady.ts";
import type { HallView } from "../data/hall.ts";
import type { Frame, Hall as Scene } from "./hallScene.ts";

/**
 * The Exchange's stage (#823): the hall in 3D (hallScene.ts, lazy loaded with three.js) filling the screen under the
 * bar, and over it what the page lays there (the floor's words, or the open view) as children. Every column carries its
 * figure and its name as a tag you can press; the scene is told which part of the stage is free, so the columns always
 * stand clear of the words. Until the 3D is up, and without WebGL, the same tags stand as a plain row of filled bars,
 * so the floor is whole and usable at once. A position's name, side and share are private, for Hide.
 */

type GL = "idle" | "loading" | "on" | "off";
const PHONE_Q = "(max-width: 760px)";
export const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_Q).matches;
/** Room over the columns for their tags, and under them for the bar and their reflections. */
const TAGS = 112;
const PHONE_TAGS = 114;
/** On a phone's open view only the figures ride the columns: the open market is named right under them. */
const PHONE_FIGURES = 46;

export interface HallProps {
  view: HallView;
  /** The column open in the page, kept lit. */
  sel: string | null;
  /** Which of the page's views is on, so the free part of the stage is measured again when it changes. */
  at: string;
  label: string;
  onPick: (id: string) => void;
  children: ReactNode;
}

export function Hall({ view, sel, at, label, onPick, children }: HallProps) {
  const stage = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const spots = useRef(new Map<string, [number, number, number, number]>());
  const live = useRef(view);
  live.current = view;
  const [hot, setHot] = useState<string | null>(null);
  const [gl, setGl] = useState<GL>("idle");
  useSceneReady(gl === "on" || gl === "off");

  // ---- the free part of the stage: beside the words or the sheet; on a phone, between the words and the list ----
  const frame = useRef<Frame>({ left: 40, right: 40, top: TAGS, bottom: 120 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const measure = () => {
      const box = host.current!.getBoundingClientRect();
      const words = el.querySelector(".xc-hud");
      const sheet = el.querySelector(".xc-sheet");
      if (isPhone()) {
        const head = el.querySelector(".xc-hud-head");
        const foot = el.querySelector(".xc-hud-foot");
        // The words scroll with the page and the hall stands still, so they are measured from the page's own top.
        const top = el.getBoundingClientRect().top;
        const from = head ? head.getBoundingClientRect().bottom - top : 0;
        const to = foot ? foot.getBoundingClientRect().top - top : 224;
        frame.current = { left: 8, right: 8, top: head ? from + PHONE_TAGS : PHONE_FIGURES, bottom: Math.max(0, box.height - to + 42) };
        return;
      }
      frame.current = {
        left: words ? words.getBoundingClientRect().right - box.left + 48 : 24,
        right: sheet ? box.right - sheet.getBoundingClientRect().left + 24 : 32,
        top: TAGS + 44,
        bottom: 158,
      };
    };
    // The sheet slides in; its place is what it settles to.
    const settled = window.setTimeout(measure, 700);
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    for (const x of el.querySelectorAll(".xc-hud, .xc-hud-head, .xc-hud-foot")) ro?.observe(x);
    return () => {
      window.clearTimeout(settled);
      ro?.disconnect();
    };
  }, [at]);

  // ---- the tags ride their columns ----
  const place = (id: string) => {
    const el = els.current.get(id);
    const p = spots.current.get(id);
    if (!el || !p) return;
    el.style.setProperty("--gx", `${p[0].toFixed(1)}px`);
    el.style.setProperty("--gy", `${p[1].toFixed(1)}px`);
    el.style.setProperty("--gh", `${Math.max(0, p[2] - p[1]).toFixed(0)}px`);
    el.style.setProperty("--gw", `${Math.max(64, p[3] - 10).toFixed(0)}px`);
  };
  const ref = (id: string) => (el: HTMLElement | null) => {
    if (!el) els.current.delete(id);
    else {
      els.current.set(id, el);
      place(id);
    }
  };

  useEffect(() => {
    const cv = canvas.current;
    const el = host.current;
    if (!cv || !el) return;
    let dead = false;
    const start = () => {
      if (dead) return;
      setGl("loading");
      void import("./hallScene.ts")
        .then((m) => {
          if (!m.canDraw3D()) throw new Error("no WebGL");
          return m.createHall(el, cv, {
            phone: isPhone(),
            reduce: reducedMotion(),
            view: live.current,
            frame: () => frame.current,
            onPlace: (id, x, y, foot, room) => {
              spots.current.set(id, [x, y, foot, room]);
              place(id);
            },
          });
        })
        .then((s) => {
          if (dead) return s.dispose();
          scene.current = s;
          setGl("on");
        })
        .catch(() => !dead && setGl("off"));
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const viaIdle = typeof w.requestIdleCallback === "function";
    const idle = viaIdle ? w.requestIdleCallback!(start, { timeout: 600 }) : window.setTimeout(start, 120);
    return () => {
      dead = true;
      if (viaIdle) w.cancelIdleCallback?.(idle);
      else window.clearTimeout(idle);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const sig = useMemo(() => JSON.stringify(view), [view]);
  useEffect(() => {
    scene.current?.set(live.current);
  }, [sig, gl]);
  useEffect(() => {
    scene.current?.focus(hot ?? sel);
  }, [hot, sel, gl]);

  return (
    <section ref={stage} className="xc-hall" data-gl={gl} data-view={at} aria-label={label}>
      <div ref={host} className="xc-hall-host">
        <canvas ref={canvas} className="xc-hall-gl" aria-hidden="true" />
      </div>
      <ul className="xc-tags" aria-label="On the floor">
        {view.cols.map((c) => {
          const on = { ref: ref(c.id), className: "xc-tag", "data-tone": c.tone, "data-on": hot === c.id || sel === c.id || undefined, style: { "--fill": c.fill } as React.CSSProperties, onClick: () => onPick(c.id), onMouseEnter: () => setHot(c.id), onMouseLeave: () => setHot(null), onFocus: () => setHot(c.id), onBlur: () => setHot(null) };
          return (
            <li key={c.id}>
              {c.side !== undefined ? (
                <button type="button" {...on}>
                  <Private as="b">{c.odds}</Private>
                  <Private label="position hidden">{c.name}</Private>
                </button>
              ) : (
                <button type="button" {...on} title={c.question}>
                  <b>
                    {c.odds}
                    {c.move && <i>{c.move}</i>}
                  </b>
                  <span>{c.name}</span>
                  {c.note && <small>{c.note}</small>}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}
