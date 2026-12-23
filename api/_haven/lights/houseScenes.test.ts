import { describe, expect, it } from "vitest";
import { beforeOf, endScene, HOUSE_SCENES, SCENE_MS, sceneSaid, startScene, tvRemote, type Before, type SceneLights } from "./houseScenes.ts";
import type { Light, LightsKeep, LightsResult, LightsView } from "./lights.ts";

/** The house scenes (#1351), on a made-up home. */

const MOVIE = HOUSE_SCENES[0]!;
const NOW = 1_800_000_000_000;
const LOOK = { color: true, brightness: true, kelvin: null, moods: [] };
const id = (n: number) => n.toString(16).padStart(12, "0");

function home(opts: { colour?: boolean; dead?: number[]; remotes?: LightsView["remotes"] } = {}) {
  const dead = new Set((opts.dead ?? []).map(id));
  const L = (n: number, name: string, on: boolean | null, more: Partial<Light> = {}): Light => ({ id: id(n), vendor: "switchbot", name, type: "Bot", on, online: true, ...more });
  const lights = [
    L(1, "Kitchen", false),
    L(2, "Island Underlights", true, opts.colour ? { vendor: "govee", look: LOOK } : {}),
    L(3, "Left Room", true),
    L(4, "Hall", false),
    L(5, "Floor Lamp", true, { vendor: "govee", look: LOOK }),
    L(6, "Bar Lights", true),
  ];
  const raw = { rgb: 0xff0000, brightness: 80 };
  const did: string[] = [];
  let stored: unknown = null;
  const no: LightsResult = { ok: false, code: "vendor", say: "no" };
  const l: SceneLights = {
    view: async () => ({ vendors: { switchbot: "live", govee: "live" }, lights: lights.map((x) => ({ ...x })), scenes: [], remotes: opts.remotes ?? [] }),
    set: async (i, on) => {
      const x = lights.find((y) => y.id === i);
      did.push(`${x?.name ?? "remote"} ${on ? "on" : "off"}`);
      if (dead.has(i)) return no;
      if (x) x.on = on;
      return { ok: true, say: "" };
    },
    look: async (i, change) => {
      did.push(`${lights.find((y) => y.id === i)!.name} ${JSON.stringify(change)}`);
      return dead.has(i) ? no : (Object.assign(raw, change), { ok: true, say: "" });
    },
    rawLook: () => ({ ...raw }),
  };
  const keep: LightsKeep = { read: async () => stored, write: async (v) => void (stored = JSON.parse(JSON.stringify(v))) };
  const before = () => beforeOf(stored, NOW);
  return { l, lights, did, dead, keep, before, start: () => startScene(l, MOVIE, before(), keep, NOW), end: () => endScene(l, MOVIE, before(), keep), on: () => lights.filter((x) => x.on).map((x) => x.name) };
}

