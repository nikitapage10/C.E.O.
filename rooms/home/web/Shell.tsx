import { useEffect, useRef, useState } from "react";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useRoomReady, useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useTodoSync } from "@ceo/desk/todos/TodoBits.tsx";
import type { PageProps } from "@ceo/desk/roomPages.ts";
import { useCalendarSync } from "./calendar.ts";
import { addLine, HomeContext, useHome, useHomeData } from "./data.ts";
import { useHomeItems, useHomeSync } from "./homeStore.ts";
import { Icon } from "./icons.tsx";
import { useListsSync } from "./lists.ts";
import { AREAS, AREA_IDS, colorOf, type Area } from "./model.ts";
import { css } from "./parts.tsx";
import { hush, pick, useSaid, useUi, type PageId } from "./ui.ts";
import "./home.css";
import "./phone.css";

/** What every page of Home stands in: quick add, and the line that says what was done. Its pages are in the Desk's own bar. */

export function Shell({ page, desk, children }: { page: PageId; desk: PageProps; children: React.ReactNode }) {
  useTodoSync();
  useHomeSync();
  useCalendarSync();
  useListsSync();
  const h = useHomeData(desk);
  const status = useHomeItems((s) => s.status), unsaved = useHomeItems((s) => s.unsaved);
  const auth = useDeskAuth((s) => s.auth.status);
  const phone = useIsPhone();
  const adding = useUi((s) => s.quick);
  useRoomReady(status !== "idle");
  const shown = useRoomShown();
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        pick({ quick: true });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown]);

  const out = status === "signed-out" && auth !== "checking";
  return (
    <HomeContext.Provider value={h}>
      <div className="hm" data-page={page} data-phone={phone || undefined}>
        <div className="net" aria-hidden="true" />
        <div className="body">
          {out ? (
            <div className="pg">
              <section className="c hm-gl s12 out">
                <h1>Home is private.</h1>
                <p className="mu">Sign in with your passkey to see your day.</p>
                <DeskSignIn />
              </section>
            </div>
          ) : (
            <>
              {status === "failed" && (
                <p className="warn">
                  Home didn’t load its private list.
                  <button type="button" className="go" onClick={() => void useHomeItems.getState().refresh()}>
                    Try again
                  </button>
                </p>
              )}
              {children}
            </>
          )}
        </div>
        {phone && !out && page === "calendar" && (
          <button type="button" className="qaf" aria-label="Quick add" onClick={() => pick({ quick: true })}>
            <Icon n="plus" />
          </button>
        )}
        {adding && <QuickAdd onClose={() => pick({ quick: false })} />}
        <Said unsaved={unsaved} />
      </div>
    </HomeContext.Provider>
  );
}

function QuickAdd({ onClose }: { onClose: () => void }) {
  const [v, set] = useState(""), [a, setA] = useState<Area | null>(null);
  const box = useRef<HTMLDialogElement>(null);
  const data = useHome();
  useEffect(() => box.current?.showModal(), []);
  return (
    <dialog ref={box} className="dlg" aria-label="Quick add" onClose={onClose} onClick={(e) => e.target === e.currentTarget && box.current?.close()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (v.trim()) addLine(data, v, { events: true, ...(a && { p: { a } }) });
          box.current?.close();
        }}
      >
        <h2>Quick add</h2>
        <div className="add">
          <input autoFocus value={v} maxLength={200} placeholder="Call the vet tomorrow, or Lunch Friday 1pm" aria-label="What to add" onChange={(e) => set(e.target.value)} />
        </div>
        <div className="ac">
          {AREA_IDS.map((k) => (
            <button key={k} type="button" className={a === k ? "on" : ""} aria-pressed={a === k} style={css({ "--c": colorOf(k) })} onClick={() => setA(a === k ? null : k)}>
              {AREAS[k].n}
            </button>
          ))}
        </div>
        <div className="end">
          <button type="button" className="bt q" onClick={() => box.current?.close()}>
            Cancel
          </button>
          <button type="submit" className="bt">
            Add it
          </button>
        </div>
      </form>
    </dialog>
  );
}
function Said({ unsaved }: { unsaved: boolean }) {
  const said = useSaid((s) => s.said);
  return (
    <div className={`toast ${said ? "on" : ""} ${said?.undo ? "u" : ""}`} role="status">
      {said && (
        <>
          {said.text}
          {said.undo && (
            <button
              type="button"
              onClick={() => {
                said.undo!();
                hush();
              }}
            >
              {said.word ?? "Undo"}
            </button>
          )}
          {unsaved && <span className="wv-sr">Saving</span>}
        </>
      )}
    </div>
  );
}
