import { useEffect, useRef, useState } from "react";
import { callConfidence, onBye, openCalls, pts, type GreenBoard, type GreenCall, type GreenPlayer, type GreenSlot } from "../data/league.ts";
import { Facts, Tag } from "./bits.tsx";
import { fpPts, lineups, manId, type Man } from "./bowlView.ts";
import { Face, Logo } from "./faces.tsx";

/**
 * The lineup: the start-or-sit calls first (FantasyPros decides, Sleeper is the second opinion), then every slot against
 * theirs, a bar each way, and the bench. A row opens to everything the feeds say about both men.
 */

const SURE = { high: "High confidence", medium: "Medium confidence", low: "Low confidence" } as const;

function Call({ c, fp, week }: { c: GreenCall; fp: boolean; week: number }) {
  const [open, setOpen] = useState(false);
  const a = fpPts(c.start) ?? 0;
  const b = fpPts(c.sit) ?? 0;
  const top = Math.max(a, b, 1);
  const row = (p: GreenPlayer, n: number, start: boolean) => (
    <div className={`gd-duel${start ? " is-start" : ""}`}>
      <Face p={p} size={start ? 48 : 36} />
      <span>
        <b>{p.name}</b>
        <small>
          {start ? (c.change ? "Start him" : "Keep him in") : "Sit"}
          {p.opp ? `, against ${p.opp}` : ""} <Tag p={p} week={week} />
        </small>
        <i aria-hidden="true">
          <i style={{ width: `${(n / top) * 100}%` }} />
        </i>
      </span>
      <strong>{pts(n)}</strong>
    </div>
  );
  return (
    <li className="gd-call">
      <p className="gd-call-h">
        <b>{c.slot}</b>
        <span className={c.change ? "is-change" : ""}>{c.change ? "Change" : "No change"}</span>
        <span>{SURE[callConfidence(c, fp ? "fp" : "form")]}</span>
        {c.lateRisk && <span className="is-risk">Late-game risk</span>}
        <button type="button" className="gd-txt" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Less" : "Why"}
        </button>
      </p>
      {row(c.start, a, true)}
      {row(c.sit, b, false)}
      {open && (
        <div className="gd-why">
          <p>{c.why}</p>
          {c.lateRisk && <p>{c.lateRisk}</p>}
          {c.tiebreak && <p>{c.tiebreak}</p>}
          <p>
            {c.sleeper === "unknown" ? "Sleeper has no projection for one of them" : `Sleeper ${c.sleeper}: ${pts(c.start.sl)} to ${pts(c.sit.sl)}`}. It sits beside the call, never averaged in.
          </p>
        </div>
      )}
    </li>
  );
}

const STAND: Record<NonNullable<GreenSlot["game"]>, string> = { playing: "Playing now", played: "Done", yet: "Yet to play", bye: "" };

/** One slot: your man and his points growing left from the middle, theirs growing right. */
function SlotRow({ slot, me, them, live, game, top, week, open, onOpen }: { slot: string; me: Man | null; them: Man | null; live: boolean; game: ReadonlyMap<string, NonNullable<GreenSlot["game"]>>; top: number; week: number; open: boolean; onOpen: () => void }) {
  const n = (x: Man | null) => (x?.p ? (live ? x.pts : x.tok.proj) : 0);
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (open) row.current?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const stand = (x: Man | null) => (live && x?.p ? game.get(x.p.id) : undefined);
  const side = (x: Man | null, mine: boolean) => (
    <span className={`gd-sl-side${mine ? " is-me" : ""}`} data-ahead={n(x) > n(mine ? them : me) || undefined}>
      <span className="gd-sl-who">
        {x?.p ? <Face p={x.p} size={30} /> : null}
        <span>
          <b>{x?.p?.name ?? "Empty"}</b>
          {x?.p && (x.p.inj || onBye(x.p, week)) ? <Tag p={x.p} week={week} /> : <small data-game={stand(x)}>{[x?.p?.opp ? `v ${x.p.opp}` : "", STAND[stand(x) ?? "bye"]].filter(Boolean).join(" · ")}</small>}
        </span>
      </span>
      <span className="gd-sl-bar" data-live={live || undefined}>
        {live ? (
          <span className="gd-sl-run" style={{ width: `${(Math.max(n(x), x?.tok.proj ?? 0, 0) / top) * 100}%` }}>
            <i style={{ width: `${(Math.max(0, n(x)) / Math.max(0.1, n(x), x?.tok.proj ?? 0)) * 100}%` }} />
          </span>
        ) : (
          <i style={{ width: `${(Math.max(0, n(x)) / top) * 100}%` }} />
        )}
        <strong>{x?.p ? pts(n(x)) : "–"}</strong>
      </span>
    </span>
  );
  return (
    <li ref={row} className="gd-sl">
      <button type="button" aria-expanded={open} onClick={onOpen}>
        {side(me, true)}
        <em>{/FLEX/.test(slot) ? "FLEX" : slot}</em>
        {side(them, false)}
      </button>
      {open && (
        <div className="gd-sl-more">
          {me?.p ? <Facts p={me.p} /> : <span />}
          {them?.p ? <Facts p={them.p} /> : <span />}
        </div>
      )}
    </li>
  );
}

