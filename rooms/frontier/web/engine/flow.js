import { layers } from "./tiles.js";
import { SHOW } from "./city.js";
/*
 * Live traffic (#1381). TomTom says how fast each street moves now against how fast it moves when empty; only the slow
 * ones are drawn, ember where it crawls and red where it stands, with cars packed close behind each other. The squares
 * come through the Desk's own server (api/_frontier/traffic.ts), which holds the key and a monthly cap. When it can't
 * answer, nothing is drawn and the page doesn't call the streets live.
 */
const AT = "/api/frontier-traffic";
const ZOOM = 13;
const N = 2 ** ZOOM;
const FRESH = 300_000; // how old a square may get before it is asked for again
const HEAVY = 0.42,
  SLOW = 0.76; // the share of its empty speed a street still makes
const E = 4096,
  Q = 4;
const WIDE = { Motorway: 26, "International road": 24, "Major road": 20, "Secondary road": 16 };

/** One of TomTom's squares as light in the streets, in the same shape builder.js gives the city. */
export function jams(buf, { y, small }) {
  const m = 40075016.7 / Math.cosh(Math.PI * (1 - (2 * (y + 0.5)) / N)) / N / E, // metres in one unit here
    RP = [],
    RI = [],
    road = [];
  let n = 0;
  for (const f of layers(buf, ["Traffic flow"])["Traffic flow"] || []) {
    const level = f.p.traffic_level,
      shut = !!f.p.road_closure;
    if (!shut && !(level < SLOW)) continue;
    n++;
    const heavy = shut || level < HEAVY,
      kind = heavy ? 4 : 5,
      gap = (heavy ? 11 : 17) * (small ? 1.6 : 1),
      wide = (WIDE[f.p.road_type] || 11) / 2 / m,
      both = f.p.traffic_road_coverage === "full",
      side = (f.p.left_hand_traffic ? -1 : 1) * (wide * m > 9 ? 5 : 2.6);
    for (const r of f.rings) {
      for (let i = 1; i < r.length; i++) {
        const [a, b] = [r[i - 1], r[i]],
          l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (l * m < 0.3) continue;
        const dx = ((b[0] - a[0]) / l) * wide,
          dy = ((b[1] - a[1]) / l) * wide,
          v = RP.length / 4;
        for (const [p, end] of [[a, -0.4], [b, 0.4]])
          for (const k of [0, 1]) {
            const o = k ? 1 : -1;
            RP.push((p[0] - dy * o + dx * end) * Q, 24, (p[1] + dx * o + dy * end) * Q, (heavy ? 5 : 6) * 2 + k);
          }
        RI.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
      if (shut) continue;
      for (const back of both ? [0, 1] : [0]) {
        const q = back ? [...r].reverse() : r,
          seed = kind * 100 + ((n * 37 + back * 11) % 97);
        let run = 0;
        for (let i = 1; i < q.length; i++) {
          const [a, b] = [q[i - 1], q[i]],
            len = Math.hypot(a[0] - b[0], a[1] - b[1]) * m,
            many = Math.ceil((len + gap * 0.6 + 10) / gap);
          if (len > 0.5) for (let k = 0; k < many; k++) road.push(a[0] * Q, 1.6, a[1] * Q, side, (b[0] - a[0]) * Q, (b[1] - a[1]) * Q, run, len, k, many, seed, 0);
          run += len;
        }
      }
    }
  }
  return { n, RP: Float32Array.from(RP), RI: RP.length > 262140 ? Uint32Array.from(RI) : Uint16Array.from(RI), road: Float32Array.from(road) };
}

export function makeFlow(map, city, { small, on }) {
  const had = new Map(); // squares by number: when they came
  const reach = small ? 4 : 7;
  let wanted = false,
    paused = false,
    said = false,
    rest = 0,
    fails = 0,
    soon = 0;
  const tell = (yes) => {
    if (yes !== said) on((said = yes));
  };
  // from further out: the slow roads as lines on the map itself
  function far(yes) {
    if (!yes === !map.getSource("flow")) return;
    if (!yes) {
      for (const id of ["flowglow", "flow"]) map.removeLayer(id);
      map.removeSource("flow");
      return;
    }
    map.addSource("flow", { type: "vector", tiles: [`${location.origin}${AT}?z={z}&x={x}&y={y}`], minzoom: 8, maxzoom: 12, attribution: "" });
    const level = ["coalesce", ["get", "traffic_level"], 1],
      // from higher up only the worst of the big roads: every slow side street at once is an orange net over the city
      worst = ["step", ["zoom"], 0.4, 11, 0.45, 12, 0.6],
      big = ["any", [">=", ["zoom"], 12], ["in", ["get", "road_type"], ["literal", ["Motorway", "International road", "Major road"]]]],
      base = { type: "line", source: "flow", "source-layer": "Traffic flow", minzoom: 8, maxzoom: SHOW + 0.2, filter: ["all", big, ["<", level, worst], ["!=", ["get", "road_closure"], true]], layout: { "line-cap": "round", "line-join": "round" } },
      color = ["case", ["<", level, 0.25], "#ff3a1c", "#ff7a2a"],
      w = (a, b) => ["interpolate", ["exponential", 1.6], ["zoom"], 8, a, 13, b],
      under = map.getLayer("arcglow") ? "arcglow" : undefined;
    map.addLayer({ ...base, id: "flowglow", paint: { "line-color": color, "line-width": w(4, 11), "line-blur": w(4, 9), "line-opacity": 0.28 } }, under);
    map.addLayer({ ...base, id: "flow", paint: { "line-color": color, "line-width": w(0.9, 2.6), "line-opacity": 0.8 } }, under);
  }
  async function get(x, y) {
    const id = `${x}/${y}`;
    had.set(id, Date.now());
    try {
      const r = await fetch(`${AT}?z=${ZOOM}&x=${x}&y=${y}`);
      if (!r.ok) throw r.status;
      const o = jams(await r.arrayBuffer(), { y, small });
      if (!wanted || !had.has(id)) return;
      fails = 0;
      city.jam(id, { ...o, N, x, y });
      far(true);
      tell(true);
    } catch (e) {
      had.delete(id);
      // no key, no session or no month left: nothing more is asked for a good while. Anything else gets a few tries
      const no = typeof e === "number" && e !== 502;
      if (!no && ++fails < 4) return;
      rest = Date.now() + (no ? 1_800_000 : 120_000);
      fails = 0;
      clear();
    }
  }
  function clear() {
    for (const id of had.keys()) city.jam(id);
    had.clear();
    far(false);
    tell(false);
  }
  function look() {
    clearTimeout(soon);
    if (!wanted || paused || document.hidden || Date.now() < rest) return;
    if (map.getZoom() < SHOW - 0.5) return;
    const c = map.getCenter(),
      b = (map.getBearing() * Math.PI) / 180,
      k = Math.min(0.5, map.getPitch() / 130),
      cx = ((c.lng + 180) / 360) * N + Math.sin(b) * k,
      cy = ((1 - Math.asinh(Math.tan((c.lat * Math.PI) / 180)) / Math.PI) / 2) * N - Math.cos(b) * k,
      list = [];
    for (let y = Math.floor(cy - 1.3); y <= cy + 1.3; y++) for (let x = Math.floor(cx - 1.3); x <= cx + 1.3; x++) list.push([((x % N) + N) % N, y, Math.hypot(x + 0.5 - cx, y + 0.5 - cy)]);
    list.sort((p, q) => p[2] - q[2]);
    const near = list.filter((p) => p[1] >= 0 && p[1] < N).slice(0, reach),
      ids = new Set(near.map(([x, y]) => `${x}/${y}`));
    for (const [x, y] of near) if (Date.now() - (had.get(`${x}/${y}`) ?? 0) > FRESH) void get(x, y);
    // a square left behind stays a while, in case he turns back
    for (const id of [...had.keys()]) {
      if (had.size <= reach * 2) break;
      if (ids.has(id)) continue;
      city.jam(id);
      had.delete(id);
    }
  }
  // only once he has stopped somewhere, so passing over a town asks for nothing
  const later = () => {
    clearTimeout(soon);
    soon = setTimeout(look, 450);
  };
  map.on("moveend", later);
  const again = setInterval(look, 60_000);
  return {
    set(yes) {
      if (yes === wanted) return;
      wanted = yes;
      rest = 0;
      if (yes) later();
      else clear();
    },
    pause(yes) {
      paused = yes;
      if (!yes) later();
    },
    stop() {
      wanted = false;
      clearTimeout(soon);
      clearInterval(again);
    },
  };
}
