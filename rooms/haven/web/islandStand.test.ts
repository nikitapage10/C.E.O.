import { describe, expect, it } from "vitest";
import { keptSpots, STAND } from "./islandStand.ts";

describe("where the island's pieces were left", () => {
  const start = STAND.map(({ u, v, face }) => ({ u, v, face }));
  it("comes back as it was, kept on the table", () => {
    const left = [{ u: 0.5, v: 0.5, face: 1 }, { u: 9, v: -2, face: 0 }, { u: 0.1, v: 0.2, face: -3 }];
    expect(keptSpots(JSON.stringify(left))).toEqual([left[0], { u: 0.97, v: 0.06, face: 0 }, left[2]]);
  });
  it("starts over on anything else", () => {
    for (const raw of [null, "", "{", "[]", "[1,2,3]", JSON.stringify([{ u: 1 }, {}, {}])]) expect(keptSpots(raw)).toEqual(start);
  });
});
