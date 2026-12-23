/**
 * The birds over the island's picture (#1367): one loose flock that keeps together, turns back from the table's edges
 * and breaks away from a hand. Positions are in table depths: x runs 0 to the table's length, y 0 to 1. Plain maths
 * (islandBirds.test.ts); the scene draws them.
 */

export interface Bird {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where it is in its wingbeat. */
  beat: number;
}

const CRUISE = 0.17, BOLT = 0.95, NEAR = 0.2, CLOSE = 0.055, FEAR = 0.34, EDGE = 0.12;

export class Flock {
  readonly birds: Bird[];

  constructor(n: number, private long: number, rnd: () => number = Math.random) {
    this.birds = Array.from({ length: n }, () => ({ x: long * 0.72 + rnd() * 0.35, y: 0.25 + rnd() * 0.3, vx: -CRUISE, vy: (rnd() - 0.5) * 0.05, beat: rnd() * 6 }));
  }

  step(dt: number, hands: readonly { x: number; y: number }[], t: number) {
    const { birds, long } = this;
    for (const b of birds) {
      let cx = 0, cy = 0, ax = 0, ay = 0, sx = 0, sy = 0, n = 0;
      for (const o of birds) {
        if (o === b) continue;
        const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy);
        if (d > NEAR) continue;
        n++;
        cx += dx;
        cy += dy;
        ax += o.vx - b.vx;
        ay += o.vy - b.vy;
        if (d < CLOSE) {
          sx -= dx / (d + 0.01);
          sy -= dy / (d + 0.01);
        }
      }
      // The flock's own wandering, so it never settles into a straight line.
      const turn = Math.sin(t * 0.23 + b.beat * 0.05) * 1.7 + t * 0.11;
      let fx = Math.cos(turn) * 0.07, fy = Math.sin(turn) * 0.07;
      if (n) {
        fx += (cx / n) * 0.9 + (ax / n) * 1.6 + sx * 0.09;
        fy += (cy / n) * 0.9 + (ay / n) * 1.6 + sy * 0.09;
      }
      let scared = 0;
      for (const h of hands) {
        const dx = b.x - h.x, dy = b.y - h.y, d = Math.hypot(dx, dy) || 0.001;
        if (d > FEAR) continue;
        const k = 1 - d / FEAR;
        scared = Math.max(scared, k);
        fx += (dx / d) * k * 9;
        fy += (dy / d) * k * 9;
      }
      fx += (Math.max(0, EDGE - b.x) - Math.max(0, b.x - long + EDGE)) * 14;
      fy += (Math.max(0, EDGE - b.y) - Math.max(0, b.y - 1 + EDGE)) * 14;
      b.vx += fx * dt;
      b.vy += fy * dt;
      const v = Math.hypot(b.vx, b.vy) || 0.001, want = Math.min(BOLT, Math.max(CRUISE, v - (scared ? 0 : v - CRUISE) * Math.min(1, dt * 1.3)));
      b.vx *= want / v;
      b.vy *= want / v;
      b.x = Math.max(0.01, Math.min(long - 0.01, b.x + b.vx * dt));
      b.y = Math.max(0.01, Math.min(0.99, b.y + b.vy * dt));
      b.beat += dt * (5 + want * 26);
    }
  }
}
