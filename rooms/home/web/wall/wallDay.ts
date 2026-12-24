import { nextOf, placeOf, plansOf, startOf, type Plan } from "../plans.ts";
import { titleOf } from "../thread.ts";
import { sortTasks, type Task } from "../model.ts";
import { addDays, clock, DAYS_LONG, lengthLong, weekday } from "../time.ts";
import type { HomeData } from "../data.ts";
import type { SkyNow } from "../../../../api/_haven/skyShape.ts";

/** What the wall says (#1360): the day as a line with free time squeezed, the one thing to know now, the to-dos on the shelf. Pure. */

/** A piece of the schedule: free time, a drive, something planned, or what didn't fit. `a` and `b` are hours of the day. */
export interface Piece {
  k: "free" | "drive" | "plan" | "more";
  a: number;
  b: number;
  p?: Plan;
  /** How many more plans, for "more". */
  n?: number;
  /** Where it stands on the line, in pixels. */
  y: number;
  h: number;
}
const LEAST = { free: 20, drive: 26, plan: 32, more: 24 } as const;
const least = (k: Piece["k"], hours: number) => (k === "plan" && hours > 1 ? 46 : LEAST[k]);
/** Free time shorter than this isn't said. */
const GAP = 0.09;

/**
 * The plans of a day down a line `height` tall, from `from` on. Everything keeps the room its words need, and what is
 * left is shared by how long each lasts, so a long afternoon looks longer without pushing dinner off the wall.
 */
export function scheduleOf(plans: readonly Plan[], from: number, height: number): Piece[] {
  const ahead = plans.filter((p) => p.e.b > from).sort((x, y) => startOf(x) - startOf(y));
  const build = (n: number, gaps: boolean): Array<Omit<Piece, "y" | "h">> => {
    const out: Array<Omit<Piece, "y" | "h">> = [];
    // `end`: when he is free again. `told`: how far the line has come, someone else's plans included.
    let end = from, told = from;
    for (const p of ahead.slice(0, n)) {
      const go = p.leave !== null && p.leave >= from && p.leave < p.e.a ? p.leave : null, at = go ?? p.e.a;
      if (at > Math.max(end, told) + GAP && (gaps || !out.length)) out.push({ k: "free", a: Math.max(end, told), b: at });
      if (go !== null) out.push({ k: "drive", a: go, b: p.e.a, p });
      out.push({ k: "plan", a: Math.max(from, p.e.a), b: p.e.b, p });
      // Someone else's flight takes none of his time.
      if (p.theirs) told = Math.max(told, p.e.a);
      else end = Math.max(end, p.home ?? p.e.b);
    }
    if (n < ahead.length) out.push({ k: "more", a: end, b: end, n: ahead.length - n });
    return out;
  };
  const needs = (l: ReadonlyArray<Omit<Piece, "y" | "h">>) => l.reduce((s, x) => s + least(x.k, x.b - x.a), 0);
  let n = ahead.length, list = build(n, true);
  if (needs(list) > height) list = build(n, false);
  while (needs(list) > height && n > 1) list = build(--n, false);
  const room = Math.max(0, height - needs(list)), share = (x: { a: number; b: number }) => Math.sqrt(Math.max(0, x.b - x.a)), sum = list.reduce((s, x) => s + share(x), 0) || 1;
  let y = 0;
  return list.map((x) => {
    const h = least(x.k, x.b - x.a) + (room * share(x)) / sum, at = y;
    y += h;
    return { ...x, y: at, h };
  });
}
/** The hour a point on the line stands for, to the quarter; on a plan, when that plan ends. */
export function hourOn(list: readonly Piece[], y: number, from: number): number {
  const at = list.find((x) => y >= x.y && y < x.y + x.h) ?? (y < 0 ? list[0] : undefined), last = list.at(-1);
  const t = !at ? Math.max(from, last?.b ?? from) : at.k === "free" ? at.a + (Math.max(0, y - at.y) / at.h) * (at.b - at.a) : (at.p?.home ?? at.b);
  return Math.min(23.5, Math.ceil(Math.max(from, t) * 4 - 0.01) / 4);
}

