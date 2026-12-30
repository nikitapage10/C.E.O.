import { useEffect } from "react";
import { create } from "zustand";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { momentIn, readGoogle, type Bar, type Cat, type Ev, type GoogleEvent } from "./calendar.ts";
import { addDays, dayKey, daysTo } from "./time.ts";

/**
 * His Google Calendar in the browser (#1395): the days around now, any other month once he turns to it, and his own
 * changes. A change shows at once, laid over what was read, and is sent in order; when Google doesn't take it, it is
 * lifted off again and he is told. The server's side is api/_haven/google/calendarPage.ts.
 */

export type GoogleState = "idle" | "live" | "not-connected" | "refused" | "api-off" | "failed" | "off";
export type RepeatWord = "day" | "workdays" | "week" | "two" | "month" | "year";
/** What a change says, as the server takes it; left out is left alone. */
export interface Change {
  title?: string;
  where?: string;
  notes?: string;
  kind?: Cat;
  alert?: number | null;
  repeat?: RepeatWord | "none";
  start?: number | string;
  end?: number | string;
  shift?: number;
  minutes?: number;
}

const PATH = "/api/haven/calendar";
/** A stretch of days read in one go. The one around now is `now`; the rest are pairs of months, "2026-4" for Sep and Oct. */
interface Part {
  at: number;
  events: GoogleEvent[];
}
const NOW_DAYS = 62, FRESH_MS = 300_000;
const parts = new Map<string, Part>();
/** His own changes not yet answered: the entry as it will be, or null once it goes. */
const held = new Map<string, GoogleEvent | null>();
/** Repeating ones he ended: gone from this moment on. */
const ended = new Map<string, number>();
const waiting = new Map<string, number>();
const reading = new Set<string>();
let zone: string | null = null, base = "", want: [string, string] | null = null, wrote = 0;

export const partKey = (day: string) => `${day.slice(0, 4)}-${Math.floor((Number(day.slice(5, 7)) - 1) / 2)}`;
const partFrom = (key: string) => `${key.slice(0, 4)}-${String(Number(key.slice(5)) * 2 + 1).padStart(2, "0")}-01`;
/** The parts some days need besides the one around `today`. */
export function partsFor(from: string, to: string, today: string): string[] {
  const out = new Set<string>();
  for (let d = from; d <= to; d = addDays(d, 1)) if (daysTo(today, d) < 0 || daysTo(today, d) > NOW_DAYS - 3) out.add(partKey(d));
  return [...out];
}

const startDay = (e: GoogleEvent) => (e.allDay ? e.start.slice(0, 10) : dayKey(momentIn(zone, e.start)));
/** Everything read, each once, with his own changes over it. */
export function together(from: ReadonlyMap<string, Part>, over: ReadonlyMap<string, GoogleEvent | null>, near: (e: GoogleEvent) => boolean): GoogleEvent[] {
  const all = new Map<string, GoogleEvent>();
  for (const [k, p] of [...from].sort((a, b) => a[1].at - b[1].at)) {
    // The part around now is read most often: about its days only it is believed, so what is gone there stays gone.
    for (const e of p.events) if (k === "now" || !from.has("now") || !near(e)) all.set(e.id, e);
  }
  for (const e of from.get("now")?.events ?? []) all.set(e.id, e);
  for (const [id, e] of over) if (e) all.set(id, e);
  else all.delete(id);
  return [...all.values()];
}
const near = (e: GoogleEvent) => {
  const n = daysTo(base, startDay(e));
  return n >= 0 && n <= NOW_DAYS - 3;
};

