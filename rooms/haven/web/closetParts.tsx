import type { CSSProperties, RefObject } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import type { Gap, Season } from "./closet.ts";

/** Words and small controls the phone closet and the desktop shop share (#1348). */

export const SEASON_NAME: Record<Season, string> = {
  spring: "Spring",
  summer: "Summer",
  fall: "Fall",
  winter: "Winter",
};
export const WARMTH = ["", "Very light", "Light", "Mid", "Warm", "Heavy"];
export const FORMAL = ["", "Lounge", "Casual", "Smart", "Dressy", "Formal"];
export const GAP_KIND: Record<Gap["kind"], string> = {
  need: "Missing",
  idea: "Worth adding",
  tidy: "Look again",
};
export const calm = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
export function Pips({
  label,
  value,
  words,
  onChange,
}: {
  label: string;
  value: number;
  words: string[];
  onChange: (n: number) => void;
}) {
  return (
    <div className="cl-row">
      <span>{label}</span>
      <span className="cl-pips" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={words[n]}
            className={n <= value ? "is-on" : ""}
            onClick={() => onChange(n)}
          />
        ))}
      </span>
      <em>{words[value]}</em>
    </div>
  );
}

export const Chips = <T extends string>({
  all,
  names,
  on,
  onPick,
  label,
}: {
  all: readonly T[];
  names: Record<T, string>;
  on: (t: T) => boolean;
  onPick: (t: T) => void;
  label: string;
}) => (
  <div className="cl-chips" role="group" aria-label={label}>
    {all.map((t) => (
      <button
        key={t}
        type="button"
        aria-pressed={on(t)}
        onClick={() => onPick(t)}
      >
        {names[t]}
      </button>
    ))}
  </div>
);

/** A name set letter by letter, each time it changes. */
export function Title({
  id,
  text,
  hide = true,
}: {
  id: string;
  text: string;
  hide?: boolean;
}) {
  let n = 0;
  const letters = (
    <span className="cl-letters" key={id} aria-hidden="true">
      {text.split(" ").map((w, i) => (
        <span className="cl-word" key={i}>
          {[...w].map((c, k) => (
            <i key={k} style={{ "--n": n++ } as CSSProperties}>
              {c}
            </i>
          ))}{" "}
        </span>
      ))}
    </span>
  );
  return (
    <h3 className="cl-name" aria-live="polite">
      <span className="cl-sr">{hide ? <Private>{text}</Private> : text}</span>
      {hide ? <Private>{letters}</Private> : letters}
    </h3>
  );
}

/** The rail in small: a thread of colour for every piece, dragged to run the real one. */
export function Index({
  colors,
  at,
  onPick,
  mark,
}: {
  colors: string[];
  at: number;
  onPick: (i: number) => void;
  mark: RefObject<HTMLSpanElement | null>;
}) {
  if (colors.length < 2) return null;
  return (
    <div className="cl-index" style={{ maxWidth: colors.length * 34 }}>
      <span className="cl-ticks" aria-hidden="true">
        {colors.map((c, i) => (
          <i
            key={i}
            className={i === at ? "is-on" : undefined}
            style={{ background: c }}
          />
        ))}
      </span>
      <span className="cl-bead" ref={mark} aria-hidden="true" />
      <input
        type="range"
        min={0}
        max={colors.length - 1}
        step={1}
        value={at}
        aria-label="Along the rail"
        onChange={(e) => onPick(Number(e.target.value))}
      />
    </div>
  );
}

/** The rail's speed and place, told to the words over it: the name leans with a flick and the bead runs along the index. */
export function showRun(
  el: HTMLElement,
  bead: HTMLElement | null,
  speed: number,
  at: number,
) {
  const v = Math.max(-1, Math.min(1, speed / 12));
  const was = Number(el.dataset.v ?? 0);
  if (Math.abs(v - was) > 0.015 || (v !== was && Math.abs(v) < 0.01)) {
    el.dataset.v = String(v);
    el.style.setProperty("--run", v.toFixed(3));
  }
  if (bead)
    bead.style.left = `calc(2px + (100% - 4px) * ${Math.max(0, Math.min(1, at)).toFixed(4)})`;
}
