import type { Page } from "@playwright/test";
import { fakeMeals } from "../../api/_haven/meals.fixture.ts";
import { mergeItems, readItems, type Items } from "../../api/_home/shape.ts";

/** Home's made-up day (#1360): an afternoon at 1:20 with a few of everything, answered in the browser. Nobody's real life. */

const p2 = (n: number) => String(n).padStart(2, "0");
const dayOf = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;

export interface HomeStub {
  /** The clock the page runs on. */
  now: Date;
  items: Items;
  todos: Array<{ id: string; text: string; at: string; updated: string; due?: string; done?: string }>;
  /** Every item the page saved, by key. */
  saved: Record<string, unknown>;
  /** Every change sent to his Google Calendar, in order, and what it holds. */
  asked: Array<Record<string, unknown>>;
  events: Array<Record<string, unknown>>;
  /** Set, Google refuses every change. */
  down: boolean;
  /** Things ticked on a list, in order. */
  ticked: string[];
}

export async function stubHome(page: Page, opts: { signedIn?: boolean; now?: Date; empty?: boolean; google?: boolean; rough?: boolean; pickup?: boolean; parcel?: boolean; sky?: Record<string, unknown> } = {}): Promise<HomeStub> {
  const { signedIn = true, now = new Date(2026, 9, 14, 13, 20), empty = false, google = true, rough = false, pickup = false, parcel = false, sky = {} } = opts;
  const at = now.getTime(), iso = (d: Date) => d.toISOString();
  const day = (n: number) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 12));
  const time = (n: number, h: number) => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, Math.floor(h), (h % 1) * 60));
  const raw: Record<string, { v: unknown; at: number }> = {};
  const put = (k: string, v: unknown) => (raw[k] = { v, at: at - 60_000 });
  const todos: HomeStub["todos"] = [];
  const todo = (id: string, text: string, more: Record<string, unknown> = {}, due?: string) => {
    todos.push({ id: `todo-${id}`, text, at: iso(new Date(at - 86_400_000)), updated: iso(new Date(at - 86_400_000)), ...(due && { due }) });
    put(`task:todo-${id}`, more);
  };
  // How a day looks when most of it was spoken: long, badly heard, more than fits, and no goals or habits yet.
  if (rough) {
    const said = [
      "Stupid can you move the pasta with mushrooms for instead",
      "Send me two or three different ideas one when I press the start button it still doesn't go I'm sorry when I opened up the page so it doesn't go straight to the first step even though it says ready and then also the picture on the left is cut off at the bottom and I'd like that to be fixed before the weekend",
      "Hey Skippy can you please remind me to call the landlord about the thing with the window in the back room",
      "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft",
      "Pay the parking",
      "laundry",
      "Look up whether the museum is open on Monday, and if not then Tuesday, and what the tickets cost for four people",
    ];
    said.forEach((t, i) => todo(`rough${i}`, t, {}, i === 4 ? time(0, 15.25) : undefined));
  }
  // An evening with someone to pick up: their flight, the drive there and back, and four things due at five.
  if (pickup) ["Take the bins out", "Find the spare keys", "Look through the garage and pack for the lake", "Clean the guest room and make the bed"].forEach((t, i) => todo(`pick${i}`, t, {}, time(0, 17)));
  if (!empty && !rough && !pickup) {
    todo("renew1", "Renew the library card", { a: "home", m: 20, p: 1, st: [["Find the old card", 1], ["Fill in the form", 0]] }, time(1, 9));
    todo("vet001", "Call the vet", { a: "home", m: 10, p: 1, w: "now" });
    todo("photos", "Send the photos", { a: "people", m: 15, w: "eve" });
    todo("song01", "Finish the chorus", { a: "mind", m: 45, w: "eve", g: "goalsong" });
    todo("shoes1", "Return the shoes", { a: "home", m: 25, w: "week" });
    todo("hotel1", "Compare three hotels", { a: "out", m: 30, w: "week" });
    todo("bikes1", "Fix the bike light", { a: "home", m: 20, w: "some" });
    const habits: Array<[string, Record<string, unknown>]> = [
      ["water1", { n: "Water", i: "drop", a: "body", m: 8, s: "glasses", rep: [1, 1, 1, 1, 1, 1, 1], part: "day", o: 1 }],
      ["vitam1", { n: "Vitamins", i: "pill", a: "body", m: 1, s: "", rep: [1, 1, 1, 1, 1, 1, 1], part: "am", o: 2 }],
      ["read01", { n: "Read", i: "book", a: "mind", m: 1, s: "ten pages", rep: [1, 1, 1, 1, 1, 0, 0], part: "pm", o: 3 }],
      ["walk01", { n: "Walk", i: "walk", a: "body", m: 1, s: "", rep: [1, 1, 1, 1, 1, 1, 1], part: "day", o: 4 }],
      ["music1", { n: "Make music", i: "spark", a: "mind", m: 1, s: "", rep: [1, 0, 1, 0, 1, 0, 0], part: "pm", g: "goalsong", o: 5 }],
      ["calls1", { n: "Call home", i: "phone", a: "people", m: 1, s: "", rep: [0, 0, 0, 0, 0, 0, 1], part: "week", o: 6 }],
    ];
    for (const [id, v] of habits) put(`habit:${id}`, v);
    for (let i = 0; i < 80; i++) put(`day:${day(-i)}`, { h: { water1: i ? 4 + ((i * 7) % 6) : 5, vitam1: i % 5 ? 1 : 0, read01: i && i % 3 ? 1 : 0, walk01: i % 4 ? 1 : 0, music1: i % 2 }, ...(i < 14 && { mood: 1 + ((i * 3) % 4) }), ...(i === 0 && { energy: 64 }) });
    put("goal:goalrun1", { n: "Run ten kilometers", a: "body", q: "Without stopping", num: { have: 6, want: 10, unit: "km", step: 0.5 }, ms: [], by: day(60), start: day(-40), log: [[day(-40), 10], [day(-28), 25], [day(-14), 40], [day(-5), 55]], o: 1 });
    put("goal:goalsong", { n: "Finish the first song", a: "mind", q: "Three minutes, start to end", ms: [["Verse", 1], ["Chorus", 0], ["Bridge", 0], ["Mix", 0]], by: day(30), start: day(-20), log: [[day(-20), 0], [day(-8), 25]], o: 2 });
    put("goal:goallang", { n: "Hold a talk in Spanish", a: "out", q: "", num: { have: 14, want: 40, unit: "lessons", step: 1 }, ms: [], start: day(-30), log: [[day(-30), 0], [day(-10), 20]], o: 3 });
    put("trip:trip0001", { n: "Lisbon", st: "Booked", from: day(24), to: day(29), way: ["Home", "Lisbon"], c: "#7fa8e8", pk: [{ n: "Basics", l: [["Passport", 1], ["Chargers", 0], ["Rain jacket", 0]] }], it: [{ d: day(24), n: "Fly out", l: [["9:00", "Airport"], ["12:10", "Take off"]] }], bk: [{ k: "fly", n: "Flight there", s: "12:10, seat 14A", done: 1 }, { k: "stay", n: "Hotel", s: "Five nights", done: 0 }], bd: [{ n: "Flights", spent: 480, plan: 500 }, { n: "Food", spent: 0, plan: 300 }], op: [], todo: [["Exchange some cash", 0]], o: 1 });
    put("trip:trip0002", { n: "A cabin in the snow", st: "Idea", c: "#9b86d9", pk: [], it: [], bk: [], bd: [], op: [["The lake", 0], ["The ridge", 0]], todo: [], o: 2 });
    put("paper:paper001", { n: "Apartment lease", url: "https://drive.google.com/file/d/sample", f: "Home", star: 1, at: at - 9e6 });
    put("paper:paper002", { n: "Trip plan", url: "https://docs.google.com/document/d/sample", f: "Travel", star: 0, at: at - 5e6 });
    put("paper:paper003", { n: "Song notes", url: "https://github.com/example/notes", star: 0, at: at - 3e6 });
    put("event:class001", { n: "Pottery class", c: "mind", d: day(-6), a: 18.5, b: 20, weekly: 1 });
    put("ui:home", { pins: ["g:goalrun1"] });
  }
  const events = google && pickup
    ? [
        { id: "pa", title: "Alex's flight to Lakeside (LK 204)", start: time(0, 17.85), end: time(0, 21.5), allDay: false },
        { id: "pb", title: "Drive to Lakeside to pick up Alex", start: time(0, 20.6), end: time(0, 21.5), allDay: false },
        { id: "pc", title: "Pick up Alex at Lakeside", start: time(0, 21.5), end: time(0, 22.25), allDay: false },
        { id: "pd", title: "Drive back from Pick up Alex at Lakeside", start: time(0, 22.25), end: time(0, 23.1), allDay: false },
      ]
    : google && rough
    ? [
        { id: "ra", title: "To-dos: laundry, new lamp, pack for the lake and find the good headlamp", start: time(0, 15), end: time(0, 16), allDay: false },
        { id: "rb", title: "Drive to Pick up Alex from the airport, terminal two, arrivals", start: time(1, 15.75), end: time(1, 16.5), allDay: false },
        { id: "rc", title: "Pick up Alex from the airport, terminal two, arrivals", start: time(1, 16.5), end: time(1, 17), allDay: false, where: "Lakeside International Airport, Terminal 2, Arrivals level" },
        { id: "rd", title: "Lake week with everyone", start: day(2), end: day(6), allDay: true },
      ]
    : google && !empty
    ? [
        { id: "a", title: "", start: time(0, 9), end: time(0, 11.5), allDay: false },
        { id: "b", title: "", start: time(0, 14), end: time(0, 15), allDay: false },
        { id: "c", title: "Dinner with Alex", start: time(0, 19), end: time(0, 20.5), allDay: false, where: "Corner table" },
        { id: "d", title: "", start: time(1, 10), end: time(1, 12), allDay: false },
        { id: "e", title: "Gym", start: time(1, 17), end: time(1, 18), allDay: false },
        { id: "f", title: "Dentist", start: time(2, 9.5), end: time(2, 10.25), allDay: false },
        { id: "g", title: "Coffee with Sam", start: time(3, 11), end: time(3, 12), allDay: false },
      ]
    : [];
  const s: HomeStub = { now, items: readItems(raw, at), todos, saved: {}, ticked: [], asked: [], events: [...events], down: false };

  await page.clock.setFixedTime(now);
  await page.route("https://api.github.com/**", (r) => r.fulfill({ json: [] }));
  await page.route((u) => u.pathname === "/api/foundry-feed", (r) => r.fulfill({ json: { issues: [], runs: { workflow_runs: [] }, e2e: { workflow_runs: [] }, pulls: [], commits: [] } }));
  await page.route((u) => u.pathname === "/api/desk-auth", (r) => r.fulfill({ json: signedIn ? { ready: true, signedIn: true, until: at + 30 * 60_000, hardUntil: at + 8 * 3_600_000, device: "Test device", devices: [] } : { ready: true, signedIn: false, devices: [] } }));
  await page.route((u) => u.pathname === "/api/today-todos", (r) => {
    if (r.request().method() === "POST") {
      const sent = r.request().postDataJSON() as { todos?: HomeStub["todos"] } | null;
      for (const t of sent?.todos ?? []) {
        const i = s.todos.findIndex((x) => x.id === t.id);
        if (i < 0) s.todos.push(t);
        else s.todos[i] = t;
      }
    }
    return r.fulfill({ json: signedIn ? { state: { todos: s.todos, marks: [] } } : { count: s.todos.length } });
  });
  await page.route((u) => u.pathname === "/api/home", (r) => {
    if (!signedIn) return r.fulfill({ status: 401, json: { error: "signed-out" } });
    if (r.request().method() === "POST") {
      const sent = readItems((r.request().postDataJSON() as { items: unknown }).items, at + 86_400_000);
      for (const [k, x] of Object.entries(sent)) s.saved[k] = x.v;
      s.items = mergeItems(s.items, sent, at + 86_400_000) ?? s.items;
    }
    return r.fulfill({ json: { items: s.items } });
  });
  await page.route((u) => u.pathname === "/api/haven/calendar", (r) => {
    if (!google || !signedIn) return r.fulfill({ status: 503, json: { error: "not-enabled" } });
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { action: string; id: string; scope?: string; event?: Record<string, unknown> };
      s.asked.push(b);
      if (s.down) return r.fulfill({ status: 502, json: { error: "failed" } });
      const e = b.event ?? {}, had = s.events.find((x) => x.id === b.id);
      if (b.action === "remove") {
        s.events = s.events.filter((x) => x.id !== b.id);
        return r.fulfill({ json: { ok: true, events: [], gone: [b.id] } });
      }
      const whole = typeof e.start === "string";
      const next = { ...had, id: b.id, ...e, ...(e.start !== undefined && { allDay: whole, start: whole ? e.start : new Date(e.start as number).toISOString(), end: whole ? dayOf(new Date(Date.parse(`${String(e.end)}T12:00:00`) + 86_400_000)) : new Date(e.end as number).toISOString() }) };
      s.events = [...s.events.filter((x) => x.id !== b.id), next];
      return r.fulfill({ json: { ok: true, events: [next], gone: [] } });
    }
    const q = new URL(r.request().url()).searchParams.get("q")?.toLowerCase();
    return r.fulfill({ json: { events: q ? s.events.filter((e) => String(e.title).toLowerCase().includes(q)) : s.events } });
  });
  await page.route((u) => u.pathname === "/api/haven/sky", (r) => r.fulfill({ json: signedIn ? { here: { lat: 40, lon: 0, zone: "Etc/UTC", by: "home" }, sky: { words: "Partly cloudy", temp: 61, cloud: 0.4, rain: 0, snow: 0, fog: 0, storm: false, wind: 6, windFrom: 270, lying: 0, at, source: "station", ...sky } } : {} }));
  await page.route((u) => u.pathname === "/api/haven-packages", (r) => (signedIn ? r.fulfill({ json: { packages: parcel ? [{ id: "p1", kiosk: "Lobby", spot: { kind: "box", box: "14", size: "M" }, code: null, undo: false, carrier: "USPS", deliveredAt: at - 86_400_000, freeDays: 4, fee: null, cleared: null, seenAt: null }] : [], onWay: [], account: { state: "none", checkedAt: null, okAt: null }, ready: true } }) : r.fulfill({ status: 401, json: {} })));
  await page.route((u) => u.pathname === "/api/haven-meals", (r) => (signedIn ? r.fulfill({ json: { ok: true, meals: { ...fakeMeals(), week: { ...fakeMeals().week, start: day(-((now.getDay() + 6) % 7)) } }, components: [] } }) : r.fulfill({ status: 401, json: {} })));
  const item = (id: string, name: string, done = false) => ({ id, name, addedAt: iso(new Date(at - 7_200_000)), source: "desk" as const, done });
  const lists = [
    { id: "groceries", name: "Groceries", items: ["Oat milk", "Lemons", "Olive oil", "Rice", "Coffee", ...(pickup ? ["Butter (6 tbsp)", "Garlic (1 head)", "Butter (2 tbsp)", "Garlic (2 heads)"] : [])].map((n, i) => item(`g${i}`, n, i === 4)) },
    { id: "buy", name: "Things to buy", items: [item("b0", "Phone charger"), item("b1", "Desk lamp")] },
    { id: "l-camp", name: "Camping", custom: true, items: [item("c0", "Tent pegs")] },
  ];
  await page.route((u) => u.pathname === "/api/haven", async (r) => {
    const q = new URL(r.request().url()).searchParams.get("view");
    if (r.request().method() === "POST") {
      const b = r.request().postDataJSON() as { action: string; list?: string; id?: string; done?: boolean; text?: string };
      const l = lists.find((x) => x.id === b.list);
      if (b.action === "tick" && b.id) s.ticked.push(b.id);
      if (b.action === "tick" && l) l.items = l.items.map((i) => (i.id === b.id ? { ...i, done: !!b.done } : i));
      if (b.action === "remove" && l) l.items = l.items.filter((i) => i.id !== b.id);
      if (b.action === "list-add" && l) {
        l.items = [...l.items, item(`n${l.items.length}`, b.text ?? "")];
        return r.fulfill({ json: { added: [b.text], already: [], items: l.items } });
      }
      return r.fulfill({ json: { ok: true } });
    }
    if (q === "lists") return signedIn ? r.fulfill({ json: { lists: empty ? [] : lists } }) : r.fulfill({ status: 401, json: {} });
    return r.fulfill({ json: { kitchen: { open: 0, done: 0 }, todos: 0, ready: true } });
  });
  return s;
}
