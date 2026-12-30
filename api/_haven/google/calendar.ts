/**
 * Nikita's Google Calendar, for Skippy (one Skippy, 2026-12-23: "there should be an easy mechanism for me to just talk
 * to Skippy to add to the calendar"). His own calendar only (`primary`), through the `calendar.events` grant
 * (./oauth.ts): what is on between two moments, and an appointment added, with the drive there and back blocked
 * around it when he wants that ("it's about a 15-minute drive, so block the 30 minutes before and after").
 *
 * Times are his calendar's own: Google says which time zone the calendar is in, an event is written as a local time
 * in that zone, and what is read back is given in it. Nothing here does time-zone arithmetic of its own.
 *
 * What an event says can be private. Its words go to Skippy for the answer and nowhere else: never a log, and an event
 * about his money or a legal matter is read back as "Busy" with no title (Skippy's memory rules, ../../_skippy/agent/
 * memory.ts chatRefusal), so those never reach the model at all.
 *
 *   GET /api/haven/calendar?days=7   passkey session: { connected, zone, events: [{ id, title, start, end, allDay,
 *                                    where }] } from now, for the Desk's pages; `&back=1` a day earlier too, so today
 *                                    is whole; `&from=2026-10-01` from that day instead, to name what his photos
 *                                    show he did (Frontier). 503 until connected.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { requireSession, withCookie, type DeskDeps } from "../../_desk/session.js";
import { chatRefusal } from "../../_skippy/agent/memory.js";
import { plainLine } from "../../foundry.js";
import type { Fetch } from "../devices/http.js";
import type { HomeVault } from "../devices/vault.js";
import { accessToken, GrantRefusedError, type HavenClient, type StoredGrant } from "./oauth.js";

export const CALENDAR_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
/** The most events one read gives back. */
export const EVENTS_MAX = 40;
/** The most the Desk's own pages get: two full months. */
export const PAGE_EVENTS_MAX = 250;
/** The longest stretch one read covers. */
export const RANGE_DAYS_MAX = 62;
export const TITLE_MAX = 120;
export const WHERE_MAX = 160;
export const NOTES_MAX = 400;
/** An appointment's length when he gives none. */
export const DEFAULT_MINUTES = 60;
export const MINUTES_MAX = 12 * 60;
/** The longest drive blocked on either side. */
export const TRAVEL_MAX = 180;
const TIMEOUT_MS = 10_000;

export interface CalendarDeps {
  fetch: Fetch;
  client: HavenClient | null;
  vault: HomeVault | null;
  now: number;
  skipTerms?: readonly string[];
}

export interface CalEvent {
  id: string;
  title: string;
  /** Local to the calendar: "2026-12-31T13:00" or, for a whole day, "2026-12-31". */
  start: string;
  end: string;
  allDay: boolean;
  where?: string;
}

export type CalendarFail = "not-connected" | "refused" | "api-off" | "failed";
export type Read = { ok: true; zone: string; events: CalEvent[] } | { ok: false; why: CalendarFail };

/** A local time as the tools pass it: "2026-12-31T13:00". */
export const LOCAL = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d$/;
const pad = (n: number) => String(n).padStart(2, "0");

