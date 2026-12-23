import { useEffect, useState } from "react";
import { readSky, type SkyNow } from "../../../api/_haven/skyShape.ts";

export { readSky, type SkyNow };

/**
 * The weather outside the house, browser side (api/_haven/sky.ts): read when the Haven is looked at and every ten
 * minutes while it stays on screen, and how the house shows it. Nothing read, nothing drawn: a clear sky, and no line.
 */

export const SKY_POLL_MS = 10 * 60_000;

/** How the house draws a sky: every share 0 to 1. */
export interface SkyLook {
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  storm: boolean;
  /** Snow on the roofs and the ground. */
  lying: number;
  /** Which way things blow, in the house's world (x east, z south), a unit a second. */
  drift: [number, number];
  /** How much of the sun still comes through. */
  sun: number;
}

export const CLEAR: SkyLook = { cloud: 0, rain: 0, snow: 0, fog: 0, storm: false, lying: 0, drift: [0, 0], sun: 1 };

export function lookOf(s: SkyNow | null): SkyLook {
  if (!s) return CLEAR;
  // The wind blows from its bearing, toward the other side. North is the top of the plan (-z).
  const a = s.windFrom === null ? 0 : (s.windFrom * Math.PI) / 180, v = s.windFrom === null ? 0 : Math.min(s.wind, 45) * 0.09;
  return {
    cloud: s.cloud,
    rain: s.rain,
    snow: s.snow,
    fog: s.fog,
    storm: s.storm,
    // Snow coming down settles even before anyone has measured it.
    lying: Math.max(s.lying ?? 0, s.snow * 0.35),
    drift: [-Math.sin(a) * v, Math.cos(a) * v],
    // High thin or broken cloud lets most of it by; a full cover leaves daylight without a sun.
    sun: 1 - 0.92 * Math.max(s.cloud ** 2.2, s.fog),
  };
}

/** The line under the house's name: "19°F and partly cloudy outside, wind 12 mph". */
export function skyLine(s: SkyNow): string {
  const words = s.words.charAt(0).toLowerCase() + s.words.slice(1).toLowerCase();
  return `${s.temp === null ? "" : `${s.temp}°F and `}${words} outside${s.wind >= 5 ? `, wind ${s.wind} mph` : ""}`;
}

export async function loadSky(f: typeof fetch = fetch): Promise<SkyNow | null> {
  try {
    const res = await f("/api/haven/sky", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) return null;
    return readSky(((await res.json()) as { sky?: unknown }).sky);
  } catch {
    return null;
  }
}

/** The sky now while `on` (signed in, the Haven on screen); the last one stays through a failed read. */
export function useSky(on: boolean): SkyNow | null {
  const [sky, setSky] = useState<SkyNow | null>(null);
  useEffect(() => {
    if (!on) return;
    let stop = false, last = 0;
    const read = () => {
      if (document.visibilityState !== "visible" || Date.now() - last < SKY_POLL_MS - 1000) return;
      last = Date.now();
      void loadSky().then((s) => {
        if (stop) return;
        if (s) setSky(s);
        // A failed read tries again at the next look, and an old sky isn't kept as if it were now.
        else setSky((was) => (was && Date.now() - was.at > 3 * 60 * 60_000 ? null : was));
      });
    };
    read();
    const timer = window.setInterval(read, 60_000);
    document.addEventListener("visibilitychange", read);
    return () => {
      stop = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", read);
    };
  }, [on]);
  return sky;
}
