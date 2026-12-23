import { useSyncExternalStore } from "react";

/** The kitchen's timers. They run on whichever page is open, survive a reload, and ring through the speaker. */

export interface Timer {
  id: number;
  what: string;
  /** When it's up, and how long it was, in milliseconds. */
  end: number;
  len: number;
  rung: boolean;
}

const KEY = "haven-kitchen-timers";
const read = (): Timer[] => {
  try {
    const got: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(got) ? got.filter((t): t is Timer => typeof t?.id === "number" && typeof t.what === "string" && typeof t.end === "number" && typeof t.len === "number" && Date.now() - t.end < 3_600_000).slice(0, 8) : [];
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

function tick(): void {
  const up = now().some((t) => !t.rung && t.end <= Date.now());
  if (up) ring();
  // A new list each half second is what redraws the countdown.
  set(now().map((t) => (!t.rung && t.end <= Date.now() ? { ...t, rung: true } : t)));
}

function ring(): void {
  if (!audio) return;
  for (let i = 0; i < 3; i++) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t = audio.currentTime + i * 0.32;
    o.frequency.value = i % 2 ? 988 : 784;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6);
    o.connect(g).connect(audio.destination);
    o.start(t);
    o.stop(t + 0.65);
  }
}

/** Starts one. Called from a tap, which is also what lets the browser make a sound later. */
export function startTimer(what: string, minutes: number): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    // No sound on this browser: the bar still turns gold.
  }
  const len = minutes * 60_000;
  set([...now(), { id: Math.max(0, ...now().map((t) => t.id)) + 1, what, len, end: Date.now() + len, rung: false }]);
}
export const stopTimer = (id: number): void => set(now().filter((t) => t.id !== id));
export const addMinute = (id: number): void =>
  set(
    now().map((t) => {
      if (t.id !== id) return t;
      const end = Math.max(t.end, Date.now()) + 60_000;
      return { ...t, end, len: Math.max(t.len, end - Date.now()), rung: false };
    }),
  );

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
