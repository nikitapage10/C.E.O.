import type { Book } from "./libraryShape.js";

/**
 * A book standing on the shelf that isn't in his library, there to try its scene (#1393; Nikita, 2026-12-30: "just make it a
 * regular book, we can remove it later"). Everything else treats it as one of his. To take it off, delete this file and its two uses.
 */
export const GUEST: Book = {
  id: "GUESTDUNE",
  source: "audible",
  guest: true,
  title: "Dune",
  subtitle: null,
  part: null,
  authors: ["Frank Herbert"],
  narrators: [],
  series: { name: "Dune", at: "1" },
  cover: null,
  about: "A noble family takes charge of a desert planet, the only source of the most valuable substance there is, and its young heir is caught between enemies who want it and the people who live there.",
  minutes: null,
  percent: 0,
  left: null,
  finished: false,
  finishedAt: null,
  addedAt: Date.parse("2026-12-30T07:00:00Z"),
};
/** The shelf with the guest on it; an empty one stays empty, and his own copy takes the guest's place. */
export const withGuest = (books: Book[]): Book[] => (!books.length || books.some((b) => /^dune\b/i.test(b.title) && b.authors.some((a) => a.includes("Herbert"))) ? books : [...books, GUEST]);
