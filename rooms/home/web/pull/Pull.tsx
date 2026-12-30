import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { wordsFor } from "../../../../api/_home/marks.ts";
import { titleOf } from "../thread.ts";
import { clockAp } from "../time.ts";
import { pulled, settled, TAP, type Grip } from "./pull.ts";
import type { Pull } from "./usePull.ts";
import "./pull.css";

/**
 * Taking hold of the line (#1394): each thing that has begun today, and now, can be pulled up when it gave him
 * something or down when it took something. A pull is a whole answer; the words after it are there if he wants one.
 * A tap, or the arrow keys, does the same without a pull.
 */

/** Less than this is a tap. */
const SLIP = 5;
const HAND = 48, CLOSE = 30;

export function PullLine({ pull, at, reach, W }: { pull: Pull; at: (hour: number) => { x: number; y: number }; reach: number; W: number }) {
  const [open, setOpen] = useState<string | null>(null), [held, setHeld] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null), hand = useRef<{ g: Grip; y: number; from: number; u: number; moved: boolean } | null>(null), tapped = useRef(false);
  // Now moves on by the minute, and the choice stays with it.
  const chosen = open === null ? null : (pull.grips.find((g) => g.k === open) ?? pull.earlier.find((g) => g.k === open) ?? (/^n\d+$/.test(open) ? pull.grips.find((g) => g.now) : null) ?? null);
  useEffect(() => {
    if (open === null) return;
    const away = (e: Event) => {
      if (e instanceof globalThis.KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest?.(".hm-pull")) setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", away);
    };
  }, [open]);

  const down = (g: Grip) => (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    hand.current = { g, y: e.clientY, from: g.mark?.u ?? 0, u: g.mark?.u ?? 0, moved: false };
    tapped.current = false;
  };
  const move = (e: PointerEvent) => {
    const x = hand.current;
    if (!x) return;
    const dy = e.clientY - x.y;
    if (!x.moved && Math.abs(dy) < SLIP) return;
    x.moved = true;
    x.u = pulled(x.from, dy, reach);
    setHeld(x.g.k);
    setOpen(null);
    pull.drag(x.g, x.u);
  };
  const up = () => {
    const x = hand.current;
    hand.current = null;
    setHeld(null);
    if (!x) return;
    tapped.current = !x.moved;
    if (!x.moved) return;
    const u = settled(x.u);
    pull.keep(x.g, u, Math.sign(u) === Math.sign(x.from) ? x.g.mark?.w : undefined);
    if (u) setOpen(x.g.k);
  };
  const cancel = () => {
    hand.current = null;
    setHeld(null);
    pull.drop();
  };
  const press = (g: Grip) => (e: KeyboardEvent) => {
    const d = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const u = g.mark?.u ?? 0, next = !u ? d * TAP : Math.sign(u) === d ? Math.max(-1, Math.min(1, u + d * 0.15)) : 0;
    pull.keep(g, next, Math.sign(next) === Math.sign(u) ? g.mark?.w : undefined);
    setOpen(next ? g.k : null);
    // A moment just marked gets a handle of its own: the keys stay on it.
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-k="${CSS.escape(g.k)}"]`)?.focus());
  };

  const all = pull.grips.map((g) => ({ g, ...at(g.t) }));
  // Too close to the next to be taken hold of by itself: it is offered in the choice instead.
  const tucked = all.filter((s, i) => !s.g.mark && !s.g.now && s.g.n && all[i + 1] && all[i + 1]!.x - s.x < CLOSE).map((s) => s.g);
  const spots = all.filter((s) => !tucked.includes(s.g)), others = [...pull.earlier, ...tucked];
  const where = (g: Grip) => spots.find((s) => s.g.k === g.k) ?? spots.at(-1)!;
  return (
    <div className="hm-pull" ref={root} role="group" aria-label="Pull the line up for what gave, down for what took">
      {spots.map(({ g, x, y }, i) => {
        // Two close together share the room between them.
        const l = i ? Math.min(HAND, x - spots[i - 1]!.x) : HAND, r = i < spots.length - 1 ? Math.min(HAND, spots[i + 1]!.x - x) : HAND;
        return (
          <button
            // Now stays the same handle as the minutes pass, also while he holds it.
            key={g.now ? "now" : g.k}
            data-k={g.k}
            type="button"
            role="slider"
            aria-orientation="vertical"
            aria-label={g.n ? titleOf(g.n, 40) : g.now ? "Right now" : clockAp(g.t)}
            aria-valuemin={-100}
            aria-valuemax={100}
            aria-valuenow={Math.round((g.mark?.u ?? 0) * 100)}
            aria-valuetext={g.mark ? stands(g) : "Level"}
            className={`hm-grip ${g.now ? "now" : ""} ${g.mark ? "set" : ""} ${held === g.k ? "held" : ""}`}
            style={{ left: x - l / 2, width: (l + r) / 2, top: y - HAND / 2, height: HAND }}
            onPointerDown={down(g)}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={cancel}
            onKeyDown={press(g)}
            onClick={(e) => {
              // A press of Enter has no pointer before it; the end of a pull is no tap.
              if (e.detail === 0 || tapped.current) setOpen(open === g.k ? null : g.k);
            }}
          >
            <i style={{ left: l / 2 }} />
          </button>
        );
      })}
      {chosen && <Choice key={chosen.k} g={chosen} pull={pull} others={others} spot={where(chosen)} W={W} on={setOpen} />}
    </div>
  );
}

export const stands = (g: Pick<Grip, "mark">): string => (g.mark ? `${g.mark.u > 0 ? "Gave" : "Took"}${g.mark.w ? `, ${g.mark.w.toLowerCase()}` : ""}` : "");

const WIDE = 312;
/** What it was and a word for it, under the place he pulled, so it never covers the line or the top of the page. */
function Choice({ g, pull, others: all, spot, W, on }: { g: Grip; pull: Pull; others: Grip[]; spot: { x: number; y: number }; W: number; on: (k: string | null) => void }) {
  const u = g.mark?.u ?? 0, w = Math.min(WIDE, W - 24);
  const others = g.n && !all.includes(g) ? [] : all;
  const now = pull.grips.find((x) => x.now) ?? (g.n ? null : g);
  const pickAs = (to: Grip) => {
    if (to.k === g.k) return;
    if (g.mark && !to.mark) pull.move(g, to);
    on(to.k);
  };
  return (
    <div className="hm-pick" role="dialog" aria-label="How it was" style={{ width: w, left: Math.max(12, Math.min(W - w - 12, spot.x - w / 2)), top: spot.y + 34 }}>
      {others.length ? (
        <div className="hm-what">
          {[...others, ...(now ? [now] : [])].map((x) => (
            <button key={x.k} type="button" aria-pressed={x.k === g.k} onClick={() => pickAs(x)}>
              <Private>{x.n ? titleOf(x.n, 22) : "Right now"}</Private>
            </button>
          ))}
        </div>
      ) : (
        <p>
          <Private>{g.n ? titleOf(g.n, 34) : g.now ? "Right now" : `At ${clockAp(g.t)}`}</Private>
        </p>
      )}
      <div className="hm-way2">
        <button type="button" aria-pressed={u > 0} onClick={() => u <= 0 && pull.keep(g, TAP)}>
          Gave
        </button>
        <button type="button" aria-pressed={u < 0} onClick={() => u >= 0 && pull.keep(g, -TAP)}>
          Took
        </button>
        {g.mark && (
          <button
            type="button"
            className="off"
            onClick={() => {
              pull.keep(g, 0);
              on(null);
            }}
          >
            Take off
          </button>
        )}
      </div>
      {u !== 0 && (
        <div className="hm-word" role="group" aria-label="A word for it, if you like">
          {wordsFor(u).map((x) => (
            <button
              key={x}
              type="button"
              aria-pressed={g.mark?.w === x}
              onClick={() => {
                pull.keep(g, u, g.mark?.w === x ? undefined : x, true);
                if (g.mark?.w !== x) window.setTimeout(() => on(null), 450);
              }}
            >
              {x}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
