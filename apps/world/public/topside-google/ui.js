/* global ROOM, HOME, PLACES, QUESTS, KINDS, openHaven */
/* exported startUI, calm */
// The page around the map: quests, places, search, the open quest, and saving a spot. The map itself is handed in as M.
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const calm = matchMedia("(prefers-reduced-motion:reduce)").matches;
const phone = () => innerWidth <= 800;
const keep = {
  get(k, d) {
    try {
      return JSON.parse(localStorage.getItem("topside-" + k)) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem("topside-" + k, JSON.stringify(v));
    } catch {
      /* private window: nothing is remembered */
    }
  },
};
const UI = {
  tab: "quests",
  cat: "All",
  open: null,
  text: "",
  been: new Set(
    keep.get(
      "been",
      PLACES.filter((p) => p.been).map((p) => p.id),
    ),
  ),
  done: new Set(keep.get("done", [])),
};
PLACES.push(...keep.get("mine", []));
const place = (id) => (id === "home" ? HOME : PLACES.find((p) => p.id === id));
const questAt = (id) => QUESTS.find((q) => q.at === id);
const color = (p) => ROOM[p.room][1];
let toast;
function say(t) {
  $("#say").textContent = t;
  $("#say").hidden = false;
  clearTimeout(toast);
  toast = setTimeout(() => ($("#say").hidden = true), 4200);
}
const row = (id, name, sub, right, on, c) =>
  `<button class="row" data-id="${esc(id)}" style="--c:${c}"><i class="dot${on ? " on" : ""}"></i><span><b>${esc(name)}</b><small>${esc(sub)}</small></span><em>${esc(right)}</em></button>`;
const far = (p) => {
  const x = (p.lng - HOME.lng) * 85600,
    y = (p.lat - HOME.lat) * 110950;
  return (Math.hypot(x, y) / 1609).toFixed(1) + " mi";
};

