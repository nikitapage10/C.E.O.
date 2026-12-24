import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { reducedMotion } from "@ceo/engine/sigils/wvCanvas.ts";
import { useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { barSays, barTicks, barWhen, chartRange, gridLines, type HallView } from "../data/hall.ts";
import { pct } from "../data/polymarket.ts";
import type { Frame, Hall as Scene } from "./hallScene.ts";

/**
 * The Exchange's stage (#823): the big chart in 3D (hallScene.ts, lazy loaded with three.js) filling the top of the page,
 * with its words beside it as children. The scene is told which part of the stage is free, so the chart always stands
 * clear of them, and says where each figure goes: the scale, the times, the last price. Point at a bar, or step along
 * them with the arrows, to read it. Until the 3D is up, and without WebGL, the same bars stand drawn flat.
 */

type GL = "idle" | "loading" | "on" | "off";
const PHONE_Q = "(max-width: 760px)";
export const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_Q).matches;

export interface HallProps {
  view: HallView;
  /** What to say where the chart would be, when there is none. */
  empty: string;
  label: string;
  children: ReactNode;
}

export function Hall({ view, empty, label, children }: HallProps) {
  const stage = useRef<HTMLElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const spots = useRef(new Map<string, [number, number]>());
  const live = useRef(view);
  live.current = view;
  const [hot, setHot] = useState<number | null>(null);
  const [gl, setGl] = useState<GL>("idle");
  useSceneReady(gl === "on" || gl === "off");

  // ---- the free part of the stage: beside the words; on a phone, under them ----
  const frame = useRef<Frame>({ left: 40, right: 90, top: 90, bottom: 90 });
  useEffect(() => {
    const el = stage.current;
    const words = el?.querySelector<HTMLElement>(".xc-hud");
    if (!el || !words) return;
    const measure = () => {
      const f = isPhone() ? { left: 14, right: 50, top: words.offsetTop + words.offsetHeight + 30, bottom: 84 } : { left: words.offsetLeft + words.offsetWidth + 56, right: 96, top: 104, bottom: 150 };
      frame.current = f;
      for (const k of ["left", "right", "top", "bottom"] as const) el.style.setProperty(`--f-${k}`, `${Math.round(f[k])}px`);
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    ro?.observe(words);
    return () => ro?.disconnect();
  }, []);

  // ---- the figures ride the chart ----
  const place = useCallback((id: string) => {
    const el = els.current.get(id);
    const p = spots.current.get(id);
    if (!el || !p) return;
    let x = p[0];
    if (id === "hot") {
      const half = el.offsetWidth / 2 + 8;
      x = Math.max(half, Math.min((host.current?.clientWidth ?? 0) - half, x));
    }
    el.style.transform = `translate(${x.toFixed(1)}px, ${p[1].toFixed(1)}px)`;
    el.dataset.at = "";
  }, []);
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
            onPlace: (id, x, y) => {
              spots.current.set(id, [x, y]);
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
  }, [place]);

  const { chart } = view;
  const n = chart.bars.length;
  const sig = useMemo(() => JSON.stringify(view), [view]);
  useEffect(() => {
    scene.current?.set(live.current);
  }, [sig, gl]);
  useEffect(() => setHot(null), [view.id, chart.step]);
  useEffect(() => {
    scene.current?.focus(hot);
  }, [hot, gl]);

  const range = useMemo(() => chartRange(chart.bars), [chart]);
  const grid = useMemo(() => (n ? gridLines(range) : []), [range, n]);
  const ticks = useMemo(() => barTicks(n, isPhone() ? 4 : 6), [n]);
  const now = chart.bars[n - 1]?.[3];
  const read = hot !== null && hot < n ? hot : null;

  const point = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.buttons) return;
    const box = host.current!.getBoundingClientRect();
    setHot(scene.current?.barAt(e.clientX - box.left) ?? null);
  };
  const step = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!d || !n) return;
    e.preventDefault();
    e.stopPropagation();
    setHot((i) => Math.max(0, Math.min(n - 1, (i ?? n) + d)));
  };

  return (
    <section ref={stage} className="xc-hall" data-gl={gl} data-tone={view.move && Math.abs(view.move) >= 0.005 ? (view.move > 0 ? "up" : "down") : "flat"} aria-label={label}>
      <div
        ref={host}
        className="xc-hall-host"
        {...(n > 0 && { role: "slider", tabIndex: 0, "aria-label": "The price through the chart", "aria-valuemin": 0, "aria-valuemax": n - 1, "aria-valuenow": read ?? n - 1, "aria-valuetext": barSays(chart, read ?? n - 1) })}
        onPointerMove={(e) => e.pointerType === "mouse" && point(e)}
        onPointerDown={(e) => e.pointerType !== "mouse" && point(e)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setHot(null)}
        onKeyDown={step}
        onBlur={() => setHot(null)}
      >
        <canvas ref={canvas} className="xc-hall-gl" aria-hidden="true" />
      </div>
      {gl !== "on" && n > 0 && <Flat view={view} range={range} grid={grid} />}
      {gl === "on" && n > 0 && (
        <div className="xc-marks" aria-hidden="true">
          {grid
            .filter((p) => now === undefined || Math.abs(p - now) > (range.hi - range.lo) * 0.045)
            .map((p) => (
              <span key={`g:${p}`} ref={ref(`g:${p}`)} className="xc-mark is-price">
                <i>{pct(p)}</i>
              </span>
            ))}
          {ticks.map((i) => (
            <span key={`t:${i}`} ref={ref(`t:${i}`)} className="xc-mark is-time">
              <i>{barWhen(chart, i)}</i>
            </span>
          ))}
          {now !== undefined && (
            <span ref={ref("now")} className="xc-mark is-now">
              <i>{pct(now)}</i>
            </span>
          )}
          {read !== null && (
            <span ref={ref("hot")} className="xc-mark is-hot">
              <i>{barSays(chart, read)}</i>
            </span>
          )}
        </div>
      )}
      {!n && <p className="xc-empty">{empty}</p>}
      {children}
    </section>
  );
}

/** The same bars, flat: until the 3D is up, and where it can't be. */
function Flat({ view, range, grid }: { view: HallView; range: { lo: number; hi: number }; grid: readonly number[] }) {
  const { bars } = view.chart;
  const y = (p: number) => (1 - (p - range.lo) / (range.hi - range.lo || 1)) * 100;
  const w = 100 / bars.length;
  return (
    <div className="xc-flat" aria-hidden="true">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none">
        {bars.map(([o, h, l, c], i) => (
          <g key={i} data-tone={Math.abs(c - o) < 0.0004 ? "flat" : c > o ? "up" : "down"}>
            <path d={`M${(i + 0.5) * w} ${y(h)}V${y(l)}`} vectorEffect="non-scaling-stroke" />
            <rect x={i * w + w * 0.19} width={w * 0.62} y={y(Math.max(o, c))} height={Math.max(0.8, Math.abs(y(o) - y(c)))} />
          </g>
        ))}
      </svg>
      {grid.map((p) => (
        <span key={p} style={{ top: `${y(p)}%` }}>
          {pct(p)}
        </span>
      ))}
    </div>
  );
}
