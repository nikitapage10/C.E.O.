/**
 * Topside on Google's real 3D city: five looks, laid over Google's map (a test page, not linked from the Desk yet).
 * The key comes from /api/topside-google for a signed-in browser, one per visit, and is only held in memory.
 * Quests are samples and home is a stand-in block. City data: roads © OpenStreetMap contributors.
 */
const CITY = {
  pl: {
    home: [-274, 555],
    station: [-830, -78],
    coors: [-334, -433],
    mile: [-2550, 899],
    art: [86, 1642],
    ogden: [1275, 1298],
    city: [3363, 444],
    conf: [-1558, -300],
    shop: [-727, -588],
  },
  rt: {
    station: [-264, 560, -208, 504, -232, 472, -584, 136, -480, 32, -704, -192, -832, -72],
    coors: [-264, 560, -208, 504, -232, 472, -584, 136, -480, 32, -552, -48, -256, -352],
    mile: [
      -264, 560, -816, 1112, -840, 1152, -848, 1288, -888, 1312, -1232, 1312, -1424, 1296, -2384, 1272, -2360, 1176, -2304, 1096, -2288, 1048, -2288, 984,
      -2312, 912, -2400, 800,
    ],
    art: [-264, 560, -208, 504, -176, 528, 248, 960, 248, 1680, 88, 1680],
    ogden: [-264, 560, -208, 504, -176, 528, 232, 936, 248, 960, 248, 1312, 328, 1312, 360, 1328, 1272, 1328],
    city: [-264, 560, -208, 504, -128, 576, -24, 480, 232, 736, 264, 792, 2608, 800, 2616, 144, 3032, 88, 3360, 96],
    conf: [-264, 560, -416, 712, -1496, -368],
    shop: [-264, 560, -208, 504, -232, 472, -584, 136, -480, 32, -552, -48, -392, -200, -344, -264, -440, -344, -712, -632, -736, -600],
  },
};
const LON0 = -104.9903,
  LAT0 = 39.752,
  KX = 111320 * Math.cos((LAT0 * Math.PI) / 180),
  KY = 110950,
  GROUND = 1600;
const ll = (x, z, a) => ({ lat: LAT0 - z / KY, lng: LON0 + x / KX, altitude: a || 0 });
const Q = [
  {
    id: "shop",
    kind: "errand",
    name: "Pick up the groceries",
    place: "King Soopers",
    ask: "King Soopers, 1950 Chestnut Pl, Denver",
    day: "Today",
    time: "5:30 PM",
    note: ["Usual order", "Chicken, eggs, sourdough"],
  },
  {
    id: "station",
    kind: "errand",
    name: "Meet the 6:15 train",
    place: "Union Station",
    ask: "Denver Union Station",
    day: "Thu Dec 24",
    time: "6:15 PM",
    note: ["Your note", "Meet under the clock"],
  },
  {
    id: "mile",
    kind: "charter",
    name: "Football with friends",
    place: "Empower Field",
    ask: "Empower Field at Mile High, Denver",
    day: "Sun Dec 27",
    time: "2:00 PM",
    note: ["Your note", "Tickets are in the group chat"],
  },
  {
    id: "ogden",
    kind: "charter",
    name: "Show at the Ogden",
    place: "Ogden Theatre",
    ask: "Ogden Theatre, Denver",
    day: "Fri Jan 8",
    time: "8:00 PM",
    note: ["Your note", "Doors an hour before"],
  },
  {
    id: "art",
    kind: "rumour",
    name: "The building that fell over",
    place: "Denver Art Museum",
    ask: "Denver Art Museum",
    day: "Any time",
    time: "",
    note: ["Why it is here", "Saved for a slow Sunday"],
  },
  {
    id: "conf",
    kind: "rumour",
    name: "Where the two rivers meet",
    place: "Confluence Park",
    ask: "Confluence Park, Denver",
    day: "Any time",
    time: "",
    note: ["Why it is here", "Good walk from downtown"],
  },
];
const KIND = { charter: "Charter", errand: "Errand", rumour: "Rumour" };
const IC = {
  charter: '<svg viewBox="0 0 18 18"><path d="M9 1l7 8-7 8-7-8z" fill="currentColor"/></svg>',
  errand: '<svg viewBox="0 0 18 18"><circle cx="9" cy="9" r="6" fill="currentColor"/></svg>',
  rumour: '<svg viewBox="0 0 18 18"><circle cx="9" cy="9" r="6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-dasharray="3 2.4"/></svg>',
  home: '<svg viewBox="0 0 18 18"><path d="M2 9l7-7 7 7v7H2z" fill="currentColor"/></svg>',
};
// cam: yaw, pitch above the ground, distance. mark: what stands on the place you picked.
const LOOKS = [
  {
    id: "noir",
    name: "Gold Noir",
    line: "The real city, drained to black and gold. A shaft of light stands on the quest.",
    yaw: 0.75,
    pitch: 0.42,
    dist: 2300,
    route: ["#ffffff", 9, "#000000"],
    mark: "beam",
    col: "#ffffff",
  },
  {
    id: "blue",
    name: "Blue Hour",
    line: "Always just after sunset. Every saved place keeps a light on.",
    yaw: 1.1,
    pitch: 0.3,
    dist: 2500,
    route: ["#ffd9ae", 8, "#ff9a50"],
    mark: "lamps",
    col: "#ffdfb0",
  },
  {
    id: "comic",
    name: "Comic Print",
    line: "Photographs pushed through a cheap press, with a route in marker pen.",
    yaw: -0.5,
    pitch: 0.55,
    dist: 2300,
    route: ["#ffd21f", 12, "#14121f"],
    mark: "block",
    col: "#ff3b2f",
  },
  {
    id: "blueprint",
    name: "Blueprint",
    line: "The city as a survey drawing. Rings mark each half mile from home.",
    yaw: 0.12,
    pitch: 0.85,
    dist: 3300,
    route: ["#000000", 9, "#000000"],
    mark: "rings",
    col: "#000000",
  },
  {
    id: "toy",
    name: "Toy City",
    line: "Sharp in the middle, soft at the edges, so real Denver looks like a tabletop.",
    yaw: 0.45,
    pitch: 0.62,
    dist: 2500,
    route: ["#ffffff", 12, "#e0476f"],
    mark: "pads",
    col: "#e0476f",
  },
];
let S = 0,
  sel = "station",
  cardOpen = innerWidth > 860;
