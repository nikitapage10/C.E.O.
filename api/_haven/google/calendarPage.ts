/**
 * Nikita's Google Calendar on the Desk's own calendar page (#1395): read, search and change it with his own hand.
 * Skippy's tools are next door (./calendar.ts); both use the one `calendar.events` grant.
 *
 *   GET  /api/haven/calendar?days=7    passkey session: { connected, zone, events } from now. `&back=1` a day earlier too,
 *                                      so today is whole; `&from=2026-10-01` from that day instead. 503 until connected.
 *   GET  /api/haven/calendar?q=dentist the entries with those words, a year back and a year ahead.
 *   POST /api/haven/calendar           passkey session, JSON, one change:
 *          { action: "add", id, zone, event }             his own id for it, so the same add sent twice is one entry
 *          { action: "change", id, zone, event }          this one (of a repeating one: this time only)
 *          { action: "change", id, scope: "all", event }  a repeating one's own id: every time; `shift` and `minutes` move it
 *          { action: "remove", id, zone }                 this one
 *          { action: "remove", id, scope: "on", zone }    this one and every later one
 *        -> { ok, events: what changed, gone: ids that left, again: read it all again }
 *
 * What it never does: write to anyone. Every change is sent with `sendUpdates=none`, and an entry with other people on
 * it, or one Google keeps itself (a birthday, a booking read from his mail), is refused here and changed in Google.
 * The drive blocks Skippy put round an entry move, are renamed and leave with it, at the length they had.
 * An entry about money or a legal matter comes as "Busy" with `hidden`, as everywhere on the Desk (./calendar.ts).
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { requireSession, withCookie, type DeskDeps } from "../../_desk/session.js";
import { plainLine } from "../../foundry.js";
import { call, CALENDAR_API, eventOf, isZone, LEAVE_ALERT, LOCAL, localIn, MINUTES_MAX, refusal, shift, titleKey, TITLE_MAX, token, TRAVEL_MAX, WHERE_MAX, type CalendarDeps, type CalendarFail, type CalEvent } from "./calendar.js";

/** The most one read gives back, and the longest stretch it covers: two whole months and a day on either side. */
export const PAGE_EVENTS_MAX = 250;
export const PAGE_DAYS_MAX = 64;
export const NOTES_MAX = 2_000;
const BODY_MAX = 16 * 1024;
const DAY_MS = 86_400_000;
const FOUND_MAX = 40;

export interface PageDeps extends CalendarDeps {
  desk: DeskDeps;
  /** Tells a watch on this entry's trip where it went; null when it was taken off. */
  follow?: (title: string, start: string, to: { title: string; start: string; startAt: number } | null) => Promise<void>;
}

export interface PageEvent extends CalEvent {
  notes?: string;
  /** The notes have more to them than plain words: shown, not edited. */
  rich?: true;
  /** A video call's address. */
  join?: string;
  /** The entry in Google Calendar. */
  link?: string;
  /** The repeating entry it is one time of. */
  series?: string;
  /** Why it can't be changed here. */
  lock?: "others" | "google";
  hidden?: true;
  /** Its kind on the Desk, when he picked one. */
  kind?: string;
  /** Minutes before that his phone rings; -1 never; absent is the calendar's usual. */
  alert?: number;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === "string" ? v : "");
const https = (v: unknown) => (/^https:\/\/[^\s]{4,600}$/.test(str(v)) ? str(v) : "");

