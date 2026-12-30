import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.js";
import { keepScenes, keepSets, plainName, sceneFile, withScenes } from "./scenes.js";
import type { Book } from "./libraryShape.js";

function store() {
  const files = new Map<string, string>();
  const blob = {
    etag: async (p: string) => (files.has(p) ? "1" : null),
    get: async (p: string) => (files.has(p) ? { stream: new Response(files.get(p)!).body!, etag: "1", blob: { etag: "1" } } : null),
    put: async (p: string, b: string) => void files.set(p, String(b)),
  } as unknown as BlobBackend;
  return { files, blob };
}
const book = (title: string, series: string | null) => ({ title, series: series ? { name: series, at: "2" } : null }) as Book;

describe("the scenes in his books", () => {
  it("knows a series however a shop writes it", () => {
    expect(plainName("The Long Road [Dramatized Adaptation]")).toBe("long road");
  });
  it("opens every book of a series into one scene, and a book with its own into that", async () => {
    const { blob } = store();
    expect(await keepScenes(blob, [{ key: "road", names: ["The Long Road"], scene: { a: 1 } }, { key: "gate", names: ["The Gate"], scene: { b: 1 } }, { key: "../x", names: ["y"], scene: {} }, null], 5)).toBe(2);
    expect((await withScenes(blob, [book("One", "The Long Road"), book("The Gate", "The Long Road"), book("Other", null)])).map((b) => b.scene)).toEqual(["road.5", "gate.5", undefined]);
    expect(await sceneFile(blob, "road.5")).toBe('{"a":1}');
    expect(await sceneFile(blob, "../library")).toBeNull();
  });
  it("lets go of a name when a scene is written again without it", async () => {
    const { blob } = store();
    await keepScenes(blob, [{ key: "road", names: ["One", "Two"], scene: {} }], 1);
    await keepScenes(blob, [{ key: "road", names: ["One"], scene: {} }], 2);
    expect((await withScenes(blob, [book("One", null), book("Two", null)])).map((b) => b.scene)).toEqual(["road.2", undefined]);
  });
  it("says what a book stands together with, and which he loves", async () => {
    const { blob } = store();
    expect(await keepSets(blob, [{ name: "Roads", tint: "#aa2211", of: ["The Long Road", "The Lone Road"], loved: 1, mark: "M2 2L4 4Z" }, { name: "Bad", tint: "red", of: ["x"] }, null])).toBe(1);
    const set = { name: "Roads", tint: "#aa2211", loved: 1, mark: "M2 2L4 4Z" };
    expect((await withScenes(blob, [book("One", "The Long Road"), book("The Lone Road", null), book("Other", null)])).map((b) => b.set)).toEqual([set, set, undefined]);
  });
});
