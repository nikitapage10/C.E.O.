import { nextOf, placeOf, plansOf, startOf, type Plan } from "../plans.ts";
import { titleOf } from "../thread.ts";
import { sortTasks, type Task } from "../model.ts";
import { addDays, clock, DAYS_LONG, lengthLong, weekday } from "../time.ts";
import type { HomeData } from "../data.ts";
import type { SkyNow } from "../../../../api/_haven/skyShape.ts";

/** What Home says of the day (#1360): how long he is free, the one thing to know now, the to-dos in the order he needs them. Pure. */

/** "1 h 45 min" */
export function span(hours: number): string {
  const m = Math.round(hours * 60), h = Math.floor(m / 60);
  return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
}
const COUNT = ["Nothing", "One thing", "Two things", "Three things", "Four things", "Five things", "Six things"];
/** How long he is free, or what fills the day. */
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

/** The words at the top of Home: when to leave or what is on, else how long he is free and what ends it. */
export function headOf(h: Pick<HomeData, "hour" | "today" | "cal">): Lead {
  const lead = leadOf(h), plans = plansOf(h.cal.day(h.today)), next = nextOf(plans, h.hour);
  if (lead.way || !next || plans.some((p) => !p.theirs && p.e.a <= h.hour && p.e.b > h.hour + 0.05)) return lead;
  return { big: dayTitle(plans, h.hour, true), small: `${next.theirs ? "" : "Then "}${titleOf(next.e.n, NAME)} at ${clock(next.e.a)}`, way: "" };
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

/** The to-dos in view: now, then tonight, then this week. The rest are counted. */
export function shelfOf(tasks: readonly Task[], energy: number | undefined, room: number): { on: Task[]; open: number; more: number } {
  const by = (w: Task["w"]) => sortTasks(tasks.filter((t) => t.w === w), "smart", energy);
  const all = [...by("now"), ...by("eve"), ...by("week")];
  return { on: all.slice(0, room), open: all.length, more: Math.max(0, all.length - room) };
}
