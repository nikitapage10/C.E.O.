/**
 * Something Skippy is still digging out after he has answered (Nikita, 2026-12-23: "he passes it along... look it up,
 * and then pass it back over to him", "it still shows us it's pending", "there's almost no reason that it should come
 * back empty-handed").
 *
 * A spoken ask has to answer inside the site's 45 seconds, and the quick flight lookup often finds nothing in that
 * time. So the ask is kept here, Skippy says he is on it, and the Function App's timer (azure/src/index.ts,
 * skippy_errands, every 30 seconds) looks again with minutes to spend and every source it has, again and again, further
 * apart each time. When it is found the trip goes on his calendar (when that was the ask), his phone is pinged, the
 * Listen page shows it, and Skippy knows on his next turn. It gives up only when the day it was about is over, and
 * then says where the answer can be seen.
 *
 * Only a flight number, a status word and times are kept beside what he asked to have added. Nothing here is logged.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import type { BlobBackend } from "../../_blob.js";
import { readJson, updateJson } from "../../_haven/json.js";
import { FLIGHT, flightIdent, type Flight } from "./trip.js";

export const ERRAND_PATH = "skippy/errands.json";
export const ERRAND_MAX = 20;
/** Minutes between looks, by how many have come back empty: close together first, then hourly. */
export const AGAIN_MIN = [0, 1, 2, 4, 8, 15, 30, 60] as const;
/** While one is being looked up, no second pass takes it; past this the pass is taken as lost. */
export const BUSY_MS = 4 * 60_000;
/** The page calls it late past this. */
export const LATE_MS = 3 * 60_000;
/** A finished one stays on the page this long. */
export const SHOWN_MS = 30 * 60_000;
/** Past the day it was about by this much, it is over: the flight has long landed. */
export const OVER_MS = 30 * 3_600_000;

export interface Errand {
  id: string;
  /** flight: he asked for its status. trip: he asked for it on his calendar and the landing time wasn't known. */
  kind: "flight" | "trip";
  flight: string;
  /** Around when it lands (epoch ms): the day he named, at noon, when no time was said. */
  near: number;
  trip?: { title: string; from: string; to: string; minutes?: number; who?: string };
  at: number;
  state: "out" | "back" | "empty";
  tries: number;
  nextAt: number;
  busyUntil?: number;
  /** What came back, in words for his phone and the page. */
  line?: string;
  /** The same for Skippy's next turn, with what was done about it. */
  told?: string;
  doneAt?: number;
  /** Skippy has been told on a turn. */
  said?: boolean;
}

const isErrand = (e: unknown): e is Errand => {
  const o = (e ?? {}) as Record<string, unknown>;
  return typeof o.id === "string" && (o.kind === "flight" || o.kind === "trip") && typeof o.flight === "string" && typeof o.near === "number" && typeof o.at === "number" && (o.state === "out" || o.state === "back" || o.state === "empty") && typeof o.tries === "number" && typeof o.nextAt === "number";
};
const listOf = (cur: unknown): Errand[] => (Array.isArray(cur) ? cur.filter(isErrand) : []);
export const readErrands = async (blob: BlobBackend): Promise<Errand[]> => listOf(await readJson<unknown>(blob, ERRAND_PATH, []));

/** Kept to be dug out. The same flight asked twice is one errand; a trip takes the place of a plain status ask. */
export async function sendErrand(blob: BlobBackend, now: number, ask: Pick<Errand, "kind" | "flight" | "near" | "trip">): Promise<string | null> {
  const flight = flightIdent(ask.flight);
  if (!FLIGHT.test(flight) || !Number.isFinite(ask.near)) return null;
  return updateJson<unknown, string>(blob, ERRAND_PATH, [], (cur) => {
    const list = listOf(cur);
    const open = list.find((e) => e.state === "out" && e.flight === flight);
    if (open && (open.kind === "trip" || ask.kind === "flight")) return { next: list, result: open.id };
    const id = `e${now.toString(36)}`;
    const next: Errand = { id, kind: ask.kind, flight, near: ask.near, ...(ask.kind === "trip" && ask.trip && { trip: ask.trip }), at: now, state: "out", tries: 0, nextAt: now };
    return { next: [...list.filter((e) => e !== open), next].slice(-ERRAND_MAX), result: id };
  });
}

export interface ErrandDeps {
  blob: BlobBackend;
  now: () => number;
  /** Every source there is, with minutes to spend; `tries` is how many passes came back empty before this one. */
  flight: (ident: string, near: number, tries: number) => Promise<Flight | null>;
  /** The trip put on his calendar with that flight; the leave time in the words when a drive was found. */
  addTrip: (trip: NonNullable<Errand["trip"]>, ident: string, flight: Flight) => Promise<{ ok: boolean; text: string; leave?: string }>;
  /** A moment in his calendar's words, like "6:42 PM"; null when the calendar's clock can't be read. */
  clock: (at: number) => Promise<string | null>;
  ping: (body: string) => Promise<void>;
}

const patchOne = (blob: BlobBackend, id: string, change: (e: Errand) => Errand) =>
  updateJson<unknown, void>(blob, ERRAND_PATH, [], (cur) => ({ next: listOf(cur).map((e) => (e.id === id ? change(e) : e)), result: undefined }));

/** Where the answer can be seen when it truly wasn't found: a plain search he opens himself. */
export const whereToLook = (flight: string) => `https://www.google.com/search?q=${encodeURIComponent(`${flight} flight status`)}`;

