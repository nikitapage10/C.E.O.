/** The three travellers on the island's table (#1367), apart from their shapes so the page can name them before 3D loads. */
export type Traveller = "staff" | "bow" | "blade";

/** Where they stand when nobody has moved them: along the table, up it (0 to 1), and which way they face. */
export const STAND: readonly { kind: Traveller; u: number; v: number; face: number }[] = [
  { kind: "blade", u: 0.27, v: 0.36, face: -0.5 },
  { kind: "bow", u: 0.37, v: 0.6, face: -1.1 },
  { kind: "staff", u: 0.6, v: 0.7, face: 0.7 },
];

const KEPT = "ceo:island-pieces";
type Spot = { u: number; v: number; face: number };

/** Where they were left on this device; where they start, if nothing sound is kept. */
export function keptSpots(raw: string | null): Spot[] {
  const start = STAND.map(({ u, v, face }) => ({ u, v, face }));
  try {
    const got = JSON.parse(raw ?? "null") as unknown;
    const ok = (s: unknown): s is Spot => !!s && typeof s === "object" && ["u", "v", "face"].every((k) => Number.isFinite((s as Record<string, unknown>)[k]));
    if (!Array.isArray(got) || got.length !== start.length || !got.every(ok)) return start;
    return got.map(({ u, v, face }) => ({ u: Math.max(0.03, Math.min(0.97, u)), v: Math.max(0.06, Math.min(0.94, v)), face }));
  } catch {
    return start;
  }
}

export function readSpots(): Spot[] {
  try {
    return keptSpots(localStorage.getItem(KEPT));
  } catch {
    return keptSpots(null);
  }
}

/** Keeps them, or with null forgets them. */
export function keepSpots(spots: Spot[] | null) {
  try {
    if (spots) localStorage.setItem(KEPT, JSON.stringify(spots));
    else localStorage.removeItem(KEPT);
  } catch {
    /* blocked storage: they start over next time */
  }
}
