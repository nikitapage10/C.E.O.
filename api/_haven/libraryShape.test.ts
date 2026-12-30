import { describe, expect, it } from "vitest";
import { joinParts, volumeOf, type Book } from "./libraryShape.js";

const book = (id: string, b: Partial<Book> = {}): Book => ({ id, source: "graphic", title: "Long Tale", subtitle: null, part: null, authors: ["Ann Oak"], narrators: [], series: null, cover: null, minutes: null, percent: null, left: null, finished: false, finishedAt: null, addedAt: null, ...b });

describe("a book in several volumes", () => {
  it("reads the volume from the title", () => {
    expect(volumeOf({ title: "Long Tale (2 of 5) [Dramatized Adaptation]", part: null })).toEqual({ title: "Long Tale [Dramatized Adaptation]", part: { n: 2, of: 5 } });
    expect(volumeOf({ title: "Long Tale: Part 1 of 2", part: null })).toEqual({ title: "Long Tale", part: { n: 1, of: 2 } });
    for (const title of ["Long Tale 2", "The Last of 10", "Part 2", "1 of 3", "One of 12"]) expect(volumeOf({ title, part: null })).toEqual({ title, part: null });
  });

  it("stands once on the shelf, with what is known of every volume", () => {
    const all = joinParts([
      book("a2", { part: { n: 2, of: 3 }, percent: null, left: null, addedAt: 9 }),
      book("solo", { title: "Alone" }),
      book("a1", { part: { n: 1, of: 3 }, percent: 100, left: 4, finished: true, cover: "/c", addedAt: 5 }),
      book("other", { source: "audible", percent: 0 }),
    ]);
    expect(all.map((b) => [b.id, b.title])).toEqual([["a2", "Long Tale"], ["solo", "Alone"], ["other", "Long Tale"]]);
    expect(all[0]).toMatchObject({ part: null, parts: { have: 2, of: 3 }, cover: "/c", percent: 50, left: null, finished: false, addedAt: 9 });
  });

  it("is finished once every volume he has is", () => {
    const v = (n: number) => book(`v${n}`, { part: { n, of: 2 }, percent: 100, left: 3, minutes: 60, finished: true });
    expect(joinParts([v(1), v(2)])).toMatchObject([{ id: "v2", finished: true, percent: 100, left: 0, minutes: 120 }]);
  });
});
