import { Bone, Group, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { MYSHKA_BONES as B, MyshkaRig } from "./myshkaPose.ts";

/** His skeleton's joints at rest, measured from the model: along him, and up. */
function cat() {
  const model = new Group(), all = new Map<string, Bone>(), at = new Map<string, [number, number, number]>();
  const chain = (parent: string | null, names: readonly string[], spots: readonly [number, number, number][]) =>
    names.forEach((n, i) => {
      const b = new Bone(), from = i ? names[i - 1]! : parent, p = from ? at.get(from)! : [0, 0, 0], s = spots[Math.min(i, spots.length - 1)]!;
      b.name = n;
      b.position.set(s[0] - p[0]!, s[1] - p[1]!, s[2] - p[2]!);
      at.set(n, s);
      all.set(n, b);
      (from ? all.get(from)! : model).add(b);
    });
  chain(null, [B.root, B.hips, B.spine1, B.spine2, B.chest, B.chest2, B.shoulders, B.neck1, B.neck2, B.head], [[0, 0.94, -0.3], [0, 1.01, -0.24], [0, 0.82, 0.16], [0, 0.78, 0.25], [0, 0.86, 0.37], [0, 0.94, 0.68], [0, 1.03, 0.68], [0, 1.18, 0.91], [0, 1.21, 0.93], [0, 1.39, 1.07]]);
  for (const [s, fore, hind] of [[1, B.foreL, B.hindL], [-1, B.foreR, B.hindR]] as const) {
    const x = 0.12 * s;
    chain(B.shoulders, fore, [[x, 0.93, 0.68], [x, 0.58, 0.83], [x, 0.58, 0.74], [x, 0.25, 0.77], [x, 0.1, 0.78], [x, 0.07, 0.81]]);
    chain(B.hips, hind, [[x, 0.94, -0.3], [x, 0.54, -0.37], [x, 0.31, -0.69], [x, 0.09, -0.7], [x, 0.06, -0.66]]);
  }
  chain(B.hips, B.tail, [[0, 1, -0.5], [0, 0.9, -0.7], [0, 0.7, -0.8], [0, 0.5, -0.95], [0, 0.35, -1.1], [0, 0.2, -1.2]]);
  const rig = new MyshkaRig(model, []), spot = (n: string) => all.get(n)!.getWorldPosition(new Vector3());
  let t = 0;
  return {
    spot,
    go(speed: number, seconds: number, seen?: () => void) {
      for (let i = 0; i < seconds * 120; i++) {
        rig.update(speed ? "walk" : "idle", (t += 1 / 120), 1 / 120, speed);
        model.updateMatrixWorld(true);
        seen?.();
      }
    },
  };
}

describe("Myshka's legs", () => {
  it("stands with each paw under its own shoulder or hip", () => {
    const c = cat();
    c.go(0, 3);
    for (const [leg, ball] of [[B.foreL, 4], [B.foreR, 4], [B.hindL, 3], [B.hindR, 3]] as const) {
      expect(Math.abs(c.spot(leg[ball]!).z - c.spot(leg[0]).z)).toBeLessThan(0.3);
      expect(c.spot(leg[ball]!).y).toBeCloseTo(ball === 4 ? 0.1 : 0.09, 1);
    }
  });

  it.each([0.8, 1.3, 1.9, 2.8])("walking at %f, a paw reaches ahead of the shoulder, leaves behind it, and never slides while it is down", (speed) => {
    const c = cat();
    c.go(speed, 3);
    let ahead = -9, behind = 9, was: Vector3 | null = null;
    const slid: number[] = [];
    c.go(speed, 3, () => {
      const p = c.spot(B.foreL[4]), top = c.spot(B.foreL[0]);
      ahead = Math.max(ahead, p.z - top.z);
      behind = Math.min(behind, p.z - top.z);
      if (was && p.y < 0.104 && was.y < 0.104) slid.push(Math.abs((was.z - p.z) * 120 - speed));
      was = p;
    });
    expect(ahead).toBeGreaterThan(0.25);
    expect(behind).toBeLessThan(-0.05);
    slid.sort((a, b) => a - b);
    expect(slid.length).toBeGreaterThan(60);
    expect(slid[Math.floor(slid.length * 0.9)]!).toBeLessThan(speed * 0.12);
  });
});
