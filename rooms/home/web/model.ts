import type { Items } from "../../../api/_home/shape.ts";
import { isOpen, type Todo } from "../../../api/_today/todos.ts";
import { isIcon, type IconName } from "./icons.tsx";
import { addDays, dayKey, daysTo, hourOf, weekday } from "./time.ts";

/**
 * What Home's items mean (#1360): each kind read from the store with its gaps filled in, and the sums the pages show
 * (a habit's run, a goal's pace). Pure, so it is tested on its own. The store keeps loose objects (api/_home/shape.ts);
 * nothing past this file touches one.
 */

export const AREAS = {
  body: { n: "Strength", c: "#ec7a55" },
  mind: { n: "Creative", c: "#9b86d9" },
  work: { n: "Work", c: "#e8c480" },
  home: { n: "Home", c: "#5fb8a0" },
  people: { n: "People", c: "#d9c49c" },
  out: { n: "Travel", c: "#7fa8e8" },
} as const;
export type Area = keyof typeof AREAS;
export const AREA_IDS = Object.keys(AREAS) as Area[];
export const isArea = (v: unknown): v is Area => typeof v === "string" && Object.hasOwn(AREAS, v);
export const colorOf = (a: Area | "busy"): string => (a === "busy" ? "#9aa6c4" : AREAS[a].c);

type Loose = Record<string, unknown>;
const text = (v: unknown, max = 200): string => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, or: number): number => (typeof v === "number" && Number.isFinite(v) ? v : or);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown): string | undefined => (typeof v === "string" && DAY.test(v) && Number.isFinite(Date.parse(v)) ? v : undefined);
/** A ticked line: the words, and whether it is done. */
export type Tick = [text: string, done: 0 | 1];
const ticks = (v: unknown): Tick[] => list(v).flatMap((x) => (Array.isArray(x) && typeof x[0] === "string" ? [[x[0].slice(0, 200), x[1] ? 1 : 0] as Tick] : []));

/** Every live item of a kind, read by `read`. */
function all<T>(items: Items, kind: string, read: (id: string, v: Loose) => T | null): T[] {
  const out: T[] = [];
  for (const [k, item] of Object.entries(items)) {
    if (!item.v || !k.startsWith(`${kind}:`)) continue;
    const x = read(k.slice(kind.length + 1), item.v);
    if (x) out.push(x);
  }
  return out;
}

/* ── Habits ── */

export type Part = "am" | "day" | "pm" | "week";
export const PARTS: Record<Part, string> = { am: "Morning", day: "Through the day", pm: "Evening", week: "Once a week" };
export interface Habit {
  id: string;
  n: string;
  i: IconName;
  a: Area;
  /** How many make a day's worth: 1 is done or not. */
  m: number;
  /** The unit, or a few words about it. */
  s: string;
  /** The days it is meant for, Monday first. */
  rep: number[];
  part: Part;
  /** The goal it feeds. */
  g?: string;
  o: number;
}
export const readHabit = (id: string, v: Loose): Habit | null => {
  const n = text(v.n, 60);
  if (!n) return null;
  const rep = list(v.rep).map((x) => (x ? 1 : 0));
  return { id, n, i: isIcon(v.i) ? v.i : "leaf", a: isArea(v.a) ? v.a : "body", m: Math.max(1, num(v.m, 1)), s: text(v.s, 40), rep: rep.length === 7 ? rep : [1, 1, 1, 1, 1, 1, 1], part: typeof v.part === "string" && v.part in PARTS ? (v.part as Part) : "day", ...(text(v.g) && { g: text(v.g) }), o: num(v.o, 0) };
};
export const habitsOf = (items: Items): Habit[] => all(items, "habit", readHabit).sort((a, b) => a.o - b.o || a.n.localeCompare(b.n));

