import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import type { Light } from "./lights.ts";
import type { PointProps } from "./Plinth.tsx";

/**
 * One light in the Lights panel. A tap switches it. A lamp that can dim is filled as far as it is bright, and a drag
 * along it dims it: the level follows the finger and is sent once, when it lifts. A drag up or down still scrolls the
 * page. Held down (or right-clicked), it opens its colors under it. While its own switch is on the way the dot breathes and a second tap waits; every other light stays free.
 */

/** Less than this is a tap (px). */
const SLOP = 8;
/** Held this long without moving, it opens its colors (ms). */
const HOLD = 450;
/** Where a drag of `dx` px along a lamp `width` px wide leaves it, 1 to 100: a lamp that is off starts from nothing. */
export const dimTo = (from: number, dx: number, width: number): number => Math.max(1, Math.min(100, Math.round(from + (dx / Math.max(1, width)) * 100)));

export interface LampProps {
  light: Light;
  /** "on", "off", "offline" and the like, for a screen reader. */
  word: string;
  tile: boolean;
  /** Its own switch is on the way. */
  sending: boolean;
  /** A scene is running: nothing is switched by hand. */
  disabled: boolean;
  onSet: (on: boolean) => void;
  onDim: (brightness: number) => void;
  /** Opens its colors and moods; absent for a light that has none. */
  onHold?: () => void;
  point: PointProps | null;
  children?: ReactNode;
}

export function Lamp({ light: l, word, tile, sending, disabled, onSet, onDim, onHold, point, children }: LampProps) {
  const [level, setLevel] = useState<number | null>(null);
  const drag = useRef<{ x: number; from: number; width: number; at: number | null } | null>(null);
  const dragged = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      timer.current = 0;
    },
    [],
  );
  const dims = l.look?.brightness === true && l.online;
  const on = l.online && l.on === true;
  const now = on ? (l.brightness ?? 100) : 0;
  const fill = level ?? now;

  const letGo = () => {
    window.clearTimeout(timer.current);
    timer.current = 0;
  };
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    dragged.current = false;
    if (e.button !== 0) return;
    if (onHold)
      timer.current = window.setTimeout(() => {
        // On a busy page a drag's first move can still be waiting its turn: it comes in before the next frame, and wins.
        const held = timer.current;
        requestAnimationFrame(() => {
          if (timer.current !== held) return;
          timer.current = 0;
          drag.current = null;
          dragged.current = true;
          onHold();
        });
      }, HOLD);
    if (!dims || sending) return;
    drag.current = { x: e.clientX, from: now, width: e.currentTarget.offsetWidth, at: null };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (d.at === null) {
      if (Math.abs(dx) < SLOP) return;
      letGo();
      e.currentTarget.setPointerCapture?.(e.pointerId);
    }
    d.at = dimTo(d.from, dx, d.width);
    setLevel(d.at);
  };
  const end = (send: boolean) => () => {
    letGo();
    const d = drag.current;
    drag.current = null;
    setLevel(null);
    if (!d || d.at === null) return;
    dragged.current = true;
    if (send && d.at !== d.from) onDim(d.at);
  };
  const { onPointerLeave: leave, ...rest } = point ?? {};
  return (
    <button
      type="button"
      className={`hv-lt${tile ? " is-tile" : ""}${dims ? " is-dim" : ""}`}
      {...rest}
      data-on={!l.online ? "offline" : l.on === null ? "unknown" : l.on || level !== null ? "on" : "off"}
      data-sending={sending ? "" : undefined}
      data-dimming={level !== null ? "" : undefined}
      style={l.rgb ? { ["--hv-lt-c" as string]: l.rgb } : undefined}
      aria-pressed={l.on === true}
      aria-busy={sending || undefined}
      disabled={disabled || !l.online}
      title={dims ? `Drag sideways to dim${onHold ? ", hold for colors" : ""}` : undefined}
      aria-label={`${l.name}, ${word}. Turn ${l.on === true ? "off" : "on"}.`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end(true)}
      onPointerCancel={end(false)}
      onPointerLeave={() => {
        letGo();
        leave?.();
      }}
      onContextMenu={(e) => {
        if (!onHold) return;
        // A phone sends this on a long press too, after or instead of the timer: once is enough.
        e.preventDefault();
        letGo();
        if (dragged.current) return;
        drag.current = null;
        dragged.current = (e.nativeEvent as globalThis.PointerEvent).pointerType === "touch";
        onHold();
      }}
      onKeyDown={(e: KeyboardEvent) => e.key !== "Tab" && (dragged.current = false)}
      onClick={() => {
        if (dragged.current) return void (dragged.current = false);
        if (!sending) onSet(l.on !== true);
      }}
    >
      {children}
      {dims && <b className="hv-lt-fill" aria-hidden="true" style={{ transform: `scaleX(${fill / 100})` }} />}
      <i aria-hidden="true" />
      <span>{l.name}</span>
      {level !== null && <em>{level}%</em>}
    </button>
  );
}
