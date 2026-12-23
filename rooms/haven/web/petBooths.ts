import type { DeviceReading } from "@ceo/desk/homeDevices.ts";
import { clock, nextOf, trayBowls } from "@ceo/desk/petDay.ts";
import { cycling, flowing, frontBowl } from "./plates.ts";
import type { PetStates } from "./petStage.ts";

/**
 * The Pets page's four niches: where they stand, what is set in brass over them, and where the camera goes for each.
 * Pure, so it is tested alone; petStage.ts draws it and PetsPage.tsx says it in words. A reading that never came puts
 * nothing up: the line over the niche says it is waiting.
 */
export type Booth = "dry" | "wet" | "fountain" | "litter";
export const BOOTHS: readonly { id: Booth; name: string }[] = [
  { id: "dry", name: "Dry feeder" },
  { id: "wet", name: "Wet feeder" },
  { id: "fountain", name: "Water fountain" },
  { id: "litter", name: "Litter-Robot" },
];

/** How wide the four niches are together, in the stage's units (10 cm). */
export const SPAN = 33;
export const boothX = (i: number): number => -SPAN / 2 + (SPAN / 4) * (i + 0.5);

export interface Poster {
  name: string;
  /** The reading itself, in brass: a word or a number. Empty while there is none. */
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
    dry: dry && { low: !!dry.foodLow, online: dry.online, served: (dry.fedPortions ?? dry.feeds ?? dry.manualToday ?? 0) > 0, fedAt: dry.lastFed ?? null },
    wet: wet && { front: frontBowl(wet), lidOpen: wet.online && wet.state === "lid open", online: wet.online, full: full! },
    fountain: water && { water: water.water ?? null, flowing: flowing(water), online: water.online, visits: water.visits ?? null },
    litter: litter && { drawer: litter.drawer ?? null, litter: litter.litter ?? null, cycling: cycling(litter, cleaning), online: litter.online, alert: (litter.drawer ?? 0) >= 85 || litter.alerts.length > 0, cat: litter.online && (litter.catInside === true || litter.state === "cat-inside") },
  };
}

/** A niche: its half width, where its arch springs from, and how deep it goes. */
export const NICHE = { r: 3.35, spring: 6.3, deep: 3.1 };

/** Where the camera looks and how far back it stands, for the whole wall or one niche with the cat beside it, in what the words leave free. */
export function frameBooth(b: Booth | null, v: { w: number; h: number; top: number; right: number; bottom: number; left: number }, tan: number): { x: number; y: number; d: number; ox: number; oy: number } {
  const fw = Math.max(80, v.w - v.left - v.right), fh = Math.max(80, v.h - v.top - v.bottom);
  const back = (perPx: number) => (perPx * v.h) / (2 * tan), ox = (v.right - v.left) / 2, oy = (v.bottom - v.top) / 2;
  if (!b) {
    // The wall fills the width; the floor sits a little above the foot, whatever the window's shape.
    const s = SPAN / fw, tall = s * fh;
    return { x: 0, y: tall * 0.5 - 3.1 - Math.max(0, tall - 17) * 0.2, d: back(s), ox, oy };
  }
  const y0 = -2.3, y1 = NICHE.spring + NICHE.r + 0.5, s = Math.max(11.6 / fw, (y1 - y0) / fh);
  return { x: boothX(BOOTHS.findIndex((x) => x.id === b)) + CAT_SIDE[b] * 0.36, y: (y0 + y1) / 2, d: back(s), ox, oy };
}

/** Which side of an open niche the cat sits on, and how far off. */
export const CAT_SIDE: Record<Booth, number> = { dry: 4, wet: 4.6, fountain: 4.4, litter: -5 };
