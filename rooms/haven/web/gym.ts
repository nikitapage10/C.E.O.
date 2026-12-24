import { readGymPlan, type GymPlan } from "../../../api/_haven/gymShape.ts";

/**
 * What Home shows of the Gym (#660). The Gym itself is Monkey Bars (GymTab.tsx, apps/world/public/train/), since #1382; a
 * passkey session reads its program and this week's workouts here from /api/haven?view=gym (api/_haven/gym.ts), beside
 * the first plan and log, which Hey Skippy still keeps. Signed out the Haven gets the counts only, from the status view.
 */

export interface GymLogEntry {
  id: string;
  session: string;
  at: string;
  via: "desk" | "phone";
}

export interface GymView {
  plan: GymPlan;
  isDefault: boolean;
  week: { start: string; done: GymLogEntry[] };
  weeks: number[];
  bars: GymBars;
}

/** Monkey Bars: the program he's on (its name, times a week, minutes, days still to come) and the days done this week. */
export interface GymBars {
  brief: { n: string; w: number; min: number; days: string[] } | null;
  done: string[];
}

export type GymLoad = { state: "idle" } | { state: "ready"; view: GymView } | { state: "out" } | { state: "off" } | { state: "failed" };

const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");

const days = (v: unknown) => (Array.isArray(v) ? v : []).filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d));
function readBars(v: unknown): GymBars {
  const b = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const p = b.brief && typeof b.brief === "object" ? (b.brief as Record<string, unknown>) : null;
  return { brief: p && typeof p.n === "string" && typeof p.w === "number" && typeof p.min === "number" ? { n: p.n, w: p.w, min: p.min, days: days(p.days) } : null, done: days(b.done) };
}

/** A view read from the server, checked: the plan through the same `readGymPlan` the endpoint uses. */
export function readGymView(v: unknown): GymView | null {
  const b = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const plan = readGymPlan(b.plan);
  const week = b.week && typeof b.week === "object" ? (b.week as Record<string, unknown>) : null;
  if (!plan || !week || typeof week.start !== "string") return null;
  const done = (Array.isArray(week.done) ? week.done : []).filter((e): e is GymLogEntry => !!e && typeof e === "object" && typeof (e as GymLogEntry).id === "string" && typeof (e as GymLogEntry).session === "string" && typeof (e as GymLogEntry).at === "string");
  const weeks = (Array.isArray(b.weeks) ? b.weeks : []).filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  return { plan, isDefault: b.isDefault === true, week: { start: week.start, done }, weeks, bars: readBars(b.bars) };
}

export async function loadGym(f: typeof fetch = fetch): Promise<GymLoad> {
  try {
    const res = await f("/api/haven?view=gym", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (res.status === 401) return { state: "out" };
    if (res.status === 404 || res.status === 405 || !isJson(res)) return { state: "off" };
    if (!res.ok) return { state: "failed" };
    const view = readGymView(await res.json().catch(() => null));
    return view ? { state: "ready", view } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}

/** The Gym's line on Home: today's workout, the next one, or where to begin. `today` is his own ISO day. */
export function gymToday(b: GymBars, today: string): { title: string; line: string; button: string } {
  if (!b.brief) return { title: "Pick a goal", line: "Bongo has a program for each one.", button: "Open Monkey Bars" };
  const { n, w, min, days } = b.brief;
  const next = days.find((d) => d >= today && !b.done.includes(d));
  const when = b.done.includes(today) ? "Done today" : next === today ? `Today, about ${min} minutes` : next ? `Next on ${new Date(`${next}T12:00:00`).toLocaleDateString("en-US", { weekday: "long" })}, about ${min} minutes` : "No days left on it";
  return { title: n, line: `${when}. ${b.done.length} of ${w} done this week.`, button: next === today ? "Start with Bongo" : "Open Monkey Bars" };
}