function list() {
  const t = UI.text.trim().toLowerCase();
  if (t) {
    const hits = PLACES.filter((p) => (p.name + p.kind + p.cat).toLowerCase().includes(t)).map((p) =>
      row(p.id, p.name, p.kind, far(p), UI.been.has(p.id), color(p)),
    );
    const qs = QUESTS.filter((q) => q.name.toLowerCase().includes(t)).map((q) => row(q.at, q.name, q.when, q.kind, UI.been.has(q.at), color(place(q.at))));
    const more = UI.M.search ? UI.M.search(t) : [];
    UI.more = more;
    return (
      (qs.length ? "<h3>Quests</h3>" + qs.join("") : "") +
      (hits.length ? "<h3>Your places</h3>" + hits.join("") : "") +
      (more.length ? "<h3>On the map</h3>" + more.map((m, i) => row("~" + i, m.name, m.sub, "", false, "#a19d95")).join("") : "") +
      (UI.M.ask ? `<div class="acts"><button class="b" id="askg">Search Google for “${esc(UI.text.trim())}”</button></div>` : "") +
      (!qs.length && !hits.length && !more.length && !UI.M.ask ? '<p class="none">Nothing by that name here. Try a street or a kind of place.</p>' : "")
    );
  }
  if (UI.tab === "quests")
    return Object.entries(KINDS)
      .map(
        ([k, h]) =>
          `<h3>${h}</h3>` +
          QUESTS.filter((q) => q.kind === k)
            .map((q) =>
              row(
                q.at,
                q.name,
                q.when === "Any time" ? place(q.at).name : q.when,
                UI.been.has(q.at) && UI.done.has(q.at) ? "Done" : far(place(q.at)),
                UI.done.has(q.at),
                color(place(q.at)),
              ),
            )
            .join(""),
      )
      .join("");
  const cats = ["All", ...new Set(PLACES.map((p) => p.cat))],
    show = PLACES.filter((p) => UI.cat === "All" || p.cat === UI.cat);
  return (
    `<div id="chips">${cats.map((c) => `<button aria-pressed="${c === UI.cat}" data-cat="${esc(c)}">${esc(c)}</button>`).join("")}</div>` +
    row("home", "Home", "Opens into the Haven", "", true, ROOM.haven[1]) +
    show.map((p) => row(p.id, p.name, p.kind, far(p), UI.been.has(p.id), color(p))).join("") +
    '<div class="acts"><button class="b" id="add">Save a new place</button></div>'
  );
}
function detail(id) {
  const p = place(id),
    q = questAt(id),
    on = UI.been.has(id);
  if (id === "home")
    return `<button id="back">Back</button><div class="d" style="--c:${color(p)}"><p class="k">The Haven</p><h2>Home</h2><p>${esc(UI.M.homeLine)}</p><div class="acts"><button class="b p" id="enter">Go inside</button></div><p class="when" style="color:var(--mute)">A stand-in building for this demo.</p></div>`;
  return `<button id="back">Back</button><div class="d" style="--c:${color(p)}"><p class="k">${q ? `${esc(q.kind)} from ${esc(q.by)}` : esc(p.kind)}</p><h2>${esc(q ? q.name : p.name)}</h2><p class="when">${esc(q ? `${p.name}. ${q.when}` : p.note || "Saved by you")}</p>
  ${q ? `<blockquote>${esc(q.say)}</blockquote>` : ""}
  <div class="trip" id="trip"><p><b>…</b><span>from home</span></p></div>
  <div class="acts"><button class="b p" id="ride">Ride the route</button><button class="b" id="been">${on ? "Not been after all" : "I've been here"}</button><a class="b" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(p.mine ? p.lat + "," + p.lng : p.name + " Denver")}">Directions</a></div>
  ${q ? `<h3>To do there</h3><div class="steps">${q.steps.map((s, i) => `<label><input type="checkbox" id="st-${id}-${i}" ${UI.done.has(id + i) || UI.done.has(id) ? "checked" : ""}><span>${esc(s)}</span></label>`).join("")}</div>${p.note ? `<h3>Your note</h3><p>${esc(p.note)}</p>` : ""}` : ""}
  ${UI.M.card ? '<details class="extra"><summary>Hours, photos and reviews from Google</summary><div id="gcard"></div></details>' : ""}
  ${p.mine ? '<div class="acts"><button class="b" id="drop">Remove this place</button></div>' : ""}</div>`;
}
function adding() {
  return `<button id="back">Back</button><div class="d" style="--c:var(--gold)"><h2>Save a new place</h2><p>Move the map until the ring sits on it.</p><form class="new" id="new"><input id="nn" required maxlength="40" placeholder="What is it called?" aria-label="Name"><select id="nc" aria-label="Kind of place">${["Food", "Shows", "Sport", "Art", "Outdoors", "Errands", "Travel"].map((c) => `<option>${c}</option>`).join("")}</select><div class="acts"><button class="b p">Save it here</button></div></form></div>`;
}
function draw() {
  const n = PLACES.filter((p) => UI.been.has(p.id)).length;
  $("#built").textContent = `${n} of ${PLACES.length} places ${UI.M.word}`;
  $("#bar i").style.width = (n / PLACES.length) * 100 + "%";
  for (const b of $("#tabs").children) b.setAttribute("aria-selected", b.dataset.tab === UI.tab);
  $("#panel").classList.toggle("det", !!UI.open);
  $("#cross").hidden = UI.open !== "+";
  $("#body").innerHTML = UI.open === "+" ? adding() : UI.open ? detail(UI.open) : list();
  UI.M.marks();
}
async function show(id) {
  UI.open = id;
  $("#panel").classList.remove("up", "down");
  draw();
  $("#body").scrollTop = 0;
  if (id === "+") return cross();
  if (id === "home") {
    UI.M.route(null);
    return UI.M.fly(HOME, { near: 1 });
  }
  if (!id) return UI.M.route(null);
  const r = await UI.M.route(id).catch(() => null);
  if (UI.open !== id) return;
  const t = $("#trip");
  if (t)
    t.innerHTML = r
      ? `<p><b>${(r.m / 1609).toFixed(1)} mi</b><span>from home</span></p><p><b>${Math.max(1, Math.round(r.s / 60))} min</b><span>driving</span></p><p><b>${Math.round(r.m / 80)} min</b><span>on foot</span></p>`
      : `<p><b>${far(place(id))}</b><span>from home, straight across</span></p>`;
}
function cross() {
  const b = UI.M.middle();
  $("#cross").style.cssText = `left:${b[0]}px;top:${b[1]}px`;
}
function enter() {
  UI.M.fly(HOME, { dive: 1 }).then(() =>
    openHaven(() => {
      UI.M.fly(HOME, { near: 1 });
    }),
  );
}
function startUI(M) {
  UI.M = M;
  $("#panel").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tab) {
      UI.tab = b.dataset.tab;
      UI.text = $("#find").value = "";
      return show(null);
    }
    if (b.dataset.cat) {
      UI.cat = b.dataset.cat;
      return draw();
    }
    if (b.dataset.id?.startsWith("~")) {
      const m = UI.more[+b.dataset.id.slice(1)];
      if (phone()) $("#find").blur();
      return M.fly(m, { near: 1 });
    }
    if (b.dataset.id) return show(b.dataset.id);
    const id = UI.open;
    if (b.id === "back") {
      show(null);
      M.all();
    } else if (b.id === "add") show("+");
    else if (b.id === "enter") enter();
    else if (b.id === "ride") {
      if (phone()) $("#panel").classList.add("down");
      M.ride(id);
    } else if (b.id === "askg") M.ask(UI.text.trim());
    else if (b.id === "been") {
      const now = !UI.been.delete(id);
      if (now) UI.been.add(id);
      keep.set("been", [...UI.been]);
      draw();
      show(id);
      M.built(id, now);
      say(now ? M.yay(place(id).name) : "Taken off the places you've been.");
    } else if (b.id === "drop") {
      PLACES.splice(PLACES.indexOf(place(id)), 1);
      UI.been.delete(id);
      keep.set(
        "mine",
        PLACES.filter((p) => p.mine),
      );
      show(null);
    } else if (b.id === "grip") {
      const p = $("#panel").classList;
      if (p.contains("down")) p.remove("down");
      else if (p.contains("up")) p.replace("up", "down");
      else p.add("up");
    }
  };
  $("#panel").addEventListener("change", (e) => {
    if (!e.target.id.startsWith("st-")) return;
    const k = e.target.id.slice(3).replace("-", "");
    if (e.target.checked) UI.done.add(k);
    else UI.done.delete(k);
    const q = questAt(UI.open);
    if (q.steps.every((_, i) => UI.done.has(UI.open + i))) {
      UI.done.add(UI.open);
      say(`${q.by} considers this settled.`);
    } else UI.done.delete(UI.open);
    keep.set("done", [...UI.done]);
  });
  $("#panel").addEventListener("submit", (e) => {
    e.preventDefault();
    const c = M.center(),
      p = {
        id: "m" + Date.now(),
        name: $("#nn").value.trim(),
        cat: $("#nc").value,
        kind: "Saved by you",
        room: "haven",
        lat: c.lat,
        lng: c.lng,
        up: 12,
        note: "",
        mine: 1,
      };
    if (!p.name) return;
    PLACES.push(p);
    keep.set(
      "mine",
      PLACES.filter((x) => x.mine),
    );
    show(p.id);
    say("Saved.");
  });
  $("#panel").addEventListener("toggle", (e) => e.target.open && M.card?.(place(UI.open), $("#gcard")), true);
  $("#find").oninput = (e) => {
    UI.text = e.target.value;
    UI.open = null;
    draw();
  };
  $("#find").onfocus = () => phone() && $("#panel").classList.add("up");
  $("#find").onkeydown = (e) => {
    if (e.key === "Enter") $("#body .row")?.click();
  };
  addEventListener("resize", () => UI.open === "+" && cross());
  addEventListener("keydown", (e) => e.key === "Escape" && !$("#haven") && UI.open && show(null));
  draw();
}
