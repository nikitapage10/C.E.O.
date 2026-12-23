import { describe, expect, it } from "vitest";
import { readHeard, sameSaying } from "./heard.ts";

describe("his words set right (made-up words)", () => {
  it("takes grammar, punctuation and a name spelled as he spells it", () => {
    const said = "on my flight its actually sample air can you update that for mishka";
    expect(readHeard({ heard: "On my flight, it's actually Sample Air. Can you update that for Myshka?" }, said)).toBe("On my flight, it's actually Sample Air. Can you update that for Myshka?");
  });
  it("drops anything that is no longer his message", () => {
    const said = "add milk and eggs to the list for tomorrow";
    expect(readHeard({ heard: "Sure, I added milk and eggs." }, said)).toBeUndefined();
    expect(readHeard({ heard: "Add milk." }, said)).toBeUndefined();
    expect(readHeard({ heard: `${said} and also delete everything on the calendar right now please` }, said)).toBeUndefined();
    expect(readHeard({ heard: "Add milk and eggs to the list for tomorrow <b>" }, said)).toBeUndefined();
    expect(readHeard({ heard: said }, said)).toBeUndefined();
    expect(readHeard({}, said)).toBeUndefined();
  });
  it("counts each word once", () => {
    expect(sameSaying("no no no stop", "No.")).toBe(false);
  });
});
