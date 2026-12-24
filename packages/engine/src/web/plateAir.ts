/**
 * The hour and the weather as a finished picture of a place shows them (plate.ts): the colours of the sky, how the light
 * falls on what is under it, and what comes down. Shares run 0 to 1. Pure, so it is tested alone.
 */

export interface Air {
  /** 0 night, 1 day; and how warm the light is, most with the sun on the horizon. */
  day: number;
  glow: number;
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
}

type Rgb = [number, number, number];

export interface AirLook {
  /** Overhead, at the horizon, the band of last light along it, and the clouds: as they show on the screen. */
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
const unit = (x: number) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);

const NIGHT = { top: [0.018, 0.026, 0.06], low: [0.062, 0.082, 0.15], cloudy: [0.085, 0.095, 0.13] } satisfies Record<string, Rgb>;
const DAY = { top: [0.19, 0.38, 0.66], low: [0.6, 0.72, 0.82], cloudy: [0.72, 0.75, 0.79] } satisfies Record<string, Rgb>;
/** The sun on the horizon leaves the sky overhead violet blue. */
const DUSK_TOP: Rgb = [0.2, 0.22, 0.43];
const DUSK_CLOUD: Rgb = [0.5, 0.33, 0.36];
const GREY: Rgb = [0.46, 0.49, 0.53];

/** A clear dusk: what the pictures were lit for. */
export const DUSK: Air = { day: 0.45, glow: 0.9, cloud: 0.2, rain: 0, snow: 0, fog: 0 };

export function airLook(a: Air): AirLook {
  const [day, glow, cloud, rain, snow, fog] = [a.day, a.glow, a.cloud, a.rain, a.snow, a.fog].map(unit) as [number, number, number, number, number, number];
  // A closed sky is one grey, darker when it rains, and hides the sunset.
  const shut = Math.max(unit((cloud - 0.55) / 0.45), fog);
  const grey = times(GREY, (0.14 + 0.86 * day) * (1 - 0.3 * rain));
  const open = 1 - 0.85 * shut;
  const top = mix(mix(mix(NIGHT.top, DAY.top, day), DUSK_TOP, glow * 0.7), grey, shut * 0.85);
  const low = mix(mix(NIGHT.low, DAY.low, day * (1 - 0.45 * glow)), grey, shut * 0.85);
  return {
    top,
    low,
    warm: times([0.72, 0.24, 0.03], glow * open),
    hill: mix(times(mix(top, low, 0.3), 0.62), low, 0.15 + 0.6 * fog),
    cloudy: mix(mix(mix(NIGHT.cloudy, DAY.cloudy, day), DUSK_CLOUD, glow * 0.7), times(grey, 0.85), shut),
    cloud,
    stars: unit(1 - day * 2.5) * unit(1 - cloud * 1.3) * (1 - fog),
    cast: mix([0.8, 0.84, 0.95], mix([1.3, 1.3, 1.26], [1.12, 1.15, 1.2], shut), day ** 1.6),
    rain,
    snow,
    fog,
  };
}
