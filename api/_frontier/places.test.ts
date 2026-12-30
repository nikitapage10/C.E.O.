import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.js";
import { HOME_STORE } from "../_home/route.js";
import { addPlace, keepMemory, lookUp, mapText, toldOf, type Told } from "./places.js";

const NOW = Date.UTC(2026, 11, 23, 18);
function memory(start: unknown = {}) {
  let body = JSON.stringify(start), etag = 1;
  const blob = {
    etag: async () => String(etag),
    get: async () => ({ stream: new Response(body).body!, etag: String(etag) }),
    put: async (path: string, b: string) => {
      expect(path).toBe(HOME_STORE);
      body = b;
      etag++;
      return { etag: String(etag) };
    },
  } as unknown as BlobBackend;
  return { blob, items: () => (JSON.parse(body) as { items: Record<string, { v: Record<string, unknown> }> }).items };
}
const HIT = { name: "Sample Museum", line: "Sample Museum, Denver", lat: 39.7372, lng: -104.9893 };

describe("Skippy's side of Frontier", () => {
  it("saves a place, and a second time adds the note and the visit to the same one", async () => {
    const m = memory();
    expect(await addPlace(m.blob, HIT, { note: "the top floor" }, NOW)).toBe("new");
    expect(await addPlace(m.blob, HIT, { note: "go on a weekday", been: true }, NOW + 5)).toBe("had");
    const all = Object.values(m.items());
    expect(all).toHaveLength(1);
    expect(all[0]!.v).toMatchObject({ n: "Sample Museum", t: "the top floor\ngo on a weekday", been: ["2026-12-23"] });
  });

  it("tells the places, the last visit and the journal, and never the home", () => {
    const at = 1;
    const said = mapText({
      "place:home": { at, v: { n: "Home", la: 1, ln: 1 } },
      "place:a": { at, v: { n: "Sample Market", la: 1, ln: 1, been: ["2026-12-01", "2026-11-02"], t: "the \"good\" bread" } },
      "trip:t": { at, v: { n: "Sample City", st: "Past", from: "2019-07-01", to: "2019-07-04" } },
      "memory:d": { at, v: { n: "Sample Band", d: "2019-07-02", la: 1, ln: 1, v: "Sample Hall", tr: "t", t: "loud" } },
      "memory:c": { at, v: { n: "First snow", d: "2026-11-05", la: 1, ln: 1 } },
    });
    expect(said).toContain(`"Sample Market": 2 visits, last 2026-12-01; his note: "the 'good' bread"`);
    expect(said).toContain(`2026-11-05: "First snow"`);
    expect(said).not.toContain("Home");
    const only = (about: string) => mapText({ "place:a": { at, v: { n: "Sample Market", la: 1, ln: 1 } }, "memory:c": { at, v: { n: "First snow", d: "2026-11-05", la: 1, ln: 1 } }, "trip:t": { at, v: { n: "Lisbon", st: "Past", from: "2019-07-01", to: "2019-07-04" } }, "memory:d": { at, v: { n: "Sample Band", d: "2019-07-02", la: 1, ln: 1, v: "Sample Hall", tr: "t", t: "loud" } } }, about);
    expect(only("2019")).toContain(`2019-07-02: "Sample Band" at "Sample Hall", on "Lisbon"; his words: "loud"`);
    expect(only("trip in Lisbon")).toContain("Sample Band");
    expect(only("2019")).not.toContain("First snow");
    expect(only("Tokyo")).toContain("Nothing on his map");
  });

  it("writes down a memory he tells: on the moment already there, on the trip he was on, or asks where", async () => {
    const at = 1, m = memory({ items: {
      "trip:t": { at, v: { n: "Sample City", st: "Past", from: "2019-07-01", to: "2019-07-04" } },
      "place:p": { at, v: { n: "Sample City", la: 10, ln: 10, tr: "t" } },
      "memory:stay": { at, v: { n: "Grand Sample Hotel", d: "2019-07-01", e: "2019-07-04", la: 10, ln: 10, s: 1 } },
      "memory:band": { at, v: { n: "Sample Band", d: "2019-07-02", la: 10.01, ln: 10, v: "Sample Hall", s: 1 } },
    } });
    const told = (x: Partial<Told>): Told => ({ what: "x", day: "2019-07-02", place: "", words: "", ...x });
    expect(await keepMemory(m.blob, told({ what: "Sample Band show", words: "Best night of the year." }), null, NOW)).toEqual({ state: "had", n: "Sample Band", d: "2019-07-02", at: "Sample Hall" });
    expect(m.items()["memory:band"]!.v).toMatchObject({ t: "Best night of the year.", s: 1 });
    expect(await keepMemory(m.blob, told({ what: "Swam in the sea", day: "2019-07-03" }), null, NOW)).toEqual({ state: "new", n: "Swam in the sea", d: "2019-07-03", at: "Sample City" });
    expect(Object.values(m.items()).find((x) => x.v.n === "Swam in the sea")!.v).toMatchObject({ tr: "t", la: 10 });
    expect(await keepMemory(m.blob, told({ what: "Met Sam", day: "2020-01-02" }), null, NOW)).toBe("where");
    expect(await keepMemory(m.blob, told({ what: "Met Sam", day: "2020-01-02" }), HIT, NOW + 5)).toMatchObject({ state: "new", at: "Sample Museum" });
  });

  it("asks for the day when he gave none, and leaves what is still to come to his calendar", () => {
    expect(toldOf({ what: "Dinner", day: "2026-12" }, NOW)).toMatch(/Which day/);
    expect(toldOf({ what: "Dinner", day: "2026-02-31" }, NOW)).toMatch(/Which day/);
    expect(toldOf({ what: "Dinner", day: "2027-01-05" }, NOW)).toMatch(/hasn't come/);
    expect(toldOf({ what: "Dinner", day: "2026-12-23" }, NOW)).toMatchObject({ what: "Dinner" });
  });

  it("looks a name up, and says so when nothing answers", async () => {
    const asked: string[] = [];
    const f = (async (u: string) => (asked.push(u), Response.json([{ lat: "39.7", lon: "-104.9", name: "Sample", display_name: "Sample, Denver" }]))) as unknown as typeof fetch;
    expect(await lookUp("  Sample, Denver ", f)).toEqual({ name: "Sample", line: "Sample, Denver", lat: 39.7, lng: -104.9 });
    expect(new URL(asked[0]!).searchParams.get("q")).toBe("Sample, Denver");
    expect(await lookUp("x", (async () => Response.json([])) as unknown as typeof fetch)).toBeNull();
    expect(await lookUp("x", (async () => { throw new Error("down"); }) as unknown as typeof fetch)).toBeNull();
  });
});
