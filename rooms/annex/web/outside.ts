import { useEffect, useState } from "react";
import { readSky, type SkyNow } from "../../../api/_haven/skyShape.ts";
import type { Weather } from "./glasshouse.ts";

/**
 * The weather past the Glasshouse's glass (#1375): the same reading the Haven's windows show (`GET /api/haven/sky`, a
 * passkey session only), asked for when the Annex is looked at and every ten minutes while it is. Signed out, or with
 * nothing read, the house keeps its fair sky and says nothing about it.
 */
const EVERY = 10 * 60_000;
/** An old reading isn't shown as if it were now. */
const STALE = 3 * 60 * 60_000;

export const weatherOf = (s: SkyNow): Weather => ({ cloud: s.cloud, rain: s.rain, snow: s.snow, fog: s.fog, lying: Math.max(s.lying ?? 0, s.snow * 0.35) });

/** "19°F and light snow outside". */
export function outsideLine(s: SkyNow): string {
  return `${s.temp === null ? "" : `${Math.round(s.temp)}°F and `}${s.words.toLowerCase()} outside`;
}

export function useOutside(on: boolean): SkyNow | null {
  const [sky, setSky] = useState<SkyNow | null>(null);
  useEffect(() => {
    if (!on) return setSky(null);
    let stop = false;
    let last = 0;
    const read = async () => {
      if (document.visibilityState !== "visible" || Date.now() - last < EVERY - 1000) return;
      last = Date.now();
      let got: SkyNow | null = null;
      try {
        const res = await fetch("/api/haven/sky", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
        if (res.ok) got = readSky(((await res.json()) as { sky?: unknown }).sky);
      } catch {
        // No reading: the sky it has stays until it is too old to call now.
      }
      if (!stop) setSky((was) => got ?? (was && Date.now() - was.at < STALE ? was : null));
    };
    void read();
    const timer = window.setInterval(() => void read(), 60_000);
    const back = () => void read();
    document.addEventListener("visibilitychange", back);
    return () => {
      stop = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [on]);
  return sky;
}
