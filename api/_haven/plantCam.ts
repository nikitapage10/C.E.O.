/**
 * The plants' camera (#1352; Nikita, 2026-12-23: "maybe add a camera in there… something simple"): one still a day of
 * the cabinet, looked at by itself, with a to-do only when a plant really changed, and the days kept as a growth film.
 *
 * The camera is an Ecowitt WittCam HP10: stills only, no video and no computer at home. It sends its pictures to its
 * maker's cloud, and the newest one's address comes from Ecowitt's own API (doc.ecowitt.net, "Getting Device Real-Time
 * Data", call_back=camera). Nothing runs until its key is set (ECOWITT_CAMERA: "<application key> <API key> <MAC>").
 *
 *   haven-meals: plants/<day>.jpg   that day's picture, cut to the plants and shrunk. Private, passkey session only.
 *   haven/plant-cam.json            the days, what was seen on each, and the cut
 *
 * A model compares the day's picture with one about a week older: a nudge needs the same trouble on two days running,
 * so one bad picture or a shadow says nothing. It never says a plant needs water: a picture can't see that.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, pickBlobIn, type BlobBackend } from "../_blob.js";
import { BlobTodoStore, type TodoStore } from "../_today/store.js";
import { wall } from "../_today/parse.js";
import { meteredFetch } from "../_usage/meter.js";
import { readJson, updateJson } from "./json.js";
import { decodeImage, encodeJpeg, shrink, type Rgba } from "./photoImage.js";
import { PLANTS, dayKey, dayNumber, inGroup, type PlantId } from "./plantShape.js";
import { CAM_SIGNS, SIGN_WORDS, readFilm, type CamSign, type Film, type FilmDay } from "./plantFilm.js";

export * from "./plantFilm.js";

type Env = Record<string, string | undefined>;
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export const CAM_PATH = "haven/plant-cam.json";
export const framePath = (day: string) => `plants/${day}.jpg`;
export const ECOWITT_URL = "https://api.ecowitt.net/api/v3/device/real_time";
const CHAT_URL = "https://api.openai.com/v1/chat/completions";
/** The model that tags the closet's photos (closet.ts): well under a cent for the two pictures of a day. */
export const LOOK_MODEL = "gpt-4.1-mini";
/** Taken in the early afternoon, when the cabinet's light is on and the room is bright. */
const SHOT_HOUR = 13;
const RETRY_MS = 3_600_000;
const FRAME_WIDTH = 1_280;
const PICTURE_MAX = 8 * 1024 * 1024;
/** A picture older than this isn't today's. */
const FRESH_S = 3 * 3_600;
/** The older picture it is held against. */
const BACK_DAYS = 7;
/** The same trouble isn't raised again for this long. */
const QUIET_DAYS = 14;
/** Two years of days. */
const KEEP_DAYS = 730;
const WATCHED = inGroup("cabinet");

/** The part of the picture that is plants, in fractions of it, so nothing else in the room is kept. */
export interface Cut { x: number; y: number; w: number; h: number }
interface CamFile { days: FilmDay[]; tried: number; cut: Cut | null }

export function readCut(v: unknown): Cut | null {
  const c = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const [x, y, w, h] = [c.x, c.y, c.w, c.h].map((n) => (typeof n === "number" && n >= 0 && n <= 1 ? n : NaN)) as [number, number, number, number];
  return w >= 0.1 && h >= 0.1 && x + w <= 1.0001 && y + h <= 1.0001 ? { x, y, w, h } : null;
}

const fileOf = (v: unknown): CamFile => {
  const f = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { days: readFilm(f), tried: typeof f.tried === "number" ? f.tried : 0, cut: readCut(f.cut) };
};
const load = async (blob: BlobBackend) => fileOf(await readJson<unknown>(blob, CAM_PATH, {}));
const change = (blob: BlobBackend, fn: (f: CamFile) => CamFile) => updateJson<unknown, null>(blob, CAM_PATH, {}, (cur) => ({ next: fn(fileOf(cur)), result: null }));

/** The film's days for the page; the pictures are asked for one at a time. */
export const filmOf = async (blob: BlobBackend): Promise<Film> => (await load(blob)).days;

/** Where the plants are in the picture, set once with the feed key after the camera is up. */
export async function setCut(blob: BlobBackend, v: unknown): Promise<boolean> {
  const cut = readCut(v);
  if (cut) await change(blob, (f) => ({ ...f, cut }));
  return cut !== null;
}

