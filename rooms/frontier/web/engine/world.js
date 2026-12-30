import * as ml from "maplibre-gl";
import mapWorker from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { makeCity, SHOW, TALL } from "./city.js";
import { makeFlow } from "./flow.js";
/*
 * Frontier's map (#1381): the whole world, live, from a globe down to a street. The ground (water, streets, names) comes
 * from OpenFreeMap's open tiles, drawn in the Desk's own colours; city.js stands the buildings on it. Requests carry only
 * the number of a map square, never a place of Nikita's.
 */
const SOURCE = "https://tiles.openfreemap.org/planet";
const NOTO = "https://tiles.openfreemap.org/fonts/Noto Sans Regular/";
const RAD = Math.PI / 180;
const NONE = { type: "FeatureCollection", features: [] };
const Z = (...s) => ["interpolate", ["exponential", 1.6], ["zoom"], ...s];
const L = (...s) => ["interpolate", ["linear"], ["zoom"], ...s];
const NAME = ["coalesce", ["get", "name_en"], ["get", "name:latin"], ["get", "name"]];
const cls = (...c) => ["match", ["get", "class"], c, true, false];
const K = (o, d) => ["match", ["get", "class"], ...Object.entries(o).flatMap(([k, v]) => [k.split(" "), v]), d];
const wide = (m) => Z(6, K({ "motorway trunk": 0.5 * m }, 0.2), 12, K({ "motorway trunk": 1.7 * m, primary: 1.1 * m, secondary: 0.9 * m, tertiary: 0.6 * m }, 0.35 * m), 15, K({ "motorway trunk": 6 * m, primary: 5 * m, secondary: 4.4 * m, tertiary: 3.6 * m }, 2.3 * m), 18, K({ "motorway trunk": 34 * m, primary: 30 * m, secondary: 26 * m, tertiary: 22 * m }, 15 * m));

const ball = ([x, y]) => [Math.cos(y * RAD) * Math.cos(x * RAD), Math.cos(y * RAD) * Math.sin(x * RAD), Math.sin(y * RAD)];
const apart = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
/** The shortest way round the world between two points, as a line that never jumps at the date line. */
export function arc(p, q, n = 48) {
  const a = ball(p),
    b = ball(q),
    w = apart(a, b);
  if (w < 1e-6) return [p, q];
  const out = [];
  for (let i = 0; i <= n; i++) {
    const s = Math.sin((1 - i / n) * w) / Math.sin(w),
      t = Math.sin((i / n) * w) / Math.sin(w),
      v = [0, 1, 2].map((k) => a[k] * s + b[k] * t);
    let x = Math.atan2(v[1], v[0]) / RAD;
    const last = out[out.length - 1];
    if (last) x += Math.round((last[0] - x) / 360) * 360;
    out.push([x, Math.asin(v[2]) / RAD]);
  }
  return out;
}
// The world's cities as lights, and a network joining each to its neighbours: the map's own towns, none of it his
function night(list) {
  const v = [];
  for (let i = 0; i < list.length; i += 3) v.push({ at: [list[i] / 100, list[i + 1] / 100], r: list[i + 2], b: ball([list[i] / 100, list[i + 1] / 100]) });
  const seen = new Set(),
    web = [];
  // the big ones reach far, the small ones only to the next town
  const tie = (from, to, many, w) =>
    from.forEach((a) =>
      to
        .map((b, j) => [apart(a.b, b.b), j])
        .sort((x, y) => x[0] - y[0])
        .slice(1, 1 + many)
        .forEach(([d, j]) => {
          const k = [v.indexOf(a), v.indexOf(to[j])].sort((x, y) => x - y).join();
          if (seen.has(k) || d > 1.3) return;
          seen.add(k);
          web.push(line(arc(a.at, to[j].at, Math.max(2, Math.ceil(d * 24))), { w }));
        }),
    );
  const big = v.filter((c) => c.r < 4),
    mid = v.filter((c) => c.r < 6);
  tie(big, big, 3, 1);
  tie(mid, mid, 2, 0.4);
  return { cells: v.map((c) => point(c.at, { r: c.r })), web };
}
const line = (coordinates, properties = {}) => ({ type: "Feature", properties, geometry: { type: "LineString", coordinates } });
const point = (coordinates, properties = {}) => ({ type: "Feature", properties, geometry: { type: "Point", coordinates } });
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k);
const css = (c) => `rgb(${c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255)).join()})`;

