import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.js";
import type { Book } from "./libraryShape.js";
import { PREVIEW_SYSTEM, SAY_MAX, previewOf, spoken, type PreviewDeps } from "./preview.js";

/** Skippy's introductions (#1393). The book here is made up. */

const book: Book = { id: "B000000001", source: "audible", title: "The Glass Engine", subtitle: null, part: null, authors: ["A. Writer"], narrators: [], series: null, cover: null, about: "An engine made of glass.", minutes: 60, percent: 0, left: null, finished: false, finishedAt: null, addedAt: null };
const usage = { input_tokens: 400, output_tokens: 60 } as never;

function deps(more: Partial<PreviewDeps> = {}) {
  const files = new Map<string, Uint8Array>(), did = { asked: [] as string[], spoke: 0, paid: 0 };
  const blob = {
    kind: "azureblob",
    get: async (p: string) => (files.has(p) ? { stream: new Response(files.get(p) as Uint8Array<ArrayBuffer>).body!, etag: "e", contentType: "x" } : null),
    etag: async () => "e",
    put: async (p: string, b: string | Uint8Array) => (files.set(p, typeof b === "string" ? new TextEncoder().encode(b) : b), { pathname: p }),
    del: async () => undefined,
  } as unknown as BlobBackend;
  const d: PreviewDeps = {
    blob,
    ask: async (_, user) => (did.asked.push(user), { text: "Behold, monkeys! A glass engine. What could go wrong?", usage }),
    budget: { fits: async () => true, add: async (_, usd) => void (did.paid += usd) },
    speak: async () => (did.spoke++, new Uint8Array([1, 2, 3])),
    ...more,
  };
  return { d, did };
}

describe("Skippy's introduction to a book", () => {
  it("is written and spoken once, then kept", async () => {
    const { d, did } = deps();
    const first = await previewOf(d, book);
    expect(first).toEqual({ say: "A glass engine. What could go wrong?", audio: "AQID" });
    expect(await previewOf(d, book)).toEqual(first);
    expect(did).toMatchObject({ spoke: 1 });
    expect(did.asked).toHaveLength(1);
    expect(did.asked[0]).toContain("The Glass Engine");
    expect(did.paid).toBeGreaterThan(0);
  });
  it("tells him which book of a series it is", async () => {
    const { d, did } = deps();
    await previewOf(d, { ...book, series: { name: "The Glass Wars", at: "3" } });
    expect(did.asked[0]).toContain("Series: The Glass Wars, book 3");
    expect(PREVIEW_SYSTEM).toContain("tell what happens in this one");
  });
  it("tells the books he is in as his own story", async () => {
    const systems: string[] = [], { d } = deps({ ask: async (system) => (systems.push(system), { text: "I saved everyone.", usage }) });
    await previewOf(d, { ...book, id: "B000000002", about: "An ancient AI called Skippy meets a monkey." });
    await previewOf(d, book);
    expect(systems[0]).toContain("first person");
    expect(systems[1]).not.toContain("first person");
  });
  it("keeps the words when the voice can't be had, and tries the voice again", async () => {
    const { d, did } = deps({ speak: async () => null });
    expect(await previewOf(d, book)).toMatchObject({ audio: null });
    expect(await previewOf({ ...d, speak: async () => new Uint8Array([9]) }, book)).toMatchObject({ audio: "CQ==" });
    expect(did.asked).toHaveLength(1);
  });
  it("says nothing past the cap, without a key, or when a call fails", async () => {
    expect(await previewOf(deps({ budget: { fits: async () => false, add: async () => undefined } }).d, book)).toBeNull();
    expect(await previewOf(deps({ ask: null }).d, book)).toBeNull();
    expect(await previewOf(deps({ ask: async () => Promise.reject(new Error("down")) }).d, book)).toBeNull();
  });
  it("starts with the story and never with a call for attention", () => {
    expect(spoken("Listen, you magnificent monkeys: mara has a glass engine. It hums.")).toBe("Mara has a glass engine. It hums.");
    expect(spoken("Oh, behold! Mara listens to an engine.")).toBe("Mara listens to an engine.");
    expect(spoken("Listening is her job. The engine is glass.")).toBe("Listening is her job. The engine is glass.");
  });
  it("is made of whole sentences that fit", () => {
    expect(spoken('*Mara* "borrows" an engine — it is glass. And then')).toBe("Mara borrows an engine, it is glass.");
    expect(spoken(`${"Word ".repeat(40)}one. ${"Word ".repeat(40)}two.`)!.length).toBeLessThanOrEqual(SAY_MAX);
    expect(spoken("")).toBeNull();
    expect(PREVIEW_SYSTEM).toContain("never quote the book");
  });
});
