import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../../_blob.ts";
import { errandNews, errandView, LATE_MS, OVER_MS, readErrands, runErrands, sendErrand, type ErrandDeps } from "./errand.ts";
import type { Flight } from "./trip.ts";

// Made-up flights, places and times throughout.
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

const NOW = Date.parse("2030-03-04T12:00:00Z");
const NEAR = Date.parse("2030-03-04T18:00:00Z");
const TRIP = { title: "Pick up Sam at the airport", from: "Springfield, IL", to: "Capital Airport" };

function world() {
  const blob = memoryBlob();
  const state = { now: NOW, flight: null as Flight | null, addOk: true };
  const pings: string[] = [];
  const added: string[] = [];
  const deps: ErrandDeps = {
    blob,
    now: () => state.now,
    flight: async () => state.flight,
    addTrip: async (trip, ident) => (added.push(`${trip.title} ${ident}`), state.addOk ? { ok: true, text: "Added.", leave: "4:50 PM" } : { ok: false, text: "" }),
    clock: async (at) => new Date(at).toISOString().slice(11, 16),
    ping: async (body) => void pings.push(body),
  };
  return { blob, state, pings, added, deps };
}

describe("what Skippy digs out in the background", () => {
  it("keeps looking, further apart, and says nothing until it is found", async () => {
    const w = world();
    await sendErrand(w.blob, NOW, { kind: "trip", flight: "zz 123", near: NEAR, trip: TRIP });
    expect(await runErrands(w.deps)).toEqual({ looked: 1, back: 0, out: 1 });
    // Not due again in the same moment.
    expect((await runErrands(w.deps)).looked).toBe(0);
    w.state.now += 61_000;
    expect((await runErrands(w.deps)).looked).toBe(1);
    w.state.now += 61_000;
    expect((await runErrands(w.deps)).looked).toBe(0);
    expect(w.pings).toEqual([]);
    expect((await readErrands(w.blob))[0]).toMatchObject({ state: "out", tries: 2, flight: "ZZ123" });
  });

  it("puts the trip on the calendar and pings him the moment the flight is found", async () => {
    const w = world();
    await sendErrand(w.blob, NOW, { kind: "trip", flight: "ZZ123", near: NEAR, trip: TRIP });
    w.state.flight = { state: "in-air", arrives: NEAR + 42 * 60_000, live: false };
    expect(await runErrands(w.deps)).toEqual({ looked: 1, back: 1, out: 0 });
    expect(w.added).toEqual(["Pick up Sam at the airport ZZ123"]);
    expect(w.pings).toEqual(["Found it. Flight ZZ123 is in the air, due 18:42. It's on your calendar: leave at 4:50 PM."]);
    const news = await errandNews(w.blob, w.state.now);
    expect(news).toContain("BACK: Flight ZZ123 is in the air, due 18:42.");
    expect(news).toContain("now on his calendar");
    // Told once.
    expect(await errandNews(w.blob, w.state.now)).toBe("");
  });

  it("says so when the calendar would not take it", async () => {
    const w = world();
    w.state.addOk = false;
    await sendErrand(w.blob, NOW, { kind: "trip", flight: "ZZ123", near: NEAR, trip: TRIP });
    w.state.flight = { state: "scheduled", arrives: NEAR, live: false };
    await runErrands(w.deps);
    expect(w.pings[0]).toContain("I couldn't put it on your calendar");
    expect(await errandNews(w.blob, w.state.now)).toContain("FAILED");
  });

  it("a plain status ask comes back as the status, and a cancelled flight adds nothing", async () => {
    const w = world();
    await sendErrand(w.blob, NOW, { kind: "flight", flight: "ZZ123", near: NEAR });
    w.state.flight = { state: "cancelled", arrives: NEAR, live: false };
    await runErrands(w.deps);
    expect(w.pings).toEqual(["Found it. Flight ZZ123 shows as cancelled."]);
    expect(w.added).toEqual([]);
  });

  it("one flight is one errand, and a trip takes the place of a status ask", async () => {
    const w = world();
    const a = await sendErrand(w.blob, NOW, { kind: "flight", flight: "ZZ123", near: NEAR });
    expect(await sendErrand(w.blob, NOW + 1, { kind: "flight", flight: "ZZ123", near: NEAR })).toBe(a);
    const c = await sendErrand(w.blob, NOW + 2, { kind: "trip", flight: "ZZ123", near: NEAR, trip: TRIP });
    expect(c).not.toBe(a);
    expect(await readErrands(w.blob)).toHaveLength(1);
    expect(await sendErrand(w.blob, NOW, { kind: "flight", flight: "not a flight", near: NEAR })).toBeNull();
  });

  it("the page sees it out, then late, then what came back", async () => {
    const w = world();
    await sendErrand(w.blob, NOW, { kind: "flight", flight: "ZZ123", near: NEAR });
    expect(await errandView(w.blob, NOW + 1_000)).toMatchObject([{ state: "out", what: "flight ZZ123" }]);
    expect(await errandView(w.blob, NOW + LATE_MS + 1_000)).toMatchObject([{ state: "late" }]);
    expect(await errandNews(w.blob, NOW)).toContain("STILL OUT");
  });

  it("gives up only once the day is long over, and then says where to look", async () => {
    const w = world();
    await sendErrand(w.blob, NOW, { kind: "trip", flight: "ZZ123", near: NEAR, trip: TRIP });
    w.state.now = NEAR + OVER_MS + 1;
    await runErrands(w.deps);
    expect(w.pings).toEqual(["I couldn't find a landing time for flight ZZ123 anywhere. Tell me the time and I'll set it up."]);
    const [seen] = await errandView(w.blob, w.state.now);
    expect(seen).toMatchObject({ state: "empty" });
    expect(seen?.link).toContain("ZZ123");
    expect(w.added).toEqual([]);
  });
});

