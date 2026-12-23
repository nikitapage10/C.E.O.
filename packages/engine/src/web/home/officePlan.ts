/**
 * Where the office's windows really are (#1366). The floor plan and everything measured off it stay in the private store,
 * so none of it is written here: the page asks for the plan with his passkey's session, and works the wall out from it.
 * Signed out, or with no measured plan, the set keeps the made-up windows it always had. No three.js here.
 */

/** Where the wall beside the printer stands in the set. */
export const SIDE_WALL = 0.81;

/** The window wall in the set's own metres: x runs along it, and `right` is where the wall beside the printer stands. */
export interface OfficeWall {
  left: number;
  open: [number, number][];
}
/** An inch of the plan, in its own units (the same number as the 3D house's RISE). */
const INCH = 1.76;
const METRE = INCH / 0.0254;
type Line = [number, number, number, number];

const lines = (v: unknown): Line[] => (Array.isArray(v) ? v.map((q: unknown) => (Array.isArray(q) ? q : (q as { at?: unknown } | null)?.at)).filter((q): q is Line => Array.isArray(q) && q.length >= 4 && q.slice(0, 4).every((n) => typeof n === "number" && Number.isFinite(n))) : []);

/** The office's wall with the most windows in it, seen from inside, set against `right`. Null when the plan can't say. */
export function officeWall(plan: unknown, right: number, room = "studio"): OfficeWall | null {
  const p = plan as { measured?: unknown; rooms?: { id?: unknown; parts?: unknown }[]; windows?: unknown } | null;
  if (!p?.measured || !Array.isArray(p.rooms)) return null;
  const parts = lines(p.rooms.find((r) => r?.id === room)?.parts);
  if (!parts.length) return null;
  const x0 = Math.min(...parts.map((q) => q[0])), y0 = Math.min(...parts.map((q) => q[1])), x1 = Math.max(...parts.map((q) => q[0] + q[2])), y1 = Math.max(...parts.map((q) => q[1] + q[3]));
  // Each side as it runs left to right for someone in the room facing it.
  const sides = [
    { on: (l: Line) => l[1] === l[3] && Math.abs(l[1] - y0) < 3, s: (l: Line) => [l[0], l[2]], a: x0, b: x1 },
    { on: (l: Line) => l[0] === l[2] && Math.abs(l[0] - x1) < 3, s: (l: Line) => [l[1], l[3]], a: y0, b: y1 },
    { on: (l: Line) => l[1] === l[3] && Math.abs(l[1] - y1) < 3, s: (l: Line) => [-l[0], -l[2]], a: -x1, b: -x0 },
    { on: (l: Line) => l[0] === l[2] && Math.abs(l[0] - x0) < 3, s: (l: Line) => [-l[1], -l[3]], a: -y1, b: -y0 },
  ].map((q) => ({ a: q.a, b: q.b, open: lines(p.windows).filter(q.on).map((l) => q.s(l).sort((m, n) => m - n) as [number, number]).filter(([m, n]) => m >= q.a - 1 && n <= q.b + 1) }));
  const best = sides.reduce((m, q) => (q.open.length > m.open.length ? q : m));
  if (!best.open.length) return null;
  const at = (v: number) => right - (best.b - v) / METRE;
  const left = at(best.a);
  // A wall the bench and the computer don't fit along is some other room.
  if (right - left < 3.6 || right - left > 12) return null;
  return { left, open: best.open.sort((m, n) => m[0] - n[0]).map(([m, n]) => [Math.max(left + 0.05, at(m)), Math.min(right - 0.05, at(n))]) };
}

/** His plan's window wall, or null within `ms`: the page never waits longer for it. */
export async function loadOfficeWall(right = SIDE_WALL, ms = 1200, f: typeof fetch = fetch): Promise<OfficeWall | null> {
  try {
    const res = await f("/api/haven-plan", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(ms) });
    if (!res.ok || !/json/.test(res.headers.get("content-type") ?? "")) return null;
    return officeWall(((await res.json()) as { plan?: unknown } | null)?.plan, right);
  } catch {
    return null;
  }
}
