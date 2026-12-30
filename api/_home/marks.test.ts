import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.js";
import { dropFelt, feltOf, feltText, keepFelt } from "./feel.js";
import { markFor, marksOf } from "./marks.js";
import { mergeItem, readItems } from "./shape.js";

const NOW = Date.parse("2026-12-30T23:30:00Z"); // 4:30 PM in Denver
function memoryBlob(): BlobBackend & { json: () => { items?: unknown } } {
  let body: string | null = null, n = 0;
  return {
    json: () => JSON.parse(body ?? "{}") as { items?: unknown },
    etag: async () => (body === null ? null : `e${n}`),
    get: async () => (body === null ? null : { stream: new Response(body).body! }),
    put: async (_p: string, b: string) => ((body = b), n++, {}),
  } as unknown as BlobBackend & { json: () => { items?: unknown } };
}

describe("marks on the line", () => {
  it("keeps only what can be a mark, and only a word that fits its way", () => {
    expect(marksOf({ m: { a: { u: 0.6, t: 19.5, n: "Dinner", w: "fun" }, b: { u: -0.5, t: 17, w: "Fun" }, c: null, d: { u: 0, t: 3 }, e: { u: 2, t: 3 }, f: { u: 1, t: 30 } } })).toEqual({ a: { u: 0.6, t: 19.5, n: "Dinner", w: "Fun" }, b: { u: -0.5, t: 17 } });
    expect(marksOf(undefined)).toEqual({});
  });
  it("merges two devices mark by mark, and habits stay as they were", () => {
    const got = mergeItem("day:2026-12-30", { v: { h: { water: 3 }, m: { a: { u: 1, t: 9 } } }, at: 1 }, { v: { m: { b: { u: -1, t: 10 }, a: null } }, at: 2 });
    expect(got.v).toEqual({ h: { water: 3 }, m: { a: null, b: { u: -1, t: 10 } } });
    expect(mergeItem("day:2026-12-30", { v: { h: { x: 1 } }, at: 1 }, { v: { mood: 2 }, at: 2 }).v).toEqual({ h: { x: 1 }, mood: 2 });
  });
  it("gives a told mark to the plan it is about", () => {
    const m = marksOf({ m: { s1020: { u: -0.7, t: 17, n: "label call" }, "g-1": { u: 0.4, t: 12 } } });
    expect(markFor(m, { id: "g-2", n: "Call with the label", a: 17, b: 17.75 })?.[0]).toBe("s1020");
    expect(markFor(m, { id: "g-3", n: "Call with the label", a: 9, b: 10 })).toBeNull();
    expect(markFor(m, { id: "g-1", n: "Lunch", a: 12, b: 13 })?.[1].u).toBe(0.4);
  });
});

describe("telling Skippy", () => {
  it("reads what he said, and refuses what hasn't happened", () => {
    expect(feltOf({ way: "took", what: "Call with the label", at: "15:00", word: "Tense" }, NOW)).toEqual({ day: "2026-12-30", mark: { u: -0.7, t: 15, n: "Call with the label", w: "Tense" } });
    expect(feltOf({ way: "gave", what: "Dinner", yesterday: true, word: "Sad" }, NOW)).toEqual({ day: "2026-12-29", mark: { u: 0.7, t: 20, n: "Dinner" } });
    expect(feltOf({ way: "gave", at: "19:30" }, NOW)).toMatch(/hasn't happened/);
    expect(feltOf({ what: "x" }, NOW)).toMatch(/gave or one that took/);
  });
  it("saves it, reads it back and takes it off", async () => {
    const blob = memoryBlob(), felt = feltOf({ way: "took", what: "Call", at: "15:00" }, NOW);
    if (typeof felt === "string") throw new Error(felt);
    expect(await keepFelt(blob, felt, NOW)).toBe(true);
    expect(feltText(readItems(blob.json().items, NOW), NOW)).toContain('Today: "Call" took something out of him.');
    expect((await dropFelt(blob, NOW + 1))?.n).toBe("Call");
    expect(feltText(readItems(blob.json().items, NOW), NOW)).toMatch(/hasn't marked/);
    expect(await dropFelt(blob, NOW + 2)).toBeNull();
  });
});
