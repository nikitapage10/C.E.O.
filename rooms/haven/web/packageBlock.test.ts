import { describe, expect, it } from "vitest";
import { FAKE_PLAN } from "../../../api/_haven/plan.fixture.ts";
import { gymBeyond, gymRoom } from "./gymFill.ts";
import { PACKAGE_ROOM, withPackageRoom } from "./packageBlock.ts";
import { barsOf, code128c, spaced } from "./barcode.ts";
import { doorsFor, slotsOf, type SceneParcel } from "./packageScene.ts";

/** The package room on the house, the barcode on its labels and the doors its parcels stand behind (#1353). */
describe("the package room beside the Gym", () => {
  const plan = gymBeyond(FAKE_PLAN), out = withPackageRoom(plan);
  const room = out.rooms.find((r) => r.id === PACKAGE_ROOM)!;
  it("stands apart from every other room, inside the drawing", () => {
    const [x, y, w, h] = room.parts[0]!;
    expect(room.tab).toBe("packages");
    expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
    expect(x + w).toBeLessThanOrEqual(out.w);
    for (const r of plan.rooms) for (const [px, py, pw, ph] of r.parts) expect(x < px + pw && x + w > px && y < py + ph && y + h > py).toBe(false);
    const gym = gymRoom(out)!.parts[0]!;
    expect(Math.min(Math.abs(gym[0] - (x + w)), Math.abs(x - (gym[0] + gym[2])))).toBe(110);
  });
  it("is drawing only, added once, and left out where there's no Gym apart", () => {
    expect(plan.rooms.some((r) => r.id === PACKAGE_ROOM)).toBe(false);
    expect(withPackageRoom(out)).toBe(out);
    const flat = { ...FAKE_PLAN, rooms: FAKE_PLAN.rooms.filter((r) => !r.detached) };
    expect(withPackageRoom(flat)).toBe(flat);
  });
});

describe("the label's barcode", () => {
  it("is Code 128 C: start, four pairs, the check digit, stop, 79 modules in all", () => {
    // 105 + 10*1 + 20*2 + 30*3 + 40*4 = 405, and 405 mod 103 is 96, whose pattern is 111 0 1 0 111 1 0... (11110101000).
    expect(barsOf("10203040").width).toBe(79);
    expect(code128c("10203040")).toBeTruthy();
    expect(barsOf("10203040").bars[0]).toEqual([0, 2]);
    expect(barsOf("10203040").bars.at(-1)).toEqual([77, 2]);
  });
  it("draws nothing for a code it can't carry, and spaces the digits for reading", () => {
    expect(barsOf("").width).toBe(0);
    expect(spaced("10203040")).toBe("1020 3040");
  });
});

describe("the lockers", () => {
  const p = (id: string, kiosk: string, box: string | null, size = "M"): SceneParcel => ({ id, kiosk, box, size, code: null, place: "", carrier: "", when: "" });
  it("puts each boxed parcel behind its own door, on its kiosk's bank and never the screen, and the big ones behind none", () => {
    const at = doorsFor([p("a", "A", "14", "L"), p("b", "B", "32"), p("c", "B", "32"), p("d", "A", null)]), slots = slotsOf();
    expect(new Set(at.values()).size).toBe(3);
    expect(at.has("d")).toBe(false);
    expect(slots[at.get("a")!]!.bank).toBe("A");
    expect(slots[at.get("b")!]!.bank).toBe("B");
    expect([...at.values()].some((i) => slots[i]!.kiosk)).toBe(false);
    expect(slots.filter((s) => s.kiosk).map((s) => s.bank)).toEqual(["A", "B"]);
  });
});
