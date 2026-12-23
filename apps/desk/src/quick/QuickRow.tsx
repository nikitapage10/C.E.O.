import { useEffect, type ReactNode } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useQuickCounts } from "./counts.ts";
import { openQuick, useQuick, type QuickId } from "./quick.ts";
import { warmQuick } from "./QuickSheet.tsx";
import "./quick.css";

/**
 * The quick views as a row of tiles, on the phone's Home and at the top of its menu: what waits in each, and one tap to
 * it. A tile with something waiting is lit.
 */

const TILES: { id: QuickId; t: string; say: (n: number) => string; icon: ReactNode }[] = [
  { id: "packages", t: "Packages", say: (n) => (n ? `${n} waiting` : "None waiting"), icon: <path d="M4.5 8 12 4.2 19.5 8v8L12 19.8 4.5 16zM4.5 8 12 11.8 19.5 8M12 11.8v8M8.2 6.1l7.5 3.8" /> },
  { id: "lights", t: "Lights", say: (n) => (n ? `${n} on` : "All off"), icon: <path d="M9 17.5h6M10 20.2h4M8.8 14.6A5.8 5.8 0 1 1 15.2 14.6c-.7.6-.9 1.3-.9 2.9H9.7c0-1.6-.2-2.3-.9-2.9z" /> },
  { id: "review", t: "Cuts", say: (n) => (n ? `${n} to review` : "None to review"), icon: <path d="M8 3.8h8a1.6 1.6 0 0 1 1.6 1.6v13.2a1.6 1.6 0 0 1-1.6 1.6H8a1.6 1.6 0 0 1-1.6-1.6V5.4A1.6 1.6 0 0 1 8 3.8zM10.4 9l4.4 3-4.4 3z" /> },
];

export function QuickRow() {
  const signedIn = useDeskAuth((s) => s.auth.status) === "in";
  const n = useQuickCounts((s) => s.n);
  const open = useQuick();
  useEffect(() => {
    if (!signedIn) return useQuickCounts.getState().clear();
    if (open) return;
    // Fresh once a view shuts: what was done in it shows on its tile.
    const read = () => document.visibilityState === "visible" && useQuickCounts.getState().read();
    read();
    TILES.forEach((t) => warmQuick(t.id));
    document.addEventListener("visibilitychange", read);
    return () => {
      document.removeEventListener("visibilitychange", read);
      useQuickCounts.setState({ at: 0 });
    };
  }, [signedIn, open]);
  return (
    <div className="qk-row" role="group" aria-label="Quick views">
      {TILES.map((t) => {
        const c = signedIn ? n[t.id] : null;
        return (
          <button key={t.id} type="button" className="qk-tile" data-on={c ? "" : undefined} aria-haspopup="dialog" onClick={() => openQuick(t.id)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {t.icon}
            </svg>
            <span>{t.t}</span>
            {c !== null && <small>{t.say(c)}</small>}
          </button>
        );
      })}
    </div>
  );
}
