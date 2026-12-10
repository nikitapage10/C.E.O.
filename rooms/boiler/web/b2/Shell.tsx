import { useEffect, useRef, type ReactNode } from "react";
import { navigateTo, usePathname } from "../../../../apps/world/src/route.ts";
import { SECTIONS } from "../../sections.ts";
import { systemsPageOf, type TabScores } from "../SystemsNav.tsx";
import { useShowcase } from "./showcase.ts";
import { UndoneField } from "@ceo/engine/sigils/UndoneField.tsx";
import "./b2.css";

/**
 * Boiler Room 2.0's frame (#1341): the room's sections down the left (across the top on a phone), each with its live
 * count, and the showcase switch at the foot; the page's own head (eyebrow, headline, summary) and body to the right.
 */

export function Shell({ scores, eyebrow, title, lede, actions, aside, children, compact, wide }: { scores?: TabScores; eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode; actions?: ReactNode; aside?: ReactNode; children?: ReactNode; /** A short head, for a page whose body is the point (the map). */ compact?: boolean; /** Let the body run the full width. */ wide?: boolean }) {
  const current = systemsPageOf(usePathname());
  const showcase = useShowcase((s) => s.on);
  const setShowcase = useShowcase((s) => s.set);
  // On a phone the sections scroll sideways: keep the current one in view.
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const n = nav.current;
    if (el && n && n.scrollWidth > n.clientWidth) n.scrollLeft = el.offsetLeft - 12;
  }, [current]);
  return (
    <div className="b2 b2-shell" data-room="boiler">
      <nav className="b2-nav" aria-label="Boiler Room sections" ref={nav}>
        <div className="b2-brand">
          <i aria-hidden="true" />
          Boiler Room
        </div>
        {SECTIONS.map((s) => {
          const sc = scores?.[s.id as keyof TabScores] as { v: string; warn?: boolean } | undefined;
          return (
            <a
              key={s.id}
              className="b2-navlink"
              href={s.path}
              title={s.hint}
              aria-current={s.id === current ? "page" : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                navigateTo(s.path);
              }}
            >
              {s.label}
              {sc ? <small className={sc.warn ? "is-warn" : undefined}>{sc.v}</small> : null}
            </a>
          );
        })}
        <div className="b2-navgap" />
        <button type="button" className="b2-switch" aria-pressed={showcase} onClick={() => setShowcase(!showcase)} title="Showcase mode hides personal details and the home's own devices, for showing C.E.O. to someone new">
          Showcase mode
          <span className="b2-toggle" data-on={showcase} aria-hidden="true" />
        </button>
      </nav>
      <main className={`b2-main${wide ? " is-wide" : ""}`}>
        <header className={`b2-head${compact ? " is-compact" : ""}`}>
          <UndoneField className="b2-head-sig" />
          <div className="b2-head-t">
          <div className="b2-eyebrow">
            {eyebrow}
            {showcase ? <span className="b2-badge">Showcase · personal details hidden</span> : null}
          </div>
          <h1 className="b2-h1">{title}</h1>
          {lede ? <p className="b2-lede">{lede}</p> : null}
          {actions ? <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 24 }}>{actions}</div> : null}
          </div>
          {aside ? <div className="b2-head-aside">{aside}</div> : null}
        </header>
        {children}
      </main>
    </div>
  );
}
