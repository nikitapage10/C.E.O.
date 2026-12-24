import { describe, expect, it } from "vitest";
import type { Ev, Items, Todo } from "@ceo/desk/frontier/feed.ts";
import { aheadOf, awayAt, facing, guessPlace, hourThere, kmBetween, memoriesOf, memoryValue, miles, movedOf, placesOf, placeValue, questsOf, roundOf, settleOf, storyOf } from "./places.ts";
import { askedOf, errandOf, ROLE_IDS } from "./intake.ts";
import { pilesOf, readTaken } from "./photos.ts";
import { qr } from "./qr.ts";
import { joined, readDays, readFound, readWeather } from "./outside.ts";

const put = (v: Record<string, unknown>) => ({ v, at: 1 });
const ITEMS: Items = {
  "place:home": put({ n: "Home", la: 39.75, ln: -105 }),
  "place:m": put({ n: "King Soopers", la: 39.76, ln: -105.01, c: "shop", been: ["2026-12-01", "bad", "2026-11-01"] }),
  "place:v": put({ n: "Sample Veterinary", la: 39.7, ln: -104.9, c: "pet", s: "email", w: { d: "2027-01-05", a: 9.5, n: "Check-up" } }),
  "place:r": put({ n: "Sample Ramen", la: 39.72, ln: -104.98, c: "food" }),
  "place:x": put({ n: "Nowhere", la: "39", ln: 1 }),
  "memory:a": put({ n: "First snow", d: "2026-11-05", la: 39, ln: -105 }),
};
const ev = (n: string, d: string, more: Partial<Ev> = {}) => ({ n, d, a: 10, b: 11, ...more }) as Ev;
const todo = (id: string, text: string) => ({ id, text }) as Todo;
const ask = { today: "2026-12-23", hour: 12, no: new Set<string>() };

describe("Frontier's places", () => {
  it("reads his items, home first and suggestions last, and leaves out what isn't a place", () => {
    const p = placesOf(ITEMS);
    expect(p.map((x) => x.id)).toEqual(["home", "m", "r", "v"]);
    expect(p[1]!.been).toEqual(["2026-11-01", "2026-12-01"]);
    expect(p[3]).toMatchObject({ from: "email", when: { d: "2027-01-05", a: 9.5 } });
    expect(placeValue(p[1]!)).toEqual({ n: "King Soopers", la: 39.76, ln: -105.01, c: "shop", been: ["2026-11-01", "2026-12-01"] });
    expect(memoriesOf(ITEMS)).toHaveLength(1);
  });
  it("only suggests where an errand might be, until he ties it there himself", () => {
    const p = placesOf(ITEMS);
    expect(guessPlace(p, { key: "t:1", title: "Stop by King Soopers" })).toMatchObject({ place: { id: "m" }, sure: false });
    expect(guessPlace(p, { key: "t:1", title: "Stop by King Soopers", no: new Set(["t:1|m"]) })).toBeNull();
    expect(guessPlace([{ ...p[1]!, q: ["t:1"] }], { key: "t:1", title: "Anything" })).toMatchObject({ sure: true });
    expect(guessPlace(p, { key: "t:3", title: "Veterinary appointment" })).toMatchObject({ place: { id: "v" }, sure: false });
    expect(guessPlace(p, { key: "t:2", title: "Reply to the landlord" })).toBeNull();
  });
});

