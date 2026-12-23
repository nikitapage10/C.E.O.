import { describe, expect, it } from "vitest";
import type { BenchView, Live, Print, Spool } from "./bench.ts";
import { enough, grownOf, leftText, screenOf, spoolName, totals } from "./words.ts";

const now = new Date(2026, 11, 23, 10, 0).getTime();
const live: Live = { name: "P2S", model: "p2s", product: "P2S", state: "printing", title: "Stand", percent: 62, startedAt: null, endsAt: now + 90 * 60_000, layer: 50, layers: 200, nozzle: 220, bed: 60, trays: [], at: now, deepAt: now };
const spool = (o: Partial<Spool>): Spool => ({ id: "a1", from: "account", brand: "Bambu Lab", type: "PLA", name: "Jade White", color: "#ffffff", left: 500, full: 1000, loaded: false, ...o });

describe("the Workshop's words (#1366)", () => {
  it("grows the print by layers when it has them, by percent otherwise, and not at all when idle", () => {
    expect(grownOf(live)).toBe(0.25);
    expect(grownOf({ ...live, layer: null })).toBe(0.62);
    expect(grownOf({ ...live, state: "finished" })).toBe(0);
    expect(grownOf(null)).toBe(0);
  });
  it("says when it is done", () => {
    expect(leftText(live, now)).toBe("1 h 30 min left, done at 11:30 AM");
    expect(leftText({ ...live, endsAt: now + 20 * 3_600_000 }, now)).toBe("20 h left, done tomorrow at 6:00 AM");
    expect(leftText({ ...live, endsAt: now - 1 }, now)).toBe("Due any minute");
    expect(leftText({ ...live, endsAt: null }, now)).toBe("");
  });
  it("names a spool once, and finds the ones with enough on them", () => {
    expect(spoolName(spool({}))).toBe("Bambu Lab PLA Jade White");
    expect(spoolName(spool({ name: "PLA Matte Ivory" }))).toBe("Bambu Lab PLA Matte Ivory");
    const list = [spool({ id: "a", left: 90 }), spool({ id: "b", left: 900 }), spool({ id: "c", left: 300, loaded: true }), spool({ id: "d", type: "PETG", left: 999 })];
    expect(enough(list, "PLA", 100).map((s) => s.id)).toEqual(["c", "b"]);
  });
  it("adds up what was finished", () => {
    const p = (result: Print["result"]): Print => ({ id: result, title: "", result, startedAt: now, endedAt: null, grams: 50, seconds: 7200, colors: [], type: "PLA", cover: false });
    expect(totals([p("done"), p("done"), p("failed"), p("running")])).toEqual({ done: 2, stopped: 1, hours: 4, grams: 100 });
  });
  it("puts only what is known on the printer's screen", () => {
    const view = { account: { state: "none" }, live: null } as unknown as BenchView;
    expect(screenOf(null, "P2S")).toEqual({ big: "P2S", line: "Not connected yet", foot: "" });
    expect(screenOf(view, "P2S").line).toBe("Not connected yet");
    expect(screenOf({ ...view, live }, "P2S")).toEqual({ big: "62%", line: "Stand", foot: "Layer 50 of 200" });
    expect(screenOf({ ...view, live: { ...live, state: "idle", title: "" } }, "P2S")).toEqual({ big: "Ready to print", line: "P2S", foot: "Nozzle 220°   Bed 60°" });
  });
});
