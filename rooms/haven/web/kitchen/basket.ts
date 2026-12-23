import { useState } from "react";
import type { Need } from "../meals.ts";
import type { KitchenItem } from "@ceo/desk/haven.ts";

/**
 * What he has picked up on this trip. On a phone a ticked thing keeps its place on the list with a line through it, so
 * nothing slides under his thumb, and a second tap puts it back. Kept on the device for one trip's time, because a phone
 * drops a page he has turned away from.
 */
export type Picked = { key: string; at: number } & ({ need: Need; lines: string[] } | { item: KitchenItem });

const KEY = "haven-kitchen-basket";
const TRIP = 4 * 3_600_000;

export const needKey = (n: Pick<Need, "item" | "unit">): string => `${n.item.toLowerCase()}|${n.unit}`;

export function readBasket(text: string | null, now: number): Picked[] {
  try {
    const got: unknown = JSON.parse(text ?? "[]");
    return Array.isArray(got) ? got.filter((p): p is Picked => typeof p?.key === "string" && p.at > now - TRIP && (typeof p.item?.id === "string" || (typeof p.need?.item === "string" && Array.isArray(p.need.meals) && Array.isArray(p.lines)))) : [];
  } catch {
    return [];
  }
}

/** The rows of a trip, each where it first stood: what's still needed, and what's in the basket. */
export function inPlace<T>(seen: string[], open: T[], picked: T[], key: (x: T) => string): { x: T; got: boolean }[] {
  const live = new Set(open.map(key));
  // Needed again (more was planned, or it never went through): it's open, whatever the basket says.
  const rows = [...open.map((x) => ({ x, got: false })), ...picked.filter((x) => !live.has(key(x))).map((x) => ({ x, got: true }))];
  for (const r of rows) if (!seen.includes(key(r.x))) seen.push(key(r.x));
  return rows.sort((a, b) => seen.indexOf(key(a.x)) - seen.indexOf(key(b.x)));
}

export function useBasket(): { picked: Picked[]; pick: (p: Picked) => void; back: (key: string) => void } {
  const [picked, setPicked] = useState<Picked[]>(() => {
    try {
      return readBasket(localStorage.getItem(KEY), Date.now());
    } catch {
      return [];
    }
  });
  const keep = (next: Picked[]) => {
    setPicked(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private browsing: the basket holds while the page is open.
    }
  };
  return { picked, pick: (p) => keep([...picked.filter((x) => x.key !== p.key), p]), back: (key) => keep(picked.filter((x) => x.key !== key)) };
}
