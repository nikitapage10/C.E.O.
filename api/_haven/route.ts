/**
 * Hey Skippy from the iPhone (#627, docs/HEY-SKIPPY.md). Azure only: azure/src/index.ts registers these behind the
 * same site gate as every function.
 *
 *   POST /api/capture  { text, voice? } with `x-ceo-phone-key: <phone key>` (or `Authorization: Bearer <phone key>` on
 *                      the Function App's own address: the Static Web App replaces Authorization; api/_haven/phones.ts). The iPhone's
 *                      "Skippy" shortcut dictates, posts the words here and speaks back `say`.
 *                        - a missing, malformed, unknown or revoked key: 401 { error: "unauthorized" }, nothing more;
 *                        - past the key's 30 an hour: 429 { say } with Retry-After;
 *                        - text over 300 characters: 400 { say };
 *                        - otherwise 200 { say, quiet, audio? }: rules sort the words first (api/_haven/classify.ts):
 *                          shopping items go on the Kitchen list (api/_haven/list.ts), or on Things to buy when the words say so (#735),
 *                          a to-do into the to-dos (api/_haven/todos.ts, into Today's store), and anything else, a
 *                          home-device ask ("feed the cat", "open the wet food feeder", #632) and "what's the
 *                          temperature?" included, to Skippy's one brain (#926, `phoneAnswer` in api/skippy.ts: the
 *                          rules tier through the devices' rails, then the fast tier and deeper with every room's tools,
 *                          the same caps and hand-offs, marked "phone"). A finished
 *                          action (a list add, a to-do, a device action that worked with nothing to warn of) answers
 *                          `quiet: true` with a short `say` and never an `audio` link or an ElevenLabs call (#652): the
 *                          shortcut shows it as a notification. A question, an answer, a refusal, a failure or a
 *                          warning is `quiet: false`. With
 *                          `voice: true`, `audio` is a five-minute, single-use link to `say` in Skippy's voice
 *                          (api/_haven/audio.ts), left out when ElevenLabs' cap is spent or it doesn't answer.
 *                      The words are never logged; a log line says only which way a capture went.
 *   GET  /api/capture?a=<signed link>   the answer's audio, once (WAV). 404 when used, expired or never made.
 *   GET  /api/haven?view=status          the counts only (the Kitchen list's open and ticked items, open phone to-dos,
 *                                        the meal planner's nights, #678).
 *   GET  /api/haven?view=list            passkey session: the Kitchen list's items.
 *   GET  /api/haven?view=lists           passkey session: every list (#735, `LISTS`: Groceries, Things to buy) with
 *                                        its items. The status view carries each list's counts only.
 *   POST /api/haven { action: "list-add", list, text }   passkey session: the Desk's quick add onto a list.
 *   POST /api/haven { action: "clear-done", list }       passkey session: clear a list's ticked items.
 *   POST /api/haven { action: "clear-list", list }       passkey session: clear a whole list (#1091); answers `at`.
 *   POST /api/haven { action: "undo-clear", list, at }   passkey session: bring back what that Clear list took.
 *   POST /api/haven { action: "list-new", name }         passkey session: make a new, empty list (#1091).
 *   POST /api/haven { action: "list-delete", list }      passkey session: delete a list he made (built-in ones stay).
 *   GET  /api/haven?view=gym             passkey session: the Gym's plan, this week's log and the last weeks' counts
 *                                        (#660, api/_haven/gym.ts). The status view carries its counts only.
 *   POST /api/haven { action: "gym-log", session? }      passkey session: log a session done now (the named letter,
 *                                                        or today's) → { entry, view }.
 *   POST /api/haven { action: "gym-unlog", id }          passkey session: take a logged session back.
 *   POST /api/haven { action: "gym-edit", edit }         passkey session: change the plan through `editGymPlan` (set,
 *                                                        put-session, remove-session, reset).
 *   GET  /api/haven?view=plants          passkey session: the plants, their dates and days between fills (#1352,
 *                                        api/_haven/plants.ts) → { plants }. Nothing of them is public.
 *   GET  /api/haven?view=tale&id=<id>    passkey session: that plant's tale read aloud (MP3, ranges).
 *   PUT  /api/haven { tale: { id, job } }   the feed key alone: files a recording the Studio's audio line made
 *                                                        (api/_haven/tales.ts) → how many words. Or a finished mix, with its
 *                                                        timings: { tale: { id, audio, starts, secs, cues } }.
 *   POST /api/haven { action: "plant-fill", plants, day? }   passkey session: these pots filled now, or on a day
 *                                                        ("2026-01-31") → { id, plants }; `id` is for Undo.
 *   POST /api/haven { action: "plant-wait", plants }     passkey session: still damp, ask again in three days.
 *   POST /api/haven { action: "plant-undo", id }         passkey session: take that fill or wait back.
 *   POST /api/haven { action: "plant-every", plant, every }   passkey session: the days between fills.
 *   PUT  /api/haven { plants: { <id>: day } }            the feed key alone, no query: first fill dates, only where a
 *                                                        plant has none → counts, never a date.
 *   POST /api/haven { action: "plant-repot", plant, day? }   passkey session: moved to a new pot → { id, plants }.
 *   PUT  /api/haven { potted: { <id>: day } } or { journeys: { <id>: [...] } }   the feed key alone: the day each came in
 *                                                        its pot (only where there is none), and their true stories.
 *   GET  /api/haven?view=plant-day&day=2026-12-22   passkey session: that day's picture from the plants' camera
 *                                                        (api/_haven/plantCam.ts), a private JPEG.
 *   PUT  /api/haven { plantCut: { x, y, w, h } }   the feed key alone, no query: the part of the camera's picture that
 *                                                        is plants, in fractions; the rest is never kept.
 *   PUT  /api/haven { absent: [...] }   the feed key alone, no query: the stories of the plants that aren't here any
 *                                        more, replaced whole (private, they can name people) → a count.
 *   GET  /api/haven?view=phones          passkey session: the phones (label, added, last used, revoked) and the
 *                                        greeting clips' state. Never a key or a hash.
 *   POST /api/haven { action: "tick", id, done }         passkey session: tick an item off, or back on. Each list
 *                                                        action takes `list` ("kitchen" when left out, "buy", or a made list's id).
 *   POST /api/haven { action: "remove", id }            passkey session: take an item off the list (hidden at once, kept
 *                                                        ten minutes, #657). 404 when there is no such item.
 *   POST /api/haven { action: "undo-remove", id }        passkey session: bring a removed item back. 404 when it is gone.
 *   POST /api/haven { action: "add-phone", label }       passkey session: a new phone; its key comes back this once.
 *   POST /api/haven { action: "revoke-phone", id }       passkey session: that phone's key opens nothing from now on.
 *   POST /api/haven { action: "make-greetings" }         passkey session: (re)make the greeting clips, under
 *                                                        ElevenLabs' cap.
 *   GET  /api/hey-skippy (and /hey-skippy/hello.mp3)    one of the greeting clips at random (MP3), public by design.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, type BlobBackend } from "../_blob.js";
import { deskKeyFor } from "../_desk/keys.js";
import { requireSession, withCookie, type DeskDeps } from "../_desk/session.js";
import { pickAuthStore } from "../_desk/store.js";
import { roomKeyOf } from "../_site/roomkeys.js";
import { phoneAnswer, type PhoneTurn } from "../skippy.js";
import { elevenFromEnv, pickStoryStore } from "../_world/story.js";
import { audioIdOf, greetClip, greetState, makeGreetings, speakForPhone, takeAudio, type VoiceDeps } from "./audio.js";
import { GYM_BODY_MAX, gymCounts, gymView, editGymPlan, logGymSession, readGymEdit, sayGymLogged, unlogGymSession } from "./gym.js";
import { classify, itemsOf, sayAdded, sayRemoved, sayTodo, spokenOf } from "./classify.js";
import { PhoneConvo, type ConvoTurn } from "./convo.js";
import { chatHeld } from "../_privacy.js";
import { allLists, deleteList, findList, KitchenList, listAt, listCounts, listOf, makeList } from "./list.js";
import { boughtForWeek, mealCountsOf } from "./meals.js";
import { fillPlants, plantView, seedPlants, repotPlant, setAbsent, setJourneys, setPlantEvery, setTale, syncPlants, undoPlants, waitPlants } from "./plants.js";
import { camPictures, filmFrame, filmOf, setCut } from "./plantCam.js";
import { refreshSun } from "./plantLight.js";
import { readKroger } from "./kroger/store.js";
import { TALE_BYTES_MAX, taleAudio } from "./tales.js";
import { PhoneKeys, KEY_SHAPE } from "./phones.js";
import { phoneKeyOf } from "./links.js";
import { PhoneTodos, type TodoSink } from "./todos.js";

type Env = Record<string, string | undefined>;

/** The longest dictated text taken. */
export const TEXT_MAX = 300;
/** The most a request body may be (bytes). */
const BODY_MAX = 4 * 1024;
/** The plants' stories, from the feed key (`havenPut`), run longer. */
const STORY_MAX = 16 * 1024;
/** And a tale's finished mix, in base64 with its timings. */
const MIX_MAX = Math.ceil(TALE_BYTES_MAX * 1.34) + 64 * 1024;
/** The most a Desk POST to /api/haven may be: room for a whole Gym plan (#660). */
const POST_MAX = GYM_BODY_MAX;