export interface DayFacts {
  /** How much of each habit. */
  h: Record<string, number>;
  /** 0 to 4, rough to great. */
  mood?: number;
  /** 0 to 100. */
  energy?: number;
}
export function dayOf(items: Items, key: string): DayFacts {
  const v = items[`day:${key}`]?.v;
  const h = v && typeof v.h === "object" && v.h ? (v.h as Loose) : {};
  return { h: Object.fromEntries(Object.entries(h).filter((e): e is [string, number] => typeof e[1] === "number")), ...(typeof v?.mood === "number" && { mood: v.mood }), ...(typeof v?.energy === "number" && { energy: v.energy }) };
}
const amount = (items: Items, id: string, key: string): number => {
  const h = items[`day:${key}`]?.v?.h as Loose | undefined;
  const n = h?.[id];
  return typeof n === "number" ? n : 0;
};
export const logged = (items: Items, h: Habit, key: string): number => amount(items, h.id, key);
export const isDone = (items: Items, h: Habit, key: string): boolean => amount(items, h.id, key) >= h.m;
export const meantFor = (h: Habit, key: string): boolean => h.rep[weekday(key)] === 1;

/** Days in a row, over the days it is meant for. Today counts once it's done and never breaks the run before that. */
export function streakOf(items: Items, h: Habit, today: string): number {
  if (!h.rep.some(Boolean)) return 0;
  let n = isDone(items, h, today) ? 1 : 0;
  for (let i = 1; i < 800; i++) {
    const k = addDays(today, -i);
    if (isDone(items, h, k)) n++;
    else if (meantFor(h, k)) break;
  }
  return n;
}
/** The longest run of the last year. */
export function bestOf(items: Items, h: Habit, today: string): number {
  let best = 0, run = 0;
  for (let i = 365; i >= 0; i--) {
    const k = addDays(today, -i);
    if (isDone(items, h, k)) best = Math.max(best, ++run);
    else if (meantFor(h, k) && i) run = 0;
  }
  return best;
}
/** Of the last 30 days it was meant for, since it was first logged, the share done; null until there is one to count. */
export function rateOf(items: Items, h: Habit, today: string): number | null {
  let meant = 0, done = 0, since = false;
  for (let i = 30; i >= 0; i--) {
    const k = addDays(today, -i);
    const d = isDone(items, h, k);
    since ||= d;
    if (!since || (i === 0 && !d) || (!meantFor(h, k) && !d)) continue;
    meant++;
    if (d) done++;
  }
  return meant ? Math.round((done / meant) * 100) : null;
}

/* ── Goals ── */

export interface Goal {
  id: string;
  n: string;
  a: Area;
  /** Why it matters, or how. */
  q: string;
  /** Counted: how many, of how many, of what, and one tap's worth. */
  num?: { have: number; want: number; unit: string; step: number };
  /** Or in steps. */
  ms: Tick[];
  by?: string;
  start: string;
  /** Its percentage over time, one a day at most. */
  log: Array<[day: string, pct: number]>;
  o: number;
}
export const readGoal = (id: string, v: Loose): Goal | null => {
  const n = text(v.n, 100);
  if (!n) return null;
  const c = v.num && typeof v.num === "object" ? (v.num as Loose) : null;
  const log = list(v.log).flatMap((x): Goal["log"] => (Array.isArray(x) && day(x[0]) && typeof x[1] === "number" ? [[x[0] as string, x[1]]] : []));
  return { id, n, a: isArea(v.a) ? v.a : "mind", q: text(v.q, 300), ...(c && num(c.want, 0) > 0 && { num: { have: Math.max(0, num(c.have, 0)), want: num(c.want, 1), unit: text(c.unit, 40), step: Math.max(0.01, num(c.step, 1)) } }), ms: ticks(v.ms), ...(day(v.by) && { by: day(v.by)! }), start: day(v.start) ?? log[0]?.[0] ?? "2026-12-23", log, o: num(v.o, 0) };
};
export const goalsOf = (items: Items): Goal[] => all(items, "goal", readGoal).sort((a, b) => a.o - b.o || a.n.localeCompare(b.n));
export const goalPct = (g: Goal): number => Math.round(g.num ? Math.min(1, g.num.have / g.num.want) * 100 : g.ms.length ? (g.ms.filter((m) => m[1]).length / g.ms.length) * 100 : 0);
export const nextStep = (g: Goal): string | null => g.ms.find((m) => !m[1])?.[0] ?? null;
/** A goal with its new percentage noted for today. */
export const noted = (g: Goal, today: string): Goal => ({ ...g, log: [...g.log.filter((x) => x[0] !== today), [today, goalPct(g)] as [string, number]].slice(-300) });
/** How it stands against its date, from the share of the time gone. */
export function paceOf(g: Goal, today: string): string {
  const p = goalPct(g);
  if (p >= 100) return "Done";
  if (!g.by) return p ? "No date yet" : "Just started";
  const span = Math.max(1, daysTo(g.start, g.by)), gone = Math.min(1, Math.max(0, daysTo(g.start, today) / span)) * 100;
  if (daysTo(today, g.by) < 0) return "Past its date";
  if (gone < 5) return "Just started";
  const off = p - gone;
  return off > 8 ? "Ahead" : off > -8 ? "On pace" : off > -22 ? "A little behind" : "Behind";
}