/** A local time moved by some minutes. The clock arithmetic is done as if UTC, so it never touches a time zone. */
export function shift(local: string, minutes: number): string {
  const d = new Date(Date.parse(`${local}:00Z`) + minutes * 60_000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/** The moment `at` as a local time in `zone`: "2026-12-31T13:00". */
export function localIn(zone: string, at: number): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** A local time in words: "Thursday Dec 31, 1:00 PM". */
export function sayLocal(local: string): string {
  const d = new Date(Date.parse(`${local.length === 10 ? `${local}T00:00` : local}:00Z`));
  const day = `${WEEKDAY[d.getUTCDay()]} ${MONTH[d.getUTCMonth()]} ${d.getUTCDate()}`;
  if (local.length === 10) return day;
  const h = d.getUTCHours();
  return `${day}, ${h % 12 || 12}:${pad(d.getUTCMinutes())} ${h < 12 ? "AM" : "PM"}`;
}
const sayTime = (local: string) => sayLocal(local).split(", ")[1] ?? "";

async function token(deps: CalendarDeps): Promise<{ ok: true; token: string } | { ok: false; why: CalendarFail }> {
  if (!deps.client || !deps.vault) return { ok: false, why: "not-connected" };
  const grant = await deps.vault.read<StoredGrant>("google-calendar").catch(() => null);
  if (!grant) return { ok: false, why: "not-connected" };
  if (grant.refused) return { ok: false, why: "refused" };
  try {
    return { ok: true, token: await accessToken(deps.fetch, deps.client, "calendar", grant.refresh, deps.now) };
  } catch (e) {
    if (!(e instanceof GrantRefusedError)) return { ok: false, why: "failed" };
    await deps.vault.write("google-calendar", { ...grant, refused: true }).catch(() => undefined);
    return { ok: false, why: "refused" };
  }
}

async function call(deps: CalendarDeps, tok: string, url: string, body?: unknown, method?: "DELETE" | "PATCH"): Promise<{ status: number; body: Record<string, unknown> }> {
  const res = await deps.fetch(url, {
    method: method ?? (body === undefined ? "GET" : "POST"),
    headers: { Authorization: `Bearer ${tok}`, Accept: "application/json", ...(body !== undefined && { "Content-Type": "application/json" }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    redirect: "error",
  });
  const text = await res.text().catch(() => "");
  let got: unknown;
  try {
    got = text.length < 2_000_000 ? JSON.parse(text) : null;
  } catch {
    got = null;
  }
  return { status: res.status, body: got && typeof got === "object" ? (got as Record<string, unknown>) : {} };
}

const str = (v: unknown) => (typeof v === "string" ? v : "");
/** Why Google said no: the Calendar API not switched on for the project is its own answer, not a lost connection. */
const refusal = (got: { status: number; body: Record<string, unknown> } | null): CalendarFail => {
  if (!got || (got.status !== 401 && got.status !== 403)) return "failed";
  const said = JSON.stringify(got.body.error ?? "").toLowerCase();
  return got.status === 403 && /accessnotconfigured|service_disabled|has not been used|is disabled/.test(said) ? "api-off" : "refused";
};
const isZone = (z: string) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: z });
    return true;
  } catch {
    return false;
  }
};

/** One of Google's events as ours, in the calendar's own time; null for a cancelled one. */
function eventOf(raw: unknown, zone: string, skipTerms: readonly string[]): CalEvent | null {
  const e = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  if (e.status === "cancelled" || typeof e.id !== "string") return null;
  const s = (e.start ?? {}) as Record<string, unknown>;
  const n = (e.end ?? {}) as Record<string, unknown>;
  const allDay = typeof s.date === "string";
  const at = (v: Record<string, unknown>) => (typeof v.date === "string" ? v.date.slice(0, 10) : typeof v.dateTime === "string" && !Number.isNaN(Date.parse(v.dateTime)) ? localIn(zone, Date.parse(v.dateTime)) : "");
  const start = at(s);
  if (!start) return null;
  const title = plainLine(str(e.summary), TITLE_MAX) || "(no title)";
  const where = plainLine(str(e.location), WHERE_MAX);
  // His money and legal matters stay out of Skippy's reach: the time is kept, the words are not.
  const hidden = chatRefusal(`${title}\n${where}`, skipTerms) !== null;
  return { id: e.id, title: hidden ? "Busy" : title, start, end: at(n) || start, allDay, ...(where && !hidden && { where }) };
}

