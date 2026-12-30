import { describe, expect, it } from "vitest";
import type { Book } from "@ceo/desk/library.ts";
import { floorOf, nearest, standIn } from "./case.ts";
import { orderOf } from "./shelf.ts";

const book = (i: number): Book => ({ id: `B${i}`, source: "audible", title: `Story ${i}`, subtitle: null, part: null, authors: ["Ann Oak"], narrators: [], series: null, cover: null, minutes: 200 + ((i * 137) % 1700), percent: 0, left: null, finished: false, finishedAt: null, addedAt: null });

describe("the case holds exactly his books", () => {
  for (const n of [1, 3, 22, 220, 400])
    it(`${n} of them, each on its shelf and none in another`, () => {
      const books = Array.from({ length: n }, (_, i) => book(i)), c = standIn(books, books.map((_, i) => i));
      expect(c.spots).toHaveLength(n);
      c.spots.forEach((s, i) => {
        const half = (s.faced ? s.wide : s.thick) / 2, next = c.spots[i + 1];
        expect(s.y - s.tall / 2).toBeCloseTo(floorOf(s.row, c.rows));
        expect(s.x - half).toBeGreaterThan(-c.width / 2);
        expect(s.x + half).toBeLessThan(c.width / 2);
        if (next) {
          expect(next.u).toBeGreaterThan(s.u);
          if (next.row === s.row) expect(next.x - s.x).toBeGreaterThanOrEqual(half + (next.faced ? next.wide : next.thick) / 2);
        }
        expect(nearest(c.spots, s.u + 0.001)).toBe(i);
      });
    });
  it("keeps a series in one block, turns a lone book to the front, and gives his favorites the top shelf", () => {
    const books = Array.from({ length: 200 }, (_, i): Book => ({ ...book(i), ...(i % 10 && { series: { name: `Saga ${i % 23}`, at: String(i) } }), ...(i % 23 === 5 && i % 10 && { set: { name: "Saga 5", tint: "#aa2211", loved: 1 } }) }));
    const order = orderOf(books, "series"), c = standIn(books, order), of = (n: string) => c.blocks.filter((b) => b.name === n);
    expect(c.blocks[0]).toMatchObject({ row: 0, name: "Saga 5", tint: "#aa2211", loved: true });
    expect(c.spots[0]!.tall).toBeGreaterThan(Math.max(...c.spots.slice(c.blocks[0]!.count).map((s) => s.tall)));
    expect(of("Saga 7")[0]!.count).toBe(books.filter((b) => b.series?.name === "Saga 7").length);
    expect(of("Story 20")).toHaveLength(1);
    order.forEach((id, slot) => { if (!books[id]!.series) expect(c.spots[slot]!.faced).toBe(true); });
    expect(c.rows).toBeLessThanOrEqual(7);
    expect(c.width).toBeLessThan(2.4);
    // In any other order there are no blocks to name.
    expect(standIn(books, order, false).blocks.every((b) => b.name === null)).toBe(true);
  });
});
