import { describe, expect, it } from "vitest";
import type { BlobBackend } from "../_blob.ts";
import { MemoryTodoStore } from "../_today/store.ts";
import { decodeImage, encodeJpeg } from "./photoImage.ts";
import { CAM_PATH, camTick, cameraKey, filmFrame, filmOf, framePath, readCut, readFilm, setCut, toRaise, type CamDeps, type FilmDay } from "./plantCam.ts";

/** The plants' camera (#1352): one picture a day, a nudge only for a change that lasts. No real camera, picture or key. */

const DAY = 86_400_000;
/** 2 PM Mountain. */
const NOW = Date.parse("2027-03-02T21:00:00Z");
const KEY = "ECOWITTAPPKEY0123 0123456789abcdef-api AA:BB:CC:DD:EE:FF";
const picture = (w = 40, h = 30) => encodeJpeg({ width: w, height: h, data: new Uint8Array(w * h * 4).fill(180) }, 80);

function memory(): BlobBackend & { files: Map<string, Uint8Array | string> } {
  const files = new Map<string, Uint8Array | string>();
  return {
    files,
    get: async (p: string) => (files.has(p) ? { stream: new Response(files.get(p) as BodyInit).body!, contentType: "" } : null),
    etag: async (p: string) => (files.has(p) ? "1" : null),
    put: async (p: string, body: string | Uint8Array) => void files.set(p, body),
  } as unknown as BlobBackend & { files: Map<string, Uint8Array | string> };
}

function setup() {
  const blob = memory(), pictures = memory(), todos = new MemoryTodoStore(), asked: string[] = [];
  let sign = "fine", photo: Record<string, unknown> = { url: "https://oss.ecowitt.net/images/a.jpg" };
  const seen = (s: string) => ({ sign: s, note: s === "fine" ? "" : "leaves <b>hang</b>" });
  const deps = (now: number): CamDeps => ({
    blob, pictures, todos, now, camera: cameraKey({ ECOWITT_CAMERA: KEY }), openaiKey: "k",
    fetch: async (u) => {
      asked.push(u);
      return u.startsWith("https://api.ecowitt.net/") ? Response.json({ code: 0, data: { camera: { photo: { time: String(now / 1000 - 200), ...photo } } } }) : new Response(picture() as BodyInit);
    },
    lookFetch: async () => (asked.push("look"), Response.json({ choices: [{ message: { content: JSON.stringify({ pothos: seen(sign), philodendron: seen("fine"), fig: seen("hidden") }) } }] })),
  });
  return { blob, pictures, todos, asked, deps, saw: (s: string) => (sign = s), offer: (p: Record<string, unknown>) => (photo = p) };
}

describe("the plants' camera", () => {
  it("does nothing without a whole key", async () => {
    for (const v of [undefined, "", "app api", "@Microsoft.KeyVault(VaultName=v;SecretName=s)"]) expect(cameraKey({ ECOWITT_CAMERA: v })).toBeNull();
    expect(cameraKey({ ECOWITT_CAMERA: KEY })?.mac).toBe("AA:BB:CC:DD:EE:FF");
    const s = setup();
    expect(await camTick({ ...s.deps(NOW), camera: null })).toBe("off");
    expect(s.asked).toEqual([]);
  });

  it("keeps one picture a day, in the afternoon, cut to the plants", async () => {
    const s = setup();
    expect(await setCut(s.blob, { x: 0.25, y: 0, w: 0.5, h: 1 })).toBe(true);
    expect(await camTick(s.deps(NOW - 4 * 3_600_000))).toBe("kept");
    expect(await camTick(s.deps(NOW))).toBe("taken");
    expect(await camTick(s.deps(NOW + 2 * 3_600_000))).toBe("kept");
    // The first has nothing to be held against, so no model is asked.
    expect(s.asked).toHaveLength(2);
    const kept = decodeImage(s.pictures.files.get(framePath("2027-03-02")) as Uint8Array);
    expect([kept.width, kept.height]).toEqual([20, 30]);
    expect((await filmFrame(s.pictures, "2027-03-02"))!.headers.get("cache-control")).toContain("private");
    for (const day of [null, "../closet/raw/a", "2027-03-03"]) expect(await filmFrame(s.pictures, day)).toBeNull();
  });

  it("nudges once, only when the same trouble shows two days running", async () => {
    const s = setup();
    const days: string[] = [];
    for (const [i, sign] of ["fine", "droop", "fine", "droop", "droop", "droop"].entries()) {
      s.saw(sign);
      days.push(await camTick(s.deps(NOW + i * DAY)));
    }
    expect(days).toEqual(["taken", "taken", "taken", "taken", "raised", "taken"]);
    const { todos } = await s.todos.load(NOW + 5 * DAY);
    expect(todos.map((t) => t.text)).toEqual(["Have a look at Lady Pothos: it looks droopy. Two days running on the camera."]);
    expect((await filmOf(s.blob)).at(-1)!.seen).toEqual({ pothos: { sign: "droop", note: "leaves b hang /b" } });
  });

  it("takes no stale picture and none from anywhere else, and waits an hour before asking again", async () => {
    for (const photo of [{ url: "https://evil.test/a.jpg" }, { url: "http://oss.ecowitt.net/a.jpg" }, { url: "https://oss.ecowitt.net/a.jpg", time: String(NOW / 1000 - 9 * 3_600) }, { url: 5 }]) {
      const s = setup();
      s.offer(photo);
      expect(await camTick(s.deps(NOW))).toBe("none");
      expect(await camTick(s.deps(NOW + 300_000))).toBe("kept");
      expect(s.asked).toHaveLength(1);
      expect(s.pictures.files.size).toBe(0);
    }
  });

  it("reads only what fits from a file or a model", () => {
    for (const cut of [null, { x: 0.8, y: 0, w: 0.5, h: 1 }, { x: 0, y: 0, w: 0, h: 1 }, { x: -1, y: 0, w: 1, h: 1 }]) expect(readCut(cut)).toBeNull();
    expect(readFilm({ days: [{ day: "2027-03-02", seen: { fig: { sign: "dead", note: "" }, cactus: { sign: "droop" }, pothos: { sign: "yellow", note: 5 } } }, { day: "x" }, null] })).toEqual([{ day: "2027-03-02", seen: { pothos: { sign: "yellow", note: "" } } }]);
    const day = (n: number, raised?: FilmDay["raised"]): FilmDay => ({ day: `2027-03-0${n}`, seen: { fig: { sign: "brown", note: "" } }, ...(raised && { raised }) });
    expect(toRaise([day(1), day(2)])).toHaveLength(1);
    expect(toRaise([day(1, ["fig"]), day(2), day(3)])).toEqual([]);
    expect(CAM_PATH).toBe("haven/plant-cam.json");
  });
});
