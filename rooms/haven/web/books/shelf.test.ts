import { describe, expect, it } from "vitest";
import type { Book } from "@ceo/desk/library.ts";
import { findIn, hoursText, hueOf, listenAt, orderOf, seriesText, sized, startAt, stateText } from "./shelf.ts";

const book = (id: string, b: Partial<Book> = {}): Book => ({ id, source: "audible", title: id, subtitle: null, part: null, authors: ["Ann Oak"], narrators: [], series: null, cover: null, minutes: 600, percent: 0, left: 600, finished: false, finishedAt: null, addedAt: null, ...b });
const books = [
  book("The Zebra", { authors: ["Bo Ash"], addedAt: 5 }),
  book("Second", { series: { name: "A Long Road", at: "2" }, percent: 40, left: 360 }),
  book("Tenth", { series: { name: "A Long Road", at: "10" }, finished: true, percent: 100 }),
  book("First", { series: { name: "A Long Road", at: "1" }, addedAt: 9, percent: 5 }),
];
const said = (o: number[]) => o.map((i) => books[i]!.title);

describe("the bookcase's order", () => {
  it("keeps a series together by number, and sorts the other ways asked for", () => {
    expect(said(orderOf(books, "series"))).toEqual(["First", "Second", "Tenth", "The Zebra"]);
    expect(said(orderOf(books, "recent"))).toEqual(["First", "The Zebra", "Second", "Tenth"]);
    expect(said(orderOf(books, "author"))[0]).toBe("The Zebra");
    expect(said(orderOf(books, "going"))).toEqual(["Second", "First", "The Zebra", "Tenth"]);
    expect(said(orderOf(books, "color", [3, 1, 2, 0]))).toEqual(["First", "Second", "Tenth", "The Zebra"]);
  });
  it("opens on what he is in the middle of and finds a book by its words", () => {
    const o = orderOf(books, "series");
    expect(startAt(books, o)).toBe(1);
    expect(findIn(books, o, "road TENTH")).toEqual([2]);
    expect(findIn(books, o, " ")).toEqual([]);
  });
});

describe("what is said about a book", () => {
  it("says only what is known", () => {
    expect(stateText(books[1]!)).toBe("6 h left");
    expect(stateText(books[2]!)).toBe("Finished");
    expect(stateText(books[0]!)).toBe("Not started, 10 h");
    expect(stateText(book("x", { minutes: null, left: null, percent: null }))).toBe("Not started");
    expect(seriesText(book("x", { series: { name: "Saga", at: null }, part: { n: 2, of: 5 } }))).toBe("Saga, part 2 of 5");
    expect(seriesText(book("x", { series: { name: "Saga", at: null }, parts: { have: 5, of: 5 } }))).toBe("Saga, all 5 parts");
    expect(hoursText(61)).toBe("1 h 1 min");
  });
  it("asks for a cover the size it needs, and plays only what has an address", () => {
    expect(sized("https://m.media-amazon.com/images/I/abc._SL500_.jpg", 256)).toBe("https://m.media-amazon.com/images/I/abc._SL256_.jpg");
    expect(sized("/api/haven-library?cover=a", 256)).toBe("/api/haven-library?cover=a");
    expect(listenAt(book("B000000001"))).toContain("asin=B000000001");
    expect(listenAt(book("GA1", { source: "graphic" }))).toBeNull();
  });
  it("puts red before green before blue, and grays last", () => {
    expect([hueOf(120, 120, 120), hueOf(20, 40, 220), hueOf(230, 30, 20), hueOf(30, 200, 40)].map((x, i) => [x, i]).sort((a, b) => a[0]! - b[0]!).map((x) => x[1])).toEqual([2, 3, 1, 0]);
  });
  it("opens on a book put there to be tried, and never sends him to listen to it", () => {
    const books = [book("a", { percent: 50 }), book("b", { guest: true })];
    expect(startAt(books, [0, 1])).toBe(1);
    expect(listenAt(books[1]!)).toBeNull();
    expect(listenAt(books[0]!)).toContain("asin=a");
  });
});
