import { dayLevel, glowLevel, sunAt } from "@ceo/engine/web/home/daylight.ts";

/**
 * The light round the Spire (#1374): the hour it is in Denver, blended from three moods (night, the sun on the horizon,
 * day). Colours only, so it is tested alone; towerShell.ts paints it and towerScene.ts lights with it.
 */

export interface Sky {
  /** The dome from straight up to straight down, at STOPS. */
  dome: string[];
  haze: string;
  /** The cloud banks, farthest first. */
  clouds: string[];
  stars: number;
  /** How bright the lit windows burn, and how light the stone is. */
  windows: number;
  stone: string;
  far: string;
  over: string;
  under: string;
  ambient: number;
  sun: string;
  sunlight: number;
  cool: string;
  coolth: number;
}
export const STOPS = [0, 0.28, 0.42, 0.475, 0.505, 0.525, 0.56, 1] as const;

const NIGHT: Sky = {
  dome: ["#02030a", "#060a1a", "#0e1634", "#1a2548", "#2b3457", "#232a48", "#161a30", "#0d0f1e"],
  haze: "#141830",
  clouds: ["#5b6794", "#4c5988", "#3f4c7c", "#35416e", "#262f56"],
  stars: 0.95, windows: 1.25, stone: "#5f6378", far: "#454a68",
  over: "#5a6bb8", under: "#33304a", ambient: 0.55, sun: "#8fa4e8", sunlight: 0.7, cool: "#5f78d0", coolth: 0.6,
};
const LOW: Sky = {
  dome: ["#04050d", "#0a1024", "#232247", "#5a3a52", "#b46b4c", "#8a5550", "#2b2438", "#171526"],
  haze: "#2b2438",
  clouds: ["#c98878", "#8f7490", "#6d668f", "#5d5a86", "#3f3d66"],
  stars: 0.7, windows: 1.1, stone: "#77737c", far: "#5a5670",
  over: "#7d84c8", under: "#6a4036", ambient: 0.6, sun: "#ff9a62", sunlight: 1.35, cool: "#7f96e0", coolth: 0.8,
};
const DAY: Sky = {
  dome: ["#0d2f63", "#1d5490", "#4584b8", "#86adc8", "#d8c7a6", "#c9bfae", "#8fa3b8", "#6d86a4"],
  haze: "#8da4bc",
  clouds: ["#f0dfca", "#dfdcdc", "#cfd7e2", "#c3cfdf", "#a5b6cc"],
  stars: 0, windows: 0.4, stone: "#a79f94", far: "#8f97a6",
  over: "#a9c8ee", under: "#8d7a62", ambient: 1.05, sun: "#ffe2b4", sunlight: 2.1, cool: "#a5c4ee", coolth: 0.9,
};

const mix = (a: string, b: string, t: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, "0")).join("")}`;
export function blend(a: Sky, b: Sky, t: number): Sky {
  const out = {} as Record<string, unknown>;
  for (const k of Object.keys(a) as (keyof Sky)[]) {
    const p = a[k], q = b[k];
    out[k] = typeof p === "number" ? p + ((q as number) - p) * t : typeof p === "string" ? mix(p, q as string, t) : p.map((c, i) => mix(c, (q as string[])[i]!, t));
  }
  return out as unknown as Sky;
}
export function skyAt(when: Date): Sky {
  const { alt } = sunAt(when);
  return blend(blend(NIGHT, DAY, dayLevel(alt)), LOW, Math.min(1, glowLevel(alt) * 1.25));
}
