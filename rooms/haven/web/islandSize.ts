/**
 * The real kitchen island's size, in inches (#1367): the one place it is written, for the 3D house (islandPlan.ts) and
 * the Island page. 84 by 43, read off the apartment's own floor plan (2026-12-23) and the same as his table app,
 * Counter Intelligence. The rest is read off his photo. In the house it stands at the house's one scale (RISE,
 * style.ts), like every wall: never a scale of its own.
 */
export const ISLAND_IN = {
  long: 84,
  deep: 43,
  /** Floor to countertop. */
  high: 36,
  /** The countertop's own thickness. */
  thick: 2,
  /** How far the top reaches past the base on the stools' side, and on the other three. */
  knees: 13,
  lip: 2,
  /** The rim of bare counter round the picture. */
  rim: 1.5,
} as const;

/** From the wall the projector hangs on to the island's middle: the one distance here that he measured. */
export const WALL_TO_MIDDLE_IN = 74;
/** A bar stool, arms and all, across. */
export const STOOL_IN = 16;

/** The picture's length for its depth. */
export const PICTURE_LONG = (ISLAND_IN.long - ISLAND_IN.rim * 2) / (ISLAND_IN.deep - ISLAND_IN.rim * 2);

const ft = (n: number) => (n % 12 ? `${Math.floor(n / 12)} ft ${n % 12} in` : `${n / 12} ft`);
/** "7 ft by 3 ft 7 in". */
export const ISLAND_SAID = `${ft(ISLAND_IN.long)} by ${ft(ISLAND_IN.deep)}`;
