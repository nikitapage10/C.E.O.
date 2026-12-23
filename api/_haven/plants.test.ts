import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { signedInCookie } from "../_desk/testing.ts";
import { MemoryAuthStore } from "../_desk/store.ts";
import { MemoryTodoStore } from "../_today/store.ts";
import { dueReminders } from "../_today/todos.ts";
import { decide, type GateContext } from "../_site/gate.ts";
import { siteKeys, stateOf } from "../_site/state.ts";
import { havenGet, havenPost, havenPut, type HavenDeps } from "./route.ts";
import { LIGHT_PATH, refreshSun } from "./plantLight.ts";
import { SUN_MEAN, keyOfDay, type SunDays } from "./plantPace.ts";
import { PLANTS_PATH, SETTLE_MS, dayKey, dayNumber, daysLeft, fillByWord, fillPlants, levelOf, morningAfter, noonOf, plantView, plantWords, repotOf, repotPlant, roundOf, seedPlants, setPlantEvery, syncPlants, undoPlants, waitPlants, type PlantId } from "./plants.ts";

/** The plants' water routine (#1352): dates and estimates, the reminders on Today, the routes. Every date is made up. */

const DESK = "a test desk key, not a real one";
const ORIGIN = "https://ceo.test";
const FEED = "feed-key-for-tests-only-0123456789abcdef";
/** A Tuesday, noon Mountain. */
const NOW = Date.parse("2027-03-02T19:00:00Z");
const DAY = 86_400_000;

/** Every day with the year's average sun, so a date is the plain count of days; a test about the light sets its own. */
const steady = Object.fromEntries(Array.from({ length: 2_000 }, (_, i) => [keyOfDay(dayNumber(NOW) - 1_000 + i), SUN_MEAN]));

function memoryBlob(days: SunDays = steady): BlobBackend & { files: Map<string, string> } {
  const files = new Map<string, string>([[LIGHT_PATH, JSON.stringify({ days })]]);
  const tags = new Map<string, number>([[LIGHT_PATH, 0]]);
  return {
    files,
    async get(path: string) {
      const f = files.get(path);
      return f === undefined ? null : { stream: new Response(f).body!, contentType: "application/json" };
    },
    async etag(path: string) {
      return files.has(path) ? String(tags.get(path)) : null;
    },
    async put(path: string, body: string | Uint8Array, opts: { ifMatch?: string; allowOverwrite?: boolean } = {}) {
      if (opts.ifMatch !== undefined && opts.ifMatch !== String(tags.get(path))) throw new BlobPreconditionError();
      if (opts.allowOverwrite === false && files.has(path)) throw new Error("exists");
      files.set(path, typeof body === "string" ? body : new TextDecoder().decode(body));
      tags.set(path, (tags.get(path) ?? 0) + 1);
    },
  } as unknown as BlobBackend & { files: Map<string, string> };
}

const one = async (blob: BlobBackend, id: PlantId) => (await plantView(blob)).plants.find((p) => p.id === id)!;