export interface HavenDeps {
  desk: DeskDeps;
  blob: BlobBackend | null;
  /** The pepper phone keys are hashed with (`deskKeyFor(deskKey, "phone")`). */
  pepper: () => Promise<Buffer>;
  todos: (blob: BlobBackend) => TodoSink;
  /** Desk Skippy's chat for the phone (api/skippy.ts), with the phone's last few turns. */
  skippy: (text: string, phoneId: string, history: ConvoTurn[]) => Promise<PhoneTurn>;
  voice: Omit<VoiceDeps, "blob"> | null;
  log: (line: string) => void;
  random: () => number;
}

export function liveDeps(env: Env = process.env): HavenDeps {
  const deskKey = env.FOUNDRY_DESK_KEY ?? "";
  const eleven = elevenFromEnv(env);
  return {
    desk: { deskKey, store: pickAuthStore(env), now: Date.now() },
    blob: pickBlob(env),
    pepper: () => deskKeyFor(deskKey, "phone"),
    todos: (blob) => new PhoneTodos(blob),
    skippy: (text, phoneId, history) => phoneAnswer(text, phoneId, history),
    voice: { eleven, ledger: pickStoryStore(env), deskKey },
    log: (line) => console.log(line),
    random: Math.random,
  };
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store", ...headers } });
}

