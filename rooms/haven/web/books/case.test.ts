import { describe, expect, it } from "vitest";
import type { Book } from "@ceo/desk/library.ts";
import { BAYS, floorOf, nearest, standIn } from "./case.ts";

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
      expect(c.spots.filter((s) => s.faced).length).toBeLessThanOrEqual(c.rows * BAYS);
    });
  it("stands about as tall as it is wide with a library of his size", () => {
    const books = Array.from({ length: 220 }, (_, i) => book(i)), c = standIn(books, books.map((_, i) => i));
    expect(c.rows).toBe(6);
    expect(c.width).toBeLessThan(2.4);
  });
});
