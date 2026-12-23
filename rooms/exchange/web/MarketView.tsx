import { useId, useState } from "react";
import { KIND_LABEL, asideLine } from "../data/asides.ts";
import { labels } from "../data/hall.ts";
import { isPmWorld, money, move, moveTone, pct, PIN_ERROR, PM_WATCH_MAX, sparkAgo, sparkPath, sparkY, usePolymarket, type PmBoard, type PmMarket, type PmStatus } from "../data/polymarket.ts";

/**
 * One market open beside the floor (its chance, the day's move and price, what's traded, its link and pin), and under it
 * the rest of the view's markets as rows that swap it out. The floor, the world and the watchlist all open this way.
 * Read-only public data: nothing here trades, and every word in it came from Polymarket, so it is drawn as text only.
 */

export function ago(iso: string, now: number): string {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

/** How Polymarket's read stands, in words. */
export function readLine(status: PmStatus, board: PmBoard | null, now: number): string {
  if (status === "ready" && board) return board.stale ? `Polymarket isn't answering. Last read ${ago(board.at, now)}` : `Polymarket odds, read ${ago(board.at, now)}`;
  if (status === "failed") return "Polymarket isn't answering";
  if (status === "off") return "Polymarket isn't connected here";
  return "Reading Polymarket";
}

const closes = (iso: string | null) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "No date given");

export function Move({ c }: { c: number | null }) {
  const t = moveTone(c);
  return (
    <i className="xc-move" data-tone={t} aria-label={c === null ? "No move given" : `${move(c)} points in a day`}>
      {t === "flat" ? (c === null ? "" : "0") : `${t === "up" ? "▲" : "▼"} ${move(c).replace(/^[+−]/, "")}`}
    </i>
  );
}

