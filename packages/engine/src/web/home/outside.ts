import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { readHere, readSky, type Here, type SkyNow } from "../../../../../api/_haven/skyShape.ts";
import { useDeskAuth } from "../signin.ts";
import { dayLevel, DENVER, glowLevel, standAt, sunAt } from "./daylight.ts";

/**
 * The one sky of the Desk (#1386; Nikita, 2026-12-24: "let's have the weather match all across every page", "based on
 * where I am located", "and time of day for that matter"). Every page that draws weather, daylight or the hour reads it
 * here, so no two can disagree: `useOutside()` in a component, `outsideNow()` anywhere, `onOutside(f)` to be told.
 *
 * It is the town he is in, which the server works out (api/_haven/here.ts), and only the picture of the sky: what runs
 * the home, and a forecast for a trip or a place on the map, keeps that place's own weather. While this page stands in
 * a place, `sunAt` and `moonAt` with no place of their own mean that place too.
 *
 * The Haven is the one exception (Nikita, the same day: "The Haven should only reflect the current weather in Denver,
 * specifically my home"): it reads `useHomeSky()`, the same thing over his home, wherever he is.
 *
 * Asked for once for the whole Desk, signed in and in sight only, every ten minutes. The last answer is kept on the
 * device, so a page opens under the right sky. Signed out, or with nothing ever read: a clear sky over Denver.
 */

export type { Here, SkyNow };

/** How a scene draws a sky: every share 0 to 1. */
export interface SkyLook {
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  /** Thunder about: heavy dark cloud, and lightning (`flashAt`). */
  storm: boolean;
  /** Snow on the roofs and the ground. */
  lying: number;
  /** Which way things blow, in a world with north at -z (x east, z south), a unit a second. */
  drift: [number, number];
  /** How much of the sun still comes through. */
  sun: number;
  /** How much of the daylight itself heavy cloud takes away: near half in a storm. */
  gloom: number;
}

export const CLEAR: SkyLook = { cloud: 0, rain: 0, snow: 0, fog: 0, storm: false, lying: 0, drift: [0, 0], sun: 1, gloom: 0 };

export function lookOf(s: SkyNow | null): SkyLook {
  if (!s) return CLEAR;
  // The wind blows from its bearing, toward the other side.
  const a = s.windFrom === null ? 0 : (s.windFrom * Math.PI) / 180, v = s.windFrom === null ? 0 : Math.min(s.wind, 45) * 0.09;
  const cloud = s.storm ? Math.max(s.cloud, 0.95) : s.cloud;
  return {
    cloud,
    rain: s.rain,
    snow: s.snow,
    fog: s.fog,
    storm: s.storm,
    // Snow coming down settles even before anyone has measured it.
    lying: Math.max(s.lying ?? 0, s.snow * 0.35),
    drift: [-Math.sin(a) * v, Math.cos(a) * v],
    // High thin or broken cloud lets most of it by; a full cover leaves daylight without a sun.
    sun: 1 - 0.92 * Math.max(cloud ** 2.2, s.fog),
    gloom: s.storm ? 0.48 : 0.28 * s.rain * cloud,
  };
}

/**
 * Lightning: a soft flash every ten to thirty seconds while thunder is about, up and gone in half a second, never a
 * strobe. 0 to 1 at a moment (s). Fed the clock (`Date.now() / 1000`), every page flashes together.
 */
export function flashAt(t: number): number {
  const slot = Math.floor(t / 20), at = slot * 20 + 3 + 14 * (Math.abs(Math.sin(slot * 91.7)) % 1);
  const d = t - at;
  return d < 0 || d > 0.6 ? 0 : d < 0.06 ? d / 0.06 : (1 - (d - 0.06) / 0.54) ** 2;
}

type Rgb = [number, number, number];
const mix3 = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/** The sky's own colours now (0 to 255), for a page that paints one: overhead, at the horizon, and its cloud. */
export function skyTones({ look, day, glow }: Pick<Outside, "look" | "day" | "glow">): { top: Rgb; horizon: Rgb; cloud: Rgb } {
  const grey = mix3([17, 19, 27], [146, 154, 166], day), over = look.cloud ** 2, dim = 1 - look.gloom;
  const top = mix3(mix3([9, 13, 32], [52, 104, 176], day), grey, over * 0.9), warm = glow * (1 - 0.8 * look.cloud);
  const horizon = mix3(mix3(mix3([30, 36, 62], [176, 208, 230], day), grey, over * 0.8), [240, 146, 88], warm * 0.8);
  const k = (c: Rgb): Rgb => c.map((x) => Math.round(x * dim)) as Rgb;
  return { top: k(top), horizon: k(horizon), cloud: k(mix3(mix3(mix3([30, 33, 46], [236, 240, 244], day), grey, over), [226, 138, 104], warm * 0.45)) };
}

