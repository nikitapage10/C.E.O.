import { Private } from "@ceo/engine/web/Private.tsx";
import type { Show } from "./show.ts";

/** An answer's card under Skippy's line, in the chat and on a call (chat.css, "An answer's card"). */
export function ShowCard({ show }: { show: Show }) {
  return (
    <div className={`skp-show skp-show--${show.kind}`} role="group" aria-label={show.title || "Skippy's card"}>
      {show.title && (
        <p className="skp-show__title" aria-hidden="true">
          {show.title}
        </p>
      )}
      <ul className="skp-show__rows">
        {show.rows.map((r, i) => (
          <li key={i}>
            <span className="skp-show__label">
              <Private>{r.label}</Private>
            </span>
            {r.value && (
              <span className="skp-show__value">
                <Private>{r.value}</Private>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
