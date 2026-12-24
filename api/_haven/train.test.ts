import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { signedInCookie } from "../_desk/testing.ts";
import { MemoryAuthStore } from "../_desk/store.ts";
import { decide, type GateContext } from "../_site/gate.ts";
import { siteKeys, stateOf } from "../_site/state.ts";
import { guestGet, guestPost, KEEP_PATH, LINK_DAYS, readTrainer, trainGet, trainPost, trainPut, type TrainDeps } from "./train.ts";
import { GUEST_HEADER, guestOf, signGuest } from "./trainLinks.ts";
import { readSteps, seek, START, tap, type TrainPos, type TrainRun } from "./trainRoom.ts";

/** Monkey Bars (#1379): the shared workout, the guest's link and what each side may see. Every name is made up. */

const DESK = "a test desk key, not a real one";
const ORIGIN = "https://ceo.test";
const FEED = "feed-key-for-tests-only-0123456789abcdef";
const NOW = Date.parse("2027-03-02T19:00:00Z");
const DAY = 86_400_000;

function memoryBlob() {
  const files = new Map<string, string | Uint8Array>();
  const tags = new Map<string, number>();
  const blob = {
    files,
    async get(path: string) {
      const f = files.get(path);
      return f === undefined ? null : { stream: new Response(f as string).body!, contentType: "application/json" };
    },
    etag: async (path: string) => (files.has(path) ? String(tags.get(path)) : null),
    async put(path: string, body: string | Uint8Array, opts: { ifMatch?: string; allowOverwrite?: boolean } = {}) {
      if (opts.ifMatch !== undefined && opts.ifMatch !== String(tags.get(path))) throw new BlobPreconditionError();
      if (opts.allowOverwrite === false && files.has(path)) throw new Error("exists");
      files.set(path, body);
      tags.set(path, (tags.get(path) ?? 0) + 1);
      return { pathname: path };
    },
  };
  return blob as unknown as BlobBackend & { files: Map<string, string | Uint8Array> };
}

const step = (id: string, len = 30, rest = 20) => ({ id, len, rest, timed: true, reps: 0, hi: 0, txt: "30 sec", round: 1, rounds: 1, block: "Circuit 1", bi: 0, solo: false, side: "", flip: 1, warm: "" });
const STEPS = [step("march", 60, 10), step("forearm-plank"), step("side-plank", 30, 0)];

async function world() {
  const store = new MemoryAuthStore();
  const cookie = await signedInCookie(DESK, NOW, store);
  const blob = memoryBlob();
  const at = (now: number): TrainDeps => ({ desk: { deskKey: DESK, store, now }, blob, random: () => 0.1 });
  const post = async (body: unknown, now = NOW) => {
    const r = await trainPost(new Request(`${ORIGIN}/api/haven-train`, { method: "POST", headers: { cookie, origin: ORIGIN, "content-type": "application/json" }, body: JSON.stringify(body) }), at(now));
    return { status: r.status, body: (await r.json()) as Record<string, never> & { guests: { id: string; link: string | null; on: boolean; ends: number }[]; live: { pos: TrainPos; joke: { bongo: string; bonga: string }; steps: unknown[] } | null; v: number } };
  };
  const get = async (q = "", now = NOW) => (await trainGet(new Request(`${ORIGIN}/api/haven-train${q}`, { headers: { cookie } }), at(now))).json() as Promise<Record<string, unknown>>;
  const guest = async (token: string | null, q = "", now = NOW) => guestGet(new Request(`${ORIGIN}/api/train-guest${q}`, { headers: token ? { [GUEST_HEADER]: token } : {} }), at(now));
  const guestTap = async (token: string, body: unknown, now = NOW) => guestPost(new Request(`${ORIGIN}/api/train-guest`, { method: "POST", headers: { [GUEST_HEADER]: token, "content-type": "application/json" }, body: JSON.stringify(body) }), at(now));
  return { blob, at, post, get, guest, guestTap };
}