/* ── To-dos: Today's own list, with what Home adds ── */

export type When = "now" | "eve" | "week" | "some";
export const WHENS: Record<When, string> = { now: "Now", eve: "This evening", week: "Later this week", some: "Someday" };
export type Repeat = "day" | "week" | "month";
export interface TaskFacts {
  a: Area;
  /** Minutes. */
  m: number;
  p: 1 | 2 | 3;
  w: When;
  st: Tick[];
  g?: string;
  rep?: Repeat;
}
export interface Task extends TaskFacts {
  id: string;
  t: string;
  due?: number;
  at: number;
}

const WORDS: Array<[Area, RegExp]> = [
  ["body", /\b(gym|run|lift|stretch|workout|protein|vitamins?|doctor|dentist|sleep)\b/i],
  ["people", /\b(call|text|birthday|gift|mom|dad|dinner with|lunch with|party|visit)\b/i],
  ["out", /\b(trip|flight|hotel|passport|pack|visa|airport|travel)\b/i],
  ["mind", /\b(song|track|mix|music|studio|draw|write|paint|photo|read)\b/i],
  ["work", /\b(email|meeting|resume|invoice|review|report|deck|chapter|client|deploy|apply|application)\b/i],
];
/** Which part of life some words are about: a guess he can change. */
export const areaOf = (words: string): Area => WORDS.find((w) => w[1].test(words))?.[0] ?? "home";

export function taskOf(items: Items, todo: Todo, now: number): Task {
  const v = items[`task:${todo.id}`]?.v ?? {};
  const due = todo.due ? Date.parse(todo.due) : undefined;
  let w: When = "now";
  if (due) {
    const n = daysTo(dayKey(now), dayKey(due));
    w = n > 6 ? "some" : n > 0 ? "week" : n === 0 && hourOf(due) >= 17 && due > now ? "eve" : "now";
  }
  // What he chose stands, until its day comes.
  if (typeof v.w === "string" && v.w in WHENS && !(due && w === "now" && v.w !== "eve")) w = v.w as When;
  const p = v.p === 1 || v.p === 2 ? v.p : 3;
  return { id: todo.id, t: todo.text, a: isArea(v.a) ? v.a : areaOf(todo.text), m: Math.max(5, num(v.m, 15)), p, w, st: ticks(v.st), ...(text(v.g) && { g: text(v.g) }), ...((v.rep === "day" || v.rep === "week" || v.rep === "month") && { rep: v.rep }), ...(due && { due }), at: Date.parse(todo.at) };
}
export const tasksOf = (items: Items, todos: readonly Todo[], now: number): Task[] => todos.filter((t) => isOpen(t, now)).map((t) => taskOf(items, t, now));

