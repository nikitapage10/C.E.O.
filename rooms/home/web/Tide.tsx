import { useEffect, useMemo, useRef, useState } from "react";
import { colorOf, sortTasks, type Task } from "./model.ts";
import type { Cat, Ev } from "./calendar.ts";
import { useHome, type HomeData } from "./data.ts";
import { css } from "./parts.tsx";
import { nextOf, plansOf, type Plan } from "./plans.ts";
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
  /** Under its name in place of the hour. */
  s?: string;
}

/** The evening looks ahead to tomorrow: from 8, or from 5 once nothing else is planned. */
export const isLate = (evs: readonly Ev[], hour: number): boolean => hour >= 20 || (hour >= 17 && !evs.some((e) => e.a > hour));
/** The most letters a name under the sea has room for: more when few stand there. */
const LABEL = 13, ROOMY = 20, FEW = 4;
/** To-dos due this close together stand as one. */
const SAME = 0.3;
/** The day's stops: what is planned, the to-dos with an hour, and a few marks of the day when little is. */
export function stopsOf(evs: readonly Ev[], tomorrow: readonly Ev[], tasks: readonly Task[], hour: number): Stop[] {
  const late = isLate(evs, hour);
  // It stands at the hour he has to leave, until he has left.
  const at = ({ e, leave }: Plan, plus: number): Stop => {
    const go = leave !== null && leave + plus > hour;
    return { id: e.id + plus, n: e.n, t: (go ? leave : e.a) + plus, c: e.c, size: 1, ...(go && { s: `Leave ${clock(leave)}` }) };
  };
  const out: Stop[] = [...plansOf(evs).filter((p) => p.e.a > hour - 5).map((p) => at(p, 0)), ...(late ? plansOf(tomorrow, evs).filter((p) => p.e.a < 15).map((p) => at(p, 24)) : [])];
  const dues: Array<{ t: number; of: Task[] }> = [];
  for (const t of tasks) {
    const placed = evs.some((e) => e.todo === t.id);
    if (placed || !t.due || hourOf(t.due) === 9) continue;
    const h = hourOf(t.due), with_ = dues.find((d) => Math.abs(d.t - h) < SAME);
    if (with_) with_.of.push(t);
    else dues.push({ t: h, of: [t] });
  }
  for (const { t, of } of dues) out.push({ id: of[0]!.id, n: of.length > 1 ? `${of.length} to-dos` : of[0]!.t, t, c: of[0]!.a, size: 0.8 });
  const real = out.filter((s) => s.t > hour - 5 && s.t < (late ? 39 : 27));
  // An empty stretch still has a noon and an evening in it, but nothing stands between a clear evening and tomorrow's plans.
  const clear = late && !evs.some((e) => e.a > hour) && real.some((s) => s.t >= 24);
  for (const [n, t] of [["Noon", 12], ["Evening", 18], ["Midnight", 24], ["Morning", 32], ["Noon", 36]] as const)
    if (!clear && real.length < 4 && t > hour + 0.6 && t < (late ? 38 : 26) && !real.some((s) => Math.abs(s.t - t) < 1.6)) real.push({ id: `mark-${t}`, n, t, c: t === 18 ? "mind" : t === 24 || t === 32 ? "out" : "home", size: 0.34 });
  const sorted = real.sort((a, b) => a.t - b.t);
  const first = Math.max(0, sorted.findIndex((s) => s.t > hour) - 2);
  const shown = sorted.slice(first, first + SWELLS), roomy = shown.filter((s) => s.t > hour).length <= FEW;
  return shown.map((s) => ({ ...s, n: titleOf(s.n, roomy ? ROOMY : LABEL) }));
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
  const plans = plansOf(h.cal.day(h.today)), next = nextOf(plans, h.hour);
  // Someone else in the air is only worth the top line when he has nothing of his own.
  const on = plans.find((p) => p.e.a <= h.hour && p.e.b > h.hour + 0.05 && !(p.theirs && next && !next.theirs))?.e;
  const lead = sortTasks(h.tasks.filter((t) => t.w === "now"), "smart", h.facts.energy)[0];
  const name = (e: Ev) => titleOf(e.n, HEAD), tonight = h.tasks.filter((t) => t.w === "eve");
  const second = lead ? `${titleOf(lead.t, HEAD).replace(/[.!?]+$/, "")}.` : tonight.length > 1 ? `${tonight.length} to-dos tonight.` : tonight.length ? `${titleOf(tonight[0]!.t, HEAD).replace(/[.!?]+$/, "")} tonight.` : h.tasks.length ? "Nothing pressing." : "All clear.";
  const leave = next?.leave != null && next.leave > h.hour ? next.leave : null;
  if (next && leave !== null && (!on || leave - h.hour <= 1)) return [`${name(next.e)}, leave ${leave - h.hour <= 1 ? `in ${lengthLong(leave - h.hour)}` : `by ${clock(leave)}`}.`, second];
  if (next && next.e.a - h.hour <= 1) return [`${name(next.e)} in ${lengthLong(next.e.a - h.hour)}.`, second];
  if (on) return [`${name(on)} until ${clock(on.b)}.`, second];
  if (next) return [`${name(next.e)} at ${clock(next.e.a)}.`, second];
  const early = h.hour >= 17 ? nextOf(plansOf(h.cal.day(addDays(h.today, 1)), h.cal.day(h.today)), -1) : undefined;
  if (early) return [`${name(early.e)} at ${clock(early.e.a)} tomorrow.`, second];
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
    // Names need room: later ones step aside, and earlier ones make way at the far end.
    if (!phone) {
      const ahead = list.filter((s) => s.t > h.hour).length, roomy = ahead <= FEW, last = roomy ? 0.92 : 0.955;
      const gap = Math.min(roomy ? 0.155 : 0.105, (last - p.now) / Math.max(1, ahead)), one = list.length - ahead;
      for (let i = one; i < at.length; i++) at[i] = Math.max(at[i]!, (i > one ? at[i - 1]! : p.now) + gap);
      for (let i = at.length - 1; i >= one; i--) at[i] = Math.min(at[i]!, i === at.length - 1 ? last : at[i + 1]! - gap);
    }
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
              <em>{s.s ?? (s === next && s.t >= 28 ? `Tomorrow, ${clock(s.t)}` : clock(s.t))}</em>
            </span>
          );
        })}
      </div>
      {children}
    </section>
  );
}
