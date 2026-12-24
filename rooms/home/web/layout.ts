import type { Items } from "../../../api/_home/shape.ts";
import { addDays, momentOf } from "./time.ts";

/**
 * Which panels stand on Home, and in what order (#1360). Left alone, the page follows the day: to-dos first, today
 * beside them, then what suits the hour. It also learns (Nikita, 2026-12-23: "you should kind of learn my habits of
 * like things I want to see, things I don't want to see"): a panel he uses at an hour like this one moves up, one he
 * keeps putting off waits further down, and one put off three times stays under More until he opens it. Any panel can
 * be snoozed, and comes back by itself. Once he arranges the page by hand, that is how it stays, snoozes aside.
 *
 * What it knows is only this: per panel, how often it was used in each part of the day and how often put off, each
 * fading by half every three weeks. Kept with Home's other items, as `ui:panels`.
 */

export type DayPart = "am" | "noon" | "pm" | "eve" | "night";
export const partOf = (hour: number): DayPart => (hour < 4 ? "night" : hour < 11 ? "am" : hour < 14 ? "noon" : hour < 17.5 ? "pm" : hour < 21 ? "eve" : "night");
const PARTS_: readonly DayPart[] = ["am", "noon", "pm", "eve", "night"];

/** The everyday panels, by id. Anything else on Home is a pinned item, `g:<goal>`, `h:<habit>`, `t:<to-do>`, `r:<trip>`, `f:<folder>`. */
export const PANELS = {
  todo: "To do",
  day: "Today’s calendar",
  list: "Lists",
  need: "Needs you",
  meal: "Food",
  goals: "Goals",
  week: "This week",
  wat: "Water",
  gym: "Gym",
  pla: "Plants",
  home: "Lights",
  trip: "Next trip",
  bal: "Balance",
  pap: "Papers",
  mon: "Month",
  en: "Energy",
  mood: "Mood",
  hab: "Habits",
} as const;
export type PanelId = keyof typeof PANELS;
export const isPanel = (k: string): k is PanelId => Object.hasOwn(PANELS, k);
const PIN = /^(?:[ghtrf]):.{1,60}$/;
export const isPin = (k: string) => PIN.test(k);

export const WIDTHS = [3, 4, 5, 6, 7, 8, 12] as const;
export interface Placed {
  k: string;
  /** Columns of twelve. */
  w: number;
}

/* ── What is kept ── */

export interface Arranged {
  pins: string[];
  lay: Placed[] | null;
}
export function arrangedOf(items: Items): Arranged {
  const v = items["ui:home"]?.v ?? {};
  const known = (k: unknown): k is string => typeof k === "string" && (isPanel(k) || isPin(k));
  const lay = Array.isArray(v.lay) ? v.lay.flatMap((x: unknown): Placed[] => {
    const p = (x && typeof x === "object" ? x : {}) as Partial<Placed>;
    return known(p.k) ? [{ k: p.k, w: (WIDTHS as readonly unknown[]).includes(p.w) ? p.w! : 4 }] : [];
  }) : null;
  return { pins: Array.isArray(v.pins) ? v.pins.filter(known) : [], lay };
}

/** Whether he put it on Home himself. */
export const isOnHome = (a: Arranged, k: string) => (a.lay ? a.lay.some((p) => p.k === k) : a.pins.includes(k));

export interface Known {
  /** Snoozed until, epoch ms. */
  z?: number;
  /** Uses by part of the day, and times put off, as they stood at `at`. */
  u: Partial<Record<DayPart, number>>;
  s: number;
  at: number;
}
export type Learned = Record<string, Known>;
const HALF_MS = 21 * 86_400_000;
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.min(v, 200) : 0);

export function learnedOf(items: Items): Learned {
  const v = items["ui:panels"]?.v ?? {};
  const out: Learned = {};
  for (const [k, raw] of Object.entries(v)) {
    if ((!isPanel(k) && !isPin(k)) || !raw || typeof raw !== "object") continue;
    const x = raw as Partial<Known>;
    out[k] = { u: Object.fromEntries(PARTS_.map((p) => [p, n(x.u?.[p])]).filter((e) => e[1])), s: n(x.s), at: typeof x.at === "number" ? x.at : 0, ...(typeof x.z === "number" && { z: x.z }) };
  }
  return out;
}
/** One panel's record brought up to now: old habits count for less. */
function fresh(k: Known | undefined, now: number): Known {
  if (!k) return { u: {}, s: 0, at: now };
  const f = 0.5 ** (Math.max(0, now - k.at) / HALF_MS);
  const cut = (x: number) => +(x * f).toFixed(3);
  return { ...k, u: Object.fromEntries(Object.entries(k.u).map(([p, x]) => [p, cut(x)]).filter((e) => (e[1] as number) > 0.05)), s: cut(k.s), at: now };
}
const compact = (l: Learned, now: number): Learned => Object.fromEntries(Object.entries(l).filter(([, k]) => (k.z ?? 0) > now || k.s > 0.05 || Object.keys(k.u).length).slice(0, 60));

/** He used it: opened it, ticked something in it. Using a panel also forgives some of the times it was put off. */
export function used(l: Learned, k: string, part: DayPart, now: number): Learned {
  const x = fresh(l[k], now);
  return compact({ ...l, [k]: { ...x, u: { ...x.u, [part]: +((x.u[part] ?? 0) + 1).toFixed(3) }, s: +(x.s * 0.7).toFixed(3) } }, now);
}
export function snoozed(l: Learned, k: string, until: number, now: number): Learned {
  const x = fresh(l[k], now);
  return compact({ ...l, [k]: { ...x, z: until, s: +(x.s + 1).toFixed(3) } }, now);
}
/** Back before its time: it was wanted after all, so putting it off doesn't count. */
export function woken(l: Learned, k: string, now: number): Learned {
  const { z: _z, ...x } = fresh(l[k], now);
  return compact({ ...l, [k]: { ...x, s: Math.max(0, +(x.s - 1).toFixed(3)) } }, now);
}
export const isSnoozed = (l: Learned, k: string, now: number): boolean => (l[k]?.z ?? 0) > now;

