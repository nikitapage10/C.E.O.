import type { DeskPage } from "./roomPages.ts";

/**
 * The phone's bottom bar (#1045, PhoneNav.tsx): the pages pinned round Skippy (Home, the Haven, and Frontier beside
 * it: Nikita, 2026-12-23), and the room on screen when it is another one, which the slot after Home then
 * shows in place of "Rooms". Every other room, the Senate among them, is one tap away in Rooms.
 */
export const PINNED = ["home", "haven", "frontier"] as const satisfies readonly DeskPage[];

export function phoneShelf(route: DeskPage): { pinned: typeof PINNED; other: DeskPage | null } {
  return { pinned: PINNED, other: (PINNED as readonly DeskPage[]).includes(route) ? null : route };
}
