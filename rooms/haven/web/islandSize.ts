/**
 * The real kitchen island's size, in inches (#1367): the one place it is written, for the 3D house (islandPlan.ts) and the
 * Island page. 72 by 36 is Nikita's working estimate (2026-12-23), not measured: his table app, Counter Intelligence, is
 * set to 84 by 43. Both are about two to one, and so is his photo. A tape measure corrects it here; the rest is read
 * off the photo.
 */
export const ISLAND_IN = {
  long: 72,
  deep: 36,
  /** Floor to countertop. */
  high: 36,
  /** The countertop's own thickness. */
  thick: 2,
  /** How far the top reaches past the base on the stools' side, and on the other three. */
  knees: 10,
  lip: 2,
  /** The rim of bare counter round the picture. */
  rim: 1.5,
} as const;

/**
 * Plan units in an inch. A unit is about 1.44 cm, not one: the apartment's real floor area over the plan's rooms says so,
 * and the island's drawn depth agrees.
 */
export const INCH = 1.76;
/** From the wall the projector hangs on to the island's middle: the one distance here that he measured. */
export const WALL_TO_MIDDLE_IN = 74;
/** A bar stool, arms and all, across. */
export const STOOL_IN = 16;

/** The picture's length for its depth. */
export const PICTURE_LONG = (ISLAND_IN.long - ISLAND_IN.rim * 2) / (ISLAND_IN.deep - ISLAND_IN.rim * 2);

const ft = (n: number) => (n % 12 ? `${Math.floor(n / 12)} ft ${n % 12} in` : `${n / 12} ft`);
/** "6 ft by 3 ft". */
export const ISLAND_SAID = `${ft(ISLAND_IN.long)} by ${ft(ISLAND_IN.deep)}`;