const $ = (s) => document.querySelector(s),
  still = matchMedia("(prefers-reduced-motion:reduce)").matches;
const miles = (id) => {
  const r = CITY.rt[id];
  let d = 0;
  for (let i = 2; i < r.length; i += 2) d += Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]);
  return d / 1609;
};
const ring = (x, z, r, n = 40) => Array.from({ length: n + 1 }, (_, i) => [x + Math.cos((i / n) * 6.28319) * r, z + Math.sin((i / n) * 6.28319) * r]);
// The overlays for a look, as plain shapes either city can draw.
function shapes() {
  const L = LOOKS[S],
    o = [],
    [x, z] = CITY.pl[sel],
    [hx, hz] = CITY.pl.home,
    r = CITY.rt[sel],
    p = [];
  for (let i = 0; i < r.length; i += 2) p.push([r[i], r[i + 1]]);
  o.push({ t: "line", p, c: L.route[0], w: L.route[1], o: L.route[2] });
  if (L.mark == "beam") {
    o.push({ t: "prism", p: ring(x, z, 34, 6), h: 900, c: L.col, a: 0.34 });
    o.push({ t: "prism", p: ring(x, z, 12, 6), h: 1400, c: L.col, a: 0.6 });
  }
  if (L.mark == "lamps")
    for (const k of [...Q.map((q) => q.id), "home"]) {
      const [a, b] = CITY.pl[k];
      o.push({ t: "prism", p: ring(a, b, k == sel ? 22 : 9, 8), h: k == sel ? 620 : 300, c: L.col, a: k == sel ? 0.6 : 0.45 });
    }
  if (L.mark == "block") o.push({ t: "prism", p: ring(x, z, 110, 24), h: 70, c: L.col, a: 0.5 });
  if (L.mark == "rings") {
    for (const k of [1, 2, 3]) o.push({ t: "line", p: ring(hx, hz, 804.5 * k, 72), c: L.col, w: k == 1 ? 6 : 4, o: L.col });
    o.push({ t: "prism", p: ring(x, z, 60, 4), h: 160, c: L.col, a: 0.55 });
  }
  if (L.mark == "pads")
    for (const [i, q] of Q.entries()) {
      const [a, b] = CITY.pl[q.id];
      o.push({
        t: "prism",
        p: ring(a, b, q.id == sel ? 130 : 80, 28),
        h: 14,
        c: ["#ffb020", "#3aa7e0", "#e0476f", "#8d5be0", "#25b58a", "#ff7a3d"][i],
        a: 0.75,
      });
    }
  return o;
}
const pinEl = (k, q) => {
  const e = document.createElement("button");
  e.type = "button";
  e.className = "pin" + (k == sel ? " sel" : "");
  e.innerHTML = IC[q ? q.kind : "home"] + (q ? q.place : "Home");
  if (q) e.onclick = () => pick(k);
  return e;
};
const view = () => {
  const L = LOOKS[S],
    p = CITY.pl[sel],
    h = CITY.pl.home,
    k = innerWidth > 860 ? 0.72 : 0.95,
    d = Math.hypot(p[0] - h[0], p[1] - h[1]);
  return { x: p[0] * k + h[0] * (1 - k), z: p[1] * k + h[1] * (1 - k), yaw: L.yaw, pitch: L.pitch, dist: L.dist * Math.min(1.25, 0.62 + d / 3200) };
};

