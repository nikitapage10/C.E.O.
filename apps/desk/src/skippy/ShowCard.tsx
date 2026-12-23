import { Private } from "@ceo/engine/web/Private.tsx";
import { navigateTo } from "../../../world/src/route.ts";
import type { Show } from "./show.ts";

/** Pages of the site that aren't rooms of the Desk: each loads on its own (apps/world/src/listen). */
const OWN_PAGE = /^\/(?:connect|listen)(?:\/|$)/;

/** The card's one link. A room opens in place, so the chat and a live call carry on; anything else gets its own tab. */
function CardLink({ link }: { link: NonNullable<Show["link"]> }) {
  const room = link.url.startsWith("/") && !OWN_PAGE.test(link.url);
  if (!room)
    return (
      <a className="skp-show__link" href={link.url} target="_blank" rel="noopener noreferrer">
        {link.label}
      </a>
    );
  return (
    <a
      className="skp-show__link"
      href={link.url}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigateTo(link.url);
      }}
    >
      {link.label}
    </a>
  );
}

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
      {show.link && <CardLink link={show.link} />}
    </div>
  );
}
