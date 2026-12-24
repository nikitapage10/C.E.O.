import type { CSSProperties } from "react";
import place from "./place.json";
import phone from "./phone.json";

/**
 * Where things are in the wall's picture (rooms/home/art writes place.json): the four corners of every alcove, bar, lamp
 * and tube, and the way each gold line runs, in pixels of a picture `W` by `H`.
 */
export const W = 1728, H = 972;
export type Point = readonly [number, number];
type Place = keyof typeof place.quads;
const QUADS = place.quads as unknown as Record<Place, readonly [Point, Point, Point, Point]>;
export type Lines = Record<keyof typeof place.lines, readonly Point[]>;
/** A picture's size, the open air in its window (left, top, width, height), and its gold lines with the mountains' ridge. */
export interface Stage {
  W: number;
  H: number;
  AIR: readonly [number, number, number, number];
  /** How dark the window's foot goes, for the words there. */
  dim: number;
  LINES: Partial<Lines> & Pick<Lines, "ridge">;
}
export const WALL: Stage = { W, H, AIR: [542, 106, 557, 354], dim: 0.66, LINES: place.lines as unknown as Lines };

/** The phone's picture comes in three parts: the window and the top of the long alcove, its middle (which stretches), its foot. */
export const PHONE = { W: 780, TOP: 560, FOOT: 1200, H: 1547 } as const;
const down = (l: readonly Point[]): Point[] => l.filter((p) => p[1] < PHONE.TOP);
export const PHONE_WALL: Stage = {
  W: PHONE.W,
  H: PHONE.TOP,
  AIR: [68, 97, 644, 356],
  dim: 0.18,
  LINES: Object.fromEntries(Object.entries(phone.lines as unknown as Record<string, Point[]>).map(([k, l]) => [k, k === "ridge" ? l : down(l)]).filter(([, l]) => l!.length > 1)) as unknown as Stage["LINES"],
};
/** Where a lamp stands on the phone's sill, as parts of that top piece. */
export const phoneLamp = (i: 0 | 1 | 2 | 3 | 4): CSSProperties => {
  const [a, , c] = (phone.quads as unknown as typeof QUADS)[`orb${i}`];
  return { left: `${(a[0] / PHONE.W) * 100}%`, top: `${(a[1] / PHONE.TOP) * 100}%`, width: `${((c[0] - a[0]) / PHONE.W) * 100}%`, height: `${((c[1] - a[1]) / PHONE.TOP) * 100}%` };
};

const cache = new Map<Place, { w: number; h: number; style: CSSProperties }>();
/** Lays an element flat on a surface of the picture, as large as the surface looks. */
export function on(name: Place): { w: number; h: number; style: CSSProperties } {
  const had = cache.get(name);
  if (had) return had;
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = QUADS[name];
  const far = (ax: number, ay: number, bx: number, by: number) => Math.hypot(ax - bx, ay - by);
  const w = Math.round((far(x0, y0, x1, y1) + far(x3, y3, x2, y2)) / 2), h = Math.round((far(x0, y0, x3, y3) + far(x1, y1, x2, y2)) / 2);
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / d, k = (dx1 * dy3 - dx3 * dy1) / d;
  const m = [(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  const made = { w, h, style: { width: w, height: h, transform: `matrix3d(${m.map((n) => +n.toFixed(8)).join()})` } };
  cache.set(name, made);
  return made;
}
