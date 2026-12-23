import type { ReactNode } from "react";
import { onBye, pct, pts, type GreenFeed, type GreenPlayer } from "../data/league.ts";

/** Small pieces every part of the Green shares: a player's tags, his ranks in words, times, the feeds' lines. */

const INJ_WORD: Record<string, string> = { Q: "Questionable", D: "Doubtful", O: "Out", IR: "On IR", SUS: "Suspended", PUP: "PUP", NA: "Not active" };

export function Tag({ p, week }: { p: GreenPlayer | null | undefined; week: number }) {
  if (onBye(p, week))
    return (
      <em className="gd-tag" title="On bye this week">
        Bye
      </em>
    );
  if (!p?.inj) return null;
  return <em className={`gd-tag${p.inj === "Q" ? " is-q" : " is-out"}`}>{INJ_WORD[p.inj] ?? p.inj}</em>;
}

export const ago = (iso: string | null | undefined, now: number): string => {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (!Number.isFinite(s)) return "";
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 36 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
};

export const fmtWhen = (at: string | number) => new Intl.DateTimeFormat("en-US", { weekday: "short", hour: "numeric", minute: "2-digit", timeZone: "America/Denver" }).format(typeof at === "number" ? at : Date.parse(at));

/** Everything the feeds say about a player, each with its name; what no feed sent is left out. */
export function facts(p: GreenPlayer): { k: string; v: string }[] {
  const out: { k: string; v: string }[] = [];
  if (p.fp != null) out.push({ k: "FantasyPros", v: `${pts(p.fp)} pts` });
  else if (p.proj !== null) out.push({ k: p.src === "form" ? "His form here" : "Projected", v: `${pts(p.proj)} pts` });
  if (p.sl != null) out.push({ k: "Sleeper", v: `${pts(p.sl)} pts` });
  if (p.avg !== null) out.push({ k: "Season average", v: pts(p.avg) });
  if (p.last !== null) out.push({ k: "Last game", v: pts(p.last) });
  if (p.wk) out.push({ k: "Rank this week", v: `${p.pos}${p.wk}${p.range ? `, experts ${p.range.min} to ${p.range.max}` : ""}` });
  if (p.tier) out.push({ k: "Tier", v: String(p.tier) });
  if (p.delta) out.push({ k: "Rest of season", v: `${p.delta > 0 ? "up" : "down"} ${Math.abs(p.delta)} since last week` });
  if (p.own != null) out.push({ k: "Rostered", v: `${p.own}%` });
  if (p.ko) out.push({ k: "Kickoff", v: fmtWhen(p.ko) });
  return out;
}

export function Facts({ p }: { p: GreenPlayer }) {
  return (
    <dl className="gd-facts">
      {facts(p).map((f) => (
        <div key={f.k}>
          <dt>{f.k}</dt>
          <dd>{f.v}</dd>
        </div>
      ))}
    </dl>
  );
}

const feedWord = (f: GreenFeed, now: number) => (f.state === "live" ? (f.at ? ago(f.at, now) : "live") : f.state === "waiting" ? "waiting" : f.state === "failed" ? "unavailable" : "not used");

/** Each feed on one line: a light, its name, and when it was read (or why not). */
export function SourcesList({ feeds, now }: { feeds: GreenFeed[]; now: number }) {
  return (
    <ul className="gd-src">
      {feeds.map((f) => (
        <li key={f.name} data-state={f.state}>
          <i aria-hidden="true" />
          <b>{f.name}</b>
          <span>
            {feedWord(f, now)}
            {f.note ? ` · ${f.note}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** The win chance as one bar, yours from the left: the only place on the page it is drawn. */
export function WinBar({ win, me, them }: { win: number; me: string; them: string }) {
  const mine = Math.round(win * 100);
  return (
    <div className="gd-win" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={mine} aria-label={`Win chance: ${me} ${pct(win)}, ${them} ${100 - mine}%`}>
      <i style={{ width: `${mine}%` }} />
    </div>
  );
}

/** What few visits need, folded to one line that opens in place. */
export function Fold({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <details className="gd-from gd-fold">
      <summary>
        {title}
        {note && <small>{note}</small>}
        <span>Show</span>
      </summary>
      {children}
    </details>
  );
}