describe("Frontier's quests", () => {
  it("come from his own entries, one per weekly event, with nothing past and nothing online", () => {
    const events = [ev("Dinner at Sample Ramen", "2026-12-24"), ev("Dinner at Sample Ramen", "2026-12-31"), ev("Standup", "2026-12-24", { where: "https://zoom.us/x" }), ev("Barber", "2026-12-23", { where: "1 Main St" }), ev("Haircut", "2026-12-26", { where: "1 Main St" }), ev("Think", "2026-12-24")];
    const q = questsOf({ places: placesOf(ITEMS), events, todos: [todo("1", "Buy groceries")], ...ask });
    expect(q.filter((x) => x.kind === "charter").map((x) => x.n)).toEqual(["Dinner at Sample Ramen", "Haircut", "Check-up"]);
    expect(q.find((x) => x.kind === "errand")).toMatchObject({ todo: "1", need: "grocery", guess: null });
    const his = placesOf({ ...ITEMS, "place:m": put({ ...ITEMS["place:m"]!.v, k: "grocery" }) });
    expect(questsOf({ places: his, events: [], todos: [todo("1", "Buy groceries")], ...ask }).find((x) => x.todo)).toMatchObject({ guess: { place: { id: "m" }, sure: true } });
    // Saved and never seen, but the dinner already leads there.
    expect(q.some((x) => x.kind === "rumour")).toBe(false);
  });
});

describe("something his calendar moved", () => {
  const place = (d: string) => placesOf({ "place:air": put({ n: "Sample Airport", la: 40.77, ln: -73.87, c: "travel", s: "calendar", w: { d, a: 21, n: "Airport pickup" } }) });
  const zone = () => "America/New_York", now = { d: "2026-12-23", h: 14 };
  const events = [ev("Pick up Alex at Sample Airport", "2026-12-23", { a: 21.5, b: 22.25 }), ev("Drive back from Sample Airport", "2026-12-23", { a: 22.25, b: 23 })];
  it("moves the place's own day and hour with it, once", () => {
    const places = place("2026-12-24"), quests = questsOf({ zone, places, events, todos: [], ...ask });
    const moved = movedOf(places, quests, now, zone);
    expect(quests.filter((q) => q.key.startsWith("e:")).map((q) => q.n)).toEqual(["Pick up Alex at Sample Airport"]);
    const [q] = quests;
    expect(moved.map((p) => p.when)).toEqual([{ d: q!.d, a: q!.a, n: "Airport pickup" }]);
    expect(movedOf(moved, questsOf({ zone, places: moved, events, todos: [], ...ask }), now, zone)).toEqual([]);
    expect(questsOf({ zone, places: moved, events, todos: [], ...ask })).toHaveLength(1);
  });
  it("is not asked about again once the place is his", () => {
    const [p] = place("2026-12-23"), { from: _f, ...kept } = p!;
    expect(questsOf({ places: [kept], events, todos: [], ...ask })[0]!.guess?.sure).toBe(true);
    expect(questsOf({ places: [p!], events, todos: [], ...ask })[0]!.guess?.sure).toBe(false);
  });
  it("leaves alone what is over, and what is weeks away", () => {
    for (const d of ["2026-12-22", "2027-01-10"]) expect(movedOf(place(d), questsOf({ zone, places: place(d), events, todos: [], ...ask }), now, zone)).toEqual([]);
  });
});

describe("away from home", () => {
  const items = { "place:home": put({ n: "Home", la: 39.75, ln: -105 }), "place:air": put({ n: "Sample Airport", la: 40.77, ln: -73.87, c: "travel", s: "calendar", w: { d: "2026-12-23", a: 21, n: "Airport pickup" } }), "place:city": put({ n: "Sampleville", la: 40.7, ln: -74, tr: "t1" }) };
  const places = placesOf(items), mine = Intl.DateTimeFormat().resolvedOptions().timeZone, other = "Asia/Tokyo";
  const zone = (_: number, lng: number) => (lng < -100 ? other : mine);
  const pins = [{ trip: { id: "t1", n: "Sampleville trip", st: "Booked", from: "2026-12-20", to: "2026-12-28" }, place: places.find((p) => p.id === "city")! }] as unknown as Parameters<typeof awayAt>[1];
  it("opens on what is next today, then on the trip's city, and at home when he is home", () => {
    const quests = questsOf({ zone, places, events: [], todos: [], ...ask });
    expect(awayAt(places, [], quests, ask.today, zone)).toMatchObject({ place: { id: "air" }, city: false });
    expect(awayAt(places, pins, [], ask.today, zone)).toMatchObject({ place: { id: "city" }, city: true });
    expect(awayAt(places, pins, [], "2027-02-01", zone)).toBeNull();
    expect(awayAt(places, [], quests, ask.today, () => mine)).toBeNull();
  });
});

