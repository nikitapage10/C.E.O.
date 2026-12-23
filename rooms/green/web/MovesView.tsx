import { useState } from "react";
import { sleeperLeagueUrl, tradeDeadlineLine, type GreenBid, type GreenBoard } from "../data/league.ts";
import { Face, Logo } from "./faces.tsx";

/** The moves worth making: waiver bids with what is left to spend, one trade idea while trades are open, the byes ahead. */

/** Bids before "Show all". */
const FIRST = 3;
const CLOSED = "Trades are closed";

function Bid({ b, faab, left }: { b: GreenBid; faab: boolean; left: number | null }) {
  const top = Math.max(left ?? 0, b.high, 1);
  return (
    <li className="gd-bid">
      <Face p={b.player} size={44} />
      <div>
        <p className="gd-bid-h">
          <b>{b.player.name}</b>
          <small>
            {b.player.pos} <Logo team={b.player.team} />
            {b.player.own != null && ` ${b.player.own}% rostered`}
          </small>
        </p>
        <p className="gd-bid-why">
          {b.why}
        </p>
        {b.drop && (
          <p className="gd-bid-drop">
            Drop <b>{b.drop.name}</b>
          </p>
        )}
        {faab && b.bid > 0 && (
          <span className="gd-bid-bar" aria-hidden="true" title={`${b.low} to ${b.high} is the sensible range`}>
            <i style={{ left: `${(b.low / top) * 100}%`, width: `${((b.high - b.low) / top) * 100}%` }} />
            <b style={{ left: `${(b.bid / top) * 100}%` }} />
          </span>
        )}
      </div>
      {faab ? (
        <p className="gd-bid-n">
          <strong>{b.bid}</strong>
          <small>
            bid, {b.low} to {b.high}
          </small>
        </p>
      ) : (
        <p className="gd-bid-n">
          <small>claim</small>
        </p>
      )}
    </li>
  );
}

export function MovesView({ board }: { board: GreenBoard }) {
  const [all, setAll] = useState(false);
  const bids = board.bids ?? [];
  const faab = board.league.faab !== null;
  const left = board.me.faabLeft;
  const deadline = tradeDeadlineLine(board.league.tradeDeadline, board.week, Date.now());
  const t = deadline === CLOSED ? null : board.trade;
  const byes = (board.byeWeeks ?? []).filter((w) => w.out.length > 0);
  return (
    <>
      {bids.length > 0 && <p className="gd-lead">Each is priced against who else needs the position and what they can pay.</p>}
      {faab && left !== null && (
        <div className="gd-purse">
          <p>
            <strong>{left}</strong> of {board.league.faab} FAAB left
          </p>
          <div className="gd-win" aria-hidden="true">
            <i style={{ width: `${(left / Math.max(1, board.league.faab!)) * 100}%` }} />
          </div>
        </div>
      )}
      {bids.length > 0 && (
        <ol className="gd-bids">
          {(all ? bids : bids.slice(0, FIRST)).map((b) => (
            <Bid key={b.player.id} b={b} faab={faab} left={left} />
          ))}
        </ol>
      )}
      <p className="gd-acts">
        <a className="gd-btn" href={sleeperLeagueUrl(board)} target="_blank" rel="noopener noreferrer">
          Make the moves in Sleeper
        </a>
        {bids.length > FIRST && (
          <button type="button" className="gd-txt" aria-expanded={all} onClick={() => setAll((a) => !a)}>
            {all ? "Show the best three" : `Show all ${bids.length} bids`}
          </button>
        )}
      </p>
      {t && (
        <>
          <h3 className="gd-h3">A trade to offer</h3>
          <div className="gd-trade">
            {[
              { k: "You send", ps: t.give },
              { k: `${t.team} sends`, ps: t.get },
            ].map((s) => (
              <div key={s.k}>
                <small>{s.k}</small>
                {s.ps.map((p) => (
                  <p key={p.id}>
                    <Face p={p} size={38} />
                    <b>{p.name}</b>
                  </p>
                ))}
              </div>
            ))}
          </div>
          <p className="gd-note">{t.why}</p>
        </>
      )}
      <h3 className="gd-h3">Byes and trades</h3>
      <p className="gd-note">
        {byes.length ? "" : "None of your players has a bye coming. "}
        {deadline ? `${deadline}.` : ""}
      </p>
      {byes.length > 0 && (
        <ul className="gd-byes">
          {byes.map((w) => (
            <li key={w.week}>
              <b>Week {w.week}</b>
              <span>
                {w.out.map((o) => (
                  <Face key={o.id} p={{ ...o, team: null }} size={28} />
                ))}
              </span>
              <small>{w.holes.length ? `Short at ${w.holes.join(", ")}` : "Covered"}</small>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
