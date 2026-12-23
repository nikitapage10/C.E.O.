import type { RoomSection } from "@ceo/engine/web/sections.ts";

/**
 * The Green's views (`@ceo/engine/web/sections.ts`): this week's game first, at /green, then the lineup, the moves, the
 * league and the booth at their own addresses. Each opens beside the stadium, which flies to its own place to watch from.
 */
export type GreenView = "game" | "lineup" | "moves" | "league" | "booth";

export const SECTIONS: (RoomSection & { id: GreenView })[] = [
  { id: "game", label: "Game", path: "/green", hint: "This week's matchup and what to do about it" },
  { id: "lineup", label: "Lineup", path: "/green/lineup", hint: "Start or sit, slot by slot against theirs, and the bench" },
  { id: "moves", label: "Moves", path: "/green/moves", hint: "Waiver bids worth placing, a trade idea, the byes" },
  { id: "league", label: "League", path: "/green/league", hint: "The table, the playoff race, the news and the latest moves" },
  { id: "booth", label: "Booth", path: "/green/booth", hint: "The Commentator's written call, and where the numbers come from" },
];