/** Google's notes can hold HTML: its words only. */
export function wordsOf(raw: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", "#39": "'" };
  return raw
    .replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(amp|lt|gt|quot|apos|nbsp|#39);/g, (_, k: string) => named[k]!)
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function lockOf(e: Record<string, unknown>): "others" | "google" | null {
  const others = (Array.isArray(e.attendees) ? e.attendees : []).some((a) => obj(a).self !== true && obj(a).resource !== true);
  if (others || (e.organizer !== undefined && obj(e.organizer).self !== true)) return "others";
  return e.locked === true || (e.eventType !== undefined && e.eventType !== "default") ? "google" : null;
}

export function pageEventOf(raw: unknown, zone: string, skipTerms: readonly string[]): PageEvent | null {
  const e = obj(raw), base = eventOf(raw, zone, skipTerms);
  if (!base) return null;
  const hidden = base.title === "Busy" && plainLine(str(e.summary), TITLE_MAX) !== "Busy";
  const said = str(e.description), notes = wordsOf(said);
  const join = https(e.hangoutLink) || https(obj((Array.isArray(obj(e.conferenceData).entryPoints) ? (obj(e.conferenceData).entryPoints as unknown[]) : []).find((p) => obj(p).entryPointType === "video")).uri);
  const lock = lockOf(e), kind = str(obj(obj(e.extendedProperties).private).ceo), rings = obj(e.reminders);
  const popups = (Array.isArray(rings.overrides) ? rings.overrides : []).map((o) => obj(o).minutes).filter((m): m is number => typeof m === "number");
  return {
    ...base,
    ...(notes && !hidden && { notes: notes.slice(0, NOTES_MAX), ...((notes !== said.trim() || notes.length > NOTES_MAX) && { rich: true as const }) }),
    ...(join && !hidden && { join }),
    ...(https(e.htmlLink) && { link: https(e.htmlLink) }),
    ...(str(e.recurringEventId) && { series: str(e.recurringEventId) }),
    ...(lock && { lock }),
    ...(hidden && { hidden: true as const }),
    ...(kind && { kind: kind.slice(0, 12) }),
    ...(rings.useDefault === false && { alert: popups.length ? Math.min(...popups) : -1 }),
  };
}

type Got = { ok: true; zone: string; events: PageEvent[] } | { ok: false; why: CalendarFail };
async function readPage(deps: CalendarDeps, tok: string, from: number, to: number, words = ""): Promise<Got> {
  const q = new URLSearchParams({ timeMin: new Date(from).toISOString(), timeMax: new Date(to).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: String(PAGE_EVENTS_MAX), ...(words && { q: words }) });
  const got = await call(deps, tok, `${CALENDAR_API}?${q.toString()}`).catch(() => null);
  if (!got || got.status !== 200) return { ok: false, why: refusal(got) };
  const zone = isZone(str(got.body.timeZone)) ? str(got.body.timeZone) : "America/Denver";
  return { ok: true, zone, events: (Array.isArray(got.body.items) ? got.body.items : []).flatMap((i) => pageEventOf(i, zone, deps.skipTerms ?? []) ?? []) };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" } });
const failed = (why: CalendarFail) => json({ connected: why !== "not-connected", error: why }, why === "failed" ? 502 : 503);

export async function calendarGet(request: Request, deps: PageDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const asked = new URL(request.url).searchParams;
  const t = await token(deps);
  if (!t.ok) return withCookie(failed(t.why), signed);
  const words = plainLine(asked.get("q") ?? "", 80);
  if (words) {
    const [was, next] = await Promise.all([readPage(deps, t.token, deps.now - 365 * DAY_MS, deps.now, words), readPage(deps, t.token, deps.now, deps.now + 365 * DAY_MS, words)]);
    if (!was.ok || !next.ok) return withCookie(failed(!was.ok ? was.why : (next as { why: CalendarFail }).why), signed);
    const seen = new Map([...was.events.slice(-FOUND_MAX), ...next.events.slice(0, FOUND_MAX)].filter((e) => !e.hidden).map((e) => [e.id, e]));
    return withCookie(json({ connected: true, zone: next.zone, events: [...seen.values()] }), signed);
  }
  const days = Math.min(PAGE_DAYS_MAX, Math.max(1, Math.round(Number(asked.get("days")) || 7)));
  const day = asked.get("from") ?? "", start = /^\d{4}-\d{2}-\d{2}$/.test(day) ? Date.parse(`${day}T00:00:00Z`) : NaN;
  const from = Number.isFinite(start) ? start : deps.now - (asked.get("back") === "1" ? DAY_MS : 0);
  const got = await readPage(deps, t.token, from, from + days * DAY_MS);
  return withCookie(got.ok ? json({ connected: true, zone: got.zone, events: got.events }) : failed(got.why), signed);
}

/* ── Changes ── */

export const REPEATS = { day: "FREQ=DAILY", workdays: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", week: "FREQ=WEEKLY", two: "FREQ=WEEKLY;INTERVAL=2", month: "FREQ=MONTHLY", year: "FREQ=YEARLY" } as const;
export type Repeat = keyof typeof REPEATS;

/** What a change says. Left out is left alone. */
export interface Said {
  title?: string;
  where?: string;
  notes?: string;
  kind?: string;
  /** Minutes before, -1 for never, null for the calendar's usual. */
  alert?: number | null;
  /** "none" takes the repeat off the repeating entry itself. */
  repeat?: Repeat | "none";
  /** Moments (epoch ms), or whole days ("2026-12-31", the last day included). Both or neither. */
  start?: number | string;
  end?: number | string;
  /** For every time of a repeating one: minutes later (or earlier), and its new length. */
  shift?: number;
  minutes?: number;
}

const DATE = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const NEW_ID = /^[a-v0-9]{12,40}$/;
const ANY_ID = /^[A-Za-z0-9_-]{4,300}$/;
const near = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v < 4_102_444_800_000;

/** A change as sent, checked field by field; null when any of it isn't right. */
export function saidOf(v: unknown): Said | null {
  const o = obj(v), out: Said = {};
  for (const [k, most] of [["title", TITLE_MAX], ["where", WHERE_MAX]] as const) {
    if (o[k] === undefined) continue;
    if (typeof o[k] !== "string") return null;
    out[k] = plainLine(o[k], most);
  }
  if (out.title === "") return null;
  if (o.notes !== undefined) {
    if (typeof o.notes !== "string" || o.notes.length > NOTES_MAX) return null;
    out.notes = o.notes.trim();
  }
  if (o.kind !== undefined) {
    if (typeof o.kind !== "string" || !/^[a-z]{1,12}$/.test(o.kind)) return null;
    out.kind = o.kind;
  }
  if (o.alert !== undefined) {
    if (o.alert !== null && !(Number.isInteger(o.alert) && (o.alert as number) >= -1 && (o.alert as number) <= 40_320)) return null;
    out.alert = o.alert as number | null;
  }
  if (o.repeat !== undefined) {
    if (typeof o.repeat !== "string" || (o.repeat !== "none" && !Object.hasOwn(REPEATS, o.repeat))) return null;
    out.repeat = o.repeat as Repeat | "none";
  }
  if (o.start !== undefined || o.end !== undefined) {
    const { start: s, end: e } = o;
    const whole = typeof s === "string" && typeof e === "string" && DATE.test(s) && DATE.test(e) && s <= e;
    if (!whole && !(near(s) && near(e) && e - s >= 5 * 60_000 && e - s <= 14 * DAY_MS)) return null;
    out.start = s as number | string;
    out.end = e as number | string;
  }
  for (const [k, lo, hi] of [["shift", -1439, 1439], ["minutes", 5, 24 * 60]] as const) {
    if (o[k] === undefined) continue;
    if (!Number.isInteger(o[k]) || (o[k] as number) < lo || (o[k] as number) > hi) return null;
    out[k] = o[k] as number;
  }
  return out;
}

const nextDay = (d: string) => shift(`${d}T00:00`, 1440).slice(0, 10);
const timed = (local: string, zone: string) => ({ dateTime: `${local}:00`, timeZone: zone, date: null });
/** Google's own shape of when. The other kind of time is cleared, so a whole day can become an hour and back. */
const when = (s: Said, zone: string) =>
  typeof s.start === "string"
    ? { start: { date: s.start, dateTime: null, timeZone: null }, end: { date: nextDay(s.end as string), dateTime: null, timeZone: null } }
    : { start: timed(localIn(zone, s.start!), zone), end: timed(localIn(zone, s.end as number), zone) };
const words = (s: Said) => ({
  ...(s.title !== undefined && { summary: s.title }),
  ...(s.where !== undefined && { location: s.where }),
  ...(s.notes !== undefined && { description: s.notes }),
  ...(s.kind !== undefined && { extendedProperties: { private: { ceo: s.kind } } }),
  ...(s.alert !== undefined && { reminders: s.alert === null ? { useDefault: true } : { useDefault: false, overrides: s.alert < 0 ? [] : [{ method: "popup", minutes: s.alert }] } }),
});

const rule = (r: Repeat | "none" | undefined) => (r ? { recurrence: r === "none" ? [] : [`RRULE:${REPEATS[r]}`] } : {});
/** Without what is only there to clear something: a new entry has nothing to clear. */
const fresh = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_, x: unknown) => (x === null ? undefined : x)));

type Done = { ok: true; events: PageEvent[]; gone: string[]; again?: true } | { ok: false; why: CalendarFail | "bad" | "gone" | "locked" };

export async function applyChange(deps: PageDeps, body: unknown): Promise<Done> {
  const o = obj(body), id = str(o.id), zone = isZone(str(o.zone)) ? str(o.zone) : "", all = o.scope === "all";
  const bad: Done = { ok: false, why: "bad" };
  if (!ANY_ID.test(id) || (!zone && !all)) return bad;
  const t = await token(deps);
  if (!t.ok) return t;
  const at = (x: string) => `${CALENDAR_API}/${encodeURIComponent(x)}`;
  const send = (url: string, b?: unknown, method?: "DELETE" | "PATCH") => call(deps, t.token, method || b !== undefined ? `${url}?sendUpdates=none` : url, b, method).catch(() => null);
  const page = (raw: unknown) => pageEventOf(raw, zone || str(obj(obj(raw).start).timeZone) || "America/Denver", deps.skipTerms ?? []);
  const no = (got: { status: number; body: Record<string, unknown> } | null): Done => ({ ok: false, why: got?.status === 404 || got?.status === 410 ? "gone" : got?.status === 400 ? "bad" : refusal(got) });

  if (o.action === "add") {
    const s = saidOf(o.event);
    if (!s?.title || s.repeat === "none" || s.start === undefined || !NEW_ID.test(id)) return bad;
    const made = await send(CALENDAR_API, fresh({ id, ...words(s), ...when(s, zone), ...rule(s.repeat) }));
    // Sent twice: it is there already.
    const got = made?.status === 409 ? await send(at(id)) : made;
    if (got?.status !== 200) return no(got);
    if (got.body.status === "cancelled") return { ok: false, why: "gone" };
    const e = page(got.body);
    return { ok: true, events: e && !s.repeat ? [e] : [], gone: [], ...(s.repeat && { again: true as const }) };
  }
  if (o.action !== "change" && o.action !== "remove") return bad;

  // What is there now decides: whether it is his alone, and which drives are its own.
  const now = await send(at(id));
  if (now?.status !== 200) return no(now);
  if (now.body.status === "cancelled") return { ok: false, why: "gone" };
  if (lockOf(now.body)) return { ok: false, why: "locked" };

  if (all) {
    const s = o.action === "change" ? saidOf(o.event) : null;
    if (!s || !Array.isArray(now.body.recurrence) || s.start !== undefined || s.repeat) return bad;
    const start = obj(now.body.start), end = obj(now.body.end), z = str(start.timeZone);
    let moved = {};
    if (s.shift !== undefined || s.minutes !== undefined) {
      if (typeof start.dateTime !== "string" || typeof end.dateTime !== "string" || !isZone(z)) return bad;
      const was = localIn(z, Date.parse(start.dateTime)), to = shift(was, s.shift ?? 0);
      // Another weekday would no longer be the days its own rule names.
      if (to.slice(0, 10) !== was.slice(0, 10)) return bad;
      moved = { start: timed(to, z), end: timed(shift(to, s.minutes ?? Math.round((Date.parse(end.dateTime) - Date.parse(start.dateTime)) / 60_000)), z) };
    }
    const got = await send(at(id), { ...words(s), ...moved }, "PATCH");
    return got?.status === 200 ? { ok: true, events: [], gone: [], again: true } : no(got);
  }

  const old = page(now.body);
  if (!old) return { ok: false, why: "gone" };
  const series = str(now.body.recurringEventId);
  if (o.action === "remove" && o.scope === "on") {
    if (!series) return bad;
    const whole = await send(at(series));
    if (whole?.status !== 200) return no(whole);
    if (lockOf(whole.body)) return { ok: false, why: "locked" };
    const from = obj(now.body.originalStartTime), first = obj(whole.body.start), rules = whole.body.recurrence;
    const day = str(from.date), moment = Date.parse(str(from.dateTime));
    if (!Array.isArray(rules) || (!day && !Number.isFinite(moment))) return bad;
    const isFirst = day ? day <= str(first.date) : moment <= Date.parse(str(first.dateTime));
    const until = day ? shift(`${day}T00:00`, -1440).slice(0, 10).replaceAll("-", "") : `${new Date(moment - 1000).toISOString().slice(0, 19).replace(/[-:]/g, "")}Z`;
    const got = isFirst
      ? await send(at(series), undefined, "DELETE")
      : await send(at(series), { recurrence: rules.map((r) => (str(r).startsWith("RRULE:") ? `${str(r).replace(/;(?:UNTIL|COUNT)=[^;]*/g, "").replace(/:(?:UNTIL|COUNT)=[^;]*;/, ":")};UNTIL=${until}` : r)) }, "PATCH");
    return got && (got.status === 200 || got.status === 204) ? { ok: true, events: [], gone: [old.id], again: true } : no(got);
  }

  // Its own drives, by name, on either side of it.
  const drives: Array<{ e: PageEvent; out: boolean }> = [];
  if (!old.allDay && !old.hidden) {
    const s = Date.parse(str(obj(now.body.start).dateTime)), e = Date.parse(str(obj(now.body.end).dateTime));
    const round = await readPage(deps, t.token, s - (TRAVEL_MAX + 60) * 60_000, Math.min(e, s + MINUTES_MAX * 60_000) + (TRAVEL_MAX + 60) * 60_000);
    // Not knowing its drives, moving it could leave them behind, telling him the wrong time to go.
    if (!round.ok) return round;
    const key = titleKey(old.title);
    for (const x of round.events) {
      if (x.lock || x.allDay) continue;
      if (titleKey(x.title) === `drive to ${key}` && localIn(zone, s) >= x.end) drives.push({ e: x, out: true });
      else if (titleKey(x.title) === `drive back from ${key}` && localIn(zone, e) <= x.start) drives.push({ e: x, out: false });
    }
  }
  const follow = (to: PageEvent | null) => deps.follow?.(old.title, old.start, to && LOCAL.test(to.start) ? { title: to.title, start: to.start, startAt: Date.parse(str(obj(latest.start).dateTime)) } : null).catch(() => undefined);
  let latest: Record<string, unknown> = {};

  if (o.action === "remove") {
    const gone: string[] = [];
    for (const x of [old, ...drives.map((d) => d.e)]) {
      const r = await send(at(x.id), undefined, "DELETE");
      if (r && (r.status === 204 || r.status === 200 || r.status === 410)) gone.push(x.id);
      else if (x === old) return no(r);
    }
    if (!old.hidden) await follow(null);
    return { ok: true, events: [], gone };
  }

  const s = saidOf(o.event);
  if (!s || s.shift !== undefined || s.minutes !== undefined || (s.repeat && series)) return bad;
  // A rule needs the time it starts from beside it, in the calendar's zone.
  const time = s.start !== undefined ? when(s, zone) : {};
  const got = await send(at(id), { ...words(s), ...time, ...rule(s.repeat) }, "PATCH");
  if (got?.status !== 200) return no(got);
  latest = got.body;
  const next = page(got.body);
  const events = next ? [next] : [];
  if (next && !next.allDay && (next.title !== old.title || next.start !== old.start || next.end !== old.end)) {
    for (const { e, out } of drives) {
      const len = Math.round((Date.parse(`${e.end}:00Z`) - Date.parse(`${e.start}:00Z`)) / 60_000);
      const from = out ? shift(next.start, -len) : next.end;
      const r = await send(at(e.id), { summary: `Drive ${out ? "to" : "back from"} ${next.hidden ? old.title : next.title}`.slice(0, TITLE_MAX), start: timed(from, zone), end: timed(shift(from, len), zone), ...(out && LEAVE_ALERT) }, "PATCH");
      const moved = r?.status === 200 ? page(r.body) : null;
      if (moved) events.push(moved);
    }
    if (!old.hidden) await follow(next);
  }
  return { ok: true, events, gone: [], ...(s.repeat && { again: true as const }) };
}

const STATUS: Record<Exclude<Done, { ok: true }>["why"], number> = { bad: 400, gone: 404, locked: 409, "not-connected": 503, refused: 503, "api-off": 503, failed: 502 };

export async function calendarPost(request: Request, deps: PageDeps): Promise<Response> {
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return withCookie(json({ error: "bad" }, 415), signed);
  const raw = await request.text().catch(() => "");
  if (raw.length > BODY_MAX) return withCookie(json({ error: "bad" }, 413), signed);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return withCookie(json({ error: "bad" }, 400), signed);
  }
  const got = await applyChange(deps, body);
  return withCookie(got.ok ? json(got) : json({ error: got.why }, STATUS[got.why]), signed);
}