/** What is on between two moments (epoch ms), oldest first. */
export async function readEvents(deps: CalendarDeps, from: number, to: number, most = EVENTS_MAX): Promise<Read> {
  const t = await token(deps);
  if (!t.ok) return t;
  const until = Math.min(to, from + RANGE_DAYS_MAX * 86_400_000);
  const q = new URLSearchParams({ timeMin: new Date(from).toISOString(), timeMax: new Date(Math.max(until, from + 60_000)).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: String(most) });
  const got = await call(deps, t.token, `${CALENDAR_API}?${q.toString()}`).catch(() => null);
  if (!got || got.status !== 200) return { ok: false, why: refusal(got) };
  const zone = isZone(str(got.body.timeZone)) ? str(got.body.timeZone) : "America/Denver";
  const items = Array.isArray(got.body.items) ? got.body.items : [];
  return { ok: true, zone, events: items.flatMap((i) => eventOf(i, zone, deps.skipTerms ?? []) ?? []) };
}

export interface NewEvent {
  title: string;
  /** Local to his calendar: "2026-12-31T13:00". */
  start: string;
  minutes?: number;
  where?: string;
  who?: string;
  notes?: string;
  /** Minutes of travel to block before and after. */
  travel?: number;
}

export type Added = { ok: true; zone: string; start: string; end: string; blocks: { start: string; end: string }[]; clashes: CalEvent[] } | { ok: false; why: CalendarFail | "bad-time" | "empty" | "private" };

/** Whether two local stretches overlap. Local strings of the same shape sort as times. */
const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) => a.start < b.end && b.start < a.end;

/**
 * Adds an appointment, and the drive on either side as its own two blocks when `travel` is given. Says what else is on
 * at that time (it is added all the same: he asked for it), so Skippy can mention the clash.
 */
export async function addEvent(deps: CalendarDeps, ev: NewEvent): Promise<Added> {
  const title = plainLine(ev.title, TITLE_MAX);
  if (!title) return { ok: false, why: "empty" };
  if (!LOCAL.test(ev.start)) return { ok: false, why: "bad-time" };
  const where = plainLine(ev.where ?? "", WHERE_MAX);
  const who = plainLine(ev.who ?? "", WHERE_MAX);
  const notes = plainLine(ev.notes ?? "", NOTES_MAX);
  if (chatRefusal(`${title}\n${where}\n${who}\n${notes}`, deps.skipTerms ?? []) !== null) return { ok: false, why: "private" };
  const minutes = Math.min(MINUTES_MAX, Math.max(5, Math.round(ev.minutes ?? DEFAULT_MINUTES)));
  const travel = Math.min(TRAVEL_MAX, Math.max(0, Math.round(ev.travel ?? 0)));
  const end = shift(ev.start, minutes);
  const whole = { start: shift(ev.start, -travel), end: shift(end, travel) };
  // The day around it: the calendar's zone, and what it would sit on top of.
  const day = Date.parse(`${ev.start}:00Z`);
  const around = await readEvents(deps, day - 36 * 3_600_000, day + 36 * 3_600_000);
  if (!around.ok) return around;
  const t = await token(deps);
  if (!t.ok) return t;
  const zone = around.zone;
  const post = (summary: string, s: string, e: string, extra: Record<string, unknown> = {}) =>
    call(deps, t.token, CALENDAR_API, { summary, start: { dateTime: `${s}:00`, timeZone: zone }, end: { dateTime: `${e}:00`, timeZone: zone }, ...extra }).catch(() => null);
  const made = await post(title, ev.start, end, { ...(where && { location: where }), ...((who || notes) && { description: [who && `With ${who}.`, notes].filter(Boolean).join(" ") }) });
  if (!made || made.status !== 200) return { ok: false, why: refusal(made) };
  const blocks: { start: string; end: string }[] = [];
  if (travel > 0) {
    for (const [name, s, e] of [[`Drive to ${title}`, whole.start, ev.start], [`Drive back from ${title}`, end, whole.end]] as const) {
      const b = await post(name, s, e, name.startsWith("Drive to ") ? LEAVE_ALERT : {});
      if (b?.status === 200) blocks.push({ start: s, end: e });
    }
  }
  return { ok: true, zone, start: ev.start, end, blocks, clashes: around.events.filter((x) => !x.allDay && overlaps(x, whole)) };
}

