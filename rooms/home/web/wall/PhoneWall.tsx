import { useEffect, useRef, type ReactNode } from "react";
import { useOutside } from "@ceo/engine/web/home/outside.ts";
import { useHome } from "../data.ts";
import { Icon } from "../icons.tsx";
import { DAYS_LONG, longDate, weekday } from "../time.ts";
import { pick } from "../ui.ts";
import { PHONE_WALL, phoneLamp } from "./place.ts";
import { FEEL, moodAt, pic, useFeel } from "./Wall.tsx";
import { wearOf } from "./wallDay.ts";
import { startLight, type Light } from "./wallLight.ts";
import "./phoneWall.css";

/**
 * The wall on a phone (#1360): the same stone, in three pieces of one picture (rooms/home/art, scene `phone`). The
 * window with the real sky, the lamps on its sill asking how he is, then one long alcove that grows with his day
 * (`children`), and at its foot four small ones for what he reaches for most (`foot`).
 */
export function PhoneWall({ children, foot }: { children: ReactNode; foot: ReactNode }) {
  const h = useHome();
  const { alt, look, sky } = useOutside();
  const mood = moodAt(alt), { mood: now, feel } = useFeel();
  const air = useRef<HTMLCanvasElement>(null), lines = useRef<HTMLCanvasElement>(null), light = useRef<Light | null>(null);
  useEffect(() => {
    const l = (light.current = startLight(air.current!, lines.current!, PHONE_WALL));
    return () => l.stop();
  }, []);
  useEffect(() => light.current?.sky(), [look, sky, mood]);
  const wear = sky ? wearOf(sky) : "";
  return (
    <div className="hm-pw" data-mood={mood}>
      <div className="hm-ptop">
        <img key={mood} src={pic(`phone-top-${mood}`)} alt="" draggable={false} />
        <canvas ref={air} className="hm-pair" aria-hidden="true" />
        <canvas ref={lines} aria-hidden="true" />
        <header>
          <div>
            <h1>{DAYS_LONG[weekday(h.today)]}</h1>
            <p>{longDate(h.today)}</p>
          </div>
          <button type="button" aria-label="Quick add" onClick={() => pick({ quick: true })}>
            <Icon n="plus" />
          </button>
          <button type="button" aria-label="Edit Home" onClick={() => pick({ edit: true })}>
            <Icon n="tune" />
          </button>
        </header>
        {sky && (
          <p className="hm-psky">
            {sky.temp != null && <b>{`${Math.round(sky.temp)}\u00b0`}</b>}
            <span>{`${sky.words}${wear ? `, ${wear}` : ""}`}</span>
          </p>
        )}
        <p className="hm-pfeel">{now === undefined ? "How are you?" : FEEL[now]}</p>
        {([0, 1, 2, 3, 4] as const).map((i) => (
          <button
            key={i}
            type="button"
            className={`hm-plamp ${now === undefined ? "" : now === i ? "sel" : "dim"}`}
            style={phoneLamp(i)}
            aria-label={FEEL[i]}
            aria-pressed={now === i}
            onClick={() => {
              feel(i);
              light.current?.rush("mood");
            }}
          >
            <span />
          </button>
        ))}
      </div>
      <div className="hm-pmid">
        <img key={mood} src={pic(`phone-mid-${mood}`)} alt="" draggable={false} />
        {children}
      </div>
      <div className="hm-pfoot">
        <img key={mood} src={pic(`phone-foot-${mood}`)} alt="" draggable={false} />
        {foot}
      </div>
    </div>
  );
}