describe("movie night (#1351)", () => {
  it("lights the kitchen and the island first, puts the rest off, leaves unused lights alone, and puts it all back", async () => {
    const h = home();
    const r = await h.start();
    expect(r).toMatchObject({ ok: true, say: "Movie night: the kitchen light and the island glow on, the rest off.", set: { [id(1)]: true, [id(2)]: true, [id(3)]: false, [id(5)]: false } });
    expect(h.did).toEqual(["Kitchen on", "Left Room off", "Floor Lamp off"]);
    expect(h.on()).toEqual(["Kitchen", "Island Underlights", "Bar Lights"]);
    // Run again, it keeps the evening's first state, not the scene's own.
    await h.start();
    expect(await h.end()).toMatchObject({ ok: true, say: "Movie over: the lights are back as they were." });
    expect(h.on()).toEqual(["Island Underlights", "Left Room", "Floor Lamp", "Bar Lights"]);
    expect(h.did.at(-1)).toBe("Kitchen off");
    expect(h.before()).toBeNull();
    expect(await h.end()).toMatchObject({ ok: false });
  });

  it("turns the island deep green only when it takes colour, and gives it its own colour back", async () => {
    const h = home({ colour: true });
    await h.start();
    expect(h.did).toEqual(expect.arrayContaining(['Island Underlights {"rgb":51270}', 'Island Underlights {"brightness":20}']));
    h.did.length = 0;
    await h.end();
    expect(h.did).toEqual(expect.arrayContaining(['Island Underlights {"rgb":16711680}', 'Island Underlights {"brightness":80}']));
  });

  it("never leaves the room dark: nothing goes off when no kept light answers", async () => {
    const h = home({ dead: [1] });
    h.lights[1]!.online = false;
    expect(await h.start()).toMatchObject({ ok: false, say: "The kitchen light and the island glow didn't answer, so I left the lights alone." });
    expect(h.did).toEqual(["Kitchen on"]);
    expect(h.before()).toBeNull();
  });

  it("says which light didn't answer, and tries just that one again at the end", async () => {
    const h = home();
    await h.start();
    h.dead.add(id(3));
    expect(await h.end()).toMatchObject({ ok: true, say: expect.stringMatching(/^Movie over: Left Room didn't answer/) });
    expect(Object.keys(h.before()!.lights)).toEqual([id(3)]);
    h.dead.clear();
    expect(await h.end()).toMatchObject({ ok: true });
    expect(h.on()).toContain("Left Room");
    const s = home({ dead: [5] });
    expect(await s.start()).toMatchObject({ ok: true, say: expect.stringMatching(/the rest off\. Floor Lamp didn't answer\.$/) });
  });

  it("turns the TV on once, only with a remote that is clearly the TV, and leaves it on at the end", async () => {
    const h = home({ remotes: [{ id: id(9), name: "Beamer", type: "Projector" }, { id: id(8), name: "LG C5", type: "TV" }] });
    expect(await h.start()).toMatchObject({ say: "Movie night: the kitchen light, the island glow and the TV on, the rest off." });
    await h.start();
    await h.end();
    expect(h.did.filter((x) => x.startsWith("remote"))).toEqual(["remote on"]);
    expect(tvRemote([{ id: "a", name: "One", type: "TV" }, { id: "b", name: "Two", type: "TV" }])).toBeNull();
    expect(tvRemote([{ id: "a", name: "Beamer", type: "Projector" }])).toBeNull();
  });

  it("is over by itself after half a day, and reads the kept file as untrusted", () => {
    const b: Before = { scene: "movie", at: NOW, lights: { [id(1)]: { on: true } } };
    expect(beforeOf(b, NOW + SCENE_MS - 1)).toEqual(b);
    expect(beforeOf(b, NOW + SCENE_MS)).toBeNull();
    for (const bad of [null, "x", { ...b, scene: "nope" }, { ...b, at: "x" }]) expect(beforeOf(bad, NOW)).toBeNull();
    expect(beforeOf({ ...b, lights: { evil: { on: true }, [id(2)]: { on: 1 }, [id(3)]: { on: true, rgb: -4 } } }, NOW)!.lights).toEqual({ [id(3)]: { on: true } });
  });
});

describe("a house scene in words (#1351)", () => {
  it("reads plain orders for its start and its end", () => {
    for (const t of ["movie night", "Movie night!", "start movie night", "let's have a movie night", "turn on movie mode", "set the movie night scene"]) expect(sceneSaid(t)?.name, t).toBe("Movie night");
    for (const t of ["movie over", "the movie's over", "The movie’s over.", "movie is done", "end movie night", "turn off movie night", "movie night is over"]) expect(sceneSaid(t)?.name, t).toBe("Movie over");
  });
  it("never takes a mention for an order", () => {
    for (const t of ["what should we eat on movie night", "add popcorn for movie night", "movie", "stop the movie", "plan a movie night for friday", "all off"]) expect(sceneSaid(t), t).toBeNull();
  });
});