function style(tiles) {
  const omt = (id, layer, type, filter, paint, o = {}) => ({ id, source: "omt", "source-layer": layer, type, ...(filter && { filter }), paint, ...o });
  const round = { "line-cap": "round", "line-join": "round" };
  const road = (id, filter, paint, o) => omt(id, "transportation", "line", ["all", ["!=", ["get", "brunnel"], "tunnel"], filter], paint, { layout: round, ...o });
  const text = (id, layer, filter, layout, paint, o) => omt(id, layer, "symbol", filter, { "text-color": "#f3ead6", "text-halo-color": "rgba(7,8,13,.82)", "text-halo-width": 1.6, "text-halo-blur": 0.8, ...paint }, { layout: { "text-font": ["Jost Medium"], "text-field": NAME, "text-padding": 6, ...layout }, ...o });
  const along = { "symbol-placement": "line", "text-pitch-alignment": "viewport", "text-max-angle": 30 };
  return {
    version: 8,
    projection: { type: "globe" },
    glyphs: "jost://{fontstack}/{range}",
    sky: { "sky-color": "#0a0d17", "horizon-color": "#1b2747", "fog-color": "#0a0d17", "sky-horizon-blend": 0.7, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": L(0, 0.9, 5, 0.7, 7.5, 0) },
    sources: {
      omt: { type: "vector", tiles: [tiles], minzoom: 0, maxzoom: 14, attribution: "" },
      web: { type: "geojson", data: NONE },
      cells: { type: "geojson", data: NONE },
      arcs: { type: "geojson", data: NONE },
      sparks: { type: "geojson", data: NONE },
      route: { type: "geojson", data: NONE },
      off: { type: "geojson", data: NONE },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#0a0b11" } },
      omt("green", "landcover", "fill", cls("wood", "grass", "forest"), { "fill-color": "#17201a", "fill-opacity": L(0, 0.3, 8, 0.5, 13, 0.7) }),
      omt("ice", "landcover", "fill", cls("ice"), { "fill-color": "#23242b", "fill-opacity": 0.7 }),
      omt("town", "landuse", "fill", cls("residential", "commercial", "industrial", "retail", "suburb"), { "fill-color": "#1b160f", "fill-opacity": L(6, 0.9, 13, 0.6) }),
      omt("parks", "park", "fill", null, { "fill-color": "#172119", "fill-opacity": L(7, 0.3, 12, 0.8) }),
      omt("water", "water", "fill", ["!=", ["get", "brunnel"], "tunnel"], { "fill-color": L(0, "#04050a", 6, "#060a14", 13, "#070d1b") }),
      omt("shoreglow", "water", "line", ["!=", ["get", "brunnel"], "tunnel"], { "line-color": "#6f8fd6", "line-width": Z(0, 4, 13, 6), "line-blur": Z(0, 4, 13, 6), "line-opacity": L(0, 0.34, 6, 0.3, 13, 0.24) }),
      omt("shore", "water", "line", ["!=", ["get", "brunnel"], "tunnel"], { "line-color": "#86a4e6", "line-width": Z(0, 0.5, 12, 0.8), "line-opacity": L(0, 0.62, 9, 0.4, 13, 0.45) }),
      omt("streams", "waterway", "line", null, { "line-color": "#5878bd", "line-width": Z(9, 0.4, 14, 1.2), "line-opacity": 0.45 }, { minzoom: 8 }),
      omt("states", "boundary", "line", ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]], { "line-color": "#8a7550", "line-width": L(3, 0.4, 8, 1), "line-dasharray": [3, 2], "line-opacity": 0.45 }, { minzoom: 3, maxzoom: 12 }),
      omt("lands", "boundary", "line", ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]], { "line-color": "#c4a266", "line-width": L(0, 0.4, 8, 1.6), "line-opacity": 0.5 }),
      { id: "webglow", type: "line", source: "web", maxzoom: 6, paint: { "line-color": "#e8ae52", "line-width": 6, "line-blur": 6, "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, ["*", 0.34, ["get", "w"]], 6, 0] } },
      { id: "web", type: "line", source: "web", maxzoom: 6, paint: { "line-color": "#f2cb86", "line-width": L(0, 0.6, 5, 1.1), "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, ["*", 0.6, ["get", "w"]], 4, ["*", 0.4, ["get", "w"]], 6, 0] } },
      { id: "cellglow", type: "circle", source: "cells", maxzoom: 6, paint: { "circle-color": "#ffb04d", "circle-radius": L(0, ["match", ["get", "r"], [1, 2], 10, [3, 4], 6, 3], 5, ["match", ["get", "r"], [1, 2], 28, [3, 4], 17, 9]), "circle-blur": 1, "circle-opacity": L(0, 0.6, 4, 0.5, 6, 0) } },
      { id: "cells", type: "circle", source: "cells", maxzoom: 6, paint: { "circle-color": "#fff0d2", "circle-radius": L(0, ["match", ["get", "r"], [1, 2], 1.7, [3, 4], 1.1, 0.7], 5, ["match", ["get", "r"], [1, 2], 3.4, [3, 4], 2.4, 1.6]), "circle-opacity": L(0, 0.95, 5, 0.9, 6, 0) } },
      omt("glowtowns", "place", "circle", cls("city", "town"), { "circle-color": "#ffbf66", "circle-radius": L(3, K({ city: 3 }, 1), 8, K({ city: 15 }, 6)), "circle-blur": 1.1, "circle-opacity": L(3, 0.5, 8, 0.45, 11, 0) }, { minzoom: 3, maxzoom: 11 }),
      road("rail", cls("rail", "transit"), { "line-color": "#6b5a3c", "line-width": Z(11, 0.4, 13, 0.7), "line-dasharray": [3, 2] }, { minzoom: 11, layout: {} }),
      road("minor", cls("minor"), { "line-color": "#a4824d", "line-width": wide(1), "line-opacity": L(11.5, 0.1, 13, 0.45) }, { minzoom: 11.5 }),
      road("mid", cls("tertiary"), { "line-color": "#c79d5c", "line-width": wide(1), "line-opacity": 0.6 }, { minzoom: 10.5 }),
      road("glow", cls("motorway", "trunk", "primary", "secondary"), { "line-color": "#f0a94a", "line-width": wide(4), "line-blur": wide(3.4), "line-opacity": 0.34 }, { minzoom: 5 }),
      road("second", cls("secondary"), { "line-color": "#d9b06c", "line-width": wide(1), "line-opacity": 0.75 }, { minzoom: 9 }),
      road("main", cls("primary"), { "line-color": "#ecc684", "line-width": wide(1), "line-opacity": 0.9 }, { minzoom: 7 }),
      road("motorway", cls("motorway", "trunk"), { "line-color": "#ffdc9c", "line-width": wide(1), "line-opacity": L(4, 0.45, 9, 1) }, { minzoom: 4 }),
      { id: "arcglow", type: "line", source: "arcs", layout: round, paint: { "line-color": ["get", "c"], "line-width": L(0, 7, 10, 12), "line-blur": L(0, 6, 10, 10), "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, ["*", 0.55, ["get", "w"]], 11, ["*", 0.4, ["get", "w"]], 13, 0] } },
      { id: "arcs", type: "line", source: "arcs", layout: round, paint: { "line-color": ["get", "c"], "line-width": L(0, 1.3, 10, 2), "line-opacity": ["interpolate", ["linear"], ["zoom"], 0, ["get", "w"], 11, ["get", "w"], 13, 0] } },
      { id: "sparks", type: "circle", source: "sparks", maxzoom: 13, paint: { "circle-color": ["get", "c"], "circle-radius": ["get", "r"], "circle-blur": 0.75, "circle-opacity": L(0, 1, 11, 1, 13, 0) } },
      { id: "routeglow", type: "line", source: "route", layout: round, paint: { "line-color": ["get", "c"], "line-width": Z(8, 9, 12, 12, 14, 18), "line-blur": Z(8, 7, 12, 10, 14, 15), "line-opacity": 0.75 } },
      { id: "route", type: "line", source: "route", layout: round, paint: { "line-color": "#fff4dc", "line-width": Z(8, 2.2, 14, 4) } },
      text("waters", "water_name", null, { "text-size": L(2, 11, 10, 14), "text-letter-spacing": 0.12, "text-max-width": 7, "text-font": ["Jost Regular"] }, { "text-color": "#8fa6d8" }, { minzoom: 1.5 }),
      text("smalls", "place", cls("village", "hamlet"), { "text-size": L(10, 12, 14, 16), "text-max-width": 8, "text-font": ["Jost Regular"] }, { "text-color": "#d9ccb4" }, { minzoom: 10, maxzoom: 15 }),
      text("states-n", "place", cls("state", "province"), { "text-size": L(4, 10.5, 7, 14), "text-letter-spacing": 0.16, "text-transform": "uppercase", "text-font": ["Jost Regular"], "symbol-sort-key": ["coalesce", ["get", "rank"], 9] }, { "text-color": "#a8966f" }, { minzoom: 4, maxzoom: 7.5 }),
      text("towns", "place", cls("town"), { "text-size": L(8, 12.5, 14, 19), "text-max-width": 8, "text-font": ["Jost Regular"], "symbol-sort-key": ["coalesce", ["get", "rank"], 20] }, { "text-color": "#e9dfcc" }, { minzoom: 7.5, maxzoom: 15 }),
      text("cities", "place", cls("city"), { "text-size": L(4, 13, 12, 25), "text-max-width": 8, "symbol-sort-key": ["coalesce", ["get", "rank"], 20] }, { "text-color": "#fff4dc" }, { minzoom: 3.6, maxzoom: 13.5 }),
      text("lands-n", "place", cls("country"), { "text-size": L(1, 10.5, 5, 16), "text-letter-spacing": 0.14, "text-max-width": 7, "text-transform": "uppercase", "symbol-sort-key": ["coalesce", ["get", "rank"], 9] }, { "text-color": "#efe4cf" }, { minzoom: 1.3, maxzoom: 7 }),
    ],
    // drawn over the buildings once the city stands
    over: [
      text("overnames", "transportation_name", cls("motorway", "trunk", "primary", "secondary"), { ...along, "symbol-spacing": 520, "text-size": Z(13, 12.5, 17, 18), "text-letter-spacing": 0.06, "text-font": ["Jost Regular"] }, { "text-color": "#f3dcae" }, { minzoom: 13.4 }),
      text("lanesover", "transportation_name", cls("tertiary", "minor"), { ...along, "symbol-spacing": 460, "text-size": Z(15.6, 12.5, 18, 17), "text-letter-spacing": 0.05, "text-font": ["Jost Regular"] }, { "text-color": "#d6cbb6" }, { minzoom: 15.6 }),
      text("spots", "poi", ["all", ["<=", ["get", "rank"], 8], ["!", cls("bus", "parking", "entrance", "atm", "bicycle_parking", "office", "doctors", "clinic", "dentist", "hospital", "pharmacy", "insurance")]], { "text-size": Z(15.5, 12.5, 18, 15), "text-padding": 36, "symbol-sort-key": ["get", "rank"], "text-max-width": 8, "text-font": ["Jost Regular"] }, { "text-color": "#c4baa8" }, { minzoom: 16 }),
      text("hoods", "place", cls("suburb", "neighbourhood", "quarter"), { "text-size": Z(12, 13, 15, 16.5), "text-font": ["Jost Regular"], "text-letter-spacing": 0.14, "text-transform": "uppercase", "text-max-width": 9, "text-padding": 60 }, { "text-color": "#fff6e4" }, { minzoom: 11.8, maxzoom: 15.45 }),
    ],
  };
}

/** The kinds of real place the open map can light up, by its own words for them. */
const kinds = (...c) => ["any", ["in", ["get", "class"], ["literal", c]], ["in", ["get", "subclass"], ["literal", c]]];
const exact = (...c) => ["in", ["get", "subclass"], ["literal", c]];
// what a kind mostly means, before the rest of it
const FIRST = /^(supermarket|nightclub|music_venue|department_store|mall)$/;
/** Where an evening or a day goes, before the shops beside it. */
const OUTING = /nightclub|music_venue|arts_centre|events_venue|theatre|cinema|stadium|museum|gallery|attraction|zoo|aquarium|theme_park|restaurant|bar|pub|biergarten|brewery|park|viewpoint|beach|sports_centre|ice_rink/;
const DULL = /parking|bus_stop|toilets|atm|bicycle|motorcycle|waste|recycling|post_box|telephone|drinking_water|bench|fuel|charging|entrance|gate|bollard|subway_entrance|tram_stop|lift|office|bank|dentist|doctors|clinic|hospital/;
const KINDS = {
  food: kinds("restaurant", "fast_food", "cafe", "bakery", "ice_cream", "food_court"),
  night: kinds("bar", "beer", "pub", "nightclub", "music_venue", "theatre", "cinema", "arts_centre"),
  shop: kinds("shop", "grocery", "supermarket", "clothing_store", "alcohol_shop", "music", "hardware", "mall", "department_store"),
  air: kinds("park", "garden", "playground", "pitch", "stadium", "sports_centre", "swimming", "golf", "attraction", "viewpoint", "dog_park"),
  ride: kinds("railway", "bus", "airport", "aerialway", "harbor", "bicycle_rental", "tram_stop", "station"),
  grocery: exact("supermarket", "greengrocer", "grocery", "health_food", "organic", "farm", "butcher"),
  club: exact("nightclub", "music_venue", "arts_centre", "bar", "events_venue"),
  eat: exact("restaurant", "fast_food", "food_court"),
  coffee: exact("cafe", "coffee", "bakery"),
  bar: exact("bar", "biergarten", "pub"),
  move: exact("sports_centre", "fitness_centre", "climbing", "swimming", "swimming_pool", "tennis", "basketball"),
  park: kinds("park", "garden", "dog_park", "nature_reserve"),
  show: kinds("cinema", "theatre", "music_venue", "arts_centre"),
  vet: kinds("veterinary"),
  barber: kinds("hairdresser", "barber"),
  pharmacy: kinds("pharmacy", "chemist"),
  store: kinds( "clothing_store", "music", "hardware", "mall", "department_store", "books", "electronics", "sports"),
  clean: kinds("laundry", "dry_cleaning"),
};

let glyphs = null;
let ready = null;
let lights = null;
let dayOver = null;
/** Once a visit: the lettering, and the address of the newest map of the world. */
function start() {
  ml.setWorkerUrl(mapWorker);
  ml.addProtocol("daylight", async ({ url }) => ({ data: dayOver(Number(url.split("//")[1])) }));
  ml.addProtocol("jost", async ({ url }) => {
    const [, font, range] = decodeURIComponent(url).match(/jost:\/\/(.+)\/(.+)/);
    if (range === "0-255") {
      glyphs ||= fetch("/frontier/jost.json?2").then((r) => r.json());
      const f = (await glyphs)[font];
      if (f) return { data: Uint8Array.from(atob(f), (c) => c.charCodeAt(0)).buffer };
    }
    const r = await fetch(`${NOTO}${range}.pbf`);
    return { data: r.ok ? await r.arrayBuffer() : new ArrayBuffer(0) };
  });
  return fetch(SOURCE)
    .then((r) => r.json())
    .then((j) => {
      const t = j?.tiles?.[0];
      if (typeof t !== "string" || !t.startsWith("https://tiles.openfreemap.org/")) throw Error("no map");
      return t;
    });
}
const load = () => (ready ||= start().catch((e) => ((ready = null), Promise.reject(e))));

/** Pixels as a picture file. Safari adds specks to what a canvas is read into, so none is used for this. */
export function png(rgba, size) {
  const crc = (b) => {
      let c = -1;
      for (const x of b) {
        c ^= x;
        for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
      }
      return ~c >>> 0;
    },
    n4 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255],
    chunk = (name, body) => {
      const b = Uint8Array.from([...[...name].map((c) => c.charCodeAt(0)), ...body]);
      return [...n4(body.length), ...b, ...n4(crc(b))];
    },
    raw = [],
    z = [0x78, 1];
  for (let y = 0; y < size; y++) raw.push(0, ...rgba.subarray(y * size * 4, (y + 1) * size * 4));
  for (let i = 0; i < raw.length; i += 65535) {
    const part = raw.slice(i, i + 65535),
      l = part.length;
    z.push(i + l >= raw.length ? 1 : 0, l & 255, l >> 8, ~l & 255, (~l >> 8) & 255);
    for (const x of part) z.push(x);
  }
  let a = 1,
    b = 0;
  for (const x of raw) {
    a = (a + x) % 65521;
    b = (b + a) % 65521;
  }
  z.push(...n4(((b << 16) | a) >>> 0));
  return Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", [...n4(size), ...n4(size), 8, 6, 0, 0, 0]), ...chunk("IDAT", z), ...chunk("IEND", [])]).buffer;
}
/** Day and night over the whole world: a thin warm light where the sun stands, the dark a little deeper where it doesn't. */
const DAYS = 128;
function paintDay(sun, when) {
  const img = { data: new Uint8Array(DAYS * DAYS * 4) };
  for (let y = 0; y < DAYS; y++) {
    const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (y + 0.5)) / DAYS))) / RAD;
    for (let x = 0; x < DAYS; x++) {
      const up = sun(when, lat, ((x + 0.5) / DAYS) * 360 - 180).alt / RAD,
        k = Math.max(0, Math.min(1, (up + 9) / 18)),
        s = k * k * (3 - 2 * k),
        low = Math.exp(-(((up + 1) / 5) ** 2)),
        i = (y * DAYS + x) * 4;
      // warm where it is day, ember along the line between, dark where it is night
      const day = 30 * Math.max(0, Math.sin(up * RAD)) + 4 * s + 34 * low,
        night = 130 * (1 - s);
      img.data[i] = s + low > 0.02 ? 255 : 0;
      img.data[i + 1] = s + low > 0.02 ? 198 - 74 * low : 0;
      img.data[i + 2] = s + low > 0.02 ? 112 - 74 * low : 0;
      img.data[i + 3] = 0;
      const a = (day + night) / 255;
      // one see-through pixel standing for the light and the dark together
      for (let c = 0; c < 3; c++) img.data[i + c] = a ? (img.data[i + c] * day) / (day + night) : 0;
      img.data[i + 3] = a * 255;
    }
  }
  return png(img.data, DAYS);
}

