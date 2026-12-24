import type { Floor } from "../data/floors.ts";

/** Where things are in the Spire's pictures, in metres, z up. The same numbers as rooms/spire/art/scenes.py. */

/** How high each floor is on the outside. */
export const STOP_Z: Record<Exclude<Floor, "tower">, number> = { boardroom: 294.4, ideas: 238.4, show: 182.4, invoices: 126.4, costs: 70.4 };

/** The screening floor's screen: part of a circle, its foot and its head. */
const SCREEN = { r: 9.14, y: -2.6, span: (46 * Math.PI) / 180, z0: 0.93, z1: 4.6 };
export const COLS = 8;
export const ROWS = 2;
type P3 = [number, number, number];
/** A tile's corners on the screen: top left, top right, bottom right, bottom left. `span` tiles wide and high. */
export function tileQuad(col: number, row: number, span: number): [P3, P3, P3, P3] {
  const gap = 0.05, wide = (2 * SCREEN.span * 0.965) / COLS, high = (SCREEN.z1 - SCREEN.z0) / ROWS;
  const a = (c: number, side: number) => Math.PI / 2 + SCREEN.span * 0.965 - c * wide - (side * gap) / SCREEN.r;
  const l = a(col, 1), r = a(col + span, -1), t = SCREEN.z1 - row * high - gap, b = SCREEN.z1 - (row + span) * high + gap;
  const p = (q: number, z: number): P3 => [SCREEN.r * Math.cos(q), SCREEN.y + SCREEN.r * Math.sin(q), z];
  return [p(l, t), p(r, t), p(r, b), p(l, b)];
}

/** Which tile each post takes, newest first: the best one gets four, in the middle of the screen. */
export function tiles(n: number, best: number): { col: number; row: number; span: number }[] {
  const free: { col: number; row: number }[] = [], big = n > 4 && best >= 0;
  for (let row = 0; row < ROWS; row++) for (let col = 0; col < COLS; col++) if (!big || col < 3 || col > 4) free.push({ col, row });
  return Array.from({ length: Math.min(n, big ? free.length + 1 : free.length) }, (_, i) => (big && i === best ? { col: 3, row: 0, span: 2 } : { ...free.shift()!, span: 1 }));
}
