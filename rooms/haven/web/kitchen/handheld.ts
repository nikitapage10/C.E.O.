import { useSyncExternalStore } from "react";

/** A phone, upright or propped on its side by the stove. (The Desk's own phone layout only knows it by its width.) */
const QUERY = "(max-width: 760px), (max-height: 500px) and (pointer: coarse)";
const query = () => (typeof window === "undefined" || !window.matchMedia ? null : window.matchMedia(QUERY));

export function useHandheld(): boolean {
  return useSyncExternalStore(
    (tell) => {
      const q = query();
      q?.addEventListener("change", tell);
      return () => q?.removeEventListener("change", tell);
    },
    () => query()?.matches ?? false,
    () => false,
  );
}
