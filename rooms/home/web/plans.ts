import type { Ev } from "./calendar.ts";

/**
 * A day's entries read as plans (#1360): a pickup with a drive there and a drive back is three calendar entries and one
 * thing to do, so its drives are folded into it as "leave by". Someone else's flight stands on the day but is not what he
 * does next. Pure; the Tide, the phone's line and today's calendar all read the day through this.
 */
export interface Plan {
  e: Ev;
  /** When he has to leave for it, and when he is back, as hours of the day. */
  leave: number | null;
  home: number | null;
  /** Another person's flight, train or bus: good to know, never "next" while he has something of his own. */
  theirs: boolean;
}

const DRIVE = /^drive (to|back from) (.+)$/i;
const THEIRS = /^\p{L}[\p{L}-]*['’]s\s+(?:\p{L}+\s+)?(?:flight|train|bus)\b/iu;
const NEAR = 0.1;
const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const SMALL = 5;
/** A drive home in the small hours, from something the evening before. */
const ends = (e: Ev, before: readonly Ev[]) => {
  const m = DRIVE.exec(e.n);
  return !!m && m[1]!.toLowerCase() !== "to" && before.some((x) => key(x.n) === key(m[2]!));
};
/** `before` is the day ahead of it, for a day still to come: what runs past midnight is told once, on the day it began. */
export function plansOf(whole: readonly Ev[], before?: readonly Ev[]): Plan[] {
  const day = before ? whole.filter((e) => !(e.rest && e.b <= SMALL) && !(e.a < SMALL && ends(e, before))) : whole;
  const drives = day.flatMap((e) => {
    const m = DRIVE.exec(e.n);
    return m ? [{ e, to: m[1]!.toLowerCase() === "to", of: key(m[2]!) }] : [];
  });
  const main = day.filter((e) => !DRIVE.test(e.n));
  const taken = new Set<string>();
  /** The drive that names it, else the one that ends as it starts, or starts as it ends. */
  const drive = (e: Ev, to: boolean) => {
    const open = drives.filter((d) => d.to === to && !taken.has(d.e.id) && (to ? d.e.a <= e.a : d.e.b >= e.b));
    const d = open.find((x) => x.of === key(e.n)) ?? open.find((x) => Math.abs(to ? x.e.b - e.a : x.e.a - e.b) <= NEAR);
    if (d) taken.add(d.e.id);
    return d?.e ?? null;
  };
  const mine = (e: Ev) => !THEIRS.test(e.n);
  // His own first: a drive that ends as two things start is never for someone else's flight.
  const out = [...main.filter(mine), ...main.filter((e) => !mine(e))].map((e): Plan => (mine(e) ? { e, leave: drive(e, true)?.a ?? null, home: drive(e, false)?.b ?? null, theirs: false } : { e, leave: null, home: null, theirs: true }));
  return [...out, ...drives.filter((d) => !taken.has(d.e.id)).map((d): Plan => ({ e: d.e, leave: null, home: null, theirs: false }))].sort((x, y) => x.e.a - y.e.a || y.e.b - x.e.b);
}

/** The place to drive to: the entry's own, or what its name says after "at" when a drive is on the calendar for it. */
export const placeOf = (e: Pick<Ev, "n" | "where">, drive = false): string => {
  const w = e.where?.trim() ?? "";
  if (w && !/^https?:|\b(?:zoom|teams|meet)\b/i.test(w)) return w;
  return drive ? (/\bat\s+([^()]{3,80}?)\s*(?:\([^()]*\))?$/i.exec(e.n)?.[1] ?? "") : "";
};
/** Driving directions there, from where he is, in the maps app of the device he is on. */
export const wayTo = (place: string, apple: boolean): string =>
  apple ? `https://maps.apple.com/?daddr=${encodeURIComponent(place)}&dirflg=d` : `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(place)}`;
export const onApple = (): boolean => /iPhone|iPad|Mac OS X/.test(navigator.userAgent);

/** When it first asks something of him. */
export const startOf = (p: Plan): number => p.leave ?? p.e.a;
/** What he does next. */
export function nextOf(plans: readonly Plan[], hour: number): Plan | undefined {
  const ahead = plans.filter((p) => p.e.a > hour);
  return ahead.find((p) => !p.theirs) ?? ahead[0];
}
