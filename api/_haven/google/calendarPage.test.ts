import { beforeEach, describe, expect, it } from "vitest";
import type { HomeVault } from "../devices/vault.ts";
import { applyChange, calendarGet, calendarPost, pageEventOf, saidOf, wordsOf, type PageDeps } from "./calendarPage.ts";
import { forgetTokens } from "./oauth.ts";

/** His calendar, changed by his own hand on the Desk (#1395). Google is mocked; every event, token and key is made up. */

const NOW = Date.parse("2026-12-23T18:00:00Z"), Z = "America/Denver";
type Raw = Record<string, unknown> & { id: string };
const at = (h: number, m = 0) => `2026-12-24T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00Z`;
const ev = (id: string, summary: string, start: string, end: string, extra: object = {}): Raw => ({ id, summary, start: { dateTime: start, timeZone: Z }, end: { dateTime: end, timeZone: Z }, organizer: { self: true }, ...extra });

function world(items: Raw[] = []) {
  const calls: Array<{ how: string; id: string; body?: Record<string, unknown>; quiet: boolean }> = [], followed: unknown[] = [];
  const deps: PageDeps = {
    now: NOW,
    client: { clientId: "test-client", clientSecret: "test-secret", redirectUri: "https://ceo.test/cb" },
    vault: { read: async () => ({ refresh: "test-refresh", connectedAt: 1 }), write: async () => undefined } as unknown as HomeVault,
    desk: { deskKey: "", store: null, now: NOW },
    follow: async (...x) => void followed.push(x),
    fetch: async (url, init) => {
      const u = new URL(String(url)), how = init?.method ?? "GET";
      if (u.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "test-access", expires_in: 3599 });
      const id = u.pathname.endsWith("/events") ? "" : decodeURIComponent(u.pathname.split("/").pop()!);
      const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : undefined;
      if (how !== "GET") calls.push({ how, id, quiet: u.searchParams.get("sendUpdates") === "none", ...(body && { body }) });
      const had = items.find((x) => x.id === id);
      if (how === "GET" && !id) return Response.json({ timeZone: Z, items });
      if (how === "POST") return items.some((x) => x.id === body!.id) ? Response.json({}, { status: 409 }) : Response.json({ organizer: { self: true }, ...body });
      if (!had) return Response.json({}, { status: 404 });
      if (how === "DELETE") return new Response(null, { status: 204 });
      // Google answers with moments, whatever zone they were written in: Denver is seven hours behind in December.
      const moment = (v: unknown) => { const x = v as { dateTime?: string | null } | undefined; return x?.dateTime && !x.dateTime.endsWith("Z") ? { ...x, dateTime: `${x.dateTime}-07:00` } : v; };
      return Response.json({ ...had, ...body, start: moment(body?.start ?? had.start), end: moment(body?.end ?? had.end) });
    },
  };
  return { deps, calls, followed };
}
const NEW = "0123456789abcdef0123";
beforeEach(() => forgetTokens());

describe("what the page is given", () => {
  it("adds the notes, the call, the repeat and why one can't be changed", () => {
    const got = pageEventOf(ev("a", "Review", at(17), at(18), { description: "<b>Bring</b> notes &amp; tea<br>Room 2", hangoutLink: "https://meet.test/abc", recurringEventId: "s", attendees: [{ self: true }, { email: "x@example.com" }], reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 30 }] } }), Z, []);
    expect(got).toMatchObject({ title: "Review", start: "2026-12-24T10:00", notes: "Bring notes & tea\nRoom 2", rich: true, join: "https://meet.test/abc", series: "s", lock: "others", alert: 30 });
    expect(JSON.stringify(got)).not.toContain("example.com");
    expect(pageEventOf(ev("b", "Birthday", at(1), at(2), { eventType: "birthday" }), Z, [])!.lock).toBe("google");
    expect(pageEventOf(ev("c", "Lunch", at(1), at(2)), Z, [])).toEqual({ id: "c", title: "Lunch", start: "2026-12-23T18:00", end: "2026-12-23T19:00", allDay: false });
  });
  it("keeps the words of a money or legal one back, notes and call too", () => {
    const got = pageEventOf(ev("a", "Call the bank about the mortgage", at(17), at(18), { description: "Account words", hangoutLink: "https://meet.test/abc" }), Z, []);
    expect(got).toMatchObject({ title: "Busy", hidden: true });
    expect(JSON.stringify(got)).not.toMatch(/mortgage|Account|meet/);
  });
  it("reads plain words out of HTML once, never twice", () => expect(wordsOf("a &amp;lt;b&amp;gt; <i>c</i>")).toBe("a &lt;b&gt; c"));
});

