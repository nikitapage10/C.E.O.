/**
 * A Mix Board lane and its curve (#1298), with no imports, so the Desk page and the server read a curve the same way.
 * A curve is relative to the render: 0 dB is the track as rendered. Points are [seconds, dB], straight lines between
 * them, flat before the first and after the last; no points is flat 0 dB. The fader adds its own dB; mute silences it.
 */

/** His side of one track. */
export interface Lane {
  gain: number;
  mute: boolean;
  pts: [number, number][];
  at?: number;
}

/** The curve alone at time t: straight lines between points, flat beyond them. */
export function curveAt(pts: [number, number][], t: number): number {
  if (!pts.length) return 0;
  if (t <= pts[0]![0]) return pts[0]![1];
  for (let i = 1; i < pts.length; i++) {
    const [t1, d1] = pts[i]!;
    if (t <= t1) {
      const [t0, d0] = pts[i - 1]!;
      return t1 === t0 ? d1 : d0 + ((d1 - d0) * (t - t0)) / (t1 - t0);
    }
  }
  return pts[pts.length - 1]![1];
}

/** A lane's level at time t, in dB from the render (fader included; -Infinity when muted). */
export function levelAt(l: Lane | undefined, t: number): number {
  if (!l) return 0;
  if (l.mute) return -Infinity;
  return l.gain + curveAt(l.pts, t);
}
