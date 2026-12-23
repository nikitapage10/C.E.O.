import { useEffect, useMemo, useRef, useState } from "react";
import { useRoomReady } from "@ceo/engine/web/roomReady.ts";
import { sectionOf } from "@ceo/engine/web/sections.ts";
import { ViewBar } from "@ceo/engine/web/ViewBar.tsx";
import { navigateTo, usePathname } from "../../../apps/world/src/route.ts";
import { openCalls, pct, pts, startGreen, useGreen } from "../data/league.ts";
import { SECTIONS, type GreenView } from "../sections.ts";
import { bowlCalls, bowlView, lineups } from "./bowlView.ts";
import { BoothView } from "./BoothView.tsx";
import { BowlStage } from "./BowlStage.tsx";
import { GameHud, whyEmpty } from "./GameHud.tsx";
import { LeagueView } from "./LeagueView.tsx";
import { LineupView } from "./LineupView.tsx";
import { MovesView } from "./MovesView.tsx";
// The flow kit's type (Bodoni, Jost, flow.css); the bowl draws its own scene.
import "@ceo/desk/flow/index.ts";
import "./green.css";

/**
 * The Green (#225, live since #252, the bowl since #824): Nikita's Sleeper league, "Horse Meat", as a football stadium at
 * night. One calm screen (Nikita, 2026-12-23: "it's kind of a little bit overwhelming"): the stadium fills it, this
 * week's game is set in its corner with the one or two things to do, and everything else is a view of its own on the
 * bar along the bottom (`sections.ts`). A view opens beside the field while the stadium flies to its own place to watch
 * from (`shot` in bowl.ts), so there is one thing to read at a time and nothing piled above it.
 *
 * Every number is the board's (Sleeper and FantasyPros); an empty board is an empty field. Read-only: the moves are made
 * in Sleeper. Faces and logos are Sleeper's public images; one that doesn't load falls back to initials. Nothing moves
 * under prefers-reduced-motion, which the light version turns on.
 */

/** The room's gold; its lime stays the Desk's mark for the Green elsewhere. */
const GOLD = "201,168,92";

const ICONS: Record<GreenView, React.ReactNode> = {
  game: (
    <>
      <path d="M4 7.5h16v9H4zM12 7.5v9M8 7.5V5M16 7.5V5" />
      <path d="M7 12h2M15 12h2" />
    </>
  ),
  lineup: <path d="M5 13a7 7 0 0 1 14 0v3.2h-5.2L13 13.6h6M5 13v4.6h4.4l1-1.8" />,
  moves: <path d="M4 8.5h13M13.5 5l3.5 3.5-3.5 3.5M20 15.5H7M10.5 12 7 15.5l3.5 3.5" />,
  league: <path d="M8 4.5h8v5a4 4 0 0 1-8 0zM8 6H5c0 3 1 4.6 3.2 4.8M16 6h3c0 3-1 4.6-3.2 4.8M12 13.5V17M8.5 19.5h7M9.5 19.5 10 17h4l.5 2.5" />,
  booth: <path d="M12 4a2.6 2.6 0 0 1 2.6 2.6v4a2.6 2.6 0 0 1-5.2 0v-4A2.6 2.6 0 0 1 12 4zM6.5 10.5a5.5 5.5 0 0 0 11 0M12 16v3.5M9 19.5h6" />,
};

/** The view the address names; while another room is on screen, the one last shown here. */
function useView(): GreenView {
  const pathname = usePathname();
  const last = useRef<GreenView>("game");
  if (pathname.split("/")[1] === "green") last.current = sectionOf(SECTIONS, pathname).id;
  return last.current;
}

const pathOf = (v: GreenView) => SECTIONS.find((s) => s.id === v)!.path;
const go = (path: string) => navigateTo(path + window.location.search);

export function Green() {
  useEffect(() => startGreen(), []);
  const status = useGreen((s) => s.status);
  const board = useGreen((s) => s.board);
  useRoomReady(status !== "idle");
  const view = useView();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  /** The starter opened, from the field or his row. */
  const [sel, setSel] = useState<string | null>(null);
  const ups = useMemo(() => lineups(board), [board]);
  const scene = useMemo(() => bowlView(board, ups), [board, ups]);

  // Escape goes back to the game. Not while something is being typed, nor over a dialog.
  useEffect(() => {
    if (view === "game") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement | null)?.closest?.("input, textarea, [role=dialog]")) go(pathOf("game"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view]);
  // Each view opens at its top.
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    sheet.current?.scrollTo?.(0, 0);
  }, [view]);

  const m = board?.matchup;
  const label = m ? `Week ${m.week}. Projected ${pts(m.me.proj)} to ${m.them ? pts(m.them.proj) : "a bye"}.${m.win !== null ? ` Win chance ${pct(m.win)}.` : ""}` : whyEmpty(status);
  const changes = openCalls(board).filter((c) => c.change).length;

  return (
    <div className="wv-page fl-page gd-root" data-room="green" data-view={view} style={{ "--fl-accent": GOLD } as React.CSSProperties}>
      <BowlStage
        view={scene}
        ups={ups}
        shot={view}
        week={board?.week ?? 0}
        label={label}
        onMan={(id) => {
          setSel(id);
          if (view !== "lineup") go(pathOf("lineup"));
        }}
      >
        {view === "game" ? (
          <GameHud key="game" board={board} status={status} onGo={(to) => go(pathOf(to))} />
        ) : (
          <section key={view} ref={sheet} className="gd-sheet" aria-label={SECTIONS.find((s) => s.id === view)!.label}>
            {view === "booth" ? (
              <BoothView board={board} now={now} />
            ) : !board ? (
              <p className="gd-lead">{whyEmpty(status)}</p>
            ) : view === "lineup" ? (
              <LineupView board={board} sel={sel} onSel={setSel} />
            ) : view === "moves" ? (
              <MovesView board={board} />
            ) : (
              <LeagueView board={board} now={now} />
            )}
          </section>
        )}
      </BowlStage>
      <ViewBar sections={SECTIONS} current={view} icons={ICONS} go={go} label="The Green's views" marks={{ lineup: changes, moves: bowlCalls(board).some((c) => c.go === "moves") ? (board?.bids?.length ?? 0) : 0 }} />
    </div>
  );
}
