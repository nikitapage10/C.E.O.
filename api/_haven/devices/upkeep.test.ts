import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../../_blob.ts";
import { MemoryTodoStore } from "../../_today/store.ts";
import type { DeviceReading } from "./types.ts";
import type { VacuumPart } from "./vacuumLog.ts";
import { needsOf, syncUpkeep, UPKEEP_PATH } from "./upkeep.ts";

/** What the machines need, kept on Today by itself (#1369). Every reading is made up. */

/** A Tuesday, noon Mountain. */
const NOW = Date.parse("2027-03-02T19:00:00Z");
const HOUR = 3_600_000, DAY = 24 * HOUR;

const reading = (kind: DeviceReading["kind"], alerts: string[], more: Partial<DeviceReading> = {}): DeviceReading => ({ id: "0123456789ab", vendor: "petlibro", kind, model: "T", place: "", online: true, state: "ok", alerts, ...more });

function setup() {
  const files = new Map<string, string>();
  const blob = {
    get: async (p: string) => (files.has(p) ? { stream: new Response(files.get(p)).body! } : null),
    put: async (p: string, body: string) => void files.set(p, body),
  } as unknown as BlobBackend;
  const todos = new MemoryTodoStore();
  let reads = 0, partReads = 0, asks = 0;
  const run = (at: number, devices: DeviceReading[], parts: VacuumPart[] | null = null, began: number | null = null) =>
    syncUpkeep(blob, at, { devices: async () => (reads++, devices), parts: async () => (partReads++, parts), began: async () => (asks++, began), todos });
  const open = async (at: number) => (await todos.load(at)).todos.filter((t) => !t.done).map((t) => t.text);
  const tick = (at: number) => todos.change(at, (s) => ({ state: { ...s, todos: s.todos.map((t) => ({ ...t, done: new Date(at).toISOString() })) }, out: null }));
  return { files, todos, run, open, tick, reads: () => reads, partReads: () => partReads, asks: () => asks };
}

describe("the machines' upkeep on Today", () => {
  it("puts a need that lasts on Today once, and ticks it off when the machine says it's done", async () => {
    const s = setup(), full = [reading("litter", ["drawer full"])];
    await s.run(NOW, full);
    expect(await s.open(NOW)).toEqual([]);
    await s.run(NOW + HOUR, full);
    await s.run(NOW + 2 * HOUR, full);
    expect(await s.open(NOW)).toEqual(["Empty the Litter-Robot's drawer"]);
    expect((await s.todos.load(NOW)).todos[0]!.due).toBe(new Date(NOW + HOUR).toISOString());
    await s.run(NOW + 3 * HOUR, [reading("litter", [])]);
    expect(await s.open(NOW)).toEqual([]);
    expect(JSON.parse(s.files.get(UPKEEP_PATH)!).jobs).toEqual({});
  });

  it("lets a need that came and went go by", async () => {
    const s = setup();
    await s.run(NOW, [reading("fountain", ["water low"])]);
    await s.run(NOW + HOUR, [reading("fountain", [])]);
    await s.run(NOW + 2 * HOUR, [reading("fountain", ["water low"])]);
    expect(await s.open(NOW)).toEqual([]);
  });

  it("changes nothing for a machine that is offline, old or missing", async () => {
    const s = setup(), low = [reading("dry-feeder", ["food low"])];
    await s.run(NOW, low);
    await s.run(NOW + HOUR, low);
    await s.run(NOW + 2 * HOUR, [reading("dry-feeder", [], { online: false })]);
    await s.run(NOW + 3 * HOUR, [reading("dry-feeder", [], { stale: true })]);
    await s.run(NOW + 4 * HOUR, []);
    expect(await s.open(NOW)).toEqual(["Refill Myshka's dry feeder"]);
  });

  it("stays quiet after he ticks it off, though the fountain's countdown was never reset, and asks again next time", async () => {
    const s = setup(), due = [reading("fountain", ["filter due"])];
    await s.run(NOW, due);
    await s.run(NOW + HOUR, due);
    await s.tick(NOW + HOUR + 60_000);
    for (const d of [0, 1, 10, 20]) await s.run(NOW + 2 * HOUR + d * DAY, due);
    expect(await s.open(NOW)).toEqual([]);
    await s.run(NOW + 26 * DAY, due);
    await s.run(NOW + 26 * DAY + HOUR, due);
    expect(await s.open(NOW)).toEqual(["Change the filter in Myshka's fountain"]);
  });

  it("reads once an hour and never at night, and the vacuum's parts once a day", async () => {
    const s = setup(), vac = [reading("vacuum", [])], parts: VacuumPart[] = [{ id: "filter", left: 0, hours: -3 }, { id: "sensors", left: 40, hours: 12 }];
    expect(await s.run(NOW, vac, parts)).toBe("read");
    expect(await s.run(NOW + 300_000, vac, parts)).toBe("idle");
    await s.run(NOW + HOUR, vac, parts);
    expect([s.reads(), s.partReads()]).toEqual([2, 1]);
    expect(await s.open(NOW)).toEqual(["Change the vacuum's filter"]);
    expect(await s.run(NOW + 12 * HOUR, vac, parts)).toBe("idle");
    await s.run(NOW + DAY, vac, [{ id: "filter", left: 100, hours: 150 }]);
    expect(await s.open(NOW)).toEqual([]);
  });

  it("asks for nothing on an alert it has no job for", () => {
    expect(needsOf([reading("litter", ["bonnet off", "constructor"])], null).wanted.size).toBe(0);
  });
});