describe("where the workout is", () => {
  it("goes through the countdown, each set and each rest, and ends", () => {
    const at = (s: number) => seek(STEPS, START, s);
    expect(at(2)).toMatchObject({ lead: 4, i: 0, t: 0 });
    expect(at(16)).toMatchObject({ lead: 0, i: 0, t: 10 });
    expect(at(70)).toMatchObject({ i: 1, rest: 6, t: 0 });
    expect(at(81)).toMatchObject({ i: 1, rest: 0, t: 5 });
    expect(at(6 + 60 + 10 + 30 + 20 + 30)).toMatchObject({ i: 2, done: true });
    expect(seek(STEPS, { ...START, paused: true }, 500)).toMatchObject({ lead: 6, i: 0 });
    // A slower pace only stretches the sets.
    expect(seek(STEPS, { ...START, lead: 0, pace: 0.5 }, 60).t).toBe(30);
  });

  it("runs the same on the phones as on the server", async () => {
    const path = "../../apps/world/public/train/room.js";
    const page = (await import(/* @vite-ignore */ path)) as { seek: typeof seek };
    for (let s = 0; s < 170; s += 0.7) for (const p of [START, { ...START, lead: 0, hold: 3.1, pace: 0.7 }, { ...START, lead: 0, i: 1, rest: 12, restOf: 20 }]) expect(page.seek(STEPS, p, s)).toEqual(seek(STEPS, p, s));
  });

  it("skips with a joke first, and never when they were told to behave", () => {
    const run: TrainRun = { steps: readSteps(STEPS)!, pos: { ...START, lead: 0 }, at: NOW, joke: { n: 0, bongo: null, bonga: null, say: "" }, rude: true, skips: 0, lazy: 0, lazyAt: -1 };
    const got = tap(run, "skip", "bongo", NOW + 5000, 0.9)!;
    expect(got.pos).toMatchObject({ i: 1, rest: 10, hold: 3.1 });
    expect(got.joke).toMatchObject({ bongo: "salute", bonga: "kiss", say: "Fine. Skipped." });
    // The rest waits for the joke.
    expect(seek(run.steps, got.pos, 4.1).rest).toBeCloseTo(9);
    expect(tap({ ...run, rude: false }, "skip", "bongo", NOW, 0.1)!.pos.hold).toBe(0);
    expect(tap({ ...run, rude: false }, "finger", "bonga", NOW, 0.1)).toBeNull();
    // Past the middle, the set is finished rather than skipped: no joke, and it doesn't count as one.
    const len = run.steps[0]!.len;
    expect(tap(run, "skip", "bongo", NOW + len * 600, 0.1)).toMatchObject({ pos: { i: 1, hold: 0 }, joke: { n: 0 }, skips: 0 });
    // From a guest it plays on Bonga, and the workout goes on.
    expect(tap(run, "finger", "bonga", NOW + 1000, 0.1)).toMatchObject({ joke: { bonga: "kiss", bongo: null }, pos: { hold: 0, t: 1 } });
    // The second "more rest" in one rest gets a remark.
    const rest = tap({ ...run, pos: { ...START, lead: 0, i: 1, rest: 9, restOf: 10 } }, "rest", "bonga", NOW, 0)!;
    expect(rest.pos).toMatchObject({ rest: 29, hold: 0 });
    expect(tap(rest, "rest", "bonga", NOW, 0)).toMatchObject({ joke: { say: "Take your time." }, pos: { rest: 49 } });
  });

  it("takes only plain steps", () => {
    expect(readSteps([{ ...STEPS[0], txt: "<img src=x>" }])).toBeNull();
    expect(readSteps([{ ...STEPS[0], id: "../x" }])).toBeNull();
    expect(readSteps([{ ...STEPS[0], len: 0 }])).toBeNull();
    expect(readSteps([])).toBeNull();
    expect(Object.keys(readSteps([{ ...STEPS[0], secret: "x" }])![0]!)).not.toContain("secret");
  });
});