/** Markets as rows: the name, the chance, the day's move. `among`: the view they belong to, so two alike are told apart. */
export function Rows({ markets, among = markets, onPick }: { markets: readonly PmMarket[]; among?: readonly PmMarket[]; onPick: (id: string) => void }) {
  const called = labels(among);
  return (
    <ul className="xc-rows">
      {markets.map((m) => {
        const { name, note } = called.get(m.id)!;
        return (
          <li key={m.id}>
            <button type="button" onClick={() => onPick(m.id)} title={m.question}>
              <span>
                {name}
                {note && `, ${note}`}
              </span>
              <b>{pct(m.prob)}</b>
              <Move c={m.change24h} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** The day's price, drawn in from the left, its high and low marked. Point at it, or step along it with the arrows, to read any hour. */
function Day({ m }: { m: PmMarket }) {
  const id = useId().replace(/:/g, "");
  const [w, h] = [520, 130];
  const [at, setAt] = useState<number | null>(null);
  const d = sparkPath(m.spark, w, h);
  if (!d) return <p className="xc-note">Polymarket sent no price history for the day.</p>;
  const n = m.spark.length;
  const i = at === null ? null : Math.min(at, n - 1);
  const read = i === null ? null : { p: m.spark[i]!, when: sparkAgo(i, n) };
  const near = (e: React.PointerEvent<HTMLElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    setAt(Math.max(0, Math.min(n - 1, Math.round(((e.clientX - b.left) / b.width) * (n - 1)))));
  };
  const step = (e: React.KeyboardEvent) => {
    const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
    if (!d) return;
    e.preventDefault();
    e.stopPropagation();
    setAt((a) => Math.max(0, Math.min(n - 1, (a ?? n - 1) + d)));
  };
  const hi = pct(Math.max(...m.spark));
  const lo = pct(Math.min(...m.spark));
  return (
    <figure className="xc-day" data-tone={moveTone(m.change24h)}>
      <figcaption>
        <span>{read ? read.when.replace(/^n/, "N") : "The last day"}</span>
        <span>{read ? <b>{pct(read.p)}</b> : hi === lo ? `held at ${hi}` : `low ${lo}, high ${hi}`}</span>
      </figcaption>
      <div
        className="xc-plot"
        role="slider"
        tabIndex={0}
        aria-label="The price through the last day"
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={i ?? n - 1}
        aria-valuetext={`${pct(m.spark[i ?? n - 1]!)}, ${sparkAgo(i ?? n - 1, n)}`}
        data-read={read ? "" : undefined}
        style={{ "--px": `${((i ?? n - 1) / (n - 1)) * 100}%`, "--py": `${(sparkY(m.spark, h)(m.spark[i ?? n - 1]!) / h) * 100}%` } as React.CSSProperties}
        onPointerMove={near}
        onPointerDown={near}
        onPointerLeave={() => setAt(null)}
        onKeyDown={step}
        onBlur={() => setAt(null)}
      >
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`xd${id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity=".3" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${d}L${w} ${h}L0 ${h}Z`} fill={`url(#xd${id})`} />
          <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <i aria-hidden="true" />
      </div>
      <p aria-hidden="true">
        <span>a day ago</span>
        <span>now</span>
      </p>
    </figure>
  );
}

export function MarketView({ markets, sel, onSel, also, onClose }: { markets: readonly PmMarket[]; sel: string | null; onSel: (id: string) => void; also: string; onClose?: () => void }) {
  const board = usePolymarket((s) => s.board);
  const busy = usePolymarket((s) => s.busy);
  const error = usePolymarket((s) => s.error);
  const pin = usePolymarket((s) => s.pin);
  const unpin = usePolymarket((s) => s.unpin);
  const m = markets.find((x) => x.id === sel) ?? markets[0];
  if (!m) return null;
  const pinned = !!board?.watchlist.includes(m.id);
  const world = isPmWorld(m) ? m : null;
  const rest = markets.filter((x) => x.id !== m.id);
  return (
    <>
      <article key={m.id} className="xc-one">
        <p className="xc-kick">
          <span>{world ? KIND_LABEL[world.kind] : "Polymarket"}</span>
          {onClose && (
            <button type="button" className="xc-x" onClick={onClose} aria-label="Back to the floor">
              <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          )}
        </p>
        <h1 className="xc-q">{m.question}</h1>
        <div className="xc-fig">
          <strong>{pct(m.prob)}</strong>
          <p>
            <span>{m.outcome.toLowerCase() === "yes" ? "chance of yes" : `chance of ${m.outcome}`}</span>
            <span>
              {moveTone(m.change24h) === "flat" ? (
                "Held since yesterday"
              ) : (
                <>
                  <Move c={m.change24h} /> points since yesterday
                </>
              )}
            </span>
          </p>
        </div>
        <Day m={m} />
        {world && (
          <blockquote className="xc-say">
            {asideLine(world)}
            <cite>the Bookie</cite>
          </blockquote>
        )}
        <dl className="xc-facts">
          <div>
            <dt>Traded today</dt>
            <dd>{m.closed ? "Closed" : money(m.volume24h)}</dd>
          </div>
          <div>
            <dt>Traded ever</dt>
            <dd>{money(m.volume)}</dd>
          </div>
          <div>
            <dt>Closes</dt>
            <dd>{closes(m.endDate)}</dd>
          </div>
        </dl>
        <p className="xc-acts">
          {board?.canPin && (
            <button type="button" className="xc-btn" aria-pressed={pinned} disabled={busy !== null} onClick={() => void (pinned ? unpin(m.id) : pin(m.id))}>
              {pinned ? "Take off the watchlist" : "Pin to the watchlist"}
            </button>
          )}
          {m.url && (
            <a className="xc-link" href={m.url} target="_blank" rel="noopener noreferrer nofollow">
              Open on Polymarket
            </a>
          )}
        </p>
        {error && (
          <p className="xc-err" role="status">
            {PIN_ERROR[error]}
          </p>
        )}
      </article>
      {rest.length > 0 && (
        <section aria-label={also}>
          <h2 className="xc-h3">{also}</h2>
          <Rows markets={rest} among={markets} onPick={onSel} />
        </section>
      )}
      <p className="xc-note">Odds are the market&apos;s price, not financial advice.</p>
    </>
  );
}

/** Pin a market by its Polymarket link, behind the passkey; and what to do while nothing is pinned. */
export function PinForm({ empty, ideas = [], onOpen }: { empty: boolean; ideas?: readonly PmMarket[]; onOpen?: (id: string) => void }) {
  const board = usePolymarket((s) => s.board);
  const busy = usePolymarket((s) => s.busy);
  const error = usePolymarket((s) => s.error);
  const pin = usePolymarket((s) => s.pin);
  const [ref, setRef] = useState("");
  const called = labels(ideas);
  const id = useId();
  return (
    <>
      {empty && (
        <>
          <h1 className="xc-h1 desk__title">
            Nothing <em>pinned</em> yet.
          </h1>
          <p className="xc-lead">{board?.canPin ? "Pin a market from the floor or paste its link here, and it stands in the hall." : board ? "Pins need the private store, which isn't connected here." : "The watchlist loads with the odds."}</p>
        </>
      )}
      {board?.canPin && (
        <form
          className="xc-add"
          onSubmit={(e) => {
            e.preventDefault();
            void pin(ref).then((ok) => ok && setRef(""));
          }}
        >
          <label htmlFor={id}>{empty ? "A Polymarket link" : `Add another, ${board.watchlist.length} of ${PM_WATCH_MAX} used`}</label>
          <span>
            <input id={id} value={ref} onChange={(e) => setRef(e.target.value)} placeholder="polymarket.com/event/…" maxLength={300} autoComplete="off" spellCheck={false} />
            <button type="submit" className="xc-btn" disabled={!ref.trim() || busy !== null}>
              Pin
            </button>
          </span>
        </form>
      )}
      {empty && error && (
        <p className="xc-err" role="status">
          {PIN_ERROR[error]}
        </p>
      )}
      {ideas.length > 0 && (
        <section aria-label="Worth pinning">
          <h2 className="xc-h3">Worth pinning</h2>
          <p className="xc-note xc-tight">In the hall now: what moved most since yesterday.</p>
          <ul className="xc-ideas">
            {ideas.map((m) => (
              <li key={m.id}>
                <button type="button" className="xc-idea" onClick={() => onOpen?.(m.id)} title={m.question}>
                  <span>{called.get(m.id)!.name}</span>
                  <small>
                    {pct(m.prob)} <Move c={m.change24h} />
                  </small>
                </button>
                {board?.canPin && (
                  <button type="button" className="xc-btn" disabled={busy !== null} aria-label={`Pin ${m.question}`} onClick={() => void pin(m.id)}>
                    {busy === m.id ? "Pinning" : "Pin"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
