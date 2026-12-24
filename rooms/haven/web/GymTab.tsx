import { useEffect, useRef, useState } from "react";
import "./gym.css";

/**
 * The Gym (#1379): Monkey Bars, inside the Haven like the closet and the plants, with the Desk's bar above it and the
 * room bar below (Nikita, 2026-12-24: "it should be kind of like the closet, like an app underneath"). It stays the
 * page it is at /train (apps/world/public/train/), shown here in a frame: a guest's link and the Home Screen icon open
 * that page alone, and its stylesheet never meets the Desk's. On a phone a workout takes the whole screen until it ends.
 */
export function GymTab() {
  const frame = useRef<HTMLIFrameElement>(null);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const heard = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const say = (e.data as { bars?: unknown } | null)?.bars;
      if (say === "live" || say === "idle") setLive(say === "live");
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, []);
  return (
    <div className="gym-room" data-live={live ? "" : undefined}>
      <iframe ref={frame} className="gym-frame" src="/train" title="Monkey Bars" allow="autoplay; fullscreen; screen-wake-lock; web-share; clipboard-write; microphone" />
    </div>
  );
}
