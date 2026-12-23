import { useMemo } from "react";
import { biggestMoves, floorWord } from "../data/floor.ts";
import { labels } from "../data/hall.ts";
import { money, moveTone, pct, type PmBoard, type PmStatus } from "../data/polymarket.ts";
import { readLine } from "./MarketView.tsx";

/**
 * The floor's words: how the day stands, and how to read the columns. The markets on the floor say themselves on their
 * own columns, so they aren't listed here; the news starts right under the hall.
 */
export function FloorHud({ board, status, standing, now }: { board: PmBoard | null; status: PmStatus; standing: ReadonlySet<string>; now: number }) {
  const word = floorWord(board);
  const lead = useMemo(() => biggestMoves((board?.top ?? []).filter((m) => standing.has(m.id)))[0] ?? null, [board, standing]);
  const traded = (board?.top ?? []).reduce((x, m) => x + m.volume24h, 0);
  return (
    <div className="xc-hud">
        <p className="xc-eyb" data-state={board?.stale ? "stale" : status}>
          <i aria-hidden="true" />
          {readLine(status, board, now)}
        </p>
        <h1 className="xc-h1 desk__title">
          The floor is <em>{word}</em>.
        </h1>
        {lead ? (
          <p className="xc-lead">
            {labels([lead]).get(lead.id)!.name}: {moveTone(lead.change24h) === "up" ? "up" : "down"} {Math.abs(Math.round(lead.change24h! * 100))} points since yesterday, to {pct(lead.prob)}.
          </p>
        ) : (
          <p className="xc-lead">{board ? "Nothing here has moved a point since yesterday." : "The odds show here once Polymarket answers."}</p>
        )}
        {board && (
          <p className="xc-key">
            <svg viewBox="0 0 20 44" width="20" height="44" aria-hidden="true">
              <rect x="4.5" y="1.5" width="11" height="41" rx="1.5" />
              <path className="xc-key-fill" d="M5.5 24h9v18h-9z" />
              <path className="xc-key-was" d="M2 15h16" />
            </svg>
            <span>
              Gold fills to the chance. The pale ring is yesterday. {money(traded)} traded on the ten busiest today, no sports.
            </span>
          </p>
        )}
    </div>
  );
}
