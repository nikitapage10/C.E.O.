import type { Gait, Spot } from "./catWalk.ts";
import { boothX, BOOTHS, CAT_SIDE, SPAN, type Booth } from "./petBooths.ts";

/**
 * What Myshka does with himself on the Pets page. Left alone he wanders along the front, sits, washes, sleeps now and
 * then and, once in a while, tears across the floor for no reason. What really happens comes first: a bowl that is
 * filled, the fountain being drunk from, the Litter-Robot turning. Pure, so it is tested alone.
 */
export type Act = "sit" | "groom" | "nap" | "stand" | "eat" | "watch" | "greet";
export interface Stop {
  spot: Spot;
  act: Act;
  /** Seconds he stays once he is there. */
  stay: number;
  gait: Gait;
  /** With his front paws up on the plinth. */
  up?: boolean;
}
export const EASY: Gait = { pace: 3, gather: 2.6 };
export const BRISK: Gait = { pace: 4.4, gather: 4 };
/** Flat out: his run, not his walk hurried. */
export const DASH: Gait = { pace: 12.5, gather: 15 };

const PLACES: readonly Spot[] = [
  { x: boothX(0) + SPAN / 8 - 0.3, z: 4.6, heading: 1.05 },
  { x: boothX(1) + SPAN / 8 - 0.3, z: 4.9, heading: 0.95 },
  { x: boothX(2) + SPAN / 8 - 0.3, z: 4.6, heading: 1.05 },
  { x: boothX(1) + SPAN / 8 - 0.6, z: 6.8, heading: -0.95 },
  { x: boothX(0) - 0.6, z: 6.4, heading: -1 },
  { x: boothX(3) - 3.2, z: 6.6, heading: -0.8 },
];
const STAY: Record<Act, [number, number]> = { sit: [8, 14], groom: [13, 17], nap: [26, 40], stand: [4, 7], eat: [15, 15], watch: [16, 16], greet: [9, 9] };

/** At a machine: his bowl or the water, his head over it; by the Litter-Robot, sat where he can watch it. */
export function at(b: Booth): Spot {
  const x = boothX(BOOTHS.findIndex((k) => k.id === b));
  if (b === "litter") return { x: x - 4.6, z: 4.6, heading: 1.25 };
  // He is a long cat: his nose is about three and a half units ahead of where he stands.
  return { x: x + (b === "dry" ? 3.3 : 2.35), z: b === "dry" ? 3.4 : 3.7, heading: b === "dry" ? -1.75 : -2.15 };
}

export class CatRounds {
  private was = -1;
  private since = 0;
  constructor(private rnd: () => number = Math.random) {}

  private stop(spot: Spot, act: Act, gait: Gait): Stop {
    const [a, b] = STAY[act];
    return { spot, act, gait, stay: a + this.rnd() * (b - a) };
  }

  /** Beside the open machine. */
  beside(b: Booth): Stop {
    const side = CAT_SIDE[b];
    return this.stop({ x: boothX(BOOTHS.findIndex((k) => k.id === b)) + side, z: 3.4, heading: side > 0 ? -0.85 : 0.85 }, this.rnd() < 0.35 ? "groom" : "sit", BRISK);
  }
  /** Something real happened at a machine. */
  to(b: Booth): Stop {
    this.was = -1;
    return { ...this.stop(at(b), b === "litter" ? "watch" : "eat", BRISK), up: b === "wet" || b === "fountain" };
  }
  /** He was called: up to the front, and a look at whoever it was. */
  greet(from: Spot): Stop {
    this.was = -1;
    return this.stop({ x: from.x + (from.x > 0 ? -1.6 : 1.6), z: Math.max(6.9, Math.min(7.4, from.z + 2)), heading: from.x > 0 ? -0.28 : 0.28 }, "greet", BRISK);
  }
  /** Wherever he fancies next: never the same place twice running, and no two naps close together. */
  next(from: Spot): Stop {
    let i = Math.floor(this.rnd() * (PLACES.length - 1));
    if (this.was >= 0 && i >= this.was) i++;
    this.was = i;
    this.since++;
    const spot = PLACES[i]!, far = Math.hypot(spot.x - from.x, spot.z - from.z), r = this.rnd();
    const act: Act = this.since > 3 && r < 0.4 ? "nap" : r < 0.62 ? "sit" : r < 0.88 ? "groom" : "stand";
    if (act === "nap") this.since = 0;
    return this.stop(spot, act, far > 13 && this.rnd() < 0.3 ? DASH : EASY);
  }
}