describe("the guest's link", () => {
  it("is signed, ends, and can't be changed", () => {
    const id = "abcdefghijklmnop";
    const t = signGuest(DESK, id, NOW + DAY)!;
    expect(guestOf(t, DESK, NOW)).toEqual({ id, ends: NOW + DAY });
    expect(guestOf(t, DESK, NOW + DAY + 1)).toBeNull();
    expect(guestOf(t, "another desk key entirely", NOW)).toBeNull();
    expect(guestOf(t.replace("abcd", "abce"), DESK, NOW)).toBeNull();
    expect(guestOf(signGuest("", id, NOW + DAY), "", NOW)).toBeNull();
  });

  it("opens the locked site's one guest path and nothing else", async () => {
    const token = signGuest(DESK, "abcdefghijklmnop", NOW + DAY)!;
    const env = { FOUNDRY_DESK_KEY: DESK };
    const ctx: GateContext = { state: stateOf({ v: 1, passkey: true, locked: "2026-10-22T04:00:00.000Z", sv: "s" }, env), keys: await siteKeys(env)!, env, now: NOW };
    const ask = (path: string, method = "GET", headers: Record<string, string> = { [GUEST_HEADER]: token }) => decide(new Request(ORIGIN + path, { method, headers }), ctx);
    for (const [path, method] of [["/api/train-guest", "GET"], ["/api/train-guest?since=4", "GET"], ["/api/train-guest?file=bonga-shape&v=0123456789ab", "GET"], ["/api/train-guest", "POST"]] as const) expect(ask(path, method)).toMatchObject({ allow: true, why: "train-guest" });
    for (const [path, method] of [["/api/haven-train", "GET"], ["/api/haven-train", "POST"], ["/api/haven?view=gym", "GET"], ["/api/home", "GET"], ["/haven/gym", "GET"], ["/", "GET"], ["/api/train-guest?view=all", "GET"], ["/api/train-guest?since=1", "POST"], ["/api/train-guest", "PUT"]] as const) expect(ask(path, method).allow, `${method} ${path}`).toBe(false);
    expect(ask("/api/train-guest", "GET", {}).allow).toBe(false);
    expect(ask("/api/train-guest", "GET", { [GUEST_HEADER]: token.slice(0, -1) + (token.endsWith("A") ? "B" : "A") }).allow).toBe(false);
    // The page itself is a public file with nothing in it.
    expect(ask("/train", "GET", {})).toMatchObject({ allow: true, why: "static" });
  });

  it("shows a guest the workout alone, and stops when it's turned off", async () => {
    const w = await world();
    await w.post({ action: "save", patch: { lb: { deadlift: 135 }, trainer: { name: "Robin", days: { 1: "9:00" } } } });
    const added = await w.post({ action: "guest-add", name: "Sam" });
    const { id, link } = added.body.guests[0]!;
    expect((await (await w.guest(link)).json()) as object).toEqual({ now: NOW, v: 0, live: null });
    await w.post({ action: "start", name: "Whole body", steps: STEPS });
    const seen = await w.guest(link);
    const text = await seen.text();
    expect(Object.keys(JSON.parse(text) as object)).toEqual(["now", "v", "live"]);
    expect(Object.keys((JSON.parse(text) as { live: object }).live)).toEqual(["name", "steps", "pos", "at", "joke", "rude"]);
    for (const word of ["Sam", "Robin", "135", id]) expect(text).not.toContain(word);
    // His page knows they're there.
    expect(await w.get("?since=0")).toMatchObject({ here: [id] });
    // Off: the same link opens nothing, and a new one doesn't bring it back.
    await w.post({ action: "guest-off", id });
    expect((await w.guest(link)).status).toBe(403);
    expect((await w.guestTap(link!, { tap: "pause" })).status).toBe(403);
    const again = (await w.post({ action: "guest-renew", id }, NOW + 1000)).body.guests[0]!;
    expect(again.link).not.toBe(link);
    expect((await w.guest(link, "", NOW + 1000)).status).toBe(403);
    expect((await w.guest(again.link, "", NOW + 1000)).status).toBe(200);
    expect((await w.guest(again.link, "", NOW + (LINK_DAYS + 1) * DAY)).status).toBe(403);
    expect((await w.guest(null)).status).toBe(403);
    await w.post({ action: "guest-remove", id }, NOW + 1000);
    expect((await w.guest(again.link, "", NOW + 1000)).status).toBe(403);
  });

  it("lets a guest pause, rest and skip, and nothing more", async () => {
    const w = await world();
    const link = (await w.post({ action: "guest-add", name: "Sam" })).body.guests[0]!.link!;
    expect((await w.guestTap(link, { tap: "pause" })).status).toBe(409);
    await w.post({ action: "start", name: "Core", steps: STEPS });
    expect((await (await w.guestTap(link, { tap: "pause" }, NOW + 8000)).json()) as object).toMatchObject({ v: 2, live: { pos: { paused: true, t: 2 } } });
    // He sees it on his phone, and nothing is sent again while nothing changes.
    expect(await w.get("?since=1", NOW + 9000)).toMatchObject({ v: 2, live: { pos: { paused: true } } });
    expect(await w.get("?since=2", NOW + 9000)).toMatchObject({ v: 2, same: true });
    for (const t of ["slow", "end", "behave", "start", undefined]) expect((await w.guestTap(link, { tap: t, action: "end" })).status).toBe(400);
    await w.post({ action: "end" }, NOW + 9000);
    expect((await (await w.guest(link, "?since=2", NOW + 9000)).json()) as object).toMatchObject({ live: null });
    let last = 200;
    for (let i = 0; i < 45; i++) last = (await w.guestTap(link, { tap: "pause" }, NOW + 9000)).status;
    expect(last).toBe(429);
  });
});

