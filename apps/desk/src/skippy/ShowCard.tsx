import { useId, useState, type CSSProperties, type MouseEvent } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { amountText, scaleOf, stressed, type Show, type ShowRow } from "./show.ts";
import "./show.css";

/*
 * What goes with Skippy's words on screen: his answer's card and the phrases lit up in the line itself. Shared by the
 * Desk's chat, a call and the Listen page, so it takes nothing from the Desk: the page passes `go` when it can open a
 * room in place. Colours: one measure wears the speaker's own (--turn, or --ls on Listen); several wear the fixed sets
 * in show.css, checked for colour blindness on the card's ground, always with their names beside them.
 */

/** Pages of the site that aren't rooms of the Desk: each loads on its own (apps/world/src/listen). */
const OWN_PAGE = /^\/(?:connect|listen)(?:\/|$)/;

/** The card's one link. A room opens in place when the page can, so the chat and a live call carry on. */
function CardLink({ link, go }: { link: NonNullable<Show["link"]>; go?: (path: string) => void }) {
  const inSite = link.url.startsWith("/");
  const room = inSite && !OWN_PAGE.test(link.url);
  if (go && room) {
    const open = (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      go(link.url);
    };
    return (
      <a className="skp-show__link" href={link.url} onClick={open}>
        {link.label}
      </a>
    );
  }
  // Without `go` the page itself moves on to one of the site's own pages; anything else gets its own tab.
  return (
    <a className="skp-show__link" href={link.url} {...((!inSite || go) && { target: "_blank", rel: "noopener noreferrer" })}>
      {link.label}
    </a>
  );
}

/** What a row's `i`th amount reads as: Skippy's own words for it when there is only one, else the number. */
const said = (row: ShowRow, i: number, unit?: string) => (row.value && row.amounts!.length === 1 ? row.value : amountText(row.amounts![i]!, unit));

function Rows({ rows }: { rows: ShowRow[] }) {
  return (
    <ul className="skp-show__rows">
      {rows.map((r, i) => (
        <li key={i} data-mark={r.mark}>
          <span className="skp-show__label">{r.label}</span>
          {r.value && <span className="skp-show__value">{r.value}</span>}
        </li>
      ))}
    </ul>
  );
}

function Legend({ series }: { series: string[] }) {
  return (
    <ul className="skp-show__legend">
      {series.map((s, i) => (
        <li key={i} data-s={i}>
          <i aria-hidden="true" />
          {s}
        </li>
      ))}
    </ul>
  );
}

/** One number, large, and how far along it is when there is a goal. */
function Figure({ show }: { show: Show }) {
  const [main, ...rest] = show.rows as [ShowRow, ...ShowRow[]];
  const [now, goal] = main.amounts ?? [];
  const share = now !== undefined && goal !== undefined && goal > 0 ? now / goal : null;
  return (
    <>
      <p className="skp-show__figure">
        <b>{main.value}</b>
        <span>{main.label}</span>
      </p>
      {share !== null && (
        <div className="skp-show__meter">
          <span className="skp-show__track" aria-hidden="true">
            <i style={{ width: `${Math.min(1, Math.max(0, share)) * 100}%` }} />
          </span>
          <span>
            {Math.round(share * 100)}% of {amountText(goal!, show.unit)}
          </span>
        </div>
      )}
      {rest.length > 0 && <Rows rows={rest} />}
    </>
  );
}

/** Sizes side by side: every bar from zero, every number written out, the marked one lit. */
function Bars({ show }: { show: Show }) {
  const { rows, series, unit } = show;
  const all = rows.flatMap((r) => r.amounts!);
  const lo = Math.min(0, ...all);
  const span = Math.max(0, ...all) - lo || 1;
  const picked = rows.some((r) => r.mark);
  return (
    <>
      {series && <Legend series={series} />}
      <ul className="skp-show__bars" data-picked={picked || undefined}>
        {rows.map((r, i) => (
          <li key={i} data-mark={r.mark}>
            <span className="skp-show__label">{r.label}</span>
            {r.amounts!.map((n, s) => (
              <span key={s} className="skp-show__bar" data-s={series ? s : undefined}>
                <span className="skp-show__run">
                  <i
                    data-neg={n < 0 || undefined}
                    style={{ left: `${((Math.min(0, n) - lo) / span) * 100}%`, width: `${(Math.abs(n) / span) * 100}%`, animationDelay: `${i * 45}ms` }}
                  />
                </span>
                {series && <span className="skp-sr">{series[s]}: </span>}
                <span className="skp-show__num">{said(r, s, unit)}</span>
              </span>
            ))}
          </li>
        ))}
      </ul>
    </>
  );
}

