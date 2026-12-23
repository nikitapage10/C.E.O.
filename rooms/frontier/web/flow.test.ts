import { describe, expect, it } from "vitest";
// @ts-expect-error the engine is plain JavaScript
import { jams } from "./engine/flow.js";
import { delay, squares } from "./engine/delay.js";

/** A square in TomTom's shape: a "Traffic flow" layer of lines, with doubles, words and true/false. */
const v = (n: number): number[] => (n < 128 ? [n] : [(n % 128) + 128, ...v(Math.floor(n / 128))]);
const part = (f: number, b: number[]) => [...v(f * 8 + 2), ...v(b.length), ...b];
const word = (s: string) => [...new TextEncoder().encode(s)];
const zig = (n: number) => (n < 0 ? -2 * n - 1 : 2 * n);
type P = Record<string, number | string | boolean>;
function square(list: Array<{ p: P; line: Array<[number, number]> }>): ArrayBuffer {
  const keys: string[] = [], vals: number[][] = [], feats: number[][] = [];
  for (const { p, line } of list) {
    const tags = Object.entries(p).flatMap(([k, x]) => {
      if (!keys.includes(k)) keys.push(k);
      vals.push(typeof x === "string" ? part(1, word(x)) : typeof x === "boolean" ? [7 * 8, +x] : [3 * 8 + 1, ...new Uint8Array(new Float64Array([x]).buffer)]);
      return [keys.indexOf(k), vals.length - 1];
    });
    let at = [0, 0];
    const step = (q: [number, number]) => { const d = [zig(q[0] - at[0]!), zig(q[1] - at[1]!)]; at = q; return d; };
    const geo = [9, ...step(line[0]!), (line.length - 1) * 8 + 2, ...line.slice(1).flatMap(step)];
    feats.push([...part(2, tags.flatMap(v)), 24, 2, ...part(4, geo.flatMap(v))]);
  }
  const layer = [...part(1, word("Traffic flow")), ...feats.flatMap((f) => part(2, f)), ...keys.flatMap((k) => part(3, word(k))), ...vals.flatMap((x) => part(4, x)), 120, 2];
  return new Uint8Array(part(3, layer)).buffer;
}
const line: Array<[number, number]> = [[100, 100], [400, 100]];

describe("live traffic on the map", () => {
  it("draws only the slow streets, and packs the cars closer where it stands", () => {
    const one = (traffic_level: number) => jams(square([{ p: { traffic_level, road_type: "Major road", traffic_road_coverage: "one_side" }, line }]), { y: 3107, small: false }) as { n: number; road: Float32Array; RI: Uint16Array; RP: Float32Array };
    expect(one(0.95).n).toBe(0);
    expect(one(0.95).road).toHaveLength(0);
    const slow = one(0.6), heavy = one(0.2);
    expect(slow.RI).toHaveLength(6);
    expect(heavy.road.length).toBeGreaterThan(slow.road.length);
    expect(Math.floor(heavy.RP[3]! / 2)).toBe(5);
    expect(Math.floor(slow.RP[3]! / 2)).toBe(6);
  });
  it("goes both ways where TomTom says so, and puts no cars on a closed street", () => {
    const of = (p: P) => jams(square([{ p: { traffic_level: 0.3, road_type: "Local road", ...p }, line }]), { y: 3107, small: false }) as { road: Float32Array; n: number };
    expect(of({ traffic_road_coverage: "full" }).road.length).toBe(2 * of({ traffic_road_coverage: "one_side" }).road.length);
    expect(of({ road_closure: true })).toMatchObject({ n: 1, road: new Float32Array(0) });
  });
  it("takes an empty square", () => expect((jams(new ArrayBuffer(0), { y: 1, small: true }) as { n: number }).n).toBe(0));

  it("knows what traffic adds to a drive, and only going the same way", () => {
    const n = 2 ** 13, X = 1707, Y = 3107;
    const at = (x: number, y: number): [number, number] => [((X + x / 4096) / n) * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - (2 * (Y + y / 4096)) / n))) * 180) / Math.PI];
    const there = [at(150, 100), at(350, 100)], back = [...there].reverse();
    expect(squares(there)).toEqual({ z: 13, ids: [`${X}/${Y}`] });
    const tell = (p: P, way: Array<[number, number]>) => delay(way, 13, [[`${X}/${Y}`, square([{ p: { traffic_level: 0.5, road_type: "Major road", ...p }, line }])]]);
    expect(tell({ traffic_road_coverage: "one_side" }, there).times).toBeCloseTo(2);
    expect(tell({ traffic_road_coverage: "one_side" }, back)).toEqual({ times: 1, known: 0 });
    expect(tell({ traffic_road_coverage: "full" }, back).times).toBeCloseTo(2);
  });
});
