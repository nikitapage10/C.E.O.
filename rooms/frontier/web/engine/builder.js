import earcut from "earcut";
import { area, layers } from "./tiles.js";
/*
 * Frontier's builder (#1381), off the main thread: it fetches one square of the open map (OpenFreeMap, zoom 14) and turns
 * its buildings and streets into shapes the graphics card can draw. Nothing about Nikita is in a request: only the
 * square's own number. His places arrive from the page and stay here.
 */
const Q = 4; // positions are kept in quarter map units, as whole numbers
const E = 4096;

// cut a ring to this square, so a building on the seam is drawn half by each side and never twice
function cut(r) {
  for (const [k, lim, more] of [
    [0, 0, true],
    [0, E, false],
    [1, 0, true],
    [1, E, false],
  ]) {
    const o = [],
      ok = (p) => (more ? p[k] >= lim : p[k] <= lim);
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[j],
        b = r[i];
      if (ok(a) !== ok(b)) {
        const t = (lim - a[k]) / (b[k] - a[k]),
          p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        p[k] = lim;
        o.push(p);
      }
      if (ok(b)) o.push(b);
    }
    r = o;
    if (r.length < 3) return [];
  }
  return r;
}
const onSeam = (a, b) => (a[0] === b[0] && (a[0] === 0 || a[0] === E)) || (a[1] === b[1] && (a[1] === 0 || a[1] === E));
function inside(x, y, r) {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c;
  return c;
}
// where a line enters and leaves this square: a street that crosses a seam is drawn once, half by each side
function span(a, b) {
  let lo = 0,
    hi = 1;
  for (const k of [0, 1]) {
    const d = b[k] - a[k];
    if (!d) {
      if (a[k] < 0 || a[k] > E) return null;
      continue;
    }
    const t = [-a[k] / d, (E - a[k]) / d].sort((x, y) => x - y);
    lo = Math.max(lo, t[0]);
    hi = Math.min(hi, t[1]);
  }
  if (lo >= hi) return null;
  const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return [at(lo), at(hi)];
}
const LANE = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 3, minor: 4 };
const WIDE = [26, 20, 15, 10, 8]; // metres of light on each kind of street
const CLASS = { motorway: 0, trunk: 0, primary: 1, secondary: 1, tertiary: 2, minor: 3 };
const GAPS = [26, 30, 46, 84]; // metres between two cars on each kind of street, when it is full
const frac = (x) => x - Math.floor(x);

