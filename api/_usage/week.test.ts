import { describe, expect, it } from "vitest";
import type { ClaudeThread, OutsideKept } from "./outside.ts";
import { memoryBlob } from "./testing.ts";
import { claudeWeek, nextWeek, PC_STATUS_PATH, readPcWeek, readWeek, readWeekInput, saveWeek, WEEK_MS, WEEK_PATH } from "./week.ts";

/** What is left of Claude's week. Every figure is made up. */

const NOW = Date.parse("2027-01-06T18:00:00Z");
const RESET = Date.parse("2027-01-08T16:00:00Z");
const claude = (usd: number, created = "2027-01-02T00:00:00.000Z"): OutsideKept["claude"] => {
  const t: ClaudeThread = { id: "threadAAAA1", title: "Paint the shed", model: "claude-opus-5-6", created, last: "2027-01-06T00:00:00.000Z", tokensIn: 1, tokensOut: 1, cacheRead: 1, cacheWrite: 1, usd };
  return { at: NOW, since: Date.parse("2026-12-23T07:00:00Z"), threads: { [t.id]: t }, growth: {} };
};

describe("what is left of Claude's week", () => {
  it("asks until something is typed, and takes only a percent and a reset inside a week", () => {
    expect(claudeWeek(null, claude(50), NOW)).toMatchObject({ state: "ask", left: null, usd: 50 });
    expect(readWeekInput({ used: 40, resetsAt: RESET }, NOW)).toEqual({ used: 40, resetsAt: RESET });
    for (const bad of [null, [], {}, { used: 101, resetsAt: RESET }, { used: "40", resetsAt: RESET }, { used: 40, resetsAt: NOW - 1 }, { used: 40, resetsAt: NOW + 2 * WEEK_MS }, { used: 40, resetsAt: RESET, more: 1 }]) expect(readWeekInput(bad, NOW)).toBeNull();
  });

  it("shows what was typed, then carries it forward by what the threads use", () => {
    const kept = nextWeek(null, { used: 40, resetsAt: RESET }, claude(200), NOW);
    expect(kept.perPct).toBeCloseTo(5);
    expect(claudeWeek(kept, claude(200), NOW)).toMatchObject({ state: "said", left: 60 });
    expect(claudeWeek(kept, claude(250), NOW + 1)).toMatchObject({ state: "estimate", left: 50, resetsAt: RESET });
    expect(claudeWeek(kept, claude(9_000), NOW + 1)!.left).toBe(0);
  });

  it("starts the next week full, at the rate it learned", () => {
    const kept = nextWeek(null, { used: 40, resetsAt: RESET }, claude(200), NOW);
    expect(claudeWeek(kept, claude(200), RESET + 3 * 86_400_000)).toMatchObject({ state: "estimate", left: 100, resetsAt: RESET + WEEK_MS, usd: 0 });
  });

  it("learns no rate from a week with a missing share or a tiny percent, and keeps the one it had", () => {
    const old = { ...claude(900, "2026-11-01T00:00:00.000Z")!, since: NOW };
    const kept = nextWeek(null, { used: 40, resetsAt: RESET }, old, NOW);
    expect(kept.perPct).toBeNull();
    expect(claudeWeek(kept, { ...old, threads: claude(950)!.threads }, NOW + 1)).toMatchObject({ state: "said", left: 60 });
    expect(claudeWeek(kept, old, RESET + 1)).toMatchObject({ state: "ask", left: null });
    expect(nextWeek({ ...kept, perPct: 7 }, { used: 0, resetsAt: RESET }, old, NOW).perPct).toBe(7);
  });

  it("learns from two readings in one week", () => {
    const old = { ...claude(900, "2026-11-01T00:00:00.000Z")!, since: NOW };
    const first = nextWeek(null, { used: 40, resetsAt: RESET }, old, NOW);
    expect(nextWeek(first, { used: 50, resetsAt: RESET }, claude(930), NOW + 1).perPct).toBeCloseTo(3);
  });
});

describe("the reading from his PC", () => {
  const status = (used: number, at = NOW - 60_000, resetsAt = RESET) => ({ host: "PC", state: "idle", claude_week: { used, resetsAt, at } });

  it("takes a sensible reading only", () => {
    expect(readPcWeek(status(23.5), NOW)).toEqual({ used: 23.5, resetsAt: RESET, at: NOW - 60_000 });
    for (const bad of [null, {}, { claude_week: "40" }, status(140), status(40, NOW + 3_600_000), status(40, NOW - 3 * WEEK_MS), status(40, NOW, NOW - 1)]) expect(readPcWeek(bad, NOW)).toBeNull();
  });

  it("wins when it is newer, stands as read, and writes each one down once", async () => {
    const blob = memoryBlob();
    const put = (path: string, v: unknown) => blob.put(path, JSON.stringify(v), { contentType: "application/json", addRandomSuffix: false, allowOverwrite: true });
    const kept = async () => JSON.parse(await new Response((await blob.get(WEEK_PATH))!.stream).text());
    await saveWeek(blob, { used: 10, resetsAt: RESET }, claude(50), NOW - 3_600_000);
    expect(await readWeek(blob, claude(50), NOW)).toMatchObject({ used: 10 });
    await put(PC_STATUS_PATH, status(40));
    const week = await readWeek(blob, claude(200), NOW);
    expect(claudeWeek(week, claude(260), NOW)).toMatchObject({ state: "said", from: "pc", left: 60, saidAt: NOW - 60_000 });
    expect(await kept()).toMatchObject({ used: 40, from: "pc" });
    await put(PC_STATUS_PATH, status(42, NOW));
    expect(await readWeek(blob, claude(200), NOW)).toMatchObject({ used: 42, at: NOW });
    expect(await kept()).toMatchObject({ used: 40 });
    expect(claudeWeek(week, claude(200), NOW)!.readings.map((r) => r.used)).toEqual([10, 40]);
    await saveWeek(blob, { used: 55, resetsAt: RESET }, claude(200), NOW + 1);
    expect(claudeWeek(await readWeek(blob, claude(200), NOW + 2), claude(200), NOW + 2)).toMatchObject({ from: "you", left: 45 });
  });
});
