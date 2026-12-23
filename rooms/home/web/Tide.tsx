import { useEffect, useMemo, useRef, useState } from "react";
import { colorOf, sortTasks, type Task } from "./model.ts";
import type { Cat, Ev } from "./calendar.ts";
import { useHome, type HomeData } from "./data.ts";
import { css } from "./parts.tsx";
import { startTide, SWELLS, type Tide as Sea, type TideDay } from "./tide.ts";
import { titleOf } from "./thread.ts";
import { addDays, clock, fullDate, hourOf, lengthLong, lengthWord } from "./time.ts";

/** The top of Home: what's next in words, the day as a sea of light, and the time line under it. */

export interface Stop {
  id: string;
  n: string;
  /** Hours from this midnight: 25 is 1 in the morning tomorrow. */
  t: number;
  c: Cat;
  /** How high it stands: an event is a whole swell, a mark in the day a low one. */
  size: number;
}

/** The evening looks ahead to tomorrow: from 8, or from 5 once nothing else is planned. */
export const isLate = (evs: readonly Ev[], hour: number): boolean => hour >= 20 || (hour >= 17 && !evs.some((e) => e.a > hour));
/** The most letters a name under the sea has room for. */
const LABEL = 13;
/** The day's stops: what is planned, the to-dos with an hour, and a few marks of the day when little is. */
export function stopsOf(evs: readonly Ev[], tomorrow: readonly Ev[], tasks: readonly Task[], hour: number): Stop[] {
  const late = isLate(evs, hour);
  const at = (e: Ev, plus: number): Stop => ({ id: e.id + plus, n: titleOf(e.n, LABEL), t: e.a + plus, c: e.c, size: 1 });
  const out: Stop[] = [...evs.filter((e) => e.a > hour - 5).map((e) => at(e, 0)), ...(late ? tomorrow.filter((e) => e.a < 15).map((e) => at(e, 24)) : [])];
  for (const t of tasks) {
    const placed = evs.some((e) => e.todo === t.id);
    if (!placed && t.due && hourOf(t.due) !== 9) out.push({ id: t.id, n: titleOf(t.t, LABEL), t: hourOf(t.due), c: t.a, size: 0.8 });
  }
  const real = out.filter((s) => s.t > hour - 5 && s.t < (late ? 39 : 27));
  // An empty stretch still has a noon and an evening in it, but nothing stands between a clear evening and tomorrow's plans.
  const clear = late && !evs.some((e) => e.a > hour) && real.some((s) => s.t >= 24);
  for (const [n, t] of [["Noon", 12], ["Evening", 18], ["Midnight", 24], ["Morning", 32], ["Noon", 36]] as const)
    if (!clear && real.length < 4 && t > hour + 0.6 && t < (late ? 38 : 26) && !real.some((s) => Math.abs(s.t - t) < 1.6)) real.push({ id: `mark-${t}`, n, t, c: t === 18 ? "mind" : t === 24 || t === 32 ? "out" : "home", size: 0.34 });
  const sorted = real.sort((a, b) => a.t - b.t);
  const first = Math.max(0, sorted.findIndex((s) => s.t > hour) - 2);
  return sorted.slice(first, first + SWELLS);
}

/** Where an hour stands on the time line, 0 to 1: the next hours get the most room. */
export function placer(hour: number, phone: boolean, late: boolean): { now: number; end: number; from: number; pos: (t: number) => number } {
  const end = late ? 38.5 : 27, from = hour - 5, now = phone ? 0.13 : 0.21;
  const log = (d: number, m: number) => Math.log(1 + d / 0.6) / Math.log(1 + m / 0.6);
  return { now, end, from, pos: (t) => (t >= hour ? now + 0.76 * log(t - hour, end - hour) : now - 0.185 * log(hour - t, 5)) };
}

/** The most letters of a name in them. */
const HEAD = 28;
/** The two short sentences at the top. */
export function wordsOf(h: Pick<HomeData, "hour" | "today" | "tasks" | "cal" | "facts">): [string, string] {
  const evs = h.cal.day(h.today), on = evs.find((e) => e.a <= h.hour && e.b > h.hour + 0.05), next = evs.find((e) => e.a > h.hour);
  const lead = sortTasks(h.tasks.filter((t) => t.w === "now"), "smart", h.facts.energy)[0];
  const name = (e: Ev) => titleOf(e.n, HEAD);
  const second = lead ? `${titleOf(lead.t, HEAD).replace(/[.!?]+$/, "")}.` : h.tasks.length ? "Nothing pressing." : "All clear.";
  if (next && next.a - h.hour <= 1) return [`${name(next)} in ${lengthLong(next.a - h.hour)}.`, second];
  if (on) return [`${name(on)} until ${clock(on.b)}.`, second];
  if (next) return [`${name(next)} at ${clock(next.a)}.`, second];
  const early = h.hour >= 17 ? h.cal.day(addDays(h.today, 1))[0] : undefined;
  if (early) return [`${name(early)} at ${clock(early.a)} tomorrow.`, second];
  return [h.hour < 12 ? "Your day is open." : h.hour < 17 ? "Your afternoon is open." : "Nothing booked tonight.", second];
}