// a list of small whole numbers that grows by doubling: far quicker than an ordinary list for millions of them
class Nums {
  constructor(Kind, n = 65536) {
    this.a = new Kind(n);
    this.n = 0;
  }
  put(a, b, c, d) {
    if (this.n + 4 > this.a.length) {
      const o = this.a;
      this.a = new o.constructor(o.length * 2);
      this.a.set(o);
    }
    const q = this.a;
    q[this.n++] = a;
    q[this.n++] = b;
    q[this.n++] = c;
    q[this.n++] = d;
  }
  done() {
    return this.a.slice(0, this.n);
  }
}
const clip = (q) => (q < -32768 ? -32768 : q > 32767 ? 32767 : (q + (q < 0 ? -0.5 : 0.5)) | 0);
function build({ z, x, y, spots, small, own }, buf) {
  const L = layers(buf, ["building", "transportation", "water", "landcover"]),
    lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / 2 ** z))),
    m = (40075016.7 * Math.cos(lat)) / 2 ** z / E; // metres in one map unit here
  let seed = ((x * 7919 + y * 104729) % 2147483646) + 1;
  const rn = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const P = new Nums(Int16Array),
    A = new Nums(Int16Array),
    B = new Nums(Int16Array),
    K = new Nums(Uint8Array),
    I = [],
    J = [],
    D = [],
    RP = new Nums(Int16Array),
    RI = [],
    WP = new Nums(Int16Array),
    WI = [],
    WL = [];
  let count = 0;
  // one nanite: where it settles, the building or street it belongs to, and what it is (0 a wall, 1 an edge, 2 a street, 3 a park, 4 one of his)
  const mote = (px, py, pz, cx, cz, s, h, kind, k) => D.push([px * Q, py * 10, pz * Q, cx * Q, cz * Q, s * 32767, h * 10, kind, rn() * 32767, k]);
  // his own building comes from his private store with its real shape, and takes the place of the map's guess at it
  const mine = own && own.r.map((r) => r.map((p) => [Math.round(p[0]), Math.round(p[1])]));
  if (mine) {
    mine.forEach((r, i) => area(r) > 0 === i > 0 && r.reverse());
    (L.building ||= []).push({ own: true, p: { render_height: own.h }, rings: mine });
  }
  for (const f of L.building || []) {
    if (f.p.hide_3d) continue;
    const h = Math.min(900, +f.p.render_height || 5),
      lo = Math.min(h - 1, +f.p.render_min_height || 0);
    // one feature can hold many buildings: an outer ring, then its holes
    const polys = [];
    for (const r of f.rings) {
      const a = area(r);
      if (a > 0) polys.push([r]);
      else if (polys.length) polys[polys.length - 1].push(r);
    }
    for (const rings of polys) {
      let o = rings[0];
      if (area(o) * m * m < 14) continue;
      if (mine && !f.own) {
        const q = o.reduce((c, p) => [c[0] + p[0] / o.length, c[1] + p[1] / o.length], [0, 0]);
        if (inside(q[0], q[1], mine[0])) continue;
      }
      const over = o.some((p) => p[0] < 0 || p[1] < 0 || p[0] > E || p[1] > E);
      if (over) {
        o = cut(o);
        if (o.length < 3) continue;
      }
      const R = [
        o,
        ...rings
          .slice(1)
          .map((r) => (over ? cut(r) : r))
          .filter((r) => r.length > 2 && Math.abs(area(r)) * m * m > 20),
      ];
      // both halves of a cut building agree on its middle and its number: they use only the points on the seam
      const mid = over ? o.filter((p) => p[0] === 0 || p[0] === E || p[1] === 0 || p[1] === E) : o,
        ref = mid.length ? mid : o;
      let cx = 0,
        cy = 0;
      for (const p of ref) {
        cx += p[0] / ref.length;
        cy += p[1] / ref.length;
      }
      const s = over ? frac(Math.sin(h * 12.9898 + lo * 3.1) * 43758.5) : frac(Math.sin((x * 4096 + cx) * 0.129898 + (y * 4096 + cy) * 0.78233) * 43758.5453),
        spot = spots.find((q) => inside(q.x, q.y, o)),
        k = f.own ? [...own.c, 255] : spot ? [...spot.c, 255] : [0, 0, 0, 0];
      count++;
      const put = (p, hh, u, l, n) => {
        P.put(clip(p[0] * Q), clip(hh * 10), clip(p[1] * Q), 0);
        A.put(clip(u * 10), l < 0 ? -10 : clip(l * 10), clip(n * 1000), clip(lo * 10));
        B.put(clip(cx * Q), clip(cy * Q), clip(h * 10), clip(s * 32767));
        K.put(k[0], k[1], k[2], k[3]);
      };
      for (const r of R)
        for (let i = 0; i < r.length; i++) {
          const a = r[i],
            b = r[(i + 1) % r.length];
          if (over && onSeam(a, b)) continue;
          const l = Math.hypot(a[0] - b[0], a[1] - b[1]) * m;
          if (l < 0.3) continue;
          const n = Math.atan2(b[0] - a[0], b[1] - a[1]),
            v = P.n / 4;
          put(a, lo, 0, l, n);
          put(b, lo, l, l, n);
          put(b, h, l, l, n);
          put(a, h, 0, l, n);
          I.push(v, v + 1, v + 2, v, v + 2, v + 3);
          J.push(v + 3, v + 2);
          if (h > 7) J.push(v, v + 3);
          // nanites sit along the roof line and up the corners, and a few on the walls
          const some = (many, f) => {
              for (let j = rn(); j < many; j++) f(rn());
            },
            on = (t, y, kind) => mote(a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, cx, cy, s, h, spot || f.own ? 4 : kind, k);
          some(Math.max(1, l / 13), (t) => on(t, h, 1));
          if (h > 14) some(h / 17, (t) => on(0, lo + t * (h - lo), 1));
          some((l * h) / (spot || f.own ? 420 : 900), (t) => on(t, lo + rn() * (h - lo), 0));
        }
      const flat = [],
        holes = [],
        v = P.n / 4;
      for (const r of R) {
        if (flat.length) holes.push(flat.length / 2);
        for (const p of r) {
          flat.push(p[0], p[1]);
          put(p, h, 0, -1, 0);
        }
      }
      for (const t of earcut(flat, holes)) I.push(v + t);
    }
  }
  // The lights in the streets. A street's cars are evenly spaced and all move together, so a car crosses from one piece
  // of the street to the next without a jump: each piece holds enough slots for every car that can be on it (city.js).
  const cars = [[], [], [], []];
  for (const f of L.transportation || []) {
    const lane = LANE[f.p.class],
      c = CLASS[f.p.class];
    if (c === undefined || f.p.brunnel === "tunnel") continue;
    const gap = GAPS[c] * (small ? 1.6 : 1),
      tails = c < 2 && !small ? [0, 5, 10] : [0],
      way = f.p.oneway === 1 ? [0] : f.p.oneway === -1 ? [1] : [0, 1],
      up = f.p.brunnel === "bridge" ? 7 : 1.2,
      side = way.length > 1 ? (c < 2 ? 4.5 : 2.4) : 0;
    for (const r of f.rings) {
      // the street itself: a ribbon of light, brightest down its middle
      for (let i = 1; i < r.length; i++) {
        const g = span(r[i - 1], r[i]);
        if (!g) continue;
        const [a, b] = g,
          l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l * m < 0.3) continue;
        const w = WIDE[lane] / 2 / m,
          dx = ((b[0] - a[0]) / l) * w,
          dz = ((b[1] - a[1]) / l) * w,
          v = RP.n / 4;
        for (const [p, end] of [
          [a, -0.5],
          [b, 0.5],
        ])
          for (const k of [0, 1]) {
            const o = k ? 1 : -1;
            RP.put(clip((p[0] - dz * o + dx * end) * Q), up * 10, clip((p[1] + dx * o + dz * end) * Q), lane * 2 + k);
          }
        RI.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
        for (let j = rn(); j < (l * m) / [16, 16, 26, 26, 55][lane]; j++) {
          const t = rn(),
            off = ((rn() - 0.5) * (lane < 2 ? 22 : 9)) / m;
          mote(a[0] + (b[0] - a[0]) * t + off, 1 + rn() * 4, a[1] + (b[1] - a[1]) * t - off, a[0], a[1], rn(), 0, 2);
        }
      }
      if (small && c === 3) continue;
      for (const back of way) {
        const q = back ? [...r].reverse() : r,
          seed = c * 100 + rn() * 99;
        let run = 0;
        for (let i = 1; i < q.length; i++) {
          const l = Math.hypot(q[i - 1][0] - q[i][0], q[i - 1][1] - q[i][1]) * m,
            g = l > 0.5 && span(q[i - 1], q[i]);
          if (g) {
            const [a, b] = g,
              from = run + Math.hypot(a[0] - q[i - 1][0], a[1] - q[i - 1][1]) * m,
              len = Math.hypot(a[0] - b[0], a[1] - b[1]) * m,
              n = Math.ceil((len + gap * 0.6 + 10) / gap);
            if (len > 0.5) for (let k = 0; k < n; k++) for (const lag of tails) cars[c].push(a[0] * Q, up, a[1] * Q, side, (b[0] - a[0]) * Q, (b[1] - a[1]) * Q, from, len, k, n, seed, lag);
          }
          run += l;
        }
      }
    }
  }
  // water, cut to the square, with its shore
  const shapes = (list) =>
    (list || []).flatMap((f) => {
      const o = [];
      for (const r of f.rings) {
        if (area(r) > 0) o.push([r]);
        else if (o.length) o[o.length - 1].push(r);
      }
      return o;
    });
  for (const f of shapes(L.water)) {
    const R = f.map(cut).filter((r) => r.length > 2);
    if (!R.length || !cut(f[0]).length) continue;
    const flat = [],
      holes = [],
      v = WP.n / 4;
    for (const r of R) {
      const n = WP.n / 4;
      if (flat.length) holes.push(flat.length / 2);
      r.forEach((p, i) => {
        flat.push(p[0], p[1]);
        WP.put(clip(p[0] * Q), 3, clip(p[1] * Q), 0);
        if (!onSeam(p, r[(i + 1) % r.length])) WL.push(n + i, n + ((i + 1) % r.length));
      });
    }
    for (const t of earcut(flat, holes)) WI.push(v + t);
  }
  // parks and woods: green nanites close to the ground
  for (const f of shapes((L.landcover || []).filter((g) => /grass|wood|forest|park/.test(`${g.p.class} ${g.p.subclass}`)))) {
    const r = cut(f[0]);
    if (r.length < 3) continue;
    const xs = r.map((p) => p[0]),
      ys = r.map((p) => p[1]),
      x0 = Math.min(...xs),
      y0 = Math.min(...ys),
      w = Math.max(...xs) - x0,
      d = Math.max(...ys) - y0;
    for (let j = rn(); j < Math.min(1200, (w * d * m * m) / 420); j++) {
      const px = x0 + rn() * w,
        py = y0 + rn() * d;
      if (inside(px, py, r) && !f.slice(1).some((q) => inside(px, py, q))) mote(px, 1 + rn() * 5, py, px, py, rn(), 0, 3);
    }
  }
  // the big streets first, so a slow machine drops the lanes and keeps the avenues
  const road = Float32Array.from([...cars[0], ...cars[1], ...cars[2], ...cars[3]]),
    ends = [];
  cars.reduce((n, c) => (ends.push(n + c.length / 12), n + c.length / 12), 0);
  // the most telling nanites first, so a slow machine can draw only the front of the list
  for (let i = D.length - 1; i > 0; i--) {
    const j = Math.floor(rn() * (i + 1));
    [D[i], D[j]] = [D[j], D[i]];
  }
  D.sort((a, b) => +(b[7] > 3) - +(a[7] > 3));
  D.length = Math.min(small ? 7000 : 20000, D.length);
  const i16 = (a) => Int16Array.from(a, (q) => clip(q));
  const verts = P.n / 4,
    pick = (n, a) => (n > 65535 ? Uint32Array.from(a) : Uint16Array.from(a));
  return {
    count,
    verts,
    P: P.done(),
    A: A.done(),
    B: B.done(),
    K: K.done(),
    I: pick(verts, I),
    J: pick(verts, J),
    DP: i16(D.flatMap((d) => [d[0], d[1], d[2], d[8]])),
    DB: i16(D.flatMap((d) => [d[3], d[4], d[6], d[5]])),
    DK: Uint8Array.from(D.flatMap((d) => (d[7] > 3 ? [d[9][0], d[9][1], d[9][2], 4] : [0, 0, 0, d[7]]))),
    RI: pick(RP.n / 4, RI),
    RP: RP.done(),
    WI: pick(WP.n / 4, WI),
    WL: pick(WP.n / 4, WL),
    WP: WP.done(),
    road,
    ends,
  };
}

const busy = new Map();
self.onmessage = async ({ data }) => {
  if (data.stop) return busy.get(data.stop)?.abort();
  const { id, url } = data,
    c = new AbortController(),
    t0 = performance.now();
  busy.set(id, c);
  try {
    const r = await fetch(url, { signal: c.signal });
    if (!r.ok && r.status !== 404 && r.status !== 204) throw Error(r.status);
    const buf = r.ok && r.status !== 204 ? await r.arrayBuffer() : new ArrayBuffer(0),
      t1 = performance.now(),
      o = build(data, buf);
    self.postMessage(
      { id, o, load: t1 - t0, make: performance.now() - t1 },
      [o.P, o.A, o.B, o.K, o.I, o.J, o.DP, o.DB, o.DK, o.RP, o.RI, o.WP, o.WI, o.WL, o.road].map((a) => a.buffer),
    );
  } catch (e) {
    self.postMessage({ id, bad: e.name === "AbortError" ? "stopped" : String(e.message || e) });
  }
  busy.delete(id);
};
