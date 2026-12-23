import { describe, expect, it } from "vitest";
import { partOf } from "./roomPart.ts";

describe("a one-page room's parts", () => {
  it("finds the part an old link names, and nothing for the room itself, another room or a part it lacks", () => {
    const parts = ["lineup", "moves"] as const;
    expect(partOf("/green/lineup", "green", parts)).toBe("lineup");
    expect(partOf("/green/moves/", "green", parts)).toBe("moves");
    expect(partOf("/green", "green", parts)).toBeNull();
    expect(partOf("/green/nowhere", "green", parts)).toBeNull();
    expect(partOf("/exchange/lineup", "green", parts)).toBeNull();
  });
});