export type SnoozeFor = "later" | "tomorrow" | "week";
/** When a snoozed panel comes back: three hours on, 7 tomorrow morning, or 7 in the morning a week from now. */
export const snoozeEnds = (f: SnoozeFor, now: number, today: string): number => (f === "later" ? now + 3 * 3_600_000 : momentOf(addDays(today, f === "tomorrow" ? 1 : 7), 7));

/* ── The page, by itself ── */

/** The panels that suit each part of the day, best first. Energy and mood never lead, and never come in the morning. */
const SUITS: Record<DayPart, PanelId[]> = {
  am: ["day", "need", "goals", "wat", "list", "meal", "week"],
  noon: ["day", "gym", "goals", "list", "meal", "wat", "need"],
  pm: ["day", "need", "goals", "list", "wat", "week", "meal"],
  eve: ["day", "list", "meal", "wat", "pla", "home", "week"],
  night: ["day", "home", "list", "wat", "week", "goals", "meal"],
};
const NOT_MORNING: readonly string[] = ["en", "mood"];
/** Beside the to-dos, how many panels show before More. */
const SHOWN = 6;
/** Put off this much lately, a panel waits under More. */
const ENOUGH = 2.5;

/** How much a panel is wanted now: its place in the hour's list, moved by what he does. */
export function wanted(k: string, part: DayPart, l: Learned, now: number): number {
  const i = SUITS[part].indexOf(k as PanelId);
  const x = l[k] ? fresh(l[k], now) : null;
  const here = x?.u[part] ?? 0, ever = x ? Object.values(x.u).reduce((a, b) => a + b, 0) : 0;
  // Three uses at this hour are worth about a place and a half; it never outgrows six.
  const use = Math.min(6, Math.log2(1 + here) * 0.8 + Math.log2(1 + ever) * 0.35);
  return (i < 0 ? -3 : 6 - i) + use - (x?.s ?? 0) * 2;
}

/** Panels as wide as they stand, each row filled to twelve. */
export function fillRows(ps: readonly Placed[]): Placed[] {
  const out: Placed[] = [];
  let row = 0;
  for (const p of ps) {
    if (row + p.w > 12 && out.length) {
      out.at(-1)!.w += 12 - row;
      row = 0;
    }
    out.push({ ...p });
    row += p.w;
  }
  if (out.length) out.at(-1)!.w += 12 - row;
  return out;
}

export interface Page {
  shown: Placed[];
  /** Under More, best first. */
  more: string[];
  asleep: string[];
}
/** The whole page. `has` says whether a panel has anything real to show just now, `most` how many stand beside the to-dos. */
export function pageOf(a: Arranged, l: Learned, part: DayPart, now: number, has: (k: string) => boolean, most = SHOWN): Page {
  const everyone = (Object.keys(PANELS) as PanelId[]).filter(has);
  const asleep = [...everyone, ...a.pins, ...(a.lay ?? []).map((p) => p.k)].filter((k, i, all) => all.indexOf(k) === i && isSnoozed(l, k, now) && has(k));
  const up = (k: string) => has(k) && !asleep.includes(k);
  if (a.lay) {
    const shown = fillRows(a.lay.filter((p) => up(p.k)));
    return { shown, more: everyone.filter((k) => up(k) && !shown.some((p) => p.k === k)), asleep };
  }
  const pins = a.pins.filter(up);
  const pinWidth = pins.length === 1 ? 12 : pins.length === 2 || pins.length === 4 ? 6 : 4;
  const rest = everyone.filter((k) => up(k) && k !== "todo" && k !== "hab" && !pins.includes(k)).map((k) => [k, wanted(k, part, l, now)] as const).sort((x, y) => y[1] - x[1]);
  const out = (k: string) => (l[k] ? fresh(l[k], now).s : 0) >= ENOUGH;
  const good = rest.filter(([k, s]) => s > 0 && !out(k) && !(part === "am" && NOT_MORNING.includes(k))).slice(0, most).map((x) => x[0]);
  // The calendar needs its width beside the to-dos, so while it shows it leads.
  if (good.includes("day")) good.unshift(...good.splice(good.indexOf("day"), 1));
  // A last panel alone on its row would stretch across the page: it waits under More.
  const todo = up("todo") && !pins.includes("todo"), three = !todo && good.length > 1;
  if (three ? good.length > 3 && good.length % 3 === 1 : good.length > 4 && (good.length - 1) % 3 === 1) good.pop();
  // Without the to-dos (the wall has them) the panels stand three in a row.
  const main: Placed[] = three ? [{ k: good[0]!, w: 4 }] : todo && good.length ? [{ k: "todo", w: 5 }, { k: good[0]!, w: 7 }] : [...(todo ? [{ k: "todo", w: 12 }] : []), ...good.slice(0, 1).map((k) => ({ k, w: 12 }))];
  // To-dos and the day come first, then what he pinned, then the rest.
  const shown = [...main, ...pins.map((k) => ({ k, w: pinWidth })), ...good.slice(1).map((k) => ({ k, w: 4 }))];
  const slim: Placed[] = up("hab") && !pins.includes("hab") && !out("hab") ? [{ k: "hab", w: 12 }] : [];
  const on = [...fillRows(shown), ...slim];
  return { shown: on, more: [...rest.map((x) => x[0]), ...(up("hab") ? (["hab"] as const) : [])].filter((k) => !on.some((p) => p.k === k)), asleep };
}
