/* global $, esc, calm, phone, keep, UI, HOME, PLACES, place, questAt, color, say, show, startUI */
// The same map page on Google's own 3D city. Google draws the city, its street names, the route and the place card; the quests, places and markers are ours.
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
  if (r.status === 401) throw Error("Sign in to the Desk first, then come back to this page.");
  const b = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(WHY[b.error] || "The Desk could not open Google's map.");
  return b;
}
const TOP = { lat: 39.7492, lng: -104.9992, altitude: 1590 };
const GROUND = 1590;
(async () => {
  $("#wait").textContent = "Opening Google's city";
  const { key } = await ask("map");
  await new Promise((ok, no) => {
    window.gm_authFailure = () => no(Error("Google refused the key."));
    window.__g = ok;
    const s = document.createElement("script");
    s.src = "https://maps.googleapis.com/maps/api/js?v=weekly&loading=async&libraries=maps3d&callback=__g&key=" + encodeURIComponent(key);
    s.onerror = () => no(Error("Google's map did not load. Check the connection."));
    document.head.append(s);
    setTimeout(() => no(Error("Google did not answer.")), 25000);
  });
  const G = await google.maps.importLibrary("maps3d");
  const view = () => ({ center: shift(TOP, phone() ? 5200 : 3900, 325), range: phone() ? 5200 : 3900, tilt: 63, heading: 325 });
  let map = null;
  map = new G.Map3DElement({
    ...view(),
    ...(calm ? {} : { range: view().range * 1.7, tilt: 48 }),
    mode: "HYBRID",
    defaultUIHidden: true,
    gestureHandling: "GREEDY",
  });
  $("#map").replaceChildren(map);
  // Google's city can take several seconds to appear, so the page says so until it settles
  const drawn = new Promise((r) => {
    map.addEventListener("gmp-steadychange", (e) => e.isSteady && r());
    setTimeout(r, 14000);
  });
  map.addEventListener("gmp-error", () => say("Google could not start its 3D map on this device."));

  // Google centres on the whole screen, so the middle is moved to keep the subject clear of the panel
  function shift(p, range, heading) {
    const h = (heading * Math.PI) / 180,
      m = (2 * range * Math.tan((17.5 * Math.PI) / 180)) / (map?.offsetHeight || innerHeight);
    // on a phone the map stops where the panel starts, so its middle is already clear
    const right = phone() ? 0 : -196 * m,
      up = 0;
    const e = right * Math.cos(h) + up * Math.sin(h),
      n = -right * Math.sin(h) + up * Math.cos(h);
    return { lat: p.lat + n / 110950, lng: p.lng + e / 85600, altitude: p.altitude ?? GROUND };
  }
  let going = 0;
  function go(cam, ms = 1900) {
    going++;
    map.stopCameraAnimation?.();
    if (calm) Object.assign(map, cam);
    else map.flyCameraTo({ endCamera: cam, durationMillis: ms });
    return new Promise((r) => setTimeout(r, calm ? 0 : ms));
  }
  /* markers */
  const pins = {};
  function pin(p) {
    const e = document.createElement("div");
    e.className = "pin";
    e.style.setProperty("--c", color(p));
    e.innerHTML = "<span></span><i></i><u></u>";
    const m = new G.MarkerElement({
      position: { lat: p.lat, lng: p.lng, altitude: p.up + 4 },
      altitudeMode: "RELATIVE_TO_GROUND",
      title: p.name,
      collisionBehavior: "REQUIRED",
    });
    m.append(e);
    const hit = (v) => {
      v.stopPropagation();
      show(p.id);
    };
    m.addEventListener("gmp-click", hit);
    e.addEventListener("click", hit);
    map.append(m);
    return { p, e, m };
  }
  let line = [];
  const known = {};
  const M = {
    word: "visited",
    homeLine: "Go down through the roof and the map becomes the Haven.",
    yay: (n) => `${n} is on the list of places you've been.`,
    marks() {
      for (const p of [HOME, ...PLACES]) {
        const o = (pins[p.id] ||= pin(p)),
          q = questAt(p.id),
          quests = UI.tab === "quests";
        $("span", o.e).innerHTML = (q && quests && !UI.done.has(p.id) ? `<small>${esc(q.kind)}</small>` : "") + esc(p.name);
        o.e.classList.toggle("on", p.id === "home" || UI.been.has(p.id));
        o.e.classList.toggle("sel", p.id === UI.open);
        o.e.classList.toggle("lo", !!UI.open && UI.open !== "+" && UI.open !== p.id && p.id !== "home");
        o.m.style.display = p.id !== "home" && quests && !q && UI.open !== p.id ? "none" : "";
      }
      for (const id in pins)
        if (!place(id)) {
          pins[id].m.remove();
          delete pins[id];
        }
    },
    all: () => go(view(), 1600),
    fly(p, o = {}) {
      const heading = map.heading || 325,
        range = o.dive ? 130 : o.near ? 750 : 1200,
        tilt = o.dive ? 30 : 62;
      const c = { lat: p.lat, lng: p.lng, altitude: GROUND + (o.dive ? p.up || 20 : 10) };
      return go({ center: o.dive ? c : shift(c, range, heading), range, tilt, heading });
    },
    async route(id) {
      for (const l of line) l.remove();
      line = [];
      if (!id) return null;
      const p = place(id),
        x = (p.lng - HOME.lng) * 85600,
        y = (p.lat - HOME.lat) * 110950,
        heading = map.heading || 325,
        range = Math.max(1500, Math.hypot(x, y) * (phone() ? 2.9 : 2)) + 300;
      go({ center: shift({ lat: (p.lat + HOME.lat) / 2, lng: (p.lng + HOME.lng) / 2, altitude: GROUND }, range, heading), range, tilt: 52, heading });
      if (!known[id]) {
        await ask("route");
        const { Route } = await google.maps.importLibrary("routes");
        const { routes } = await Route.computeRoutes({
          origin: { lat: HOME.lat, lng: HOME.lng },
          destination: { lat: p.lat, lng: p.lng },
          travelMode: "DRIVING",
          fields: ["path", "distanceMeters", "durationMillis"],
        });
        if (!routes?.[0]) return null;
        // kept for this visit only
        known[id] = {
          m: routes[0].distanceMeters,
          s: routes[0].durationMillis / 1000,
          path: routes[0].path.map((q) => ({ lat: +(typeof q.lat === "function" ? q.lat() : q.lat), lng: +(typeof q.lng === "function" ? q.lng() : q.lng) })),
        };
      }
      if (UI.open !== id) return null;
      const l = new G.Polyline3DElement({
        strokeColor: color(p),
        outerColor: "#ffffff",
        outerWidth: 0.35,
        strokeWidth: 12,
        altitudeMode: "CLAMP_TO_GROUND",
        drawsOccludedSegments: true,
      });
      l.path = known[id].path;
      map.append(l);
      line.push(l);
      return known[id];
    },
    async ride(id) {
      const r = known[id];
      if (!r) return M.fly(place(id), { near: 1 });
      // Google's path has hard corners; two rounds of cutting them make the camera turn, not snap
      let q = r.path;
      for (let n = 0; n < 2; n++)
        q = [
          q[0],
          ...q.slice(1).flatMap((b, i) => {
            const a = q[i],
              d = Math.min(0.25, 45 / (Math.hypot((b.lng - a.lng) * 85600, (b.lat - a.lat) * 110950) || 1)),
              on = (k) => ({ lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k });
            return [on(d), on(1 - d)];
          }),
          q[q.length - 1],
        ];
      const L = [0];
      for (let i = 1; i < q.length; i++) L.push(L[i - 1] + Math.hypot((q[i].lng - q[i - 1].lng) * 85600, (q[i].lat - q[i - 1].lat) * 110950));
      const tot = L[L.length - 1],
        at = (d) => {
          let i = 1;
          while (i < L.length - 1 && L[i] < d) i++;
          const k = Math.min(1, Math.max(0, (d - L[i - 1]) / (L[i] - L[i - 1] || 1)));
          return { lat: q[i - 1].lat + (q[i].lat - q[i - 1].lat) * k, lng: q[i - 1].lng + (q[i].lng - q[i - 1].lng) * k };
        },
        way = (a, b) => (Math.atan2((b.lng - a.lng) * 85600, (b.lat - a.lat) * 110950) * 180) / Math.PI;
      let bear = way(at(0), at(Math.min(200, tot)));
      const cam = (d) => ({ center: shift({ ...at(d), altitude: GROUND + 12 }, 520, bear), range: 520, tilt: 56, heading: (bear + 360) % 360 });
      await go(cam(0), 1700);
      const mine = going,
        secs = Math.min(32, Math.max(12, tot / 105));
      let t = 0,
        last = 0;
      const step = (n) => {
        if (going !== mine) return;
        const dt = last ? Math.min(0.05, (n - last) / 1000) : 0;
        last = n;
        t += dt / secs;
        // ease in and out over the first and last sixth, one steady speed between
        const w = 1 / 6,
          x = Math.min(1, t),
          e = (x < w ? (x * x) / (2 * w) : x > 1 - w ? 1 - w - (1 - x) ** 2 / (2 * w) : x - w / 2) / (1 - w),
          d = e * tot,
          want = way(at(Math.max(0, d - 90)), at(Math.min(tot, d + 230)));
        bear += (((want - bear + 540) % 360) - 180) * Math.min(1, dt * 1.3);
        // the pitch and distance were set by the flight here; Google stops loading its city when told the same thing every frame
        const c = cam(d);
        map.center = c.center;
        map.heading = c.heading;
        if (t < 1) requestAnimationFrame(step);
        else {
          say(`${place(id).name}. You're here.`);
          M.fly(place(id), { near: 1 });
        }
      };
      requestAnimationFrame(step);
    },
    built(id, now) {
      if (now) M.fly(place(id));
    },
    // the point under the ring: Google's middle, moved back by the same shift
    center() {
      const c = map.center,
        s = shift({ lat: 0, lng: 0 }, map.range, map.heading || 0);
      return { lat: c.lat - s.lat, lng: c.lng - s.lng };
    },
    middle: () => (phone() ? [innerWidth / 2, map.offsetHeight / 2] : [innerWidth / 2 + 196, innerHeight / 2]),
    async ask(text) {
      try {
        await ask("place");
        const { Place } = await google.maps.importLibrary("places");
        const { places } = await Place.searchByText({
          textQuery: text,
          fields: ["id", "location", "displayName"],
          maxResultCount: 1,
          locationBias: { center: { lat: HOME.lat, lng: HOME.lng }, radius: 9000 },
        });
        const f = places[0];
        if (!f) return say("Google found nothing by that name near here.");
        const p = { lat: f.location.lat(), lng: f.location.lng(), up: 10 };
        M.fly(p, { near: 1 });
        for (const l of line) l.remove();
        const m = new G.MarkerElement({
          position: { lat: p.lat, lng: p.lng, altitude: 20 },
          altitudeMode: "RELATIVE_TO_GROUND",
          collisionBehavior: "REQUIRED",
        });
        const e = document.createElement("div");
        e.className = "pin sel";
        e.style.setProperty("--c", "#f0ca86");
        e.innerHTML = "<span></span><i></i><u></u>";
        $("span", e).textContent = f.displayName;
        m.append(e);
        map.append(m);
        line = [m];
        if (phone()) $("#panel").classList.remove("up");
      } catch (e) {
        say(e.message || "Google did not answer.");
      }
    },
    async card(p, box) {
      if (!box || box.dataset.on) return;
      box.dataset.on = 1;
      box.textContent = "Asking Google";
      try {
        await ask("place");
        const { Place } = await google.maps.importLibrary("places");
        const { places } = await Place.searchByText({ textQuery: p.name + ", Denver", fields: ["id"], maxResultCount: 1 });
        const c = document.createElement("gmp-place-details-compact"),
          r = document.createElement("gmp-place-details-place-request");
        c.setAttribute("orientation", "vertical");
        r.setAttribute("place", places[0].id);
        c.append(r, document.createElement("gmp-place-standard-content"));
        box.replaceChildren(c);
      } catch (e) {
        box.textContent = e.message || "Google did not return this place.";
      }
    },
  };
  for (const n of ["pointerdown", "wheel"]) map.addEventListener(n, () => going++, { capture: true, passive: true });
  const shade = (on) => {
    document.body.classList.toggle("dark", on);
    $("#tdark").setAttribute("aria-pressed", on);
    keep.set("dark", on);
  };
  shade(keep.get("dark", true));
  $("#tools").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.id === "thome") show("home");
    if (b.id === "tdark") shade(!document.body.classList.contains("dark"));
    if (b.id === "tflat") {
      const flat = map.tilt > 8;
      go({ center: map.center, range: map.range, tilt: flat ? 0 : 60, heading: flat ? 0 : 325 }, 900);
      b.textContent = flat ? "3D" : "Flat";
    }
    if (b.id === "tin" || b.id === "tout")
      go({ center: map.center, range: map.range * (b.id === "tin" ? 0.6 : 1.6), tilt: map.tilt, heading: map.heading }, 500);
  };
  // the quests can be read while the city is still loading behind them
  startUI(M);
  window.TOPSIDE = { map, M };
  $("#wait").textContent = "Google is drawing the city";
  $("#wait").classList.add("under");
  if (!calm) setTimeout(() => !going && M.all(), 1500);
  await drawn;
  $("#wait").classList.add("go");
  setTimeout(() => $("#wait").remove(), 700);
})().catch((e) => {
  console.error(e);
  $("#wait").textContent = e.message || "This device could not start the map.";
});
