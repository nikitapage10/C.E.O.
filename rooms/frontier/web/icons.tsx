import type { ReactNode } from "react";

/** Frontier's marks, on a 24-unit square: its four views for the phone's bar, and the map's own buttons. */
const svg = (d: ReactNode) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const VIEW = {
  map: <path d="M4 6.5 9.3 4.5l5.4 2L20 4.5v13l-5.3 2-5.4-2-5.3 2zM9.3 4.5v13M14.7 6.5v13" />,
  places: <path d="M12 20.5s6.2-5.6 6.2-10.2A6.2 6.2 0 0 0 5.8 10.3c0 4.6 6.2 10.2 6.2 10.2zM12 8.2a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z" />,
  quests: <path d="M12 3.5 14 10l6.5 2-6.5 2-2 6.5L10 14l-6.5-2L10 10z" />,
  journal: <path d="M6 4.5h10.5a1.5 1.5 0 0 1 1.5 1.5v13.5H7.5A1.5 1.5 0 0 1 6 18zM6 18a1.5 1.5 0 0 1 1.5-1.5H18M12.2 7.4l1 2.3 2.3 1-2.3 1-1 2.3-1-2.3-2.3-1 2.3-1z" />,
} as const;
export const ICONS = {
  ...VIEW,
  world: svg(<path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4 12h16M12 4c2.6 2.4 3.6 5 3.6 8S14.6 17.6 12 20c-2.6-2.4-3.6-5-3.6-8S9.4 6.4 12 4z" />),
  home: svg(<path d="M4.5 11 12 4.8 19.5 11M6.5 9.5V19h11V9.5M10.5 19v-5h3v5" />),
  me: svg(<path d="M12 6.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11zM12 3v3.5M12 17.5V21M3 12h3.5M17.5 12H21M12 11.9v.2" />),
  flat: svg(<path d="M4 9l8-4 8 4-8 4zM4 13.5l8 4 8-4" />),
  key: svg(<path d="M6 5.2a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM6 10.4a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM6 15.6a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2zM10.5 6.8H20M10.5 12H20M10.5 17.2H20" />),
  fog: svg(<path d="M5 15.5h14M7.5 19h9M7 12a4.5 4.5 0 0 1 8.7-1.5A3 3 0 0 1 17 16" />),
} as const;