const unauthorized = () => json({ error: "unauthorized" }, 401);


/** What Skippy says when his chat couldn't answer from the phone. */
const SKIPPY_SAYS: Record<NonNullable<PhoneTurn["error"]>, string> = {
  private: "That sounded private, so I didn't send it anywhere.",
  "slow-down": "Slow down, monkey. Give me a minute.",
  "not-set-up": "My chat isn't switched on here yet.",
  model: "My magnificent mind hiccupped. Try again in a bit.",
  text: "Texts need the Desk, so you can see the draft before anything goes.",
};

/** POST /api/capture. */
export async function capture(request: Request, deps: HavenDeps): Promise<Response> {
  const key = phoneKeyOf(request);
  if (!key || !KEY_SHAPE.test(key)) return unauthorized();
  if (!deps.blob || !deps.desk.deskKey) return unauthorized();
  const phones = new PhoneKeys(deps.blob, await deps.pepper());
  const now = deps.desk.now;
  let check: Awaited<ReturnType<PhoneKeys["use"]>>;
  try {
    check = await phones.use(key, now);
  } catch {
    return json({ error: "unavailable" }, 503);
  }
  if (!check.ok && check.why === "slow") return json({ say: "Easy, monkey. That's your lot for this hour." }, 429, { "Retry-After": String(check.wait ?? 60) });
  if (!check.ok) return unauthorized();

  if (Number(request.headers.get("content-length") ?? 0) > BODY_MAX) return json({ say: "That's too long for me. Keep it short." }, 413);
  const raw = await request.text().catch(() => "");
  if (raw.length > BODY_MAX) return json({ say: "That's too long for me. Keep it short." }, 413);
  type Body = { text?: unknown; voice?: unknown };
  let body: Body | null;
  try {
    const got: unknown = JSON.parse(raw);
    body = got && typeof got === "object" && !Array.isArray(got) ? (got as Body) : null;
  } catch {
    body = null;
  }
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return json({ say: "I didn't catch anything. Try again." }, 400);
  if (text.length > TEXT_MAX) return json({ say: "That's too long for me. Keep it under a few sentences." }, 400);

  // The phone's last few turns (ten quiet minutes at most), so a second press follows on from the first.
  const convo = new PhoneConvo(deps.blob);
  const before = await convo.read(check.phone.id, now).catch(() => null);
  const sorted = classify(text, before?.last ?? null);
  let say: string;
  // A finished action the person isn't waiting to hear about (#652): shown as a notification, never read out.
  let quiet = false;
  try {
    if (sorted.kind === "shopping") {
      // "Not as a task" right after a to-do (#641): that to-do moves onto the list.
      let items = sorted.items;
      if (sorted.fromLastTodo) {
        const moved = (await deps.todos(deps.blob).takeBackLast?.(now)) ?? null;
        items = moved ? itemsOf(moved.replace(/^(?:add|buy|get|pick up|grab)\s+/i, "")).filter((i) => i.length <= 60).slice(0, 12) : [];
      }
      if (sorted.fromLastTodo && !items.length) say = "Tell me what to put on the list, and I'll add it.";
      else {
        // Things to buy (#735) when the words said so; the Kitchen list otherwise.
        const { added, already } = await listOf(deps.blob, sorted.list ?? "kitchen").add(items, now);
        say = sayAdded(added, already, sorted.list);
        quiet = added.length > 0 || already.length > 0;
      }
    } else if (sorted.kind === "remove") {
      // Off the Kitchen list (#657): quiet when everything asked for went; spoken when one is missing or could be two.
      const out = await listOf(deps.blob, sorted.list ?? "kitchen").removeByName(sorted.items, now);
      say = sayRemoved(out, sorted.list);
      quiet = out.removed.length > 0 && !out.missing.length && !out.ambiguous.length;
    } else if (sorted.kind === "workout") {
      // The Gym's plan (#660): a session logged is a finished action, so quiet; a day not in the plan is said aloud.
      const got = await logGymSession(deps.blob, sorted.session ?? null, "phone", now);
      if (got.ok) {
        say = sayGymLogged(got);
        quiet = true;
      } else say = `There's no day ${(sorted.session ?? "").toUpperCase()} in the Gym's plan.`;
    } else if (sorted.kind === "todo") {
      const todo = await deps.todos(deps.blob).addTodo(sorted.text, now);
      say = sayTodo(todo.text, todo.due, now);
      quiet = true;
    } else {
      // Everything else, the home devices and the thermostat included, is Skippy's one brain (#926, phoneAnswer): the
      // rules tier runs a device through its rails on these words as the phone always has (the Council keeps them),
      // then the fast tier and deeper, with every room's tools. A turn that looks private is left out of what Skippy is
      // shown again, so it can't hold up the next ask.
      const history = (before?.turns ?? []).filter((t) => chatHeld(t.text).length === 0);
      const turn = await deps.skippy(sorted.kind === "skippy" ? sorted.text || text : text, check.phone.id, history);
      say = turn.error ? SKIPPY_SAYS[turn.error] : spokenOf(turn.reply, turn.handedOff);
      // A plain finished device action is a notification (#652); a refusal, a warning or an opening (#713) is spoken.
      quiet = !turn.error && turn.quiet === true;
    }
  } catch {
    deps.log(`capture: ${sorted.kind} failed`);
    return json({ say: "Something broke on my end. Try again in a bit." }, 502);
  }
  // Which way it went, never what was said.
  deps.log(`capture: ${sorted.kind}`);
  await convo.add(check.phone.id, text, say, sorted.kind, now).catch(() => undefined);
  // One conversation across his devices (api/_skippy/thread.ts): what the rules settled here is part of it too, and is
  // kept with the chats, so "cancel that" on the Desk a minute later knows what was just added. Skippy's own turns
  // keep themselves (api/skippy.ts skippyTurn).
  if (sorted.kind !== "skippy" && sorted.kind !== "device") {
    const { BlobThread } = await import("../_skippy/thread.js");
    const { BlobChatLog } = await import("../_skippy/chatlog.js");
    await new BlobThread(deps.blob).add(text, say, "phone", now).catch(() => undefined);
    await new BlobChatLog(deps.blob).add([{ at: new Date(now).toISOString(), via: "phone", q: text, a: say }], now).catch(() => 0);
  }
  // A quiet ack makes no ElevenLabs call and carries no audio link; the shortcut shows `say` as a notification.
  if (quiet) return json({ say, quiet: true });
  if (body?.voice !== true || !deps.voice) return json({ say, quiet: false });
  const token = await speakForPhone(say, { ...deps.voice, blob: deps.blob }, now).catch(() => null);
  if (!token) return json({ say, quiet: false });
  const url = new URL(request.url);
  return json({ say, quiet: false, audio: `${url.origin}/api/capture?a=${encodeURIComponent(token)}` });
}

