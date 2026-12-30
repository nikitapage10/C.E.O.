import { describe, expect, it } from "vitest";
import { elementOf } from "./element.ts";

const said = (title: string, series: string | null = null) => ({ title, subtitle: null, series: series ? { name: series, at: "1" } : null });
describe("what comes out of a book", () => {
  it("goes by the words on it, the title first", () => {
    expect(elementOf(said("Under the Storm", "The Ocean Books"))).toBe("storm");
    expect(elementOf(said("Volume One", "The Ocean Books"))).toBe("sea");
  });
  it("keeps Dune's desert for Dune", () => {
    expect(elementOf(said("Dune"))).toBe("sand");
    expect(elementOf(said("Book Two", "Dune"))).toBe("sand");
    expect(elementOf(said("The Long Desert"))).not.toBe("sand");
    expect(elementOf(said("Volume One"), [200, 160, 90])).not.toBe("sand");
  });
  it("keeps the others made for one series to that series, whatever else the title says", () => {
    expect(elementOf(said("Book Nine: A Storm of Dragons", "He Who Fights with Monsters"))).toBe("beast");
    expect(elementOf(said("Winter War", "Expeditionary Force"))).toBe("fleet");
    expect(elementOf(said("Volume One", "Monsters of the Deep"))).toBe("sea");
  });
  it("goes by the cover's colour when the words say nothing", () => {
    expect(elementOf(said("Volume One"), [190, 60, 40])).toBe("fire");
    expect(elementOf(said("Volume One"), [40, 120, 60])).toBe("wild");
    expect(elementOf(said("Volume One"), [30, 80, 160])).toBe("sea");
    expect(elementOf(said("Volume One"), [30, 30, 34])).toBe("stars");
  });
});
