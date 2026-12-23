import { describe, expect, it } from "vitest";
import { tidySaid } from "./tidySaid.ts";

describe("tidySaid: spoken words, cleaned up to read", () => {
  it.each([
    ["um turn off the the kitchen lights", "Turn off the kitchen lights"],
    ["uh can you can you uh add eggs", "Can you add eggs"],
    ["i want to i want to go friday", "I want to go Friday"],
    ["so um, I'm I'm thinking", "So I'm thinking"],
    ["th- the lamp", "The lamp"],
    ["Lights, um. Then music", "Lights. Then music"],
    ["hey skippy what's on", "Hey Skippy what's on"],
  ])("%s", (said, shown) => expect(tidySaid(said)).toBe(shown));

  it("keeps what was meant: doubled words, numbers, and every other word", () => {
    for (const s of ["No no leave it", "Very very cold", "Call 5 5 5 0 1 0 0", "He had had enough", "I know that that works", "Two two one", "Bye bye", "I like the hum of it", "It is what it is"]) expect(tidySaid(s)).toBe(s);
  });

  it("closes the sentence only when the words are all in", () => {
    expect(tidySaid("what's the score")).toBe("What's the score");
    expect(tidySaid("what's the score", true)).toBe("What's the score?");
    expect(tidySaid("hey skippy is the game on", true)).toBe("Hey Skippy is the game on?");
    expect(tidySaid("do the dishes list", true)).toBe("Do the dishes list.");
    expect(tidySaid("when I get home turn on the lamp", true)).toBe("When I get home turn on the lamp.");
    expect(tidySaid("add eggs.", true)).toBe("Add eggs.");
  });

  it("carries on a typed sentence in small letters, and says nothing for only an um", () => {
    expect(tidySaid("and some milk", false, false)).toBe("and some milk");
    expect(tidySaid("um uh", true)).toBe("");
    expect(tidySaid("")).toBe("");
  });

  it("is steady: cleaning clean words changes nothing", () => {
    const once = tidySaid("uh i i think um we should we should go", true);
    expect(once).toBe("I think we should go.");
    expect(tidySaid(once, true)).toBe(once);
  });
});
