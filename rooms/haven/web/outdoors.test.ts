import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { dayLevel, glowLevel, moonAt, sunAt, toward } from "@ceo/engine/web/home/daylight.ts";
import { flashAt } from "@ceo/engine/web/home/outside.ts";
import { Falling, outdoors } from "./skyFx.ts";
import { along, DRIVE_MS, LiveVacuum, wayTo } from "./vacuumLive.ts";

/** What the living house draws (#1358): the moon and the light, what falls and where, and the vacuum's drive. */

const deg = (r: number) => (r * 180) / Math.PI;

describe("the sky's own clock", () => {
  it("puts the full moon opposite the sun and the new moon beside it", () => {
    const apart = (when: Date) => {
      const a = toward(sunAt(when)), b = toward(moonAt(when));
      return deg(Math.acos(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
    };
    // Full moon 2026-12-24 01:28 UTC; new moon 2026-12-09 00:52 UTC.
    expect(apart(new Date("2026-12-24T01:28:00Z"))).toBeGreaterThan(172);
    expect(apart(new Date("2026-12-09T00:52:00Z"))).toBeLessThan(8);
  });

  it("has north up the plan and east to its right", () => {
    expect(toward({ alt: 0, az: 0 })[2]).toBeCloseTo(-1);
    expect(toward({ alt: 0, az: Math.PI / 2 })[0]).toBeCloseTo(1);
  });

  it("is warm only near the horizon", () => {
    expect(glowLevel(0)).toBeGreaterThan(0.7);
    expect(glowLevel(Math.PI / 6)).toBe(0);
    expect(glowLevel(-Math.PI / 6)).toBe(0);
    expect(dayLevel(Math.PI / 6)).toBe(1);
  });
});

describe("the weather", () => {
  const falling = () => new Falling([0, 0], -10, [{ x0: -1, z0: -1, x1: 1, z1: 1 }], true);

  it("draws nothing in dry weather, and more the harder it comes down", () => {
    const f = falling();
    f.update(0, 0, 0, [0, 0], 1, 0.001);
    expect(f.mesh.visible).toBe(false);
    f.update(0, 0.2, 0, [0, 0], 1, 0.001);
    const light = f.mesh.geometry.instanceCount;
    expect(f.mesh.visible).toBe(true);
    f.update(0, 1, 0, [0, 0], 1, 0.001);
    expect(f.mesh.geometry.instanceCount).toBeGreaterThan(light);
    expect(f.mesh.geometry.instanceCount).toBeLessThanOrEqual(1600);
  });

  it("shares sleet between rain and snow", () => {
    const f = falling();
    f.update(0, 0.3, 0.3, [0, 0], 1, 0.001);
    const u = f.mesh.material.uniforms;
    expect(u.uRain!.value).toBeCloseTo(u.uSnow!.value);
  });

  it("flashes softly and rarely, never a strobe", () => {
    let starts = 0, was = 0, most = 0;
    for (let t = 0; t < 600; t += 0.01) {
      const v = flashAt(t);
      if (v > 0 && was === 0) starts++;
      was = v;
      most = Math.max(most, v);
    }
    expect(starts).toBeLessThanOrEqual(30);
    expect(starts).toBeGreaterThan(20);
    expect(most).toBeLessThanOrEqual(1);
  });
});

describe("the vacuum's drive", () => {
  it("goes on along the path it really took", () => {
    const path: [number, number][] = [[0, 0], [100, 0], [100, 100], [0, 100]];
    expect(wayTo([98, 2], path, [10, 100])).toEqual([[98, 2], [100, 100], [0, 100], [10, 100]]);
    // Nowhere near its path: straight there.
    expect(wayTo([500, 500], path, [10, 100])).toEqual([[500, 500], [10, 100]]);
  });

  it("finds the point and the heading part of the way", () => {
    const way: [number, number][] = [[0, 0], [100, 0], [100, 100]];
    expect(along(way, 0.75)).toEqual({ at: [100, 50], dir: [0, 1], ahead: 0 });
    expect(along(way, 0.25)).toEqual({ at: [50, 0], dir: [1, 0], ahead: 1 });
  });

  const vac = (reduce = false) => {
    const robot = new THREE.Object3D();
    return { robot, v: new LiveVacuum(robot, [0, 0], 0, (p) => [p[0] / 100, p[1] / 100], 0.01, reduce) };
  };

  it("drives out from the dock, arrives, and comes home", () => {
    const { v } = vac();
    v.set({ path: [[0, 0], [100, 0]], at: [200, 0] }, 0);
    v.step(DRIVE_MS / 2, 0.016);
    expect(v.at[0]).toBeCloseTo(100);
    v.step(DRIVE_MS, 0.016);
    expect(v.at).toEqual([200, 0]);
    v.set(null, DRIVE_MS);
    expect(v.away).toBe(false);
    v.step(DRIVE_MS * 2, 0.016);
    expect(v.at).toEqual([0, 0]);
  });

  it("with reduced motion is simply where it was reported, and settles", () => {
    const { v } = vac(true);
    v.set({ path: [[0, 0]], at: [200, 0] }, 0);
    expect(v.at).toEqual([200, 0]);
    expect(v.step(1, 0.016)).toBe(false);
  });

  it("is not drawn while it is out and nothing says where", () => {
    const { robot, v } = vac();
    v.set(null, 0, true);
    expect(robot.visible).toBe(false);
    v.set(null, 1);
    expect(robot.visible).toBe(true);
  });
});

describe("the weather on the block", () => {
  // The hold-back he asked for (#1076) lives in the block's own shader hook; the weather's hook once replaced it.
  it("keeps what the material already does, and does it last", () => {
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
    mat.onBeforeCompile = (sh) => void (sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "HELD_BACK\n#include <opaque_fragment>"));
    mat.customProgramCacheKey = () => "held";
    outdoors(new THREE.Mesh(new THREE.BoxGeometry(), mat), [0, 0]);
    const sh = { uniforms: {}, vertexShader: "#include <common>\n#include <project_vertex>", fragmentShader: "#include <common>\n#include <opaque_fragment>" };
    mat.onBeforeCompile(sh as never, null as never);
    expect(sh.fragmentShader.indexOf("uFog*")).toBeGreaterThan(0);
    expect(sh.fragmentShader.indexOf("HELD_BACK")).toBeGreaterThan(sh.fragmentShader.indexOf("uFog*"));
    expect(mat.customProgramCacheKey()).toContain("held");
  });
});
