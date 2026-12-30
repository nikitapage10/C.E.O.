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
const HAND = 48;

export function PullLine({ pull, at, reach, W, H }: { pull: Pull; at: (hour: number) => { x: number; y: number }; reach: number; W: number; H: number }) {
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
  };

  const spots = pull.grips.map((g) => ({ g, ...at(g.t) }));
  const where = (g: Grip) => spots.find((s) => s.g.k === g.k) ?? spots.at(-1)!;
  return (
    <div className="hm-pull" ref={root} role="group" aria-label="Pull the line up for what gave, down for what took">
      {spots.map(({ g, x, y }, i) => {
        // Two close together share the room between them.
        const l = i ? Math.min(HAND, x - spots[i - 1]!.x) : HAND, r = i < spots.length - 1 ? Math.min(HAND, spots[i + 1]!.x - x) : HAND;
        return (
          <button
            key={g.k}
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
      {chosen && <Choice key={chosen.k} g={chosen} pull={pull} spot={where(chosen)} W={W} H={H} on={setOpen} />}
    </div>
  );
}

export const stands = (g: Pick<Grip, "mark">): string => (g.mark ? `${g.mark.u > 0 ? "Gave" : "Took"}${g.mark.w ? `, ${g.mark.w.toLowerCase()}` : ""}` : "");

const WIDE = 312;
/** What it was and a word for it, beside the place he pulled. */
function Choice({ g, pull, spot, W, H, on }: { g: Grip; pull: Pull; spot: { x: number; y: number }; W: number; H: number; on: (k: string | null) => void }) {
  const box = useRef<HTMLDivElement>(null), [tall, setTall] = useState(150);
  useEffect(() => setTall(box.current?.offsetHeight ?? 150), [g.mark?.u, pull.earlier.length]);
  const u = g.mark?.u ?? 0, w = Math.min(WIDE, W - 24);
  // Away from where the line went, so it never covers what he just did.
  const below = u >= 0 ? spot.y + 34 + tall <= H + 40 || spot.y - 34 - tall < 0 : spot.y - 34 - tall < 0;
  const others = g.n && !pull.earlier.includes(g) ? [] : pull.earlier;
  const now = pull.grips.find((x) => x.now) ?? (g.n ? null : g);
  const pickAs = (to: Grip) => {
    if (to.k === g.k) return;
    if (g.mark && !to.mark) pull.move(g, to);
    on(to.k);
  };
  return (
    <div ref={box} className="hm-pick" role="dialog" aria-label="How it was" style={{ width: w, left: Math.max(12, Math.min(W - w - 12, spot.x - w / 2)), top: below ? spot.y + 34 : spot.y - 34 - tall }}>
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
