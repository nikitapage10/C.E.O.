import { isPhone } from "@ceo/engine/web/phone.ts";

/**
 * Which Desk rooms stay mounted. Each page has the machine to itself (Nikita, 2026-12-23: "dedicate each page to having
 * their own processing speed"), in place of the old rule that mounted the Senate, the Haven and Relay behind every page
 * (#759, #934). Nothing is mounted, built or compiled for a room nobody has opened: only its code is fetched ahead
 * (Desk.tsx, `prefetchTabs`). Measured before the change, the hidden Senate and Haven held about 160 MB of graphics
 * memory, and building them out of sight froze the page on screen for seconds on a slow device.
 *
 * - On a phone, or a machine that reports little memory: only the page on screen.
 * - On a computer with room to spare: that page, and the last of Home, the Senate, the Haven and Relay to be left, so going
 *   back is instant. It is hidden and stopped: out of the layout its scene draws nothing (each scene's
 *   IntersectionObserver), and its keys stay quiet (`useRoomShown`, @ceo/engine/web/roomReady.ts).
 *
 * Any other room unmounts once it is left.
 */

/** The rooms that may stay mounted once left: the ones written to sit hidden, stopped and quiet. */
export const KEEPABLE = ["home", "today", "haven", "relay"] as const;

type Machine = { deviceMemory?: number };

/** Whether this device keeps the last room left: a computer (a phone never), with memory to spare. */
export function keepsLast(nav: Machine | undefined = typeof navigator === "undefined" ? undefined : (navigator as Machine)): boolean {
  if (nav?.deviceMemory !== undefined && nav.deviceMemory < 4) return false;
  // iPhones don't report their memory, so a phone is told by its width or its touch screen.
  return !isPhone() && !(typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches ?? false));
}

/** The rooms to keep mounted once `route` is on screen: it, then the last keepable room left (`keep` false: just it). */
export function keptAfter<T extends string>(kept: readonly T[], route: T, keep = true): T[] {
  const last = keep ? kept.find((r) => r !== route && (KEEPABLE as readonly string[]).includes(r)) : undefined;
  return last ? [route, last] : [route];
}

/** What `settleShown` needs of a page's element: the DOM's own `getAnimations` and dataset. */
type Shown = Pick<HTMLElement, "dataset"> & { getAnimations?: (opts?: GetAnimationsOptions) => Animation[] };

/**
 * A kept room coming back on screen shows as it was left (Nikita, 2026-11-06, #958). A hidden room is `display: none`,
 * and the browser starts every CSS animation under it again when it shows, so each entrance (the page's rise, its
 * stage's gold rule, an open sheet sliding in) used to replay on every visit. The first time a room is shown it is
 * marked `data-seen` and plays them; each time after, before the frame paints, its one-shot CSS animations are
 * finished. Looping ones (a breathing lamp, drifting motes) and script-made Web Animations carry on as they are.
 * Returns how many it finished.
 */
export function settleShown(el: Shown): number {
  if (el.dataset.seen === undefined) {
    el.dataset.seen = "";
    return 0;
  }
  let n = 0;
  for (const a of el.getAnimations?.({ subtree: true }) ?? []) {
    if (!("animationName" in a)) continue; // a CSSAnimation, not a script's own
    if (a.effect?.getComputedTiming().iterations === Infinity) continue;
    a.finish();
    n++;
  }
  return n;
}
