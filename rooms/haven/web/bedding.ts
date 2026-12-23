import * as THREE from "three";
import { RISE } from "./style.ts";

/*
 * Cloth for the bed: shapes with a hang and a few creases, where blocks looked like blocks. Drawn in the house's units,
 * heights already pressed by RISE as every model's are (house.ts stretches them back), the texture in real units.
 */

function cloth(cols: number, rows: number, at: (u: number, v: number) => [x: number, y: number, z: number, s: number, t: number], under = false): THREE.BufferGeometry {
  const p: number[] = [], uv: number[] = [], i: number[] = [], n = cols + 1;
  for (let r = 0; r <= rows; r++)
    for (let c = 0; c <= cols; c++) {
      const [x, y, z, s, t] = at(c / cols, r / rows);
      p.push(x, y / RISE, z);
      uv.push(s, t);
      if (r && c) {
        const d = r * n + c, a = d - n - 1;
        if (under) i.push(a, a + 1, d, a, d, d - 1);
        else i.push(a, d, a + 1, a, d - 1, d);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(i);
  g.computeVertexNormals();
  return g;
}

/**
 * A cover laid across a mattress `wide`, from `z0` (the foot, where it hangs over if `foot`) to `z1`, hanging `drop` down its sides. Its
 * middle is at height 0; `puff` is how full it is.
 */
export function drape(wide: number, z0: number, z1: number, drop: number, puff: number, foot = true): THREE.BufferGeometry {
  const hang = foot ? drop : 0, across = wide + drop * 2, long = z1 - z0 + hang, bend = 0.03;
  /** How far down something is once it is `e` past an edge: round the edge first, then straight. */
  const fall = (e: number) => (e <= 0 ? 0 : e < bend ? (e * e) / (2 * bend) : e - bend / 2);
  return cloth(44, foot ? 36 : 8, (u, v) => {
    const s = (u - 0.5) * across, t = v * long, z = z0 - hang + t, side = Math.sign(s), ex = Math.abs(s) - (wide / 2 - bend), ez = foot ? z0 + bend - z : 0;
    // Down the sides it falls in loose folds, deeper toward the hem.
    const low = Math.max(fall(ex), fall(ez)), k = Math.min(1, low / drop), fold = k * 0.013 * Math.sin((ex > ez ? z : s) * 46 + Math.sin(z * 11) * 1.4);
    const flat = (1 - k) * (0.6 * puff * (Math.sin(s * 5.1 + z * 3.3) * Math.sin(z * 6.7 - s * 2.2)) + 0.3 * puff * Math.sin(s * 13 + z * 8 + Math.sin(z * 9)));
    const x = ex > 0 ? side * (wide / 2 - bend + Math.min(ex, bend * 0.9) + 0.027 + fold) : s, zz = ez > 0 ? z0 + bend - Math.min(ez, bend * 0.9) - 0.027 - (ez > ex ? fold : 0) : z;
    return [x, puff + flat - low, zz, s, t];
  });
}

/** A pillow lying at the origin, `w` by `d` and `h` thick: full in the middle, thin at the seam, its corners drawn out. */
export function pillow(w: number, d: number, h: number): THREE.BufferGeometry[] {
  return [1, -1].map((side) => cloth(16, 12, (u, v) => {
    const a = u * 2 - 1, b = v * 2 - 1, full = Math.pow((1 - Math.abs(a) ** 4) * (1 - Math.abs(b) ** 4), 0.42);
    return [(a * w * (1 - 0.035 * (1 - b * b))) / 2, side * (h / 2) * full * (1 + 0.1 * Math.sin(a * 5 + b * 3)), (b * d * (1 - 0.045 * (1 - a * a))) / 2, a * w, b * d];
  }, side < 0));
}