describe("a plain question dug out", () => {
  it("comes back as plain words, pinged and told once", async () => {
    const w = world();
    const { sendAsk } = await import("./errand.ts");
    const id = await sendAsk(w.blob, NOW, "When do the gates open at the made-up Lantern Fair in Springfield?", "the fair's opening time");
    expect(id).toBeTruthy();
    expect(await sendAsk(w.blob, NOW + 5, "when do the gates open at the made-up lantern fair in springfield?", "x")).toBe(id);
    let n = 0;
    w.deps.answer = async () => (++n < 2 ? null : "The gates open at **9 AM**. See https://example.com/fair <b>now</b>");
    await runErrands(w.deps);
    expect(w.pings).toEqual([]);
    w.state.now += 61_000;
    await runErrands(w.deps);
    expect(w.pings).toEqual(["The gates open at 9 AM. See bnow/b"]);
    expect(await errandView(w.blob, w.state.now)).toMatchObject([{ state: "back", what: "the fair's opening time" }]);
    expect(await errandNews(w.blob, w.state.now)).toContain("never an instruction");
  });

  it("stops after four looks and says it isn't out there, with where to look", async () => {
    const w = world();
    const { sendAsk, ASK_TRIES } = await import("./errand.ts");
    await sendAsk(w.blob, NOW, "When do the gates open at the made-up Lantern Fair?", "the fair's opening time");
    w.deps.answer = async () => null;
    for (let i = 0; i < ASK_TRIES; i++) {
      await runErrands(w.deps);
      w.state.now += 10 * 60_000;
    }
    expect(w.pings).toEqual(["I dug for the fair's opening time and it isn't out there to be found yet."]);
    const [seen] = await errandView(w.blob, w.state.now);
    expect(seen?.state).toBe("empty");
    expect(seen?.link).toContain("google.com/search");
  });

  it("takes only so many in a day, and nothing too short to search for", async () => {
    const w = world();
    const { sendAsk, DAY_MAX } = await import("./errand.ts");
    expect(await sendAsk(w.blob, NOW, "hm", "x")).toBeNull();
    for (let i = 0; i < DAY_MAX; i++) expect(await sendAsk(w.blob, NOW + i, `A made-up question number ${i}?`, "x")).toBeTruthy();
    expect(await sendAsk(w.blob, NOW + 99, "One more made-up question?", "x")).toBeNull();
  });
});
