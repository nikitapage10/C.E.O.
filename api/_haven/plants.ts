/**
 * The Haven's plants, server side (#1352): one JSON file in the private blob store (`haven/plants.json`) with the
 * days between fills and a log of what was done; the dates and levels are worked out from it (./plantShape.ts). Read
 * and changed only in a Desk passkey session (GET /api/haven?view=plants, POST /api/haven), by Skippy's tools, and by
 * one seed with the feed key that can only add a first date where there is none.
 *
 * Reminders are to-dos on Today (api/_today/store.ts), one for each group and never one a plant: hidden until 9 AM on
 * the day, when the hourly ping has it (api/_today/remind.ts). `syncPlants` keeps the two in step: a to-do ticked off
 * on Today logs the fill, and a fill logged here moves the to-do on. It runs with each change, when the page is read,
 * and every five minutes (haven_tasks, azure/src/index.ts).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { randomBytes } from "node:crypto";
import type { BlobBackend } from "../_blob.js";
import { BlobTodoStore, type TodoStore } from "../_today/store.js";
import type { Todo } from "../_today/todos.js";
import { readJson, updateJson } from "./json.js";
import { BACK_DAYS, GROUP_NAME, PLANTS, PLANT_GROUPS, PLANT_IDS, dayKey, dayNumber, daysLeft, dueWord, inGroup, isEvery, isPlantId, levelOf, noonOf, readAbsent, readJourneys, repotOf, roundOf, statesOf, type Absent, type Journeys, type PlantEntry, type PlantGroup, type PlantId, type PlantState, type PlantVia, type Tales } from "./plantShape.js";
import { sunDays } from "./plantLight.js";
import { keepTale, talesFor } from "./tales.js";

export * from "./plantShape.js";

export const PLANTS_PATH = "haven/plants.json";
export const PLANT_LOG_MAX = 400;
/** A to-do ticked off on Today counts as a fill once it has stood this long, so Today's own Undo still works. */
export const SETTLE_MS = 2 * 60_000;

interface PlantFile {
  every: Partial<Record<PlantId, number>>;
  log: PlantEntry[];
  /** The nobles who aren't here, and their stories (private: they can name people). */
  absent: Absent[];
  /** What really happened to the ones who are (private too). */
  journeys: Journeys;
}

const ENTRY_ID = /^p-[a-z0-9]{1,12}-[a-f0-9]{6}$/;
const VIAS: readonly PlantVia[] = ["desk", "today", "skippy", "seed"];

function isEntry(v: unknown): v is PlantEntry {
  const e = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return typeof e.id === "string" && ENTRY_ID.test(e.id) && isPlantId(e.plant) && (e.kind === "fill" || e.kind === "wait" || e.kind === "pot") && typeof e.at === "string" && Number.isFinite(Date.parse(e.at)) && VIAS.includes(e.via as PlantVia);
}

/** The stored file, checked: anything else in it is dropped. */
function fileOf(v: unknown): PlantFile {
  const f = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const set = (f.every && typeof f.every === "object" ? f.every : {}) as Record<string, unknown>;
  return {
    every: Object.fromEntries(PLANT_IDS.filter((id) => isEvery(set[id])).map((id) => [id, set[id] as number])),
    log: (Array.isArray(f.log) ? f.log : []).filter(isEntry),
    absent: readAbsent(f.absent) ?? [],
    journeys: readJourneys(f.journeys) ?? {},
  };
}
/** The newest of the log, and every potting: those are years apart, and the fills in between would push them out. */
function trim(log: PlantEntry[]): PlantEntry[] {
  const pots = log.filter((e) => e.kind === "pot");
  return [...pots, ...log.filter((e) => e.kind !== "pot").slice(-PLANT_LOG_MAX)];
}

export type PlantError = "bad-request" | "not-found";
type Changed = { ok: true; id: string } | { ok: false; error: PlantError };

const change = <T>(blob: BlobBackend, fn: (f: PlantFile) => { next: PlantFile | null; result: T }): Promise<T> =>
  updateJson<unknown, T>(blob, PLANTS_PATH, {}, (cur) => {
    const { next, result } = fn(fileOf(cur));
    return { next: next && { ...next, log: trim(next.log) }, result };
  });

const newId = (now: number) => `p-${now.toString(36)}-${randomBytes(3).toString("hex")}`;
const entries = (id: string, plants: readonly PlantId[], kind: PlantEntry["kind"], at: number, via: PlantVia): PlantEntry[] => plants.map((plant) => ({ id, plant, kind, at: new Date(at).toISOString(), via }));

/** A list of plants from outside: known ids, each once, at least one. */
export function readPlantIds(v: unknown): PlantId[] | null {
  const list = Array.isArray(v) ? v : [];
  return list.length > 0 && list.length <= PLANT_IDS.length && list.every(isPlantId) ? [...new Set(list)] : null;
}

