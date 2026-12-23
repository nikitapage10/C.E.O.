import { describe, expect, it } from "vitest";
import { readShow, SHOW_LIMITS } from "./show.ts";

describe("an answer's card", () => {
  it("is nothing for most answers", () => {
    expect(readShow({ kind: "none", title: "", rows: [] })).toBeNull();
    expect(readShow({ kind: "list", title: "Groceries", rows: [] })).toBeNull();
    expect(readShow(null)).toBeNull();
    expect(readShow({ kind: "poster", title: "x", rows: [{ label: "a", value: "" }] })).toBeNull();
  });

  it("keeps a list plain and short", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ label: `item ${i}`, value: i ? "" : "two" }));
    const got = readShow({ kind: "list", title: "Groceries", rows: [...rows, { label: "", value: "lost" }] });
    expect(got?.rows).toHaveLength(SHOW_LIMITS.rows);
    expect(got).toMatchObject({ kind: "list", title: "Groceries", rows: expect.arrayContaining([{ label: "item 0", value: "two" }]) });
  });

  it("drops a card with a link or something private on it", () => {
    expect(readShow({ kind: "note", title: "Read", rows: [{ label: "the page", value: "https://example.com/x" }] })).toBeNull();
    expect(readShow({ kind: "note", title: "Card", rows: [{ label: "number", value: "4111 1111 1111 1111" }] })).toBeNull();
  });
});
