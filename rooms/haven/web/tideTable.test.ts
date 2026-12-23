import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Waves } from "./tideTable.ts";

const height = (w: Waves, x: number, y: number) => THREE.DataUtils.fromHalfFloat((w.texture.image.data as Uint16Array)[(y * w.w + x) * 4]!);
const fog = (w: Waves, x: number, y: number) => THREE.DataUtils.fromHalfFloat((w.texture.image.data as Uint16Array)[(y * w.w + x) * 4 + 1]!);

describe("the island's water", () => {
  it("rings outward from a touch and goes still, so the light version can stop drawing", () => {
    const w = new Waves(120, 40);
    w.press(0.5, 0.5, 1, 3);
    for (let i = 0; i < 12; i++) w.step(1 / 60);
    expect(Math.abs(height(w, 68, 20))).toBeGreaterThan(0.001);
    let secs = 0;
    for (; w.energy >= 0.002 && secs < 20; secs += 1 / 60) w.step(1 / 60);
    expect(secs).toBeLessThan(12);
    expect(height(w, 60, 20)).toBe(0);
  });

  it("remembers where a piece has been until the fog is closed again", () => {
    const w = new Waves(120, 40);
    w.seen(0.25, 0.5, 8);
    expect(fog(w, 30, 20)).toBeGreaterThan(0.9);
    expect(fog(w, 90, 20)).toBe(0);
    w.forget();
    expect(fog(w, 30, 20)).toBe(0);
  });
});
