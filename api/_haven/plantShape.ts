/**
 * The Haven's plants (#1352), their shape and their dates: which plants there are, how a fill, a "still damp" and an
 * undo become the next date, and about how much water a pot has left. Pure and with no server imports, so the page
 * (rooms/haven/web/plants.ts) counts the days with the same code the store does (api/_haven/plants.ts).
 *
 * Every pot is an easyplant: a hidden reservoir filled about once a month (every 60 days for a snake plant or a ZZ).
 * Nothing measures a pot, so a level is only ever an estimate from the last fill, and there is none before one is known.
 * Days are Nikita's (Mountain time, api/_today/parse.ts); a date comes due at 9 in the morning.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { DEFAULT_HOUR, atWall, wall } from "../_today/parse.js";
import { SUN_SHARE, dryOn, learnedUnits, usedBetween, whyMoved, type SunDays } from "./plantPace.js";

export const PLANT_IDS = ["humidifier", "pothos", "philodendron", "fig", "snake", "zz"] as const;
export type PlantId = (typeof PLANT_IDS)[number];
export const PLANT_GROUPS = ["humidifier", "cabinet", "office"] as const;
export type PlantGroup = (typeof PLANT_GROUPS)[number];

export interface PlantKind {
  /** What Nikita calls it: a noble of the royal court, `title` and all. The humidifier is staff. */
  name: string;
  title?: string;
  /** What it actually is. */
  kind: string;
  group: PlantGroup;
  where: string;
  /** Days between fills until Nikita sets another. */
  every: number;
}

export const PLANTS: Record<PlantId, PlantKind> = {
  humidifier: { name: "Humidifier", kind: "Humidifier", group: "humidifier", where: "Cabinet, back right", every: 3 },
  pothos: { name: "Lady Pothos", title: "Duchess of Desire II", kind: "Marble pothos", group: "cabinet", where: "Cabinet, top left", every: 30 },
  philodendron: { name: "Sir Phil O'Dendron", title: "Knight of the Golden Stripes", kind: "Philodendron", group: "cabinet", where: "Cabinet, top right", every: 30 },
  fig: { name: "Archduke Figginton", title: "Baron on the Bookcase", kind: "Fiddle leaf fig", group: "cabinet", where: "Cabinet, bottom", every: 30 },
  snake: { name: "Smaug the Impenetrable", title: "Terror of the Sofa Realm", kind: "Snake plant", group: "office", where: "Office", every: 60 },
  zz: { name: "Lady ZZ Magree", title: "Maiden of the Emerald Court", kind: "ZZ plant", group: "office", where: "Office", every: 60 },
};
export const GROUP_NAME: Record<PlantGroup, string> = { humidifier: "Humidifier water", cabinet: "Cabinet", office: "Office" };

/** "Still damp" asks again this many days on. */
export const WAIT_DAYS = 3;
export const EVERY_MIN = 1;
export const EVERY_MAX = 180;
/** Plants due within this many days of the group's first are filled on the same round. */
export const ROUND_DAYS = 3;
/** The furthest back a fill may be dated. */
export const BACK_DAYS = 400;

export type PlantVia = "desk" | "today" | "skippy" | "seed";
/** One thing done to one plant: filled, still damp, or put in the pot it is in now. Several plants filled at once share an `id`, so one Undo takes them all back. */
export interface PlantEntry {
  id: string;
  plant: PlantId;
  kind: "fill" | "wait" | "pot";
  at: string;
  via: PlantVia;
}

/** A plant as the page and Skippy see it: its settings and its dates (ms), null until a fill is known. */
export interface PlantState {
  id: PlantId;
  every: number;
  last: number | null;
  due: number | null;
  /** When it went into the pot it is in, as near as anyone knows. */
  potted: number | null;
  /** When its water should be gone, where the light or its past moved that off the plain count of days. */
  dry?: number;
  /** Why its date isn't the plain calendar one, when it isn't. */
  why?: string;
}

export const isPlantId = (v: unknown): v is PlantId => typeof v === "string" && (PLANT_IDS as readonly string[]).includes(v);
export const isPlantGroup = (v: unknown): v is PlantGroup => typeof v === "string" && (PLANT_GROUPS as readonly string[]).includes(v);
export const isEvery = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= EVERY_MIN && v <= EVERY_MAX;
export const inGroup = (g: PlantGroup): PlantId[] => PLANT_IDS.filter((id) => PLANTS[id].group === g);

