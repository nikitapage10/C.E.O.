import { layers } from "./tiles.js";
/*
 * What live traffic does to a drive (#1381): each stretch of the way is matched to the street TomTom measured there,
 * going the same way, and takes as much longer as that street is slower than empty.
 */
const AT = "/api/frontier-traffic";
const E = 4096;
const NEAR = 22; // metres a measured street may lie from the way
const MOST = 12; // squares one drive may ask for

const merc = ([lng, lat]) => [(lng + 180) / 360, 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / 2 / Math.PI];

/** The squares a way crosses, close in while it is short, further out when it is long. */
export function squares(path) {
  for (const z of [13, 11, 9, 7]) {
    const n = 2 ** z,
      ids = new Set();
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [merc(path[i - 1]), merc(path[i])],
        k = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * n * 4) + 1;
      for (let j = 0; j <= k; j++) ids.add(`${Math.floor((a[0] + ((b[0] - a[0]) * j) / k) * n)}/${Math.floor((a[1] + ((b[1] - a[1]) * j) / k) * n)}`);
    }
    if (ids.size <= MOST) return { z, ids: [...ids] };
  }
  return null;
}

/** How many times longer the way takes now than when empty, and the share of it that is measured. bufs: square number to its bytes. */
export function delay(path, z, bufs) {
  const n = 2 ** z,
    m = (40075016.7 * Math.cos((path[0][1] * Math.PI) / 180)) / n, // metres in one square
    cell = 60 / m,
    grid = new Map(),
    key = (x, y) => `${Math.floor(x / cell)}/${Math.floor(y / cell)}`;
  for (const [id, buf] of bufs) {
    const [X, Y] = id.split("/").map(Number);
    for (const f of layers(buf, ["Traffic flow"])["Traffic flow"] || []) {
      const level = f.p.traffic_level;
      if (f.p.road_closure || !(level > 0)) continue;
      for (const r of f.rings)
        for (let i = 1; i < r.length; i++) {
          const a = [X + r[i - 1][0] / E, Y + r[i - 1][1] / E],
            b = [X + r[i][0] / E, Y + r[i][1] / E],
            l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!l) continue;
          const s = { a, l, u: [(b[0] - a[0]) / l, (b[1] - a[1]) / l], level, both: f.p.traffic_road_coverage === "full" };
          const seen = new Set();
          for (let j = 0, k = Math.ceil(l / cell); j <= k; j++) seen.add(key(a[0] + s.u[0] * l * (j / k), a[1] + s.u[1] * l * (j / k)));
          for (const c of seen) grid.has(c) ? grid.get(c).push(s) : grid.set(c, [s]);
        }
    }
  }
  let all = 0,
    known = 0,
    took = 0;
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]].map((p) => merc(p).map((v) => v * n)),
      l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!l) continue;
    const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l],
      k = Math.max(1, Math.round((l * m) / 40));
    for (let j = 0; j < k; j++) {
      const p = [a[0] + (u[0] * l * (j + 0.5)) / k, a[1] + (u[1] * l * (j + 0.5)) / k],
        cx = Math.floor(p[0] / cell),
        cy = Math.floor(p[1] / cell),
        w = l / k;
      let best = NEAR / m,
        hit = null;
      for (let x = cx - 1; x <= cx + 1; x++)
        for (let y = cy - 1; y <= cy + 1; y++)
          for (const s of grid.get(`${x}/${y}`) || []) {
            const turn = u[0] * s.u[0] + u[1] * s.u[1];
            if ((s.both ? Math.abs(turn) : turn) < 0.8) continue;
            const v = [p[0] - s.a[0], p[1] - s.a[1]],
              t = Math.max(0, Math.min(s.l, v[0] * s.u[0] + v[1] * s.u[1])),
              d = Math.hypot(v[0] - s.u[0] * t, v[1] - s.u[1] * t);
            if (d < best) [best, hit] = [d, s];
          }
      all += w;
      took += hit ? w / Math.max(0.12, Math.min(1, hit.level)) : w;
      if (hit) known += w;
    }
  }
  return all ? { times: took / all, known: known / all } : { times: 1, known: 0 };
}

/** The same, asked of the Desk's own server. Null when traffic can't be had, or covers too little of the way to say. */
export async function slowed(path) {
  const s = squares(path);
  if (!s) return null;
  const bufs = await Promise.all(
    s.ids.map(async (id) => {
      const [x, y] = id.split("/"),
        r = await fetch(`${AT}?z=${s.z}&x=${x}&y=${y}`);
      if (!r.ok) throw r.status;
      return [id, await r.arrayBuffer()];
    }),
  );
  const d = delay(path, s.z, bufs);
  return d.known >= 0.5 ? d.times : null;
}
