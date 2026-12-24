import type { Booth } from "./petBooths.ts";
import type { PetStates } from "./petStage.ts";

/**
 * The pictures the Pets page is made of where its 3D is too much for the machine (PetsStill.tsx): the wall with all four
 * machines, and each niche up close. scripts/pets-stills.mjs takes them from the real stage. A machine is only ever
 * pictured in a state its reading can be matched to exactly; every number is set over the picture by the page.
 */

/** A picture's size, and the frame inside it that must always show. What is left round the frame may be cut off. */
export interface StillView {
  w: number;
  h: number;
  top: number;
  right: number;
  bottom: number;
  left: number;
}
/** The four niches fill the frame from side to side, a quarter each. */
export const WALL_VIEW: StillView = { w: 2880, h: 1760, top: 0, right: 360, bottom: 0, left: 360 };
export const WALL_FRAME: StillView = { ...WALL_VIEW, top: 440, bottom: 60 };
export const NICHE_VIEW: StillView = { w: 2000, h: 1700, top: 206, right: 400, bottom: 206, left: 400 };

const wall = (over: { low?: boolean; lid?: boolean; dry?: boolean; cat?: boolean } = {}): PetStates => ({
  dry: { low: !!over.low, online: true, served: true },
  wet: { front: 1, lidOpen: !!over.lid, online: true, full: [true, true, true] },
  fountain: { water: 70, flowing: !over.dry, online: true },
  litter: { drawer: 20, litter: 80, cycling: false, online: true, alert: false, cat: !!over.cat },
});

/** `wall-other`: every machine in the other of its two states. `cat`: he is in the Litter-Robot. */
export const SHOTS = {
  wall: { booth: null, states: wall() },
  "wall-other": { booth: null, states: wall({ low: true, lid: true, dry: true }) },
  "wall-cat": { booth: null, states: wall({ cat: true }) },
  "wall-cat-other": { booth: null, states: wall({ cat: true, low: true, lid: true, dry: true }) },
  dry: { booth: "dry", states: wall() },
  "dry-other": { booth: "dry", states: wall({ low: true }) },
  wet: { booth: "wet", states: wall() },
  "wet-other": { booth: "wet", states: wall({ lid: true }) },
  fountain: { booth: "fountain", states: wall() },
  "fountain-other": { booth: "fountain", states: wall({ dry: true }) },
  litter: { booth: "litter", states: wall() },
  "litter-cat": { booth: "litter", states: wall({ cat: true }) },
} as const satisfies Record<string, { booth: Booth | null; states: PetStates }>;
export type Shot = keyof typeof SHOTS;

export const stillUrl = (s: Shot): string => `/desk/haven/pets-${s}.webp`;

/** Which machines are in the other state. */
export function others(s: PetStates): Record<Booth, boolean> {
  return { dry: !!s.dry?.low, wet: !!s.wet?.lidOpen, fountain: !s.fountain?.flowing, litter: false };
}

/** The picture of one niche. */
export function nicheShot(b: Booth, s: PetStates): Shot {
  if (b === "litter") return s.litter?.cat ? "litter-cat" : "litter";
  return others(s)[b] ? `${b}-other` : b;
}