describe("what a change may say", () => {
  it("takes only what it knows, in range", () => {
    expect(saidOf({ title: " Lunch ", start: NOW, end: NOW + 3_600_000, alert: -1, repeat: "week", extra: 1 })).toEqual({ title: "Lunch", start: NOW, end: NOW + 3_600_000, alert: -1, repeat: "week" });
    for (const bad of [{ title: "" }, { start: NOW }, { start: NOW, end: NOW - 1 }, { start: "2026-12-30", end: "2026-12-29" }, { start: "2026-12-30", end: NOW }, { repeat: "FREQ=DAILY" }, { repeat: "toString" }, { alert: 1.5 }, { shift: 5000 }, { kind: "A B" }, { notes: 4 }]) expect([bad, saidOf(bad)]).toEqual([bad, null]);
  });
});

describe("his own changes", () => {
  it("adds one in the calendar's zone, telling nobody, and the same one twice is one", async () => {
    const w = world(), start = Date.parse("2026-12-31T20:00:00Z"), body = { action: "add", id: NEW, zone: Z, event: { title: "Haircut", start, end: start + 45 * 60_000, where: "The barber", kind: "body", alert: 10, repeat: "month" } };
    expect(await applyChange(w.deps, body)).toMatchObject({ ok: true, again: true });
    expect(w.calls).toEqual([{ how: "POST", id: "", quiet: true, body: { id: NEW, summary: "Haircut", location: "The barber", extendedProperties: { private: { ceo: "body" } }, reminders: { useDefault: false, overrides: [{ method: "popup", minutes: 10 }] }, start: { dateTime: "2026-12-31T13:00:00", timeZone: Z }, end: { dateTime: "2026-12-31T13:45:00", timeZone: Z }, recurrence: ["RRULE:FREQ=MONTHLY"] } }]);
    const again = world([ev(NEW, "Haircut", at(20), at(21))]);
    expect(await applyChange(again.deps, { ...body, event: { title: "Haircut", start, end: start + 3_600_000 } })).toMatchObject({ ok: true, events: [{ id: NEW, title: "Haircut" }] });
  });
  it("writes whole days with the day after the last, as Google counts", async () => {
    const w = world();
    await applyChange(w.deps, { action: "add", id: NEW, zone: Z, event: { title: "Lake", start: "2026-12-30", end: "2026-12-31" } });
    expect(w.calls[0]!.body).toEqual({ id: NEW, summary: "Lake", start: { date: "2026-12-30" }, end: { date: "2027-01-01" } });
  });
  it("moves one with its drives at the length they had, and a watched trip follows", async () => {
    const w = world([ev("d1", "Drive to Haircut", at(18, 30), at(19)), ev("haircut", "Haircut", at(19), at(20)), ev("d2", "Drive back from Haircut", at(20), at(20, 40)), ev("other", "Lunch", at(21), at(22))]);
    const got = await applyChange(w.deps, { action: "change", id: "haircut", zone: Z, event: { title: "Trim", start: Date.parse(at(21)), end: Date.parse(at(21, 30)) } });
    expect(got).toMatchObject({ ok: true, events: [{ title: "Trim", start: "2026-12-24T14:00" }, { title: "Drive to Trim", start: "2026-12-24T13:30", end: "2026-12-24T14:00" }, { title: "Drive back from Trim", start: "2026-12-24T14:30", end: "2026-12-24T15:10" }] });
    expect(w.calls.map((c) => [c.how, c.id, c.quiet])).toEqual([["PATCH", "haircut", true], ["PATCH", "d1", true], ["PATCH", "d2", true]]);
    expect(w.followed).toEqual([["Haircut", "2026-12-24T12:00", { title: "Trim", start: "2026-12-24T14:00", startAt: Date.parse(at(21)) }]]);
  });
  it("never touches one that others are on, or that Google keeps", async () => {
    const w = world([ev("shared", "Review", at(19), at(20), { attendees: [{ self: true }, { email: "x@example.com" }] }), ev("theirs", "Party", at(19), at(20), { organizer: { email: "x@example.com" } }), ev("born", "Birthday", at(19), at(20), { eventType: "birthday" })]);
    for (const id of ["shared", "theirs", "born"]) for (const action of ["change", "remove"]) expect(await applyChange(w.deps, { action, id, zone: Z, event: { title: "Mine" } })).toEqual({ ok: false, why: "locked" });
    expect(w.calls).toEqual([]);
  });
  it("removes one with its own drives only", async () => {
    const w = world([ev("d1", "Drive to Haircut", at(18), at(19)), ev("haircut", "Haircut", at(19), at(20)), ev("lunch", "Lunch", at(20), at(21))]);
    expect(await applyChange(w.deps, { action: "remove", id: "haircut", zone: Z })).toEqual({ ok: true, events: [], gone: ["haircut", "d1"] });
    expect(w.followed).toEqual([["Haircut", "2026-12-24T12:00", null]]);
  });
  it("ends a repeating one from this time on, keeping what has been", async () => {
    const series = ev("yoga", "Yoga", "2026-12-01T19:00:00Z", "2026-12-01T20:00:00Z", { recurrence: ["RRULE:FREQ=WEEKLY;COUNT=20;BYDAY=TU", "EXDATE:20261215T190000Z"] });
    const one = (id: string, day: string) => ev(id, "Yoga", `${day}T19:00:00Z`, `${day}T20:00:00Z`, { recurringEventId: "yoga", originalStartTime: { dateTime: `${day}T19:00:00Z` } });
    const w = world([series, one("yoga_2", "2026-12-22"), one("yoga_1", "2026-12-01")]);
    expect(await applyChange(w.deps, { action: "remove", scope: "on", id: "yoga_2", zone: Z })).toMatchObject({ ok: true, again: true });
    expect(w.calls[0]).toEqual({ how: "PATCH", id: "yoga", quiet: true, body: { recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU;UNTIL=20261222T185959Z", "EXDATE:20261215T190000Z"] } });
    await applyChange(w.deps, { action: "remove", scope: "on", id: "yoga_1", zone: Z });
    expect(w.calls[1]).toMatchObject({ how: "DELETE", id: "yoga" });
  });
  it("moves every time of a repeating one within its day, never onto another", async () => {
    const w = world([ev("yoga", "Yoga", at(19), at(20), { recurrence: ["RRULE:FREQ=WEEKLY"] }), ev("once", "Once", at(19), at(20))]);
    expect(await applyChange(w.deps, { action: "change", scope: "all", id: "yoga", event: { shift: 30, minutes: 90 } })).toMatchObject({ ok: true, again: true });
    expect(w.calls[0]!.body).toMatchObject({ start: { dateTime: "2026-12-24T12:30:00", timeZone: Z }, end: { dateTime: "2026-12-24T14:00:00", timeZone: Z } });
    expect(await applyChange(w.deps, { action: "change", scope: "all", id: "yoga", event: { shift: 13 * 60 } })).toEqual({ ok: false, why: "bad" });
    expect(await applyChange(w.deps, { action: "change", scope: "all", id: "once", event: { title: "x" } })).toEqual({ ok: false, why: "bad" });
  });
  it("answers nobody without his passkey", async () => {
    const w = world();
    expect((await calendarPost(new Request("https://ceo.test/api/haven/calendar", { method: "POST", body: "{}" }), w.deps)).ok).toBe(false);
    expect((await calendarGet(new Request("https://ceo.test/api/haven/calendar"), w.deps)).ok).toBe(false);
    expect(w.calls).toEqual([]);
  });
});
