import type { HavenPlan, PlanRoom } from "./data.ts";

/**
 * Where things stand on the Hall page's floor: the home's own rooms as laid out, the wall the dock backs onto, and the
 * vacuum's state in a few words. Pure, so it is tested alone with a made-up home.
 */

/** The page's units for one plan unit (about a centimetre). The machines are drawn at 10 cm a unit, so about twice life size here. */
export const FLOOR_UNIT = 0.045;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export const homeRooms = (plan: Pick<HavenPlan, "rooms">): PlanRoom[] => plan.rooms.filter((r) => !r.detached);

/** The home's outer box, in plan units; null for a plan with no rooms. */
export function homeBox(rooms: readonly PlanRoom[]): Box | null {
  const b: Box = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const r of rooms)
    for (const [x, y, w, h] of r.parts) {
      b.x0 = Math.min(b.x0, x);
      b.y0 = Math.min(b.y0, y);
      b.x1 = Math.max(b.x1, x + w);
      b.y1 = Math.max(b.y1, y + h);
    }
  return Number.isFinite(b.x0) ? b : null;
}

/** The dock's back, against the wall nearest where the plan has the vacuum, and the way it faces (a unit step). */
export function dockSpot(plan: Pick<HavenPlan, "rooms" | "devices">): { x: number; y: number; dir: [number, number] } | null {
  const d = plan.devices.find((x) => x.kind === "vacuum");
  if (!d) return null;
  const part = homeRooms(plan)
    .flatMap((r) => r.parts)
    .find(([x, y, w, h]) => d.x >= x && d.x <= x + w && d.y >= y && d.y <= y + h);
  if (!part) return { x: d.x, y: d.y, dir: [0, 1] };
  const [x, y, w, h] = part;
  const sides = [
    { off: d.x - x, x, y: d.y, dir: [1, 0] },
    { off: x + w - d.x, x: x + w, y: d.y, dir: [-1, 0] },
    { off: d.y - y, x: d.x, y, dir: [0, 1] },
    { off: y + h - d.y, x: d.x, y: y + h, dir: [0, -1] },
  ] as const;
  const near = sides.reduce((a, b) => (b.off < a.off ? b : a));
  return { x: near.x, y: near.y, dir: [near.dir[0], near.dir[1]] };
}

export const isCleaning = (state: string, online: boolean): boolean => online && /clean|vacuum|mop|segment|room|zone|spot/i.test(state) && !/return|dock|charg/i.test(state);

/** What it is doing, as the page's headline. */
export function vacuumLine(v: { state: string; online: boolean; battery?: number | null }, room: string | null): string {
  if (!v.online) return "Offline";
  if (isCleaning(v.state, true)) return room ? `Cleaning: ${room}` : "Cleaning";
  if (/charg/i.test(v.state) || (v.state === "docked" && typeof v.battery === "number" && v.battery < 100)) return "Docked, charging";
  return v.state.replace(/^./, (c) => c.toUpperCase());
}
