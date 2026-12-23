import { describe, expect, it } from "vitest";
import { quickIn } from "./quick.ts";

describe("the phone's quick views", () => {
  it("reads the open view from the history entry, and nothing else", () => {
    expect(quickIn({ quick: "packages" })).toBe("packages");
    expect(quickIn({ quick: "lights", other: 1 })).toBe("lights");
    for (const s of [null, undefined, "packages", {}, { quick: "vault" }, { quick: 3 }, []]) expect(quickIn(s)).toBeNull();
  });
});
