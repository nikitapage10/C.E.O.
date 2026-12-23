import { describe, expect, it } from "vitest";
import { readExtras, readShow, readStress, SHOW_LIMITS } from "./show.ts";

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

  it("carries one link, only to the Desk or a known host", () => {
    const card = (url: string) => readShow({ kind: "note", title: "Calendar", rows: [{ label: "Press Enable", value: "" }], link: { label: "Open the console", url } });
    expect(card("https://console.cloud.google.com/apis/library/calendar-json.googleapis.com")?.link).toEqual({ label: "Open the console", url: "https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" });
    expect(card("/connect")?.link?.url).toBe("/connect");
    for (const bad of ["https://example.com/x", "http://console.cloud.google.com/", "javascript:alert(1)", "//example.com", "https://console.cloud.google.com.example.com/", "https://user@console.cloud.google.com/", ""]) expect(card(bad)?.link).toBeUndefined();
    expect(card("https://example.com/x")?.rows).toHaveLength(1);
  });

  it("drops a card with a link or something private on it", () => {
    expect(readShow({ kind: "note", title: "Read", rows: [{ label: "the page", value: "https://example.com/x" }] })).toBeNull();
    expect(readShow({ kind: "note", title: "Card", rows: [{ label: "number", value: "4111 1111 1111 1111" }] })).toBeNull();
  });
});

describe("a card that draws the numbers", () => {
  const row = (label: string, ...amounts: number[]) => ({ label, value: "", amounts, mark: false });

  it("keeps a chart whose rows all carry their numbers", () => {
    expect(readShow({ kind: "bars", title: "Hours slept", unit: "hours", series: [], rows: [row("Mon", 6.5), { ...row("Tue", 8), mark: true }], link: { label: "", url: "" } })).toEqual({
      kind: "bars",
      title: "Hours slept",
      unit: "hours",
      rows: [
        { label: "Mon", value: "", amounts: [6.5] },
        { label: "Tue", value: "", amounts: [8], mark: true },
      ],
    });
    const two = readShow({ kind: "trend", title: "Today", unit: "°F", series: ["Inside", "Outside"], rows: Array.from({ length: 30 }, (_, i) => row(`${i}:00`, 70, 30 + i)) });
    expect(two?.series).toEqual(["Inside", "Outside"]);
    expect(two?.rows).toHaveLength(SHOW_LIMITS.points);
  });

  it("falls back to a plain list, its numbers in words, when it can't be drawn honestly", () => {
    const bad = [
      { kind: "trend", rows: [row("Mon", 1200), row("Tue", 3)] }, // too few to be a line
      { kind: "bars", rows: [row("Mon", 1200), row("Tue")] }, // a gap
      { kind: "split", rows: [row("Rent", 1200), row("Refund", -3)] }, // no negative share of a whole
      { kind: "bars", rows: [row("Mon", 1200, 2), row("Tue", 3, 4)] }, // two numbers a row and no names for them
      { kind: "split", rows: [row("A", 0), row("B", 0)] },
    ];
    for (const b of bad) expect(readShow({ title: "", series: [], unit: "$", ...b })?.kind).toBe("list");
    expect(readShow({ title: "", series: [], unit: "$", ...bad[0] })?.rows[0]).toEqual({ label: "Mon", value: "$1,200" });
    expect(readShow({ kind: "bars", title: "", series: [], unit: "", rows: [row("a", Number.NaN), row("b", 1)] })?.kind).toBe("list");
  });

  it("a figure stands on its value, or its number in words", () => {
    expect(readShow({ kind: "figure", title: "", unit: "°F", series: [], rows: [row("Inside now", 71, 72)] })).toEqual({ kind: "figure", title: "", unit: "°F", rows: [{ label: "Inside now", value: "71°F", amounts: [71, 72] }] });
    expect(readShow({ kind: "figure", title: "", unit: "", series: [], rows: [row("Nothing")] })).toBeNull();
  });
});

describe("what lights up beside the words", () => {
  it("only phrases that are in the reply, two at most, never most of it", () => {
    const reply = "The flight leaves at 7:40 AM from gate B22, so be out the door by 5:15.";
    expect(readStress(["7:40 am", "gate C9", "by 5:15", "gate B22"], reply)).toEqual(["7:40 am", "by 5:15"]);
    expect(readStress(["Done, all of it"], "Done, all of it.")).toEqual([]);
    expect(readStress("7:40", reply)).toEqual([]);
  });
  it("sends only what is there", () => {
    expect(readExtras({ card: { kind: "none" }, stress: [], moment: "none" }, "Sure.")).toEqual({});
    expect(readExtras({ moment: "birthday" }, "Happy birthday to Sam.")).toEqual({ moment: "birthday" });
    expect(readExtras({ moment: "fireworks" }, "x")).toEqual({});
    expect(readExtras(null, "x")).toEqual({});
  });
});
