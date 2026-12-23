import { useEffect, useState } from "react";

/** The screen wake lock while mounted; true while it's held. Quiet where the browser lacks it or refuses. */
export function useWakeLock(): boolean {
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const ask = async () => {
      if (gone || !("wakeLock" in navigator) || document.visibilityState !== "visible" || (lock && !lock.released)) return;
      try {
        const got = await navigator.wakeLock.request("screen");
        if (gone) {
          void got.release().catch(() => undefined);
          return;
        }
        lock = got;
        setAwake(true);
        got.addEventListener("release", () => setAwake(false));
      } catch {
        setAwake(false);
      }
    };
    void ask();
    // The browser lets go of the lock when the tab is hidden; take it again when the cook comes back.
    const back = () => void ask();
    document.addEventListener("visibilitychange", back);
    // A phone that said no (a page just opened, low power) often says yes to the next touch.
    window.addEventListener("pointerdown", back);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pointerdown", back);
      if (lock && !lock.released) void lock.release().catch(() => undefined);
    };
  }, []);
  return awake;
}
