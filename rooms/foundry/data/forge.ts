import { CREW, crewOf, MAX_AT_ONCE, runningNow, rustyHands, type Crate, type CrewId, type OpenPr } from "../../../apps/world/src/foundry.ts";

/**
 * The jobs in flight and where each stands (#432), from GitHub: the issue's labels (working, ready, stuck, paused), the
 * crew's cap (runningNow) and, between building and shipped, the job's open pull request and its checks
 * (api/foundry-feed.ts). The factory hall puts them at its stations (hall.ts). No DOM here, so it is unit tested.
 */

/** A build in flight: anything that isn't an idea waiting for a pick, or an idea that's being built. */
export const isBuild = (c: Crate) => c.kind !== "idea" || c.state === "working";

/** A job in flight is building now, waiting its turn (past the cap), or paused for a fix. */
export type FlightState = "running" | "waiting" | "paused";

/** Where a job stands on its lane. */
export type Stage =
  /** Past the cap: held at the forge's mouth. */
  | "waiting"
  /** Paused for a fix: its branch is pushed, it resumes when the fix ships. */
  | "paused"
  /** At the forge, no pull request yet. */
  | "building"
  /** Its pull request is open, no checks reported yet. */
  | "pr"
  /** Its checks are running. */
  | "checks"
  /** Its checks are red. */
  | "red"
  /** Its checks are green: about to merge. */
  | "green"
  /** Waiting for Nikita's OK (a test needs them). */
  | "ready"
  /** Stuck after every rung, or blocked on Nikita's call. */
  | "stuck";

export interface Lane {
  crate: Crate;
  /** Who has hands on it: Rusty, Dusty, Gusty or Musty on Rusty's work; Rocky or Rivet on theirs. */
  hand: string;
  who: CrewId;
  flight: FlightState;
  stage: Stage;
  /** Its open pull request, when it has one. */
  pr: OpenPr | null;
}

/** The lanes on the stage: the cap's four. */
export const LANES = MAX_AT_ONCE;

const FLIGHT_RANK: Record<string, number> = { running: 0, stuck: 1, ready: 1, waiting: 2, paused: 3 };

/** A job's open pull request: the newest that works on its issue. */
export function prFor(crate: Crate, prs: readonly OpenPr[]): OpenPr | null {
  let best: OpenPr | null = null;
  for (const p of prs) if (p.issue === crate.number && (!best || p.at > best.at)) best = p;
  return best;
}

/** Where a job stands, from its labels, the cap and its pull request. */
export function stageOf(crate: Crate, flight: FlightState, pr: OpenPr | null): Stage {
  if (crate.state === "stuck") return "stuck";
  if (crate.state === "ready") return "ready";
  if (flight === "paused") return "paused";
  if (flight === "waiting") return "waiting";
  if (!pr) return "building";
  return pr.checks === "running" ? "checks" : pr.checks === "fail" ? "red" : pr.checks === "pass" ? "green" : "pr";
}

/**
 * The jobs in flight: every build in hand (working, waiting for an OK, or stuck), the ones really running first, then
 * those that need Nikita, then those waiting their turn or paused; newest first within each. The first {@link LANES}
 * get a lane; the rest are counted on "+N more".
 */
export function forgeLanes(crates: Crate[], prs: readonly OpenPr[] = []): { lanes: Lane[]; more: Lane[] } {
  const { running } = runningNow(crates);
  const hands = rustyHands(crates);
  const all = crates
    .filter((c) => isBuild(c) && (c.state === "working" || c.state === "ready" || c.state === "stuck"))
    .map((c): Lane => {
      const flight: FlightState = c.paused ? "paused" : running.has(c.number) || c.state !== "working" ? "running" : "waiting";
      const who = crewOf(c, crates);
      const pr = prFor(c, prs);
      return { crate: c, who, hand: hands.get(c.number) ?? CREW[who].name, flight, pr, stage: stageOf(c, flight, pr) };
    })
    .sort((a, b) => FLIGHT_RANK[rankKey(a)]! - FLIGHT_RANK[rankKey(b)]! || b.crate.updatedAt - a.crate.updatedAt);
  return { lanes: all.slice(0, LANES), more: all.slice(LANES) };
}

const rankKey = (l: Lane) => (l.crate.state === "working" ? l.flight : l.crate.state);
