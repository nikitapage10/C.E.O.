import { useSyncExternalStore } from "react";

/**
 * The phone's quick views (Nikita, 2026-12-23: "if I open it up on my phone, chances are I need quick access to it"):
 * which one is open. A quick view is a sheet over whatever page is on screen, not a page: it holds one job (the packages
 * that wait, the lights, a cut to review), loads no 3D, and has a way to the full page.
 *
 * It lives in the browser's history, so a swipe back shuts it, and not in the address, so nothing it shows is ever in a
 * link. Pure of React but for the hook.
 */

export const QUICK_IDS = ["packages", "lights", "review"] as const;
export type QuickId = (typeof QUICK_IDS)[number];

export const isQuick = (id: unknown): id is QuickId => (QUICK_IDS as readonly unknown[]).includes(id);

const KEY = "quick";
/** The view a history entry's state names, or none: the state is anyone's to write, so it is checked. */
export function quickIn(state: unknown): QuickId | null {
  const id = state && typeof state === "object" ? (state as Record<string, unknown>)[KEY] : null;
  return isQuick(id) ? id : null;
}

const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());
const now = () => (typeof window === "undefined" ? null : quickIn(window.history.state));

/** Opens a quick view; one already open is swapped, so one step back always shuts it. */
export function openQuick(id: QuickId) {
  const state = { ...(window.history.state as object | null), [KEY]: id };
  if (now()) window.history.replaceState(state, "");
  else window.history.pushState(state, "");
  tell();
}

/** Shuts it, as a swipe back does. */
export function closeQuick() {
  if (now()) window.history.back();
}

/** Every entry the page moves to has its own state, so a link tapped inside a view leaves it behind by itself. */
export const moved = tell;

function subscribe(f: () => void) {
  listeners.add(f);
  window.addEventListener("popstate", f);
  return () => {
    listeners.delete(f);
    window.removeEventListener("popstate", f);
  };
}

export const useQuick = (): QuickId | null => useSyncExternalStore(subscribe, now, () => null);
