/**
 * The Exchange is one page: the hall, and these under it (`@ceo/engine/web/RoomPart.tsx`). Each still answers its old
 * address, /exchange/<part>, which opens the page there.
 */
export const PARTS = ["world", "watchlist", "book"] as const;
export type ExchangePart = (typeof PARTS)[number];