/** The sea drawn on a canvas, following `shape`. `key` the canvas by `tries`, and leave it out from the third on. */
export function useSea(shape: TideDay) {
  const done = useHome().done.length;
  const canvas = useRef<HTMLCanvasElement>(null), sea = useRef<Sea | null>(null);
  const first = useRef(shape);
  // A graphics context the browser takes back gets a fresh canvas, twice at most; then the time line stands alone.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const lost = () => setTries((n) => n + 1);
    el.addEventListener("webglcontextlost", lost);
    sea.current = startTide(el, first.current);
    return () => {
      el.removeEventListener("webglcontextlost", lost);
      sea.current?.stop();
      sea.current = null;
    };
  }, [tries]);
  useEffect(() => {
    first.current = shape;
    sea.current?.set(shape);
  }, [shape]);
  // Something done sends a swell through from now.
  const was = useRef(done);
  useEffect(() => {
    if (done > was.current) sea.current?.pulse();
    was.current = done;
  }, [done]);
  return { canvas, sea, tries };
}

/** The time as it is, to the minute: the page itself moves on every half minute. */
export function Tide({ children }: { children?: React.ReactNode }) {
  const h = useHome();
  const root = useRef<HTMLElement>(null);
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPhone(el.clientWidth < 700));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const day = h.cal.day(h.today), tomorrow = h.cal.day(addDays(h.today, 1));
  const line = useMemo(() => {
    const p = placer(h.hour, phone, isLate(day, h.hour));
    const all = stopsOf(day, tomorrow, h.tasks, h.hour);
    const next = all.find((s) => s.t > h.hour) ?? null;
    const list = phone ? all.filter((s) => s.t > h.hour).slice(0, 3) : all;
    const at = list.map((s, i) => (phone ? [0.42, 0.67, 0.89][i]! : p.pos(s.t)));
    // Names need room: later ones step aside.
    if (!phone) for (let i = 1; i < at.length; i++) if (list[i]!.t > h.hour) at[i] = Math.min(0.965, Math.max(at[i]!, (list[i - 1]!.t > h.hour ? at[i - 1]! : p.now) + 0.085));
    return { ...p, list, next, at };
  }, [day, tomorrow, h.tasks, h.hour, phone]);

  const { list, next, at, now, end, from, pos } = line;
  const ni = next ? list.indexOf(next) : -1, nx = ni >= 0 ? at[ni]! : now + 0.2;
  const shape = useMemo(() => {
    // The canvas runs a little past the time line on both sides.
    const cx = (x: number) => (phone ? (x + 0.08) / 1.16 : (x + 0.015) / 1.03);
    return { now: cx(now), next: cx(nx), swells: list.map((s, i) => ({ x: cx(at[i]!), size: s === next ? Math.max(0.7, s.size) : s.size * 0.55, color: colorOf(s.c) })) };
  }, [list, at, now, nx, next, phone]);

  const { canvas, sea, tries } = useSea(shape);

  const [one, two] = wordsOf(h);
  return (
    <section
      ref={root}
      className="hm-hero open"
      onPointerMove={(e) => {
        const b = e.currentTarget.getBoundingClientRect();
        if (e.pointerType !== "touch") sea.current?.point((e.clientX - b.left) / b.width);
      }}
      onPointerLeave={() => sea.current?.point(null)}
    >
      {tries < 3 && <canvas key={tries} ref={canvas} aria-hidden="true" />}
      <div className="tx">
        <p>{fullDate(h.today)}</p>
        <h1>
          {one} <i>{two}</i>
        </h1>
      </div>
      <div className="mos">
        {!phone && Array.from({ length: Math.floor(end) - Math.ceil(from) + 1 }, (_, i) => <i key={i} style={{ left: `${pos(Math.ceil(from) + i) * 100}%` }} />)}
        <u style={css({ left: `${now * 100}%`, "--c": colorOf(next?.c ?? "work") })}>
          <i />
          <b>Now</b>
          <em>{clock(h.hour)}</em>
        </u>
        {next && (
          <s style={css({ left: `${now * 100}%`, width: `${(nx - now) * 100}%`, "--c": colorOf(next.c) })}>
            {nx - now > (phone ? 0.2 : 0.1) && <b>{lengthWord(next.t - h.hour)}</b>}
          </s>
        )}
        {list.map((s, i) => {
          const past = s.t <= h.hour, near = past && (now - at[i]! < 0.06 || (list[i + 1] && list[i + 1]!.t <= h.hour && at[i + 1]! - at[i]! < 0.07));
          return (
            <span key={s.id} className={`mm ${s === next ? "nx1" : past ? "hm-pa" : ""} ${near ? "dt" : ""}`} style={css({ left: `${at[i]! * 100}%`, "--c": colorOf(s.c) })}>
              <b>{s.n}</b>
              <em>{s === next && s.t >= 28 ? `Tomorrow, ${clock(s.t)}` : clock(s.t)}</em>
            </span>
          );
        })}
      </div>
      {children}
    </section>
  );
}