export function cutOut(img: Rgba, cut: Cut): Rgba {
  const x0 = Math.floor(cut.x * img.width), y0 = Math.floor(cut.y * img.height);
  const w = Math.max(1, Math.min(img.width - x0, Math.round(cut.w * img.width))), h = Math.max(1, Math.min(img.height - y0, Math.round(cut.h * img.height)));
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) data.set(img.data.subarray(((y0 + y) * img.width + x0) * 4, ((y0 + y) * img.width + x0 + w) * 4), y * w * 4);
  return { width: w, height: h, data };
}

/** The camera's key: an application key, an API key and the camera's MAC, with spaces between. Null when it isn't set. */
export function cameraKey(env: Env): { app: string; api: string; mac: string } | null {
  const m = /^([A-Za-z0-9-]{16,64}) ([A-Za-z0-9-]{16,64}) ((?:[0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2})$/.exec(env.ECOWITT_CAMERA?.trim() ?? "");
  return m && { app: m[1]!, api: m[2]!, mac: m[3]! };
}

/** The camera's newest picture, if it is a fresh one from Ecowitt itself. */
async function newestPicture(key: NonNullable<ReturnType<typeof cameraKey>>, f: Fetch, now: number): Promise<Uint8Array | null> {
  const q = new URLSearchParams({ application_key: key.app, api_key: key.api, mac: key.mac, call_back: "camera" });
  const res = await f(`${ECOWITT_URL}?${q}`, { signal: AbortSignal.timeout(15_000) });
  const photo = res.ok ? ((await res.json()) as { data?: { camera?: { photo?: { time?: unknown; url?: unknown } } } }).data?.camera?.photo : undefined;
  if (typeof photo?.url !== "string" || !URL.canParse(photo.url) || now / 1000 - Number(photo.time) > FRESH_S) return null;
  const url = new URL(photo.url);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".ecowitt.net")) return null;
  const pic = await f(url.href, { redirect: "error", signal: AbortSignal.timeout(20_000) });
  if (!pic.ok || Number(pic.headers.get("content-length") ?? 0) > PICTURE_MAX) return null;
  const bytes = new Uint8Array(await pic.arrayBuffer());
  return bytes.length <= PICTURE_MAX ? bytes : null;
}

const LOOK_SYSTEM = `You watch over three potted houseplants on a lit cabinet from one fixed camera. You get two pictures: the first is about a week old, the second is today's. For each plant say what is wrong with it today that was NOT there in the first picture.
The plants: pothos (marble pothos, top left, trailing), philodendron (top right, trailing), fig (fiddle leaf fig, big leaves, bottom).
sign: fine (the default; use it whenever you are not sure), droop (leaves or stems clearly hang lower or look limp), yellow (leaves have turned yellow), brown (new brown or black patches or edges), fallen (leaves have dropped off), hidden (the plant can't be seen).
Light, shadow, colour cast, a moved pot, a cat, new growth or a trimmed vine are all fine. White or cream marbling on the pothos is its normal pattern. note: when the sign isn't fine or hidden, at most 12 plain words on what changed and where; otherwise "".`;
const LOOK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [...WATCHED],
  properties: Object.fromEntries(WATCHED.map((id) => [id, { type: "object", additionalProperties: false, required: ["sign", "note"], properties: { sign: { type: "string", enum: ["fine", "hidden", ...CAM_SIGNS] }, note: { type: "string" } } }])),
};

/** What changed on each plant between two pictures; null when the model didn't answer. */
export async function lookAt(before: Uint8Array, today: Uint8Array, key: string, f: Fetch): Promise<FilmDay["seen"] | null> {
  const picture = (b: Uint8Array) => ({ type: "image_url", image_url: { url: `data:image/jpeg;base64,${Buffer.from(b).toString("base64")}`, detail: "high" } });
  const res = await f(CHAT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(60_000),
    body: JSON.stringify({
      model: LOOK_MODEL,
      max_tokens: 300,
      temperature: 0,
      response_format: { type: "json_schema", json_schema: { name: "plants", strict: true, schema: LOOK_SCHEMA } },
      messages: [{ role: "system", content: LOOK_SYSTEM }, { role: "user", content: [picture(before), picture(today)] }],
    }),
  }).catch(() => null);
  const text = res?.ok ? ((await res.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null)?.choices?.[0]?.message?.content : null;
  try {
    // Read as a stored day is, so nothing but known plants, known signs and short plain notes gets through.
    return typeof text === "string" ? (readFilm({ days: [{ day: "2000-01-01", seen: JSON.parse(text) as unknown }] })[0]?.seen ?? null) : null;
  } catch {
    return null;
  }
}