describe("quests said twice", () => {
  const at = (n: string, more = {}) => put({ n, la: 39.7, ln: -104.9, c: "fun", s: "email", ...more });
  const places = placesOf({ "place:air": at("Sample Airport"), "place:city": at("Sampleville", { tp: { n: "Sampleville trip", from: "2026-12-26", to: "2026-12-28" } }), "place:hall": at("Hall 9", { w: { d: "2026-12-27", a: 19, n: "The Sample Show" } }) });
  it("one outing is one quest, someone else's flight is none, and a city is never the place", () => {
    const events = [ev("Alex's flight to Sampleville (AB 12)", "2026-12-24"), ev("Drive to Sample Airport to pick up Alex", "2026-12-24", { a: 12 }), ev("Pick up Alex at Sample Airport", "2026-12-24", { a: 14 }), ev("Drive back from Sample Airport", "2026-12-24", { a: 15 }), ev("The Sample Show", "2026-12-27", { a: 17, where: "1 Main St, Sampleville" })];
    const q = questsOf({ places, events, todos: [], ...ask });
    expect(q.map((x) => [x.n, x.guess?.place.id, x.a])).toEqual([["Pick up Alex at Sample Airport", "air", 14], ["The Sample Show", "hall", 19]]);
    expect(q[0]!.leave).toBe(12);
    expect(questsOf({ places, events: [ev("Drive to Sample Airport", "2026-12-24")], todos: [], ...ask })[0]!.n).toBe("Drive to Sample Airport");
  });
});

describe("which errands are out in the world", () => {
  const q = (text: string, more: Partial<Parameters<typeof questsOf>[0]> = {}) => questsOf({ places: [], events: [], todos: [todo("1", text)], ...ask, ...more })[0];
  it("leaves out what is in his own building or done at a desk, and asks once about the rest", () => {
    for (const x of ["Pick up package from lockers", "Grab my packages", "Clean my room", "Order a new mail server online", "Renew the car registration", "Call the vet"]) expect(q(x), x).toBeUndefined();
    expect(q("Drop off laundry")).toMatchObject({ need: "folks" });
    expect(q("Return the shoes")).toMatchObject({ ask: true });
    expect(q("Drop a package at UPS")).toMatchObject({ ask: true });
    expect(q("Return the shoes", { no: new Set(["in|t:1"]) })).toBeUndefined();
    expect(q("Drop off laundry", { rules: { laundry: "in" } })).toBeUndefined();
    expect(errandOf("Haircut", {})).toMatchObject({ role: "barber" });
  });
  it("asks each question once", () => {
    expect(askedOf(new Set(["grocery"]), ["club", "nonsense"])).toHaveLength(ROLE_IDS.length - 2);
  });
});