/** One pass of the timer: every errand that is due is looked for again. Counts only. */
export async function runErrands(deps: ErrandDeps): Promise<{ looked: number; back: number; out: number }> {
  const start = deps.now();
  const all = await readErrands(deps.blob);
  const due = all.filter((e) => e.state === "out" && e.nextAt <= start && (e.busyUntil ?? 0) <= start).slice(0, 2);
  let back = 0;
  for (const e of due) {
    // Taken: a second pass that starts while this one is still looking leaves it alone.
    const mine = await updateJson<unknown, boolean>(deps.blob, ERRAND_PATH, [], (cur) => {
      const list = listOf(cur);
      const now = list.find((x) => x.id === e.id);
      if (!now || now.state !== "out" || (now.busyUntil ?? 0) > start) return { next: list, result: false };
      return { next: list.map((x) => (x.id === e.id ? { ...x, busyUntil: start + BUSY_MS } : x)), result: true };
    });
    if (!mine) continue;
    const found = await deps.flight(e.flight, e.near, e.tries).catch(() => null);
    const now = deps.now();
    if (!found) {
      const tries = e.tries + 1;
      if (now > e.near + OVER_MS) {
        const line = `I couldn't find a landing time for flight ${e.flight} anywhere. Tell me the time and I'll set it up.`;
        await patchOne(deps.blob, e.id, (x) => ({ ...x, state: "empty", tries, busyUntil: 0, doneAt: now, line, told: `The landing time of flight ${e.flight} was looked for many times and never found. Say so plainly, ask him for the time, and give him this link to see it himself: ${whereToLook(e.flight)}` }));
        await deps.ping(line);
        continue;
      }
      const wait = AGAIN_MIN[Math.min(tries, AGAIN_MIN.length - 1)] ?? 60;
      await patchOne(deps.blob, e.id, (x) => ({ ...x, tries, busyUntil: 0, nextAt: now + wait * 60_000 }));
      continue;
    }
    back++;
    const due_ = (await deps.clock(found.arrives).catch(() => null)) ?? `${new Date(found.arrives).toISOString().slice(11, 16)} UTC`;
    const status = found.state === "cancelled" ? `Flight ${e.flight} shows as cancelled.` : found.state === "landed" ? `Flight ${e.flight} landed at ${due_}.` : `Flight ${e.flight} is ${found.state === "in-air" ? "in the air" : found.state}, due ${due_}.`;
    let line = `Found it. ${status}`;
    let told = `${status} (Found in the background after he asked.)`;
    if (e.kind === "trip" && e.trip && found.state !== "cancelled") {
      const added = await deps.addTrip(e.trip, e.flight, found).catch(() => ({ ok: false, text: "" }) as { ok: boolean; text: string; leave?: string });
      line = added.ok ? `${line} It's on your calendar${added.leave ? `: leave at ${added.leave}` : ""}.` : `${line} I couldn't put it on your calendar, so ask me again.`;
      told = added.ok ? `${told} The trip is now on his calendar and watched: ${added.text}` : `${told} Adding the trip to his calendar FAILED, so nothing was added: add it now with trip_add and this time.`;
    }
    await patchOne(deps.blob, e.id, (x) => ({ ...x, state: "back", busyUntil: 0, doneAt: now, line, told }));
    await deps.ping(line);
  }
  const left = (await readErrands(deps.blob)).filter((e) => e.state === "out").length;
  return { looked: due.length, back, out: left };
}

export interface ErrandView {
  id: string;
  state: "out" | "late" | "back" | "empty";
  /** What is being dug out, in a few words. */
  what: string;
  since: number;
  line?: string;
  link?: string;
}

/** What the page shows: the ones still out, and the ones that came back in the last half hour. */
export async function errandView(blob: BlobBackend, now: number): Promise<ErrandView[]> {
  return (await readErrands(blob))
    .filter((e) => e.state === "out" || now - (e.doneAt ?? 0) < SHOWN_MS)
    .map((e) => ({
      id: e.id,
      state: e.state === "out" ? (now - e.at > LATE_MS ? "late" : "out") : e.state,
      what: `flight ${e.flight}`,
      since: e.at,
      ...(e.line && { line: e.line }),
      ...(e.state === "empty" && { link: whereToLook(e.flight) }),
    }));
}

/** For Skippy's next turn: what came back since he last heard, and what is still out. Each one is told once. */
export async function errandNews(blob: BlobBackend, now: number): Promise<string> {
  const all = await readErrands(blob);
  const fresh = all.filter((e) => e.state !== "out" && !e.said && e.told && now - (e.doneAt ?? 0) < 12 * 3_600_000);
  const out = all.filter((e) => e.state === "out");
  if (!fresh.length && !out.length) return "";
  if (fresh.length) {
    const ids = new Set(fresh.map((e) => e.id));
    await updateJson<unknown, void>(blob, ERRAND_PATH, [], (cur) => ({ next: listOf(cur).map((e) => (ids.has(e.id) ? { ...e, said: true } : e)), result: undefined }));
  }
  return [
    "",
    "## What you were digging out in the background",
    ...fresh.map((e) => `- BACK: ${e.told} His phone was pinged with it. Bring it up first if he hasn't heard it from you yet.`),
    ...out.map((e) => `- STILL OUT: the landing time of flight ${e.flight}${e.kind === "trip" ? " (the trip goes on his calendar by itself the moment it is found)" : ""}. Looked for ${e.tries} time${e.tries === 1 ? "" : "s"} so far and it keeps being looked for. If he asks, say it is still being dug out; if he gives you the time himself, use it.`),
  ].join("\n");
}
