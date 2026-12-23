import { beforeEach, describe, expect, it } from "vitest";
import type { HomeVault } from "../devices/vault.ts";
import { addText, localIn, readEvents, readText, sayLocal, shift, type CalendarDeps } from "./calendar.ts";
import { forgetTokens, type HavenClient } from "./oauth.ts";

/** His calendar, for Skippy. Google is mocked; every event, token and key here is made up. */

const NOW = Date.parse("2026-12-23T18:00:00Z"); // 11:00 AM in Denver, a Wednesday
const CLIENT: HavenClient = { clientId: "test-client", clientSecret: "test-secret", redirectUri: "https://ceo.test/api/haven/google-callback" };
const ev = (id: string, summary: string, start: string, end: string, extra: object = {}) => ({ id, summary, start: { dateTime: start }, end: { dateTime: end }, ...extra });

function world(items: unknown[] = [], grant: object | null = { refresh: "test-refresh", connectedAt: 1 }) {
  const posted: Record<string, unknown>[] = [];
  const asked: URL[] = [];
  let stored = grant;
  const deps: CalendarDeps = {
    now: NOW,
    client: CLIENT,
    vault: { read: async () => stored, write: async (_n: string, v: object) => void (stored = v) } as unknown as HomeVault,
    fetch: async (url, init) => {
      const u = new URL(String(url));
      if (u.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "test-access", expires_in: 3599 });
      if (init?.method === "POST") {
        posted.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return Response.json({ id: `new${posted.length}` });
      }
      asked.push(u);
      return Response.json({ timeZone: "America/Denver", items });
    },
  };
  return { deps, posted, asked };
}

beforeEach(() => forgetTokens());

describe("the calendar's clock", () => {
  it("moves a local time without touching a time zone, and says it in words", () => {
    expect(shift("2026-12-31T13:00", -30)).toBe("2026-12-31T12:30");
    expect(shift("2026-12-31T23:40", 45)).toBe("2027-01-01T00:25");
    expect(localIn("America/Denver", NOW)).toBe("2026-12-23T11:00");
    expect(sayLocal("2026-12-31T13:00")).toBe("Thursday Dec 31, 1:00 PM");
    expect(sayLocal("2026-12-31")).toBe("Thursday Dec 31");
  });
});

describe("Skippy reads the calendar", () => {
  it("says what day it is on his calendar and what is on, in his own time", async () => {
    const w = world([ev("a", "Gym with a friend", "2026-12-24T19:20:00Z", "2026-12-24T20:20:00Z", { location: "The gym" }), { id: "b", summary: "Trip", start: { date: "2026-12-26" }, end: { date: "2026-12-28" } }, { id: "c", status: "cancelled" }]);
    const got = await readText(w.deps);
    expect(got.ok).toBe(true);
    expect(got.text).toMatch(/^Now it is Wednesday Dec 23, 11:00 AM 2026 on his calendar \(America\/Denver\)\./);
    expect(got.text).toContain("Thursday Dec 24, 12:20 PM to 1:20 PM: Gym with a friend (at The gym)");
    expect(got.text).toContain("Saturday Dec 26, all day: Trip");
  });

  it("places a local stretch on the calendar's own clock", async () => {
    const w = world();
    await readText(w.deps, "2026-12-31T00:00", "2026-12-31T23:59");
    expect(w.asked.at(-1)!.searchParams.get("timeMin")).toBe("2026-12-31T07:00:00.000Z");
  });

  it("keeps his money and legal matters from the model: the time shows, the words don't", async () => {
    const w = world([ev("a", "Call the bank about the mortgage", "2026-12-24T17:00:00Z", "2026-12-24T17:30:00Z", { location: "Downtown" })]);
    const got = await readEvents(w.deps, NOW, NOW + 86_400_000 * 2);
    expect(got.ok && got.events[0]).toEqual({ id: "a", title: "Busy", start: "2026-12-24T10:00", end: "2026-12-24T10:30", allDay: false });
  });

  it("says how to connect when it isn't, and marks a refused grant", async () => {
    expect((await readText(world([], null).deps)).text).toMatch(/isn't connected yet.*Connect Google Calendar/);
    const w = world();
    w.deps.fetch = async () => Response.json({ error: "invalid_grant" }, { status: 400 });
    expect((await readText(w.deps)).text).toMatch(/Reconnect Google Calendar/);
    const off = world();
    const real = off.deps.fetch;
    off.deps.fetch = async (url, init) => (String(url).includes("/calendar/") ? Response.json({ error: { code: 403, status: "PERMISSION_DENIED", message: "Google Calendar API has not been used in project 1 before or it is disabled." } }, { status: 403 }) : real(url, init));
    expect((await readText(off.deps)).text).toMatch(/isn't switched on/);
  });
});

describe("Skippy adds an appointment", () => {
  it("adds it in the calendar's zone with the drive blocked on both sides, and names a clash", async () => {
    const w = world([ev("a", "Lunch", "2026-12-31T19:45:00Z", "2026-12-31T20:30:00Z")]);
    const got = await addText(w.deps, { title: "Haircut", start: "2026-12-31T13:00", minutes: 45, where: "The barber", travel: 30 });
    expect(w.posted).toEqual([
      { summary: "Haircut", start: { dateTime: "2026-12-31T13:00:00", timeZone: "America/Denver" }, end: { dateTime: "2026-12-31T13:45:00", timeZone: "America/Denver" }, location: "The barber" },
      { summary: "Drive to Haircut", start: { dateTime: "2026-12-31T12:30:00", timeZone: "America/Denver" }, end: { dateTime: "2026-12-31T13:00:00", timeZone: "America/Denver" } },
      { summary: "Drive back from Haircut", start: { dateTime: "2026-12-31T13:45:00", timeZone: "America/Denver" }, end: { dateTime: "2026-12-31T14:15:00", timeZone: "America/Denver" } },
    ]);
    expect(got).toEqual({ ok: true, text: 'Added "Haircut" on Thursday Dec 31, 1:00 PM to 1:45 PM. The drive is blocked from 12:30 PM and until 2:15 PM. It overlaps: Lunch (12:45 PM to 1:30 PM).' });
  });

  it("adds nothing without a real time, or for money and legal matters", async () => {
    const w = world();
    expect((await addText(w.deps, { title: "Haircut", start: "next Thursday" })).text).toMatch(/Nothing was added: start must be a local time/);
    expect((await addText(w.deps, { title: "Meet the lawyer about the lawsuit", start: "2026-12-31T13:00" })).text).toMatch(/Nothing was added: money and legal matters/);
    expect(w.posted).toEqual([]);
  });
});