export type SkyKind = "clear" | "cloud" | "fog" | "rain" | "snow" | "storm";
/** The sky in a word, and how much of it there is (0 to 1). */
export function kindOf(l: SkyLook): { kind: SkyKind; much: number } {
  if (l.storm) return { kind: "storm", much: Math.max(0.5, l.rain, l.snow) };
  if (l.snow > 0.02 && l.snow >= l.rain) return { kind: "snow", much: l.snow };
  if (l.rain > 0.02) return { kind: "rain", much: l.rain };
  if (l.fog > 0.3) return { kind: "fog", much: l.fog };
  return l.cloud > 0.6 ? { kind: "cloud", much: l.cloud } : { kind: "clear", much: 1 - l.cloud };
}

export interface Outside {
  /** False until anything has been read, on this device ever. */
  known: boolean;
  here: Here | null;
  /** Changes when he has gone somewhere else: a `key` for a scene that is lit once, as it is built. */
  place: string;
  /** The reading itself: words, temperature, wind. Null when there is none fresh enough to call now. */
  sky: SkyNow | null;
  look: SkyLook;
  kind: SkyKind;
  much: number;
  /** The sun's height there (radians), and what it makes of the light: `day` 0 night to 1 day, `glow` how warm. */
  alt: number;
  day: number;
  glow: number;
  /** The local hour there, 0 to 24, with fractions. */
  hour: number;
}

/** The hour of the day in a time zone, 0 to 24, with fractions. */
export function hourIn(zone: string | undefined, when: Date): number {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(when), n = (t: string) => Number(p.find((x) => x.type === t)?.value ?? 0);
  return n("hour") + n("minute") / 60;
}

/**
 * The hour of an ordinary day the sun stands like this at: sunrise is always 7, sunset 17, full day from 9 to 15 and
 * night from 19 to 5. For a scene painted by the clock, so its dusk is the real one in June and in December.
 */
export function sunHour(when = new Date()): number {
  const deg = (sunAt(when).alt * 180) / Math.PI, up = sunAt(new Date(when.getTime() + 60_000)).alt * (180 / Math.PI) >= deg;
  const morning = deg <= -10 ? 4 : deg < 0 ? 5.2 + ((deg + 10) / 10) * 1.8 : deg < 14 ? 7 + (deg / 14) * 2.2 : 9.3;
  return up ? morning : 24 - morning;
}

const KEPT = "ceo.outside";
export const EVERY_MS = 10 * 60_000;
/** A reading older than this isn't "now". */
const STALE_MS = 3 * 60 * 60_000;
/** A device says where it is this often at most. */
const TELL_MS = 30 * 60_000;

interface Read {
  here: Here | null;
  sky: SkyNow | null;
  /** The reading over his home. */
  homeSky: SkyNow | null;
}
const NOTHING: Read = { here: null, sky: null, homeSky: null };

function kept(): Read {
  try {
    const v = JSON.parse(localStorage.getItem(KEPT) ?? "null") as { here?: unknown; sky?: unknown; homeSky?: unknown } | null;
    return { here: readHere(v?.here), sky: readSky(v?.sky), homeSky: readSky(v?.homeSky) };
  } catch {
    return NOTHING;
  }
}
function keep(v: Read | null) {
  try {
    if (v?.here) localStorage.setItem(KEPT, JSON.stringify(v));
    else localStorage.removeItem(KEPT);
  } catch {
    /* a browser that keeps nothing opens under a clear sky */
  }
}

/** `at` moves on every minute, so the light and the hour do too. */
const useStore = create<Read & { at: number }>(() => {
  const was = kept();
  if (was.here) standAt(was.here.lat, was.here.lon);
  return { ...was, at: Date.now() };
});

function view({ here, sky: last, at }: Pick<Read, "here" | "sky"> & { at: number }): Outside {
  const sky = last && at - last.at < STALE_MS ? last : null, look = lookOf(sky), when = new Date(at), { alt } = sunAt(when, here?.lat, here?.lon);
  return { known: here !== null, here, place: here ? `${Math.round(here.lat)},${Math.round(here.lon)}` : "", sky, look, ...kindOf(look), alt, day: dayLevel(alt), glow: glowLevel(alt), hour: hourIn(here?.zone, when) };
}
/** His home's town and clock, whether or not anything has been read. */
export const HOME: Here = { ...DENVER, zone: "America/Denver", by: "home" };
/** The same reading over his home. */
export const homeView = (s: Read & { at: number }): Outside => ({ ...view({ here: HOME, sky: s.homeSky, at: s.at }), known: s.here !== null });
export const outsideNow = (): Outside => view({ ...useStore.getState(), at: Date.now() });

/* ── asking ── */

/** The devices that go where he goes. The desktop at home never says where he is. */
export type Roams = "pocket" | "laptop" | null;
export function roams(platform: string, ua: string, touch: number): Roams {
  if (/iPhone|iPad|iPod|Android/i.test(`${platform} ${ua}`) || (/^mac/i.test(platform) && touch > 1)) return "pocket";
  return /^mac/i.test(platform) ? "laptop" : null;
}
const mine = (): Roams => roams(navigator.platform || "", navigator.userAgent, navigator.maxTouchPoints || 0);
const tenth = (n: number) => Math.round(n * 10) / 10;

