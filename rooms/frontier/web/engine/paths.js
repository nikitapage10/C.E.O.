import { layers } from "./tiles.js";
/*
 * Frontier's way finder (#1381), off the main thread: a drive between two points over the open map's own streets, worked
 * out here, so neither end of a trip is ever sent to a routing service. Near trips read every street (zoom 14), longer ones
 * the bigger streets only. No turn bans and no traffic, so the time is "about".
 */
const E = 4096;
const KMH = { motorway: 98, trunk: 72, primary: 46, secondary: 40, tertiary: 35, minor: 26, service: 12, motorway_construction: 0 };
const kept = new Map(); // squares already read, by address
const world = (p, n) => [((p[0] + 180) / 360) * n * E, ((1 - Math.asinh(Math.tan((p[1] * Math.PI) / 180)) / Math.PI) / 2) * n * E];

async function square(url, z, x, y) {
  const at = url.replace("{z}", z).replace("{x}", x).replace("{y}", y);
  if (!kept.has(at)) {
    const got = fetch(at).then(async (r) => {
      if (!r.ok && r.status !== 404 && r.status !== 204) throw Error(r.status);
      const buf = r.status === 200 ? await r.arrayBuffer() : new ArrayBuffer(0);
      return (layers(buf, ["transportation"]).transportation || []).filter((f) => f.type === 2 && KMH[f.p.class]);
    });
    kept.set(at, got);
    got.catch(() => kept.delete(at));
    if (kept.size > 160) kept.delete(kept.keys().next().value);
  }
  return kept.get(at);
}
// the piece of a street inside its square, so two squares never both hold it
function inside(a, b) {
  let t0 = 0,
    t1 = 1;
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0]], [dx, E - a[0]], [-dy, a[1]], [dy, E - a[1]]]) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
      if (t0 > t1) return null;
    }
  }
  return [t0 ? [a[0] + dx * t0, a[1] + dy * t0] : a, t1 < 1 ? [a[0] + dx * t1, a[1] + dy * t1] : b];
}
async function find({ url, a, b }) {
  const rad = Math.PI / 180,
    cos = Math.cos(((a[1] + b[1]) / 2) * rad),
    km = Math.hypot((a[0] - b[0]) * 111.32 * cos, (a[1] - b[1]) * 110.6);
  if (km > 95) return { km, far: true };
  const z = km < 8 ? 14 : km < 26 ? 13 : 12,
    n = 2 ** z,
    A = world(a, n),
    B = world(b, n),
    m = (40075.0167 * cos) / n / E, // km in one unit
    D = Math.hypot(A[0] - B[0], A[1] - B[1]);
  // the squares in a long oval round both ends
  const list = [],
    room = D * 1.22 + E * 1.9;
  for (let x = Math.floor((Math.min(A[0], B[0]) - room) / E); x <= (Math.max(A[0], B[0]) + room) / E; x++)
    for (let y = Math.floor((Math.min(A[1], B[1]) - room) / E); y <= (Math.max(A[1], B[1]) + room) / E; y++) {
      const c = [(x + 0.5) * E, (y + 0.5) * E];
      if (Math.hypot(c[0] - A[0], c[1] - A[1]) + Math.hypot(c[0] - B[0], c[1] - B[1]) < room) list.push([x, y]);
    }
  const got = await Promise.all(list.map(([x, y]) => square(url, z, ((x % n) + n) % n, y).catch(() => [])));

  /* every street in pieces */
  const nx = [],
    ny = [],
    ids = new Map(),
    node = (x, y) => {
      // squares agree on a crossing to within a unit or two
      const X = Math.round(x / 2),
        Y = Math.round(y / 2);
      for (let i = -1; i < 2; i++)
        for (let j = -1; j < 2; j++) {
          const id = ids.get((X + i) * 67108864 + Y + j);
          if (id !== undefined) return id;
        }
      ids.set(X * 67108864 + Y, nx.length);
      nx.push(x);
      ny.push(y);
      return nx.length - 1;
    };
  const seg = [];
  got.forEach((fs, i) => {
    const [sx, sy] = list[i];
    for (const f of fs) {
      const kmh = f.p.ramp ? Math.min(52, KMH[f.p.class]) : KMH[f.p.class],
        level = f.p.brunnel === "bridge" ? 1 + (+f.p.layer || 1) : f.p.brunnel === "tunnel" ? -1 - Math.abs(+f.p.layer || 1) : 0;
      for (const r of f.rings)
        for (let k = 1; k < r.length; k++) {
          const c = inside(r[k - 1], r[k]);
          if (!c) continue;
          const p = node(c[0][0] + sx * E, c[0][1] + sy * E),
            q = node(c[1][0] + sx * E, c[1][1] + sy * E);
          if (p !== q) seg.push({ p, q, kmh, level, way: f.p.oneway === 1 ? 1 : f.p.oneway === -1 ? -1 : 0, cuts: null });
        }
    }
  });
  /* streets that cross or touch on one level meet there, though the map gives them no shared point */
  const S = z === 14 ? 110 : 160,
    cells = new Map();
  seg.forEach((s, i) => {
    const x0 = Math.floor(Math.min(nx[s.p], nx[s.q]) / S),
      x1 = Math.floor(Math.max(nx[s.p], nx[s.q]) / S),
      y0 = Math.floor(Math.min(ny[s.p], ny[s.q]) / S),
      y1 = Math.floor(Math.max(ny[s.p], ny[s.q]) / S);
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++) {
        const k = x * 67108864 + y,
          c = cells.get(k);
        if (c) c.push(i);
        else cells.set(k, [i]);
      }
  });
  const near = z === 14 ? 2.5 : 5;
  for (const c of cells.values())
    for (let i = 0; i < c.length; i++)
      for (let j = i + 1; j < c.length; j++) {
        const s = seg[c[i]],
          t = seg[c[j]];
        if (s.p === t.p || s.p === t.q || s.q === t.p || s.q === t.q) continue;
        const ax = nx[s.p],
          ay = ny[s.p],
          ux = nx[s.q] - ax,
          uy = ny[s.q] - ay,
          cx = nx[t.p],
          cy = ny[t.p],
          vx = nx[t.q] - cx,
          vy = ny[t.q] - cy,
          det = ux * vy - uy * vx;
        // an end resting on the other street
        const rest = (o, e, x, y, dx, dy) => {
          const l = dx * dx + dy * dy,
            u = ((nx[e] - x) * dx + (ny[e] - y) * dy) / l;
          if (u > 0 && u < 1 && Math.hypot(x + dx * u - nx[e], y + dy * u - ny[e]) < near) return (o.cuts ||= []).push([u, e]);
          return 0;
        };
        if (rest(t, s.p, cx, cy, vx, vy) || rest(t, s.q, cx, cy, vx, vy) || rest(s, t.p, ax, ay, ux, uy) || rest(s, t.q, ax, ay, ux, uy)) continue;
        if (s.level !== t.level || !det) continue;
        const u = ((cx - ax) * vy - (cy - ay) * vx) / det,
          w = ((cx - ax) * uy - (cy - ay) * ux) / det;
        if (u > 0 && u < 1 && w > 0 && w < 1) {
          const e = node(ax + ux * u, ay + uy * u);
          (s.cuts ||= []).push([u, e]);
          (t.cuts ||= []).push([w, e]);
        }
      }
  const go = Array.from({ length: nx.length }, () => []),
    link = (p, q, s) => {
      const d = Math.hypot(nx[p] - nx[q], ny[p] - ny[q]) * m,
        h = d / s.kmh;
      if (s.way >= 0) go[p].push([q, h, d]);
      if (s.way <= 0) go[q].push([p, h, d]);
    };
  for (const s of seg) {
    let p = s.p;
    if (s.cuts) for (const [, e] of s.cuts.sort((x, y) => x[0] - y[0])) if (e !== p) link(p, (p = e), s);
    if (p !== s.q) link(p, s.q, s);
  }
  /* the nearest corners to each end that lead somewhere, then the quickest way between */
  const start = (P) =>
    nx
      .map((x, i) => [Math.hypot(x - P[0], ny[i] - P[1]), i])
      .filter((q) => go[q[1]].length && q[0] * m < 1.5)
      .sort((x, y) => x[0] - y[0])
      .slice(0, 12);
  const from = start(A),
    to = new Map(start(B).map(([d, i]) => [i, (d * m) / 12]));
  if (!from.length || !to.size) return { km };
  const cost = new Float64Array(nx.length).fill(Infinity),
    prev = new Int32Array(nx.length).fill(-1),
    done = new Uint8Array(nx.length),
    heap = [],
    push = (f, i) => {
      let k = heap.push([f, i]) - 1;
      while (k && heap[(k - 1) >> 1][0] > f) {
        heap[k] = heap[(k - 1) >> 1];
        k = (k - 1) >> 1;
        heap[k] = [f, i];
      }
    },
    pop = () => {
      const top = heap[0],
        last = heap.pop();
      if (heap.length) {
        let k = 0;
        for (;;) {
          let c = 2 * k + 1;
          if (c >= heap.length) break;
          if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
          if (heap[c][0] >= last[0]) break;
          heap[k] = heap[c];
          k = c;
        }
        heap[k] = last;
      }
      return top;
    },
    left = (i) => (Math.hypot(nx[i] - B[0], ny[i] - B[1]) * m) / 105;
  for (const [d, i] of from) {
    cost[i] = (d * m) / 12;
    push(cost[i] + left(i), i);
  }
  let best = Infinity,
    end = -1;
  while (heap.length) {
    const [f, i] = pop();
    if (f >= best) break;
    if (done[i]) continue;
    done[i] = 1;
    if (to.has(i) && cost[i] + to.get(i) < best) {
      best = cost[i] + to.get(i);
      end = i;
    }
    for (const [q, h] of go[i])
      if (cost[i] + h < cost[q]) {
        cost[q] = cost[i] + h;
        prev[q] = i;
        push(cost[q] + left(q), q);
      }
  }
  if (end < 0) return { km };
  const path = [];
  let long = 0;
  for (let i = end; i >= 0; i = prev[i]) {
    if (path.length) long += Math.hypot(nx[i] - path[path.length - 1][0], ny[i] - path[path.length - 1][1]) * m;
    path.push([nx[i], ny[i]]);
  }
  const geo = path.reverse().map(([x, y]) => [(x / E / n) * 360 - 180, Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / E / n))) / rad]);
  // lights, turns and parking: about a sixth again, and two minutes
  return { km: long, min: Math.max(1, Math.round(best * 60 * 1.16 + 1.5)), path: [a, ...geo, b] };
}
self.onmessage = async ({ data }) => {
  const t = performance.now();
  try {
    self.postMessage({ id: data.id, r: { ...(await find(data)), ms: Math.round(performance.now() - t) } });
  } catch (e) {
    self.postMessage({ id: data.id, bad: String(e.message || e) });
  }
};
