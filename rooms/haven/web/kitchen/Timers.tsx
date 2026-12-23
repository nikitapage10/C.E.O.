import { addMinute, bringBack, clockWords, stopTimer, useTimers } from "./timers.ts";

/** Whatever is on the clock, as bars: the time left, what it's for, a minute more, stop. */
export function Timers() {
  const timers = useTimers();
  return (
    <div className="ckb">
      {timers.map((t) => (
        // A ringing one goes quiet with a tap anywhere on its bar: he may have a wet hand and a pan in the other.
        <div key={t.id} className={`tm${t.rung ? " done" : ""}${t.off ? " off" : ""}`} role={t.rung ? "alert" : undefined} onClick={t.rung ? () => stopTimer(t.id) : undefined}>
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, (t.end - Date.now()) / t.len))})` }} />
          <b>{clockWords(t.end - Date.now())}</b>
          <span>{t.off ? `${t.what} stopped` : t.rung ? `${t.what} is ready` : t.what}</span>
          {t.off ? (
            <button type="button" onClick={() => bringBack(t.id)}>
              Keep it going
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  addMinute(t.id);
                }}
              >
                +1 min
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  stopTimer(t.id);
                }}
              >
                {t.rung ? "OK" : "Stop"}
              </button>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
