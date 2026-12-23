import { useEffect, useMemo } from "react";
import "./moment.css";

/**
 * A little moment over Skippy's answer (Nikita, 2026-12-23: "if I'm like, oh, it's Holly's birthday, he can have
 * like a little birthday cake or a congratulation thing pop up"): a cake with its candles lit, a burst of confetti,
 * two glasses meeting. A few seconds, over the page, never in the way of a tap, then gone.
 *
 * No Desk imports, so the Listen page and the Desk chat show the same one. `still` (the light version, or a reader
 * who asked for less motion) shows the picture without the movement.
 */
export const MOMENTS = ["birthday", "congrats", "cheers"] as const;
export type MomentKind = (typeof MOMENTS)[number];
export const isMoment = (v: unknown): v is MomentKind => (MOMENTS as readonly unknown[]).includes(v);
/** How long one stays up. */
export const MOMENT_MS = 3_400;

/** Until Skippy names the moment himself: the plain cases, read from what he said. */
export function momentIn(said: string): MomentKind | null {
  if (/\bhappy (?:\w+ )?birthday\b/i.test(said)) return "birthday";
  if (/\bcongrat(?:s|ulations)\b/i.test(said)) return "congrats";
  if (/\bcheers\b[!.]|\ba toast\b/i.test(said)) return "cheers";
  return null;
}

const COLOURS = ["#ffcf7a", "#f1ece2", "#7ad7c5", "#ff9d7a", "#9db8ff"];

export function Moment({ kind, still = false, onDone }: { kind: MomentKind; still?: boolean; onDone?: () => void }) {
  useEffect(() => {
    const t = setTimeout(() => onDone?.(), MOMENT_MS);
    return () => clearTimeout(t);
  }, [kind, onDone]);
  // The same scatter for one showing: where each piece flies, how far it turns, when it leaves.
  const bits = useMemo(
    () =>
      Array.from({ length: kind === "cheers" ? 10 : 28 }, (_, i) => {
        const r = (n: number) => Math.abs(Math.sin((i + 1) * 12.9898 * (n + 1)) * 43758.5453) % 1;
        return { x: (r(1) - 0.5) * 2, y: 0.35 + r(2) * 0.65, turn: (r(3) - 0.5) * 720, wait: r(4) * 0.25, colour: COLOURS[i % COLOURS.length]!, wide: r(5) > 0.5 };
      }),
    [kind],
  );
  return (
    <div className="mo" data-kind={kind} data-still={still || undefined} aria-hidden="true">
      <div className="mo__bits">
        {bits.map((b, i) => (
          <i key={i} data-wide={b.wide || undefined} style={{ "--x": b.x, "--y": b.y, "--turn": `${b.turn}deg`, "--wait": `${b.wait}s`, background: b.colour } as React.CSSProperties} />
        ))}
      </div>
      {kind === "birthday" && (
        <svg className="mo__pic" viewBox="0 0 120 120">
          {[38, 60, 82].map((x, i) => (
            <g key={x}>
              <path className="mo__flame" style={{ animationDelay: `${i * 0.13}s` }} d={`M${x} 22c5 6 5 11 0 14c-5-3-5-8 0-14z`} fill="#ffcf7a" />
              <rect x={x - 2} y="36" width="4" height="18" rx="2" fill="#f1ece2" />
            </g>
          ))}
          <rect x="22" y="54" width="76" height="22" rx="6" fill="#ffcf7a" />
          <path d="M22 62c8 8 14 8 19 0c5 8 14 8 19 0c5 8 14 8 19 0c5 8 12 8 19 0" fill="none" stroke="#15120b" strokeWidth="3" strokeLinecap="round" opacity=".55" />
          <rect x="14" y="76" width="92" height="26" rx="7" fill="#e8b85c" />
          <rect x="8" y="102" width="104" height="6" rx="3" fill="#f1ece2" opacity=".8" />
        </svg>
      )}
      {kind === "cheers" && (
        <svg className="mo__pic" viewBox="0 0 120 120">
          <g className="mo__glass mo__glass--l">
            <path d="M30 30h26l-3 30a10 10 0 0 1-20 0z" fill="#ffcf7a" opacity=".9" />
            <path d="M43 70v24M32 96h22" stroke="#f1ece2" strokeWidth="4" strokeLinecap="round" />
          </g>
          <g className="mo__glass mo__glass--r">
            <path d="M64 30h26l-3 30a10 10 0 0 1-20 0z" fill="#ffcf7a" opacity=".9" />
            <path d="M77 70v24M66 96h22" stroke="#f1ece2" strokeWidth="4" strokeLinecap="round" />
          </g>
        </svg>
      )}
    </div>
  );
}