export type SortBy = "smart" | "prio" | "short" | "area";
/** Smart: what is late or due soonest, then priority, then by the energy he has: little of it puts short things first. */
export function sortTasks(ts: readonly Task[], by: SortBy = "smart", energy = 60): Task[] {
  const len = energy >= 75 ? -1 : energy < 45 ? 1 : 0;
  return [...ts].sort((a, b) => {
    if (by === "short") return a.m - b.m;
    if (by === "prio") return a.p - b.p || a.m - b.m;
    if (by === "area") return a.a.localeCompare(b.a) || a.p - b.p;
    return a.p - b.p || (a.due ?? Infinity) - (b.due ?? Infinity) || len * (a.m - b.m) || a.at - b.at;
  });
}
/** When a repeating to-do comes round again: 9 in the morning, a day, a week or a month on. */
export function nextRound(rep: Repeat, from: number): number {
  const d = new Date(from);
  if (rep === "month") {
    const was = d.getDate();
    d.setMonth(d.getMonth() + 1);
    // January 31 comes round on February's last day, not in March.
    if (d.getDate() !== was) d.setDate(0);
  } else d.setDate(d.getDate() + (rep === "day" ? 1 : 7));
  return d.setHours(9, 0, 0, 0);
}

/* ── Trips ── */

export type TripState = "Idea" | "Booked" | "Past";
export interface Trip {
  id: string;
  n: string;
  st: TripState;
  from?: string;
  to?: string;
  /** Where from and where to, as short codes or names. */
  way?: [string, string];
  c: string;
  pk: Array<{ n: string; l: Tick[] }>;
  it: Array<{ d: string; n: string; l: Array<[time: string, what: string]> }>;
  bk: Array<{ k: string; n: string; s: string; done: 0 | 1 }>;
  bd: Array<{ n: string; spent: number; plan: number }>;
  op: Tick[];
  todo: Tick[];
  o: number;
}
const TRIP_COLORS = ["#7fa8e8", "#5fb8a0", "#d9c49c", "#9b86d9", "#ec7a55", "#8fb7d9"];
export const readTrip = (id: string, v: Loose): Trip | null => {
  const n = text(v.n, 80);
  if (!n) return null;
  const o = (x: unknown) => (x && typeof x === "object" ? (x as Loose) : {});
  const way = list(v.way).map((x) => text(x, 24));
  const code = [...id].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  return {
    id,
    n,
    st: v.st === "Booked" || v.st === "Past" ? v.st : "Idea",
    ...(day(v.from) && { from: day(v.from)! }),
    ...(day(v.to) && { to: day(v.to)! }),
    ...(way[0] && way[1] && { way: [way[0], way[1]] as [string, string] }),
    c: /^#[0-9a-f]{6}$/i.test(text(v.c)) ? text(v.c) : TRIP_COLORS[code % TRIP_COLORS.length]!,
    pk: list(v.pk).map(o).filter((x) => text(x.n)).map((x) => ({ n: text(x.n, 60), l: ticks(x.l) })),
    it: list(v.it).map(o).filter((x) => day(x.d)).map((x) => ({ d: day(x.d)!, n: text(x.n, 80), l: list(x.l).flatMap((q) => (Array.isArray(q) && typeof q[1] === "string" ? [[text(q[0], 12), text(q[1], 120)] as [string, string]] : [])) })).sort((a, b) => a.d.localeCompare(b.d)),
    bk: list(v.bk).map(o).filter((x) => text(x.n)).map((x) => ({ k: text(x.k, 12) || "doc", n: text(x.n, 80), s: text(x.s, 120), done: x.done ? 1 : 0 })),
    bd: list(v.bd).map(o).filter((x) => text(x.n)).map((x) => ({ n: text(x.n, 40), spent: Math.max(0, num(x.spent, 0)), plan: Math.max(0, num(x.plan, 0)) })),
    op: ticks(v.op),
    todo: ticks(v.todo),
    o: num(v.o, 0),
  };
};
/** Booked ones by date, then ideas, then the ones behind him, latest first. */
export function tripsOf(items: Items, today: string): Trip[] {
  const rank = { Booked: 0, Idea: 1, Past: 2 };
  return all(items, "trip", readTrip)
    .map((t) => (t.st === "Booked" && (t.to ?? t.from ?? "9") < today ? { ...t, st: "Past" as const } : t))
    .sort((a, b) => rank[a.st] - rank[b.st] || (a.st === "Past" ? (b.from ?? "").localeCompare(a.from ?? "") : (a.from ?? "9").localeCompare(b.from ?? "9")) || a.o - b.o);
}
export const tripDates = (t: Trip): string => {
  if (!t.from) return "No dates yet";
  const f = new Date(`${t.from}T12:00:00`), l = t.to ? new Date(`${t.to}T12:00:00`) : null;
  const m = (d: Date) => d.toLocaleDateString("en-US", { month: "long", day: "numeric" });
  const y = f.getFullYear() < new Date().getFullYear() ? `, ${(l ?? f).getFullYear()}` : "";
  return (!l || t.to === t.from ? m(f) : f.getMonth() === l.getMonth() ? `${m(f)} to ${l.getDate()}` : `${m(f)} to ${m(l)}`) + y;
};
export const packedOf = (t: Trip): [number, number] => {
  const l = t.pk.flatMap((p) => p.l);
  return [l.filter((x) => x[1]).length, l.length];
};
export const spentOf = (t: Trip): [number, number] => [t.bd.reduce((n, b) => n + b.spent, 0), t.bd.reduce((n, b) => n + b.plan, 0)];