/** When a fill was: now, or noon on the day named, never ahead of now or more than BACK_DAYS ago. */
function fillTime(day: unknown, now: number): number | null {
  if (day === undefined || day === dayKey(now)) return now;
  const at = noonOf(day);
  return at === null || at > now || dayNumber(now) - dayNumber(at) > BACK_DAYS ? null : at;
}

/** Logs a fill of these pots (or the humidifier's fresh water), now or on a day named. */
export async function fillPlants(blob: BlobBackend, plants: unknown, via: PlantVia, now: number, day?: unknown): Promise<Changed> {
  const ids = readPlantIds(plants), at = fillTime(day, now);
  if (!ids || at === null) return { ok: false, error: "bad-request" };
  const id = newId(now);
  return change<Changed>(blob, (f) => ({ next: { ...f, log: [...f.log, ...entries(id, ids, "fill", at, via)] }, result: { ok: true, id } }));
}

/** A plant moved to a new pot, now or on a day named. */
export async function repotPlant(blob: BlobBackend, plant: unknown, now: number, day?: unknown): Promise<Changed> {
  const at = fillTime(day, now);
  if (!isPlantId(plant) || plant === "humidifier" || at === null) return { ok: false, error: "bad-request" };
  const id = newId(now);
  return change<Changed>(blob, (f) => ({ next: { ...f, log: [...f.log, ...entries(id, [plant], "pot", at, "desk")] }, result: { ok: true, id } }));
}

/** "Still damp": asks again in WAIT_DAYS days. */
export async function waitPlants(blob: BlobBackend, plants: unknown, now: number): Promise<Changed> {
  const ids = readPlantIds(plants);
  if (!ids) return { ok: false, error: "bad-request" };
  const id = newId(now);
  return change<Changed>(blob, (f) => ({ next: { ...f, log: [...f.log, ...entries(id, ids, "wait", now, "desk")] }, result: { ok: true, id } }));
}

/** Takes a fill or a "still damp" back, for every plant it covered. */
export async function undoPlants(blob: BlobBackend, id: unknown): Promise<Changed> {
  if (typeof id !== "string" || !ENTRY_ID.test(id)) return { ok: false, error: "bad-request" };
  return change<Changed>(blob, (f) => (f.log.some((e) => e.id === id) ? { next: { ...f, log: f.log.filter((e) => e.id !== id) }, result: { ok: true, id } } : { next: null, result: { ok: false, error: "not-found" } }));
}

/** Sets the days between fills for one plant. */
export async function setPlantEvery(blob: BlobBackend, plant: unknown, every: unknown): Promise<Changed> {
  if (!isPlantId(plant) || !isEvery(every)) return { ok: false, error: "bad-request" };
  return change<Changed>(blob, (f) => ({ next: { ...f, every: { ...f.every, [plant]: every } }, result: { ok: true, id: plant } }));
}

/**
 * The first dates, from the feed key: `{ pothos: "2026-01-31", … }`, of a fill or of the day it came in its pot. A plant
 * that already has one keeps it, so the key can never change what Nikita logged. Null when the list isn't one.
 */
export async function seedPlants(blob: BlobBackend, last: unknown, now: number, kind: "fill" | "pot" = "fill"): Promise<{ added: number; kept: number } | null> {
  const given = last && typeof last === "object" && !Array.isArray(last) ? Object.entries(last) : [];
  const days = given.map(([plant, day]) => ({ plant, at: noonOf(day) === null ? null : fillTime(day, now) }));
  if (!days.length || !days.every((d): d is { plant: PlantId; at: number } => isPlantId(d.plant) && d.at !== null)) return null;
  const id = newId(now);
  return change(blob, (f) => {
    const add = days.filter((d) => !f.log.some((e) => e.plant === d.plant && e.kind === kind));
    return { next: add.length ? { ...f, log: [...f.log, ...add.flatMap((d) => entries(id, [d.plant], kind, d.at, "seed"))] } : null, result: { added: add.length, kept: days.length - add.length } };
  });
}

const load = async (blob: BlobBackend) => fileOf(await readJson<unknown>(blob, PLANTS_PATH, {}));

/** The absent nobles' stories, from the feed key: the whole list, replaced. Null when it isn't one. */
export async function setAbsent(blob: BlobBackend, list: unknown): Promise<number | null> {
  const absent = readAbsent(list);
  return absent && change(blob, (f) => ({ next: { ...f, absent }, result: absent.length }));
}

/** What really happened to the plants who are here, from the feed key: all of it, replaced. Null when it isn't that. */
export async function setJourneys(blob: BlobBackend, v: unknown): Promise<number | null> {
  const journeys = readJourneys(v);
  return journeys && change(blob, (f) => ({ next: { ...f, journeys }, result: Object.keys(journeys).length }));
}