/** The drive out rings on his phone's own calendar ten minutes before it is time to leave. */
const LEAVE_ALERT = { reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] } };

/** The calendar's zone, and a local time in it as a moment; null when the calendar can't be read. */
export async function zoneOf(deps: CalendarDeps): Promise<{ zone: string; abs: (local: string) => number; local: (at: number) => string } | null> {
  const probe = await readEvents(deps, deps.now, deps.now + 60_000);
  if (!probe.ok) return null;
  const zone = probe.zone;
  // The zone's offset at that local time, found by asking what the guess reads as there (right across a clock change).
  const abs = (local: string) => {
    const guess = Date.parse(`${local}:00Z`);
    const off = Date.parse(`${localIn(zone, guess)}:00Z`) - guess;
    return guess - off;
  };
  return { zone, abs, local: (at) => localIn(zone, at) };
}

export type Moved = { ok: true; start: string; end: string; leave: string } | { ok: false; why: CalendarFail | "none" | "which" | "bad-time" };

/**
 * One appointment moved to a new start, with the drive before it set to `travel` minutes, in place: the entries are
 * changed, never taken off and put back, so a failure half way leaves him with what he had. Found by its title on
 * the day it now sits on. The drive back, when there is one, keeps its length and follows the new end.
 */
export async function moveEvent(deps: CalendarDeps, title: string, was: string, start: string, travel: number): Promise<Moved> {
  if (!LOCAL.test(was) || !LOCAL.test(start)) return { ok: false, why: "bad-time" };
  const z = await zoneOf(deps);
  if (!z) return { ok: false, why: "failed" };
  const want = titleKey(plainLine(title, TITLE_MAX));
  const got = await readEvents(deps, z.abs(shift(was, -TRAVEL_MAX - 60)), z.abs(shift(was, MINUTES_MAX + TRAVEL_MAX)));
  if (!got.ok) return got;
  const found = got.events.filter((e) => !e.allDay && titleKey(e.title) === want);
  if (!found.length) return { ok: false, why: "none" };
  if (found.length > 1) return { ok: false, why: "which" };
  const one = found[0]!;
  const t = await token(deps);
  if (!t.ok) return t;
  const mins = (a: string, b: string) => Math.round((Date.parse(`${b}:00Z`) - Date.parse(`${a}:00Z`)) / 60_000);
  const end = shift(start, Math.max(5, mins(one.start, one.end)));
  const out = Math.min(TRAVEL_MAX, Math.max(0, Math.round(travel)));
  const leave = shift(start, -out);
  const when = (s: string, e: string) => ({ start: { dateTime: `${s}:00`, timeZone: z.zone }, end: { dateTime: `${e}:00`, timeZone: z.zone } });
  const patch = (id: string, body: unknown) => call(deps, t.token, `${CALENDAR_API}/${encodeURIComponent(id)}`, body, "PATCH").catch(() => null);
  const main = await patch(one.id, when(start, end));
  if (!main || main.status !== 200) return { ok: false, why: refusal(main) };
  const to = got.events.find((e) => titleKey(e.title) === `drive to ${want}`);
  const back = got.events.find((e) => titleKey(e.title) === `drive back from ${want}`);
  if (to && out > 0) await patch(to.id, { ...when(leave, start), ...LEAVE_ALERT });
  else if (out > 0) await call(deps, t.token, CALENDAR_API, { summary: `Drive to ${one.title}`, ...when(leave, start), ...LEAVE_ALERT }).catch(() => null);
  if (back) await patch(back.id, when(end, shift(end, Math.max(5, mins(back.start, back.end)))));
  return { ok: true, start, end, leave };
}

const FAIL_SAY: Record<CalendarFail, string> = {
  "not-connected": "His Google Calendar isn't connected yet. He connects it once on the plain page /connect: put that on your card as the link.",
  refused: "Google no longer accepts the calendar's connection. He reconnects it on the plain page /connect: put that on your card as the link.",
  "api-off": "The Google Calendar API isn't switched on for C.E.O.'s Google Cloud project yet. He enables it once in the Google Cloud console: put this link on your card, https://console.cloud.google.com/apis/library/calendar-json.googleapis.com , and tell him to pick the C.E.O. project and press Enable.",
  failed: "Google Calendar didn't answer just now. Nothing was read or changed.",
};

