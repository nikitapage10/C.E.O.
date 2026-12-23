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
