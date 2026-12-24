/** The koi (#1367): each follows its own slow turn, keeps off the edges and the others, and darts from a finger. */

export interface Koi {
  x: number;
  y: number;
  /** The way it faces, radians. */
  a: number;
  /** Where its tail is in its beat. */
  beat: number;
  /** How long it is, in table depths. */
  long: number;
  speed: number;
  scare: number;
}

export const KOI = 9;

const turnTo = (a: number, to: number) => Math.atan2(Math.sin(to - a), Math.cos(to - a));

export class Pond {
  readonly koi: Koi[];

  constructor(private readonly aspect: number, rnd: () => number = Math.random) {
    this.koi = Array.from({ length: KOI }, (_, i) => ({
      x: aspect * (0.12 + 0.76 * ((i * 0.618 + 0.13) % 1)),
      y: 0.18 + 0.64 * ((i * 0.381 + 0.2) % 1),
      a: rnd() * Math.PI * 2,
      beat: rnd() * 9,
      long: 0.17 + 0.1 * ((i * 0.733) % 1),
      speed: 0.05,
      scare: 0,
    }));
  }

  /** A finger on the water: those near it dart away. */
  touch(x: number, y: number) {
    for (const k of this.koi) {
      const d = Math.hypot(k.x - x, k.y - y);
      if (d > 0.42) continue;
      k.scare = Math.max(k.scare, 1 - d / 0.42);
      k.a += turnTo(k.a, Math.atan2(k.y - y, k.x - x)) * 0.35;
    }
  }

  step(dt: number, t: number) {
    const { aspect, koi } = this, edge = 0.17;
    koi.forEach((k, i) => {
      let turn = 0.34 * Math.sin(t * 0.21 + i * 2.4) + 0.2 * Math.sin(t * 0.47 + i);
      // Ahead of it, not where it is: a fish turns before it reaches the side.
      const ax = k.x + Math.cos(k.a) * 0.16, ay = k.y + Math.sin(k.a) * 0.16;
      const out = Math.max(edge - ax, ax - (aspect - edge), edge - ay, ay - (1 - edge));
      if (out > 0) turn += turnTo(k.a, Math.atan2(0.5 - k.y, aspect / 2 - k.x)) * Math.min(3, 0.8 + out * 14);
      for (const o of koi) {
        if (o === k) continue;
        const d = Math.hypot(o.x - k.x, o.y - k.y);
        if (d < 0.2) turn += turnTo(k.a, Math.atan2(k.y - o.y, k.x - o.x)) * (0.2 - d) * 5;
      }
      k.scare = Math.max(0, k.scare - dt * 0.7);
      k.speed += (0.042 + 0.018 * Math.sin(t * 0.3 + i * 1.7) + 0.42 * k.scare - k.speed) * Math.min(1, dt * 4);
      k.a += Math.max(-1.9, Math.min(1.9, turn)) * dt;
      k.beat += dt * (2.2 + k.speed * 42);
      k.x = Math.max(0.03, Math.min(aspect - 0.03, k.x + Math.cos(k.a) * k.speed * dt));
      k.y = Math.max(0.03, Math.min(0.97, k.y + Math.sin(k.a) * k.speed * dt));
    });
  }
}