/** The calendar day `ms` is in, as a count of days, so two of them subtract to whole days whatever the clocks do. */
export function dayNumber(ms: number): number {
  const w = wall(ms);
  return Math.round(Date.UTC(w.y, w.mo - 1, w.d) / 86_400_000);
}
/** 9 AM Mountain, `n` days after the day `ms` is in. */
export function morningAfter(ms: number, n: number): number {
  const w = wall(ms);
  return atWall(w.y, w.mo, w.d + n, DEFAULT_HOUR, 0);
}
/** "2026-01-31" as noon that day in Mountain time, or null when it isn't a real day. */
export function noonOf(day: unknown): number | null {
  const m = typeof day === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(day) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const real = new Date(Date.UTC(y, mo - 1, d));
  return real.getUTCMonth() === mo - 1 && real.getUTCDate() === d ? atWall(y, mo, d, 12, 0) : null;
}
/** The day `ms` is in, as "2026-01-31". */
export function dayKey(ms: number): string {
  const w = wall(ms);
  return `${w.y}-${String(w.mo).padStart(2, "0")}-${String(w.d).padStart(2, "0")}`;
}

/** The office pair waits up to this many days to be watered on the cabinet's day: a snake plant and a ZZ like to dry out. */
export const JOIN_DAYS = 10;

/** The cycles that ended with a pot still damp on its day: what each really lasted, in average days. */
function dampCycles(log: readonly PlantEntry[], id: PlantId, share: number, sun: SunDays): number[] {
  const mine = log.filter((e) => e.plant === id && e.kind !== "pot").map((e) => ({ kind: e.kind, day: dayNumber(Date.parse(e.at)) })).sort((a, b) => a.day - b.day);
  const fills = mine.filter((e) => e.kind === "fill");
  return fills.slice(1).flatMap((f, i) => {
    const from = fills[i]!.day;
    return mine.some((e) => e.kind === "wait" && e.day > from && e.day <= f.day) ? [usedBetween(from, f.day, share, sun)] : [];
  });
}

/**
 * Where every plant stands, from its log: the newest fill, and a "still damp" since then holding the date back. With
 * `sun` the dates also adjust themselves (plantPace.ts): by the light, by what a pot's own past showed, and to share a
 * trip, so there is one nudge where there would have been two. Without it they are the plain count of days.
 */
export function statesOf(every: Partial<Record<PlantId, number>>, log: readonly PlantEntry[], sun?: SunDays): PlantState[] {
  const states = PLANT_IDS.map((id): PlantState => {
    const days = every[id] ?? PLANTS[id].every, { group } = PLANTS[id];
    const newest = (kind: PlantEntry["kind"]) => log.reduce<number | null>((t, e) => (e.plant === id && e.kind === kind ? Math.max(t ?? 0, Date.parse(e.at)) : t), null);
    const last = newest("fill"), damp = newest("wait"), potted = newest("pot");
    if (last === null) return { id, every: days, last, due: null, potted };
    let n = days, why = "";
    if (sun && group !== "humidifier") {
      const share = SUN_SHARE[group], from = dayNumber(last), units = learnedUnits(dampCycles(log, id, share, sun), days) ?? days;
      n = dryOn(from, units, share, sun) - from;
      why = whyMoved(from, from + n, days, units, sun);
    }
    const dry = morningAfter(last, n), held = damp !== null && damp > last ? morningAfter(damp, WAIT_DAYS) : 0;
    return { id, every: days, last, due: Math.max(dry, held), potted, ...(n !== days && { dry }), ...((held > dry || why) && { why: held > dry ? "You said it was still damp." : why }) };
  });
  return sun ? shareTrips(states) : states;
}

/** Puts days that nearly meet on one: the office pair waits for the cabinet's day, and the humidifier one day at most (its manual says to change the water within four). */
function shareTrips(states: PlantState[]): PlantState[] {
  const first = (all: readonly PlantState[], group: PlantGroup) => Math.min(...all.filter((p) => PLANTS[p.id].group === group && p.due !== null).map((p) => p.due!));
  const wait = (all: PlantState[], group: PlantGroup, to: number, most: number, why: string) => all.map((p) => {
    if (PLANTS[p.id].group !== group || p.due === null || !Number.isFinite(to)) return p;
    const gap = dayNumber(to) - dayNumber(p.due);
    return gap > 0 && gap <= most ? { ...p, due: to, why: [p.why, why].filter(Boolean).join(" ") } : p;
  });
  const pots = wait(states, "office", first(states, "cabinet"), JOIN_DAYS, "It waits for the cabinet's day, so that's one trip.");
  const next = Math.min(first(pots, "cabinet"), first(pots, "office"));
  return wait(pots, "humidifier", next, 1, "It waits a day for the plants, so that's one trip.");
}

