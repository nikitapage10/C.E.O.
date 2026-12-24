import type { Cat } from "./places.ts";

/** One small drawing for each kind of thing, the same on the map, in the lists and in the key (Nikita, 2026-12-24: "more visual cues"). On a 16-unit square. */
const D: Record<Cat | "home" | "trip" | "moment", string> = {
  food: "M5 2v4.5M3.3 2v3a1.7 1.7 0 0 0 3.4 0V2M5 6.7V14M11.3 14V2c-1.7 1-2.3 3-2.3 5.6h2.3",
  shop: "M3 5.5h10l-.8 8.5H3.8zM5.6 5.5V4.4a2.4 2.4 0 0 1 4.8 0v1.1",
  health: "M8 3v10M3 8h10",
  pet: "M8 8.2c-1.9 0-3.4 1.8-3.4 3.3 0 1.3 1.2 1.9 3.4 1.9s3.4-.6 3.4-1.9c0-1.5-1.5-3.3-3.4-3.3M3.2 7v.1M6.2 3.9V4M9.8 3.9V4M12.8 7v.1",
  sport: "M2 8h2M12 8h2M4 5v6M12 5v6M6 8h4M6 4v8M10 4v8",
  fun: "M6 12.2V3.6l6.4-1.4v8.4M6 12.2a1.9 1.9 0 1 1-1.9-1.9A1.9 1.9 0 0 1 6 12.2M12.4 10.6a1.9 1.9 0 1 1-1.9-1.9 1.9 1.9 0 0 1 1.9 1.9",
  people: "M8 3a2.4 2.4 0 1 0 0 4.8A2.4 2.4 0 0 0 8 3M3.4 13.6c.4-2.6 2.2-4 4.6-4s4.2 1.4 4.6 4",
  travel: "M2 9.4 14 4l-3 9.6-2.8-3.4zM8.2 10.2 14 4",
  work: "M2.6 5.4h10.8v7.4H2.6zM6 5.4V3.8h4v1.6M2.6 8.6h10.8",
  other: "M8 14s4.4-4 4.4-7.4a4.4 4.4 0 0 0-8.8 0C3.6 10 8 14 8 14M8 6.6v.1",
  home: "M2.6 7.6 8 3l5.4 4.6M4.2 6.6V13h7.6V6.6",
  trip: "M2.4 12.4C3.8 7 8 4.4 13.4 4.6M13.4 4.6 10.8 2.8M13.4 4.6l-2.2 2.2",
  moment: "M8 2.2 9.5 6.5 13.8 8 9.5 9.5 8 13.8 6.5 9.5 2.2 8l4.3-1.5z",
};
export type Mark = keyof typeof D;
/** As text, for the names the engine puts on the map. */
export const markOf = (m: Mark): string => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${D[m]}"/></svg>`;
export const MarkIcon = ({ m }: { m: Mark }) => <svg className="fr-mark" viewBox="0 0 16 16" aria-hidden="true"><path d={D[m]} /></svg>;