describe("the dates and the estimates", () => {
  it("knows nothing until a fill is logged, and never invents a level", async () => {
    const blob = memoryBlob();
    const p = await one(blob, "fig");
    expect(p).toEqual({ id: "fig", every: 30, last: null, due: null, potted: null });
    expect([levelOf(p, NOW), daysLeft(p, NOW)]).toEqual([null, null]);
    expect(plantWords(await plantView(blob), NOW)).toContain("Archduke Figginton, Baron on the Bookcase (the fiddle leaf fig): no filled date yet, every 30 days");
  });

  it("comes due at 9 in the morning, whole days on, across the clocks going forward", async () => {
    const blob = memoryBlob();
    await fillPlants(blob, ["fig"], "desk", NOW);
    const p = await one(blob, "fig");
    // April 1, 9 AM: Mountain is on summer time by then.
    expect(new Date(p.due!).toISOString()).toBe("2027-04-01T15:00:00.000Z");
    expect(daysLeft(p, NOW)).toBe(30);
    expect(levelOf(p, NOW)).toBe(1);
    expect(levelOf(p, NOW + 15 * DAY)).toBeCloseTo(0.5);
    expect([levelOf(p, NOW + 40 * DAY), daysLeft(p, NOW + 31 * DAY)]).toEqual([0, -1]);
  });

  it("holds a damp pot back three days, and a fill or an Undo clears that", async () => {
    const blob = memoryBlob();
    await fillPlants(blob, ["zz"], "desk", NOW - 60 * DAY);
    const wait = await waitPlants(blob, ["zz"], NOW);
    expect(daysLeft(await one(blob, "zz"), NOW)).toBe(3);
    await undoPlants(blob, (wait as { id: string }).id);
    expect(daysLeft(await one(blob, "zz"), NOW)).toBe(0);
    await waitPlants(blob, ["zz"], NOW);
    await fillPlants(blob, ["zz"], "desk", NOW + DAY);
    // It lasted 61 days, so that is what it gets now.
    expect(daysLeft(await one(blob, "zz"), NOW + DAY)).toBe(61);
  });

  it("dates a fill on the day named, and refuses the future, a day that isn't one and a plant it doesn't know", async () => {
    const blob = memoryBlob();
    expect((await fillPlants(blob, ["snake"], "desk", NOW, "2027-02-20")).ok).toBe(true);
    expect(dayKey((await one(blob, "snake")).last!)).toBe("2027-02-20");
    for (const day of ["2027-03-03", "2027-02-30", "yesterday", 5, "2020-01-01"]) expect((await fillPlants(blob, ["snake"], "desk", NOW, day)).ok).toBe(false);
    for (const plants of [["cactus"], [], "fig", null]) expect((await fillPlants(blob, plants, "desk", NOW)).ok).toBe(false);
    expect(noonOf("2027-02-29")).toBeNull();
  });

  it("sets the days between fills, within reason, and drops anything odd in the file", async () => {
    const blob = memoryBlob();
    expect((await setPlantEvery(blob, "humidifier", 2)).ok).toBe(true);
    for (const n of [0, 2.5, 999, "3"]) expect((await setPlantEvery(blob, "humidifier", n)).ok).toBe(false);
    expect((await one(blob, "humidifier")).every).toBe(2);
    blob.files.set(PLANTS_PATH, JSON.stringify({ every: { fig: -4 }, log: [{ id: "x", plant: "fig", kind: "fill", at: "nope", via: "desk" }, null] }));
    expect(await one(blob, "fig")).toEqual({ id: "fig", every: 30, last: null, due: null, potted: null });
  });

  it("puts pots due close together on one round", async () => {
    const blob = memoryBlob();
    await fillPlants(blob, ["pothos", "fig"], "desk", NOW);
    await fillPlants(blob, ["philodendron"], "desk", NOW + 10 * DAY);
    const round = roundOf((await plantView(blob)).plants, "cabinet")!;
    expect(round.plants).toEqual(["pothos", "fig"]);
    expect(round.due).toBe(morningAfter(NOW, 30));
  });
});

