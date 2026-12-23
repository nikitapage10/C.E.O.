/* The open map's own tile format (Mapbox Vector Tile), read just far enough for Frontier's two workers: the builder and the way finder. */
/* A small reader for the map's tile format: only the two layers used here. */
function reader(b) {
  let i = 0;
  const v = () => {
    let r = 0,
      s = 1,
      c;
    do {
      c = b[i++];
      r += (c & 127) * s;
      s *= 128;
    } while (c > 127);
    return r;
  };
  return {
    fields(end, f) {
      while (i < end) {
        const t = v(),
          w = t & 7;
        if (w === 2) {
          const n = v(),
            e = i + n;
          f(t >> 3, i, e);
          i = e;
        } else if (w === 0) f(t >> 3, v());
        else if (w === 5) {
          f(t >> 3, new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true));
          i += 4;
        } else {
          f(t >> 3, new DataView(b.buffer, b.byteOffset + i, 8).getFloat64(0, true));
          i += 8;
        }
      }
    },
    at(p) {
      i = p;
    },
    list(p, e) {
      i = p;
      const o = [];
      while (i < e) o.push(v());
      return o;
    },
  };
}
const words = new TextDecoder();
export function layers(buf, want) {
  const b = new Uint8Array(buf),
    out = {},
    spans = [];
  reader(b).fields(b.length, (f, a, e) => f === 3 && spans.push([a, e]));
  for (const [a, e] of spans) {
    const r = reader(b);
    let name = "";
    const keys = [],
      vals = [],
      feats = [];
    r.at(a);
    r.fields(e, (f, x, y) => {
      if (f === 1) name = words.decode(b.subarray(x, y));
      else if (f === 2) feats.push([x, y]);
      else if (f === 3) keys.push([x, y]);
      else if (f === 4) vals.push([x, y]);
    });
    if (!want.includes(name)) continue;
    const K = keys.map(([x, y]) => words.decode(b.subarray(x, y))),
      V = vals.map(([x, y]) => {
        let o = null;
        const q = reader(b);
        q.at(x);
        q.fields(y, (f, m, n) => (o = f === 1 ? words.decode(b.subarray(m, n)) : f === 6 ? (m % 2 ? -(m + 1) / 2 : m / 2) : m));
        return o;
      });
    out[name] = feats.map(([x, y]) => {
      const p = {},
        q = reader(b);
      let tags = null,
        geo = null,
        type = 0;
      q.at(x);
      q.fields(y, (f, m, n) => {
        if (f === 2) tags = [m, n];
        else if (f === 3) type = m;
        else if (f === 4) geo = [m, n];
      });
      if (tags) {
        const t = reader(b).list(...tags);
        for (let i = 0; i < t.length; i += 2) p[K[t[i]]] = V[t[i + 1]];
      }
      return { p, type, rings: geo ? shape(reader(b).list(...geo), type) : [] };
    });
  }
  return out;
}
function shape(g, type) {
  const out = [];
  let i = 0,
    x = 0,
    y = 0,
    r = null;
  while (i < g.length) {
    const c = g[i] & 7,
      n = g[i++] >> 3;
    if (c === 7) continue;
    for (let k = 0; k < n; k++) {
      const a = g[i++],
        b = g[i++];
      x += a % 2 ? -(a + 1) / 2 : a / 2;
      y += b % 2 ? -(b + 1) / 2 : b / 2;
      if (c === 1) out.push((r = []));
      r.push([x, y]);
    }
  }
  return type === 3 ? out.filter((q) => q.length > 2) : out;
}
export const area = (r) => {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return s / 2;
};