/** "1 h 45 min" */
export function span(hours: number): string {
  const m = Math.round(hours * 60), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}
const COUNT = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things", "Six things"];
/** The line over the schedule. */
export function dayTitle(plans: readonly Plan[], hour: number, today: boolean): string {
  const mine = plans.filter((p) => !p.theirs);
  if (!today) return `${COUNT[mine.length] ?? `${mine.length} things`} tomorrow`;
  const on = mine.find((p) => startOf(p) <= hour && (p.home ?? p.e.b) > hour);
  if (on) return `Busy until ${clock(on.home ?? on.e.b)}`;
  const next = nextOf(mine, hour);
  if (!next) return hour >= 17 ? "Free tonight" : "Free all day";
  const free = startOf(next) - hour, long = lengthLong(free);
  return `${long[0]!.toUpperCase()}${long.slice(1)} free`;
}

/** The most letters the large words keep, and a name inside a sentence. */
const LARGE = 27, NAME = 34;
export interface Lead {
  big: string;
  small: string;
  /** Where to, when he has to drive there next. */
  way: string;
}
/** The one thing to know now: when to leave, what is on, what is next. */
export function leadOf(h: Pick<HomeData, "hour" | "today" | "cal">): Lead {
  const plans = plansOf(h.cal.day(h.today)), next = nextOf(plans, h.hour);
  const on = plans.find((p) => !p.theirs && p.e.a <= h.hour && p.e.b > h.hour + 0.05);
  const leave = next?.leave != null && next.leave > h.hour ? next.leave : null, soon = next ? startOf(next) - h.hour : 99;
  if (next && next.leave !== null && (!on || soon <= 1)) {
    const what = `${titleOf(next.e.n, NAME)} at ${clock(next.e.a)}, ${lengthLong(next.e.a - next.leave)} by car`;
    return { big: leave === null ? "Time to leave" : `Leave at ${clock(leave)}`, small: what, way: placeOf(next.e, true) };
  }
  if (on && !(next && soon <= 0.5)) return { big: titleOf(on.e.n, LARGE), small: `Until ${clock(on.e.b)}${next ? `, then ${titleOf(next.e.n, NAME)} at ${clock(next.e.a)}` : ""}`, way: "" };
  if (next) return { big: titleOf(next.e.n, LARGE), small: `At ${clock(next.e.a)}, in ${lengthLong(soon)}`, way: "" };
  for (let i = 1; i < 7; i++) {
    const day = addDays(h.today, i), first = nextOf(plansOf(h.cal.day(day), h.cal.day(addDays(day, -1))), -1);
    if (!first) continue;
    return { big: h.hour >= 17 ? "The evening is yours" : "The day is yours", small: `Next, ${titleOf(first.e.n, NAME)} ${i === 1 ? "tomorrow" : DAYS_LONG[weekday(day)]!} at ${clock(startOf(first))}`, way: "" };
  }
  return { big: h.hour >= 17 ? "The evening is yours" : "The day is yours", small: "Nothing booked this week", way: "" };
}

/** What to put on before going out. */
export function wearOf(s: SkyNow): string {
  const t = s.temp;
  if (s.storm) return "stay in if you can";
  if (s.snow > 0.02) return "boots and the long coat";
  if (s.rain > 0.02) return "take the umbrella";
  if (t === null) return "";
  if (t <= 36) return "wear the long coat";
  if (t <= 52) return "a warm jacket day";
  if (t <= 64) return "bring a layer";
  return t >= 88 ? "keep to the shade" : "";
}

/** The to-dos on the shelf: now, then tonight, then this week. The rest are counted. */
export function shelfOf(tasks: readonly Task[], energy: number | undefined, room: number): { on: Task[]; open: number; more: number } {
  const by = (w: Task["w"]) => sortTasks(tasks.filter((t) => t.w === w), "smart", energy);
  const all = [...by("now"), ...by("eve"), ...by("week")];
  return { on: all.slice(0, room), open: all.length, more: Math.max(0, all.length - room) };
}