describe("the story", () => {
  const trip = { id: "t1", from: "2026-10-30", to: "2026-11-01" }, city = { lat: 37.77, lng: -122.42 };
  it("turns what was once suggested into moments and trips, the same way on every device", () => {
    const all = placesOf({ "place:v": ITEMS["place:v"]!, "place:t": put({ n: "Lisbon", la: 38.7, ln: -9.1, s: "email", tp: { n: "Lisbon trip", from: "2027-02-01", to: "2027-02-05" } }), "place:r": ITEMS["place:r"]! });
    const out = Object.fromEntries(settleOf(all, "2026-12-23"));
    expect(out).toMatchObject({ "place:v": null, "memory:f-v": { n: "Check-up", v: "Sample Veterinary", d: "2027-01-05", a: 9.5, s: 1 }, "trip:f-t": { st: "Booked" }, "place:t": { tr: "f-t" } });
    expect("place:r" in out).toBe(false);
    const [m] = memoriesOf({ "memory:f-v": put(out["memory:f-v"]!) });
    expect(aheadOf([m!], "2026-12-23")[0]).toMatchObject({ id: "m:f-v", when: { d: "2027-01-05" } });
    expect(aheadOf([m!], "2027-01-06")).toEqual([]);
  });
  it("tells a trip by its days and its city, and keeps every fact of a moment", () => {
    const v = { n: "The set", d: "2026-10-31", la: 37.75, ln: -122.39, v: "Sample Hall", c: "fun", a: 23, ph: ["0123456789abcdef", "../x"], u: "https://example.com/x", tr: "t9" };
    const list = memoriesOf({ "memory:a": put({ ...v, tr: undefined }), "memory:b": put({ ...v, tr: "t1", d: "2026-01-01" }), "memory:c": put(v), "memory:d": put({ ...v, tr: undefined, la: 40 }), "memory:e": put({ ...v, u: "javascript:x" }) });
    expect(storyOf(trip, city, list).map((m) => m.id)).toEqual(["b", "a"]);
    expect(memoryValue(list.find((m) => m.id === "c")!)).toEqual({ ...v, ph: ["0123456789abcdef"] });
    expect(list.find((m) => m.id === "e")!.u).toBeUndefined();
  });
  it("sorts photos by the day and place they say, and reads nothing from a file that says nothing", () => {
    const [m] = memoriesOf({ "memory:a": put({ n: "The set", d: "2026-10-31", la: 37.75, ln: -122.39 }) });
    const piles = pilesOf([{ d: "2026-10-31", lat: 37.7505, lng: -122.3905 }, { d: "2026-10-31", lat: 37.8, lng: -122.4 }, { d: "2026-10-31", lat: 37.801, lng: -122.4 }, {}], [m!], { ...city, d: "2026-10-30" });
    expect(piles.map((p) => [p.moment?.id ?? null, p.d, p.photos])).toEqual([[null, "2026-10-30", [3]], ["a", "2026-10-31", [0]], [null, "2026-10-31", [1, 2]]]);
    expect(readTaken(new Uint8Array([1, 2, 3]).buffer)).toEqual({});
  });
  it("writes a code a camera can read, and none for words too long", () => {
    expect(qr("https://maps.apple.com/?daddr=40.77690,-73.87400&dirflg=d")).toHaveLength(33);
    expect(qr("x".repeat(107))).toBeNull();
  });
});

describe("clocks", () => {
  it("says an hour as the place's own clocks do, over midnight too", () => {
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    expect(hourThere("2026-12-24", 14.5, here)).toEqual({ d: "2026-12-24", a: 14.5, there: false });
    const utc = hourThere("2026-12-24", 23, "Asia/Tokyo"), back = new Date("2026-12-24T23:00:00");
    expect(utc.d).toBe(new Date(back.getTime() + 9 * 3_600_000).toISOString().slice(0, 10));
    expect(utc.a).toBe(new Date(back.getTime() + 9 * 3_600_000).getUTCHours());
  });
});

describe("a round through today", () => {
  const at = (id: string, lng: number, lat = 39.75) => ({ id, n: id, lat, lng, c: "shop", been: [], a: [], q: [], t: "" }) as never;
  const q = (kind: "charter" | "errand", id: string, lng: number, more = {}) => ({ key: id, kind, n: id, guess: { place: at(id, lng), sure: true }, ...more });
  it("keeps the hours in order and puts errands on the way, leaving out other days, guesses and far places", () => {
    const quests = [q("charter", "lunch", -104.95, { d: "2026-12-23", a: 12 }), q("charter", "vet", -104.85, { d: "2026-12-23", a: 15 }), q("charter", "later", -104.9, { d: "2026-12-24" }), q("errand", "between", -104.9), q("errand", "first", -104.98), q("errand", "tokyo", 139), { ...q("errand", "maybe", -104.9), guess: { place: at("maybe", -104.9), sure: false } }];
    expect(roundOf(quests, { lat: 39.75, lng: -105 }, "2026-12-23").map((s) => s.place.id)).toEqual(["first", "lunch", "between", "vet"]);
  });
  it("adds the drives up, and says nothing when one has no road", () => {
    expect(joined([{ km: 1, min: 3, path: [[0, 0], [1, 0]] }, { km: 2, min: 4, path: [[1, 0], [2, 0]] }])).toEqual({ km: 3, min: 7, path: [[0, 0], [1, 0], [2, 0]] });
    expect(joined([{ km: 1, min: 3, path: [[0, 0], [1, 0]] }, null])).toBeNull();
  });
});