async function ask(tell?: { lat?: number; lon?: number; zone?: string }): Promise<void> {
  try {
    const res = await fetch("/api/haven/sky", {
      credentials: "same-origin", cache: "no-store",
      ...(tell ? { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json" }, body: JSON.stringify(tell) } : { headers: { Accept: "application/json" } }),
    });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return;
    const got = (await res.json()) as { sky?: unknown; here?: unknown; homeSky?: unknown }, here = readHere(got.here), had = useStore.getState();
    if (!here) return;
    // A failed reading keeps the last one, but only over the same place.
    const sky = readSky(got.sky) ?? (had.here && had.here.lat === here.lat && had.here.lon === here.lon ? had.sky : null);
    // Said on its own only while he is away: at home it is the one sky.
    const homeSky = here.by === "home" ? sky : (readSky(got.homeSky) ?? had.homeSky);
    standAt(here.lat, here.lon);
    keep({ here, sky, homeSky });
    useStore.setState({ here, sky, homeSky, at: Date.now() });
  } catch {
    // No answer: the sky it has stays until it is too old to call now.
  }
}

/** Tells the Desk where this device is, to the nearest town, from a position the browser has already given. */
let toldAt = 0;
export function hereIs(at: { lat: number; lon: number }): void {
  if (!mine() || useDeskAuth.getState().auth.status !== "in" || Date.now() - toldAt < TELL_MS) return;
  toldAt = Date.now();
  void ask({ lat: tenth(at.lat), lon: tenth(at.lon) });
}

/** Whether this is a device that goes where he goes. */
export const roamsHere = (): boolean => typeof navigator !== "undefined" && mine() !== null;

const position = () =>
  new Promise<GeolocationPosition | null>((done) => navigator.geolocation.getCurrentPosition(done, () => done(null), { maximumAge: TELL_MS, timeout: 10_000 }));
/** Only where he has already said yes: this never makes the browser ask him anything. */
async function mayLook(): Promise<boolean> {
  try {
    return !!navigator.geolocation && (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}

/** His own tap: the browser may ask him once. False when it says no. */
export async function askHere(): Promise<boolean> {
  if (!navigator.geolocation) return false;
  const p = await position();
  if (!p) return false;
  toldAt = Date.now();
  await ask({ lat: tenth(p.coords.latitude), lon: tenth(p.coords.longitude) });
  return true;
}

let askedAt = 0, clockAt = 0;
async function look(): Promise<void> {
  if (document.visibilityState !== "visible" || useDeskAuth.getState().auth.status !== "in") return;
  const now = Date.now(), who = mine();
  if (now - askedAt >= EVERY_MS - 1000) {
    askedAt = now;
    // A phone keeps the clock of wherever it is, which says roughly where that is without asking him.
    const zone = who === "pocket" && now - clockAt >= TELL_MS ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;
    if (zone) clockAt = now;
    void ask(zone ? { zone } : undefined);
  }
  if (who && now - toldAt >= TELL_MS && (await mayLook())) {
    const p = await position();
    if (p) hereIs({ lat: p.coords.latitude, lon: p.coords.longitude });
  }
}

let watchers = 0, stop: (() => void) | null = null;
function watch(): () => void {
  if (!watchers++) {
    const minute = () => {
      useStore.setState({ at: Date.now() });
      void look();
    };
    const timer = window.setInterval(minute, 60_000);
    document.addEventListener("visibilitychange", minute);
    const auth = useDeskAuth.subscribe((s, was) => {
      if (s.auth.status === was.auth.status) return;
      if (s.auth.status === "in") void look();
      // Signed out: this device no longer knows where he is.
      else if (s.auth.status === "out") {
        askedAt = clockAt = toldAt = 0;
        keep(null);
        standAt();
        useStore.setState({ ...NOTHING, at: Date.now() });
      }
    });
    void look();
    stop = () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", minute);
      auth();
    };
  }
  let done = false;
  return () => {
    if (done) return;
    done = true;
    if (!--watchers) stop?.();
  };
}

/** Told whenever the sky, the place or the minute changes. Returns the way to stop. */
export function onOutside(f: (o: Outside) => void): () => void {
  const off = useStore.subscribe((s) => f(view(s))), rest = watch();
  return () => {
    off();
    rest();
  };
}

/** The sky and the hour where he is. `on: false` reads what is known without asking for more. */
export function useOutside(on = true): Outside {
  const s = useStore();
  useEffect(() => (on ? watch() : undefined), [on]);
  return useMemo(() => view(s), [s]);
}

/** The sky and the hour over his home, wherever he is: for the Haven's pages only. */
export function useHomeSky(on = true): Outside {
  const s = useStore();
  useEffect(() => (on ? watch() : undefined), [on]);
  return useMemo(() => homeView(s), [s]);
}