describe("what no machine says itself", () => {
  // Every day at 1 PM; NOW is noon.
  const vac = (more: Partial<DeviceReading> = {}) => [reading("vacuum", [], { schedule: [{ time: "13:00", days: [], on: true }], ...more })];
  const SLOT = NOW + HOUR, missed = "The vacuum missed its scheduled clean, send it out";

  it("asks once when a scheduled clean never began, and ticks it off after the next clean", async () => {
    const s = setup(), before = NOW - DAY + HOUR;
    for (let h = 0; h <= 5; h++) await s.run(NOW + h * HOUR, vac(), null, before);
    expect(await s.open(NOW)).toEqual([missed]);
    await s.run(NOW + 6 * HOUR, vac(), null, NOW + 5.5 * HOUR);
    expect(await s.open(NOW)).toEqual([]);
  });

  it("doesn't ask when it went out, and then stops asking the vacuum", async () => {
    const s = setup();
    for (let h = 0; h <= 7; h++) await s.run(NOW + h * HOUR, vac(), null, SLOT + 20_000);
    expect([await s.open(NOW), s.asks()]).toEqual([[], 1]);
  });

  it("doesn't call a time missed that was set after it had gone by, or when the vacuum doesn't say", async () => {
    const s = setup();
    for (let h = 3; h <= 7; h++) await s.run(NOW + h * HOUR, vac(), null, NOW - 3 * DAY);
    expect(await s.open(NOW)).toEqual([]);
    const t = setup();
    for (let h = 0; h <= 7; h++) await t.run(NOW + h * HOUR, vac(), null, null);
    expect(await t.open(NOW)).toEqual([]);
  });

  it("asks to check a machine that has been offline for a day, and not after an hour", async () => {
    const s = setup(), off = [reading("litter", [], { online: false })];
    for (let h = 0; h <= 8; h++) await s.run(NOW + h * HOUR, off);
    expect(await s.open(NOW)).toEqual([]);
    await s.run(NOW + 21 * HOUR, off);
    expect(await s.open(NOW)).toEqual(["Check the Litter-Robot, it has been offline for a day"]);
    await s.run(NOW + 22 * HOUR, [reading("litter", [])]);
    expect(await s.open(NOW)).toEqual([]);
  });
});

describe("what isn't usual for the cat", () => {
  it("asks once to check on him when the litter box goes a day unused, and lets it go when he uses it", async () => {
    const s = setup(), box = (at: number) => [reading("litter", [], { lastUse: new Date(at).toISOString() })];
    await s.run(NOW, box(NOW - 25 * HOUR));
    await s.run(NOW + HOUR, box(NOW - 25 * HOUR));
    expect(await s.open(NOW)).toEqual(["Check on Myshka, he hasn't used the litter box in a day"]);
    await s.run(NOW + 2 * HOUR, box(NOW + 1.5 * HOUR));
    expect(await s.open(NOW)).toEqual([]);
  });
});
