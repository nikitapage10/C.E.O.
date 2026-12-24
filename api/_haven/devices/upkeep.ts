/**
 * What the pet machines and the vacuum need from Nikita, kept on Today by itself (#1369): "Empty the litter drawer",
 * "Refill the fountain", "Change the vacuum's filter". The machines are read once an hour in the daytime. A need that
 * is still there on the next read becomes one to-do, due then, so the hourly ping has it once; when the machine says
 * it is taken care of, the to-do ticks itself off. Ticked off by hand it stays quiet for that job's `again` days: some
 * countdowns only start over once they are reset in the maker's app. A machine that doesn't answer changes nothing.
 *
 * Two things no machine says itself are watched as well: a clean the vacuum's schedule should have started and didn't, and a
 * machine that has been offline for most of a day, since nothing it needs would show here then.
 *
 *   haven/upkeep.json   { read, worn, plan, began, jobs: { <id>: { since, todo?, quiet? } } }: job ids and times, nothing else
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../../_blob.js";
import { BlobTodoStore, type TodoStore } from "../../_today/store.js";
import { readJson } from "../json.js";
import { noted, readSips, signs, writeSips } from "./habits.js";
import { lastVacSlot, type VacSchedule } from "./schedule.js";
import type { DeviceKind, DeviceReading } from "./types.js";
import type { VacuumPart } from "./vacuumLog.js";

export const UPKEEP_PATH = "haven/upkeep.json";
export const READ_MS = 55 * 60_000;
/** The vacuum's parts wear over months: once a day is plenty. */
export const WORN_MS = 23 * 3_600_000;
const DAY = 86_400_000;
/** The hours it reads in, Mountain time: nothing here is worth a ping at night. */
const FROM = 9, TO = 21;

interface Job {
  id: string;
  text: string;
  /** Days of quiet after it was ticked off by hand while the machine still asks for it. */
  again: number;
  /** How long it must have lasted before it is worth a to-do; two reads running when not said. */
  after?: number;
}

/** A machine's fixed alert words (whisker.ts, petlibro.ts, roborock.ts) to what there is to do. */
const JOBS: Partial<Record<DeviceKind, Record<string, Job>>> = {
  litter: {
    "drawer full": { id: "litter-drawer", text: "Empty the Litter-Robot's drawer", again: 1 },
    "litter low": { id: "litter-low", text: "Top up the litter in the Litter-Robot", again: 3 },
    "sensors need a wipe": { id: "litter-sensors", text: "Wipe the Litter-Robot's sensors", again: 7 },
  },
  "dry-feeder": {
    "food low": { id: "dry-food", text: "Refill Myshka's dry feeder", again: 1 },
    "dispenser blocked": { id: "dry-blocked", text: "Clear the dry feeder, its dispenser is blocked", again: 1 },
  },
  "wet-feeder": { "lid blocked": { id: "wet-lid", text: "Check the wet feeder, its lid is blocked", again: 1 } },
  fountain: {
    "water low": { id: "fountain-water", text: "Refill Myshka's fountain", again: 1 },
    "filter due": { id: "fountain-filter", text: "Change the filter in Myshka's fountain", again: 25 },
    "needs a clean": { id: "fountain-clean", text: "Wash Myshka's fountain", again: 7 },
  },
  vacuum: {
    "clean water tank empty": { id: "vacuum-water", text: "Fill the vacuum dock's clean water tank", again: 2 },
    "clean water tank low": { id: "vacuum-water", text: "Fill the vacuum dock's clean water tank", again: 2 },
    "dirty water tank full": { id: "vacuum-dirty", text: "Empty the vacuum dock's dirty water tank", again: 2 },
    "dock bin or filter missing": { id: "vacuum-bin", text: "Check the bag and filter in the vacuum's dock", again: 2 },
    "dock bin out of place": { id: "vacuum-bin", text: "Check the bag and filter in the vacuum's dock", again: 2 },
    "dock bin or duct blocked": { id: "vacuum-bin", text: "Check the bag and filter in the vacuum's dock", again: 2 },
    "dock can't empty the bin": { id: "vacuum-bin", text: "Check the bag and filter in the vacuum's dock", again: 2 },
    "bin missing": { id: "vacuum-dustbin", text: "Put the dustbin back in the vacuum", again: 2 },
    "dock cleaning tank full or blocked": { id: "vacuum-tray", text: "Clean out the vacuum dock's washing tray", again: 2 },
    "needs a look": { id: "vacuum-look", text: "The vacuum has stopped and needs a look", again: 1 },
  },
};
const WORN: Record<VacuumPart["id"], Job> = {
  "main-brush": { id: "worn-main-brush", text: "Change the vacuum's main brush", again: 60 },
  "side-brush": { id: "worn-side-brush", text: "Change the vacuum's side brush", again: 60 },
  filter: { id: "worn-filter", text: "Change the vacuum's filter", again: 60 },
  sensors: { id: "worn-sensors", text: "Wipe the vacuum's sensors", again: 30 },
};

