/**
 * The Green is one page: the stadium, and these under it (`@ceo/engine/web/RoomPart.tsx`). Each still answers its old
 * address, /green/<part>, which opens the page there.
 */
export const PARTS = ["lineup", "moves", "league", "booth"] as const;
export type GreenPart = (typeof PARTS)[number];