function BenchRow({ p, week }: { p: GreenPlayer; week: number }) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Face p={p} size={30} />
        <span>
          <b>{p.name}</b>
          <small>
            {p.pos} <Logo team={p.team} /> {p.opp ? `v ${p.opp}` : ""} <Tag p={p} week={week} />
          </small>
        </span>
        <strong>{pts(fpPts(p))}</strong>
      </button>
      {open && <Facts p={p} />}
    </li>
  );
}

export function LineupView({ board, sel, onSel }: { board: GreenBoard; sel: string | null; onSel: (id: string | null) => void }) {
  const ups = lineups(board);
  const live = !!board.matchup?.live;
  const calls = openCalls(board);
  const changes = calls.filter((c) => c.change).length;
  const fp = board.sources.calls === "fp";
  const rows = Array.from({ length: Math.max(ups.mine.length, ups.theirs.length) }, (_, i) => ({ me: ups.mine[i] ?? null, them: ups.theirs[i] ?? null }));
  const n = (x: Man | null) => (x ? (live ? x.pts : x.tok.proj) : 0);
  // Once a game is on, each bar runs over the ghost of what he is projected to reach.
  const top = Math.max(1, ...rows.flatMap((r) => [n(r.me), n(r.them), live ? (r.me?.tok.proj ?? 0) : 0, live ? (r.them?.tok.proj ?? 0) : 0]));
  const game = new Map([...board.roster.starters, ...(board.matchup?.me.starters ?? []), ...(board.matchup?.them?.starters ?? [])].flatMap((s) => (s.player && s.game ? [[s.player.id, s.game] as const] : [])));
  const bench = [...board.roster.bench, ...board.roster.reserve];
  return (
    <>
      <h1 className="gd-h1 desk__title">
        {changes ? (
          <>
            <em>{changes === 1 ? "One change" : `${changes} changes`}</em> to make.
          </>
        ) : (
          <>
            Your lineup's <em>set.</em>
          </>
        )}
      </h1>
      <p className="gd-lead">
        {fp ? "FantasyPros makes the call, Sleeper gives the second opinion." : "FantasyPros has nothing for this week yet, so these calls go on form."}
        {calls.length ? "" : board.calls?.length ? " The close calls have kicked off." : " No close calls this week."}
      </p>
      {calls.length > 0 && (
        <ol className="gd-calls" aria-label="Start or sit">
          {calls.map((c) => (
            <Call key={`${c.slot}-${c.start.id}-${c.sit.id}`} c={c} fp={fp} week={board.week} />
          ))}
        </ol>
      )}
      <h2 className="gd-h2">{ups.theirs.length ? "Slot by slot" : "Starters"}</h2>
      <p className="gd-heads" aria-hidden="true">
        <span>{board.me.team}</span>
        <span>{board.matchup?.them?.team ?? ""}</span>
      </p>
      <ol className="gd-slots">
        {rows.map((r, i) => {
          const ids = [r.me && manId(r.me), r.them && manId(r.them)];
          const open = sel !== null && ids.includes(sel);
          return <SlotRow key={i} slot={(r.me ?? r.them)!.tok.slot} me={r.me} them={r.them} live={live} game={game} top={top} week={board.week} open={open} onOpen={() => onSel(open ? null : (ids[0] ?? ids[1] ?? null))} />;
        })}
      </ol>
      {bench.length > 0 && (
        <>
          <h2 className="gd-h2">Bench</h2>
          <ul className="gd-bench">
            {bench.map((p) => (
              <BenchRow key={p.id} p={p} week={board.week} />
            ))}
          </ul>
        </>
      )}
    </>
  );
}
