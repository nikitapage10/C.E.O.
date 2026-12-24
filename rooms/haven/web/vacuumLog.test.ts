import { describe, expect, it } from "vitest";
import { cleanedAt, cleanWeek, feet, lastWay, nextClean, readLog, roomsDone } from "./vacuumLog.ts";

// Wednesday, December 23, 2026, 8:30 AM in Denver.
const NOW = Date.UTC(2026, 11, 23, 15, 30);

describe("what the vacuum remembers", () => {
  it("says when it goes out next", () => {
    const every = { time: "09:00", days: [], on: true };
    expect(nextClean([every], NOW)).toBe("Today at 9 AM");
    expect(nextClean([{ ...every, time: "08:00" }], NOW)).toBe("Tomorrow at 8 AM");
    expect(nextClean([{ time: "14:05", days: [0, 6], on: true }], NOW)).toBe("Saturday at 2:05 PM");
    expect(nextClean([{ time: "09:00", days: [], once: "01-04", on: true }, { ...every, on: false }], NOW)).toBe("Jan 4 at 9 AM");
    // Today's has gone, so it is the same day next week.
    expect(nextClean([{ time: "08:00", days: [3], on: true }], NOW)).toBe("Dec 30 at 8 AM");
    expect(nextClean([{ ...every, on: false }], NOW)).toBe("Nothing scheduled");
  });

  it("says when the last clean was, on Denver's clock", () => {
    expect(cleanedAt(NOW - 3_600_000, NOW)).toBe("Today at 7:30 AM");
    expect(cleanedAt(NOW - 10 * 3_600_000, NOW)).toBe("Yesterday at 10:30 PM");
    expect(cleanedAt(NOW - 2 * 86_400_000, NOW)).toBe("Monday at 8:30 AM");
    expect(cleanedAt(NOW - 19 * 86_400_000, NOW)).toBe("Dec 4 at 8:30 AM");
    expect(feet(58.3)).toBe("630");
  });

  it("lays its week out by day, and says when a clean was cut short", () => {
    const H = 3_600_000, clean = (at: number, m2: number, whole = true) => ({ at, minutes: 10, m2, whole });
    const days = cleanWeek([clean(NOW - H, 20), clean(NOW - 10 * H, 5, false), clean(NOW - 11 * H, 10)], NOW)!;
    expect(days.map((d) => d.name)).toEqual(["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Today"]);
    expect(days.slice(4)).toEqual([{ name: "Mon", m2: 0, minutes: 0, short: false }, { name: "Tue", m2: 15, minutes: 20, short: true }, { name: "Today", m2: 20, minutes: 10, short: false }]);
    expect(cleanWeek([clean(NOW - 30 * 24 * H, 20)], NOW)).toBeNull();
    // Only so many are read: the days before the oldest of them aren't known, not empty.
    expect(cleanWeek(Array.from({ length: 14 }, (_, i) => clean(NOW - i * H, 1)), NOW)!.slice(0, 6).map((d) => d.m2)).toEqual([null, null, null, null, null, 5]);
  });

  it("says which rooms it cleaned, not the ones it only drove through", () => {
    const map = (...pct: (number | null)[]) => ({ rooms: pct.map((p, i) => ({ name: `R${i}`, pct: p })) }) as never;
    expect(roomsDone(map(80, 60, 70))).toBe("Every room");
    expect(roomsDone(map(80, 9, 70, null))).toBe("R0 and R2");
    expect(roomsDone(map(null, 90))).toBe("R1");
    expect(roomsDone(map(null, null))).toBeNull();
  });

  it("keeps only what has its shape", () => {
    const last = { at: NOW, minutes: 43, m2: 58.3, whole: true };
    expect(readLog({ log: { last, parts: [{ id: "filter", left: 40, hours: 60 }, { id: "toString", left: 1, hours: 1 }], totals: { count: "9" } } })).toEqual({ last, parts: [{ id: "filter", left: 40, hours: 60 }], map: null });
    expect(readLog({ log: {} })).toBeNull();
    expect(readLog(null)).toBeNull();
  });

  it("lays its last way on the plan, and not a stray few points of one", () => {
    const at = [[0, 0], [100, 0], [0, 100]] as const;
    const room = (i: number) => ({ id: `r${i}`, name: `Room ${i}x`, parts: [[at[i]![0] * 5, at[i]![1] * 5, 400, 400]], floor: "wood", tab: null, vacuum: `Room ${i}x`, detached: false });
    const plan = { rooms: [0, 1, 2].map(room) } as never;
    const map = {
      w: 200, h: 200, walls: [], robot: null, charger: null,
      rooms: [0, 1, 2].map((i) => ({ segment: 16 + i, name: `Room ${i}x`, runs: [], cx: at[i]![0] + 40, cy: at[i]![1] + 40, order: null, pct: null, state: "off" as const })),
      path: Array.from({ length: 20 }, (_, i) => [10 + i * 3, 40]).flat(),
    };
    const way = lastWay(plan, map)!;
    expect(way).toHaveLength(20);
    expect(way[10]![0]).toBeCloseTo(200, 0);
    expect(way[10]![1]).toBeCloseTo(200, 0);
    expect(lastWay(plan, { ...map, path: map.path.slice(0, 8) })).toBeNull();
  });
});
