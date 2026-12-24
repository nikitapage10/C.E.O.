import { useSyncExternalStore } from "react";

/** The wall needs this much width for its words to be read; a narrower window keeps the panels. */
const WIDE = 1080;
const subscribe = (f: () => void) => {
  window.addEventListener("resize", f);
  return () => window.removeEventListener("resize", f);
};
export const useWide = (): boolean => useSyncExternalStore(subscribe, () => window.innerWidth >= WIDE, () => true);

/** What the wall already shows, so no panel under it says it again. */
export const ON_WALL: ReadonlySet<string> = new Set(["todo", "day", "need", "goals", "meal", "mood"]);
