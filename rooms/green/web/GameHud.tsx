import { locked, needToWin, ordinal, pct, pts, sideDone, stillToPlay, type GreenBoard, type GreenSide, type GreenStatus } from "../data/league.ts";
import { bowlCalls, type BowlCall } from "./bowlView.ts";
import { WinBar } from "./bits.tsx";

/**
 * This week's game, set over the stadium's near corner: the one line that matters, the score, and what there is to do
 * about it. Each line under "This week" goes to the part of the page that explains it; on a phone the parts themselves
 * start right under the field and say the same, so the lines are left out there.
 */

/** The week in one line, from the board's own win chance. In the playoffs (more weeks than games) there is no record to grow. */
export function headline(board: GreenBoard): { lead: string; rest: string } {
  const m = board.matchup;
  if (!m) return { lead: "No game", rest: `in week ${board.week}.` };
  if (!m.them) return { lead: "Bye week.", rest: "Rest up." };
  if (locked(m)) return { lead: "It's won.", rest: "Their side is done." };
  if (m.win === null) return { lead: "Kickoff", rest: "pending." };
  const [w = NaN, l = NaN] = board.me.record.split("-").map(Number);
  const season = Number.isFinite(w + l) && m.week <= w + l + 1;
  return { lead: pct(m.win), rest: season && m.win >= 0.5 ? `to make it ${w + 1} wins.` : `to win week ${m.week}.` };
}

export const whyEmpty = (status: GreenStatus): string =>
  status === "idle" ? "Reading the league…" : status === "failed" ? "Sleeper isn't answering. Trying again every two minutes." : status === "absent" ? "No team of yours in this league." : status === "off" ? "The league isn't connected on this copy." : "No game on the board this week.";

/** One side's starters who haven't finished (#551), in a line: who, and what is projected to come. */
function Still({ side, who }: { side: GreenSide; who: "me" | "them" }) {
  if (side.left === undefined) return null;
  const left = stillToPlay(side);
  return (
    <p data-gd-still={who}>
      <b>{who === "me" ? "Yours" : "Theirs"}</b>
      {sideDone(side) ? (
        "all done"
      ) : (
        <>
          {pts(side.left)} to come from <span className="gd-still-n">{left.length === 1 ? "one player" : `${left.length} players`}</span>
          <span className="gd-still-who">{left.map((s) => s.player!.name).join(", ")}</span>
        </>
      )}
      {side.unknown ? ` · ${side.unknown} not known` : ""}
    </p>
  );
}

export function GameHud({ board, status, onGo }: { board: GreenBoard | null; status: GreenStatus; onGo: (where: BowlCall["go"]) => void }) {
  if (!board)
    return (
      <div className="gd-hud">
        <p className="gd-eyb">The Green</p>
        <h1 className="gd-h1 desk__title">{status === "idle" ? "The lights are coming up." : "The Green"}</h1>
        <p className="gd-lead">{whyEmpty(status)}</p>
      </div>
    );
  const m = board.matchup;
  const head = headline(board);
  const them = m?.them ?? null;
  const need = needToWin(m);
  const rankOf = (id: number) => {
    const i = board.standings.findIndex((s) => s.rosterId === id);
    return i >= 0 ? `, ${ordinal(i + 1)}` : "";
  };
  const line = (s: GreenSide, me: boolean) => (
    <div className={`gd-side${me ? " is-me" : ""}`}>
      <span>
        <b>{s.team}</b>
        <small>
          {s.record}
          {rankOf(s.rosterId)}
        </small>
      </span>
      <strong>{pts(m!.live ? s.pts : s.proj)}</strong>
    </div>
  );
  return (
    <div className="gd-hud">
      <p className={`gd-eyb${m?.live ? " is-live" : ""}`}>
        {m?.live && <i aria-hidden="true" />}
        {m?.live ? "Live · " : ""}
        {board.league.name} · Week {board.week}
      </p>
      <h1 className="gd-h1 desk__title">
        <em>{head.lead}</em> {head.rest}
      </h1>
      {m && (
        <section className="gd-score" aria-label="The score">
          {line(m.me, true)}
          {them && m.win !== null && <WinBar win={m.win} me={m.me.team} them={them.team} />}
          {them && line(them, false)}
          <p className="gd-cap">{m.live ? `Points so far. Projected ${pts(m.me.proj)}${them ? ` to ${pts(them.proj)}` : ""}.` : "Projected points, live from kickoff."}</p>
        </section>
      )}
      {m?.live && them && (
        <section className="gd-still" aria-label="Who is still to play">
          {need !== null && (
            <p className="gd-need">
              <b>{pts(need)}</b> more to win
            </p>
          )}
          <Still side={m.me} who="me" />
          <Still side={them} who="them" />
        </section>
      )}
      <ul className="gd-todo" aria-label="This week">
        {bowlCalls(board).map((c) => (
          <li key={c.key}>
            <button type="button" data-tag={c.tag.toLowerCase()} onClick={() => onGo(c.go)}>
              <b>{c.tag}</b>
              <span>{c.text}</span>
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M6 3.5 10.5 8 6 12.5" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
      {board.stale && <p className="gd-cap">Sleeper isn't answering: this is the last good read.</p>}
    </div>
  );
}
