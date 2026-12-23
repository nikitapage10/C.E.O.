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
import { addTrip, aeroFlight, routesMinutes, startWatch, tomtomMinutes, tickWatches, watchText, webFlight, type Drive, type Flight, type TripDeps } from "./trip.js";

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

export function tripDeps(env: Env = process.env, now = Date.now()): TripDeps | null {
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
    flight: flightFor(env),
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

/** Skippy's trip_add tool. */
export async function addTripLive(env: Env, ask: Parameters<typeof addTrip>[1]): Promise<{ ok: boolean; text: string }> {
  const deps = tripDeps(env);
  return deps ? addTrip(deps, ask) : { ok: false, text: "Nothing was added: trips can't be set up on this copy." };
}

/** Skippy's trips_watched tool. */
export async function watchedTrips(env: Env): Promise<string> {
  const deps = tripDeps(env);
  return deps ? watchText(deps) : "Trips can't be watched on this copy.";
}

/** The timer's pass (azure/src/index.ts, skippy_upkeep). Counts only. */
export async function runTripWatch(env: Env = process.env): Promise<{ looked: number; moved: number; open: number } | "not-set-up"> {
  const deps = tripDeps(env);
  return deps ? tickWatches(deps) : "not-set-up";
}
