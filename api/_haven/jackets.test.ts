import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.js";
import { A_TURN, coversOf, isJacketKey, jacketKey, jacketsTried, jpegSize, printed, runJackets, withJackets, workOf } from "./jackets.js";
import type { Book } from "./libraryShape.js";

/** The tall covers (#1393). Every book here is made up. */

const book = (title: string, author = "Ann B. Oak"): Book => ({ id: title, source: "audible", title, subtitle: null, part: null, authors: author ? [author] : [], narrators: [], series: null, cover: null, minutes: null, percent: 0, left: null, finished: false, finishedAt: null, addedAt: null });
const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 0x11, 0, 0xff, 0xd9]);

function fake() {
  const files = new Map<string, { body: string | Uint8Array; etag: string }>();
  let v = 0;
  const blob = {
    kind: "azureblob",
    get: async (p: string) => (files.has(p) ? { stream: new Response(files.get(p)!.body as BodyInit).body!, etag: files.get(p)!.etag, contentType: "" } : null),
    etag: async (p: string) => files.get(p)?.etag ?? null,
    put: async (p: string, body: string | Uint8Array) => (files.set(p, { body, etag: `e${++v}` }), { pathname: p }),
    del: async (p: string) => void files.delete(p),
  } as unknown as BlobBackend;
  return { blob, files };
}
const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { "Content-Type": "application/json" } });

describe("the bookcase's tall covers", () => {
  it("knows a printed title, and makes one safe key for every edition of it", () => {
    expect(printed("The Long Road (Unabridged): A Novel")).toBe("The Long Road");
    expect(jacketKey(book("The Long Road: A Novel"))).toBe("the-long-road.oak");
    expect(isJacketKey(jacketKey(book("Été / ../x")))).toBe(true);
    expect(isJacketKey("../../secrets.x")).toBe(false);
  });
  it("takes only a book with this title and author, and English printed editions", () => {
    const docs = [{ key: "/works/OL1W", title: "Long Road Home", author_name: ["Ann Oak"] }, { key: "/works/OL2W", title: "The Long Road", author_name: ["Bo Ash"] }, { key: "/works/OL3W", title: "Long Road", author_name: ["Ann Oak"] }];
    expect(workOf(docs, "The Long Road", "Ann B. Oak")).toBe("/works/OL3W");
    expect(workOf([{ key: "/../x", title: "The Long Road", author_name: ["Oak"] }], "The Long Road", "Ann Oak")).toBeNull();
    const eng = [{ key: "/languages/eng" }];
    expect(coversOf([{ covers: [1], languages: [{ key: "/languages/spa" }] }, { covers: [2], physical_format: "Audio CD", languages: eng }, { covers: [3], languages: eng }, { covers: [-1, 4], physical_format: "Hardcover", languages: eng }, { covers: [5] }])).toEqual([4, 3, 5]);
    expect(jpegSize(jpeg(330, 500))).toEqual({ w: 330, h: 500 });
  });
  it("asks for the title and author alone, passes over a square cover, and keeps what it found", async () => {
    const { blob, files } = fake(), asked: string[] = [];
    const fetch = async (url: string) => {
      asked.push(url);
      if (url.includes("/search.json")) return json({ docs: [{ key: "/works/OL3W", title: "The Long Road", author_name: ["Ann Oak"] }] });
      if (url.includes("/editions.json")) return json({ entries: [{ covers: [7], physical_format: "hardcover" }, { covers: [8] }] });
      return new Response(url.includes("/7-L") ? jpeg(500, 500) : jpeg(330, 500));
    };
    const books = [book("The Long Road"), book("No Author", "")];
    expect(await runJackets({ blob, fetch, now: () => 1_000, pause: async () => {} }, books)).toBe(1);
    expect([...new URL(asked[0]!).searchParams.entries()]).toEqual([["title", "The Long Road"], ["author", "Ann B. Oak"], ["limit", "5"], ["fields", "key,title,author_name"]]);
    expect(files.has("haven/jackets/the-long-road.oak.jpg")).toBe(true);
    expect((await withJackets(blob, books)).map((b) => b.jacket)).toEqual(["/api/haven-library?jacket=the-long-road.oak", null]);
    // Settled: nothing is asked again.
    const n = asked.length;
    expect(await runJackets({ blob, fetch, now: () => 2_000, pause: async () => {} }, books)).toBe(0);
    expect(asked).toHaveLength(n);
  });
  it("does a few a turn, notes a book with none, and stops when the catalogue doesn't answer", async () => {
    const { blob } = fake(), many = Array.from({ length: 9 }, (_, i) => book(`Story ${i}`));
    let up = true;
    const deps = { blob, now: () => 5_000, pause: async () => {}, fetch: async () => (up ? json({ docs: [] }) : new Response("", { status: 503 })) };
    expect(await runJackets(deps, many)).toBe(A_TURN);
    expect(await jacketsTried(blob, many)).toBe(A_TURN);
    up = false;
    expect(await runJackets(deps, many)).toBe(0);
    up = true;
    expect(await runJackets(deps, many)).toBe(3);
  });
});
