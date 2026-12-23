import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.js";
import { HOME_STORE } from "../_home/route.js";
import { addPlace, lookUp, mapText } from "./places.js";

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

  it("tells the places, the last visit and the suggestions, and never the home", () => {
    const at = 1;
    const said = mapText({
      "place:home": { at, v: { n: "Home", la: 1, ln: 1 } },
      "place:a": { at, v: { n: "Sample Market", la: 1, ln: 1, been: ["2026-12-01", "2026-11-02"], t: "the \"good\" bread" } },
      "place:b": { at, v: { n: "Sample Clinic", la: 1, ln: 1, s: "email" } },
      "memory:c": { at, v: { n: "First snow", d: "2026-11-05", la: 1, ln: 1 } },
    });
    expect(said).toContain(`"Sample Market": 2 visits, last 2026-12-01; his note: "the 'good' bread"`);
    expect(said).toContain(`dismiss: "Sample Clinic"`);
    expect(said).toContain(`"First snow" (2026-11-05)`);
    expect(said).not.toContain("Home");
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
