import type { DeskPage } from "./roomPages.ts";

/**
 * The phone's bottom bar (#1045, PhoneNav.tsx): the pages pinned round Skippy, the first three of the bar's
 * order (route.ts NAV_ORDER: Home, the Senate and the Haven), and the room on screen when it is
 * another one, which the last slot then shows in place of "Rooms".
 */
export const PINNED = ["home", "today", "haven"] as const satisfies readonly DeskPage[];

export function phoneShelf(route: DeskPage): { pinned: typeof PINNED; other: DeskPage | null } {
  return { pinned: PINNED, other: (PINNED as readonly DeskPage[]).includes(route) ? null : route };
}
