import type { MouseEvent, ReactNode } from "react";
import { useRoomViews } from "./roomViews.ts";
import type { RoomSection } from "./sections.ts";
import "./viewBar.css";

/**
 * A room's views on one bar along the bottom, where the Haven keeps its rooms (Nikita, 2026-12-23: a second menu goes at
 * the bottom, never under the Desk's own bar at the top). Each view is one of the room's `sections` (`sections.ts`), so
 * it has its own address and the Desk's own menus list it too. On a phone it draws nothing: the Desk's bar is the only
 * one there, and the room's button in it opens these views (`roomViews.ts`).
 *
 * The engine knows no Desk routes, so the page hands in the current view and how to go to a path.
 */
export function ViewBar({
  sections,
  current,
  icons,
  go,
  label,
  marks = {},
}: {
  sections: readonly RoomSection[];
  current: string;
  /** Each view's icon: strokes on a 24-unit square. */
  icons: Record<string, ReactNode>;
  go: (path: string) => void;
  label: string;
  /** A small count beside a view's name: things waiting there. */
  marks?: Partial<Record<string, number>>;
}) {
  const open = (path: string) => (e: MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    go(path);
  };
  const handed = useRoomViews(
    sections[0]!.path.split("/")[1]!,
    sections.map((s) => ({ id: s.id, label: s.label, icon: icons[s.id], mark: marks[s.id] })),
    current,
    (id) => go(sections.find((s) => s.id === id)!.path),
  );
  if (handed) return null;
  return (
    <nav className="rv-bar" aria-label={label}>
      <div className="rv-bar-in">
        {sections.map((s) => {
          const n = marks[s.id] ?? 0;
          return (
            <a key={s.id} href={s.path} title={s.hint} aria-current={current === s.id ? "page" : undefined} onClick={open(s.path)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {icons[s.id]}
              </svg>
              <span>{s.label}</span>
              {n > 0 && <b aria-label={`${n} waiting`}>{n}</b>}
            </a>
          );
        })}
      </div>
    </nav>
  );
}
