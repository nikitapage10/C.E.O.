import type { GreenAnalysis } from "../data/analysis.ts";
import { openCalls, ordinal, pct, type GreenBoard } from "../data/league.ts";

/** The one line each part of the page opens with: how it stands, so a closed part on a phone still says what matters. */

export function lineupSays(board: GreenBoard): string {
  const changes = openCalls(board).filter((c) => c.change).length;
  return changes ? `${changes === 1 ? "One change" : `${changes} changes`} to make.` : "Your lineup's set.";
}

export function movesSays(board: GreenBoard): string {
  const n = board.bids?.length ?? 0;
  return n ? `${n === 1 ? "One bid" : `${n} bids`} worth placing.` : "Nobody on the wire stands out.";
}

export function leagueSays(board: GreenBoard): string {
  const at = board.me.rank ? `${ordinal(board.me.rank)} of ${board.league.teams}` : board.league.name;
  return board.odds ? `${at}, ${pct(board.odds.playoff)} to make the playoffs.` : `${at}.`;
}

export const boothSays = (a: Pick<GreenAnalysis, "headline"> | null): string => a?.headline ?? "The Commentator writes when you ask.";
