/**
 * The trip tools wired to the live settings (./trip.ts): the keys from the Function App's settings, his calendar, and
 * the Desk's pings for the line to his phone.
 *
 *   TOMTOM_API_KEY      TomTom's Routing API (traffic; free, no card). Tried first.
 *   GOOGLE_ROUTES_KEY   Google's Routes API (traffic). Optional: without it the drive is the usual time off the web.
 *   FLIGHTAWARE_KEY     FlightAware's AeroAPI. Optional: without it the flight is read off the web.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob } from "../../_blob.js";
import { claudeKey } from "../../_world/claude.js";
import { driveTime } from "./driveTime.js";
import { geminiKey, geminiWorld } from "../gemini.js";
import { geminiAnswer, webAnswer } from "./dig.js";
import { errandNews, errandView, runErrands, sendAsk, sendErrand, type ErrandView } from "./errand.js";
import { addTrip, aeroFlight, flightIdent, flightIn, readWatches, routesMinutes, startWatch, tomtomMinutes, tickWatches, watchText, webFlight, FLIGHT, FLIGHT_WAIT_MS, type Drive, type Flight, type TripDeps } from "./trip.js";

type Env = Record<string, string | undefined>;

/** The drive: live traffic when the key is there, else the usual time off the web. */
export const driveFor = (env: Env = process.env) => async (from: string, to: string, depart?: number): Promise<Drive | null> => {
  const tomtom = env.TOMTOM_API_KEY?.trim() ?? "";
  if (tomtom) {
    const minutes = await tomtomMinutes(tomtom, (url, init) => fetch(url, init), from, to, depart);
    if (minutes !== null) return { minutes, live: true };
  }
  const key = env.GOOGLE_ROUTES_KEY?.trim() ?? "";
  if (key) {
    const minutes = await routesMinutes(key, (url, init) => fetch(url, init), from, to, depart);
    if (minutes !== null) return { minutes, live: true };
  }
  const claude = claudeKey(env);
  const usual = claude ? await driveTime(claude)(from, to) : null;
  return usual === null ? null : { minutes: usual, live: false };
};

export const flightFor = (env: Env = process.env) => async (ident: string, near: number): Promise<Flight | null> => {
  const key = env.FLIGHTAWARE_KEY?.trim() ?? "";
  if (key) {
    const got = await aeroFlight(key, (url, init) => fetch(url, init), ident, near);
    if (got) return got;
  }
  const claude = claudeKey(env);
  return claude ? webFlight(claude, ident, near) : null;
};

/** The same flight asked of Google's search through Gemini: a second pair of eyes, let out only as a status and times. */
async function geminiFlight(env: Env, ident: string, near: number): Promise<Flight | null> {
  const ask = geminiWorld(geminiKey(env), fetch, "skippy.flight");
  if (!ask) return null;
  const got = await ask(
    `Flight ${ident}, arriving around ${new Date(near).toISOString().slice(0, 16)}Z: its status and gate arrival time for that day. Answer with ONLY this JSON and nothing else, times in UTC: {"found":true|false,"state":"scheduled|delayed|in-air|landed|cancelled|diverted","arrivesUtc":"YYYY-MM-DDTHH:MMZ","scheduledUtc":"YYYY-MM-DDTHH:MMZ or empty"}. A flight not yet departed: its timetable arrival, state scheduled. Not found: found false. Never guess.`,
    "deep",
    Date.now(),
  ).catch(() => null);
  const json = got?.text.match(/\{[^{}]*\}/)?.[0];
  return json ? flightIn(json, near) : null;
}

/**
 * The background's lookup (./errand.ts): every source in turn, with minutes to spend. FlightAware when its key is
 * there, then the web read deeply, then Google's search through Gemini.
 */
export const deepFlightFor = (env: Env = process.env) => async (ident: string, near: number, tries = 0): Promise<Flight | null> => {
  const key = env.FLIGHTAWARE_KEY?.trim() ?? "";
  if (key) {
    const got = await aeroFlight(key, (url, init) => fetch(url, init), ident, near);
    if (got) return got;
  }
  const claude = claudeKey(env);
  const web = claude ? await webFlight(claude, ident, near, undefined, { tries }) : null;
  return web ?? geminiFlight(env, ident, near);
};

