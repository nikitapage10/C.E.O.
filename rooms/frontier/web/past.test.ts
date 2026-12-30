import { describe, expect, it } from "vitest";
import { doneOf, momentOf, thatHall } from "./past.ts";

const H = 3_600_000, S = Date.UTC(2026, 10, 7, 2), NOW = S + 24 * H;
const e = (n: string, where: string, more = {}) => ({ id: n, n, s: S, f: S + 3 * H, where, ...more });

describe("plans that become memories", () => {
  it("takes outings with a hall of their own, and leaves errands, care, homes, work and routine out", () => {
    const got = doneOf([
      e("Sample Band", "Sample Hall, 12 Sample St, Denver, CO 80205, USA"),
      e("Dentist", "Sample Dental, Denver"),
      e("Dinner", "123 Sample Ave, Denver"),
      e("Dinner at Sam's", "Sam's house, Denver"),
      e("Check-in chat", "https://meet.google.com/x"),
      e("Trivia", "Sample Bar, Denver", { id: "abc_20261107T020000Z" }),
      e("Tomorrow's show", "Sample Hall", { s: NOW, f: NOW + H }),
      e("No place", ""),
    ], NOW);
    expect(got.map((x) => x.n)).toEqual(["Sample Band"]);
    // The street and its number are not part of what is looked up.
    expect(got[0]).toMatchObject({ hall: "Sample Hall", ask: "Sample Hall, Denver" });
  });

  it("takes only an answer by that name, near where he was", () => {
    const [d] = doneOf([e("Sample Band", "The Sample Hall, Denver")], NOW), home = { lat: 39.7, lng: -104.9 };
    expect(thatHall(d!, [{ name: "Denver", ...home }, { name: "Sample Hall", lat: 51, lng: 0 }], [home])).toBeUndefined();
    expect(thatHall(d!, [{ name: "Sample Hall", lat: 39.8, lng: -105 }], [home])).toMatchObject({ lat: 39.8 });
  });

  it("lands on the evening it was there, once", () => {
    const [d] = doneOf([e("Sample Band", "Sample Hall, Denver")], NOW), at = { lat: 39.7, lng: -104.9 };
    const m = momentOf(d!, at, "America/Denver", [])!;
    expect(m).toMatchObject({ d: "2026-11-06", a: 19, at: "Sample Hall", c: "fun", found: true });
    expect(momentOf(d!, at, "America/Denver", [m])).toBeNull();
    expect(momentOf(d!, at, "America/Denver", [{ ...m, id: "other", n: "Same night" }])).toBeNull();
  });
});