/** A machine that can't be reached at all. */
const GONE: Partial<Record<DeviceKind, Job>> = Object.fromEntries(
  (
    [
      ["litter", "Litter-Robot"],
      ["dry-feeder", "dry feeder"],
      ["wet-feeder", "wet feeder"],
      ["fountain", "fountain"],
      ["vacuum", "vacuum"],
    ] as const
  ).map(([kind, name]) => [kind, { id: `offline-${kind}`, text: `Check the ${name}, it has been offline for a day`, again: 14, after: 20 * 3_600_000 }]),
);
const MISSED: Job = { id: "vacuum-missed", text: "The vacuum missed its scheduled clean, send it out", again: 3 };
/** How late a scheduled clean may start, and how long before its time another one stands in for it. */
const LATE_MS = 90 * 60_000, EARLY_MS = 3 * 3_600_000;

/** What isn't usual for the cat himself (habits.ts). */
const SIGNS: Record<string, Job> = {
  "myshka-box": { id: "myshka-box", text: "Check on Myshka, he hasn't used the litter box in a day", again: 2 },
  "myshka-water": { id: "myshka-water", text: "Check on Myshka, he has drunk far less than usual today", again: 1 },
};

/** The jobs a read could speak to (`known`), and the ones it asks for (`wanted`). */
export interface Needs {
  known: Set<string>;
  wanted: Map<string, Job>;
}
export function needsOf(devices: readonly DeviceReading[], parts: readonly VacuumPart[] | null): Needs {
  const known = new Set<string>(), wanted = new Map<string, Job>();
  for (const d of devices) {
    // An old reading says nothing about now, and an offline machine only that.
    if (d.stale) continue;
    const gone = GONE[d.kind];
    if (gone) known.add(gone.id);
    if (gone && !d.online) wanted.set(gone.id, gone);
    if (!d.online) continue;
    const jobs = JOBS[d.kind] ?? {};
    for (const j of Object.values(jobs)) known.add(j.id);
    for (const a of d.alerts) if (Object.hasOwn(jobs, a)) wanted.set(jobs[a]!.id, jobs[a]!);
  }
  for (const p of parts ?? []) {
    known.add(WORN[p.id].id);
    if (p.left <= 0) wanted.set(WORN[p.id].id, WORN[p.id]);
  }
  return { known, wanted };
}

interface Kept {
  /** When it was first asked for. */
  since: number;
  /** The to-do made for it. */
  todo?: string;
  /** Ticked off by hand: nothing more until then. */
  quiet?: number;
}
export interface UpkeepNote {
  read: number;
  worn: number;
  /** The vacuum's schedule as last seen, and since when: a time from before it was set can't have been missed. */
  plan?: { key: string; since: number };
  /** When its newest clean began, as last read. */
  began?: number;
  jobs: Record<string, Kept>;
}

/** What Today should gain and finish, and the note to keep. `done` answers whether a to-do is finished or gone. */
export function plan(note: UpkeepNote, needs: Needs, now: number, done: (todo: string) => boolean): { jobs: Record<string, Kept>; add: { id: string; text: string }[]; finish: string[] } {
  const jobs = { ...note.jobs }, add: { id: string; text: string }[] = [], finish: string[] = [];
  for (const id of needs.known) {
    const job = needs.wanted.get(id), had = jobs[id];
    if (!job) {
      if (had?.todo && !had.quiet) finish.push(had.todo);
      delete jobs[id];
      continue;
    }
    if (!had || (had.quiet && had.quiet <= now)) jobs[id] = { since: now };
    else if (had.quiet) continue;
    else if (had.todo) {
      if (done(had.todo)) jobs[id] = { ...had, quiet: now + job.again * DAY };
      continue;
    }
    // Asked for on two reads running; a worn part, read once a day, doesn't come and go.
    const { since } = jobs[id]!;
    if (now - since < (job.after ?? READ_MS) && !id.startsWith("worn-")) continue;
    const todo = `upkeep-${id}-${since.toString(36)}`;
    jobs[id] = { since, todo };
    add.push({ id: todo, text: job.text });
  }
  return { jobs, add, finish };
}

