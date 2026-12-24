import { useMemo } from "react";
import { labels } from "../data/hall.ts";
import { money, moveTone, pct, sparkPath, type PmBoard, type PmMarket, type PmSpan, type PmStatus } from "../data/polymarket.ts";
import { Acts, Move, readLine, Traded } from "./MarketView.tsx";

const SPAN: Record<PmSpan, { name: string; over: string }> = {
  day: { name: "Day", over: "since yesterday" },
  week: { name: "Week", over: "over the week" },
  month: { name: "Month", over: "over the month" },
};

export interface FloorHudProps {
  board: PmBoard | null;
  status: PmStatus;
  m: PmMarket | null;
  move: number | null;
  span: PmSpan;
  onSpan: (s: PmSpan) => void;
  phone: boolean;
  now: number;
}

/** The big chart's words: the question it draws, its chance and move over the span, and which span. */
export function FloorHud({ board, status, m, move, span, onSpan, phone, now }: FloorHudProps) {
  return (
    <div className="xc-hud">
      {(status !== "ready" || board?.stale) && (
        <p className="xc-eyb" data-state={board?.stale ? "stale" : status}>
          <i aria-hidden="true" />
          {readLine(status, board, now)}
        </p>
      )}
      <h1 className="xc-h1 desk__title">{m ? m.question : "The Exchange"}</h1>
      {m ? (
        <>
          <div className="xc-fig">
            <strong>{pct(m.prob)}</strong>
            <p>
              <span>{m.outcome.toLowerCase() === "yes" ? "chance of yes" : `chance of ${m.outcome}`}</span>
              <span>
                {move === null || moveTone(move) === "flat" ? (
                  `Held ${SPAN[span].over}`
                ) : (
                  <>
                    <Move c={move} /> points {SPAN[span].over}
                  </>
                )}
              </span>
            </p>
          </div>
          <div className="xc-spans" role="group" aria-label="How far back the chart goes">
            {(Object.keys(SPAN) as PmSpan[]).map((s) => (
              <button key={s} type="button" aria-pressed={s === span} onClick={() => onSpan(s)}>
                {SPAN[s].name}
              </button>
            ))}
          </div>
          {!phone && (
            <>
              <Traded m={m} />
              <Acts m={m} />
            </>
          )}
        </>
      ) : (
        <p className="xc-lead">{board ? "No open markets right now." : "The odds show here once Polymarket answers."}</p>
      )}
    </div>
  );
}

/** How many the phone shows before "Show all". */
const FEW = 4;

/** The board under the chart: the busiest markets, each with its day. Pressing one puts it on the big chart. */
export function Board({ board, markets, sel, all, phone, now, onAll, onPick }: { board: PmBoard | null; now: number; markets: readonly PmMarket[]; sel: string | null; all: boolean; phone: boolean; onAll: () => void; onPick: (id: string) => void }) {
  const called = useMemo(() => labels(markets), [markets]);
  if (!markets.length) return null;
  const traded = markets.reduce((x, m) => x + m.volume24h, 0);
  const few = phone && !all;
  return (
    <section className="xc-board" aria-labelledby="xc-board-h">
      <header>
        <h2 id="xc-board-h">On the board</h2>
        <p>
          {money(traded)} traded today, {readLine("ready", board, now).replace(/^P.*read /, "read ")}
        </p>
      </header>
      <ul>
        {(few ? markets.slice(0, FEW) : markets).map((m) => {
          const { name, note } = called.get(m.id)!;
          const d = sparkPath(m.spark, 200, 44);
          return (
            <li key={m.id}>
              <button type="button" className="xc-tile" data-tone={moveTone(m.change24h)} aria-pressed={m.id === sel} title={m.question} onClick={() => onPick(m.id)}>
                <span>
                  {name}
                  {note && `, ${note}`}
                </span>
                {d && (
                  <svg viewBox="0 -3 200 50" preserveAspectRatio="none" aria-hidden="true">
                    <path className="xc-tile-under" d={`${d}L200 47L0 47Z`} />
                    <path d={d} vectorEffect="non-scaling-stroke" />
                  </svg>
                )}
                <b>{pct(m.prob)}</b>
                <Move c={m.change24h} />
              </button>
            </li>
          );
        })}
      </ul>
      {phone && markets.length > FEW && (
        <button type="button" className="xc-txt" aria-expanded={all} onClick={onAll}>
          {all ? "Show fewer" : `Show all ${markets.length}`}
        </button>
      )}
    </section>
  );
}
