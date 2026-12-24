import type { ReactNode } from "react";
import { clockAp, dayWord, daysTo, shortDate } from "@ceo/desk/frontier/feed.ts";
import { MarkIcon, type Mark } from "./marks.tsx";

/** The small pieces Frontier's panels share (#1381). */

export const tint = (c: string) => ({ "--c": c }) as React.CSSProperties;
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
/** "Tomorrow, 3:00 PM" */
export const whenOf = (q: { d?: string; a?: number; there?: boolean; leave?: number }, today: string) => (q.d ? `${dayWord(q.d, today)}${q.a !== undefined ? `, ${clockAp(q.a)}${q.there ? " there" : ""}` : ""}${q.leave !== undefined ? `, leave at ${clockAp(q.leave)}` : ""}` : "");
export const ago = (day: string, today: string) => {
  const n = daysTo(day, today);
  return n <= 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? `${n} days ago` : n < 60 ? `${Math.round(n / 7)} weeks ago` : shortDate(day);
};
export const yearly = (day: string, today: string) => (day.slice(0, 4) === today.slice(0, 4) ? shortDate(day) : `${shortDate(day)}, ${day.slice(0, 4)}`);

export function Row({ color, on, maybe, mark, name, line, end, onClick }: { color: string; on?: boolean; maybe?: boolean; mark?: Mark; name: string; line?: ReactNode; end?: string; onClick?: () => void }) {
  const inner = (
    <>
      {mark ? <i className="fr-badge" data-on={on || undefined}><MarkIcon m={mark} /></i> : <i className="fr-dot" data-on={on || undefined} data-maybe={maybe || undefined} />}
      <span><b>{name}</b>{line && <small>{line}</small>}</span>
      {end && <em>{end}</em>}
    </>
  );
  return onClick ? <button type="button" className="fr-row" style={tint(color)} onClick={onClick}>{inner}</button> : <div className="fr-row" style={tint(color)}>{inner}</div>;
}
export const Back = ({ onClick }: { onClick: () => void }) => <button type="button" className="fr-back" onClick={onClick}>Back</button>;
