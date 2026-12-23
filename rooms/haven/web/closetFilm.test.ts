import { describe, expect, it } from "vitest";
import { picksOf, unlike, type Sample } from "./closetFilm.ts";

const DOOR = 200;
/** A garment in the middle third of the frame, on a pale door. */
const sig = (shade: number | null, drift = 0) => Float32Array.from({ length: 432 }, (_, i) => {
  const cell = Math.floor(i / 3);
  const [x, y] = [cell % 12, Math.floor(cell / 12)];
  return (shade !== null && x > 3 && x < 9 && y > 2 && y < 10 ? shade : DOOR) + drift;
});
/** Holds each shade still, with fast swaps between; four looks a second. */
function film(shades: Array<number | null>, { hold = 8, swap = 4, shake = 2 } = {}): Sample[] {
  const out: Sample[] = [];
  const add = (move: number, sharp: number, s: Float32Array) => out.push({ t: out.length * 0.25, move, sharp, sig: s });
  for (const s of shades) {
    for (let i = 0; i < swap; i++) add(26, 40, sig(120, i * 5));
    for (let i = 0; i < hold; i++) add(i ? shake : 26, i === 5 ? 300 : 200, sig(s, i % 2));
  }
  return out;
}

describe("pieces from a video", () => {
  it("takes the sharpest look at each piece held still", () => {
    const got = picksOf(film([20, 90, 150]));
    expect(got.map((p) => p.t)).toEqual([9 * 0.25, 21 * 0.25, 33 * 0.25]);
    expect(got.some((p) => p.bare)).toBe(false);
  });
  it("still finds them when the phone is hand-held", () => expect(picksOf(film([20, 90, 150, 40], { shake: 7 }))).toHaveLength(4));
  it("keeps one pick when a piece is nudged mid-hold", () => {
    const f = film([20], { hold: 12 });
    f[9]!.move = 22;
    expect(picksOf([...film([90]), ...f.map((s) => ({ ...s, t: s.t + 3 }))])).toHaveLength(2);
  });
  it("tells a slow swap by the picture, not the movement", () => {
    const f = [20, 150].flatMap((s) => Array.from({ length: 8 }, () => s)).map((s, i) => ({ t: i * 0.25, move: 3, sharp: 100, sig: sig(s) }));
    expect(picksOf(f)).toHaveLength(2);
  });
  it("marks the bare door that keeps coming back", () => {
    const got = picksOf(film([20, null, 90, null, 150, null]));
    expect(got.map((p) => p.bare)).toEqual([false, true, false, true, false, true]);
  });
  it("has nothing to say about an empty video", () => expect(picksOf([])).toEqual([]));
  it("sees a garment that fills part of the frame", () => {
    expect(unlike(sig(90), sig(90, 1))).toBeLessThan(2);
    expect(unlike(sig(90), sig(140))).toBeGreaterThan(40);
  });
});
