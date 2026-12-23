import type { DeviceReading } from "@ceo/desk/homeDevices.ts";
import { clock, nextOf, trayBowls } from "@ceo/desk/petDay.ts";
import { cycling, flowing, frontBowl } from "./plates.ts";
import type { PetStates } from "./petStage.ts";

/**
 * The Pets page's four sets: their paint, where they stand, what is printed on their walls, and where the camera goes
 * for each. Pure, so it is tested alone; petStage.ts draws it and PetsPage.tsx says it in words. A reading that never
 * came prints nothing big: the wall says it is waiting.
 */
export type Booth = "dry" | "wet" | "fountain" | "litter";
export interface BoothLook {
  id: Booth;
  name: string;
  /** The wall and floor, the stand, the print on the wall, and the ink of the words over it. */
  paint: string;
  stand: string;
  print: string;
}
export const BOOTHS: readonly BoothLook[] = [
  { id: "dry", name: "Dry feeder", paint: "#f2ab26", stand: "#f6bd4e", print: "#8a3a00" },
  { id: "wet", name: "Wet feeder", paint: "#ef7f66", stand: "#f59a84", print: "#7d1626" },
  { id: "fountain", name: "Water fountain", paint: "#6cbbe0", stand: "#8dcdea", print: "#0d3f74" },
  { id: "litter", name: "Litter-Robot", paint: "#93bd7e", stand: "#a9cd96", print: "#1f4a30" },
];

/** How wide the four sets are together, in the stage's units (10 cm). */
export const SPAN = 33;
export const boothX = (i: number): number => -SPAN / 2 + (SPAN / 4) * (i + 0.5);

export interface Poster {
  name: string;
  /** The reading itself, as large as the wall: a word or a number. Empty while there is none. */
  big: string;
  /** What it is a reading of. */
  small: string;
  /** It wants a hand. */
  warn: boolean;
}

const pct = (n: number | null | undefined) => (typeof n === "number" ? `${Math.round(n)}%` : "");

export interface Pets {
  dry: DeviceReading | null;
  wet: DeviceReading | null;
  water: DeviceReading | null;
  litter: DeviceReading | null;
}

export function postersOf({ dry, wet, water, litter }: Pets): Record<Booth, Poster> {
  const none = (name: string, d: DeviceReading | null): Poster | null => (!d ? { name, big: "", small: "waiting", warn: false } : !d.online ? { name, big: "OFFLINE", small: "", warn: true } : null);
  const next = nextOf(dry?.plan), bowl = frontBowl(wet);
  return {
    dry: none("Dry food", dry) ?? { name: "Dry food", big: dry!.foodLow ? "LOW" : "OK", small: next ? `next ${clock(next.time)}` : "", warn: !!dry!.foodLow },
    wet: none("Wet food", wet) ?? { name: "Wet food", big: bowl ? `BOWL ${bowl}` : "", small: bowl ? (wet!.state === "lid open" ? "open now" : "in front") : wet!.state, warn: false },
    fountain: none("Water", water) ?? { name: "Water", big: pct(water!.water), small: flowing(water) ? "flowing" : water!.state, warn: (water!.water ?? 100) < 25 || (water!.filterDays ?? 1) <= 0 || (water!.cleanDays ?? 1) <= 0 },
    litter: none("Litter drawer", litter) ?? { name: "Litter drawer", big: pct(litter!.drawer), small: litter!.state === "cat-inside" ? "cat inside" : litter!.drawer != null ? "full" : litter!.state, warn: (litter!.drawer ?? 0) >= 85 || litter!.alerts.length > 0 },
  };
}

/** What each machine acts out. */
export function statesOf({ dry, wet, water, litter }: Pets, cleaning = false): PetStates {
  const full = wet ? (trayBowls(wet).map((b) => b.state === "now" || b.state === "next" || b.state === "later") as [boolean, boolean, boolean]) : null;
  return {
    dry: dry && { low: !!dry.foodLow, online: dry.online, served: (dry.fedPortions ?? dry.feeds ?? dry.manualToday ?? 0) > 0 },
    wet: wet && { front: frontBowl(wet), lidOpen: wet.online && wet.state === "lid open", online: wet.online, full: full! },
    fountain: water && { water: water.water ?? null, flowing: flowing(water), online: water.online },
    litter: litter && { drawer: litter.drawer ?? null, litter: litter.litter ?? null, cycling: cycling(litter, cleaning), online: litter.online, alert: (litter.drawer ?? 0) >= 85 || litter.alerts.length > 0, cat: litter.online && (litter.catInside === true || litter.state === "cat-inside") },
  };
}

const LOWER: Record<Booth, number> = { dry: -0.3, wet: -0.4, fountain: -1.9, litter: 0 };
/** How far the wall's word comes down when its set is open: just over the machine, or behind its head where height is short. */
export const lowerBy = (b: Booth, short: boolean): number => LOWER[b] - (short ? 2.3 : 0);
/** A phone's picture: little height for its width. */
export const isShort = (v: { w: number; h: number; top: number; bottom: number }): boolean => v.w < 760 && v.h - v.top - v.bottom < v.w * 1.1;

/** Where the camera looks and how far back it stands, for all four sets or one, in what the words leave free. */
export function frameBooth(b: Booth | null, v: { w: number; h: number; top: number; right: number; bottom: number; left: number }, tan: number): { x: number; y: number; d: number; ox: number; oy: number } {
  const fw = Math.max(80, v.w - v.left - v.right), fh = Math.max(80, v.h - v.top - v.bottom);
  const back = (perPx: number) => (perPx * v.h) / (2 * tan);
  if (!b) {
    // The row fills the width; the floor sits a little above the foot, whatever the window's shape.
    const s = SPAN / fw, tall = s * fh;
    return { x: 0, y: tall * 0.5 - 2.4 - Math.max(0, tall - 16) * 0.2, d: back(s), ox: (v.right - v.left) / 2, oy: (v.bottom - v.top) / 2 };
  }
  const y0 = b === "litter" ? -2.6 : -1, y1 = 12.4 + lowerBy(b, isShort(v)), s = Math.max(8.9 / fw, (y1 - y0) / fh);
  return { x: boothX(BOOTHS.findIndex((x) => x.id === b)), y: (y0 + y1) / 2, d: back(s), ox: (v.right - v.left) / 2, oy: (v.bottom - v.top) / 2 };
}
