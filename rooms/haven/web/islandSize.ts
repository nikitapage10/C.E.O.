/**
 * The real kitchen island's size, in inches (#1367): the one place it is written, for the 3D house (islandPlan.ts) and
 * the Island page. 72 by 42 is Nikita's estimate, not measured (2026-12-23: 36 deep looked "way too thin", "it was 3.5
 * feet, I'm pretty sure"); his table app, Counter Intelligence, is set to 84 by 43. A tape measure corrects it here; the
 * rest is read off his photo.
 */
export const ISLAND_IN = {
  long: 72,
  deep: 42,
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

/**
 * Plan units in an inch, for the island's own place on the floor and nothing else. The island is the yardstick (Nikita, 2026-12-23: it "was the right size compared to the rest of
 * the apartment"): the plan draws its 72 in 194 units long. The rooms' real floor area would say 1.76, which made the
 * island look too small to him, so don't go back to that.
 */
export const INCH = 2.7;
/** From the wall the projector hangs on to the island's middle: the one distance here that he measured. */
export const WALL_TO_MIDDLE_IN = 74;
/** A bar stool, arms and all, across. */
export const STOOL_IN = 16;

/** The picture's length for its depth. */
export const PICTURE_LONG = (ISLAND_IN.long - ISLAND_IN.rim * 2) / (ISLAND_IN.deep - ISLAND_IN.rim * 2);

const ft = (n: number) => (n % 12 ? `${Math.floor(n / 12)} ft ${n % 12} in` : `${n / 12} ft`);
/** "6 ft by 3 ft 6 in". */
export const ISLAND_SAID = `${ft(ISLAND_IN.long)} by ${ft(ISLAND_IN.deep)}`;