/** One line to every phone that turned the Desk's pings on. Quietly nothing when pings aren't set up. */
async function ping(body: string): Promise<void> {
  try {
    const [{ webPushSend, deliver }, { pickAuthStore }, { liveSubs }] = await Promise.all([import("../../desk-pings.js"), import("../../_desk/store.js"), import("../../_desk/pings.js")]);
    const store = pickAuthStore();
    if (!store || !process.env.DESK_VAPID_PUBLIC_KEY || !process.env.DESK_VAPID_PRIVATE_KEY) return;
    const subs = liveSubs((await store.pings()).subs, await store.passkeys());
    if (subs.length) await deliver(store, subs, { title: "Skippy", body, url: "/listen" }, webPushSend);
  } catch {
    // A ping that can't go is not worth failing the watch for: the calendar has moved either way.
  }
}

export function tripDeps(env: Env = process.env, now = Date.now(), deep = false): TripDeps | null {
  const blob = pickBlob(env);
  if (!blob) return null;
  const cal = async () => {
    const live = await import("../../_haven/google/live.js");
    const calendar = await import("../../_haven/google/calendar.js");
    return { deps: live.calendarDeps(env), calendar };
  };
  return {
    blob,
    now,
    drive: driveFor(env),
    flight: deep ? deepFlightFor(env) : flightFor(env),
    zone: async () => {
      const c = await cal();
      return c.calendar.zoneOf(c.deps);
    },
    move: async (title, was, start, travel) => {
      const c = await cal();
      return (await c.calendar.moveEvent(c.deps, title, was, start, travel)).ok;
    },
    ping,
    add: async (ev) => {
      const c = await cal();
      return c.calendar.addText(c.deps, ev);
    },
  };
}

/** Skippy's trip_watch tool. */
export async function watchTrip(env: Env, ask: Parameters<typeof startWatch>[1]): Promise<{ ok: boolean; text: string }> {
  const deps = tripDeps(env);
  return deps ? startWatch(deps, ask) : { ok: false, text: "Trips can't be watched on this copy." };
}

/** What Skippy is told when a lookup goes on in the background: one waiting line, the rest of the ask carried on. */
export const DIGGING = (flight: string, trip: boolean) =>
  `Flight ${flight}'s time did not come up on the first pass, so it is being dug out in the background right now, with every source, until it is found. ` +
  `${trip ? "The moment it is found the trip goes on his calendar by itself with the drive blocked and the leave time watched, his phone is pinged, and the page shows it. NOTHING is on his calendar for it yet: do not say it was added. " : "The moment it is found his phone is pinged and the page shows it. "}` +
  "Tell him in ONE short line, in your own way, that you are digging it out of your mainframe and it will be with him in a couple of minutes. It is something you are doing, so never say you can't or couldn't, and do NOT ask him for the time. Then carry on with everything else he asked for in this turn.";

/** Skippy's trip_add tool. With `findTime` the landing time is the flight's own: found now, or dug out in the background. */
export async function addTripLive(env: Env, ask: Parameters<typeof addTrip>[1] & { findTime?: boolean }, send = true): Promise<{ ok: boolean; text: string }> {
  const deps = tripDeps(env);
  if (!deps) return { ok: false, text: "Nothing was added: trips can't be set up on this copy." };
  const ident = ask.flight ? flightIdent(ask.flight) : "";
  if (!ask.findTime || !ident) return addTrip(deps, ask);
  if (!FLIGHT.test(ident)) return { ok: false, text: "Nothing was added: the flight should be its number, like UA1234. Ask him for it." };
  const z = await deps.zone();
  if (!z) return { ok: false, text: "Nothing was added: his calendar can't be read just now. He connects it on the plain page /connect." };
  // No time was said: the day he named, at noon, is where the flight is looked for.
  const near = z.abs(`${ask.start.slice(0, 10)}T12:00`);
  if (Number.isNaN(near)) return { ok: false, text: "Nothing was added: start must be the day he named, like 2026-12-31T12:00." };
  const quick = await Promise.race([deps.flight(ident, near), new Promise<null>((r) => setTimeout(() => r(null), FLIGHT_WAIT_MS))]);
  if (quick?.state === "cancelled") return { ok: false, text: `Nothing was added: flight ${ident} shows as CANCELLED. Tell him that first.` };
  if (quick && quick.arrives > deps.now) return addTrip({ ...deps, flight: async () => quick }, { ...ask, start: z.local(quick.arrives) });
  if (quick) return { ok: false, text: `Nothing was added: flight ${ident} already ${quick.state === "landed" ? "landed" : "came in"} at ${z.local(quick.arrives).slice(11)}. Tell him that.` };
  if (!send) return { ok: true, text: `Dry run: ${DIGGING(ident, true)}` };
  const id = await sendErrand(deps.blob, deps.now, { kind: "trip", flight: ident, near, trip: { title: ask.title, from: ask.from, to: ask.to, ...(ask.minutes && { minutes: ask.minutes }), ...(ask.who && { who: ask.who }) } });
  if (!id) return { ok: false, text: "Nothing was added: the flight number didn't read as one. Ask him for it." };
  kick(env);
  return { ok: true, text: DIGGING(ident, true) };
}

