import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "@fontsource-variable/geist/wght.css";
import { Private } from "@ceo/engine/web/Private.tsx";
import { place, taskLength, useHome } from "../data.ts";
import type { Task } from "../model.ts";
import { googleNote, useGoogleCalendar } from "../calendar.ts";
import { plansOf, startOf } from "../plans.ts";
import { titleOf } from "../thread.ts";
import { addDays, clock, clockAp } from "../time.ts";
import { open } from "../ui.ts";
import { bendAt } from "../pull/pull.ts";
import { PullLine, stands } from "../pull/Pull.tsx";
import { usePull } from "../pull/usePull.ts";
import { markFor } from "../../../../api/_home/marks.ts";
import { heightAt, hourAt, hoursOf, shapeOf, xOf, type Box, type Frame, type Knot } from "./shape.ts";
import { startStream, type Stream } from "./stream.ts";
import "./current.css";

/**
 * The current with the day's words on it (#1360). `near` is the phone's: from now on, a few words. What stands over it
 * (`children`) marks itself `data-keep`, and the words of the day keep clear of it. A to-do let go over it gets that hour.
 */

const FONT = '"Geist Variable", system-ui, sans-serif';
let pen: CanvasRenderingContext2D | null = null;
const wide = (t: string, font: string): number => {
  pen ??= document.createElement("canvas").getContext("2d");
  if (!pen) return t.length * 9;
  pen.font = `${font} ${FONT}`;
  return pen.measureText(t).width;
};
/** So any part of the page can send light down it. */
const streams = new Set<Stream>();
export const pulse = () => streams.forEach((s) => s.pulse());

interface Said extends Knot {
  n: string;
  s: string;
  full: string;
  past: boolean;
}

