import { describe, expect, it } from "vitest";
import { NAV_ORDER } from "../../world/src/route.ts";
import { PAGE_LOADERS, pageName, pageSections } from "./roomPages.ts";
import { systemsPageOf } from "../../../rooms/boiler/web/SystemsNav.tsx";

/** The Desk's bar and page loaders, read from the room manifests (#617, step 3): the same bar as before. */
describe("the Desk's pages from the manifests", () => {
  it("names every page in the bar as it always has, in the bar's order", () => {
    expect(NAV_ORDER.map(pageName)).toEqual(["Home", "Senate", "Haven", "Frontier", "Relay", "Green", "Exchange", "Archive", "Annex", "Spire", "Workshop", "Studio", "Foundry", "Boiler Room"]);
  });

  it("loads every page but Home lazily, from its manifest", () => {
    expect(Object.keys(PAGE_LOADERS)).toEqual(NAV_ORDER.filter((id) => id !== "home"));
    for (const load of Object.values(PAGE_LOADERS)) expect(typeof load).toBe("function");
  });

  it("keeps the Boiler Room's sub-menu as it was, from its room, and the Haven's tabs have theirs (#871)", () => {
    expect(pageSections("boiler").map((s) => [s.label, s.path])).toEqual([
      ["Overview", "/boiler"],
      ["Map", "/boiler/map"],
      ["Controls", "/boiler/controls"],
      ["Governance", "/boiler/governance"],
      ["Cortex", "/boiler/cortex"],
      ["Security", "/boiler/security"],
      ["Compliance", "/boiler/compliance"],
      ["Tokenomics", "/boiler/tokenomics"],
    ]);
    expect(pageSections("haven").map((s) => [s.label, s.path])).toEqual([
      ["House", "/haven"],
      ["Kitchen", "/haven/kitchen"],
      ["Hall", "/haven/hall"],
      ["Pets", "/haven/pets"],
      ["Gym", "/haven/gym"],
      ["Closet", "/haven/closet"],
      ["Plants", "/haven/plants"],
      ["Packages", "/haven/packages"],
      ["Island", "/haven/island"],
      ["Books", "/haven/books"],
    ]);
    expect(NAV_ORDER.filter((id) => pageSections(id).length)).toEqual(["home", "haven", "boiler"]);
    expect(["/boiler", "/boiler/", "/boiler/controls", "/systems/security", "/boiler/compliance/", "/boiler/tokenomics", "/boiler/nope", "/boiler/map", "/boiler/governance"].map((p) => systemsPageOf(p, ""))).toEqual(["overview", "overview", "controls", "security", "compliance", "tokenomics", "overview", "map", "governance"]);
    // The Map's old deep links still open it (#1341).
    expect(systemsPageOf("/boiler", "?room=relay")).toBe("map");
  });
});