/* ── Papers: links to documents that stay where they are ── */

export const FOLDERS: Array<[name: string, area: Area, icon: IconName]> = [
  ["Home", "home", "home"],
  ["Car", "work", "car"],
  ["Money", "home", "coin"],
  ["Work", "work", "lap"],
  ["The show", "work", "book"],
  ["Travel", "out", "trip"],
  ["Manuals", "home", "doc"],
  ["Code", "work", "code"],
];
export interface Paper {
  id: string;
  n: string;
  url: string;
  /** Its folder; none is still to sort. */
  f: string | null;
  star: boolean;
  at: number;
}
/** An https address, or null: nothing else becomes a link. */
export function safeUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 2000) return null;
  try {
    const u = new URL(v.trim());
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}
export const readPaper = (id: string, v: Loose): Paper | null => {
  const url = safeUrl(v.url);
  return url ? { id, url, n: text(v.n, 140) || nameOfUrl(url), f: FOLDERS.some((f) => f[0] === v.f) ? (v.f as string) : null, star: v.star === 1, at: num(v.at, 0) } : null;
};
export const papersOf = (items: Items): Paper[] => all(items, "paper", readPaper).sort((a, b) => b.at - a.at);
/** Where it lives, in a word. */
export function sourceOf(url: string): string {
  const h = new URL(url).hostname;
  if (h === "docs.google.com") return /\/spreadsheets\//.test(url) ? "Google Sheet" : /\/presentation\//.test(url) ? "Google Slides" : "Google Doc";
  if (h === "drive.google.com") return "Google Drive";
  if (h === "github.com") return "GitHub";
  return h.replace(/^www\./, "");
}
/** A first name for a link: its file name when it has one, else where it lives. */
export function nameOfUrl(url: string): string {
  const last = decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() ?? "").replace(/[-_]+/g, " ").trim();
  return /\.[a-z0-9]{2,5}$/i.test(last) || (last && last.length < 60 && !/^(edit|view|open|folders)$/i.test(last) && /[a-z] [a-z]/i.test(last)) ? last : sourceOf(url);
}
/** The folder a new one most likely belongs in, or none. */
export function folderOf(name: string, url: string): string | null {
  const s = `${name} ${url}`;
  if (/github\.com/i.test(url)) return "Code";
  const by: Array<[string, RegExp]> = [
    ["Car", /\b(car|vehicle|registration|auto insurance|oil change)\b/i],
    ["Home", /\b(lease|rent|renters|apartment|vet|cat)\b/i],
    ["Money", /\b(tax|budget|invoice|receipt|statement|bank)\b/i],
    ["The show", /\b(chapter|episode|script|season)\b/i],
    ["Travel", /\b(trip|flight|boarding|itinerary|hotel|visa)\b/i],
    ["Manuals", /\b(manual|guide|instructions)\b/i],
    ["Work", /\b(resume|cv|cover letter|offer|contract)\b/i],
  ];
  return by.find((b) => b[1].test(s))?.[0] ?? null;
}
