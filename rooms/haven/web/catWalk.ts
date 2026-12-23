/*
 * How Myshka gets from one spot to the next on a page of his own: along a curve that leaves the way he is facing and
 * arrives the way he will stand, so he never turns on the spot, and at a pace that builds and settles. His rig
 * (myshkaPose.ts, the Lattice's own) plants his paws from the speed he is really doing, so that is what this gives it.
 * Pure, so it is tested alone; lengths are the page's own units.
 */
export interface Spot {
  x: number;
  z: number;
  /** The way he faces there: 0 is toward the viewer, a quarter turn is to the right. */
  heading: number;
}
export interface Gait {
  /** His easy pace, units a second, and how fast he gets up to it. */
  pace: number;
  gather: number;
}

const N = 64;
const turnOf = (a: number) => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;

export class CatWalk {
  at: Spot;
  /** Units a second, as he is moving now. */
  speed = 0;
  private pts: [number, number][] = [];
  private len: number[] = [];
  private gone = 0;
  private held = 0;

  constructor(start: Spot) {
    this.at = { ...start };
  }

  get there(): boolean {
    return this.pts.length === 0;
  }

  /** Sets off for `to` after `hold` seconds: up off his haunches first. */
  go(to: Spot, hold = 0) {
    const a = this.at, d = Math.hypot(to.x - a.x, to.z - a.z);
    this.gone = 0;
    if (d < 0.05) return void (this.pts = []);
    // Going back on himself he swings wide, not round on his heel.
    const back = (1 - Math.cos(turnOf(Math.atan2(to.x - a.x, to.z - a.z) - a.heading))) / 2, reach = Math.max(2.4, d * (0.9 + back * 0.5));
    const [ax, az, bx, bz] = [Math.sin(a.heading) * reach, Math.cos(a.heading) * reach, Math.sin(to.heading) * reach, Math.cos(to.heading) * reach];
    this.pts = Array.from({ length: N + 1 }, (_, i) => {
      const u = i / N, u2 = u * u, u3 = u2 * u, p = 2 * u3 - 3 * u2 + 1, q = u3 - 2 * u2 + u, r = -2 * u3 + 3 * u2, s = u3 - u2;
      return [p * a.x + q * ax + r * to.x + s * bx, p * a.z + q * az + r * to.z + s * bz];
    });
    this.len = [0];
    for (let i = 1; i <= N; i++) this.len.push(this.len[i - 1]! + Math.hypot(this.pts[i]![0] - this.pts[i - 1]![0], this.pts[i]![1] - this.pts[i - 1]![1]));
    this.held = this.speed > 0.1 ? 0 : hold;
  }

  /** Moves him on by `dt` seconds. */
  step(dt: number, g: Gait) {
    if (this.there) return void (this.speed = 0);
    if (this.held > 0) return void (this.held -= dt);
    const total = this.len[N]!, left = total - this.gone;
    // He takes a bend slower than a straight.
    const bend = Math.abs(turnOf(this.on(Math.min(total, this.gone + 0.8))[2] - this.at.heading)) / 0.8, round = Math.max(0.35, 1.5 / Math.max(0.01, bend));
    this.speed = Math.min(g.pace, this.speed + g.gather * dt, Math.sqrt(2 * g.gather * left) + 0.12, Math.max(round, this.speed - 2 * g.gather * dt));
    this.gone = Math.min(total, this.gone + this.speed * dt);
    const [x, z] = this.on(this.gone), h = this.on(Math.min(total, this.gone + 0.05))[2];
    this.at = { x, z, heading: this.at.heading + turnOf(h - this.at.heading) };
    if (total - this.gone < 0.01) {
      this.pts = [];
      this.speed = 0;
    }
  }

  private on(s: number): [number, number, number] {
    let i = 1;
    while (i < N && this.len[i]! < s) i++;
    const a = this.pts[i - 1]!, b = this.pts[i]!, k = (s - this.len[i - 1]!) / Math.max(1e-6, this.len[i]! - this.len[i - 1]!);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, Math.atan2(b[0] - a[0], b[1] - a[1])];
  }
}