const line = (e: CalEvent) => (e.allDay ? `${sayLocal(e.start)}, all day: ${e.title}` : `${sayLocal(e.start)} to ${sayTime(e.end)}: ${e.title}${e.where ? ` (at ${e.where})` : ""}`);

/** A read, as Skippy gets it: now in his calendar's own time (so "next Thursday" is worked out from it), then what is on. */
export async function readText(deps: CalendarDeps, from?: string, to?: string): Promise<{ ok: boolean; text: string }> {
  // A first small read finds the zone, so the local times asked for can be placed.
  const probe = await readEvents(deps, deps.now, deps.now + 60_000);
  if (!probe.ok) return { ok: false, text: FAIL_SAY[probe.why] };
  const nowLocal = localIn(probe.zone, deps.now);
  const offset = Date.parse(`${nowLocal}:00Z`) - Math.floor(deps.now / 60_000) * 60_000;
  const abs = (local: string) => Date.parse(`${local}:00Z`) - offset;
  const start = from && LOCAL.test(from) ? abs(from) : deps.now;
  const end = to && LOCAL.test(to) ? abs(to) : start + 7 * 86_400_000;
  const got = await readEvents(deps, start, end);
  if (!got.ok) return { ok: false, text: FAIL_SAY[got.why] };
  const head = `Now it is ${sayLocal(nowLocal)} ${nowLocal.slice(0, 4)} on his calendar (${got.zone}).`;
  return { ok: true, text: `${head}\n${got.events.length ? got.events.map(line).join("\n") : "Nothing on the calendar in that stretch."}` };
}

/** An add, as Skippy gets it back. */
export async function addText(deps: CalendarDeps, ev: NewEvent): Promise<{ ok: boolean; text: string }> {
  const got = await addEvent(deps, ev);
  if (!got.ok) {
    const say =
      got.why === "bad-time" ? "Nothing was added: start must be a local time like 2026-12-31T13:00." : got.why === "empty" ? "Nothing was added: it needs a title." : got.why === "private" ? "Nothing was added: money and legal matters stay off what Skippy handles, by his own rule. He can add that one himself." : `Nothing was added. ${FAIL_SAY[got.why]}`;
    return { ok: false, text: say };
  }
  const drive = got.blocks.length === 2 ? ` The drive is blocked from ${sayTime(got.blocks[0]!.start)} and until ${sayTime(got.blocks[1]!.end)}.` : ev.travel && got.blocks.length < 2 ? " The drive blocks didn't all save." : "";
  const clash = got.clashes.length ? ` It overlaps: ${got.clashes.map((c) => `${c.title} (${sayTime(c.start)} to ${sayTime(c.end)})`).join("; ")}.` : "";
  return { ok: true, text: `Added "${plainLine(ev.title, TITLE_MAX)}" on ${sayLocal(got.start)} to ${sayTime(got.end)}.${drive}${clash}` };
}

export type Removed = { ok: true; removed: CalEvent[] } | { ok: false; why: CalendarFail | "none" | "which"; could?: CalEvent[] };

const titleKey = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, "").replace(/\s+/g, " ").trim();

/**
 * Takes one appointment off the calendar: the one between `from` and `to` (epoch ms) whose title these words name. Its
 * own drive blocks go with it. Two that fit are not guessed between. Google keeps a removed event in the calendar's bin
 * for 30 days, so he can bring it back there. A "Busy" one (money, legal) can't be named, so it can't be removed here.
 */
