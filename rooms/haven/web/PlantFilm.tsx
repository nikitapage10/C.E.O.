import { useEffect, useState } from "react";
import { PLANTS, type PlantId } from "../../../api/_haven/plantShape.ts";
import { SIGN_WORDS, type Film } from "../../../api/_haven/plantFilm.ts";

/**
 * The growth film (#1352): one still a day from the plants' camera (api/_haven/plantCam.ts), played or dragged through,
 * with what was seen on the day shown. It is only on the page once there is a picture.
 */

const FRAME_MS = 140;
const src = (day: string) => `/api/haven?view=plant-day&day=${day}`;
const dayWord = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

export function PlantFilm({ film }: { film: Film }) {
  const last = film.length - 1;
  const [at, setAt] = useState(last);
  const [playing, setPlaying] = useState(false);
  const day = film[Math.min(at, last)]!;

  // The next picture is fetched before it is shown, so the film never blinks and a slow line only slows it.
  useEffect(() => {
    if (!playing) return;
    if (at >= last) return setPlaying(false);
    let gone = false;
    const next = new Image(), wait = new Promise((r) => setTimeout(r, FRAME_MS));
    next.src = src(film[at + 1]!.day);
    void Promise.all([next.decode().catch(() => undefined), wait]).then(() => !gone && setAt(at + 1));
    return () => {
      gone = true;
    };
  }, [playing, at, last, film]);

  const seen = Object.entries(day.seen).map(([id, s]) => `${PLANTS[id as PlantId].name}: ${SIGN_WORDS[s.sign]}`);
  return (
    <section className="pl-grp pl-film">
      <div className="pl-gh">
        <h3>Day by day</h3>
        <small>{dayWord(day.day)}</small>
      </div>
      <img src={src(day.day)} alt={`The cabinet on ${dayWord(day.day)}`} />
      <p>{seen.length ? `${seen.join(". ")}.` : "Nothing new to see."}</p>
      {last > 0 && (
        <div className="pl-reel">
          <button
            type="button"
            className="pl-act"
            onClick={() => {
              if (!playing && at >= last) setAt(0);
              setPlaying(!playing);
            }}
          >
            {playing ? "Pause" : "Play"}
          </button>
          <input
            type="range"
            aria-label="Day"
            aria-valuetext={dayWord(day.day)}
            min={0}
            max={last}
            value={at}
            onChange={(e) => {
              setPlaying(false);
              setAt(Number(e.target.value));
            }}
          />
        </div>
      )}
    </section>
  );
}