/** GET /api/capture?a=…: the answer's audio, once. */
export async function captureAudio(request: Request, deps: HavenDeps): Promise<Response> {
  const id = audioIdOf(new URL(request.url).searchParams.get("a"), deps.desk.deskKey, deps.desk.now);
  if (!id || !deps.blob) return json({ error: "not-found" }, 404);
  const bytes = await takeAudio(deps.blob, id).catch(() => null);
  if (!bytes) return json({ error: "not-found" }, 404);
  return new Response(bytes as Uint8Array<ArrayBuffer>, { status: 200, headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store", "Content-Length": String(bytes.length) } });
}

/** GET /api/haven. */
export async function havenGet(request: Request, deps: HavenDeps): Promise<Response> {
  const view = new URL(request.url).searchParams.get("view");
  const now = deps.desk.now;
  if (view === "status") {
    if (!deps.blob) return json({ kitchen: { open: 0, done: 0 }, todos: 0, gym: null, meals: null, lists: [], ready: false });
    const [kitchen, todos, gym, meals, lists] = await Promise.all([
      new KitchenList(deps.blob).counts(now).catch(() => ({ open: 0, done: 0 })),
      deps.todos(deps.blob).openCount(now).catch(() => 0),
      // The Gym (#660): sessions a week and done this week, never an exercise.
      gymCounts(deps.blob, now).catch(() => null),
      // The meal planner (#678): nights planned, cooking and HelloFresh, never a meal or a taste.
      mealCountsOf(deps.blob).catch(() => null),
      // Every list's counts (#735): its name and how many, never an item.
      listCounts(deps.blob, now).catch(() => []),
    ]);
    return json({ kitchen, todos, gym, meals, lists, ready: true });
  }
  if (view !== "list" && view !== "lists" && view !== "phones" && view !== "gym" && view !== "plants" && view !== "tale" && view !== "plant-day") return json({ error: "bad-request" }, 400);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  if (!deps.blob) return withCookie(json({ error: "not-set-up" }, 503), signed);
  if (view === "list") return withCookie(json({ items: await new KitchenList(deps.blob).items(now) }), signed);
  if (view === "lists") return withCookie(json({ lists: await allLists(deps.blob, now) }), signed);
  if (view === "gym") return withCookie(json(await gymView(deps.blob, now)), signed);
  if (view === "tale") {
    const res = await taleAudio(deps.blob, new URL(request.url).searchParams.get("id"), request.headers.get("range"));
    return withCookie(res ?? json({ error: "not-found" }, 404), signed);
  }
  if (view === "plants") {
    // A reminder ticked off on Today counts here first (#1352); a slow or failing Today never hides the plants.
    await syncPlants(deps.blob, now).catch(() => deps.log("haven: the plants' reminders didn't sync"));
    const [plants, film] = await Promise.all([plantView(deps.blob), filmOf(deps.blob).catch(() => [])]);
    return withCookie(json({ ...plants, film }), signed);
  }
  if (view === "plant-day") return withCookie((await filmFrame(camPictures(), new URL(request.url).searchParams.get("day"))) ?? json({ error: "not-found" }, 404), signed);
  const phones = new PhoneKeys(deps.blob, await deps.pepper());
  const [list, greet] = await Promise.all([phones.list(), greetState(deps.blob).catch(() => ({ made: null, clips: 0 }))]);
  return withCookie(json({ phones: list, greetings: greet, voice: Boolean(deps.voice?.eleven) }), signed);
}

/** POST /api/haven. */
export async function havenPost(request: Request, deps: HavenDeps): Promise<Response> {
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  if (Number(request.headers.get("content-length") ?? 0) > POST_MAX) return json({ error: "too-big" }, 413);
  const signed = await requireSession(request, deps.desk);
  if (!signed.ok) return signed.response;
  const reply = (body: unknown, status = 200) => withCookie(json(body, status), signed);
  if (!deps.blob) return reply({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  if (raw.length > POST_MAX) return reply({ error: "too-big" }, 413);
  let body: Record<string, unknown> = {};
  try {
    const got: unknown = JSON.parse(raw);
    if (got && typeof got === "object" && !Array.isArray(got)) body = got as Record<string, unknown>;
  } catch {
    return reply({ error: "bad-request" }, 400);
  }
  const now = deps.desk.now;
  if (body.action === "list-new") {
    // New list (#1091): an empty list with his name for it. The name is his own words, so the log has none.
    const made = await makeList(deps.blob, body.name);
    if (!made.ok) return reply({ error: made.error }, made.error === "bad-name" ? 400 : 409);
    deps.log("haven: a new list was made");
    return reply({ ok: true, list: { id: made.list.id, name: made.list.name, custom: true, items: [] } });
  }
  if (body.action === "list-delete") {
    // Delete list (#1091): only a list he made, after the Desk's "Are you sure".
    const ok = await deleteList(deps.blob, body.list);
    if (ok) deps.log("haven: a list was deleted");
    return ok ? reply({ ok: true }) : reply({ error: "not-found" }, 404);
  }
  const LIST_ACTIONS = new Set(["tick", "list-add", "clear-done", "clear-list", "undo-clear", "remove", "undo-remove"]);
  if (typeof body.action === "string" && LIST_ACTIONS.has(body.action)) {
    // Which list (#735): the Kitchen list when none is named, as it always was; a list he made by its id (#1091).
    const def = body.list === undefined ? null : await findList(deps.blob, body.list);
    if (body.list !== undefined && !def) return reply({ error: "bad-request" }, 400);
    const list = def ? listAt(deps.blob, def) : listOf(deps.blob, "kitchen");
    if (body.action === "tick") {
      if (typeof body.done !== "boolean") return reply({ error: "bad-request" }, 400);
      const ok = await list.tick(body.id, body.done, now);
      // What the week's shopping put there is in the house once it's ticked (#1357). The tick stands if that fails.
      if (ok?.source === "meals" && (!def || def.id === "kitchen")) await boughtForWeek(deps.blob, ok.name, body.done).catch(() => undefined);
      return ok ? reply({ ok: true }) : reply({ error: "not-found" }, 404);
    }
    if (body.action === "list-add") {
      // The Desk's quick add: one line, split on commas ("a phone charger, batteries").
      const names = typeof body.text === "string" ? body.text.split(/\s*[,;\n]\s*/).filter(Boolean).slice(0, 12) : [];
      if (!names.length) return reply({ error: "bad-request" }, 400);
      const got = await list.add(names, now, "desk");
      return reply({ ok: true, ...got, items: await list.items(now) });
    }
    if (body.action === "clear-done") return reply({ ok: true, cleared: await list.clearDone(now) });
    if (body.action === "clear-list") {
      // Clear list (#1091), after the Desk's "Are you sure": every item hidden at once; `at` brings them back (Undo).
      const cleared = await list.clearAll(now);
      return reply({ ok: true, cleared, at: new Date(now).toISOString() });
    }
    if (body.action === "undo-clear") return reply({ ok: true, back: await list.restoreCleared(body.at, now) });
    const ok = body.action === "remove" ? await list.remove(body.id, now) : await list.restore(body.id, now);
    return ok ? reply({ ok: true }) : reply({ error: "not-found" }, 404);
  }
  if (body.action === "gym-log") {
    const got = await logGymSession(deps.blob, typeof body.session === "string" ? body.session : null, "desk", now);
    return got.ok ? reply({ ok: true, entry: got.entry, view: await gymView(deps.blob, now) }) : reply({ error: got.error }, 404);
  }
  if (body.action === "gym-unlog") {
    const ok = await unlogGymSession(deps.blob, body.id, now);
    return ok ? reply({ ok: true, view: await gymView(deps.blob, now) }) : reply({ error: "not-found" }, 404);
  }
  if (body.action === "gym-edit") {
    const edit = readGymEdit(body.edit);
    if (!edit) return reply({ error: "bad-request" }, 400);
    const got = await editGymPlan(deps.blob, edit, now);
    if (!got.ok) return reply({ error: got.error }, got.error === "not-found" ? 404 : 400);
    // Counts only in the log: never an exercise.
    deps.log(`haven: the gym plan was changed (${edit.op}, ${got.plan.sessions.length} sessions)`);
    return reply({ ok: true, view: await gymView(deps.blob, now) });
  }
  if (typeof body.action === "string" && body.action.startsWith("plant-")) {
    const got =
      body.action === "plant-fill" ? await fillPlants(deps.blob, body.plants, "desk", now, body.day)
      : body.action === "plant-repot" ? await repotPlant(deps.blob, body.plant, now, body.day)
      : body.action === "plant-wait" ? await waitPlants(deps.blob, body.plants, now)
      : body.action === "plant-undo" ? await undoPlants(deps.blob, body.id)
      : body.action === "plant-every" ? await setPlantEvery(deps.blob, body.plant, body.every)
      : ({ ok: false, error: "bad-request" } as const);
    if (!got.ok) return reply({ error: got.error }, got.error === "not-found" ? 404 : 400);
    await syncPlants(deps.blob, now, { reopen: body.action === "plant-undo" }).catch(() => deps.log("haven: the plants' reminders didn't sync"));
    return reply({ ok: true, id: got.id, ...(await plantView(deps.blob)) });
  }
  const phones = new PhoneKeys(deps.blob, await deps.pepper());
  if (body.action === "add-phone") {
    const made = await phones.add(body.label, now);
    if (!made) return reply({ error: "too-many" }, 409);
    // The phone's label and id only: the key is in this answer and nowhere else, ever.
    deps.log(`haven: phone ${made.phone.id} added`);
    return reply({ phone: made.phone, key: made.key });
  }
  if (body.action === "revoke-phone") {
    const ok = await phones.revoke(body.id, now);
    if (ok) {
      deps.log("haven: a phone was revoked");
      await new PhoneConvo(deps.blob).forget(String(body.id)).catch(() => undefined);
    }
    return ok ? reply({ ok: true }) : reply({ error: "not-found" }, 404);
  }
  if (body.action === "make-greetings") {
    if (!deps.voice) return reply({ error: "no-voice" }, 503);
    const made = await makeGreetings({ ...deps.voice, blob: deps.blob }, now).catch(() => ({ error: "eleven" as const }));
    return "error" in made ? reply(made, made.error === "over-budget" ? 429 : 503) : reply(made);
  }
  return reply({ error: "bad-request" }, 400);
}

/** PUT /api/haven: the feed key alone, the plants' first dates (fills or pots) or their stories (#1352). Counts back, never a date. */
export async function havenPut(request: Request, deps: HavenDeps, env: Env = process.env): Promise<Response> {
  if (roomKeyOf(request, env) !== "feed") return unauthorized();
  if (new URL(request.url).search !== "") return json({ error: "bad-request" }, 400);
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "bad-request" }, 415);
  if (!deps.blob) return json({ error: "not-set-up" }, 503);
  const raw = await request.text().catch(() => "");
  if (raw.length > (raw.startsWith('{"tale":') ? MIX_MAX : STORY_MAX)) return json({ error: "too-big" }, 413);
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "bad-request" }, 400);
  }
  if (!body || typeof body !== "object" || Object.keys(body).length !== 1) return json({ error: "bad-request" }, 400);
  if ("absent" in body) {
    const kept = await setAbsent(deps.blob, (body as { absent: unknown }).absent);
    return kept === null ? json({ error: "bad-request" }, 400) : json({ ok: true, absent: kept });
  }
  if ("journeys" in body) {
    const kept = await setJourneys(deps.blob, (body as { journeys: unknown }).journeys);
    return kept === null ? json({ error: "bad-request" }, 400) : json({ ok: true, journeys: kept });
  }
  if ("tale" in body) {
    const got = await setTale(deps.blob, (body as { tale: unknown }).tale, deps.desk.now);
    return got.ok ? json(got) : json({ error: got.error }, got.error === "not-found" ? 404 : 400);
  }
  if ("plantCut" in body) return (await setCut(deps.blob, (body as { plantCut: unknown }).plantCut)) ? json({ ok: true }) : json({ error: "bad-request" }, 400);
  const { plants, potted } = body as { plants?: unknown; potted?: unknown };
  const got = await (plants === undefined ? seedPlants(deps.blob, potted, deps.desk.now, "pot") : seedPlants(deps.blob, plants, deps.desk.now));
  if (!got) return json({ error: "bad-request" }, 400);
  await syncPlants(deps.blob, deps.desk.now).catch(() => deps.log("haven: the plants' reminders didn't sync"));
  deps.log(`haven: first plant dates were loaded with the feed key (${got.added} added, ${got.kept} kept)`);
  return json({ ok: true, ...got });
}

