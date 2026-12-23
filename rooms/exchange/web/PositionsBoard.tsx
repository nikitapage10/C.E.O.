import { useState } from "react";
import { useHide } from "@ceo/engine/web/hide.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { bookShares, nowPrice, returnPct, waterline } from "../data/floor.ts";
import { cents, contracts, pnlTone, signedPct, signedUsd, usd, type PmPosition, type PmPositions, type PmTrade, type PosStatus } from "../data/positions.ts";

/**
 * Nikita's own Polymarket US positions (#253), the Exchange's My book: what the book is worth and how it is doing,
 * every open position as a row with a bar for its share of the book, which opens for its price, size and cost, then the
 * latest trades and settlements.
 * Read-only. The server answers only a signed-in Desk; every dollar figure, size, price and P&L is wrapped in <Private>
 * so Hide mode (#251) veils it. Signed out, the book says where it is and nothing else. Every word in it came from
 * Polymarket, so it is drawn as text only.
 */

/** Rows before "Show all". */
const FIRST = 8;
const FILLS = 5;

type Live = Extract<PmPositions, { state: "live" }>;

function Row({ p, share, open, onToggle }: { p: PmPosition; share: number; open: boolean; onToggle: () => void }) {
  const hide = useHide((s) => s.on);
  const tone = pnlTone(p.pnl);
  const facts: [string, string][] = [
    ["Paid", cents(p.avgPrice)],
    ["Now", cents(nowPrice(p))],
    ["Size", contracts(p.contracts)],
    ["Cost", usd(p.cost)],
    ["Taken already", signedUsd(p.realized)],
  ];
  return (
    <li className={p.expired ? "is-closed" : undefined}>
      <button type="button" className="xc-pos" aria-expanded={open} onClick={onToggle}>
        <span>
          <b>{p.market}</b>
          <small>
            {p.short ? "Short " : ""}
            {p.outcome}
            {p.expired ? ", expired" : ""}
          </small>
        </span>
        <span className="xc-pos-n">
          <Private as="b" label="value hidden">
            {usd(p.value)}
          </Private>
          <small data-tone={tone}>
            <Private label="profit or loss hidden">
              {signedUsd(p.pnl)}, {signedPct(p.pnlPct ?? returnPct(p))}
            </Private>
          </small>
        </span>
        {!hide && !p.expired && <i className="xc-share" aria-hidden="true" style={{ "--share": Math.max(0.01, share).toFixed(3) } as React.CSSProperties} />}
      </button>
      {open && (
        <div className="xc-pos-more">
          <dl className="xc-facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  <Private>{v}</Private>
                </dd>
              </div>
            ))}
          </dl>
          {p.url && (
            <a className="xc-link" href={p.url} target="_blank" rel="noopener noreferrer nofollow">
              Open on Polymarket US
            </a>
          )}
        </div>
      )}
    </li>
  );
}

const when = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });

/** The one line the book opens with: how many are open, never what they are worth. */
export function bookSays(status: PosStatus, data: Live | null): string {
  if (status === "live" && data) return data.totals.open ? `${data.totals.open} open ${data.totals.open === 1 ? "position" : "positions"}.` : "Nothing open.";
  return status === "signed-out" ? "Sign in to see it." : status === "idle" ? "Reading your positions." : "Not on screen yet.";
}

/** The activity by market, newest first: each market once, with everything that happened in it. */
export function byMarket(ts: readonly PmTrade[]): { market: string; rows: PmTrade[] }[] {
  const out = new Map<string, PmTrade[]>();
  for (const t of ts) out.set(t.market, [...(out.get(t.market) ?? []), t]);
  return [...out].map(([market, rows]) => ({ market, rows }));
}

function Fills({ ts }: { ts: PmTrade[] }) {
  const [all, setAll] = useState(false);
  const groups = byMarket(ts);
  return (
    <section aria-label="Latest trades and settlements">
      <h3 className="xc-h3">Latest</h3>
      <ol className="xc-fills">
        {(all ? groups : groups.slice(0, FILLS)).map(({ market, rows }) => {
          const done = rows.find((t) => t.kind === "settled");
          const fills = rows.filter((t) => t.kind !== "settled");
          return (
            <li key={market} data-kind={!done && fills.every((t) => t.kind === "voided") ? "voided" : undefined}>
              <span>{when(rows[0]!.at)}</span>
              <span>
                <b>{market}</b>
                <small>
                  {done && "Settled"}
                  {done && fills.length > 0 && ". "}
                  {fills.length > 0 && (
                    <>
                      {done ? "" : "Filled "}
                      <Private label="fills hidden">{fills.map((t) => `${contracts(t.contracts)} @ ${cents(t.price)}${t.kind === "voided" ? " (voided)" : ""}`).join(", ")}</Private>
                    </>
                  )}
                </small>
              </span>
            </li>
          );
        })}
      </ol>
      {groups.length > FILLS && (
        <button type="button" className="xc-txt" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? "Show fewer" : `Show all ${groups.length}`}
        </button>
      )}
    </section>
  );
}

