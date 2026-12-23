import type { HavenPlan } from "./data.ts";

/**
 * Which wall a footprint backs onto (#747): the nearest side of the room part it stands in, and the turn that puts
 * a model's back (local +Z) against it. `along` and `into` are its size along that wall and out from it, in plan units.
 */
export function backing(plan: HavenPlan, x0: number, y0: number, x1: number, y1: number): { rot: number; along: number; into: number } {
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const part = plan.rooms.flatMap((r) => r.parts).find(([x, y, pw, ph]) => cx >= x && cx < x + pw && cy >= y && cy < y + ph);
  const w = x1 - x0, h = y1 - y0;
  if (!part) {
    // Outside on a balcony (#1060: the patio set): its back against the outside wall it stands just beyond.
    const out: [number, number, number, number][] = [];
    for (const [px, py, pw, ph] of plan.rooms.filter((r) => !r.detached).flatMap((r) => r.parts)) {
      const overX = x1 > px && x0 < px + pw, overY = y1 > py && y0 < py + ph;
      if (overY && x1 <= px) out.push([px - x1, Math.PI / 2, h, w]);
      if (overY && x0 >= px + pw) out.push([x0 - px - pw, -Math.PI / 2, h, w]);
      if (overX && y1 <= py) out.push([py - y1, 0, w, h]);
      if (overX && y0 >= py + ph) out.push([y0 - py - ph, Math.PI, w, h]);
    }
    const near = out.filter((g) => g[0] <= 60).sort((a, b) => a[0] - b[0])[0];
    return near ? { rot: near[1], along: near[2], into: near[3] } : { rot: 0, along: w, into: h };
  }
  const [px, py, pw, ph] = part;
  // An edge where the same room carries on into another of its parts is no wall to back onto (#1060: the Studio's
  // left-hand screen by its nook).
  const room = plan.rooms.find((r) => r.parts.includes(part));
  const open = (s: "n" | "s" | "w" | "e") =>
    !!room?.parts.some(([qx, qy, qw, qh]) => {
      if (s === "n" || s === "s") return Math.abs(s === "n" ? qy + qh - py : qy - (py + ph)) <= 2 && qx < x1 && qx + qw > x0;
      return Math.abs(s === "w" ? qx + qw - px : qx - (px + pw)) <= 2 && qy < y1 && qy + qh > y0;
    });
  const gaps: [number, number, number, number][] = [
    [open("n") ? Infinity : y0 - py, Math.PI, w, h], // north
    [open("s") ? Infinity : py + ph - y1, 0, w, h], // south
    [open("w") ? Infinity : x0 - px, -Math.PI / 2, h, w], // west
    [open("e") ? Infinity : px + pw - x1, Math.PI / 2, h, w], // east
  ];
  // A side the footprint runs well past is no wall either: a kitchen run that carries on beyond its own room backs onto
  // the wall behind it, not onto its end (its doors were on that end, 2026-12-23).
  const inside = gaps.filter((g) => g[0] >= -10);
  const [, rot, along, into] = (inside.length ? inside : gaps).reduce((a, b) => (b[0] < a[0] ? b : a));
  return { rot, along, into };
}
