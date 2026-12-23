import type { RoomSection } from "@ceo/engine/web/sections.ts";

/**
 * The Exchange's views (`@ceo/engine/web/sections.ts`): the floor first, at /exchange, then the world's markets, your
 * watchlist and your own book at their own addresses.
 */
export type ExchangeView = "floor" | "world" | "watchlist" | "book";

export const SECTIONS: (RoomSection & { id: ExchangeView })[] = [
  { id: "floor", label: "Floor", path: "/exchange", hint: "The day's busiest prediction markets, on the floor" },
  { id: "world", label: "World", path: "/exchange/world", hint: "The markets on the news: wars, rates, elections" },
  { id: "watchlist", label: "Watchlist", path: "/exchange/watchlist", hint: "The markets you pinned" },
  { id: "book", label: "My book", path: "/exchange/book", hint: "Your open positions and latest trades, read-only" },
];