function Book({ data, sel, onSel }: { data: Live; sel: string | null; onSel: (id: string | null) => void }) {
  const [all, setAll] = useState(false);
  const { totals, positions } = data;
  const tone = pnlTone(totals.pnl);
  const pct = totals.cost > 0 ? (totals.pnl / Math.abs(totals.cost)) * 100 : null;
  const w = waterline(positions);
  const share = bookShares(positions);
  const shown = positions.map((p, i) => ({ p, id: `hold-${i}` })).filter(({ id }, i) => all || i < FIRST || id === sel);
  if (!positions.length)
    return (
      <>
        <p className="xc-lead">When you hold a position on Polymarket US, it stands here with its share of your book.</p>
        {data.activity.length > 0 && <Fills ts={data.activity} />}
      </>
    );
  return (
    <>
      <div className="xc-fig">
        <strong>
          <Private label="value hidden">{usd(totals.value)}</Private>
        </strong>
        <p>
          <span>worth now</span>
          <span data-tone={tone}>
            <Private label="profit or loss hidden">
              {signedUsd(totals.pnl)}, {signedPct(pct)}
            </Private>
          </span>
        </p>
      </div>
      <p className="xc-lead">
        {w.above} ahead, {w.under} behind{w.flat ? `, ${w.flat} even` : ""}. Each bar is its share of the book.
      </p>
      <ol className="xc-poss" aria-label="Positions, largest first">
        {shown.map(({ p, id }) => (
          <Row key={id} p={p} share={share.get(p) ?? 0} open={sel === id} onToggle={() => onSel(sel === id ? null : id)} />
        ))}
      </ol>
      {positions.length > FIRST && (
        <button type="button" className="xc-txt" aria-expanded={all} onClick={() => setAll((a) => !a)}>
          {all ? "Show the largest few" : `Show all ${positions.length}`}
        </button>
      )}
      {data.more && <p className="xc-note">Showing the largest {positions.length}, and the totals cover those.</p>}
      {data.activity.length > 0 && <Fills ts={data.activity} />}
    </>
  );
}

/** While the book can't be shown: the state in words, and nothing else. */
function Vault({ status, reason, onSignIn }: { status: PosStatus; reason: "no-key" | "bad-key" | null; onSignIn: () => void }) {
  const said =
    status === "waiting"
      ? reason === "bad-key"
        ? "The Polymarket US key is set but can't be read. Check POLYMARKET_US_KEY_ID and POLYMARKET_US_SECRET_KEY in the Function App."
        : "Waiting for your Polymarket US key. Once it's in the Function App's settings, your positions show here, read-only."
      : status === "signed-out"
        ? "It sits behind the Desk's passkey. Sign in and your open positions stand here."
        : status === "off"
          ? "Positions need the Desk's sign-in, which isn't connected here."
          : status === "failed"
            ? "Polymarket US didn't answer. Trying again in two minutes."
            : "Reading your positions…";
  return (
    <div data-state={status}>
      <p className="xc-lead">{said}</p>
      {status === "signed-out" && (
        <button type="button" className="xc-btn" onClick={onSignIn}>
          Sign in
        </button>
      )}
    </div>
  );
}

/** The book from the store's state, kept free of it so it can be rendered and checked on its own. */
export function PositionsView({ status, data, reason, sel = null, onSel = () => {}, onSignIn }: { status: PosStatus; data: Live | null; reason: "no-key" | "bad-key" | null; sel?: string | null; onSel?: (id: string | null) => void; onSignIn: () => void }) {
  return (
    <>
      {status === "live" && data ? <Book data={data} sel={sel} onSel={onSel} /> : <Vault status={status} reason={reason} onSignIn={onSignIn} />}
      <p className="xc-note">
        {status === "live" && data?.stale ? "Polymarket US isn't answering: this is the last good read. " : ""}
        Read-only: the Desk reads your Polymarket US positions and never places an order.
      </p>
    </>
  );
}
