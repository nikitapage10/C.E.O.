import type { CSSProperties } from "react";
import { BOOTHS, type Booth, type Poster } from "./petBooths.ts";
import type { PetStates } from "./petStage.ts";
import { nicheShot, others, stillUrl } from "./petStills.ts";

/**
 * The Pets page with no 3D behind it, for a machine its scene is too much for (an Intel Mac) or a browser that can't draw
 * one: pictures of the same room taken from the real stage, with the readings set over them. Each quarter of the wall
 * shows its machine as it is now. three.js is never loaded here.
 */

/** The letters' size over a niche, in hundredths of the wall's width, so a long word stays inside its quarter. */
export const fitOf = (big: string): number => +Math.min(6.4, 27 / Math.max(1, big.length)).toFixed(2);

export function PetsStill({ at, states, posters }: { at: Booth | null; states: PetStates; posters: Record<Booth, Poster> }) {
  const out = (b: Booth) => !states[b]?.online;
  if (at)
    return (
      <div className="pt-still" aria-hidden="true">
        <div className="pt-frame is-niche">
          <img src={stillUrl(nicheShot(at, states))} alt="" decoding="async" />
          {out(at) && <i className="pt-out" />}
        </div>
      </div>
    );
  const other = others(states), base = states.litter?.cat ? "wall-cat" : "wall";
  return (
    <div className="pt-still" aria-hidden="true">
      <div className="pt-frame is-wall">
        <img src={stillUrl(base)} alt="" decoding="async" />
        {BOOTHS.map((b, i) => {
          // A quarter of the frame, in the whole picture's own width: 360 to 2520 of 2880.
          const left = (360 + i * 540) / 28.8, right = 100 - (360 + (i + 1) * 540) / 28.8;
          return other[b.id] && !out(b.id) ? <img key={b.id} src={stillUrl(`${base}-other`)} alt="" decoding="async" style={{ clipPath: `inset(0 ${right}% 0 ${left}%)` }} /> : null;
        })}
        {BOOTHS.map((b, i) => out(b.id) && <i key={b.id} className="pt-out" style={{ left: `${i * 25 + 2.3}%` }} />)}
        {BOOTHS.map((b, i) => {
          const p = posters[b.id];
          return (
            <span key={b.id} className="pt-brass" style={{ left: `${i * 25}%`, "--fit": fitOf(p.big) } as CSSProperties}>
              <small>{[p.name, p.small].filter(Boolean).join("  ·  ")}</small>
              {p.big && <b>{p.big}</b>}
            </span>
          );
        })}
      </div>
    </div>
  );
}
