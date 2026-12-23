import { addMinute, clockWords, stopTimer, useTimers } from "./timers.ts";

/** Whatever is on the clock, as bars: the time left, what it's for, a minute more, stop. */
export function Timers() {
  const timers = useTimers();
  return (
    <div className="ckb">
      {timers.map((t) => (
        <div key={t.id} className={`tm${t.rung ? " done" : ""}`} role={t.rung ? "alert" : undefined}>
          <i style={{ transform: `scaleX(${Math.max(0, Math.min(1, (t.end - Date.now()) / t.len))})` }} />
          <b>{clockWords(t.end - Date.now())}</b>
          <span>{t.rung ? `${t.what} is ready` : t.what}</span>
          <button type="button" onClick={() => addMinute(t.id)}>
            +1 min
          </button>
          <button type="button" onClick={() => stopTimer(t.id)}>
            {t.rung ? "OK" : "Stop"}
          </button>
        </div>
      ))}
    </div>
  );
}