describe("what comes from outside", () => {
  it("reads a search answer and a weather answer, and drops what isn't one", () => {
    expect(readFound([{ lat: "39.7", lon: "-104.9", name: "Union Station", display_name: "Union Station, 1701, Wynkoop Street, Denver, Colorado, 80202, United States", place_rank: 30, type: "station" }, { lat: "x" }])).toEqual([{ name: "Union Station", line: "Wynkoop Street, Colorado, United States", lat: 39.7, lng: -104.9, zoom: 16.4, kind: "station" }]);
    expect(readFound({ error: "no" })).toEqual([]);
    expect(readWeather({ utc_offset_seconds: -25200, current: { temperature_2m: 31.6, weather_code: 73, cloud_cover: 100, precipitation: 0.4 } })).toMatchObject({ temp: 32, words: "Snow", offset: -25200, cloud: 1, rain: 0 });
    expect(readWeather({})).toBeNull();
  });
  it("reads the days ahead, and leaves out one with a hole in it", () => {
    expect(readDays({ daily: { time: ["2026-12-27", "2026-12-28"], temperature_2m_max: [38.6, null], temperature_2m_min: [21.2, 20], weather_code: [73, 0] } })).toEqual([{ d: "2026-12-27", hi: 39, lo: 21, words: "Snow" }]);
    expect(readDays(null)).toEqual([]);
  });
  it("lands in a town, and takes the town before the county of the same name", () => {
    const got = readFound([
      { lat: "38.1", lon: "-107.7", name: "Ouray County", display_name: "Ouray County, Colorado, United States", place_rank: 12, type: "administrative", addresstype: "county" },
      { lat: "38.02", lon: "-107.67", name: "Ouray", display_name: "Ouray, Ouray County, Colorado, United States", place_rank: 16, type: "administrative", addresstype: "town" },
    ]);
    expect(got.map((f) => [f.name, f.zoom])).toEqual([["Ouray", 14.4], ["Ouray County", 10]]);
    expect(readFound([{ lat: "35.68", lon: "139.76", name: "Tokyo", display_name: "Tokyo, Japan", place_rank: 8, type: "administrative", addresstype: "province" }])[0]!.zoom).toBe(14.4);
  });
  it("measures the world", () => {
    expect(kmBetween({ lat: 39.74, lng: -104.99 }, { lat: 40.71, lng: -74.01 })).toBeCloseTo(2614, -2);
    expect([0.03, 5, 2620].map(miles)).toEqual(["100 ft", "3.1 mi", "1,628 mi"]);
  });
  it("reads a suggested trip, and drops one whose days make no sense", () => {
    const v = { n: "New York", la: 40.7, ln: -74, s: "email", tp: { n: "New York trip", from: "2027-02-01", to: "2027-02-05" } };
    const [p] = placesOf({ "place:t": put(v) });
    expect(p!.offer).toEqual({ n: "New York trip", from: "2027-02-01", to: "2027-02-05" });
    expect(placesOf({ "place:t": put(placeValue(p!) as Record<string, unknown>) })[0]!.offer).toEqual(p!.offer);
    expect(placesOf({ "place:t": put({ ...v, tp: { n: "x", from: "2027-02-05", to: "2027-02-01" } }) })[0]!.offer).toBeUndefined();
  });
  it("looks at his building with his windows toward the camera", () => {
    const r: [number, number][] = [[-105, 39.7], [-104.99, 39.7], [-104.99, 39.71], [-105, 39.71]];
    const south: [number, number][] = [[-104.996, 39.7], [-104.994, 39.7], [-104.994, 39.701], [-104.996, 39.701]];
    expect(facing({ r: [r], unit: south } as never)).toBeCloseTo(0, 0);
    expect(facing({ r: [r] } as never)).toBeUndefined();
  });
});
