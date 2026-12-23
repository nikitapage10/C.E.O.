import { useEffect, useRef, useState, type ReactNode } from "react";
import { SECTIONS } from "../sections.ts";
import "./roomBar.css";

/**
 * The way from room to room (Nikita, 2026-12-23: "always have the navigation in the same place from room to room"): one
 * bar along the bottom, in the same spot over the house and over every room's page, the closet, the plants and the
 * package room included. Never under the Desk's own bar at the top: he won't have two menus stacked there. It keeps
 * clear of Skippy in the corner; on a phone it sits just over the Desk's tabs, and the room mic moves up over it. An
 * icon and the name on a computer. On a phone they didn't fit (Nikita, the same day), so it holds four rooms and
 * More, which opens the rest just above it. It takes the place of the tabs under the house's name and on each sheet.
 */

/** Its height, which every page keeps clear at its foot (`--hv-bar`, HavenPage.tsx). */
export const BAR_H = { desk: 88, phone: 68 } as const;

/** The rooms a phone's bar shows itself; every other one is under More. */
const PHONE_MAIN = ["house", "kitchen", "gym", "closet"];

/** Drawn on a 24-unit square in one stroke weight, so they read as a set. */
const ICON: Record<string, ReactNode> = {
  house: <path d="M4 11.2 12 4.5l8 6.7M6 9.8V19.5h12V9.8M10 19.5v-5h4v5" />,
  kitchen: <path d="M5 10h14v6.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM2.6 12H5M19 12h2.4M4 7.5h16M10.6 7.5V5.2h2.8v2.3" />,
  hall: (
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="2.6" />
      <path d="M6.2 6.6c3.4-2 8.2-2 11.6 0" />
    </>
  ),
  pets: (
    <>
      <path d="M12 12.4c2.7 0 5 2.5 5 4.7 0 1.6-1.2 2.4-2.6 2.4-1 0-1.5-.4-2.4-.4s-1.4.4-2.4.4C8.2 19.5 7 18.7 7 17.1c0-2.2 2.3-4.7 5-4.7z" />
      <ellipse cx="9.3" cy="6.9" rx="1.6" ry="2.2" />
      <ellipse cx="14.7" cy="6.9" rx="1.6" ry="2.2" />
      <ellipse cx="5.3" cy="11.2" rx="1.5" ry="2" />
      <ellipse cx="18.7" cy="11.2" rx="1.5" ry="2" />
    </>
  ),
  gym: <path d="M8 12h8M6.2 7.5h1.8v9H6.2zM16 7.5h1.8v9H16zM3.8 9.7v4.6M20.2 9.7v4.6" />,
  closet: <path d="M12 9.4V8.3a2 2 0 1 0-2-2M12 9.4l8.2 5.7c1 .7.5 2.3-.7 2.3h-15c-1.2 0-1.7-1.6-.7-2.3z" />,
  plants: <path d="M7.5 14.5h9l-1 5h-7zM12 14.5V9M12 10.5C12 7 9.5 5 5.8 5c0 3.5 2.5 5.5 6.2 5.5zM12 8.8c0-2.9 2.1-4.6 5.4-4.6 0 3.1-2.1 4.7-5.4 4.7" />,
  packages: <path d="M4.5 8 12 4.2 19.5 8v8L12 19.8 4.5 16zM4.5 8 12 11.8 19.5 8M12 11.8v8M8.2 6.1l7.5 3.8" />,
  island: <path d="M4.5 13.5 8 9.5h12l-3.5 4zM4.5 13.5v5h12v-5M16.5 18.5l3.5-4v-5M12 7.2V4.5M8.6 7.2 7.4 5M15.4 7.2 16.6 5" />,
};

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export function RoomBar({ at, phone, onPick }: { at: string | null; phone: boolean; onPick: (id: string) => void }) {
  const [more, setMore] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const moreBtn = useRef<HTMLButtonElement>(null);
  const rest = phone ? SECTIONS.filter((s) => !PHONE_MAIN.includes(s.id)) : [];
  const shown = phone ? SECTIONS.filter((s) => PHONE_MAIN.includes(s.id)) : SECTIONS;
  const open = more && phone;

  // A tap anywhere else, or Escape, puts More away; Escape does only that, and leaves the room's page open.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!nav.current?.contains(e.target as Node)) setMore(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setMore(false);
      moreBtn.current?.focus();
    };
    window.addEventListener("pointerdown", away, true);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", away, true);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);

  const room = (s: (typeof SECTIONS)[number]) => (
    <button
      key={s.id}
      type="button"
      className="hv-roomb"
      aria-pressed={at === s.id}
      title={s.label}
      onClick={() => {
        setMore(false);
        onPick(s.id);
      }}
    >
      <Icon>{ICON[s.id]}</Icon>
      <span>{s.label}</span>
    </button>
  );

  return (
    <nav ref={nav} className="hv-rooms" aria-label="Haven rooms">
      {open && (
        <div id="hv-roomsMore" className="hv-roomsMore">
          {rest.map(room)}
        </div>
      )}
      <div className="hv-roomsIn">
        {shown.map(room)}
        {phone && (
          <button
            ref={moreBtn}
            type="button"
            className={`hv-roomb${rest.some((s) => s.id === at) ? " is-at" : ""}`}
            aria-expanded={open}
            aria-controls="hv-roomsMore"
            aria-label="More rooms"
            onClick={() => setMore((v) => !v)}
          >
            <Icon>
              <path d="M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z" />
            </Icon>
            <span>More</span>
          </button>
        )}
      </div>
    </nav>
  );
}
