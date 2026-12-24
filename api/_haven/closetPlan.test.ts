import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { ClosetStore, readPlan, readTidy } from "./closet.ts";
import { planOf, tidied, tripOf } from "./closetPlan.ts";
import { readItem, type ClosetItem } from "./closetShape.ts";
import type { CalEvent } from "./google/calendar.ts";
import { addLook, savedLooks } from "./looks.ts";

function memoryBlob(): BlobBackend {
  const files = new Map<string, string>();
  const tags = new Map<string, number>();
  let n = 1;
  return {
    kind: "azureblob",
    get: async (path) => (files.has(path) ? { stream: new Response(files.get(path)!).body!, etag: String(tags.get(path)), contentType: "application/json" } : null),
    etag: async (path) => (files.has(path) ? String(tags.get(path)) : null),
    put: async (path, body, opts) => {
      if (opts.ifMatch && opts.ifMatch !== String(tags.get(path))) throw new BlobPreconditionError("changed");
      files.set(path, String(body));
      tags.set(path, n++);
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  } as BlobBackend;
}

/** Every piece, event and place here is made up. */
const at = (title: string, start: string, end = start): CalEvent => ({ id: title, title, start, end, allDay: start.length === 10 });
const piece = (n: number, more: Partial<ClosetItem> = {}) => readItem({ id: `piece000${n}`, name: `Piece ${n}`, added: "2026-12-01T00:00:00Z", updated: "2026-12-10T00:00:00Z", ...more })!;

describe("what the closet works out by itself", () => {
  it("dresses for the dressiest thing on the day", () => {
    const events = [at("Team standup on Zoom meeting", "2026-12-30T09:00"), at("Dinner with Sam", "2026-12-30T19:00", "2026-12-30T21:00"), at("Wedding of A and B", "2026-12-31", "2027-01-01"), at("Buy dinner things", "2027-01-02T10:00")];
    expect(planOf(events, "2026-12-30")).toEqual({ occasion: "smart", what: "Dinner with Sam", at: "19:00" });
    expect(planOf(events, "2026-12-31")).toEqual({ occasion: "dressy", what: "Wedding of A and B" });
    // A whole-day event ends the morning after it, so New Year's Day is free, and an errand isn't an occasion.
    expect(planOf(events, "2027-01-01")).toBeNull();
    expect(planOf(events, "2027-01-02")).toBeNull();
  });

  it("finds the next trip away from home", () => {
    const today = "2026-12-24";
    expect(tripOf([at("Flight to Denver", "2026-12-26T08:00"), at("Trip to Lisbon", "2027-01-10", "2027-01-15")], today, "Denver")).toEqual({ what: "Trip to Lisbon", place: "Lisbon", from: "2027-01-10", to: "2027-01-14" });
    expect(tripOf([at("Flight UA 12 to Austin, TX", "2027-01-05T08:00"), at("Flight to Denver", "2027-01-08T18:00")], today, "Denver")).toMatchObject({ place: "Austin, TX", from: "2027-01-05", to: "2027-01-08" });
    expect(tripOf([at("Flight to DEN", "2026-12-26T08:00"), at("Trip to the dentist", "2026-12-28", "2026-12-30")], today, "Denver")).toBeNull();
  });

  it("logs a laid-out outfit once its day is over, and brings the wash back", () => {
    const c = { v: 1 as const, items: [piece(1), piece(2), piece(3, { wash: true, washed: "2026-12-20" }), piece(4, { wash: true, washed: "2026-12-23" })] };
    const look = { id: "a".repeat(12), items: ["piece0001", "piece0002"], added: "", day: "2026-12-23" };
    const got = tidied(c, [look], "2026-12-24")!.items;
    expect(got.map((i) => i.worn)).toEqual([["2026-12-23"], ["2026-12-23"], [], []]);
    expect(got.map((i) => !!i.wash)).toEqual([false, false, false, true]);
    expect(tidied({ ...c, items: c.items.slice(0, 2) }, [{ ...look, day: "2026-12-24" }], "2026-12-24")).toBeNull();
    // What he logged himself stands.
    expect(tidied({ ...c, items: [piece(1), piece(2), piece(3, { worn: ["2026-12-23"] })] }, [look], "2026-12-24")).toBeNull();
  });

  it("does it once, when the closet is opened", async () => {
    const store = new ClosetStore(memoryBlob());
    await store.change((c) => ({ next: { ...c, items: [piece(1), piece(2)] }, result: null }));
    await addLook(store.blob, ["piece0001", "piece0002"], Date.parse("2026-12-23T03:00:00Z"), "2026-12-23");
    const got = await readTidy(store, Date.parse("2026-12-24T18:00:00Z"));
    expect(got.closet.items.map((i) => i.worn)).toEqual([["2026-12-23"], ["2026-12-23"]]);
    expect(got.looks).toEqual([]);
    expect(await savedLooks(store.blob)).toEqual([]);
    expect((await store.read()).items[0]!.worn).toEqual(["2026-12-23"]);
  });

  it("says nothing when the calendar isn't connected", async () => {
    const none = { today: null, tomorrow: null, trip: null };
    expect(await readPlan({ homeWeather: async () => null }, Date.now())).toEqual(none);
    expect(await readPlan({ homeWeather: async () => null, calendar: async () => ({ ok: false, why: "refused" }) }, Date.now())).toEqual(none);
  });
});