describe("the reminders on Today", () => {
  const setup = async () => {
    const blob = memoryBlob(), todos = new MemoryTodoStore();
    await fillPlants(blob, ["pothos", "philodendron", "fig"], "desk", NOW);
    await syncPlants(blob, NOW, { todos });
    const due = morningAfter(NOW, 30);
    return { blob, todos, due, list: async (at: number) => (await todos.load(at)).todos };
  };

  it("keeps one to-do a group, out of sight until 9 AM on the day, when it pings", async () => {
    const { blob, todos, due, list } = await setup();
    await syncPlants(blob, NOW + DAY, { todos });
    const all = await list(NOW);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: "plants-cabinet-2027-04-01", text: "Water the plant cabinet: Lady Pothos, Sir Phil O'Dendron and Archduke Figginton", from: "haven:plants:cabinet" });
    expect(dueReminders(await todos.load(due - 60_000), due - 60_000).todos).toEqual([]);
    expect(dueReminders(await todos.load(due), due).todos).toEqual([all[0]!.id]);
  });

  it("logs the fill when it's ticked off on Today, once, and only after it has stood a moment", async () => {
    const { blob, todos, due, list } = await setup();
    const done = due + 3_600_000;
    await todos.change(done, (s) => ({ state: { ...s, todos: s.todos.map((t) => ({ ...t, done: new Date(done).toISOString() })) }, out: null }));
    await syncPlants(blob, done + 1_000, { todos });
    expect(dayKey((await one(blob, "fig")).last!)).toBe(dayKey(NOW));
    await syncPlants(blob, done + SETTLE_MS, { todos });
    await syncPlants(blob, done + 2 * SETTLE_MS, { todos });
    expect((await one(blob, "fig")).last).toBe(done);
    const log = JSON.parse(blob.files.get(PLANTS_PATH)!).log as unknown[];
    expect(log).toHaveLength(6);
    expect((await list(done + 2 * SETTLE_MS)).filter((t) => !t.done).map((t) => t.id)).toEqual(["plants-cabinet-2027-05-01"]);
  });

  it("finishes the to-do when the page logs the fill, even one dated yesterday, and Undo brings it back", async () => {
    const { blob, todos, due, list } = await setup();
    const now = due + DAY;
    const fill = await fillPlants(blob, ["pothos", "philodendron", "fig"], "desk", now, dayKey(due));
    await syncPlants(blob, now, { todos });
    await syncPlants(blob, now + 2 * SETTLE_MS, { todos });
    expect(dayKey((await one(blob, "fig")).last!)).toBe(dayKey(due));
    expect((await list(now)).find((t) => t.id === "plants-cabinet-2027-04-01")?.done).toBeTruthy();
    await undoPlants(blob, (fill as { id: string }).id);
    await syncPlants(blob, now + 3 * SETTLE_MS, { todos, reopen: true });
    await syncPlants(blob, now + 9 * SETTLE_MS, { todos });
    expect((await list(now)).filter((t) => !t.done).map((t) => t.id)).toEqual(["plants-cabinet-2027-04-01"]);
    expect((await one(blob, "fig")).last).toBe(NOW);
  });

  it("leaves Nikita's own to-dos and a snooze of his alone", async () => {
    const { blob, todos, due, list } = await setup();
    const at = new Date(NOW).toISOString(), later = new Date(due + DAY).toISOString();
    await todos.change(NOW, (s) => ({ state: { ...s, todos: [...s.todos.map((t) => ({ ...t, until: later })), { id: "mine-0001", text: "Call the vet", at, updated: at }] }, out: null }));
    await syncPlants(blob, due, { todos });
    const all = await list(due);
    expect(all.map((t) => t.text)).toContain("Call the vet");
    expect(all.find((t) => t.from)?.until).toBe(later);
  });
});

