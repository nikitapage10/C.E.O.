import { useEffect, useState } from "react";

/**
 * The house view's own buttons, on one line with the room bar in the bottom left corner: closer, further, and back to
 * the standard view. The how-to line shows on the first few visits only and goes at the first turn of the house. While
 * exploring on a phone the way back to the controls stands here instead of the zoom (fingers pinch), and a light being
 * placed says where to tap.
 */
const KEEP = "ceo.haven.hint";
const TIMES = 3, SHOWN_MS = 9_000;

function useHint(away: boolean, covered: boolean): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let seen = TIMES;
    try {
      seen = Number(window.localStorage.getItem(KEEP)) || 0;
      if (seen < TIMES) window.localStorage.setItem(KEEP, String(seen + 1));
    } catch {
      /* a private window: no hint rather than one every time */
    }
    if (seen >= TIMES) return;
    setOn(true);
    const t = window.setTimeout(() => setOn(false), SHOWN_MS);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (away || covered) setOn(false);
  }, [away, covered]);
  return on;
}

export function ViewBar({ away, exploring, ask, covered, onZoom, onReset, onBack }: { away: boolean; exploring: boolean; ask: string | null; covered: boolean; onZoom: (by: number) => void; onReset: () => void; onBack: () => void }) {
  const hint = useHint(away, covered);
  return (
    <>
      <div className="hv-view" role="group" aria-label="The view">
        {exploring ? (
          <button type="button" className="hv-reset hv-back2" onClick={onBack}>
            Back to the controls
          </button>
        ) : (
          <>
            <button type="button" className="hv-zoom" aria-label="Zoom out" title="Zoom out" onClick={() => onZoom(1 / 1.3)}>
              <i aria-hidden="true" />
            </button>
            <button type="button" className="hv-zoom is-in" aria-label="Zoom in" title="Zoom in" onClick={() => onZoom(1.3)}>
              <i aria-hidden="true" />
            </button>
          </>
        )}
        <button type="button" className="hv-reset" disabled={!away} onClick={onReset}>
          Reset view
        </button>
      </div>
      {(ask || hint) && (
        <p className={`hv-hint${ask ? " is-ask" : ""}`} role={ask ? "status" : undefined}>
          {ask ?? (exploring ? "Drag to turn, pinch to zoom, tap a room to go in" : "Drag to turn, scroll to zoom, tap a room to go in")}
        </p>
      )}
    </>
  );
}