/** One thing over time: a line to run a finger, the mouse or the arrow keys along, its reading above it. */
function Trend({ show }: { show: Show }) {
  const { rows, series, unit } = show;
  const marked = rows.findIndex((r) => r.mark);
  const rest = marked < 0 ? rows.length - 1 : marked;
  /** Where the finger or the arrow keys are; null rests on the marked point, else the newest. */
  const [held, setAt] = useState<number | null>(null);
  const at = Math.min(held ?? rest, rows.length - 1);
  const [table, setTable] = useState(false);
  const id = useId();
  const all = rows.flatMap((r) => r.amounts!);
  const ticks = scaleOf(Math.min(...all), Math.max(...all));
  const lo = ticks[0]!;
  const span = ticks.at(-1)! - lo;
  const x = (i: number) => (i / (rows.length - 1)) * 100;
  const y = (n: number) => 100 - ((n - lo) / span) * 100;
  const lines = rows[0]!.amounts!.map((_, s) => rows.map((r, i) => `${i ? "L" : "M"}${x(i).toFixed(2)} ${y(r.amounts![s]!).toFixed(2)}`).join(""));
  const row = rows[at]!;
  const reading = row.amounts!.map((_, s) => `${series ? `${series[s]} ` : ""}${said(row, s, unit)}`).join(", ");
  const follow = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width) setAt(Math.max(0, Math.min(rows.length - 1, Math.round(((e.clientX - box.left) / box.width) * (rows.length - 1)))));
  };
  const middle = rows.length > 6 ? Math.floor((rows.length - 1) / 2) : -1;
  return (
    <>
      <div className="skp-show__read">
        <span>{row.label}</span>
        {row.amounts!.map((_, s) => (
          <b key={s} data-s={series ? s : undefined}>
            {series && (
              <small>
                <i aria-hidden="true" />
                {series[s]}
              </small>
            )}
            {said(row, s, unit)}
          </b>
        ))}
        <button type="button" className="skp-show__swap" aria-expanded={table} aria-controls={id} onClick={() => setTable(!table)}>
          {table ? "Chart" : "Numbers"}
        </button>
      </div>
      <div id={id}>
        {table ? (
          <table className="skp-show__table">
            <thead>
              <tr>
                <th scope="col">When</th>
                {(series ?? [show.title || "Amount"]).map((s, i) => (
                  <th key={i} scope="col">
                    {s}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  <th scope="row">{r.label}</th>
                  {r.amounts!.map((_, s) => (
                    <td key={s}>{said(r, s, unit)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="skp-show__plot">
            <div className="skp-show__ticks" aria-hidden="true">
              {ticks.map((t) => (
                <span key={t} style={{ top: `${y(t)}%` }}>
                  {amountText(t, /^[$€£%°]/.test(unit ?? "") ? unit : "")}
                </span>
              ))}
            </div>
            <div className="skp-show__field" onPointerMove={follow} onPointerDown={follow} onPointerLeave={(e) => e.pointerType === "mouse" && setAt(null)}>
              {ticks.map((t) => (
                <i key={t} className="skp-show__grid" style={{ top: `${y(t)}%` }} />
              ))}
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {lines.map((d, s) => (
                  <path key={s} d={d} data-s={series ? s : undefined} vectorEffect="non-scaling-stroke" />
                ))}
              </svg>
              <i className="skp-show__at" style={{ left: `${x(at)}%` }} />
              {row.amounts!.map((n, s) => (
                <i key={s} className="skp-show__dot" data-s={series ? s : undefined} style={{ left: `${x(at)}%`, top: `${y(n)}%` }} />
              ))}
              <input type="range" min={0} max={rows.length - 1} step={1} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={`${show.title || "The line"}, point by point`} aria-valuetext={`${row.label}: ${reading}`} />
            </div>
            <div className="skp-show__when" aria-hidden="true">
              {[0, middle, rows.length - 1]
                .filter((i) => i >= 0)
                .map((i) => (
                  <span key={i} data-end={i === 0 ? "from" : i === rows.length - 1 ? "to" : undefined} style={{ left: `${x(i)}%` }}>
                    {rows[i]!.label}
                  </span>
                ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

/** The parts of one whole: one bar cut up, and each part named with its share under it. */
function Split({ show }: { show: Show }) {
  const [at, setAt] = useState<number | null>(null);
  const kept = show.rows.length > 6 ? show.rows.slice(0, 5) : show.rows;
  const rest = show.rows.slice(kept.length);
  const parts = rest.length ? [...kept, { label: "Everything else", value: "", amounts: [rest.reduce((n, r) => n + r.amounts![0]!, 0)] }] : kept;
  const whole = parts.reduce((n, r) => n + r.amounts![0]!, 0);
  const share = (r: ShowRow) => (r.amounts![0]! / whole) * 100;
  const percent = (r: ShowRow) => `${share(r) > 0 && share(r) < 1 ? "<1" : Math.round(share(r))}%`;
  return (
    <div className="skp-show__split" data-at={at === null ? undefined : at} onPointerLeave={() => setAt(null)}>
      <div className="skp-show__whole" aria-hidden="true">
        {parts.map((r, i) => r.amounts![0]! > 0 && <i key={i} data-p={i} data-on={at === i || undefined} style={{ flexGrow: r.amounts![0]! }} onPointerEnter={() => setAt(i)} onPointerDown={() => setAt(i)} />)}
      </div>
      <ul>
        {parts.map((r, i) => (
          <li key={i} data-p={i} data-mark={r.mark} data-on={at === i || undefined} onPointerEnter={() => setAt(i)}>
            <i aria-hidden="true" />
            <span className="skp-show__label">{r.label}</span>
            {show.unit !== "%" && <span className="skp-show__value">{said(r, 0, show.unit)}</span>}
            <b>{percent(r)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Things in time order down one line, the one on now or next lit. */
function Timeline({ rows }: { rows: ShowRow[] }) {
  return (
    <ol className="skp-show__time">
      {rows.map((r, i) => (
        <li key={i} data-mark={r.mark} aria-current={r.mark ? "step" : undefined}>
          <span>{r.label}</span>
          <b>{r.value}</b>
        </li>
      ))}
    </ol>
  );
}

function Body({ show }: { show: Show }) {
  switch (show.kind) {
    case "figure":
      return <Figure show={show} />;
    case "bars":
      return <Bars show={show} />;
    case "trend":
      return <Trend show={show} />;
    case "split":
      return <Split show={show} />;
    case "timeline":
      return <Timeline rows={show.rows} />;
    default:
      return <Rows rows={show.rows} />;
  }
}

/** An answer's card under Skippy's line. `go` opens a room of the Desk in place; without it a link simply leads there. */
export function ShowCard({ show, go }: { show: Show; go?: (path: string) => void }) {
  return (
    <div className={`skp-show skp-show--${show.kind}`} role="group" aria-label={show.title || "Skippy's card"}>
      {show.title && (
        <p className="skp-show__title" aria-hidden="true">
          {show.title}
        </p>
      )}
      <Private block as="div">
        <Body show={show} />
      </Private>
      {show.link && <CardLink link={show.link} go={go} />}
    </div>
  );
}

/** Skippy's words with what matters in them lit up. */
export function Stressed({ text, stress }: { text: string; stress?: string[] }) {
  if (!stress?.length) return <>{text}</>;
  return (
    <>
      {stressed(text, stress).map((s, i) =>
        s.lit ? (
          <strong key={i} className="skp-lit" style={{ "--n": i } as CSSProperties}>
            {s.text}
          </strong>
        ) : (
          s.text
        ),
      )}
    </>
  );
}
