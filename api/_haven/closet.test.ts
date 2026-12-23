import jpeg from "jpeg-js";
import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { MemoryAuthStore } from "../_desk/store.ts";
import { signedInCookie } from "../_desk/testing.ts";
import { ImageLedger } from "./photoGen.ts";
import { decodePng } from "./photoImage.ts";
import {
  CHAT_URL,
  CLOSET_PATH,
  ClosetStore,
  EDIT_URL,
  cleanPath,
  closetGet,
  closetPost,
  clash,
  encodePng,
  gapsOf,
  packFor,
  readCloset,
  readPatch,
  goesWith,
  shrinkAlpha,
  suggestOutfits,
  tidyCutout,
  warmthFor,
  type ClosetDeps,
  type ClosetItem,
} from "./closet.ts";

/** The Haven's closet (#1348). Every piece here is made up; OpenAI and storage are mocked. */

const DESK = "a test desk key, not a real one";
const ORIGIN = "https://ceo.test";
const NOW = Date.parse("2026-12-23T18:00:00Z");
const TODAY = "2026-12-23";

function memoryBlob(): BlobBackend & { files: Map<string, { bytes: Uint8Array; etag: string; type: string }> } {
  const files = new Map<string, { bytes: Uint8Array; etag: string; type: string }>();
  let n = 0;
  return {
    kind: "azureblob",
    files,
    get: async (path) => {
      const f = files.get(path);
      return f ? { stream: new Response(f.bytes.slice()).body!, etag: f.etag, contentType: f.type } : null;
    },
    etag: async (path) => files.get(path)?.etag ?? null,
    put: async (path, body, opts) => {
      const cur = files.get(path);
      if (opts.ifMatch && cur?.etag !== opts.ifMatch) throw new BlobPreconditionError("changed");
      if (!opts.ifMatch && !opts.allowOverwrite && cur) throw new BlobPreconditionError("exists");
      const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body instanceof Uint8Array ? body : new Uint8Array(body);
      files.set(path, { bytes, etag: `e${++n}`, type: opts.contentType });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
}

let seq = 0;
const item = (p: Partial<ClosetItem>): ClosetItem => ({
  id: `piece${String(++seq).padStart(6, "0")}`,
  name: "Piece",
  category: "top",
  colors: ["grey"],
  warmth: 2,
  formality: 2,
  seasons: [],
  status: "ready",
  clean: true,
  tagged: true,
  worn: [],
  added: "2026-12-01T00:00:00Z",
  updated: "2026-12-01T00:00:00Z",
  ...p,
});

const WARDROBE = [
  item({ name: "White tee", colors: ["white"], warmth: 1 }),
  item({ name: "Navy sweater", colors: ["navy"], warmth: 3 }),
  item({ name: "Red flannel", colors: ["red"], warmth: 3 }),
  item({ name: "Oxford shirt", colors: ["light blue"], warmth: 2, formality: 4 }),
  item({ name: "Jeans", category: "bottom", colors: ["denim"], warmth: 2 }),
  item({ name: "Chinos", category: "bottom", colors: ["khaki"], warmth: 2, formality: 3 }),
  item({ name: "Green pants", category: "bottom", colors: ["green"], warmth: 2 }),
  item({ name: "Puffer", category: "outer", colors: ["black"], warmth: 5 }),
  item({ name: "Denim jacket", category: "outer", colors: ["denim"], warmth: 2 }),
  item({ name: "Sneakers", category: "shoes", colors: ["white"], warmth: 2 }),
  item({ name: "Boots", category: "shoes", colors: ["brown"], warmth: 4, formality: 3 }),
];
const byName = (id: string) => WARDROBE.find((w) => w.id === id)!.name;

describe("the closet's rules", () => {
  it("reads pieces and patches as untrusted data", () => {
    const c = readCloset({ items: [{ id: "abcdef0123456789", name: " <b>Tee</b> ", category: "hat", colors: ["Navy", "navy", 3], warmth: 9, seasons: ["winter", "monsoon"] }, { id: "Bad Id" }] });
    expect(c.items).toHaveLength(1);
    expect(c.items[0]).toMatchObject({ name: "b Tee /b", category: "top", colors: ["navy"], warmth: 5, seasons: ["winter"] });
    expect(readPatch({ name: "" })).toBeNull();
    expect(readPatch({ category: "hat" })).toBeNull();
    expect(readPatch({ warmth: 0, seasons: ["fall"] })).toEqual({ warmth: 1, seasons: ["fall"] });
  });

  it("asks for a coat when it's cold and none when it's hot", () => {
    expect(warmthFor({ high: 30, low: 15, rain: 0 }).outer).toBe(5);
    expect(warmthFor({ high: 88, low: 65, rain: 0 }).outer).toBe(0);
    expect(warmthFor({ high: 88, low: 65, rain: 0 }).bare).toBe(true);
  });

  it("dresses a cold day with the puffer and boots, and varies the tops", () => {
    const outfits = suggestOutfits(WARDROBE, { weather: { high: 30, low: 12, rain: 70, snow: true }, occasion: "casual", today: TODAY });
    expect(outfits.length).toBe(3);
    for (const o of outfits) {
      const names = o.items.map(byName);
      expect(names).toContain("Puffer");
      expect(names).toContain("Boots");
    }
    const leads = outfits.map((o) => o.items.find((id) => WARDROBE.find((w) => w.id === id)!.category === "top"));
    expect(new Set(leads).size).toBe(3);
    expect(outfits[0]!.why).toMatch(/coat/);
  });

  it("keeps clashing colours apart and skips what was worn yesterday", () => {
    const red = WARDROBE.find((w) => w.name === "Red flannel")!;
    const green = WARDROBE.find((w) => w.name === "Green pants")!;
    expect(clash([red, green])).toBeGreaterThan(0);
    const worn = WARDROBE.map((w) => (w.name === "White tee" ? { ...w, worn: ["2026-12-22"] } : w));
    const warm = suggestOutfits(worn, { weather: { high: 85, low: 64, rain: 0 }, occasion: "casual", today: TODAY, count: 1 });
    expect(warm[0]!.items.map(byName)).not.toContain("White tee");
  });

  it("packs for a trip's length and range", () => {
    const list = packFor(WARDROBE, { days: 4, high: 45, low: 25, rain: 20, occasions: ["casual", "smart"], today: TODAY });
    const line = (c: string) => list.lines.find((l) => l.category === c)!;
    expect(line("top").want).toBe(4);
    expect(line("top").items).toHaveLength(4);
    expect(line("outer").items.map(byName)).toContain("Puffer");
    expect(list.short).toEqual(["A hat, scarf or gloves for the cold"]);
  });

  it("finds the gaps", () => {
    const gaps = gapsOf(WARDROBE.filter((w) => w.name !== "Puffer"), TODAY).map((g) => g.title);
    expect(gaps).toContain("No real winter coat");
    expect(gapsOf(WARDROBE.slice(0, 3), TODAY)[0]!.title).toBe("Keep adding pieces");
  });

  it("notices one pair of shorts and no rain jacket, and draws the right shape for each", () => {
    const gaps = gapsOf(WARDROBE, TODAY);
    expect(gaps.find((g) => g.title === "No rain jacket")?.shape).toBe("hood");
    const shell = { ...WARDROBE.find((w) => w.name === "Puffer")!, id: "shell", name: "Black rain shell" };
    expect(gapsOf([...WARDROBE, shell], TODAY).map((g) => g.title)).not.toContain("No rain jacket");
  });

  it("clears the fog and specks around a cutout and trims to it", () => {
    const n = 100;
    const data = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4;
        const piece = x >= 20 && x < 60 && y >= 10 && y < 90;
        data.set([90, 60, 30, piece ? 252 : 150], i);
      }
    data[(95 * n + 95) * 4 + 3] = 255; // a speck
    const out = tidyCutout({ width: n, height: n, data });
    expect([out.width, out.height]).toEqual([83, 83]);
    const solid = Array.from({ length: 83 * 83 }, (_, i) => out.data[i * 4 + 3]!).filter((a) => a > 0);
    expect(solid).toHaveLength(40 * 80);
    expect(Math.min(...solid)).toBe(255);
    const faint = { width: 2, height: 2, data: new Uint8Array(16).fill(90) };
    expect(tidyCutout(faint)).toBe(faint);
  });

  it("pairs a piece with other kinds, never two of its own", () => {
    const boots = WARDROBE.find((w) => w.name === "Boots")!;
    const mates = goesWith(boots, WARDROBE);
    expect(mates.length).toBeGreaterThan(1);
    expect(mates.some((m) => m.category === "shoes")).toBe(false);
  });

  it("writes a transparent PNG that reads back", () => {
    const img = { width: 4, height: 2, data: new Uint8Array(32) };
    img.data.set([200, 10, 10, 255], 0);
    const half = shrinkAlpha(img, 2);
    expect(half.width).toBe(2);
    expect(half.data[3]).toBe(64);
    expect(half.data[0]).toBe(200);
    const back = decodePng(encodePng(half));
    expect(back.width).toBe(2);
    expect(Array.from(back.data.slice(0, 4))).toEqual([200, 10, 10, 64]);
  });
});

function setup() {
  const blob = memoryBlob();
  const state = memoryBlob();
  const store = new MemoryAuthStore();
  const calls: string[] = [];
  const runs: Array<() => Promise<unknown>> = [];
  const cutout = encodePng({ width: 2, height: 2, data: new Uint8Array([10, 20, 160, 255, 10, 20, 160, 255, 0, 0, 0, 0, 0, 0, 0, 0]) });
  const deps: ClosetDeps = {
    desk: { deskKey: DESK, store, now: NOW },
    store: new ClosetStore(blob),
    ledger: new ImageLedger(state),
    openaiKey: "sk-test-not-real",
    fetch: async (url) => {
      calls.push(url);
      if (url === CHAT_URL) return Response.json({ choices: [{ message: { content: JSON.stringify({ name: "blue tee", category: "top", colors: ["blue"], warmth: 1, formality: 1, seasons: ["summer"] }) } }] });
      if (url === EDIT_URL) return Response.json({ data: [{ b64_json: Buffer.from(cutout).toString("base64") }] });
      return new Response("no", { status: 404 });
    },
    homeWeather: async () => null,
    log: () => undefined,
    kick: (run) => void runs.push(run),
  };
  return { deps, blob, calls, runs, cookie: () => signedInCookie(DESK, NOW, store) };
}

const post = (body: unknown, cookie = "") => new Request(`${ORIGIN}/api/haven-closet`, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie && { Cookie: cookie }) }, body: JSON.stringify(body) });
const get = (q: string, cookie = "") => new Request(`${ORIGIN}/api/haven-closet?${q}`, { headers: cookie ? { Cookie: cookie } : {} });
const photo = () => {
  const data = Buffer.alloc(16 * 12 * 4, 120);
  return Buffer.from(jpeg.encode({ width: 16, height: 12, data }, 80).data).toString("base64");
};