/* What the Desk hands out: a key for one map load, or leave to ask for one place card. */
const WHY = {
  "used-up": "That is today's allowance of Google's free demo key. It starts again at 1 AM Mountain.",
  "not-set-up": "The Google key has not reached the Desk yet.",
  "try-again": "The Desk could not count this visit, so it did not load Google. Try again in a minute.",
};
async function ask(use) {
  const r = await fetch("/api/topside-google", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ use }),
  }).catch(() => null);
  if (!r) throw Error("The Desk did not answer. Check the connection.");
  const b = await r.json().catch(() => ({}));
  if (r.status == 401) {
    const e = Error("Sign in to the Desk first, then come back to this page.");
    e.signin = true;
    throw e;
  }
  if (!r.ok) throw Error(WHY[b.error] || "The Desk could not open Google's map.");
  return b;
}

/* Google's city */
const Goog = {
  async start(key) {
    await new Promise((ok, no) => {
      window.gm_authFailure = () => no(Error("Google refused that key."));
      window.__g = ok;
      const s = document.createElement("script");
      s.src = "https://maps.googleapis.com/maps/api/js?v=weekly&loading=async&libraries=maps3d&callback=__g&key=" + encodeURIComponent(key);
      s.onerror = () => no(Error("Google's map did not load. Check the connection."));
      document.head.append(s);
      setTimeout(() => no(Error("Google did not answer.")), 20000);
    });
    this.M = await google.maps.importLibrary("maps3d");
    const v = view();
    this.map = new this.M.Map3DElement({ ...this.cam(v), mode: "SATELLITE", defaultUIHidden: true });
    this.own = [];
    this.map.addEventListener("gmp-error", () => say("Google could not start its 3D map with this key."));
    window.gm_authFailure = () => say("Google refused that key.");
    document.querySelector("#stage").replaceChildren(this.map);
    document.documentElement.style.setProperty("--foot", "34px");
  },
  cam: (v) => ({ center: ll(v.x, v.z, GROUND), range: v.dist, tilt: 90 - v.pitch * 57.2958, heading: (((-v.yaw * 57.2958) % 360) + 360) % 360 }),
  fly() {
    this.map.flyCameraTo({ endCamera: this.cam(view()), durationMillis: still ? 0 : 1800 });
  },
  draw() {
    for (const e of this.own) e.remove();
    this.own = [];
    const M = this.M,
      add = (e) => {
        this.map.append(e);
        this.own.push(e);
      };
    for (const s of shapes()) {
      if (s.t == "line") {
        const e = new M.Polyline3DElement({
          strokeColor: s.c,
          strokeWidth: s.w,
          outerColor: s.o,
          outerWidth: 0.4,
          altitudeMode: "CLAMP_TO_GROUND",
          drawsOccludedSegments: true,
        });
        e.path = s.p.map((p) => ll(...p));
        add(e);
      } else {
        const e = new M.Polygon3DElement({
          fillColor:
            s.c +
            Math.round(s.a * 255)
              .toString(16)
              .padStart(2, "0"),
          strokeColor: s.c,
          strokeWidth: 2,
          altitudeMode: "RELATIVE_TO_GROUND",
          extruded: true,
          drawsOccludedSegments: false,
        });
        e.path = s.p.map((p) => ll(...p, s.h));
        add(e);
      }
    }
    for (const [k, q] of [["home"], ...Q.map((q) => [q.id, q])]) {
      const e = new M.MarkerElement({ position: ll(...CITY.pl[k], k == "home" ? 110 : 80), altitudeMode: "RELATIVE_TO_GROUND" });
      e.append(pinEl(k, q));
      add(e);
    }
  },
  async card(q, box) {
    box.textContent = "Asking Google";
    try {
      const { Place } = await google.maps.importLibrary("places");
      this.id ??= {};
      await ask("place");
      this.id[q.id] ??= (await Place.searchByText({ textQuery: q.ask, fields: ["id"], maxResultCount: 1 })).places[0].id;
      const c = document.createElement("gmp-place-details-compact"),
        r = document.createElement("gmp-place-details-place-request");
      c.setAttribute("orientation", "vertical");
      r.setAttribute("place", this.id[q.id]);
      c.append(r, document.createElement("gmp-place-standard-content"));
      box.replaceChildren(c);
    } catch (e) {
      box.textContent = e.message || "Google did not return this place.";
    }
  },
};

