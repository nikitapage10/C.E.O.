import { useEffect, useMemo, useState } from "react";
import { RoomPart, useRoomParts } from "@ceo/engine/web/RoomPart.tsx";
import { useRoomReady } from "@ceo/engine/web/roomReady.ts";
import { usePathname } from "../../../apps/world/src/route.ts";
import { useGreenAnalysis } from "../data/analysis.ts";
import { pct, pts, startGreen, useGreen } from "../data/league.ts";
import { PARTS } from "../parts.ts";
import { bowlView, lineups } from "./bowlView.ts";
import { BoothView } from "./BoothView.tsx";
import { BowlStage } from "./BowlStage.tsx";
import { GameHud, whyEmpty } from "./GameHud.tsx";
import { LeagueView } from "./LeagueView.tsx";
import { LineupView } from "./LineupView.tsx";
import { MovesView } from "./MovesView.tsx";
import { boothSays, leagueSays, lineupSays, movesSays } from "./says.ts";
// The flow kit's type (Bodoni, Jost, flow.css); the bowl draws its own scene.
import "@ceo/desk/flow/index.ts";
import "./green.css";

/**
 * The Green (#225, live since #252, the bowl since #824): Nikita's Sleeper league, "Horse Meat", as a football stadium at
 * night, all of it on one page (Nikita, 2026-12-23: he didn't like it split into several rooms). The stadium stands on
 * top with this week's game beside the field; under it, on the same page, the lineup, the moves, the league and the
 * booth, each opening with one line on how it stands, and what few visits need folded in place. Calm by order, not by
 * hiding: what to do now comes first, and nothing is laid over the field.
 *
 * Every number is the board's (Sleeper and FantasyPros); an empty board is an empty field. Read-only: the moves are made
 * in Sleeper. Faces and logos are Sleeper's public images; one that doesn't load falls back to initials. Nothing moves
 * under prefers-reduced-motion, which the light version turns on.
 */

/** The room's gold; its lime stays the Desk's mark for the Green elsewhere. */
const GOLD = "201,168,92";

export function Green() {
  useEffect(() => startGreen(), []);
  useEffect(() => void useGreenAnalysis.getState().load(), []);
  const status = useGreen((s) => s.status);
  const board = useGreen((s) => s.board);
  const call = useGreenAnalysis((s) => s.analysis);
  useRoomReady(status !== "idle");
  const parts = useRoomParts("green", PARTS, usePathname(), status !== "idle");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  /** The starter opened, from the field or his row. */
  const [sel, setSel] = useState<string | null>(null);
  const ups = useMemo(() => lineups(board), [board]);
  const scene = useMemo(() => bowlView(board, ups), [board, ups]);

  const m = board?.matchup;
  const label = m ? `Week ${m.week}. Projected ${pts(m.me.proj)} to ${m.them ? pts(m.them.proj) : "a bye"}.${m.win !== null ? ` Win chance ${pct(m.win)}.` : ""}` : whyEmpty(status);
  const part = { room: "green", parts };

  return (
    <div className="wv-page fl-page gd-root" data-room="green" style={{ "--fl-accent": GOLD } as React.CSSProperties}>
      <BowlStage
        view={scene}
        ups={ups}
        week={board?.week ?? 0}
        label={label}
        onMan={(id) => {
          setSel(id);
          parts.show("lineup");
        }}
      >
        <GameHud board={board} status={status} onGo={parts.show} />
      </BowlStage>
      <div className="rp-page">
        <div className="rp-col">
          {board && (
            <RoomPart {...part} id="lineup" label="Lineup" says={lineupSays(board)} order={1}>
              <LineupView board={board} sel={sel} onSel={setSel} />
            </RoomPart>
          )}
          <RoomPart {...part} id="booth" label="Booth" says={boothSays(call)} order={4}>
            <BoothView board={board} now={now} />
          </RoomPart>
        </div>
        <div className="rp-col">
          {board && (
            <>
              <RoomPart {...part} id="moves" label="Moves" says={movesSays(board)} order={2}>
                <MovesView board={board} />
              </RoomPart>
              <RoomPart {...part} id="league" label="League" says={leagueSays(board)} order={3}>
                <LeagueView board={board} now={now} />
              </RoomPart>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