export interface UpkeepDeps {
  devices: () => Promise<readonly DeviceReading[]>;
  /** The vacuum's parts, or null when it didn't say. */
  parts: (vacuum: string) => Promise<readonly VacuumPart[] | null>;
  /** When the vacuum's newest clean began, or null when it didn't say. */
  began?: (vacuum: string) => Promise<number | null>;
  todos?: TodoStore;
}

const hourIn = (now: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "2-digit", hourCycle: "h23" }).format(now));

const slots = (list: readonly VacSchedule[]) => JSON.stringify(list.map((s) => [s.time, s.days, s.once ?? "", s.on]));

/** Whether its latest scheduled clean never began, and the note's part of that; `missed` null when there is no telling. */
async function watchPlan(note: UpkeepNote, d: DeviceReading | undefined, now: number, began: UpkeepDeps["began"]): Promise<Pick<UpkeepNote, "plan" | "began"> & { missed: boolean | null }> {
  if (!d?.schedule || !began) return { plan: note.plan, began: note.began, missed: null };
  const key = slots(d.schedule), plan = note.plan?.key === key ? note.plan : { key, since: now }, slot = lastVacSlot(d.schedule, now - LATE_MS);
  if (slot === null || slot <= plan.since) return { plan, began: note.began, missed: false };
  const ran = (at: number | null | undefined) => !!at && at >= slot - EARLY_MS;
  // It is only asked when what is known doesn't settle it already.
  const at = ran(note.began) ? note.began! : await began(d.id).catch(() => null);
  return { plan, began: at ?? note.began, missed: at === null ? null : !ran(at) };
}

/** One beat of the five-minute timer: a read when one is due, else nothing but the note. */
export async function syncUpkeep(blob: BlobBackend, now: number, deps: UpkeepDeps): Promise<"idle" | "read"> {
  const h = hourIn(now);
  if (h < FROM || h >= TO) return "idle";
  const kept = await readJson<Partial<UpkeepNote>>(blob, UPKEEP_PATH, {});
  const note: UpkeepNote = { read: Number(kept.read) || 0, worn: Number(kept.worn) || 0, plan: kept.plan, began: kept.began, jobs: kept.jobs && typeof kept.jobs === "object" ? kept.jobs : {} };
  if (now - note.read < READ_MS) return "idle";
  const devices = await deps.devices();
  const vacuum = devices.find((d) => d.kind === "vacuum" && d.online && !d.stale);
  const parts = vacuum && now - note.worn >= WORN_MS ? await deps.parts(vacuum.id).catch(() => null) : null;
  const needs = needsOf(devices, parts);
  const { missed, ...watched } = await watchPlan(note, vacuum, now, deps.began);
  if (missed !== null) needs.known.add(MISSED.id);
  if (missed) needs.wanted.set(MISSED.id, MISSED);
  const sips = await readSips(blob).then((was) => noted(was, devices, now)).catch(() => null);
  if (sips) {
    const s = signs(sips, devices, now);
    for (const id of s.known) needs.known.add(id);
    for (const id of s.wanted) needs.wanted.set(id, SIGNS[id]!);
    await writeSips(blob, sips).catch(() => undefined);
  }
  const store = deps.todos ?? new BlobTodoStore(blob), stamp = new Date(now).toISOString();
  const jobs = await store.change(now, (state) => {
    const p = plan(note, needs, now, (id) => { const t = state.todos.find((x) => x.id === id); return !t || !!t.done; });
    const fresh = p.add.filter((a) => !state.todos.some((t) => t.id === a.id)), open = (id: string) => p.finish.includes(id);
    if (!fresh.length && !state.todos.some((t) => !t.done && open(t.id))) return { state: null, out: p.jobs };
    const todos = state.todos.map((t) => (!t.done && open(t.id) ? { ...t, done: stamp, updated: stamp } : t));
    return { state: { ...state, todos: [...todos, ...fresh.map((a) => ({ ...a, at: stamp, updated: stamp, due: stamp, from: `haven:upkeep:${a.id}` }))] }, out: p.jobs };
  });
  await blob.put(UPKEEP_PATH, JSON.stringify({ read: now, worn: parts ? now : note.worn, ...watched, jobs }), { contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
  return "read";
}
