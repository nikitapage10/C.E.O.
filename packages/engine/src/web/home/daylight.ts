/**
 * Day or night in the Haven's house (#974): where the sun is over the place Nikita is in (Denver until
 * that is known, outside.ts), so the house is lit by daylight while the sun is up and only by its lights once it has set. A standard
 * low-precision solar position (about a degree), enough to tell day from dusk from night. Pure, so it's tested alone.
 */

const RAD = Math.PI / 180;
/** Denver, to the nearest tenth of a degree: the city, not a home. */
export const DENVER = { lat: 39.7, lon: -105.0 } as const;

/** Where the page's sky stands: Denver until the Desk knows where Nikita is (outside.ts, #1386). */
let stand: { lat: number; lon: number } = DENVER;
export const standAt = (lat: number = DENVER.lat, lon: number = DENVER.lon) => void (stand = { lat, lon });

const daysOf = (when: Date) => when.getTime() / 86_400_000 - 10_957.5; // days from J2000.0

/** A point on the sky (ecliptic longitude and latitude, radians) as altitude and azimuth over a place. */
function overhead(d: number, L: number, B: number, lat: number, lon: number): { alt: number; az: number } {
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L) - Math.tan(B) * Math.sin(e), Math.cos(L));
  const dec = Math.asin(Math.sin(B) * Math.cos(e) + Math.cos(B) * Math.sin(e) * Math.sin(L));
  const gmst = (18.697374558 + 24.06570982441908 * d) % 24;
  const ha = ((gmst * 15 + lon) * RAD - ra) % (2 * Math.PI);
  const la = lat * RAD;
  const alt = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { alt, az: (az + 2 * Math.PI) % (2 * Math.PI) };
}

/** The sun's altitude (radians above the horizon) and azimuth (radians from north, clockwise) at a moment. */
export function sunAt(when: Date, lat: number = stand.lat, lon: number = stand.lon): { alt: number; az: number } {
  const d = daysOf(when);
  const g = (357.529 + 0.98560028 * d) * RAD;
  const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  return overhead(d, L, 0, lat, lon);
}

/** The moon's altitude and azimuth, the same way (about a degree out at most: its two largest swings only). */
export function moonAt(when: Date, lat: number = stand.lat, lon: number = stand.lon): { alt: number; az: number } {
  const d = daysOf(when);
  const L = (218.316 + 13.176396 * d + 6.289 * Math.sin((134.963 + 13.064993 * d) * RAD)) * RAD;
  return overhead(d, L, 5.128 * Math.sin((93.272 + 13.22935 * d) * RAD) * RAD, lat, lon);
}

/** An altitude and azimuth as a direction in the house's world: north the top of the plan (-z), east its right (+x). */
export function toward({ alt, az }: { alt: number; az: number }): [number, number, number] {
  const c = Math.cos(alt);
  return [Math.sin(az) * c, Math.sin(alt), -Math.cos(az) * c];
}

/** How much daylight, 0 (night) to 1 (day): a smooth dusk from the sun 6° below the horizon to 4° above it. */
export function dayLevel(alt: number): number {
  const t = Math.max(0, Math.min(1, (alt / RAD + 6) / 10));
  return t * t * (3 - 2 * t);
}

/** How warm the light is, 0 to 1: most with the sun on the horizon, gone once it is 12° up or 8° under. */
export function glowLevel(alt: number): number {
  const deg = alt / RAD;
  return Math.max(0, 1 - Math.abs(deg - 1) / (deg > 1 ? 11 : 9)) ** 1.5;
}
