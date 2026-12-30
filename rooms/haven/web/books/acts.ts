import { PI, clamp, cos, ease, sin } from "./felt.ts";
import type { Act } from "./scene.ts";

/** Angles from hanging straight down, out to its own side; the elbow bends on from there. */
export interface Pose { a: number; b: number; ea: number; eb: number; head: number; lean: number; prop: number; la: number; lb: number; cape: number; up: number }
export const REST: Pose = { a: 0.25, b: 0.25, ea: 0.2, eb: 0.2, head: 0, lean: 0, prop: 0, la: 0, lb: 0, cape: 0, up: 0 };

/** What a puppet does with itself, `t` seconds in and with a beat of its own `s` (#1393). `up` lifts it off the ground, in its own heights. */
const ACTS: Record<Act, (t: number, s: number) => Partial<Pose>> = {
  stand: (t, s) => ({ b: 0.85 + 0.06 * sin(t * 1.9 + s), eb: 0.7, prop: -0.12, a: 0.35 + 0.1 * sin(t * 1.3 + s), ea: 0.4, head: 0.06 * sin(t * 0.9 + s), lean: 0.03 * sin(t * 1.1 + s) }),
  hold: (t, s) => ({ b: 0.7, eb: 1.3 + 0.05 * sin(t * 1.4 + s), prop: -0.05, a: 0.7, ea: 1.2, head: 0.05 * sin(t + s) }),
  point: (t, s) => ({ a: 1.75 + 0.08 * sin(t * 3 + s), ea: -0.1, b: 0.8, eb: 0.8, prop: -0.1, lean: 0.12, head: -0.1 }),
  wave: (t, s) => ({ a: 2.4, ea: 0.3 + 0.5 * sin(t * 7 + s), b: 0.8, eb: 0.7, prop: -0.1, head: 0.1 }),
  // The blow stops level: any lower and what it holds goes through the ground.
  swing: (t, s) => { const k = (0.5 + 0.5 * sin(t * 2.3 + s)) ** 4; return { b: 2.3 - 1.3 * k, eb: 0.5 - 0.2 * k, prop: 0.5 - 1.55 * k, a: 0.7 + 0.8 * k, ea: 0.8, lean: 0.18 - 0.42 * k, la: 0.25 + 0.3 * k, lb: 0.3, head: -0.1, up: 0.05 * sin(PI * k), cape: 0.3 * k }; },
  cast: (t, s) => ({ b: 1.9 + 0.2 * sin(t * 1.7 + s), eb: 0.4, prop: -0.35, a: 1.8 + 0.3 * sin(t * 2.1 + s), ea: 0.4 + 0.3 * sin(t * 2.6 + s), lean: 0.08 * sin(t * 0.9), head: 0.1, up: 0.03 + 0.02 * sin(t * 2), cape: 0.3 }),
  cheer: (t, s) => { const h = Math.abs(sin(t * 4.4 + s)); return { a: 2.4 + 0.4 * sin(t * 7 + s), ea: 0.3, b: 2.1, eb: 0.4, prop: -0.2 * sin(t * 4.4 + s), up: 0.13 * h, la: 0.3 * h, lb: 0.3 * h, head: 0.14, lean: 0.08 * sin(t * 2.2 + s) }; },
  row: (t, s) => ({ lean: 0.16 * sin(t * 2.2 + s), b: 0.9 + 0.35 * sin(t * 5 + s), eb: 0.8 + 0.4 * cos(t * 5 + s), prop: 2.6 + 0.3 * sin(t * 5 + s), a: 0.6 + 0.4 * sin(t * 5 + s), ea: -0.9, head: 0.12 * sin(t * 1.4) }),
  ride: (t, s) => ({ b: 0.9 + 0.08 * sin(t * 3.1 + s), eb: 0.75, prop: -0.35, a: 2.25 + 0.4 * sin(t * 2.7 + s), ea: 0.35 + 0.3 * sin(t * 2.7 + 0.6), lean: 0.1 * sin(t * 2.1 + s), head: 0.1 * sin(t * 1.3), cape: 0.2, la: 0.9, lb: 0.9 }),
  run: (t, s) => { const w = t * 9 + s; return { a: 0.3 + 0.7 * sin(w), ea: 0.9, b: 0.5 - 0.6 * sin(w), eb: 0.9, prop: -0.3, la: 0.7 * sin(w), lb: 0.7 * sin(w), lean: -0.2, up: 0.05 * Math.abs(cos(w)), head: 0.12, cape: 0.5 }; },
  duck: (t, s) => ({ a: 2.3, ea: 1.3, b: 2.2, eb: 1.3, prop: 0.6, lean: 0.2 + 0.03 * sin(t * 18 + s), head: 0.2, up: -0.12 }),
  read: (t, s) => ({ b: 0.5, eb: 1.35, prop: 0.05, a: 0.5 + 0.5 * (0.5 + 0.5 * sin(t * 0.8 + s)) ** 8, ea: 1.45, head: 0.1 * sin(t * 0.7 + s) }),
  shoot: (t, s) => { const k = Math.max(0, sin(t * 2.2 + s)) * Math.max(0, sin(t * 26)); return { b: 1.35 + 0.1 * k, eb: 0.35, prop: -1.35 - 0.12 * sin(t * 0.7), a: 1.2, ea: 1.1, la: 0.25, lb: 0.25, lean: 0.05 * sin(t * 1.6) + 0.05 * k, head: -0.1 }; },
  fly: (t, s) => ({ a: 1.5 + 0.25 * sin(t * 2.6 + s), ea: 0.2, b: 1.5 + 0.2 * sin(t * 2.6 + s), eb: 0.2, prop: -0.8, lean: 0.35 * sin(t * 0.8 + s), la: 0.4 + 0.2 * sin(t * 4), lb: 0.3 + 0.2 * cos(t * 4), head: 0.15, cape: 0.4 }),
  sit: (t, s) => ({ la: 1.25, lb: 1.15, up: -0.16, a: 0.4, ea: 0.6, b: 0.6 + 0.1 * sin(t + s), eb: 1.2, head: 0.12 * sin(t * 0.8 + s), lean: 0.03 * sin(t * 1.1) }),
  talk: (t, s) => ({ b: 0.75, eb: 1.75, prop: 0.35, a: 1.1 + 0.5 * sin(t * 2.3 + s) * sin(t * 0.9), ea: 0.5 + 0.4 * sin(t * 3.1 + s), head: 0.1 * sin(t * 2.7 + s), lean: 0.06 * sin(t * 1.2 + s) }),
  drum: (t, s) => { const w = t * 10 + s; return { a: 0.75 + 0.3 * sin(w), ea: 0.95, b: 0.75 - 0.3 * sin(w), eb: 0.95, prop: 1.9 - 0.5 * sin(w), head: 0.12 * sin(w / 2), lean: 0.04 * sin(w / 2) }; },
  strum: (t, s) => ({ b: 0.55, eb: 1.5, prop: 0.85, a: 0.35 + 0.18 * sin(t * 9 + s), ea: 1.3, head: 0.14 * sin(t * 2.2 + s), lean: 0.07 * sin(t * 2.2 + s) }),
  leap: (t, s) => ({ a: 2.5, ea: 0.2, b: 2.2, eb: 0.3, prop: -0.5, la: 0.7, lb: 0.5, lean: 0.25 * sin(t * 3 + s), head: 0.15, cape: -0.5 }),
  sneak: (t, s) => { const w = t * 3 + s; return { a: 1.2 + 0.2 * sin(w), ea: 1.0, b: 1.1 - 0.2 * sin(w), eb: 0.8, prop: -0.4, la: 0.35 * sin(w), lb: 0.35 * sin(w), up: 0.03 * Math.abs(sin(w)), lean: -0.14, head: 0.2 * sin(w * 0.4) }; },
  dance: (t, s) => { const w = t * 5.5 + s; return { a: 1.6 + 0.9 * sin(w), ea: 0.6, b: 1.6 - 0.9 * sin(w), eb: 0.6, prop: -0.3, la: 0.4 * Math.max(0, sin(w)), lb: 0.4 * Math.max(0, -sin(w)), up: 0.07 * Math.abs(sin(w)), lean: 0.18 * sin(w), head: -0.14 * sin(w) }; },
  beat: (t, s) => { const k = Math.max(0, sin(t * 5.2 + s)) ** 2; return { b: 0.95 + 0.5 * k, eb: 0.9 + 0.3 * k, prop: PI + 0.08, a: 0.5, ea: 0.7, head: -0.1, lean: 0.08 - 0.05 * k, cape: 0.1 }; },
  paint: (t, s) => ({ b: 1.5 + 0.35 * sin(t * 1.9 + s), eb: 0.35 + 0.25 * sin(t * 2.7 + s), prop: -1.1 + 0.2 * sin(t * 2.7), a: 0.5, ea: 1.1, head: 0.12 * sin(t * 1.1), lean: 0.06 * sin(t * 1.9 + s) }),
};

/** The pose at a moment of a play: each act runs into the next over half a second. */
export function acted(play: readonly (readonly [number, Act])[], t: number, seed: number): Pose {
  let i = 0;
  while (i < play.length - 1 && play[i + 1]![0] <= t) i++;
  const now: Pose = { ...REST, ...ACTS[play[i]?.[1] ?? "stand"]?.(t, seed) }, k = i ? ease(clamp((t - play[i]![0]) / 0.5)) : 1;
  if (k >= 1) return now;
  const was: Pose = { ...REST, ...ACTS[play[i - 1]![1]]?.(t, seed) };
  for (const q of Object.keys(now) as (keyof Pose)[]) now[q] = was[q] + (now[q] - was[q]) * k;
  return now;
}