describe("a bigger pot", () => {
  const DAY1 = "2026-06-10";
  it("looks at the roots in the spring before its 18 months are up, and says so in words", async () => {
    const blob = memoryBlob();
    expect(repotOf(await one(blob, "snake"))).toBeNull();
    expect(await seedPlants(blob, { snake: DAY1 }, NOW, "pot")).toEqual({ added: 1, kept: 0 });
    expect(await seedPlants(blob, { snake: "2026-07-01" }, NOW, "pot")).toEqual({ added: 0, kept: 1 });
    const p = await one(blob, "snake"), r = repotOf(p)!;
    expect([dayKey(r.look), dayKey(r.due), p.last]).toEqual(["2027-03-20", "2027-12-10", null]);
    await fillPlants(blob, ["snake"], "desk", NOW);
    expect(plantWords(await plantView(blob), NOW)).toContain("in its pot since about June 2026, so have a look at its roots from March 2027");
    expect((await repotPlant(blob, "humidifier", NOW)).ok).toBe(false);
  });

  it("puts one to-do on Today for them all, never twice, and moves it on when one is repotted", async () => {
    const blob = memoryBlob(), todos = new MemoryTodoStore(), look = repotOf({ id: "zz", every: 60, last: null, due: null, potted: noonOf(DAY1) })!.look;
    const mine = async (at: number) => (await todos.load(at)).todos.filter((t) => t.from === "haven:plants:repot");
    await seedPlants(blob, { snake: DAY1, zz: DAY1 }, NOW, "pot");
    for (const at of [NOW, NOW + DAY]) await syncPlants(blob, at, { todos });
    expect(await mine(NOW)).toMatchObject([{ id: "plants-repot-2027-03-20", text: "Look at the roots: who needs a bigger pot? Smaug the Impenetrable and Lady ZZ Magree" }]);
    // Ticked off on the day: it isn't made again, and it logs nothing.
    await todos.change(look, (s) => ({ state: { ...s, todos: s.todos.map((t) => ({ ...t, done: new Date(look).toISOString() })) }, out: null }));
    await syncPlants(blob, look + SETTLE_MS, { todos });
    expect((await mine(look)).filter((t) => !t.done)).toEqual([]);
    const pot = await repotPlant(blob, "snake", look + DAY);
    await syncPlants(blob, look + DAY, { todos });
    expect((await mine(look + DAY)).filter((t) => !t.done)).toMatchObject([{ id: "plants-repot-2028-03-20", text: "Look at the roots: who needs a bigger pot? Smaug the Impenetrable" }]);
    await undoPlants(blob, (pot as { id: string }).id);
    await syncPlants(blob, look + DAY, { todos, reopen: true });
    expect((await mine(look + DAY)).filter((t) => !t.done)).toEqual([]);
  });

  it("keeps the potting day however many fills come after it", async () => {
    const blob = memoryBlob();
    await repotPlant(blob, "fig", NOW);
    const log = (JSON.parse(blob.files.get(PLANTS_PATH)!) as { log: unknown[] }).log;
    const fills = Array.from({ length: 450 }, (_, i) => ({ id: `p-a${i}-abcdef`, plant: "fig", kind: "fill", at: new Date(NOW + i).toISOString(), via: "desk" }));
    blob.files.set(PLANTS_PATH, JSON.stringify({ log: [...log, ...fills] }));
    await fillPlants(blob, ["fig"], "desk", NOW + DAY);
    expect((await one(blob, "fig")).potted).toBe(NOW);
    expect((JSON.parse(blob.files.get(PLANTS_PATH)!) as { log: unknown[] }).log).toHaveLength(401);
  });
});

describe("the first dates and Skippy", () => {
  it("seeds only a plant with no fill, so the key can't change what's logged", async () => {
    const blob = memoryBlob();
    await fillPlants(blob, ["fig"], "desk", NOW);
    expect(await seedPlants(blob, { fig: "2027-01-01", zz: "2027-02-01" }, NOW)).toEqual({ added: 1, kept: 1 });
    expect((await one(blob, "fig")).last).toBe(NOW);
    expect(dayKey((await one(blob, "zz")).last!)).toBe("2027-02-01");
    for (const bad of [{}, null, [], { cactus: "2027-01-01" }, { fig: "soon" }, { fig: "2028-01-01" }]) expect(await seedPlants(blob, bad, NOW)).toBeNull();
  });

  it("logs a fill by word, and says when the next is", async () => {
    const blob = memoryBlob();
    expect(await fillByWord(blob, "office", NOW)).toEqual({ ok: true, text: "Logged a fill for Smaug the Impenetrable and Lady ZZ Magree. Next is Saturday, May 1." });
    expect(await fillByWord(blob, "garden", NOW)).toBeNull();
    expect(plantWords(await plantView(blob), NOW)).toContain("an estimate, nothing measures it");
  });
});

