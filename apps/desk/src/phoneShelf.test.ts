import { describe, expect, it } from "vitest";
import { NAV_ORDER } from "../../world/src/route.ts";
import { PINNED, phoneShelf } from "./phoneShelf.ts";

describe("the phone's bottom bar (#1045)", () => {
  it("pins Home, the Haven and Frontier, in the order of the computer's bar", () => {
    expect([...PINNED]).toEqual(["home", "haven", "frontier"]);
    expect(NAV_ORDER.filter((id) => (PINNED as readonly string[]).includes(id))).toEqual([...PINNED]);
    expect(NAV_ORDER.indexOf("frontier")).toBe(NAV_ORDER.indexOf("haven") + 1);
  });
  it("shows the room on screen in the Rooms slot only when it isn't pinned", () => {
    expect(phoneShelf("haven").other).toBeNull();
    expect(phoneShelf("home").other).toBeNull();
    expect(phoneShelf("frontier").other).toBeNull();
    expect(phoneShelf("today").other).toBe("today");
    expect(phoneShelf("relay").other).toBe("relay");
    expect(phoneShelf("studio").other).toBe("studio");
    expect(phoneShelf("boiler").other).toBe("boiler");
  });
});