const say = (t) => {
  const w = $("#wait");
  w.hidden = false;
  w.textContent = t;
};
function ui() {
  const L = LOOKS[S];
  document.body.dataset.s = L.id;
  $("#bar").innerHTML = LOOKS.map((s, i) => `<button data-i="${i}" aria-pressed="${i == S}">${s.name}</button>`).join("");
  $("#ti h1").textContent = L.name;
  $("#ti p").textContent = L.line;
  $("#cal").innerHTML = Q.map(
    (q) => `<button data-q="${q.id}" aria-pressed="${q.id == sel}"><small>${q.day}${q.time ? ", " + q.time : ""}</small><b>${q.name}</b></button>`,
  ).join("");
  const q = Q.find((q) => q.id == sel),
    k = $("#card");
  k.hidden = !cardOpen;
  k.innerHTML = `<p class="k">${KIND[q.kind]}</p><h2>${q.name}</h2><dl><div><dt>When</dt><dd>${q.day}${q.time ? ", " + q.time : ""}</dd></div><div><dt>Where</dt><dd>${q.place}</dd></div><div><dt>From home</dt><dd>${miles(q.id).toFixed(1)} miles by road</dd></div><div><dt>${q.note[0]}</dt><dd>${q.note[1]}</dd></div></dl><div class="g"></div><div class="acts"><button class="b p" id="gi">Rating and hours</button><a class="b" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q.place + " Denver")}">Directions</a></div><button id="cl">Close</button>`;
  $("#gi").onclick = () => Goog.card(q, $("#card .g"));
  $("#cl").onclick = () => {
    cardOpen = false;
    ui();
  };
  const y = $("#cal"),
    b = $("#cal [aria-pressed=true]");
  if (y.scrollWidth > y.clientWidth) y.scrollLeft = b.offsetLeft - 14;
  Goog.draw();
}
function look(i) {
  S = i;
  ui();
  Goog.fly();
  $("#bar").children[i].scrollIntoView({ block: "nearest", inline: "nearest" });
}
function pick(id) {
  sel = id;
  cardOpen = true;
  ui();
  Goog.fly();
}
$("#bar").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) look(+b.dataset.i);
};
$("#cal").onclick = (e) => {
  const b = e.target.closest("button");
  if (b) pick(b.dataset.q);
};
$("#raw").onclick = () => {
  const r = document.body.classList.toggle("raw");
  $("#raw").textContent = r ? "Show the look" : "Show it unstyled";
  $("#raw").setAttribute("aria-pressed", r);
};
addEventListener("keydown", (e) => {
  if (!Goog.map || e.metaKey || e.ctrlKey || e.target.matches("input")) return;
  if (/^[1-5]$/.test(e.key)) look(e.key - 1);
});
(async () => {
  try {
    await Goog.start((await ask("map")).key);
    document.body.classList.add("live");
    ui();
    $("#wait").hidden = true;
  } catch (e) {
    say(e.message);
    if (e.signin) {
      const a = document.createElement("a");
      a.href = "/";
      a.textContent = "Open the Desk";
      $("#wait").append(a);
    }
  }
})();