describe("dates that adjust themselves", () => {
  const WINTER = Date.parse("2026-12-10T19:00:00Z");

  it("stretches a winter pot, the window pair more than the lit cabinet, and says why", async () => {
    const blob = memoryBlob({});
    await fillPlants(blob, ["fig", "snake"], "desk", WINTER);
    const fig = await one(blob, "fig"), snake = await one(blob, "snake");
    expect([daysLeft(fig, WINTER), daysLeft(snake, WINTER)]).toEqual([33, 71]);
    expect(fig.why).toBe("Short winter days mean it drinks less.");
    expect(levelOf(fig, WINTER + 16 * DAY)).toBeCloseTo(17 / 33);
    expect(plantWords(await plantView(blob), WINTER)).toContain("(in 33 days; Short winter days mean it drinks less)");
  });

  it("shortens one in high summer, and hears a cloudy spell", async () => {
    const june = Date.parse("2027-06-01T18:00:00Z");
    const blob = memoryBlob({});
    await fillPlants(blob, ["snake"], "desk", june);
    expect(daysLeft(await one(blob, "snake"), june)).toBe(52);
    expect((await one(blob, "snake")).why).toBe("Long summer days mean it drinks more.");
    const grey = memoryBlob(Object.fromEntries(Array.from({ length: 30 }, (_, i) => [keyOfDay(dayNumber(WINTER) + i), 4])));
    await fillPlants(grey, ["snake"], "desk", WINTER);
    expect(daysLeft(await one(grey, "snake"), WINTER)).toBe(74);
    expect((await one(grey, "snake")).why).toContain("cloudier than usual");
  });

  it("learns from a pot that was still damp on its day", async () => {
    const blob = memoryBlob();
    await fillPlants(blob, ["fig"], "desk", NOW - 36 * DAY);
    await waitPlants(blob, ["fig"], NOW - 6 * DAY);
    expect((await one(blob, "fig")).why).toBe("You said it was still damp.");
    await fillPlants(blob, ["fig"], "desk", NOW);
    expect(daysLeft(await one(blob, "fig"), NOW)).toBe(36);
    expect((await one(blob, "fig")).why).toBe("It was still damp when its day came before, so it gets longer now.");
  });

  it("puts near days on one: the office waits for the cabinet, the humidifier a day at most", async () => {
    const blob = memoryBlob();
    await fillPlants(blob, ["snake", "zz"], "desk", NOW - 40 * DAY);
    await fillPlants(blob, ["pothos", "philodendron", "fig"], "desk", NOW - 5 * DAY);
    await fillPlants(blob, ["humidifier"], "desk", NOW + 21 * DAY);
    const all = (await plantView(blob)).plants;
    expect(all.map((p) => daysLeft(p, NOW))).toEqual([25, 25, 25, 25, 25, 25]);
    expect(all.find((p) => p.id === "snake")!.why).toContain("one trip");
    // Too far apart: each keeps its own day.
    await fillPlants(blob, ["fig", "pothos", "philodendron"], "desk", NOW + 6 * DAY);
    expect(daysLeft(await one(blob, "snake"), NOW)).toBe(20);
  });

  it("asks for the sun once a day, keeps what it has, and does without it", async () => {
    const blob = memoryBlob({ "2027-02-27": 11 });
    const asked: string[] = [];
    const d = (now: number, ok = true) => ({ now, zip: async () => "", fetch: (async (u: string) => {
      asked.push(u);
      if (!u.includes("shortwave")) return Response.json({ results: [] });
      return ok ? Response.json({ daily: { time: ["2027-02-27", "2027-03-01", "2027-03-02"], shortwave_radiation_sum: [99, 15.5, 3] } }) : new Response("", { status: 429 });
    }) as unknown as typeof fetch });
    expect(await refreshSun(blob, d(NOW, false))).toBe("failed");
    expect(await refreshSun(blob, d(NOW + 60_000))).toBe("kept");
    expect(await refreshSun(blob, d(NOW + 7 * 3_600_000))).toBe("added");
    // Today isn't over, and a day already kept stays as it was.
    expect(JSON.parse(blob.files.get(LIGHT_PATH)!).days).toEqual({ "2027-02-27": 11, "2027-03-01": 15.5 });
    const n = asked.length;
    expect(await refreshSun(blob, d(NOW + 8 * 3_600_000))).toBe("kept");
    expect(asked).toHaveLength(n);
  });

  it("takes Nikita's word: the ones due, all of them, or still damp", async () => {
    const blob = memoryBlob();
    await fillPlants(blob, ["pothos", "philodendron"], "desk", NOW - 30 * DAY);
    await fillPlants(blob, ["fig"], "desk", NOW - 5 * DAY);
    expect((await fillByWord(blob, "pothos", NOW, true))!.text).toContain("still damp");
    expect((await fillByWord(blob, "due", NOW))!.text).toContain("Logged a fill for Sir Phil O'Dendron.");
    expect((await one(blob, "fig")).last).toBe(NOW - 5 * DAY);
    expect((await fillByWord(blob, "due", NOW))!.ok).toBe(false);
    expect((await fillByWord(blob, "humidifier", NOW, true))!.ok).toBe(false);
    expect((await fillByWord(blob, "all", NOW))!.ok).toBe(true);
    expect((await one(blob, "zz")).last).toBe(NOW);
  });
});