/** A status ask the quick lookup couldn't answer, kept to be dug out. */
export async function digFlight(env: Env, flight: string, near: number): Promise<string | null> {
  const deps = tripDeps(env);
  const ident = flightIdent(flight);
  if (!deps || !FLIGHT.test(ident)) return null;
  const id = await sendErrand(deps.blob, deps.now, { kind: "flight", flight: ident, near });
  if (!id) return null;
  kick(env);
  return DIGGING(ident, false);
}

/** What Skippy is told when a plain question goes to be dug out. */
export const DIGGING_ASK =
  "It is being dug out in the background right now, with minutes to spend and every source. The moment it is found his phone is pinged, the page shows it and says it. " +
  "Tell him in ONE short line, in your own way, that you are digging it out of your mainframe and it will be with him in a few minutes. It is something you are doing, so never say you can't or couldn't find it, and never tell him to look it up himself.";

/** Skippy's dig_out tool: a question his own lookups didn't answer in time, kept to be found. */
export async function digAsk(env: Env, question: string, what: string): Promise<{ ok: boolean; text: string }> {
  const blob = pickBlob(env);
  if (!blob) return { ok: false, text: "Nothing can be dug out on this copy. Say you don't know, plainly." };
  const id = await sendAsk(blob, Date.now(), question, what);
  if (!id) return { ok: false, text: "That wasn't taken: the question was too short to search for, or today's allowance of background lookups is used. Say plainly that you don't have it." };
  kick(env);
  return { ok: true, text: DIGGING_ASK };
}

/** Starts the first look at once, without the reply waiting on it; the timer is the one that is sure to run. */
function kick(env: Env): void {
  void runErrandsLive(env).catch(() => undefined);
}

/** The timer's pass over what is being dug out (azure/src/index.ts, skippy_errands). Counts only. */
export async function runErrandsLive(env: Env = process.env): Promise<{ looked: number; back: number; out: number } | "not-set-up"> {
  const blob = pickBlob(env);
  if (!blob) return "not-set-up";
  const clockOf = (local: string) => {
    const [h, m] = local.slice(11).split(":").map(Number) as [number, number];
    return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
  };
  return runErrands({
    blob,
    now: () => Date.now(),
    flight: deepFlightFor(env),
    answer: async (question, tries) => {
      const claude = claudeKey(env);
      const web = claude ? await webAnswer(claude, question, tries, new Date().toISOString().slice(0, 10)) : null;
      return web ?? geminiAnswer(geminiKey(env), question);
    },
    clock: async (at) => {
      const z = await tripDeps(env)?.zone();
      return z ? clockOf(z.local(at)) : null;
    },
    ping,
    addTrip: async (trip, ident, flight) => {
      const deps = tripDeps(env);
      const z = await deps?.zone();
      if (!deps || !z) return { ok: false, text: "" };
      const got = await addTrip({ ...deps, flight: async () => flight }, { ...trip, flight: ident, start: z.local(Math.max(flight.arrives, deps.now + 60_000)) });
      if (!got.ok) return got;
      const w = (await readWatches(deps.blob)).find((x) => x.title.toLowerCase() === trip.title.trim().toLowerCase());
      return { ...got, ...(w && w.travel > 0 && { leave: clockOf(z.local(w.startAt - w.travel * 60_000)) }) };
    },
  });
}

/** What the Listen page shows of it (api/_skippy/roomroute.ts GET). */
export async function errandsShown(env: Env = process.env): Promise<ErrandView[]> {
  const blob = pickBlob(env);
  return blob ? errandView(blob, Date.now()) : [];
}

/** What Skippy is told of it on his next turn (api/skippy.ts). */
export async function errandsTold(env: Env = process.env): Promise<string> {
  const blob = pickBlob(env);
  return blob ? errandNews(blob, Date.now()) : "";
}

/** Skippy's trips_watched tool. */
export async function watchedTrips(env: Env): Promise<string> {
  const deps = tripDeps(env);
  return deps ? watchText(deps) : "Trips can't be watched on this copy.";
}

/** The timer's pass (azure/src/index.ts, skippy_upkeep). Counts only. */
export async function runTripWatch(env: Env = process.env): Promise<{ looked: number; moved: number; open: number } | "not-set-up"> {
  // Nobody waits on the timer, so its flight lookups get the long allowance and every source.
  const deps = tripDeps(env, Date.now(), true);
  return deps ? tickWatches(deps) : "not-set-up";
}