describe("the end of a shared workout", () => {
  it("says it's done when it ran out or the last set was skipped, and not when it was called off", async () => {
    const w = await world();
    const link = (await w.post({ action: "guest-add", name: "Sam" })).body.guests[0]!.link!;
    await w.post({ action: "start", name: "Core", steps: STEPS, rude: false });
    expect(await (await w.guest(link, "?since=1", NOW + 400_000)).json()).toMatchObject({ live: null, done: true });
    await w.post({ action: "start", name: "Core", steps: STEPS, rude: false });
    for (let k = 0; k < 6; k++) await w.post({ action: "tap", tap: "skip" }, NOW + 10_000);
    expect(await (await w.guest(link, "?since=1", NOW + 11_000)).json()).toMatchObject({ live: null, done: true });
    await w.post({ action: "start", name: "Core", steps: STEPS });
    await w.post({ action: "end" }, NOW + 9000);
    expect(await (await w.guest(link, "?since=1", NOW + 10_000)).json()).not.toHaveProperty("done");
  });
});

describe("his side", () => {
  it("needs the passkey, and keeps what the app saves", async () => {
    const w = await world();
    const out = new Request(`${ORIGIN}/api/haven-train`);
    expect((await trainGet(out, w.at(NOW))).status).toBe(401);
    expect((await trainPost(new Request(out, { method: "POST", headers: { origin: ORIGIN, "content-type": "application/json" }, body: "{}" }), w.at(NOW))).status).toBe(401);
    await w.post({ action: "save", patch: { prog: "core", start: "2027-03-01" } });
    await w.post({ action: "save", patch: { prog: "strength", start: null } });
    expect(await w.get()).toMatchObject({ keep: { prog: "strength" }, guests: [], live: null });
    expect(JSON.parse(w.blob.files.get(KEEP_PATH) as string)).toEqual({ prog: "strength" });
    expect((await w.post({ action: "save", patch: { "../x": 1 } })).status).toBe(400);
    expect((await w.post({ action: "save", patch: { asks: "x".repeat(80_000) } })).status).toBe(413);
    expect((await w.post({ action: "guest-add", name: "<b>" })).status).toBe(400);
  });

  it("takes figure files and first settings from the feed key, and hands nothing back", async () => {
    const w = await world();
    const env = { SUBMIND_FEED_TOKEN: FEED };
    const put = async (body: unknown, key = FEED) => trainPut(new Request(`${ORIGIN}/api/haven-train`, { method: "PUT", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, body: JSON.stringify(body) }), w.at(NOW), env);
    const data = gzipSync('{"meta":{},"data":""}');
    const v = createHash("sha256").update(data).digest("hex").slice(0, 12);
    const file = { name: "bongo", v, data: data.toString("base64") };
    expect((await put({ file }, "not-the-key")).status).toBe(401);
    expect((await put({ file })).status).toBe(200);
    expect((await put({ file: { ...file, v: "000000000000" } })).status).toBe(400);
    expect((await put({ file: { ...file, name: "app.js" } })).status).toBe(400);
    expect((await put({ file: { ...file, name: "bongo-paint" } })).status).toBe(400);
    const link = (await w.post({ action: "guest-add", name: "Sam" })).body.guests[0]!.link;
    const got = await w.guest(link, `?file=bongo&v=${v}`);
    expect([got.status, got.headers.get("content-type"), got.headers.get("x-content-type-options")]).toEqual([200, "application/octet-stream", "nosniff"]);
    // A guest's page never needs his lists' pictures.
    expect((await w.guest(link, `?file=pics-bongo&v=${v}`)).status).toBe(404);
    const trainer = { name: "Robin", days: { 1: "9:00", 3: "9:15" } };
    expect(await (await put({ seed: { trainer, guests: ["Alex"] } })).json()).toEqual({ ok: true, set: 1 });
    expect(await (await put({ seed: { trainer: { name: "Kim", days: { 1: "8:00" } } } })).json()).toEqual({ ok: true, set: 0 });
    expect(await w.get()).toMatchObject({ keep: { trainer }, guests: [{ name: "Sam" }] });
    expect(readTrainer({ name: "Robin", days: { 9: "9:00" } })).toBeNull();
  });
});

