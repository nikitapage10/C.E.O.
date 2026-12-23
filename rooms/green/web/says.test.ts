import { describe, expect, it } from "vitest";
import type { GreenBoard } from "../data/league.ts";
import { boothSays, leagueSays, lineupSays, movesSays } from "./says.ts";

const board = (o: object) => ({ league: { name: "Horse Meat", teams: 12 }, me: { rank: 1 }, roster: { starters: [], bench: [], reserve: [] }, matchup: null, calls: [], bids: [], ...o }) as unknown as GreenBoard;

describe("the line each part of the Green opens with", () => {
  it("says how it stands from the board alone", () => {
    expect(lineupSays(board({}))).toBe("Your lineup's set.");
    expect(movesSays(board({}))).toBe("Nobody on the wire stands out.");
    expect(movesSays(board({ bids: [{}] }))).toBe("One bid worth placing.");
    expect(leagueSays(board({}))).toBe("1st of 12.");
    expect(leagueSays(board({ me: { rank: null } }))).toBe("Horse Meat.");
    expect(boothSays(null)).toBe("The Commentator writes when you ask.");
  });
});
