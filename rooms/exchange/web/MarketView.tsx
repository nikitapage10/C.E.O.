import { useId, useState } from "react";
import { KIND_LABEL, asideLine } from "../data/asides.ts";
import { labels } from "../data/hall.ts";
import { isPmWorld, money, move, moveTone, pct, PIN_ERROR, PM_WATCH_MAX, sparkAgo, sparkPath, sparkY, usePolymarket, type PmBoard, type PmMarket, type PmStatus } from "../data/polymarket.ts";

/**
 * One market read in full (its chance, the day's move and price, what's traded, its link and pin): beside the columns
 * when one is pressed, and under its own row in the page's lists, which open in place.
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

/** Markets as rows, each opening in place to the whole market: the name, the chance, the day's move. */
export function Rows({ markets, open, onOpen }: { markets: readonly PmMarket[]; open: string | null; onOpen: (id: string | null) => void }) {
  const called = labels(markets);
  return (
    <ul className="xc-rows">
      {markets.map((m) => {
        const { name, note } = called.get(m.id)!;
        const on = m.id === open;
        return (
          <li key={m.id} data-open={on || undefined}>
            <button type="button" aria-expanded={on} onClick={() => onOpen(on ? null : m.id)} title={m.question}>
              <span>
                {name}
                {note && `, ${note}`}
              </span>
              <b>{pct(m.prob)}</b>
              <Move c={m.change24h} />
            </button>
            {on && <MarketView m={m} />}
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

/** `onClose`: it stands beside the columns with its own name, chance and way back; without it, its row says those. */
export function MarketView({ m, onClose }: { m: PmMarket; onClose?: () => void }) {
  const board = usePolymarket((s) => s.board);
  const busy = usePolymarket((s) => s.busy);
  const error = usePolymarket((s) => s.error);
  const pin = usePolymarket((s) => s.pin);
  const unpin = usePolymarket((s) => s.unpin);
  const pinned = !!board?.watchlist.includes(m.id);
  const world = isPmWorld(m) ? m : null;
  return (
      <article key={m.id} className={onClose ? "xc-one" : "xc-one is-row"}>
        {onClose && (
          <>
        <p className="xc-kick">
          <span>{world ? KIND_LABEL[world.kind] : "Polymarket"}</span>
            <button type="button" className="xc-x" onClick={onClose} aria-label="Back to the floor">
              <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
        </p>
        <h2 className="xc-q">{m.question}</h2>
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
          </>
        )}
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
  );
}

/** Pin a market by its Polymarket link, behind the passkey; and what to do while nothing is pinned. */
export function PinForm({ empty, ideas = [] }: { empty: boolean; ideas?: readonly PmMarket[] }) {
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
        <p className="xc-lead">{board?.canPin ? "Open any market here and pin it, or paste its link." : board ? "Pins need the private store, which isn't connected here." : "The watchlist loads with the odds."}</p>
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
          <h3 className="xc-h3">Worth pinning</h3>
          <p className="xc-note xc-tight">What moved most since yesterday.</p>
          <ul className="xc-ideas">
            {ideas.map((m) => (
              <li key={m.id}>
                <p className="xc-idea" title={m.question}>
                  <span>{called.get(m.id)!.name}</span>
                  <small>
                    {pct(m.prob)} <Move c={m.change24h} />
                  </small>
                </p>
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