export async function removeEvent(deps: CalendarDeps, title: string, from: number, to: number): Promise<Removed> {
  const want = titleKey(plainLine(title, TITLE_MAX));
  if (!want) return { ok: false, why: "none" };
  const got = await readEvents(deps, from, to);
  if (!got.ok) return got;
  const named = got.events.filter((e) => e.title !== "Busy" && !/^drive (?:to|back from) /i.test(e.title));
  const exact = named.filter((e) => titleKey(e.title) === want);
  const found = exact.length ? exact : named.filter((e) => titleKey(e.title).includes(want) || want.includes(titleKey(e.title)));
  if (!found.length) return { ok: false, why: "none" };
  if (found.length > 1) return { ok: false, why: "which", could: found.slice(0, 5) };
  const one = found[0]!;
  const day = one.start.slice(0, 10);
  const drives = got.events.filter((e) => e.start.slice(0, 10) === day && new RegExp(`^drive (?:to|back from) ${titleKey(one.title)}$`).test(titleKey(e.title)));
  const t = await token(deps);
  if (!t.ok) return t;
  const removed: CalEvent[] = [];
  for (const e of [one, ...drives]) {
    const r = await call(deps, t.token, `${CALENDAR_API}/${encodeURIComponent(e.id)}`, undefined, "DELETE").catch(() => null);
    if (r && (r.status === 204 || r.status === 200 || r.status === 410)) removed.push(e);
    else if (e === one) return { ok: false, why: refusal(r) };
  }
  return { ok: true, removed };
}

/** A removal, as Skippy gets it back. `from` and `to` are local times; left out, the next two weeks. */
export async function removeText(deps: CalendarDeps, title: string, from?: string, to?: string): Promise<{ ok: boolean; text: string }> {
  const probe = await readEvents(deps, deps.now, deps.now + 60_000);
  if (!probe.ok) return { ok: false, text: `Nothing was removed. ${FAIL_SAY[probe.why]}` };
  const nowLocal = localIn(probe.zone, deps.now);
  const offset = Date.parse(`${nowLocal}:00Z`) - Math.floor(deps.now / 60_000) * 60_000;
  const abs = (local: string) => Date.parse(`${local}:00Z`) - offset;
  // From the start of today, so one earlier today is still found.
  const start = from && LOCAL.test(from) ? abs(from) : abs(`${nowLocal.slice(0, 10)}T00:00`);
  const end = to && LOCAL.test(to) ? abs(to) : start + 14 * 86_400_000;
  const got = await removeEvent(deps, title, start, end);
  if (got.ok) {
    const [one, ...drives] = got.removed;
    return { ok: true, text: `Removed "${one!.title}" (${sayLocal(one!.start)}) from his calendar${drives.length ? `, and its ${drives.length} drive block${drives.length > 1 ? "s" : ""}` : ""}. Google keeps it in the calendar's bin for 30 days if he wants it back.` };
  }
  if (got.why === "none") return { ok: false, text: "Nothing was removed: no appointment by that name in that stretch. calendar_read shows what is there." };
  if (got.why === "which") return { ok: false, text: `Nothing was removed: more than one fits. Ask him which: ${(got.could ?? []).map(line).join("; ")}. Then call again with from and to around that one.` };
  return { ok: false, text: `Nothing was removed. ${FAIL_SAY[got.why]}` };
}

/** GET /api/haven/calendar: the days ahead, for the Desk's own pages. Passkey session only. */
export async function calendarGet(request: Request, deps: CalendarDeps & { desk: DeskDeps }): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const asked = new URL(request.url).searchParams;
  const days = Math.min(RANGE_DAYS_MAX, Math.max(1, Math.round(Number(asked.get("days")) || 7)));
  const back = asked.get("back") === "1" ? 86_400_000 : 0;
  const day = asked.get("from") ?? "", start = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
  const from = Number.isFinite(start) ? start : deps.now - back;
  const got = await readEvents(deps, from, from + days * 86_400_000, PAGE_EVENTS_MAX);
  if (!got.ok) return withCookie(json({ connected: got.why !== "not-connected", error: got.why }, got.why === "failed" ? 502 : 503), signed);
  return withCookie(json({ connected: true, zone: got.zone, events: got.events }), signed);
}