export function Stage({ near = false, children }: { near?: boolean; children?: ReactNode }) {
  const h = useHome(), next = addDays(h.today, 1);
  const today = useMemo(() => plansOf(h.cal.day(h.today)), [h.cal, h.today]);
  const tomorrow = useMemo(() => plansOf(h.cal.day(next), h.cal.day(h.today)), [h.cal, h.today, next]);
  // With nothing left today, it opens on tomorrow.
  const left = today.some((p) => (p.home ?? p.e.b) > h.hour), [picked, pick] = useState<0 | 1 | null>(null);
  const which = picked ?? (!left && tomorrow.length ? 1 : 0), day = which ? next : h.today, hour = which ? null : h.hour;
  const plans = (which ? tomorrow : today).filter((p) => !near || which || (p.home ?? p.e.b) > h.hour), bars = h.cal.bars(day);
  // The check-in (#1394): the line is level but for what he pulled up or down.
  const begun = useMemo(() => today.map((p) => ({ ...p, e: { ...p.e, a: startOf(p) } })), [today]);
  const pull = usePull(begun, near ? h.hour - 0.85 : 0, hour !== null), reach = near ? 44 : 68;

  const google = useGoogleCalendar((g) => g.state), note = near ? null : googleNote(google);

  const root = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), stream = useRef<Stream | null>(null);
  const [size, setSize] = useState<{ W: number; H: number; keep: Box[] } | null>(null), [font, setFont] = useState(0), [plain, setPlain] = useState(false);
  useLayoutEffect(() => {
    const el = root.current!;
    const read = () => {
      const r = el.getBoundingClientRect();
      const keep = [...el.querySelectorAll<HTMLElement>("[data-keep]")].map((k) => k.getBoundingClientRect()).filter((k) => k.width).map((k) => ({ x: Math.round(k.x - r.x), y: Math.round(k.y - r.y), w: Math.round(k.width), h: Math.round(k.height) }));
      const now = { W: Math.round(r.width), H: Math.round(r.height), keep };
      setSize((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now));
    };
    const ro = new ResizeObserver(read);
    ro.observe(el);
    el.querySelectorAll("[data-keep]").forEach((k) => ro.observe(k));
    read();
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    let here = true;
    void Promise.all([document.fonts?.load(`500 16px ${FONT}`), document.fonts?.load(`350 30px ${FONT}`)]).then(() => here && setFont(1), () => {});
    return () => void (here = false);
  }, []);

  const mine = plans.filter((p) => !p.theirs), first = mine.find((p) => hour === null || startOf(p) > hour) ?? null;
  const said: Said[] = plans.map((p) => {
    const lead = p === first && !which, n = titleOf(p.e.n, near ? 24 : lead ? 34 : 28);
    const mark = which ? null : markFor(h.facts.marks, p.e)?.[1];
    const s = mark ? `${clockAp(p.e.a)}, ${stands({ mark }).toLowerCase()}` : p.leave !== null && (hour === null || p.leave > hour) ? `${clockAp(p.e.a)}, leave by ${clock(p.leave)}` : hour !== null && p.e.a <= hour && p.e.b > hour ? `Until ${clock(p.e.b)}` : clockAp(p.e.a);
    const w = Math.ceil(Math.max(wide(n, lead ? (near ? "400 19px" : "350 27px") : near ? "500 14px" : "500 15px"), wide(s, near ? "400 13px" : "400 14px"))) + 2;
    return { id: p.e.id, a: startOf(p), b: Math.max(p.home ?? p.e.b, startOf(p) + 0.2), w, h: lead ? (near ? 43 : 56) : near ? 36 : 40, next: lead, theirs: p.theirs, n, s, full: p.e.n, past: hour !== null && (p.home ?? p.e.b) <= hour };
  });
  const key = JSON.stringify([size, font, said, near ? Math.floor(h.hour * 4) : 0, which]);
  const view = useMemo(() => {
    if (!size) return null;
    const { W, H, keep } = size, top = near ? Math.max(0, ...keep.filter((k) => k.y < H * 0.4).map((k) => k.y + k.h)) : 0;
    const f: Frame = { W, H, keep, ...hoursOf(said, near && hour !== null ? Math.floor(hour * 4) / 4 : hour, near), mid: near ? top + (H - top) * 0.52 : H * 0.57, swing: 5, loose: near ? 42 : Math.min(104, W * 0.07), tight: near ? 10 : 24, pad: near ? 16 : Math.min(56, W * 0.04) };
    return { f, s: shapeOf(said, f) };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const nowX = view ? (hour === null ? -view.f.W : xOf(view.f, hour)) : 0;
  useEffect(() => {
    if (!view) return;
    if (stream.current) return stream.current.day(view.s);
    const s = startStream(canvas.current!, view.s, nowX, near ? 4000 : 9000);
    if (!s) return setPlain(true);
    stream.current = s;
    streams.add(s);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => stream.current?.now(nowX), [nowX]);
  useEffect(
    () => () => {
      if (!stream.current) return;
      streams.delete(stream.current);
      stream.current.stop();
      stream.current = null;
    },
    [],
  );

  const lifts = view ? Object.values(pull.marks) : [];
  /** How far the line is pulled at `x`, in pixels. */
  const bend = (x: number) => (view && lifts.length ? -bendAt(lifts, hourAt(view.f, x)) * reach : 0);
  const at = useRef({ view, day, hour });
  at.current = { view, day, hour };
  useEffect(() => {
    const el = root.current!;
    const drop = (e: Event) => {
      const { t, x } = (e as CustomEvent<{ t: Task; x: number }>).detail, now = at.current;
      if (!now.view) return;
      const a = Math.round(hourAt(now.view.f, x - el.getBoundingClientRect().left) * 4) / 4;
      place(t, now.day, Math.max(now.hour === null ? 0 : Math.ceil(now.hour * 4) / 4, Math.min(24 - taskLength(t), a)));
      pulse();
    };
    el.addEventListener("hm-place", drop);
    return () => el.removeEventListener("hm-place", drop);
  }, []);

  const of = (id: string) => said.find((x) => x.id === id)!;
  const go = (id: string) => open("calendar", { event: id, calDay: day, calView: "day" });
  return (
    <div className="hm-cs" ref={root} data-near={near || undefined}>
      <canvas ref={canvas} aria-hidden="true" />
      {children}
      <section className="hm-hrs" aria-label="Schedule">
        {view && (
          <svg width={view.f.W} height={view.f.H} aria-hidden="true">
            <radialGradient id="hm-gw">
              <stop offset="0.15" stopColor="#ffe4b8" stopOpacity="0.62" />
              <stop offset="0.5" stopColor="#ffd9a0" stopOpacity="0.16" />
              <stop offset="1" stopColor="#ffd9a0" stopOpacity="0" />
            </radialGradient>
            {plain && <path className="hm-pl" d={line(view.s.run, view.s.x0, view.s.x1)} />}
            {view.s.labels.map((l) => (
              <line key={l.id} x1={l.px} x2={l.px} y1={l.above ? l.y + 2 : l.py + 5} y2={l.above ? l.py - 5 : l.y + l.h - 2} transform={`translate(0 ${bend(l.px)})`} className={of(l.id).past || of(l.id).theirs ? "dim" : ""} />
            ))}
            {hour !== null && (
              <g transform={`translate(${nowX} ${heightAt(view.s, nowX) + bend(nowX)})`}>
                <circle r="22" fill="url(#hm-gw)" />
                <circle r="4.5" fill="#fff" />
              </g>
            )}
          </svg>
        )}
        {view?.s.labels.map((l) => {
          const x = of(l.id);
          return (
            <button key={l.id} type="button" className={`hm-ev ${x.next ? "nx" : ""} ${x.past ? "past" : ""} ${x.theirs ? "th" : ""} ${l.left ? "lf" : ""}`} style={{ left: l.x, top: l.y + bend(l.px), width: l.w, height: l.h }} title={x.full} onClick={() => go(l.id)}>
              <b>
                <Private>{x.n}</Private>
              </b>
              <span>{x.s}</span>
            </button>
          );
        })}
        {view?.s.bare.map((l) => (
          <button key={l.id} type="button" className="hm-ev bare" style={{ left: l.px - 12, top: l.py + bend(l.px) - 12 }} title={of(l.id).full} aria-label={`${of(l.id).n}, ${of(l.id).s}`} onClick={() => go(l.id)} />
        ))}
        {note ? (
          <p className="hm-no">
            {note}
            {google === "failed" && (
              <button type="button" onClick={() => void useGoogleCalendar.getState().read()}>
                Try again
              </button>
            )}
            {(google === "not-connected" || google === "refused") && <a href="/connect">Connect</a>}
          </p>
        ) : (
          which === 1 && !said.length ? <p className="hm-no">Nothing planned tomorrow</p> : which === 0 && pull.fresh && <p className="hm-no hm-hint" data-keep="">{near ? "Pull it up if it gave you energy, down if it took it" : "Pull the line up when something gives you energy, down when it takes it"}</p>
        )}
        <div className="hm-days" data-keep="">
          {([["Today", 0], ["Tomorrow", 1]] as const).map(([t, k]) => (
            <button key={t} type="button" aria-pressed={which === k} onClick={() => pick(k)}>
              {t}
            </button>
          ))}
          {bars.length > 0 && (
            <button type="button" className="hm-all" onClick={() => open("calendar", { calDay: day, calView: "day" })}>
              <Private>{`All day: ${titleOf(bars[0]!.n, near ? 20 : 34)}${bars.length > 1 ? ` and ${bars.length - 1} more` : ""}`}</Private>
            </button>
          )}
        </div>
      </section>
      {view && hour !== null && (
        <PullLine
          pull={pull}
          reach={reach}
          W={view.f.W}
          H={view.f.H}
          at={(t) => {
            const x = xOf(view.f, t);
            return { x, y: heightAt(view.s, x) + bend(x) };
          }}
        />
      )}
    </div>
  );
}

/** Where the browser can't draw the light: the same line, plainly. */
function line(run: Float32Array, x0: number, x1: number): string {
  const n = run.length / 3;
  return Array.from({ length: n }, (_, i) => `${i ? "L" : "M"}${(x0 + ((x1 - x0) * i) / (n - 1)).toFixed(1)} ${run[i * 3]!.toFixed(1)}`).join("");
}
