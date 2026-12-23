/** Home's line icons, on a 24 grid. */
export const ICONS = {
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  cal: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  list: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  leaf: "M5 19C5 9 11 4 20 4c0 9-5 15-15 15zM5 19l8-8",
  goal: "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8a4 4 0 100 8 4 4 0 000-8z",
  meal: "M7 3v8M4 3v5a3 3 0 006 0V3M7 11v10M17 3c-3 2-3 8 0 10v8",
  trip: "M3 14l18-9-5 15-4-6-9 0zM12 14l4-4",
  doc: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  tune: "M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M6 15v4",
  flame: "M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z",
  check: "M5 12l5 5 9-10",
  go: "M5 12h14M13 6l6 6-6 6",
  drop: "M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11z",
  gym: "M3 9v6M6 7v10M18 7v10M21 9v6M6 12h12",
  moon: "M19 14a8 8 0 01-9-10 8 8 0 109 10z",
  book: "M12 6c-3-2-6-2-9-1v13c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v13",
  lap: "M5 5h14v10H5zM3 19h18",
  paw: "M12 12c-3 0-5 3-5 5s2 3 5 3 5-1 5-3-2-5-5-5zM6 9v1M10 5v2M14 5v2M18 9v1",
  phone: "M5 4h4l2 5-3 2a12 12 0 005 5l2-3 5 2v4c-9 1-16-6-15-15z",
  pill: "M8 4a5 5 0 017 7l-4 4a5 5 0 01-7-7zM8 11l4 4",
  walk: "M13 4v.1M10 21l2-6-2-3 1-5 4 4h3M12 15l3 6",
  pot: "M5 10h14v7a3 3 0 01-3 3H8a3 3 0 01-3-3zM3 10h18M9 6V4M14 6V4",
  spark: "M12 3v5M12 16v5M3 12h5M16 12h5M6 6l3 3M15 15l3 3M18 6l-3 3M9 15l-3 3",
  coin: "M12 4a8 8 0 100 16 8 8 0 000-16zM14 9c-3-2-5 1-2 3s1 5-2 3",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5",
  x: "M6 6l12 12M18 6L6 18",
  pin: "M9 3h6l-1 6 4 4H6l4-4zM12 13v8",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  find: "M11 4a7 7 0 100 14 7 7 0 000-14zM16.5 16.5L21 21",
  play: "M8 5l11 7-11 7z",
  flag: "M6 21V4h11l-2 4 2 4H6",
  star: "M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7 9.6 9z",
  bed: "M3 18v-7h18v7M3 15h18M6 11V7h12v4",
  car: "M4 16v-4l2-5h12l2 5v4zM4 12h16M7 16v2M17 16v2",
  swap: "M4 8h14M15 5l3 3-3 3M20 16H6M9 13l-3 3 3 3",
  grip: "M9 6v.1M15 6v.1M9 12v.1M15 12v.1M9 18v.1M15 18v.1",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14",
  rep: "M4 11a7 7 0 0112-4l3 3M19 5v5h-5M20 13a7 7 0 01-12 4l-3-3M5 19v-5h5",
  ext: "M8 5h11v11M19 5L6 18",
  wand: "M5 19L15 9M17 3v4M15 5h4M19 11v3M7 4v3",
  bag: "M5 8h14l1 12H4zM9 10V7a3 3 0 0 1 6 0v3",
  mail: "M3 6h18v13H3zM4 7.500l8 6 8-6",
  sun: "M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1M18 18l1 1M19 5l-1 1M6 18l-1 1",
} as const;
export type IconName = keyof typeof ICONS;
export const isIcon = (v: unknown): v is IconName => typeof v === "string" && Object.hasOwn(ICONS, v);

export function Icon({ n }: { n: IconName }) {
  return (
    <svg className="i" viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[n]} />
    </svg>
  );
}