describe("the page's own programs (#1382)", () => {
  const src = (f: string) => readFileSync(new URL(`../../apps/world/public/train/${f}`, import.meta.url), "utf8");
  it("never puts him on a bike", () => {
    for (const f of ["programs.js", "gym.js", "cardio.js", "skippy.js", "more.js", "added.js"]) expect(src(f).replace(/^\s*\/\/.*$/gm, "")).not.toMatch(/['"`]bike|: *\[?'bike|spin bike/i);
  });
});

describe("without a signal (#1379)", () => {
  const src = (f: string) => readFileSync(new URL(`../../apps/world/public/${f}`, import.meta.url), "utf8");
  it("lists every file of the page as it is now (else run: node scripts/train-shell.mjs)", async () => {
    const { shell } = (await import(new URL("../../scripts/train-shell.mjs", import.meta.url).href)) as { shell(): { v: string; files: Record<string, string> } };
    const now = shell();
    expect(JSON.parse(src("train/shell.json"))).toEqual(now);
    expect(Object.keys(now.files)).toEqual(expect.arrayContaining(["/train", "/train/app.js", "/train/engine.js", "/train/coat.js"]));
    const env = { FOUNDRY_DESK_KEY: DESK };
    const ctx: GateContext = { state: stateOf({ v: 1, passkey: true, locked: "2026-10-22T04:00:00.000Z", sv: "s" }, env), keys: await siteKeys(env)!, env, now: NOW };
    for (const path of [...Object.keys(now.files), "/train/sw.js", "/train/shell.json", "/train/app.webmanifest"]) expect(decide(new Request(ORIGIN + path), ctx), path).toMatchObject({ allow: true, why: "static" });
  });
  it("may keep the page at /train and nothing else", () => {
    const { routes } = JSON.parse(src("staticwebapp.config.json")) as { routes: { route: string; headers?: Record<string, string> }[] };
    const at = (r: string) => routes.findIndex((x) => x.route === r);
    expect(routes[at("/train/sw.js")]?.headers).toMatchObject({ "Service-Worker-Allowed": "/train", "Cache-Control": "no-cache" });
    expect(at("/train/sw.js")).toBeLessThan(at("/train/*"));
    expect(src("train/app.js")).toContain("scope: '/train'");
  });
});

describe("the coach out loud (#1379)", () => {
  type Step = Record<string, unknown>;
  const lines = async (steps: Step[], weight: string) => {
    const { line, takes } = (await import(new URL("../../apps/world/public/train/voice.js", import.meta.url).href)) as { line(run: object, said: Set<string>, w: () => string): string; takes(t: string): number };
    const run = { steps, i: 0, t: 0, rest: 0, restOf: 0, lead: 3.99 }, said = new Set<string>(), out: string[] = [];
    while (run.i < steps.length) {
      const now = line(run, said, () => weight), step = steps[run.i] as { len: number; rest: number };
      if (now) out.push(now);
      // the next move is over before the last three seconds are counted
      if (now && run.rest > 0 && run.restOf > 12) expect(takes(now), now).toBeLessThan(run.rest);
      if (run.lead > 0) run.lead -= 0.05;
      else if (run.rest > 0) run.rest = Math.max(0, run.rest - 0.05);
      else if ((run.t += 0.05) >= step.len) Object.assign(run, { i: run.i + 1, t: 0, rest: step.rest, restOf: step.rest });
    }
    return out;
  };
  it("says the next move, its weight and the last set, each once", async () => {
    const m = { name: "Goblet squat", cues: ["Elbows in."] }, set = (round: number, rest: number) => ({ m, r: { dose: { reps: 10, txt: "10 to 12" } }, len: 30, rest, round, rounds: 3, solo: true });
    expect(await lines([set(1, 60), set(2, 60), set(3, 0)], "20 pounds each")).toEqual(["First, goblet squat. 10 to 12 reps, 20 pounds each. Set 1 of 3.", "Elbows in.", "Two more.", "Same again. Set 2 of 3.", "Ten seconds.", "Two more.", "Same again. Last set.", "Ten seconds.", "Two more."]);
  });
  it("names the side, and stays short in a short rest", async () => {
    const m = { name: "Side plank", cues: ["Hips up."] }, set = (side: string, rest: number) => ({ m, side, timed: true, r: { dose: { secs: 40, txt: "40 sec a side" } }, len: 40, rest, round: 1, rounds: 1 });
    expect(await lines([set("Left side", 10), set("Right side", 0)], "")).toEqual(["First, side plank, left side. 40 seconds.", "Hips up.", "Halfway.", "Now the right side.", "Halfway."]);
  });
});

describe("a plan that looks after itself (#1379)", () => {
  interface Plan { s: string; was?: { to: number; s: string }[]; moved?: Record<number, boolean>; late?: Record<number, number> }
  interface Calendar { dayDate(p: Plan, d: number): Date; dayOn(p: Plan, today: string): number; iso(d: Date): string; settle(p: Plan, today: string, x: object): { plan: Plan; why: string } | null }
  // Mondays, Wednesdays and Fridays, with a trainer on Tuesday and Thursday. 2027-03-01 is a Monday.
  const PLAN: Plan = { s: "2027-03-01" };
  const run = async (plan: Plan, today: string, ...done: string[]) => {
    const c = (await import(new URL("../../apps/world/public/train/calendar.js", import.meta.url).href)) as Calendar;
    const wd = (p: Plan, d: number) => c.dayDate(p, d).getDay(), busy = (p: Plan, d: number) => [2, 4].includes(wd(p, d));
    const got = c.settle(plan, today, { busy, did: (p: Plan, d: number) => done.includes(c.iso(c.dayDate(p, d))), is: (p: Plan, d: number) => p.moved?.[d] ?? [1, 3, 5].includes(wd(p, d)) });
    return { c, got };
  };
  it("moves one missed workout to a free day, and never next to another", async () => {
    const { got } = await run(PLAN, "2027-03-06", "2027-03-01", "2027-03-03");
    expect(got).toMatchObject({ why: "missed", plan: { s: "2027-03-01", moved: { 5: false, 6: true }, late: { 6: 5 } } });
    expect((await run(got!.plan, "2027-03-07", "2027-03-01", "2027-03-03")).got).toBeNull(); // Monday has one
    expect((await run(PLAN, "2027-03-02")).got).toBeNull(); // the trainer's day
    expect((await run(PLAN, "2027-03-06", "2027-03-01", "2027-03-03", "2027-03-05")).got).toBeNull();
  });
  it("waits out weeks away, on the same weekdays, and keeps what was done on its own date", async () => {
    const { c, got } = await run(PLAN, "2027-03-22", "2027-03-01", "2027-03-03");
    expect(got?.why).toBe("away");
    expect(c.dayOn(got!.plan, "2027-03-22")).toBe(8);
    expect([3, 8].map((d) => c.iso(c.dayDate(got!.plan, d)))).toEqual(["2027-03-03", "2027-03-22"]);
    expect((await run(got!.plan, "2027-03-22", "2027-03-01", "2027-03-03")).got).toBeNull();
    expect((await run(PLAN, "2027-04-02", "2027-03-29")).got).toBeNull(); // finished is finished
  });
});
