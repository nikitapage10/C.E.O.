import { useState } from "react";
import { ordinal, pct, type GreenBoard, type GreenNews } from "../data/league.ts";
import { ago } from "./bits.tsx";
import { Face, TeamBadge } from "./faces.tsx";

/** The league: where you stand and the playoff race, the news with yours first, and what everyone has been signing. */

function Race({ board }: { board: GreenBoard }) {
  const o = board.odds;
  if (!o) return null;
  const max = Math.max(...o.seeds, 0.01);
  return (
    <section className="gd-race" aria-label="Playoff race">
      <p>
        <strong>{pct(o.playoff)}</strong> to make the playoffs, top {o.playoffTeams} of {board.league.teams}, {o.weeksLeft} week{o.weeksLeft === 1 ? "" : "s"} left
      </p>
      <ol aria-label="Chance of each seed">
        {o.seeds.map((s, i) => (
          <li key={i} title={`${ordinal(i + 1)} seed: ${pct(s)}`}>
            <i style={{ height: `${Math.max(3, (s / max) * 100)}%` }} />
            <small>{i + 1}</small>
          </li>
        ))}
      </ol>
      {o.swing.length > 0 && (
        <ul>
          {o.swing.map((s) => (
            <li key={`${s.a}-${s.b}`}>
              Root for <b>{s.root}</b> against {s.root === s.a ? s.b : s.a}: {pct(s.ifWin)} if they win, {pct(s.ifLose)} if not
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Table({ board }: { board: GreenBoard }) {
  const byId = new Map((board.teams ?? []).map((t) => [t.rosterId, t]));
  const cut = board.odds?.playoffTeams ?? 0;
  const most = Math.max(1, ...board.standings.map((s) => s.pf));
  const least = Math.min(...board.standings.map((s) => s.pf));
  const faab = board.league.faab !== null;
  return (
    <table className="gd-table">
      <thead>
        <tr>
          <th scope="col">
            <span className="gd-sr">Place</span>
          </th>
          <th scope="col">Team</th>
          <th scope="col">Won-lost</th>
          <th scope="col">Points</th>
          {faab && <th scope="col">FAAB</th>}
        </tr>
      </thead>
      <tbody>
        {board.standings.map((s, i) => {
          const t = byId.get(s.rosterId);
          return (
            <tr key={s.rosterId} className={`${s.me ? "is-me" : ""}${cut && i === cut - 1 ? " is-cut" : ""}`}>
              <td>{i + 1}</td>
              <td>
                <span className="gd-team">
                  <TeamBadge name={s.team} me={s.me} />
                  <span>
                    {s.team}
                    {t && t.needs.length > 0 && <small>short at {t.needs.join(", ")}</small>}
                  </span>
                </span>
              </td>
              <td>
                {s.wins}-{s.losses}
                {s.ties ? `-${s.ties}` : ""}
              </td>
              <td className="gd-pf">
                {Math.round(s.pf)}
                <i aria-hidden="true" style={{ width: `${18 + ((s.pf - least) / Math.max(1, most - least)) * 82}%` }} />
              </td>
              {faab && <td>{t?.faab ?? "–"}</td>}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const WHOSE: Record<GreenNews["whose"], string> = { mine: "Yours", opp: "Theirs", free: "On the wire", league: "League" };
const ORDER: Record<GreenNews["whose"], number> = { mine: 0, opp: 1, free: 2, league: 3 };

function News({ board, now }: { board: GreenBoard; now: number }) {
  const items = [...(board.news ?? [])].sort((a, b) => ORDER[a.whose] - ORDER[b.whose]);
  if (!items.length) return <p className="gd-note">Quiet: no news on anyone who matters to you.</p>;
  const team = (id: string) => (/^[A-Z]{2,3}$/.test(id) ? id : null);
  return (
    <ol className="gd-news">
      {items.map((n, i) => (
        <li key={i} data-whose={n.whose}>
          {n.id ? <Face p={{ id: n.id, name: n.name, pos: team(n.id) ? "DEF" : "WR", team: team(n.id) }} size={36} /> : <span className="gd-face" aria-hidden="true" />}
          <p>
            <small>
              {WHOSE[n.whose]}
              {n.at ? ` · ${ago(n.at, now)}` : ""}
            </small>
            <b>{n.name}</b> {n.text}
          </p>
        </li>
      ))}
    </ol>
  );
}

const VERB: Record<string, string> = { waiver: "claimed", free_agent: "signed", trade: "traded for" };

function Signings({ board, now }: { board: GreenBoard; now: number }) {
  const moves = board.moves ?? [];
  if (!moves.length) return <p className="gd-note">Nobody has made a move lately.</p>;
  return (
    <ol className="gd-news">
      {moves.map((m, i) => (
        <li key={i}>
          <TeamBadge name={m.team} me={m.team === board.me.team} />
          <p>
            <small>{m.at ? ago(m.at, now) : ""}</small>
            <b>{m.team}</b> {m.adds.length ? `${VERB[m.kind]} ${m.adds.join(", ")}` : "made room"}
            {m.bid !== null && ` for ${m.bid} FAAB`}
            {m.drops.length > 0 && `, dropped ${m.drops.join(", ")}`}
          </p>
        </li>
      ))}
    </ol>
  );
}

const TABS = [
  { id: "table", label: "Table" },
  { id: "news", label: "News" },
  { id: "moves", label: "Signings" },
] as const;

export function LeagueView({ board, now }: { board: GreenBoard; now: number }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("table");
  return (
    <>
      <h1 className="gd-h1 desk__title">
        {board.me.rank ? (
          <>
            <em>{ordinal(board.me.rank)}</em> of {board.league.teams}.
          </>
        ) : (
          board.league.name
        )}
      </h1>
      <p className="gd-lead">
        {board.league.name}, {board.league.scoring} scoring.
      </p>
      <Race board={board} />
      <div className="gd-seg" role="group" aria-label="What to show">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "table" ? <Table board={board} /> : tab === "news" ? <News board={board} now={now} /> : <Signings board={board} now={now} />}
    </>
  );
}