export interface PlantView {
  plants: PlantState[];
  absent: Absent[];
  journeys: Journeys;
  tales: Tales;
}
export async function plantView(blob: BlobBackend): Promise<PlantView> {
  const [f, sun] = await Promise.all([load(blob), sunDays(blob).catch(() => ({}))]);
  return { plants: statesOf(f.every, f.log, sun), absent: f.absent, journeys: f.journeys, tales: await talesFor(blob, f.absent, f.journeys).catch(() => ({})) };
}

/** Files a recording of one tale, from the feed key: `{ id, job }` or a finished mix (tales.ts). */
export async function setTale(blob: BlobBackend, v: unknown, now: number) {
  const f = await load(blob);
  return keepTale(blob, v, now, f.absent, f.journeys);
}

/* ── the reminders on Today ── */

const REF = "haven:plants:";
const groupOfTodo = (t: Todo): PlantGroup | null => PLANT_GROUPS.find((g) => t.from === REF + g) ?? null;
const todoId = (group: PlantGroup, due: number) => `plants-${group}-${dayKey(due)}`;
const names = (ids: readonly PlantId[]) => {
  const all = ids.map((id) => PLANTS[id].name);
  return all.length < 2 ? (all[0] ?? "") : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]!}`;
};

/** What a group's to-do says. */
export function roundText(group: PlantGroup, plants: readonly PlantId[]): string {
  return group === "humidifier" ? "Refill the humidifier with fresh water" : `Water the ${group === "cabinet" ? "plant cabinet" : "office plants"}: ${names(plants)}`;
}

/**
 * One to-do to look at the roots, on the first day any of them may want a bigger pot (`repotOf`). It is only ever made
 * ahead of its day, so ticking it off is the end of it until something is repotted.
 */
function repotTodo(todos: readonly Todo[], states: readonly PlantState[], now: number): Todo[] | null {
  const looks = states.flatMap((p) => { const r = repotOf(p); return r ? [{ id: p.id, ...r }] : []; });
  const ahead = looks.filter((r) => r.look > now), look = Math.min(...ahead.map((r) => r.look));
  const want = ahead.length ? `plants-repot-${dayKey(look)}` : null, stamp = new Date(now).toISOString();
  const text = `Look at the roots: who needs a bigger pot? ${names(ahead.filter((r) => r.look === look).map((r) => r.id))}`;
  const stale = (t: Todo) => t.from === `${REF}repot` && !t.done && t.id !== want && !!t.due && Date.parse(t.due) > now;
  const had = todos.find((t) => t.id === want);
  if (!todos.some(stale) && (!want || (had && (had.done || had.text === text)))) return null;
  const kept = todos.filter((t) => !stale(t)).map((t) => (t === had && !t.done ? { ...t, text, updated: stamp } : t));
  return want && !had ? [...kept, { id: want, text, at: stamp, updated: stamp, due: new Date(look).toISOString(), until: new Date(look).toISOString(), from: `${REF}repot` }] : kept;
}

/**
 * Keeps Today and the plants in step. A plants to-do ticked off on Today (and left so for SETTLE_MS) logs the fill for
 * that round; then each group has exactly one to-do ahead, on its next day. `reopen`: an Undo on the plants page also
 * unticks the to-do that fill had finished.
 */
export async function syncPlants(blob: BlobBackend, now: number, opts: { todos?: TodoStore; reopen?: boolean } = {}): Promise<void> {
  const store = opts.todos ?? new BlobTodoStore(blob);
  let states = (await plantView(blob)).plants;
  if (!opts.reopen) {
    const ticked = (await store.load(now)).todos.flatMap((t) => {
      const group = groupOfTodo(t), at = t.done ? Date.parse(t.done) : NaN;
      return group && now - at >= SETTLE_MS ? [{ group, at, id: t.id }] : [];
    });
    for (const { group, at, id } of ticked) {
      const round = roundOf(states, group);
      // Only the round still being waited for: a fill logged on the page has already moved it to another day.
      if (!round || id !== todoId(group, round.due)) continue;
      const fill = entries(newId(now), round.plants, "fill", at, "today");
      await change(blob, (f) => ({ next: { ...f, log: [...f.log, ...fill] }, result: null }));
      states = (await plantView(blob)).plants;
    }
  }
  const stamp = new Date(now).toISOString();
  await store.change(now, (state) => {
    let moved = false;
    let todos = state.todos;
    for (const group of PLANT_GROUPS) {
      const round = roundOf(states, group);
      const id = round && todoId(group, round.due);
      const mine = todos.filter((t) => groupOfTodo(t) === group);
      // Another day's to-do: finished if it had come up, gone if it hadn't.
      for (const t of mine.filter((t) => t.id !== id && !t.done)) {
        moved = true;
        const cameUp = t.due && Date.parse(t.due) <= now;
        todos = cameUp ? todos.map((x) => (x === t ? { ...t, done: stamp, updated: stamp } : x)) : todos.filter((x) => x !== t);
      }
      if (!round || !id) continue;
      const text = roundText(group, round.plants), at = new Date(round.due).toISOString();
      const had = mine.find((t) => t.id === id);
      if (!had) {
        moved = true;
        todos = [...todos, { id, text, at: stamp, updated: stamp, due: at, until: at, from: REF + group }];
      } else if ((had.done && opts.reopen) || (!had.done && had.text !== text)) {
        moved = true;
        const { done: _done, ...open } = had;
        todos = todos.map((x) => (x === had ? { ...open, text, updated: stamp } : x));
      }
    }
    const potted = repotTodo(todos, states, now);
    if (potted) [moved, todos] = [true, potted];
    return { state: moved ? { ...state, todos } : null, out: undefined };
  });
}

/* ── Skippy ── */

const dayWords = (ms: number) => new Date(ms).toLocaleDateString("en-US", { timeZone: "America/Denver", weekday: "long", month: "long", day: "numeric" });

const monthWords = (ms: number) => new Date(ms).toLocaleDateString("en-US", { timeZone: "America/Denver", month: "long", year: "numeric" });

/** Every plant in plain words, for Skippy. The levels are always said as estimates. */
export function plantWords(view: PlantView, now: number): string {
  return PLANT_GROUPS.map((g) => {
    const lines = view.plants.filter((p) => PLANTS[p.id].group === g).map((p) => {
      const { name, title, kind } = PLANTS[p.id], who = title ? `${name}, ${title} (the ${/^ZZ/.test(kind) ? kind : kind.toLowerCase()})` : name;
      const n = daysLeft(p, now), level = levelOf(p, now), did = g === "humidifier" ? "changed" : "filled";
      if (n === null || p.last === null || p.due === null) return `${who}: no ${did} date yet, every ${p.every} days`;
      const left = g === "humidifier" || level === null ? "" : `, by the calendar about ${Math.round(level * 20) * 5}% of its water left (an estimate, nothing measures it)`;
      const r = repotOf(p), pot = r ? `, in its pot since about ${monthWords(p.potted!)}, so have a look at its roots from ${monthWords(r.look)} in case it wants a bigger one` : "";
      return `${who}: last ${did} ${dayWords(p.last)}, next ${dayWords(p.due)} (${dueWord(n)}${p.why ? `; ${p.why.replace(/\.$/, "")}` : ""})${left}${pot}`;
    });
    return `${GROUP_NAME[g]}. ${lines.join("; ")}.`;
  }).join("\n");
}

/** What Nikita told Skippy he did: `ok` when it was logged, and what to say. */
export type ByWord = { ok: boolean; text: string };

/**
 * Skippy logs what Nikita says he did: a fill, or with `damp` that the soil was still wet. `which` is one plant, a
 * group, "all" the pots, or "due" for "I watered the plants": the pots whose day has come. Null for no such plant.
 */
export async function fillByWord(blob: BlobBackend, which: unknown, now: number, damp = false): Promise<ByWord | null> {
  const pots = [...inGroup("cabinet"), ...inGroup("office")];
  let plants: PlantId[] | null = isPlantId(which) ? [which] : which === "cabinet" || which === "office" ? inGroup(which) : which === "all" ? pots : null;
  if (which === "due") {
    const states = (await plantView(blob)).plants;
    plants = pots.filter((id) => (daysLeft(states.find((p) => p.id === id)!, now) ?? 1) <= 0);
    if (!plants.length) return { ok: false, text: "No pot was due, so nothing is logged yet. Ask him which: the cabinet, the office or all of them?" };
  }
  if (!plants) return null;
  if (damp && plants.includes("humidifier")) return { ok: false, text: "The humidifier has no soil to be damp. Nothing is logged." };
  const got = damp ? await waitPlants(blob, plants, now) : await fillPlants(blob, plants, "skippy", now);
  if (!got.ok) return null;
  await syncPlants(blob, now).catch(() => undefined);
  const next = dayWords(Math.min(...(await plantView(blob)).plants.filter((p) => plants.includes(p.id) && p.due !== null).map((p) => p.due!)));
  if (damp) return { ok: true, text: `Noted, ${names(plants)} still damp. I'll ask again ${next}, and give that pot longer from now on.` };
  return { ok: true, text: `Logged ${which === "humidifier" ? "fresh water for the humidifier" : `a fill for ${names(plants)}`}. Next is ${next}.` };
}
