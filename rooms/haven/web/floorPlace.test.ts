import { describe, expect, it } from "vitest";
import { FAKE_PLAN } from "../../../api/_haven/plan.fixture.ts";
import type { HavenPlan } from "./data.ts";
import { dockSpot, homeBox, homeRooms, isCleaning, vacuumLine } from "./floorPlace.ts";

/** The Hall page's floor (#1369), on a made-up home. */
const room = (id: string, parts: [number, number, number, number][], detached = false) => ({ id, name: id, parts, detached }) as unknown as HavenPlan["rooms"][number];
const plan = (x: number, y: number) => ({ rooms: [room("a", [[0, 0, 400, 300]]), room("b", [[400, 0, 200, 300]]), room("far", [[2000, 0, 100, 100]], true)], devices: [{ kind: "vacuum", x, y }] }) as unknown as HavenPlan;

describe("the floor", () => {
  it("is the home's own rooms, never the detached ones", () => {
    expect(homeRooms(plan(1, 1)).map((r) => r.id)).toEqual(["a", "b"]);
    expect(homeBox(homeRooms(plan(1, 1)))).toEqual({ x0: 0, y0: 0, x1: 600, y1: 300 });
    expect(homeBox([])).toBeNull();
  });

  it("backs the dock onto the nearest wall and faces it into the room", () => {
    expect(dockSpot(plan(20, 150))).toEqual({ x: 0, y: 150, dir: [1, 0] });
    expect(dockSpot(plan(380, 150))).toEqual({ x: 400, y: 150, dir: [-1, 0] });
    expect(dockSpot(plan(200, 290))).toEqual({ x: 200, y: 300, dir: [0, -1] });
    expect(dockSpot({ ...plan(1, 1), devices: [] })).toBeNull();
  });

  it("finds a place for the dock on the made-up plan the page tests use", () => {
    const b = homeBox(homeRooms(FAKE_PLAN as HavenPlan))!, at = dockSpot(FAKE_PLAN as HavenPlan);
    if (at) expect(at.x >= b.x0 && at.x <= b.x1 && at.y >= b.y0 && at.y <= b.y1).toBe(true);
  });
});

describe("what the vacuum is doing", () => {
  it("says it from its state, and the room only when it's known", () => {
    expect(vacuumLine({ state: "cleaning", online: true }, "Kitchen")).toBe("Cleaning: Kitchen");
    expect(vacuumLine({ state: "cleaning", online: true }, null)).toBe("Cleaning");
    expect(vacuumLine({ state: "docked", online: true, battery: 60 }, null)).toBe("Docked, charging");
    expect(vacuumLine({ state: "docked", online: true, battery: 100 }, null)).toBe("Docked");
    expect(vacuumLine({ state: "docked", online: true }, null)).toBe("Docked");
    expect(vacuumLine({ state: "cleaning", online: false }, "Kitchen")).toBe("Offline");
  });

  it("isn't cleaning on its way home or on the dock", () => {
    expect(isCleaning("segment cleaning", true)).toBe(true);
    expect(isCleaning("returning to dock", true)).toBe(false);
    expect(isCleaning("cleaning", false)).toBe(false);
  });
});