/** The plants to raise today: the same trouble as on the day before in the film, and not raised lately. */
export function toRaise(days: readonly FilmDay[]): { plant: PlantId; sign: CamSign; note: string }[] {
  const today = days.at(-1), before = days.at(-2);
  if (!today || !before) return [];
  const at = dayNumber(Date.parse(`${today.day}T18:00:00Z`));
  const lately = days.filter((d) => d !== today && at - dayNumber(Date.parse(`${d.day}T18:00:00Z`)) <= QUIET_DAYS);
  return WATCHED.flatMap((plant) => {
    const got = today.seen[plant];
    return got && before.seen[plant]?.sign === got.sign && !lately.some((d) => d.raised?.includes(plant)) ? [{ plant, ...got }] : [];
  });
}

export interface CamDeps {
  blob: BlobBackend;
  pictures: BlobBackend;
  camera: ReturnType<typeof cameraKey>;
  openaiKey: string;
  fetch: Fetch;
  lookFetch: Fetch;
  todos: TodoStore;
  now: number;
}

/** One turn of the five-minute beat: the day's picture once it's afternoon, looked at, and a to-do only when one is due. */
export async function camTick(d: CamDeps): Promise<"off" | "kept" | "none" | "taken" | "raised"> {
  if (!d.camera) return "off";
  const today = dayKey(d.now), had = await load(d.blob);
  if (wall(d.now).h < SHOT_HOUR || had.days.at(-1)?.day === today || d.now - had.tried < RETRY_MS) return "kept";
  await change(d.blob, (f) => ({ ...f, tried: d.now }));
  const bytes = await newestPicture(d.camera, d.fetch, d.now);
  if (!bytes) return "none";
  const whole = decodeImage(bytes), plants = had.cut ? cutOut(whole, had.cut) : whole;
  const jpeg = encodeJpeg(plants.width > FRAME_WIDTH ? shrink(plants, FRAME_WIDTH) : plants, 82);
  await d.pictures.put(framePath(today), jpeg, { contentType: "image/jpeg", addRandomSuffix: false, allowOverwrite: true });

  // About a week older when there is one, else the oldest there is.
  const then = had.days.filter((x) => dayNumber(d.now) - dayNumber(Date.parse(`${x.day}T18:00:00Z`)) >= BACK_DAYS).at(-1) ?? had.days[0];
  const old = then ? await d.pictures.get(framePath(then.day)) : null;
  const seen = old && d.openaiKey ? await lookAt(new Uint8Array(await new Response(old.stream).arrayBuffer()), jpeg, d.openaiKey, d.lookFetch) : null;
  const entry: FilmDay = { day: today, seen: seen ?? {} }, raise = toRaise([...had.days, entry]);
  if (raise.length) entry.raised = raise.map((r) => r.plant);
  await change(d.blob, (f) => ({ ...f, days: [...f.days.filter((x) => x.day !== today), entry].slice(-KEEP_DAYS) }));
  if (!raise.length) return "taken";

  const at = new Date(d.now).toISOString(), id = `plants-look-${today}`;
  const text = `Have a look at ${raise.map((r) => `${PLANTS[r.plant].name}: ${SIGN_WORDS[r.sign]}`).join("; ")}. Two days running on the camera.`;
  await d.todos.change(d.now, (s) => ({ state: s.todos.some((t) => t.id === id) ? null : { ...s, todos: [...s.todos, { id, text, at, updated: at, due: at, until: at, from: "haven:plants:look" }] }, out: undefined }));
  return "raised";
}

/** One day's picture, for the page. */
export async function filmFrame(pictures: BlobBackend | null, day: string | null): Promise<Response | null> {
  const got = pictures && day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? await pictures.get(framePath(day)) : null;
  return got && new Response(got.stream, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}

export const camPictures = (env: Env = process.env) => pickBlobIn(env.HAVEN_MEALS_CONTAINER?.trim() || "haven-meals", env);

export async function runCamTick(env: Env = process.env): Promise<Awaited<ReturnType<typeof camTick>>> {
  const blob = pickBlob(env), pictures = camPictures(env);
  if (!blob || !pictures) return "off";
  return camTick({ blob, pictures, camera: cameraKey(env), openaiKey: env.OPENAI_STUDIO_KEY?.trim() ?? "", fetch: (u, i) => fetch(u, i), lookFetch: meteredFetch("haven.plants"), todos: new BlobTodoStore(blob), now: Date.now() });
}
