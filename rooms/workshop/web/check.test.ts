import { describe, expect, it } from "vitest";
import { bestTurn, boxOf, downTo, findings, gramsOf, looseEdges, measure, QUARTER, setDown, stlOf, times, UPRIGHT, type Vec3 } from "./check.ts";
import { read3mf, readObj, readStl } from "./readModel.ts";

const quad = (a: Vec3, b: Vec3, c: Vec3, d: Vec3) => [...a, ...b, ...c, ...a, ...c, ...d];
/** A solid box, faces outward. */
function brick(x: number, y: number, z: number, w: number, d: number, h: number): number[] {
  const X = x + w, Y = y + d, Z = z + h;
  return [
    ...quad([x, y, z], [x, Y, z], [X, Y, z], [X, y, z]),
    ...quad([x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]),
    ...quad([x, y, z], [X, y, z], [X, y, Z], [x, y, Z]),
    ...quad([x, Y, z], [x, Y, Z], [X, Y, Z], [X, Y, z]),
    ...quad([x, y, z], [x, y, Z], [x, Y, Z], [x, Y, z]),
    ...quad([X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z]),
  ];
}
const cube = Float32Array.from(brick(5, 5, 5, 20, 20, 20));
/** A table: a wide top on one thin leg. */
const table = Float32Array.from([...brick(-5, -5, 0, 10, 10, 40), ...brick(-40, -40, 40, 80, 80, 5)]);
const P2S = { x: 256, y: 256, z: 256 };

describe("the model check (#1366)", () => {
  it("measures a cube set down on the plate", () => {
    const t = setDown(cube, UPRIGHT, 2), m = measure(t);
    expect(boxOf(t).min).toEqual([-20, -20, 0]);
    expect(m.size).toEqual([40, 40, 40]);
    expect(m.volume).toBeCloseTo(64_000, 0);
    expect(m.area).toBeCloseTo(9600, 1);
    expect(m.contact).toBeCloseTo(1600, 1);
    expect(m.hanging).toBe(0);
  });

  it("finds what hangs, and the way up that doesn't", () => {
    const kinds = new Uint8Array(table.length / 9), m = measure(setDown(table, UPRIGHT, 1), kinds);
    expect(m.hanging).toBeCloseTo(6400, 0);
    expect([...kinds].filter((k) => k === 2)).toHaveLength(2);
    const after = measure(setDown(table, bestTurn(table), 1));
    expect(after.contact).toBeCloseTo(6400, 0);
    // Only the leg's own hidden end, inside the top.
    expect(after.hanging).toBeCloseTo(100, 0);
    // What already stands well is left alone.
    expect(bestTurn(cube)).toBe(UPRIGHT);
  });

  it("turns any side to face down", () => {
    for (const n of [[0, 0, 1], [0, 0, -1], [1, 0, 0], [0.6, 0, 0.8], [0, -0.6, 0.8]] as Vec3[]) {
      const m = downTo(n), z = m[6] * n[0] + m[7] * n[1] + m[8] * n[2];
      expect(z).toBeCloseTo(-1, 5);
    }
    expect(times(QUARTER.z, times(QUARTER.z, times(QUARTER.z, QUARTER.z)))).toEqual(UPRIGHT.map((v) => expect.closeTo(v, 9)));
  });

  it("counts open edges", () => {
    expect(looseEdges(cube)).toBe(0);
    expect(looseEdges(cube.slice(9))).toBe(3);
    expect(looseEdges(table)).toBe(0);
    expect(looseEdges(cube, 5)).toBeNull();
  });

  it("says what matters for the P2S, in words", () => {
    const of = (t: Float32Array, scale = 1) => Object.fromEntries(findings(measure(setDown(t, UPRIGHT, scale)), looseEdges(t), P2S, "P2S").map((f) => [f.id, f]));
    expect(Object.values(of(cube)).every((f) => f.ok)).toBe(true);
    expect(of(cube, 20).fit).toMatchObject({ ok: false, grave: true, text: expect.stringContaining("144 mm too wide, 144 mm too deep, 144 mm too tall") });
    expect(of(table).hang).toMatchObject({ ok: false, title: "Needs supports" });
    expect(of(cube.slice(9)).closed!.ok).toBe(false);
    expect(of(cube, 0.05).size!.grave).toBe(true);
    expect(of(Float32Array.from(brick(0, 0, 0, 5, 20, 120))).tall!.ok).toBe(false);
  });

  it("guesses the filament between a shell and a solid block", () => {
    const m = measure(cube), g = gramsOf(m);
    expect(g).toBeGreaterThan((m.volume / 1000) * 1.24 * 0.15);
    expect(g).toBeLessThan((m.volume / 1000) * 1.24);
    expect(gramsOf(m, "PETG HF")).toBeGreaterThan(g);
  });
});

describe("reading a file", () => {
  it("reads back its own STL, and a text one", () => {
    expect([...readStl(stlOf(cube))]).toEqual([...cube]);
    const text = "solid x\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1e1 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid x" + " ".repeat(80);
    expect([...readStl(new TextEncoder().encode(text).buffer as ArrayBuffer)]).toEqual([0, 0, 0, 10, 0, 0, 0, 10, 0]);
    expect(() => readStl(new ArrayBuffer(10))).toThrow("no shape");
  });

  it("stands an OBJ up", () => {
    expect([...readObj("v 0 0 0\nv 1 0 0\nv 0 2 0\nf 1/1 2/2 -1/3\n")]).toEqual([0, -0, 0, 1, -0, 0, 0, -0, 2]);
  });

  it("follows a Bambu Studio project into its part files", () => {
    const part = `<model unit="millimeter"><resources><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="1" y="0" z="0"/><vertex x="0" y="1" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object></resources></model>`;
    const main = `<model unit="millimeter"><resources><object id="8" type="model"><components><component p:path="/3D/Objects/a.model" objectid="1" transform="2 0 0 0 2 0 0 0 2 0 0 5"/></components></object></resources><build><item objectid="8" transform="1 0 0 0 1 0 0 0 1 10 0 0" printable="1"/><item objectid="8" printable="0"/></build></model>`;
    expect([...read3mf({ "3D/3dmodel.model": main, "3D/Objects/a.model": part })]).toEqual([10, 0, 5, 12, 0, 5, 10, 2, 5]);
    expect(() => read3mf({})).toThrow("sliced print code");
  });
});
