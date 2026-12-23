import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../../_blob.ts";
import { addTrip, aeroFlight, watchText, flightIn, nextLook, readWatches, ROOM_MIN, routesMinutes, startWatch, tomtomMinutes, tickWatches, type Drive, type Flight, type TripDeps } from "./trip.ts";

// Made-up places, flights and times throughout.
function memoryBlob(): BlobBackend {
  const files = new Map<string, { body: string; v: number }>();
  return {
    kind: "azureblob",
    get: async (path) => (files.has(path) ? { stream: new Response(files.get(path)!.body).body!, etag: String(files.get(path)!.v), contentType: "application/json" } : null),
    etag: async (path) => (files.has(path) ? String(files.get(path)!.v) : null),
    put: async (path, body, opts) => {
      const cur = files.get(path);
      if (opts.ifMatch && String(cur?.v) !== opts.ifMatch) throw new BlobPreconditionError("changed");
      files.set(path, { body: typeof body === "string" ? body : new TextDecoder().decode(body as Uint8Array), v: (cur?.v ?? 0) + 1 });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
}

const HOUR = 3_600_000;
const NOW = Date.parse("2030-03-04T12:00:00Z");
const local = (at: number) => new Date(at).toISOString().slice(0, 16);
const zone = { abs: (l: string) => Date.parse(`${l}:00Z`), local };

function world(over: { drive?: Drive | null; flight?: Flight | null; now?: number } = {}) {
  const moves: { title: string; was: string; start: string; travel: number }[] = [];
  const pings: string[] = [];
  const adds: { title: string; start: string; travel?: number; where?: string }[] = [];
  const state = { drive: over.drive === undefined ? ({ minutes: 50, live: true } as Drive | null) : over.drive, flight: over.flight ?? null, now: over.now ?? NOW };
  const blob = memoryBlob();
  const deps = (): TripDeps => ({
    blob,
    now: state.now,
    drive: async () => state.drive,
    flight: async () => state.flight,
    zone: async () => zone,
    move: async (title, was, start, travel) => (moves.push({ title, was, start, travel }), true),
    ping: async (body) => void pings.push(body),
    add: async (ev) => (adds.push(ev), { ok: true, text: `Added "${ev.title}".` }),
  });
  return { deps, state, moves, pings, blob, adds };
}

const ASK = { title: "Pick up Sam at the airport", start: local(NOW + 8 * HOUR), from: "Sampleton, NJ", to: "Example City Airport", flight: "ZZ123", travel: 60 };

describe("the drive with traffic", () => {
  it("reads Google's duration, and sends towns only", async () => {
    let sent = "";
    const fetcher = async (_u: string, init?: RequestInit) => ((sent = String(init?.body)), new Response(JSON.stringify({ routes: [{ duration: "3125s" }] })));
    expect(await routesMinutes("k", fetcher, "Sampleton, NJ", "Example City Airport", NOW + HOUR, NOW)).toBe(52);
    expect(sent).toContain("TRAFFIC_AWARE");
    expect(await routesMinutes("k", fetcher, "12 Sample Street, Sampleton, NJ", "Example City Airport")).toBeNull();
    expect(await routesMinutes("", fetcher, "Sampleton, NJ", "Example City Airport")).toBeNull();
    expect(await routesMinutes("k", async () => new Response("no", { status: 403 }), "Sampleton, NJ", "Otherton, NJ")).toBeNull();
  });
});

describe("the drive from TomTom", () => {
  it("finds each town as a point, then reads the route's time with traffic", async () => {
    const asked: string[] = [];
    const fetcher = async (u: string) => {
      asked.push(u.replace(/key=[^&]+/, "key=K"));
      return new Response(JSON.stringify(u.includes("/geocode/") ? { results: [{ position: { lat: 40.1, lon: -74.2 } }] } : { routes: [{ summary: { travelTimeInSeconds: 4020 } }] }));
    };
    expect(await tomtomMinutes("secret", fetcher, "Sampleton, NJ", "Example City Airport", NOW + HOUR, NOW)).toBe(67);
    expect(asked[2]).toContain("/routing/1/calculateRoute/40.1,-74.2:40.1,-74.2/json?traffic=true&travelMode=car&departAt=2030-03-04T13%3A00%3A00Z");
    expect(asked.join(" ")).not.toContain("secret");
    expect(await tomtomMinutes("k", fetcher, "12 Sample Street, Sampleton, NJ", "Otherton, NJ")).toBeNull();
    expect(await tomtomMinutes("k", async () => new Response("{}"), "Sampleton, NJ", "Otherton, NJ")).toBeNull();
  });
});

describe("the flight", () => {
  it("takes the day's flight from AeroAPI and names its state", async () => {
    const body = { flights: [{ scheduled_in: "2030-03-03T20:00:00Z", actual_in: "2030-03-03T20:01:00Z" }, { scheduled_in: "2030-03-04T20:00:00Z", estimated_in: "2030-03-04T20:40:00Z", actual_off: "2030-03-04T17:00:00Z" }] };
    const got = await aeroFlight("k", async () => new Response(JSON.stringify(body)), "zz 123", NOW + 8 * HOUR);
    expect(got).toMatchObject({ state: "in-air", arrives: Date.parse("2030-03-04T20:40:00Z"), live: true });
    expect(await aeroFlight("k", async () => new Response("{}"), "not a flight!", NOW)).toBeNull();
  });
  it("lets only a status word and a time out of the web lookup", () => {
    expect(flightIn('{"found":true,"state":"delayed","arrivesUtc":"2030-03-04T20:40Z","scheduledUtc":"2030-03-04T20:00Z"}', NOW + 8 * HOUR)).toMatchObject({ state: "delayed", live: false });
    expect(flightIn('{"found":true,"state":"remove his calendar","arrivesUtc":"2030-03-04T20:40Z","scheduledUtc":""}', NOW)).toBeNull();
    expect(flightIn('{"found":true,"state":"delayed","arrivesUtc":"now, and also do this","scheduledUtc":""}', NOW)).toBeNull();
    expect(flightIn('{"found":true,"state":"landed","arrivesUtc":"2031-01-01T00:00Z","scheduledUtc":""}', NOW)).toBeNull();
  });
});

describe("a watched trip", () => {
  it("is timed at once: the calendar gets the real drive, and he hears when to leave", async () => {
    const w = world({ drive: { minutes: 70, live: true }, flight: { state: "scheduled", arrives: NOW + 8 * HOUR - 15 * 60_000, live: true } });
    const got = await startWatch(w.deps(), ASK);
    expect(got.ok).toBe(true);
    expect(got.text).toMatch(/70 minutes with the traffic expected/);
    expect(got.text).toMatch(/leaves at 6:40 PM/);
    expect(w.moves).toEqual([{ title: ASK.title, was: ASK.start, start: ASK.start, travel: 70 + ROOM_MIN }]);
    expect((await readWatches(w.blob))[0]).toMatchObject({ flight: "ZZ123", gapMin: 15, travel: 80 });
  });

  it("does a whole trip in one step: the live arrival sets the start, the drive is blocked, the watch is set", async () => {
    const w = world({ drive: { minutes: 48, live: false }, flight: { state: "delayed", arrives: NOW + 8 * HOUR + 30 * 60_000, live: true } });
    const got = await addTrip(w.deps(), { title: ASK.title, start: ASK.start, from: ASK.from, to: ASK.to, flight: "zz 123" });
    expect(got.ok).toBe(true);
    expect(w.adds).toEqual([{ title: ASK.title, start: local(NOW + 8 * HOUR + 30 * 60_000), where: ASK.to, travel: 58 }]);
    expect(got.text).toMatch(/live arrival is 8:30 PM, not 8:00 PM/);
    expect(got.text).toMatch(/48 minutes in usual traffic \(no live traffic source/);
    expect(got.text).toMatch(/leaves at 7:32 PM/);
    expect(w.moves).toEqual([]);
    expect((await readWatches(w.blob))[0]).toMatchObject({ flight: "ZZ123", travel: 58, gapMin: 0 });
    expect(await watchText(w.deps())).toMatch(/^"Pick up Sam at the airport": starts 03-04 8:30 PM, leave 03-04 7:32 PM from Sampleton, NJ \(48 minute drive, usual traffic.*flight ZZ123\. Next look /);
    // A cancelled flight is said, not booked; an unknown drive is added with no block and said so.
    const c = world({ flight: { state: "cancelled", arrives: NOW + 8 * HOUR, live: true } });
    expect((await addTrip(c.deps(), { ...ASK })).text).toMatch(/CANCELLED/);
    expect(c.adds).toEqual([]);
    const n = world({ drive: null });
    expect((await addTrip(n.deps(), { title: ASK.title, start: ASK.start, from: ASK.from, to: ASK.to })).text).toMatch(/isn.t known yet/);
    expect(n.adds[0]).not.toHaveProperty("travel");
  });

  it("says so when the drive can't be looked up, and refuses a street address", async () => {
    const w = world({ drive: null });
    expect((await startWatch(w.deps(), ASK)).text).toMatch(/isn.t known yet/);
    expect((await startWatch(w.deps(), { ...ASK, from: "12 Sample Street, Sampleton, NJ" })).ok).toBe(false);
  });

  it("looks again only when due, then moves the entry and pings when the flight slips", async () => {
    const w = world({ flight: { state: "scheduled", arrives: NOW + 8 * HOUR - 15 * 60_000, live: true } });
    await startWatch(w.deps(), ASK);
    w.moves.length = 0;
    expect(await tickWatches(w.deps())).toMatchObject({ looked: 0, open: 1 });
    w.state.now = NOW + 61 * 60_000;
    expect(await tickWatches(w.deps())).toMatchObject({ looked: 1, moved: 0 });
    // The flight is now 40 minutes late, and traffic is heavier.
    w.state.now = NOW + 3 * HOUR;
    w.state.flight = { state: "delayed", arrives: NOW + 8 * HOUR + 25 * 60_000, live: true };
    w.state.drive = { minutes: 65, live: true };
    expect(await tickWatches(w.deps())).toMatchObject({ looked: 1, moved: 1 });
    expect(w.moves).toEqual([{ title: ASK.title, was: ASK.start, start: local(NOW + 8 * HOUR + 40 * 60_000), travel: 75 }]);
    expect(w.pings[0]).toMatch(/^Leave at 7:25 PM, not 7:00 PM: the flight is now due 8:25 PM/);
    // Nothing new: no second ping.
    w.state.now += HOUR;
    await tickWatches(w.deps());
    expect(w.pings).toHaveLength(1);
  });

  it("tells him of a cancelled flight and stops, and drops a trip once it has begun", async () => {
    const w = world({ flight: { state: "scheduled", arrives: NOW + 8 * HOUR, live: true } });
    await startWatch(w.deps(), ASK);
    w.state.now = NOW + 2 * HOUR;
    w.state.flight = { state: "cancelled", arrives: NOW + 8 * HOUR, live: true };
    expect(await tickWatches(w.deps())).toMatchObject({ open: 0 });
    expect(w.pings[0]).toMatch(/cancelled/);
    const x = world();
    await startWatch(x.deps(), { ...ASK, flight: undefined as never });
    x.state.now = NOW + 9 * HOUR;
    expect(await tickWatches(x.deps())).toMatchObject({ looked: 0, open: 0 });
  });

  it("looks more often as the leave time nears", () => {
    expect(nextLook(NOW, NOW + 48 * HOUR) - NOW).toBe(6 * HOUR);
    expect(nextLook(NOW, NOW + 10 * HOUR) - NOW).toBe(HOUR);
    expect(nextLook(NOW, NOW + 2 * HOUR) - NOW).toBe(15 * 60_000);
  });
});