interface Store {
  state: GoogleState;
  evs: Ev[];
  bars: Bar[];
  /** Days he turned to are on their way, or didn't come. */
  far: "" | "reading" | "failed";
  /** The days around now, and whatever else is in view, read again. */
  read: () => Promise<void>;
  /** Makes sure these days are there. */
  reach: (from: string, to: string) => void;
  /** He left the calendar: only the days around now are kept fresh. */
  leave: () => void;
}
export const useGoogleCalendar = create<Store>((set, get) => {
  /** One read, or why not. */
  const ask = async (query: string): Promise<{ events: GoogleEvent[] } | GoogleState | null> => {
    try {
      const res = await fetch(`${PATH}?${query}`, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
      if (res.status === 401) {
        useDeskAuth.getState().lost();
        return null;
      }
      const got = (res.headers.get("content-type") ?? "").includes("json") ? ((await res.json().catch(() => null)) as { events?: unknown; zone?: unknown; error?: unknown } | null) : null;
      if (res.ok && got) {
        zone = typeof got.zone === "string" && got.zone ? got.zone : null;
        return { events: (Array.isArray(got.events) ? got.events : []).filter((e: GoogleEvent | null) => typeof e?.id === "string" && typeof e.start === "string" && typeof e.end === "string") as GoogleEvent[] };
      }
      const why = got?.error;
      return res.status === 404 ? "off" : why === "not-connected" || why === "refused" || why === "api-off" ? why : "failed";
    } catch {
      return "failed";
    }
  };
  const far = async (key: string) => {
    if (reading.has(key) || Date.now() - (parts.get(key)?.at ?? 0) < FRESH_MS) return;
    reading.add(key);
    set({ far: "reading" });
    const mark = wrote, got = await ask(`days=64&from=${addDays(partFrom(key), -1)}`);
    reading.delete(key);
    if (got && typeof got === "object") {
      // A change of his went out meanwhile: this may be from before it.
      if (mark !== wrote) return void far(key);
      parts.set(key, { at: Date.now(), events: got.events });
      show();
    }
    if (got === null || typeof got === "string") set({ far: "failed" });
    else if (!reading.size) set({ far: "" });
  };
  return {
    state: "idle",
    evs: [],
    bars: [],
    far: "",
    read: async () => {
      if (useDeskAuth.getState().auth.status !== "in") {
        for (const m of [parts, held, ended, waiting]) m.clear();
        return set({ state: "off", evs: [], bars: [], far: "" });
      }
      const mark = wrote, got = await ask(`days=${NOW_DAYS}&back=1`);
      if (got === null) return;
      if (typeof got === "string") return set((s) => ({ state: got === "failed" && s.state === "live" ? "live" : got }));
      if (mark !== wrote) return get().read();
      base = dayKey(Date.now());
      parts.set("now", { at: Date.now(), events: got.events });
      for (const [k, p] of parts) if (k !== "now") p.at = 0;
      show();
      set({ state: "live" });
      if (want) get().reach(...want);
    },
    reach: (from, to) => {
      want = [from, to];
      if (get().state !== "live") return;
      const need = partsFor(from, to, base);
      if (!need.length && !reading.size) set({ far: "" });
      for (const k of need) void far(k);
    },
    leave: () => {
      want = null;
    },
  };
});
function show() {
  const events = together(parts, held, near).filter((e) => !e.series || !ended.has(e.series) || momentIn(zone, e.start) < ended.get(e.series)!);
  useGoogleCalendar.setState(readGoogle({ zone, events }));
}

/** One of Google's as it stands on screen now. */
export function googleOf(id: string): GoogleEvent | null {
  const over = held.get(id);
  if (over !== undefined) return over;
  for (const p of [...parts.values()].sort((a, b) => b.at - a.at)) {
    const e = p.events.find((x) => x.id === id);
    if (e) return e;
  }
  return null;
}
/** Its start and end as moments, in whatever zone he is; for whole days, noon of the first and the last. */
export const spanOf = (e: GoogleEvent): [number, number] => (e.allDay ? [Date.parse(`${e.start.slice(0, 10)}T12:00:00`), Date.parse(`${addDays(e.end.slice(0, 10), -1)}T12:00:00`)] : [momentIn(zone, e.start), momentIn(zone, e.end)]);
export const canChange = () => useGoogleCalendar.getState().state === "live";

/** An entry with a change laid over it. */
export function withChange(e: GoogleEvent, c: Change): GoogleEvent {
  const { alert: _a, ...rest } = e, whole = typeof c.start === "string";
  const alert = c.alert === undefined ? e.alert : (c.alert ?? undefined);
  return {
    ...rest,
    ...(alert !== undefined && { alert }),
    ...(c.title !== undefined && { title: c.title }),
    ...(c.where !== undefined && { where: c.where }),
    ...(c.notes !== undefined && { notes: c.notes }),
    ...(c.kind !== undefined && { kind: c.kind }),
    ...(c.start !== undefined && { allDay: whole, start: whole ? (c.start as string) : new Date(c.start).toISOString(), end: whole ? addDays(c.end as string, 1) : new Date(c.end!).toISOString() }),
  };
}

interface Answer {
  ok?: boolean;
  events?: GoogleEvent[];
  gone?: string[];
  again?: boolean;
  error?: string;
}
export type Sent = { ok: true } | { ok: false; why: "locked" | "gone" | "failed" };
let line: Promise<unknown> = Promise.resolve();
/** Sends one change after the ones before it. `keys` are the entries it holds on screen until it is answered. */
function send(body: Record<string, unknown>, keys: string[], last = false): Promise<Sent> {
  for (const k of keys) waiting.set(k, (waiting.get(k) ?? 0) + 1);
  const go = async (): Promise<Sent> => {
    let got: Answer;
    try {
      const res = await fetch(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", keepalive: last, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ zone: zone ?? Intl.DateTimeFormat().resolvedOptions().timeZone, ...body }) });
      if (res.status === 401) useDeskAuth.getState().lost();
      const said = (await res.json().catch(() => null)) as Answer | null;
      got = res.ok && said?.ok ? said : { error: said?.error ?? "failed" };
    } catch {
      got = { error: "failed" };
    }
    wrote++;
    if (!got.error) {
      const events = got.events ?? [], gone = new Set([...(got.gone ?? []), ...events.map((e) => e.id)]);
      const now = parts.get("now");
      for (const p of parts.values()) p.events = p.events.filter((e) => !gone.has(e.id));
      for (const e of events) (near(e) && now ? now : (parts.get(partKey(startDay(e))) ?? now))?.events.push(e);
    }
    for (const k of keys) {
      const n = (waiting.get(k) ?? 1) - 1;
      if (n > 0) waiting.set(k, n);
      else {
        waiting.delete(k);
        // A repeating one just made has no times of its own until it is read again.
        if (!got.again || got.error) held.delete(k);
      }
    }
    if (got.again && !got.error) {
      for (const p of parts.values()) p.at = 0;
      await useGoogleCalendar.getState().read();
      for (const k of keys) if (!waiting.has(k)) held.delete(k);
    }
    show();
    return got.error ? { ok: false, why: got.error === "locked" || got.error === "gone" ? got.error : "failed" } : { ok: true };
  };
  const mine = last ? go() : line.then(go, go);
  line = mine.catch(() => undefined);
  return mine;
}

/** An id of our own that Google takes, so an add sent twice is one entry. */
export const googleId = () => Array.from(crypto.getRandomValues(new Uint8Array(13)), (b) => b.toString(16).padStart(2, "0")).join("");

export function addGoogle(id: string, c: Change & { title: string }): Promise<Sent> {
  held.set(id, withChange({ id, title: c.title, start: "", end: "", allDay: false }, c));
  show();
  return send({ action: "add", id, event: c }, [id]);
}
export function changeGoogle(id: string, c: Change): Promise<Sent> {
  const e = googleOf(id);
  if (!e) return Promise.resolve({ ok: false, why: "gone" });
  held.set(id, withChange(e, c));
  show();
  return send({ action: "change", id, event: c }, [id]);
}
/** Every time of a repeating one. It shows once Google has it, since each time of it changes. */
export const changeSeries = (series: string, c: Change): Promise<Sent> => send({ action: "change", scope: "all", id: series, event: c }, []);

/** How long an Undo stands: what he took off is only told to Google after it. */
export const UNDO_MS = 6500;
/** Takes one off the screen now and off Google once the Undo is past; the answer is the way back. */
export function removeGoogle(id: string, later: boolean, failed: (why: Sent) => void): () => void {
  const e = googleOf(id);
  if (!e) return () => {};
  const back = () => {
    if (done) return;
    done = true;
    stop();
    held.delete(id);
    if (e.series) ended.delete(e.series);
    show();
  };
  const go = (last = false) => {
    if (done) return;
    done = true;
    stop();
    void send({ action: "remove", id, ...(later && { scope: "on" }) }, [id], last).then((got) => {
      if (later && e.series) ended.delete(e.series);
      show();
      if (!got.ok && got.why !== "gone") failed(got);
    });
  };
  const leaving = () => document.visibilityState === "hidden" && go(true);
  const stop = () => {
    window.clearTimeout(timer);
    window.removeEventListener("pagehide", leaving);
    document.removeEventListener("visibilitychange", leaving);
  };
  let done = false;
  const timer = window.setTimeout(go, UNDO_MS);
  // Leaving, or closing the page: it goes at once.
  window.addEventListener("pagehide", leaving);
  document.addEventListener("visibilitychange", leaving);
  held.set(id, null);
  if (later && e.series) ended.set(e.series, momentIn(zone, e.start));
  show();
  return back;
}

/** His calendar's entries with these words, a year back and a year ahead. Null when it doesn't answer. */
export async function findGoogle(words: string, signal: AbortSignal): Promise<GoogleEvent[] | null> {
  try {
    const res = await fetch(`${PATH}?q=${encodeURIComponent(words)}`, { credentials: "same-origin", cache: "no-store", signal, headers: { Accept: "application/json" } });
    const got = res.ok ? ((await res.json()) as { events?: GoogleEvent[] }) : null;
    return got && Array.isArray(got.events) ? got.events : null;
  } catch {
    return null;
  }
}
/** The same, as the Desk draws them. */
export const readFound = (events: GoogleEvent[]) => readGoogle({ zone, events });

/** Google's events, read on opening and each time the page comes back into view, at most every few minutes. */
export function useCalendarSync() {
  const auth = useDeskAuth((s) => s.auth.status);
  useEffect(() => {
    if (auth === "checking") return;
    let at = 0, tries = 0, again = 0;
    const read = () => {
      if (document.visibilityState !== "visible" || Date.now() - at < 180_000) return;
      at = Date.now();
      // A phone just picked up often has no signal for a second: a first try that fails gets another soon.
      void useGoogleCalendar.getState().read().then(() => {
        if (useGoogleCalendar.getState().state !== "failed" || tries++ >= 3) return;
        at = 0;
        again = window.setTimeout(read, 4000 * tries);
      });
    };
    read();
    const id = window.setInterval(read, 300_000);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(again);
      document.removeEventListener("visibilitychange", read);
    };
  }, [auth]);
}

/** Why Google's events aren't there, in a line, or null when they are. */
export const googleNote = (s: GoogleState): string | null =>
  s === "api-off" ? "Google Calendar is connected but switched off in Google Cloud." : s === "not-connected" ? "Google Calendar isn't connected yet." : s === "refused" ? "Google Calendar needs connecting again." : s === "failed" ? "Google Calendar didn't answer." : null;
