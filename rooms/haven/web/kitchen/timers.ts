import { useSyncExternalStore } from "react";

/** The kitchen's timers. They run on whichever page is open, survive a reload, and ring through the speaker. */

export interface Timer {
  id: number;
  what: string;
  /** When it's up, and how long it was, in milliseconds. */
  end: number;
  len: number;
  rung: boolean;
  /** The minutes it was started with, which is how a step knows its own timer is running. */
  min?: number;
  /** Stopped a moment ago: it can still be brought back. */
  off?: boolean;
}

const KEY = "haven-kitchen-timers";
const read = (): Timer[] => {
  try {
    const got: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(got) ? got.filter((t): t is Timer => typeof t?.id === "number" && typeof t.what === "string" && typeof t.end === "number" && typeof t.len === "number" && !t.off && Date.now() - t.end < 3_600_000).slice(0, 8) : [];
  } catch {
    return [];
  }
};

let list: Timer[] | null = null;
let clock: number | undefined;
let audio: AudioContext | null = null;
const heard = new Set<() => void>();
const now = () => (list ??= read());

function set(next: Timer[]): void {
  list = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Private browsing: they still run, they just don't survive a reload.
  }
  for (const f of heard) f();
  if (next.length && clock === undefined) clock = window.setInterval(tick, 500);
  if (!next.length && clock !== undefined) {
    window.clearInterval(clock);
    clock = undefined;
  }
}

/** A timer that's up rings again every few seconds until he stops it, for this long. He may be at the sink. */
const RING_FOR = 150_000;
const RING_EVERY = 3_000;
const upSince = new Map<number, number>();
let lastRing = 0;

function tick(): void {
  const at = Date.now();
  for (const t of running()) if (t.end <= at && !upSince.has(t.id)) upSince.set(t.id, at);
  if (at - lastRing >= RING_EVERY && running().some((t) => t.end <= at && at - (upSince.get(t.id) ?? at) < RING_FOR)) {
    lastRing = at;
    ring();
  }
  // A new list each half second is what redraws the countdown.
  set(now().map((t) => (!t.rung && !t.off && t.end <= Date.now() ? { ...t, rung: true } : t)));
}

/** The browser only gives sound to a touch. After a reload the next touch anywhere gives it back to a running timer. */
function sound(): void {
  try {
    audio ??= new AudioContext();
    if (audio.state !== "running") void audio.resume();
  } catch {
    // No sound on this browser: the bar still turns gold.
  }
}
if (typeof window !== "undefined") window.addEventListener("pointerdown", () => now().length && sound(), true);

/** An iPhone on silent mutes a web page, unless the page says it is playing something. Only while it rings. */
function throughSilent(): void {
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (!session || session.type === "play-and-record") return;
  session.type = "playback";
  window.setTimeout(() => (session.type = "auto"), 1_600);
}

function ring(): void {
  navigator.vibrate?.([220, 90, 220]);
  if (!audio) return;
  if (audio.state !== "running") void audio.resume();
  throughSilent();
  for (let i = 0; i < 3; i++) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t = audio.currentTime + i * 0.32;
    o.frequency.value = i % 2 ? 988 : 784;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.34, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.65);
  }
}

/** Starts one. Called from a tap, which is also what lets the browser make a sound later. */
export function startTimer(what: string, minutes: number): void {
  sound();
  const len = minutes * 60_000;
  set([...now(), { id: Math.max(0, ...now().map((t) => t.id)) + 1, what, len, min: minutes, end: Date.now() + len, rung: false }]);
}
const drop = (id: number): void => {
  upSince.delete(id);
  set(now().filter((t) => t.id !== id));
};
/** One that rang is done with. One still running waits a few seconds in case the tap was a wet thumb's. */
const BACK_FOR = 7_000;
export const stopTimer = (id: number): void => {
  if (now().find((t) => t.id === id)?.rung) return drop(id);
  set(now().map((t) => (t.id === id ? { ...t, off: true } : t)));
  window.setTimeout(() => now().some((t) => t.id === id && t.off) && drop(id), BACK_FOR);
};
/** Its end never moved, so it comes back with the right time left. */
export const bringBack = (id: number): void => set(now().map((t) => (t.id === id ? { ...t, off: false } : t)));
/** The one a spoken "stop" means: whatever is ringing, or the only one there is. */
export function hush(): boolean {
  const up = running().filter((t) => t.rung);
  const which = up.length ? up : running().length === 1 ? running() : [];
  which.forEach((t) => stopTimer(t.id));
  return which.length > 0;
}
export const running = (): Timer[] => now().filter((t) => !t.off);
export const addMinute = (id: number): void => {
  upSince.delete(id);
  set(
    now().map((t) => {
      if (t.id !== id) return t;
      const end = Math.max(t.end, Date.now()) + 60_000;
      return { ...t, end, len: Math.max(t.len, end - Date.now()), rung: false };
    }),
  );
};

export const clockWords = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

const listen = (f: () => void) => {
  heard.add(f);
  if (now().length && clock === undefined) clock = window.setInterval(tick, 500);
  return () => void heard.delete(f);
};
export const useTimers = (): Timer[] => useSyncExternalStore(listen, now);
