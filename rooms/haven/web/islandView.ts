import type { PerspectiveCamera } from "three";
import { ISLAND_IN } from "./islandSize.ts";

/** Small sums for the Island page (#1367), kept apart from the drawing so they can be tested. */

/**
 * Slides the picture up by `y` screens and left by `x`. `setViewOffset` takes the camera's shape from the numbers it is given, so they
 * must be the screen's own: 1 by 1 drew a square and squashed the table to half its width on a phone.
 */
export function slideView(camera: PerspectiveCamera, aspect: number, y: number, x = 0) {
  camera.setViewOffset(aspect, 1, x * aspect, y, aspect, 1);
}

/** A move across the table as a game counts it: an inch of table is five feet, to the nearest five. `u` and `v` run 0 to 1. */
export function feetMoved(from: { u: number; v: number }, to: { u: number; v: number }): number {
  const long = ISLAND_IN.long - ISLAND_IN.rim * 2, deep = ISLAND_IN.deep - ISLAND_IN.rim * 2;
  return Math.round(Math.hypot((to.u - from.u) * long, (to.v - from.v) * deep)) * 5;
}