describe("/api/haven-closet", () => {
  it("is passkey only", async () => {
    const { deps } = setup();
    expect((await closetGet(get("view=closet"), deps)).status).toBe(401);
    expect((await closetPost(post({ action: "upload", image: photo() }), deps)).status).toBe(401);
  });

  it("takes a photo, then tags it and makes the transparent flat-lay", async () => {
    const { deps, blob, calls, runs, cookie } = setup();
    const c = await cookie();
    const res = await closetPost(post({ action: "upload", image: photo() }, c), deps);
    expect(res.status).toBe(200);
    const { item: added } = (await res.json()) as { item: ClosetItem };
    expect(added.status).toBe("cleaning");
    await Promise.all(runs.map((r) => r()));
    expect(calls).toEqual(expect.arrayContaining([CHAT_URL, EDIT_URL]));
    const view = (await (await closetGet(get("view=closet", c), deps)).json()) as { items: ClosetItem[] };
    expect(view.items[0]).toMatchObject({ id: added.id, name: "blue tee", status: "ready", clean: true, tagged: true });
    expect(blob.files.get(cleanPath(added.id))?.type).toBe("image/png");
    const img = await closetGet(get(`img=${added.id}`, c), deps);
    expect(img.headers.get("content-type")).toBe("image/png");
    expect(blob.files.has(CLOSET_PATH)).toBe(true);
  });

  it("adds a piece once when its upload is tried again", async () => {
    const { deps, runs, cookie } = setup();
    const c = await cookie();
    const up = async () => ((await (await closetPost(post({ action: "upload", image: photo(), id: "abcdef0123456789" }, c), deps)).json()) as { item: ClosetItem }).item;
    expect((await up()).id).toBe("abcdef0123456789");
    await up();
    expect(runs).toHaveLength(1);
    const view = (await (await closetGet(get("view=closet", c), deps)).json()) as { items: ClosetItem[] };
    expect(view.items).toHaveLength(1);
  });

  it("edits, logs a wear and removes", async () => {
    const { deps, blob, runs, cookie } = setup();
    const c = await cookie();
    const { item } = (await (await closetPost(post({ action: "upload", image: photo() }, c), deps)).json()) as { item: ClosetItem };
    await Promise.all(runs.map((r) => r()));
    const edited = (await (await closetPost(post({ action: "edit", id: item.id, patch: { warmth: 4, category: "outer" } }, c), deps)).json()) as { item: ClosetItem };
    expect(edited.item).toMatchObject({ warmth: 4, category: "outer" });
    const wore = (await (await closetPost(post({ action: "wore", id: item.id, day: TODAY }, c), deps)).json()) as { item: ClosetItem };
    expect(wore.item.worn).toEqual([TODAY]);
    expect((await closetPost(post({ action: "remove", id: item.id }, c), deps)).status).toBe(200);
    expect([...blob.files.keys()].filter((k) => k.includes(item.id))).toEqual([]);
  });

  it("turns away a file that isn't a photo", async () => {
    const { deps, cookie } = setup();
    const res = await closetPost(post({ action: "upload", image: Buffer.from("not an image").toString("base64") }, await cookie()), deps);
    expect(res.status).toBe(400);
  });
});
