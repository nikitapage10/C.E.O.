import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { decide } from "../../../../api/_site/gate.js";
import { ISLAND_IN } from "../islandSize.ts";
import { mirrored, onIsland, plainFit, readFit, screenToIsland, sound, turned, type Fit } from "./fit.ts";
import { KOI, Pond } from "./koi.ts";
import { sceneOf, TABLE_SCENES } from "./scenes.ts";

const A = ISLAND_IN.long / ISLAND_IN.deep;
const crooked: Fit = [[0.12, 0.9], [0.83, 0.97], [0.95, 0.2], [0.05, 0.08]];
const ISLAND = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;

describe("the fit", () => {
  it("puts each corner of the island on its spot, however the projector throws it", () => {
    for (const f of [crooked, mirrored(crooked), turned(crooked), turned(turned(mirrored(crooked))), plainFit(A, 1920, 1080), plainFit(A, 390, 844)]) {
      const m = screenToIsland(f);
      ISLAND.forEach((to, i) => {
        const [u, v] = onIsland(m, ...f[i]!);
        expect(u).toBeCloseTo(to[0], 6);
        expect(v).toBeCloseTo(to[1], 6);
      });
      // The shader divides by this: it must not change sign inside the picture.
      const mid = f.reduce((s, p) => [s[0]! + p[0] / 4, s[1]! + p[1] / 4], [0, 0]);
      expect(m[2]! * mid[0]! + m[5]! * mid[1]! + m[8]!).toBeGreaterThan(0);
    }
  });

  it("fills the screen at the island's own shape", () => {
    const f = plainFit(A, 1920, 1080);
    expect(((f[1][0] - f[0][0]) * 1920) / ((f[0][1] - f[3][1]) * 1080)).toBeCloseTo(A, 6);
    expect(f[1][0] - f[0][0]).toBeCloseTo(1, 6);
  });

  it("four turns and two mirrors come back round", () => {
    expect(turned(turned(turned(turned(crooked))))).toEqual(crooked);
    expect(mirrored(mirrored(crooked))).toEqual(crooked);
  });

  it("won't take a folded picture, or a kept fit that isn't one", () => {
    expect(sound(crooked)).toBe(true);
    expect(sound([crooked[1], crooked[0], crooked[2], crooked[3]])).toBe(false);
    const kept = (v: string | null) => readFit({ getItem: () => v });
    expect(kept(JSON.stringify(crooked))).toEqual(crooked);
    for (const v of [null, "{", "[]", "[[0,0],[0,0],[0,0],[0,0]]", '[[0,0],[1,"x"],[1,1],[0,1]]']) expect(kept(v)).toBeNull();
  });
});

describe("the koi", () => {
  it("stay in the pond, and dart from a finger", () => {
    let n = 0;
    const pond = new Pond(A, () => (n = (n * 16807 + 11) % 2147483647) / 2147483647);
    for (let i = 0; i < 6000; i++) {
      if (i % 700 === 0) pond.touch(A / 2, 0.5);
      pond.step(1 / 30, i / 30);
      for (const k of pond.koi) if (!(k.x > 0.02 && k.x < A - 0.02 && k.y > 0.02 && k.y < 0.98)) throw new Error(`a koi left the pond at ${k.x}, ${k.y}`);
    }
    expect(pond.koi).toHaveLength(KOI);
    const k = pond.koi[0]!, was = Math.max(...pond.koi.map((f) => f.speed));
    pond.touch(k.x + 0.05, k.y);
    for (let i = 0; i < 12; i++) pond.step(1 / 30, 200 + i / 30);
    expect(k.speed).toBeGreaterThan(was);
  });
});

describe("the links", () => {
  it("open one scene each with no sign-in, on the page that loads nothing else", () => {
    const ctx = { env: {}, state: { on: true } } as unknown as Parameters<typeof decide>[1];
    const conf = JSON.parse(readFileSync("apps/world/public/staticwebapp.config.json", "utf8")) as { routes: { route: string; rewrite?: string }[] };
    for (const route of ["/island", "/island/*"]) expect(conf.routes.find((r) => r.route === route)?.rewrite).toBe("/island.html");
    expect(new Set(TABLE_SCENES.map((s) => s.key)).size).toBe(TABLE_SCENES.length);
    for (const s of TABLE_SCENES) {
      expect(s.key).toMatch(/^[a-z]+$/);
      expect(sceneOf(s.key)).toBe(s);
      expect(decide(new Request(`https://ceo.nikita.page/island/${s.key}`), ctx)).toMatchObject({ allow: true, why: "static" });
    }
  });
});
