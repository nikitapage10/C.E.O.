import type { SecurityFeed } from "../../../api/security-feed.ts";
import { RUNTIME_AGENTS } from "./agents.ts";
import { BOUNDARIES, EVALS, owaspTally, OWASP_LLM } from "./model.ts";

/**
 * The Boiler Room's three posture scores (#1365), worked out once for the pages and for the server that watches them.
 * None may sit under FLOOR: the hourly scan (api/desk-pings.ts) pings Nikita when one does, and again only after it has
 * recovered and dropped once more. A score is raised by closing the gap it measures, never by changing the sum here.
 */

export const FLOOR = 80;

export type PostureId = "compliance" | "governance" | "security";
export const POSTURE_NAME: Record<PostureId, string> = { compliance: "Compliance", governance: "Governance", security: "Security" };

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/** The scans the Security score counts: the browser tests and the checks have gauges of their own (#1084). */
export function securityScans(feed: Pick<SecurityFeed, "workflows"> | null) {
  const reported = feed?.workflows.filter((w) => (w.state === "pass" || w.state === "fail") && w.id !== "e2e" && w.id !== "checks") ?? [];
  return { reported, failing: reported.filter((w) => w.state === "fail") };
}

/** Share of the OWASP LLM risks that apply here with a control in place. */
export function complianceScore(): number {
  const t = owaspTally();
  return pct(t.covered + t.tracked, OWASP_LLM.length - t["not-applicable"]);
}

/** Share of the runtime agents with an eval suite behind them. */
export const governanceScore = (agents: readonly { evals: readonly string[] }[] = RUNTIME_AGENTS): number => pct(agents.filter((a) => a.evals.length).length, agents.length);

/** An even blend of the shares that have been read: boundaries live, injection tests passing, scans green, the Scorecard. */
export function securityScore(scans: { reported: number; failing: number }, scorecard: number | null): number {
  const live = BOUNDARIES.filter((b) => !b.planned).length;
  const shares = [live / BOUNDARIES.length, EVALS.total ? EVALS.passing / EVALS.total : 0, scans.reported ? (scans.reported - scans.failing) / scans.reported : null, scorecard !== null ? scorecard / 10 : null].filter((x): x is number => x !== null);
  return Math.round((shares.reduce((s, x) => s + x, 0) / shares.length) * 100);
}

/** All three. Security is null until both the scans and the Scorecard have been read: a feed that is down is not a low score. */
export function postureScores(feed: SecurityFeed | null): Record<PostureId, number | null> {
  const s = securityScans(feed);
  const card = feed?.scorecard?.score ?? null;
  return { compliance: complianceScore(), governance: governanceScore(), security: s.reported.length && card !== null ? securityScore({ reported: s.reported.length, failing: s.failing.length }, card) : null };
}
