import { describe, expect, it } from "vitest";
import type { SecurityFeed } from "../../../api/security-feed.ts";
import { complianceScore, FLOOR, governanceScore, postureScores, securityScore } from "./posture.ts";

const scan = (id: string, state: "pass" | "fail") => ({ id, name: id, scope: "main", state, conclusion: null, at: null, url: null });
const feed = (states: ("pass" | "fail")[], score: number | null) =>
  ({ at: "", features: [], alerts: { codeScanning: null, dependabot: null }, workflows: [scan("checks", "fail"), scan("e2e", "fail"), ...states.map((s, i) => scan(["codeql", "scorecard", "dependency-review"][i]!, s))], scorecard: score === null ? null : { score, date: "", checks: [] } }) as unknown as SecurityFeed;

describe("the posture scores (#1365)", () => {
  // Nikita, 2026-12-23: "it should never dip below 80%". A change that takes one under is stopped here, before it ships.
  it("Compliance and Governance stay at or above the floor", () => {
    expect(complianceScore()).toBeGreaterThanOrEqual(FLOOR);
    expect(governanceScore()).toBeGreaterThanOrEqual(FLOOR);
  });

  it("Governance counts an agent only when it has evals", () => {
    expect(governanceScore([{ evals: ["a"] }, { evals: [] }])).toBe(50);
  });

  it("Security moves with the scans and the Scorecard, and leaves out the checks and the browser tests", () => {
    expect(postureScores(feed(["pass", "pass", "pass"], 6.3)).security).toBeGreaterThanOrEqual(FLOOR);
    expect(postureScores(feed(["fail", "fail", "fail"], 6.3)).security).toBeLessThan(FLOOR);
    expect(securityScore({ reported: 0, failing: 0 }, null)).toBeGreaterThan(90);
  });

  it("has no Security score until both halves have been read", () => {
    expect(postureScores(null).security).toBeNull();
    expect(postureScores(feed(["pass"], null)).security).toBeNull();
    expect(postureScores(feed([], 6)).security).toBeNull();
  });
});
