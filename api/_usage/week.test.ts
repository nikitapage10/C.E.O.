import { describe, expect, it } from "vitest";
import type { ClaudeThread, OutsideKept } from "./outside.ts";
import { claudeWeek, nextWeek, readWeekInput, WEEK_MS } from "./week.ts";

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