describe("the routes", () => {
  const deps = (blob: BlobBackend | null): HavenDeps => ({ desk: { deskKey: DESK, store: new MemoryAuthStore(), now: NOW }, blob, pepper: async () => Buffer.alloc(32, 7), todos: () => ({}) as never, skippy: async () => ({}) as never, voice: null, log: () => undefined, random: () => 0 });
  const req = (method: string, body?: unknown, headers: Record<string, string> = {}, path = "/api/haven") =>
    new Request(`${ORIGIN}${path}`, { method, headers: { ...(body !== undefined && { "Content-Type": "application/json", Origin: ORIGIN }), ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) });

  it("shows and changes nothing without a passkey session", async () => {
    const blob = memoryBlob(), d = deps(blob);
    expect((await havenGet(req("GET", undefined, {}, "/api/haven?view=plants"), d)).status).toBe(401);
    expect((await havenPost(req("POST", { action: "plant-fill", plants: ["fig"] }), d)).status).toBe(401);
    expect(blob.files.has(PLANTS_PATH)).toBe(false);
  });

  it("fills, undoes and answers with the plants", async () => {
    const blob = memoryBlob(), d = deps(blob);
    const cookie = await signedInCookie(DESK, NOW, d.desk.store!);
    const post = async (body: unknown) => {
      const res = await havenPost(req("POST", body, { Cookie: cookie }), d);
      return { status: res.status, body: (await res.json()) as { id: string; plants: Array<{ id: string; last: number | null }> } };
    };
    const got = await post({ action: "plant-fill", plants: ["fig"] });
    expect(got.status).toBe(200);
    expect(got.body.plants.find((p) => p.id === "fig")?.last).toBe(NOW);
    const back = await post({ action: "plant-undo", id: got.body.id });
    expect(back.body.plants.find((p) => p.id === "fig")?.last).toBeNull();
    expect((await post({ action: "plant-undo", id: got.body.id })).status).toBe(404);
    expect((await post({ action: "plant-water", plants: ["fig"] })).status).toBe(400);
    expect((await havenGet(req("GET", undefined, { Cookie: cookie }, "/api/haven?view=plants"), d)).status).toBe(200);
  });

  it("takes first dates with the feed key alone, and answers counts only", async () => {
    const blob = memoryBlob(), d = deps(blob), env = { SUBMIND_FEED_TOKEN: FEED };
    const put = (body: unknown, key = FEED, path = "/api/haven") => havenPut(req("PUT", body, { "x-ceo-room-key": key }, path), d, env);
    expect((await put({ plants: { fig: "2027-02-01" } }, "nope")).status).toBe(401);
    expect((await put({ plants: { fig: "2027-02-01" }, more: 1 })).status).toBe(400);
    expect((await put({ plants: { fig: "2027-02-01" } }, FEED, "/api/haven?view=plants")).status).toBe(400);
    const story = { name: "Lord Fern", title: "Lost to Drought", species: "Boston fern", fate: "gone", lore: ["He <b>wilted</b> nobly."] };
    expect(await (await put({ absent: [story] })).json()).toEqual({ ok: true, absent: 1 });
    expect((await plantView(blob)).absent).toEqual([{ ...story, lore: ["He bwilted/b nobly."] }]);
    for (const bad of ["x", [{ ...story, fate: "lost" }], [{ ...story, lore: [] }], Array(9).fill(story)]) expect((await put({ absent: bad })).status).toBe(400);
    expect(await (await put({ journeys: { fig: ["He <i>lived</i>."] } })).json()).toEqual({ ok: true, journeys: 1 });
    expect((await plantView(blob)).journeys).toEqual({ fig: ["He ilived/i."] });
    for (const bad of ["x", [], { cactus: ["Hello."] }, { fig: [] }]) expect((await put({ journeys: bad })).status).toBe(400);
    expect(await (await put({ potted: { fig: "2026-06-10" } })).json()).toEqual({ ok: true, added: 1, kept: 0 });
    const ok = await put({ plants: { fig: "2027-02-01" } });
    expect(await ok.json()).toEqual({ ok: true, added: 1, kept: 0 });
    // A fill keeps the stories.
    await fillPlants(blob, ["fig"], "desk", NOW);
    expect((await plantView(blob)).absent).toHaveLength(1);
  });

  it("files a tale's recording by its job, plays it only signed in, and drops it once the tale changes", async () => {
    const blob = memoryBlob(), d = deps(blob), env = { SUBMIND_FEED_TOKEN: FEED };
    const put = (body: unknown) => havenPut(req("PUT", body, { "x-ceo-room-key": FEED }), d, env);
    await put({ journeys: { fig: ["He lived.", "He did."] } });
    const job = "AAAAAAAAAAAAAAAA", characters = [...'He lived. <break time="1s" /> He did.'];
    const times = characters.map((_, i) => i / 10);
    await blob.put(`studio/audio/${job}.json`, JSON.stringify({ status: "done", at: NOW, audio_base64: Buffer.from("0123456789").toString("base64"), alignment: { characters, character_start_times_seconds: times, character_end_times_seconds: times } }), { contentType: "application/json" });
    for (const bad of [{ id: "zz", job }, { id: "fig", job: "BBBBBBBBBBBBBBBB" }]) expect((await put({ tale: bad })).status).toBe(404);
    expect((await put({ tale: { id: "../fig", job } })).status).toBe(400);
    expect(await (await put({ tale: { id: "fig", job } })).json()).toEqual({ ok: true, words: 4 });
    expect((await plantView(blob)).tales.fig).toMatchObject({ at: NOW, starts: [0, 0.3, 3, 3.3] });
    const path = "/api/haven?view=tale&id=fig";
    expect((await havenGet(req("GET", undefined, {}, path), d)).status).toBe(401);
    const cookie = await signedInCookie(DESK, NOW, d.desk.store!);
    const get = (range?: string) => havenGet(req("GET", undefined, { Cookie: cookie, ...(range && { Range: range }) }, path), d);
    expect(await (await get()).text()).toBe("0123456789");
    const part = await get("bytes=0-1");
    expect([part.status, part.headers.get("content-range"), await part.text()]).toEqual([206, "bytes 0-1/10", "01"]);
    expect(await (await get("bytes=-3")).text()).toBe("789");
    expect((await get("bytes=10-")).status).toBe(416);
    // A finished mix replaces it, with the turns of the story.
    const mix = { id: "fig", audio: Buffer.from("mixed").toString("base64"), starts: [0, 0.4, 5, 5.5], secs: 7, cues: { prince: 5 } };
    for (const bad of [{ starts: [0, 2, 1, 3] }, { starts: [0, 1, 2, 9] }, { audio: "<svg>" }, { cues: { "x y": 1 } }, { cues: { prince: 90 } }]) expect((await put({ tale: { ...mix, ...bad } })).status).toBe(400);
    expect((await put({ tale: { ...mix, starts: [0, 1] } })).status).toBe(400);
    expect(await (await put({ tale: mix })).json()).toEqual({ ok: true, words: 4 });
    expect((await plantView(blob)).tales.fig).toEqual({ at: NOW, starts: mix.starts, secs: 7, cues: { prince: 5 } });
    expect(await (await get()).text()).toBe("mixed");
    await put({ journeys: { fig: ["He lived.", "He thrived."] } });
    expect((await plantView(blob)).tales).toEqual({});
  });

  it("opens only that PUT at the site's gate: the key still reads and posts nothing here", async () => {
    const ctx: GateContext = { state: stateOf({ v: 1, passkey: true, locked: "2026-10-22T00:00:00.000Z", sv: "version-one" }, {}), keys: (await siteKeys({ FOUNDRY_DESK_KEY: DESK }))!, env: { SUBMIND_FEED_TOKEN: FEED }, now: NOW };
    const at = (method: string, path: string) => decide(req(method, undefined, { "x-ceo-room-key": FEED }, path), ctx).allow;
    expect(at("PUT", "/api/haven")).toBe(true);
    for (const [m, p] of [["GET", "/api/haven?view=plants"], ["POST", "/api/haven"], ["PUT", "/api/haven?view=plants"], ["PUT", "/api/haven/lights"]] as const) expect(at(m, p)).toBe(false);
  });
});
