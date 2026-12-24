import { skyTones, type Outside } from "./home/outside.ts";

/**
 * The Desk's one sky (home/outside.ts) as a finished picture of a place shows it (plate.ts): its colours, how the hour
 * and the weather change the light on what stands under it, and what comes down. Pure, so it is tested alone.
 */

export type Air = Pick<Outside, "look" | "day" | "glow">;
type Rgb = [number, number, number];

export interface AirLook {
  /** Overhead, at the horizon, the band of last light along it, and the clouds: as they show on the screen, 0 to 1. */
  top: Rgb;
  low: Rgb;
  warm: Rgb;
  cloudy: Rgb;
  /** The mountains far off. */
  hill: Rgb;
  cloud: number;
  stars: number;
  /** What the hour does to the light on the place itself, for open ground. */
  cast: Rgb;
  rain: number;
  snow: number;
  fog: number;
}

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const times = (a: Rgb, k: number): Rgb => [a[0] * k, a[1] * k, a[2] * k];
const unit = (x: number) => Math.max(0, Math.min(1, x));

export function airLook(a: Air): AirLook {
  const { look, day, glow } = a;
  const tones = skyTones(a);
  const [top, low, cloudy] = [tones.top, tones.horizon, tones.cloud].map((c) => times(c, 1 / 255)) as [Rgb, Rgb, Rgb];
  const shut = Math.max(unit((look.cloud - 0.55) / 0.45), look.fog);
  // Snow whitens the mountains as far as there is light to see it by.
  const white = times([0.8, 0.85, 0.93], 0.2 + 0.75 * day);
  return {
    top,
    low,
    warm: times([0.3, 0.09, 0], glow * (1 - 0.85 * shut)),
    cloudy,
    hill: mix(mix(times(mix(top, low, 0.3), 0.62), white, look.lying * 0.5), low, 0.12 + 0.6 * look.fog),
    cloud: look.cloud,
    stars: unit(1 - day * 2.5) * unit(1 - look.cloud * 1.3) * (1 - look.fog),
    cast: times(mix([0.8, 0.84, 0.95], mix([1.3, 1.3, 1.26], [1.12, 1.15, 1.2], shut), day ** 1.6), 1 - 0.5 * look.gloom),
    rain: look.rain,
    snow: look.snow,
    fog: look.fog,
  };
}