/** GET /api/hey-skippy: a greeting clip. */
export async function greeting(_request: Request, deps: HavenDeps): Promise<Response> {
  if (!deps.blob) return json({ error: "not-found" }, 404);
  const bytes = await greetClip(deps.blob, deps.random()).catch(() => null);
  if (!bytes) return json({ error: "not-found" }, 404);
  return new Response(bytes as Uint8Array<ArrayBuffer>, { status: 200, headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store", "Content-Length": String(bytes.length) } });
}

/** The five-minute beat (azure/src/index.ts, haven_tasks): the plants' reminders kept in step with Today (#1352). */
export async function runPlantsTick(env: Env = process.env): Promise<"ok" | "off"> {
  const blob = pickBlob(env);
  if (!blob) return "off";
  const now = Date.now();
  // The sun first (plantLight.ts), so the dates it moves are the ones Today hears; without it they count on the season's average.
  await refreshSun(blob, { fetch: (u, i) => fetch(u, i), zip: async () => (await readKroger(blob)).zip, now }).catch(() => "failed");
  await syncPlants(blob, now);
  return "ok";
}

/* ── The handlers Azure registers ── */

export const captureRoute = {
  POST: (request: Request) => capture(request, liveDeps()),
  GET: (request: Request) => captureAudio(request, liveDeps()),
};
export const havenRoute = {
  GET: (request: Request) => havenGet(request, liveDeps()),
  POST: (request: Request) => havenPost(request, liveDeps()),
  PUT: (request: Request) => havenPut(request, liveDeps()),
};
export const greetRoute = { GET: (request: Request) => greeting(request, liveDeps()) };