/** Whole days until a plant is due (0 today, negative when late), or null with no fill known. */
export const daysLeft = (p: PlantState, now: number): number | null => (p.due === null ? null : dayNumber(p.due) - dayNumber(now));

/** About how full it is, 0 to 1, from the days since the last fill. A "still damp" pot is as good as empty by the count. */
export function levelOf(p: PlantState, now: number): number | null {
  if (p.last === null) return null;
  return Math.max(0, Math.min(1, 1 - (dayNumber(now) - dayNumber(p.last)) / (p.dry === undefined ? p.every : dayNumber(p.dry) - dayNumber(p.last))));
}

/** A group's next round: the day its first plant comes due and the plants to fill then, or null with no fill known. */
export function roundOf(states: readonly PlantState[], group: PlantGroup): { due: number; plants: PlantId[] } | null {
  const known = states.filter((p): p is PlantState & { due: number } => PLANTS[p.id].group === group && p.due !== null);
  if (!known.length) return null;
  const due = Math.min(...known.map((p) => p.due));
  return { due, plants: known.filter((p) => dayNumber(p.due) - dayNumber(due) <= ROUND_DAYS).map((p) => p.id) };
}

/** easyplant says a plant can stay in its first pot for at least this long (help.easyplant.com, "How often will my easyplant need to be repotted"). */
export const POT_MONTHS = 18;
/**
 * When a plant may want a bigger pot, by the calendar alone: `due` once its pot has had its 18 months, and `look`, the
 * spring before that, as spring is the time to move one (Penn State Extension). Null with no potting day known.
 */
export function repotOf(p: PlantState): { look: number; due: number } | null {
  if (p.potted === null || p.id === "humidifier") return null;
  const w = wall(p.potted), due = atWall(w.y, w.mo + POT_MONTHS, w.d, DEFAULT_HOUR, 0), end = wall(due);
  const spring = (y: number) => atWall(y, 3, 20, DEFAULT_HOUR, 0);
  return { look: spring(end.y) <= due ? spring(end.y) : spring(end.y - 1), due };
}

/** "today", "tomorrow", "in 5 days", "2 days late". */
export function dueWord(n: number): string {
  return n < -1 ? `${-n} days late` : n === -1 ? "1 day late" : n === 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`;
}

/**
 * A noble who isn't in the apartment (#1352): staying with someone, or gone. Their stories can name people, so they are
 * kept in the private store only and never in the repo.
 */
export interface Absent {
  name: string;
  title: string;
  species: string;
  fate: "away" | "gone";
  lore: string[];
}
export const ABSENT_MAX = 8;
const plain = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Each plant's real history, told as an old fairy tale. Private, like the absent ones' stories. */
export type Journeys = Partial<Record<PlantId, string[]>>;

/** A tale's recording (tales.ts): when it was filed, how long it runs, and when each word starts, in seconds. */
export interface Tale {
  at: number;
  secs: number;
  starts: number[];
  /** When the story's turns come, in seconds by name, for the page to act them out (plantActs.ts). */
  cues?: Record<string, number>;
}
/** By plant id, or by `taleId` for one who isn't here. */
export type Tales = Record<string, Tale>;
export const taleId = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
export const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);
const story = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 6).map((t) => plain(t, 700)).filter(Boolean);

/** Journeys read from anywhere, checked: known plants and plain capped text, or null when it isn't that. */
export function readJourneys(v: unknown): Journeys | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const all = Object.entries(v).map(([id, t]) => [id, story(t)] as const);
  return all.every(([id, t]) => isPlantId(id) && t.length > 0) ? Object.fromEntries(all) : null;
}

/** The absent nobles read from anywhere, checked: plain capped text, or null when it isn't such a list. */
export function readAbsent(v: unknown): Absent[] | null {
  if (!Array.isArray(v) || v.length > ABSENT_MAX) return null;
  const all = v.map((x): Absent | null => {
    const a = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const lore = story(a.lore);
    const name = plain(a.name, 60);
    return name && lore.length && (a.fate === "away" || a.fate === "gone") ? { name, title: plain(a.title, 60), species: plain(a.species, 80), fate: a.fate, lore } : null;
  });
  return all.every((a): a is Absent => a !== null) ? all : null;
}
