import { useEffect, useRef, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";

/**
 * A room's tabs as a small grid of icons over its slot in the phone's bar (#1118). Nikita, 2026-11-13: holding the
 * Haven on an iPhone opened the link in a new tab (iOS's own long-press), so a tap now opens this instead: one
 * round icon per tab, rising from the slot, its name under it. A tap on one goes there; a tap anywhere else, or on
 * the slot again, puts it away. It is the one way round a room on a phone: no room draws a second bar over the Desk's
 * (Nikita, 2026-12-23; tests/e2e/phone-bars.spec.ts). Only rooms with tabs get one; the rest go straight in. Every tab is in
 * sight at once: more than four wrap into rows, never one long row off the screen's edge (Nikita, 2026-12-23).
 */

/** Each tab's icon by its path, drawn on a 24 grid in the bar's line style. Every tab of a page pinned in the bar has one (TabFan.test.ts). */
export const ICONS: Record<string, string> = {
  // The Haven
  house: "M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10 19v-5h4v5",
  kitchen: "M5 11h14v2a6 6 0 0 1-6 6h-2a6 6 0 0 1-6-6zM4 11h16M9 8c0-1.2 1-1.6 1-3M13 8c0-1.2 1-1.6 1-3",
  hall: "M6 19h12M8 19V9a4 4 0 0 1 8 0v10M12 13v2",
  pets: "M8 9.5a1.6 1.9 0 1 0 0 .1M16 9.5a1.6 1.9 0 1 0 0 .1M5 13.5a1.5 1.7 0 1 0 0 .1M19 13.5a1.5 1.7 0 1 0 0 .1M12 13c-2.6 0-4.5 2.4-4.5 4 0 1.4 1.3 2 2.4 2 .9 0 1.4-.4 2.1-.4s1.2.4 2.1.4c1.1 0 2.4-.6 2.4-2 0-1.6-1.9-4-4.5-4z",
  gym: "M3 12h18M6 8.5v7M9 7v10M15 7v10M18 8.5v7",
  plants: "M7.5 15h9l-1 5h-7zM12 15V9M12 10c0-3 2-5 5.5-5 0 3.5-2 5-5.5 5zM12 12.5c0-2.5-1.8-4-5-4 0 2.8 1.8 4 5 4z",
  packages: "M4.5 8.5 12 5l7.5 3.5v8L12 20l-7.5-3.5zM4.5 8.5 12 12l7.5-3.5M12 12v8M8.2 6.8l7.6 3.5",
  closet: "M12 9.4V8.3a2 2 0 1 0-2-2M12 9.4l8.2 5.7c1 .7.5 2.3-.7 2.3h-15c-1.2 0-1.7-1.6-.7-2.3z",
  island: "M4.5 13.5 8 9.5h12l-3.5 4zM4.5 13.5v5h12v-5M16.5 18.5l3.5-4v-5M12 7.2V4.5M8.6 7.2 7.4 5M15.4 7.2 16.6 5",
  books: "M4.5 5h3.6v14H4.5zM8.1 7h3.4v12H8.1zM13 7.6l3.3-.9 3.2 11.6-3.3.9zM4.5 8.5h3.6M8.1 16h3.4",
  rooms: "M5 5h5.5v5.5H5zM13.5 5H19v5.5h-5.5zM5 13.5h5.5V19H5zM13.5 13.5H19V19h-5.5z",
  // Home
  home: "M12 4.5v2M5.9 7.4l1.4 1.4M18.1 7.4l-1.4 1.4M4 14h16M8 14a4 4 0 0 1 8 0M7 17.5h10",
  calendar: "M5 7h14v12H5zM5 11h14M9 4.5V8M15 4.5V8",
  todos: "M5 7.5l1.5 1.5L9 6M5 15.5l1.5 1.5L9 14M12 8h7M12 16h7",
  lists: "M5 10h14l-1.5 9h-11zM8.5 10 11 5M15.5 10 13 5M10 13v3M14 13v3",
  habits: "M6 18C5 10 10 5.5 19 5.5 19 14 14 19 6 18zM6 18l7-7",
  goals: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  trips: "M4 12 20 5l-5 14-3.5-5.5zM11.5 13.5 20 5",
  papers: "M7 4h7l4 4v12H7zM14 4v4h4M10 12.5h5M10 16h5",
  // The Boiler Room
  // The Boiler Room
  overview: "M4 17a8 8 0 1 1 16 0M12 17l4-5.5M7 17h10",
  map: "M4.5 7 9.5 5l5 2 5-2v12l-5 2-5-2-5 2zM9.5 5v12M14.5 7v12",
  governance: "M12 5v14M8 19h8M5 8h14M5 8l-2 5.5h4zM19 8l-2 5.5h4z",
  controls: "M6 5v14M12 5v14M18 5v14M4 9h4M10 15h4M16 11h4",
  cortex: "M12 6a3 3 0 0 0-5.5 1.5A3 3 0 0 0 5 13a3 3 0 0 0 3 4.5 2.5 2.5 0 0 0 4 0zM12 6a3 3 0 0 1 5.5 1.5A3 3 0 0 1 19 13a3 3 0 0 1-3 4.5 2.5 2.5 0 0 1-4 0M12 6v11.5",
  security: "M12 4 5 7v5c0 4 3 7 7 8 4-1 7-4 7-8V7zM9.5 12l2 2 3.5-4",
  compliance: "M7 4h8l3 3v13H7zM15 4v3h3M10 12h5M10 16h5",
  tokenomics: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.4 0-2.5.8-2.5 2s1.1 1.6 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2-.4-2.5-1.2M12 6.5V8M12 16v1.5",
};

/** How many icons stand in a row, so the rows come out even. */
export const colsOf = (n: number) => (n <= 4 ? n : n <= 6 || n === 9 ? 3 : 4);
/** Each icon's width in the fan at most; a narrow phone's are a little less. */
const STEP = 88;

export interface FanItem {
  id: string;
  label: string;
  /** Its own icon, for a view the list above doesn't know. */
  icon?: ReactNode;
  mark?: number;
  href?: string;
  current?: boolean;
  act: () => void;
}

export function TabFan({ items, accent, x, onClose }: { items: readonly FanItem[]; accent: string; x: number; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => {
      const t = e.target as Node | null;
      // A tap on the slot that opened it toggles it there; anywhere else puts it away.
      if (t && (box.current?.contains(t) || (t as Element).closest?.(".ph-slot.is-fan"))) return;
      onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", esc);
    };
  }, [onClose]);
  // Centred over the slot, kept on screen; the little pointer under it still points at the slot (--ax).
  const cols = colsOf(items.length), width = Math.min(cols * STEP + 18, window.innerWidth - 16), half = width / 2 + 8;
  const left = Math.min(Math.max(x, half), window.innerWidth - half);
  const pick = (it: FanItem) => (e: ReactMouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onClose();
    it.act();
  };
  return (
    <div className="ph-fan" ref={box} role="menu" aria-label="Tabs" style={{ ["--rc" as string]: accent, ["--ax" as string]: `${Math.round(x - left)}px`, ["--cols" as string]: cols, width: `${width}px`, left: `${Math.round(left)}px` } as CSSProperties}>
      {items.map((it, i) => (
        <a key={it.id} role="menuitem" href={it.href ?? window.location.pathname} onClick={pick(it)} aria-current={it.current ? "page" : undefined} style={{ ["--i" as string]: i } as CSSProperties}>
          <i>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {it.icon ?? <path d={ICONS[it.id]} />}
            </svg>
            {!!it.mark && <b aria-label={`${it.mark} waiting`}>{it.mark}</b>}
          </i>
          <span>{it.label}</span>
        </a>
      ))}
    </div>
  );
}