/** Seconds the wave of light takes, the view it opens on, and everything else the page can ask of the map: world.d.ts. */
export async function createWorld(el, opts) {
  const tiles = await load(),
    { small, calm } = opts,
    { over, ...look } = style(tiles),
    ctx = { small, calm, flash: opts.flash, fog: opts.fog, home: null, spots: [] },
    city = makeCity(ctx),
    begin = opts.at || { lng: -98, lat: 38, zoom: 2.2 },
    tilt = (z) => (z < 9 ? 0 : z < 12.5 ? 30 : small ? 58 : 66);
  if (opts.gone?.()) return null;
  const map = new ml.Map({
    container: el,
    center: [begin.lng, begin.lat],
    zoom: begin.zoom,
    pitch: tilt(begin.zoom),
    bearing: begin.zoom > 12.5 ? (begin.bearing ?? -32) : 0,
    maxPitch: 78,
    minZoom: small ? 0.6 : 1.4,
    maxZoom: 19.5,
    attributionControl: false,
    canvasContextAttributes: { antialias: !opts.lite },
    pixelRatio: Math.min(devicePixelRatio || 1, opts.lite ? 1 : 2),
    fadeDuration: 180,
    style: look,
  });
  map.touchPitch.enable();
  let gone = false;
  const pad = () => opts.pad();
  await new Promise((r, no) => {
    map.once("style.load", r);
    map.once("error", (e) => !map.isStyleLoaded() && no(e.error || Error("map")));
  });
  if (opts.lite) city.lite = 1;
  city.make(tiles, [begin.lng, begin.lat]);
  city.lost = opts.onLost;
  map.addLayer(city);
  for (const l of over) map.addLayer(l);
  // one kind of real place, lit up when he asks for it
  const lamp = { source: "omt", "source-layer": "poi", minzoom: 12.5, filter: false };
  map.addLayer({ id: "lensglow", type: "circle", ...lamp, paint: { "circle-radius": Z(13, 11, 17, 30), "circle-blur": 1, "circle-opacity": 0.6 } });
  map.addLayer({ id: "lens", type: "circle", ...lamp, paint: { "circle-color": "#fffaf0", "circle-radius": Z(13, 2.6, 17, 5.5), "circle-stroke-width": 1.6 } });
  map.addLayer({ id: "lensnames", type: "symbol", ...lamp, layout: { "text-font": ["Jost Medium"], "text-field": NAME, "text-size": Z(13, 13, 18, 17), "text-anchor": "top", "text-offset": [0, 0.7], "text-max-width": 9, "text-padding": 5, "symbol-sort-key": ["get", "rank"] }, paint: { "text-halo-color": "rgba(7,8,13,.9)", "text-halo-width": 1.8 } });

  lights ||= fetch("/frontier/lights.json").then((r) => r.json()).then(night);
  void lights
    .then((n) => {
      if (gone) return;
      map.getSource("cells").setData({ type: "FeatureCollection", features: n.cells });
      map.getSource("web").setData({ type: "FeatureCollection", features: n.web });
    })
    .catch(() => (lights = null));

  /* what the camera asks for */
  let last = null,
    near = begin.zoom > SHOW - 0.5,
    asked = 0;
  function want(force) {
    const n = performance.now(),
      z = map.getZoom();
    if (z < SHOW - 0.8 || (!force && n - asked < 140)) return;
    const c = map.getCenter(),
      t = [((c.lng + 180) / 360) * 16384, ((1 - Math.asinh(Math.tan(c.lat * RAD)) / Math.PI) / 2) * 16384],
      dt = (n - asked) / 1000;
    // a lean toward where he looks, and further when the map is on its way somewhere
    const b = map.getBearing() * RAD,
      k = Math.min(0.6, map.getPitch() / 100),
      lean = [Math.sin(b) * k, -Math.cos(b) * k];
    if (last && dt > 0.02 && dt < 1) for (const i of [0, 1]) lean[i] += Math.max(-1, Math.min(1, ((t[i] - last[i]) / dt) * 0.7));
    last = t;
    asked = n;
    city.want(c.lng, c.lat, lean);
  }
  map.on("move", () => {
    want(false);
    const c = map.getCenter();
    if (map.getZoom() > SHOW - 0.6) city.gaze(c.lng, c.lat);
    if (map.getZoom() > SHOW - 0.5 !== near) {
      near = !near;
      shade();
    }
  });
  if (!small && !calm) map.on("mousemove", (e) => map.getZoom() > SHOW && city.stir(e.lngLat, Math.min(0.5, Math.hypot(e.originalEvent.movementX, e.originalEvent.movementY) / 60)));
  map.on("moveend", () => {
    const c = map.getCenter();
    want(true);
    shade();
  });

  // the sun over the globe, seen from far out only
  const LAT = 85.0511287;
  let lit = "";
  function daylight() {
    if (map.getZoom() > 7) return;
    const at = Math.floor((opts.when?.() || new Date()).getTime() / 300000),
      url = `daylight://${at}`;
    if (url === lit) return;
    lit = url;
    dayOver = (n) => paintDay(opts.sun, new Date(n * 300000));
    if (map.getSource("sunlit")) return void map.getSource("sunlit").updateImage({ url });
    map.addSource("sunlit", { type: "image", url, coordinates: [[-180, LAT], [180, LAT], [180, -LAT], [-180, -LAT]] });
    map.addLayer({ id: "sunlit", type: "raster", source: "sunlit", maxzoom: 7, paint: { "raster-opacity": L(0, 1, 4, 0.7, 7, 0), "raster-fade-duration": 0 } }, "webglow");
  }
  map.on("zoomend", daylight);

  const flow = makeFlow(map, city, { small, on: (yes) => !gone && opts.onTraffic?.(yes) });

  /* the hour there: the sun over that place, not over his window */
  let sky = { cloud: 0, rain: 0, snow: 0, fog: 0, lies: 0, storm: false },
    shown = "";
  function shade() {
    const c = map.getCenter(),
      z = map.getZoom(),
      { alt, az } = opts.sun(opts.when?.() || new Date(), c.lat, c.lng),
      up = alt / RAD,
      day = Math.max(0, Math.min(1, (up + 3) / 16)) * (1 - 0.35 * sky.cloud) * (sky.storm ? 0.6 : 1),
      dusk = Math.exp(-(((up - 1.5) / 6) ** 2)) * (1 - 0.6 * sky.cloud),
      murk = Math.min(1, Math.max(sky.fog, sky.snow * 0.5, sky.rain * 0.3)),
      key = [day, dusk, murk, sky.lies, az].map((x) => x.toFixed(2)).join() + (z > SHOW - 0.5);
    // how many are out, by the hour the sun gives that place
    const h = (((opts.when?.() || new Date()).getTime() / 3600000 + c.lng / 15) % 24 + 24) % 24,
      bump = (m, w) => Math.exp(-(((h - m) / w) ** 2)),
      out = Math.min(1, 0.3 + 0.45 * bump(13, 5) + 0.45 * bump(8.2, 1.6) + 0.55 * bump(17.4, 2) + 0.3 * bump(21, 2.4));
    city.streets([0.3 + 0.7 * out, 0.16 + 0.8 * out, 0.1 + 0.62 * out, 0.06 + 0.45 * out], 1.12 - 0.3 * out - 0.25 * Math.max(sky.snow, sky.rain * 0.6));
    if (key === shown) return;
    shown = key;
    // close in, the city draws its own sky; from further out there is only the dark and a thin gold air round the globe
    map.setSky(z > SHOW - 0.5 ? undefined : { "sky-color": "#07080d", "horizon-color": css(mix([0.1, 0.08, 0.06], [0.3, 0.14, 0.06], z > 8 ? dusk : 0)), "fog-color": "#0a0b11", "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.75, "atmosphere-blend": L(0, 0.2, 5, 0.12, 7.5, 0) });
    // still black and gold at noon (Nikita, 2026-12-23), but by day the sky is open and the ground and water come up out of the dark ("does it look different when it's daytime?", 2026-12-24)
    const lift = day * (1 - 0.3 * murk);
    map.setPaintProperty("bg", "background-color", css(mix([0.039, 0.043, 0.067], [0.071, 0.080, 0.108], lift)));
    map.setPaintProperty("water", "fill-color", L(0, "#04050a", 6, "#060a14", 13, css(mix([0.027, 0.051, 0.106], [0.062, 0.125, 0.235], lift))));
    opts.onDay?.(day, dusk);
    const rise = Math.max(0.06, Math.sin(alt)),
      flat = Math.sqrt(1 - rise * rise);
    city.light({ day: day * 0.5, dusk: dusk * 0.85, murk, white: sky.lies, sun: [Math.sin(az) * flat, rise, -Math.cos(az) * flat], noon: day, low: up > -5 ? dusk : dusk * 0.4 });
  }
  const hourly = setInterval(() => (shade(), daylight()), 60000);
  shade();
  daylight();

  /* pins */
  const pins = new Map();
  let open = null,
    hide = null;
  function pin(p) {
    const e = document.createElement("button");
    e.type = "button";
    e.className = "fr-pin";
    e.append(document.createElement("span"), document.createElement("i"), document.createElement("u"));
    e.dataset.kind = p.kind || "place";
    e.onclick = (v) => {
      v.stopPropagation();
      opts.onPick(p.id);
    };
    return { e, m: new ml.Marker({ element: e, anchor: "bottom", offset: [0, 6], opacityWhenCovered: "0" }).setLngLat([p.lng, p.lat]).addTo(map) };
  }
  const rank = (o) => (o.p.id === open ? 0 : o.p === ctx.home ? 1 : o.p.tag ? 2 : o.p.kind === "trip" ? 2.05 : 3 - Math.min(0.9, (o.p.n || 0) / 20));
  let order = [];
  function tidy() {
    const z = map.getZoom(),
      ppm = (512 * 2 ** z) / (40075016 * Math.cos(map.getCenter().lat * RAD)),
      lift = Math.sin(map.getPitch() * RAD),
      used = opts.bars(),
      dots = [];
    for (const o of order) {
      if (o.off) continue;
      const s = (z > SHOW ? o.p.up * TALL * ppm * lift : 0) + (z > 11 ? 20 : 8),
        q = map.project([o.p.lng, o.p.lat]);
      // one place on top of another, from far out: only the first is drawn
      const under = o.p.id !== open && dots.some((d) => Math.abs(d[0] - q.x) < 9 && Math.abs(d[1] - q.y) < 9);
      if (under !== o.under) {
        o.under = under;
        o.e.style.visibility = under ? "hidden" : "";
      }
      if (under) continue;
      dots.push([q.x, q.y]);
      // a name with another in its way stands a step taller, twice at most, before it gives up its place
      const box = (up) => [q.x - o.w / 2 - 4, q.y - s - up - o.h - 4, q.x + o.w / 2 + 4, q.y - s - up],
        clear = (b) => !used.some((u) => b[0] < u[2] && b[2] > u[0] && b[1] < u[3] && b[3] > u[1]),
        up = [0, 38, 76].find((x) => clear(box(x))),
        hit = up === undefined,
        tall = s + (up || 0),
        b = box(up || 0),
        lo = o.p.id !== open && (hit || (open !== null && o.p !== ctx.home));
      if (lo !== o.lo) o.e.classList.toggle("fr-lo", (o.lo = lo));
      if (Math.abs(tall - o.s) > 0.6) o.e.style.setProperty("--s", (o.s = tall).toFixed(0) + "px");
      if (!lo) used.push(b);
    }
  }
  // the stars stand still while the world turns under them
  const stars = () => {
    const c = map.getCenter();
    opts.onTurn?.(c.lng, c.lat, map.getZoom());
  };
  map.on("move", stars);
  stars();
  map.on("move", tidy);
  map.on("moveend", () => setTimeout(tidy, 0));
  function marks() {
    const all = ctx.home ? [ctx.home, ...ctx.spots] : ctx.spots,
      ids = new Set(all.map((p) => p.id));
    for (const [id, o] of pins)
      if (!ids.has(id)) {
        o.m.remove();
        pins.delete(id);
      }
    for (const p of all) {
      let o = pins.get(p.id);
      if (!o) pins.set(p.id, (o = { ...pin(p), s: -1, lo: false }));
      else if (o.p.lng !== p.lng || o.p.lat !== p.lat) o.m.setLngLat([p.lng, p.lat]);
      o.p = p;
      o.e.style.setProperty("--c", p.color);
      const s = o.e.firstChild;
      s.textContent = "";
      if (p.tag) s.append(Object.assign(document.createElement("small"), { textContent: p.tag }));
      if (p.mark) s.insertAdjacentHTML("beforeend", p.mark);
      s.append(p.name);
      o.e.dataset.kind = p.kind || "place";
      o.e.setAttribute("aria-label", p.name);
      o.e.classList.toggle("fr-on", !!p.on);
      o.e.classList.toggle("fr-home", p === ctx.home);
      o.e.classList.toggle("fr-maybe", !!p.maybe);
      o.e.classList.toggle("fr-sel", p.id === open);
      o.off = !!hide && p !== ctx.home && p.id !== open && !hide.has(p.id);
      o.e.style.display = o.off ? "none" : "";
      // a name that gave up its place has no size until it is shown again
      o.e.classList.remove("fr-lo");
      o.lo = false;
    }
    // measured once all are written: hundreds of moments cost one layout, not one each
    for (const o of pins.values()) {
      const s = o.e.firstChild;
      o.w = s.offsetWidth || o.w || 120;
      o.h = s.offsetHeight || o.h || 30;
    }
    order = [...pins.values()].sort((a, b) => rank(a) - rank(b));
    tidy();
  }

  document.fonts?.ready.then(() => gone || marks());

  /* light running along the far lines: from home out to his trips and places */
  let arcs = [];
  function links() {
    map.getSource("arcs").setData({ type: "FeatureCollection", features: arcs.map((a) => line(a.path, { c: a.color, w: a.w })) });
  }
  let beat = 0,
    was = 0;
  const pulse = (n) => {
    if (gone) return;
    beat = requestAnimationFrame(pulse);
    if (n - was < 50 || document.hidden || paused || map.getZoom() > 13 || calm) return;
    was = n;
    const f = [];
    arcs.forEach((a, i) => {
      // years ago: the line stays, and nothing runs along it
      if (a.w < 0.3) return;
      for (let k = 0; k < 2; k++) {
        const u = (n / 5200 + i * 0.37 + k / 2) % 1,
          x = u * (a.path.length - 1),
          j = Math.min(a.path.length - 2, Math.floor(x)),
          p = mix(a.path[j], a.path[j + 1], x - j);
        f.push(point(p, { c: "#fff3d6", r: 2 + 3 * a.w * Math.sin(u * Math.PI) }));
      }
    });
    if (f.length || beatHad) map.getSource("sparks").setData({ type: "FeatureCollection", features: f });
    beatHad = f.length > 0;
  };
  let beatHad = false,
    paused = false;
  beat = requestAnimationFrame(pulse);

  /* he taps the world */
  map.on("click", (e) => {
    const z = map.getZoom();
    if (z < 12.5) return goTo({ lng: e.lngLat.lng, lat: e.lngLat.lat, zoom: z < 6 ? Math.max(z + 3, 5.5) : 14.7 });
    const box = [[e.point.x - 14, e.point.y - 14], [e.point.x + 14, e.point.y + 14]],
      f = map.queryRenderedFeatures(box, { layers: ["lens", "lensnames", "spots"].filter((l) => map.getLayer(l)) })[0],
      name = f?.properties.name_en || f?.properties["name:latin"] || f?.properties.name,
      c = f?.geometry.type === "Point" ? f.geometry.coordinates : null;
    opts.onTap({ lng: c ? c[0] : e.lngLat.lng, lat: c ? c[1] : e.lngLat.lat, ...(name && { name, kind: String(f.properties.subclass || f.properties.class || "").replace(/_/g, " ") }) });
  });

  /* going places */
  let riding = null;
  function stop() {
    if (riding) {
      riding.on = false;
      riding.end?.();
      riding = null;
      opts.onRide?.(null);
    }
    city.riding = false;
    map.stop();
  }
  for (const n of ["mousedown", "touchstart", "wheel"]) map.on(n, () => riding && stop());
  const km = (a, b) => apart(ball([a.lng, a.lat]), ball([b.lng, b.lat])) * 6371;
  function goTo(o, ms = 1900) {
    stop();
    const z = o.zoom ?? 15.4,
      far = km(map.getCenter(), o),
      to = { center: [o.lng, o.lat], zoom: z, pitch: o.pitch ?? tilt(z), bearing: o.bearing ?? (z > 12.5 ? map.getBearing() || -32 : 0), padding: o.pad ?? pad() };
    // the squares there start loading before the camera leaves
    if (z > SHOW) city.want(o.lng, o.lat);
    if (calm) map.jumpTo(to);
    // too far to fly over square by square: he arrives above it and comes down
    else if (far > 60 && z > SHOW) {
      map.jumpTo({ ...to, zoom: z - 1.6, pitch: Math.max(20, to.pitch - 25) });
      map.easeTo({ ...to, duration: 1500, easing: (t) => 1 - (1 - t) ** 3 });
    } else map.flyTo({ ...to, duration: far > 60 ? 2400 : ms, essential: true });
    return new Promise((r) => (calm ? r() : setTimeout(r, far > 60 && z > SHOW ? 1500 : ms)));
  }
  const fit = (path, o = {}) => {
    const b = path.reduce((x, c) => x.extend(c), new ml.LngLatBounds(path[0], path[0]));
    stop();
    map.setPadding(pad());
    map.fitBounds(b, { padding: small ? { left: 30, right: 30, top: 60, bottom: 24 } : { left: 60, right: 60, top: 90, bottom: 40 }, pitch: o.pitch ?? 45, bearing: o.bearing ?? map.getBearing(), maxZoom: o.max ?? 16.2, duration: calm ? 0 : 1700 });
  };
  let trail = null,
    me = null;
  const api = {
    map,
    city,
    times: city.times,
    setPlaces({ home, spots, only }) {
      const had = ctx.home ? [ctx.home, ...ctx.spots] : ctx.spots;
      ctx.home = home;
      ctx.spots = spots;
      hide = only ? new Set(only) : null;
      const sig = JSON.stringify([home, spots.map((p) => [p.id, p.lng, p.lat, p.color, p.on, p.n, p.up, p.flat])]);
      if (sig !== api.sig) {
        api.sig = sig;
        city.spots(had);
      }
      // his own places have their own names on the map
      const own = [home, ...spots].flatMap((p) => (p ? [p.name] : []));
      map.setFilter("spots", ["all", over.find((l) => l.id === "spots").filter, ["!", ["in", NAME, ["literal", own]]]]);
      marks();
    },
    setOpen(id) {
      open = id;
      city.pick([ctx.home, ...ctx.spots].find((p) => p?.id === id) || null);
      marks();
    },
    // lights one kind of real place all over the map, in its own colour; null puts them out
    setLens(kind, color) {
      const on = (kind && KINDS[kind] && ["all", ["has", "name"], KINDS[kind]]) || false;
      for (const l of ["lensglow", "lens", "lensnames"]) map.setFilter(l, on);
      map.setLayoutProperty("spots", "visibility", on ? "none" : "visible");
      if (!on) return;
      map.setPaintProperty("lensglow", "circle-color", color);
      map.setPaintProperty("lens", "circle-stroke-color", color);
      map.setPaintProperty("lensnames", "text-color", color);
    },
    // the nearest real places of a kind, from the squares already here
    near(kind, at, n = 8) {
      if (!KINDS[kind]) return [];
      const seen = new Map();
      for (const f of map.querySourceFeatures("omt", { sourceLayer: "poi", filter: ["all", ["has", "name"], KINDS[kind]] })) {
        const p = f.properties,
          name = p.name_en || p["name:latin"] || p.name,
          c = f.geometry.type === "Point" ? f.geometry.coordinates : null;
        if (!c || !name) continue;
        const d = km({ lng: c[0], lat: c[1] }, at);
        if (!(seen.get(name)?.d <= d)) seen.set(name, { name, kind: String(p.subclass || p.class || "").replace(/_/g, " "), lng: c[0], lat: c[1], d });
      }
      const far = (x) => x.d / (FIRST.test(x.kind.replace(/ /g, "_")) ? 5 : 1);
      return [...seen.values()].sort((a, b) => far(a) - far(b)).slice(0, n);
    },
    named(at) {
      const has = (sourceLayer) => map.querySourceFeatures("omt", { sourceLayer, filter: ["has", "name"] }).flatMap((f) => {
        const c = f.geometry.type === "Point" ? f.geometry.coordinates : null, p = f.properties;
        return c ? [{ name: p.name_en || p["name:latin"] || p.name, kind: String(p.subclass || p.class || ""), type: p.class, d: km({ lng: c[0], lat: c[1] }, at) }] : [];
      });
      const out = (x) => x.d / (OUTING.test(x.kind) ? 3 : 1);
      const spots = has("poi").filter((x) => x.d < 0.22 && !DULL.test(x.kind)).sort((a, b) => out(a) - out(b));
      const size = { city: 1, town: 2.5, village: 5 };
      const town = has("place").filter((x) => size[x.type] && x.d < 45 / size[x.type]).sort((a, b) => a.d * size[a.type] - b.d * size[b.type])[0];
      return { spots: [...new Set(spots.map((x) => x.name))].slice(0, 6), town: town?.name ?? null };
    },
    setFog(on) {
      ctx.fog = on;
      const c = map.getCenter();
      city.gaze(c.lng, c.lat);
      map.triggerRepaint();
    },
    setArcs(list) {
      arcs = list.map((a) => ({ ...a, path: arc(a.a, a.b) }));
      links();
    },
    setSky(s) {
      sky = { cloud: 0, rain: 0, snow: 0, fog: 0, lies: 0, storm: false, ...s };
      city.weather(sky);
      shown = "";
      shade();
    },
    shade: () => (shade(), daylight()),
    setTraffic: flow.set,
    setMe(p) {
      if (!p) {
        me?.remove();
        me = null;
        return;
      }
      if (!me) {
        const e = document.createElement("div");
        e.className = "fr-me";
        e.append(document.createElement("i"));
        me = new ml.Marker({ element: e }).setLngLat([p.lng, p.lat]).addTo(map);
      }
      me.setLngLat([p.lng, p.lat]);
    },
    goTo,
    fit,
    fly: (p, o = {}) => goTo({ lng: p.lng, lat: p.lat, zoom: o.dive ? 19.2 : o.near ? 16.9 : 16.2, pitch: o.dive ? 64 : 60, ...(o.bearing !== undefined && { bearing: o.bearing }), ...(o.dive && { pad: { left: 0, right: 0, top: 0, bottom: 0 } }) }, o.ms),
    world: () => goTo({ lng: map.getCenter().lng, lat: Math.max(-35, Math.min(45, map.getCenter().lat)), zoom: small ? 1.1 : 2.1, pitch: 0, bearing: 0 }, 2600),
    tilt() {
      const flat = map.getPitch() > 8;
      map.easeTo({ pitch: flat ? 0 : tilt(14), bearing: flat ? 0 : -32, duration: calm ? 0 : 900 });
      return flat;
    },
    zoom: (d) => map.easeTo({ zoom: map.getZoom() + d, duration: calm ? 0 : 420 }),
    view: () => ({ lng: map.getCenter().lng, lat: map.getCenter().lat, zoom: map.getZoom() }),
    again() {
      city.again();
      map.triggerRepaint();
    },
    built(p) {
      city.ping(p);
      map.triggerRepaint();
    },
    route(path, color, flat) {
      trail = path;
      map.getSource("route").setData(path ? line(path, { c: color }) : NONE);
      city.road(path && !flat ? path : null, color);
      if (path) fit(path, flat ? { pitch: 0, bearing: 0, max: 9 } : {});
      map.triggerRepaint();
    },
    ride(done) {
      if (!trail) return;
      stop();
      const q = trail,
        kx = 111320 * Math.cos(q[0][1] * RAD),
        D = [0];
      for (let i = 1; i < q.length; i++) D.push(D[i - 1] + Math.hypot((q[i][0] - q[i - 1][0]) * kx, (q[i][1] - q[i - 1][1]) * 110950));
      const tot = D[D.length - 1],
        secs = Math.min(75, Math.max(9, tot / 150)),
        at = (d) => {
          let lo = 1,
            hi = D.length - 1;
          while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (D[m] < d) lo = m + 1;
            else hi = m;
          }
          const k = Math.min(1, Math.max(0, (d - D[lo - 1]) / (D[lo] - D[lo - 1] || 1)));
          return mix(q[lo - 1], q[lo], k);
        },
        way = (a, b) => Math.atan2((b[0] - a[0]) * kx, (b[1] - a[1]) * 110950) / RAD,
        zoom = tot > 15000 ? 16.4 : 17.1;
      let bear = way(at(0), at(Math.min(220, tot))),
        t = 0,
        then = 0;
      map.flyTo({ center: at(0), zoom, pitch: 68, bearing: bear, padding: pad(), duration: calm ? 0 : 1500 });
      const run = { on: true };
      riding = run;
      city.riding = true;
      opts.onRide?.(0);
      const go = (n) => {
        if (!run.on || gone) return;
        const dt = then ? Math.min(0.12, (n - then) / 1000) : 0;
        then = n;
        t += dt / secs;
        const e = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2,
          d = Math.min(1, e) * tot,
          to = way(at(Math.max(0, d - 90)), at(Math.min(tot, d + 230)));
        bear += (((to - bear + 540) % 360) - 180) * Math.min(1, dt * 1.4);
        map.jumpTo({ center: at(d), bearing: bear, zoom, pitch: 68, padding: pad() });
        opts.onRide?.(Math.min(1, e));
        if (t < 1) return requestAnimationFrame(go);
        stop();
        done?.();
      };
      setTimeout(() => requestAnimationFrame(go), calm ? 0 : 1550);
    },
    // out of one place, along the line over the world, and down into the other
    flight(from, to) {
      stop();
      const p = arc([from.lng, from.lat], [to.lng, to.lat], 160),
        far = km(from, to),
        end = { lng: p[p.length - 1][0], lat: to.lat, zoom: 13.4 };
      if (calm) return void goTo({ ...to, zoom: 13.4 });
      const secs = Math.min(11, 6 + far / 1500),
        high = Math.max(small ? 1.5 : 2, Math.min(9, Math.log2(40075 / far) + (small ? -0.4 : 0.5))),
        low = Math.max(high, 13.2),
        soft = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * x * (x * (x * 6 - 15) + 10)),
        e = document.createElement("div"),
        run = { on: true };
      e.className = "fr-fly";
      e.append(document.createElement("i"));
      const spark = new ml.Marker({ element: e, opacityWhenCovered: "0" }).setLngLat(p[0]).addTo(map);
      riding = run;
      run.end = () => spark.remove();
      opts.onRide?.(0);
      let t = 0,
        then = 0,
        asked = false;
      const go = (n) => {
        if (!run.on || gone) return;
        t += then ? Math.min(0.1, (n - then) / 1000) / secs : 0;
        then = n;
        const s = soft(0.2, 0.8, t) * (p.length - 1),
          i = Math.min(p.length - 2, Math.floor(s)),
          at = mix(p[i], p[i + 1], s - i),
          z = t < 0.5 ? low + (high - low) * soft(0, 0.42, t) : high + (end.zoom - high) * soft(0.58, 1, t);
        spark.setLngLat(at);
        map.jumpTo({ center: at, zoom: z, bearing: 0, pitch: tilt(14) * soft(9, 13.4, z), padding: pad() });
        // the squares there set out while he is still coming down
        if (t > 0.6 && !asked) (asked = true), city.want(end.lng, end.lat);
        opts.onRide?.(Math.min(1, t));
        if (t < 1) return requestAnimationFrame(go);
        stop();
      };
      requestAnimationFrame(go);
    },
    stop,
    // names on the ground near where he looks, for the search box while he types
    search(t) {
      const seen = new Set(),
        out = [],
        c = map.getCenter();
      for (const [sourceLayer, kind] of [["place", ""], ["poi", ""], ["transportation_name", "street"]])
        for (const f of map.querySourceFeatures("omt", { sourceLayer })) {
          const p = f.properties,
            n = p.name_en || p["name:latin"] || p.name;
          if (!n || seen.has(n) || !n.toLowerCase().includes(t)) continue;
          seen.add(n);
          const g = f.geometry.coordinates,
            q = f.geometry.type === "Point" ? g : f.geometry.type === "LineString" ? g[g.length >> 1] : g[0]?.[g[0].length >> 1];
          if (!q || typeof q[0] !== "number") continue;
          out.push({ name: n, kind: kind || String(p.subclass || p.class || "place").replace(/_/g, " "), lng: q[0], lat: q[1], d: km({ lng: q[0], lat: q[1] }, c) + (n.toLowerCase().startsWith(t) ? 0 : 3) });
        }
      return out.sort((a, b) => a.d - b.d).slice(0, 6);
    },
    pause(on) {
      paused = on;
      city.off = on;
      flow.pause(on);
      if (!on) map.triggerRepaint();
    },
    resize: () => map.resize(),
    dispose() {
      gone = true;
      cancelAnimationFrame(beat);
      clearInterval(hourly);
      flow.stop();
      stop();
      city.dispose();
      map.remove();
    },
  };
  city.gaze(begin.lng, begin.lat);
  want(true);
  map.setPadding(pad());
  return api;
}
