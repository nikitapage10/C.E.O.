import { describe, expect, it } from "vitest";
import { BlobPreconditionError, type BlobBackend } from "../_blob.ts";
import { MemoryAuthStore } from "../_desk/store.ts";
import { signedInCookie } from "../_desk/testing.ts";
import { FEED_TOKEN, LOG_TOKEN } from "../_site/roomkeys.ts";
import { deskGet, deskPost, deskPut, type StudioDeskDeps } from "./desk.ts";
import { curveAt, levelAt, mergeMix, readLane, readMix, volumeExpr } from "./mix.ts";

/** The Mix Board (#1298). Every key and track here is made up. */

const DESK = "a test desk key, not a real one";
const LOG = "test-log-key-not-a-real-one-0123456789abcdef";
const FEED = "test-feed-key-not-a-real-one-0123456789abcdef";
const NOW = Date.parse("2026-12-01T02:00:00Z");
const URL_ = "https://ceo.test/api/studio-desk";

function memoryBlob(): BlobBackend {
  const files = new Map<string, { body: string; v: number }>();
  return {
    kind: "azureblob",
    get: async (path) => (files.has(path) ? { stream: new Response(files.get(path)!.body).body!, etag: String(files.get(path)!.v), contentType: "application/json" } : null),
    etag: async (path) => (files.has(path) ? String(files.get(path)!.v) : null),
    put: async (path, body, opts) => {
      const cur = files.get(path);
      if (opts.ifMatch && String(cur?.v) !== opts.ifMatch) throw new BlobPreconditionError("changed");
      if (opts.allowOverwrite === false && cur) throw new BlobPreconditionError("there");
      files.set(path, { body: typeof body === "string" ? body : new TextDecoder().decode(body as Uint8Array), v: (cur?.v ?? 0) + 1 });
      return { pathname: path };
    },
    del: async (path) => void files.delete(path),
  };
}

function deps() {
  const store = new MemoryAuthStore();
  const d: StudioDeskDeps = { desk: { deskKey: DESK, store, now: NOW }, blob: memoryBlob(), env: { [LOG_TOKEN]: LOG, [FEED_TOKEN]: FEED }, zernio: { key: "", now: NOW } };
  return { d, store };
}
const req = (method: string, body?: unknown, headers: Record<string, string> = {}) => new Request(URL_, { method, headers: { "Content-Type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const bearer = (k: string) => ({ Authorization: `Bearer ${k}` });

const MIX = {
  episode: "ep11",
  title: "Ch 11: Weather",
  render: "v1",
  dur: 10,
  step: 0.5,
  audio: "ep11-mix-v1.m4a",
  env: [-30, -20, -18, -18, -19, -20, -22, -25, -30, -40],
  tracks: [
    { id: "voice", label: "Voice", kind: "voice", clips: [{ at: 1, len: 3, label: "Line 1" }, { at: 5, len: 4, label: "Line 2" }] },
    { id: "music", label: "Music", kind: "music", clips: [{ at: 0, len: 10, label: "Theme" }], env: [-40, -30, -28] },
  ],
};

describe("the Mix Board", () => {
  it("reads a mix exactly, and refuses loose shapes", () => {
    expect(readMix(MIX)?.tracks).toHaveLength(2);
    expect(readMix({ ...MIX, extra: 1 })).toBeNull();
    expect(readMix({ ...MIX, audio: "../secret.m4a" })).toBeNull();
    expect(readMix({ ...MIX, tracks: [MIX.tracks[0], MIX.tracks[0]] })).toBeNull();
    expect(readMix({ ...MIX, tracks: [{ ...MIX.tracks[0], kind: "drums" }] })).toBeNull();
    expect(readMix({ ...MIX, env: new Array(100).fill(-20) })).toBeNull();
    // A clip running past the end is cut at the end.
    expect(readMix({ ...MIX, tracks: [{ ...MIX.tracks[0], clips: [{ at: 8, len: 5, label: "Long" }] }] })?.tracks[0]?.clips[0]?.len).toBe(2);
  });

  it("reads a lane: points in order inside the mix, dB in range", () => {
    expect(readLane({ gain: -3, mute: false, pts: [[5, -6], [1, 0]] }, 10)?.pts).toEqual([[1, 0], [5, -6]]);
    expect(readLane({ gain: -3, mute: false, pts: [[11, 0]] }, 10)).toBeNull();
    expect(readLane({ gain: 20, mute: false, pts: [] }, 10)).toBeNull();
    expect(readLane({ gain: 0, mute: false, pts: [[1, 0], [1, -3]] }, 10)).toBeNull();
    expect(readLane({ gain: 0, mute: "no", pts: [] }, 10)).toBeNull();
  });

  it("draws a curve as straight lines, flat past the ends, and writes it as an ffmpeg expression", () => {
    const pts: [number, number][] = [[2, 0], [4, -10]];
    expect(curveAt(pts, 0)).toBe(0);
    expect(curveAt(pts, 3)).toBe(-5);
    expect(curveAt(pts, 9)).toBe(-10);
    expect(levelAt({ gain: -2, mute: false, pts }, 3)).toBe(-7);
    expect(levelAt({ gain: 0, mute: true, pts }, 3)).toBe(-Infinity);
    expect(volumeExpr(undefined)).toBe("1");
    expect(volumeExpr({ gain: 0, mute: true, pts })).toBe("0");
    expect(volumeExpr({ gain: -6, mute: false, pts: [] })).toBe("0.501");
    const e = volumeExpr({ gain: -2, mute: false, pts });
    expect(e).toBe("pow(10,(if(lt(t,2),-2,if(lt(t,4),-2+-10*(t-2)/2,-12)))/20)");
    // The expression gives the same level as the board, at any t.
    for (const t of [0, 2.5, 3, 5]) {
      const db = Function("t", `const lt=(a,b)=>a<b?1:0, pow=Math.pow; const iff=(c,a,b)=>c?a:b; return ${e.replace(/if\(/g, "iff(")};`)(t) as number;
      expect(20 * Math.log10(db)).toBeCloseTo(levelAt({ gain: -2, mute: false, pts }, t), 5);
    }
  });

  it("keeps his lanes when a new render lands, and marks his send as taken in", () => {
    const first = mergeMix(undefined, readMix(MIX)!, NOW);
    const mine = { ...first, lanes: { voice: { gain: 2, mute: false, pts: [[1, 0], [9.5, -4]] as [number, number][] }, music: { gain: -3, mute: true, pts: [] } }, sent: NOW + 5 };
    const second = mergeMix(mine, readMix({ ...MIX, render: "v2", dur: 9, tracks: [MIX.tracks[0]], applied: NOW + 5 })!, NOW + 10);
    expect(second.v).toBe(2);
    expect(second.lanes.voice?.pts).toEqual([[1, 0]]);
    expect(second.lanes.music).toBeUndefined();
    expect(second.applied).toBe(NOW + 5);
    expect(second.appliedIn).toBe("v2");
    // A render that didn't take his send in leaves it waiting.
    const third = mergeMix({ ...second, sent: NOW + 20 }, readMix({ ...MIX, render: "v3" })!, NOW + 30);
    expect(third.sent).toBe(NOW + 20);
    expect(third.applied).toBe(NOW + 5);
  });

  it("takes the mix with the feed key and his lanes from a passkey session; the read key sees the curves", async () => {
    const { d, store } = deps();
    const cookie = { Cookie: await signedInCookie(DESK, NOW, store) };
    expect((await deskPut(req("PUT", { action: "mix", mix: MIX }, bearer(LOG)), d)).status).toBe(401);
    expect((await deskPut(req("PUT", { action: "mix", mix: { ...MIX, dur: 0 } }, bearer(FEED)), d)).status).toBe(400);
    expect(await (await deskPut(req("PUT", { action: "mix", mix: MIX }, bearer(FEED)), d)).json()).toEqual({ ok: true, v: 1, lanes: 0, applied: false });

    const lane = { gain: -1.5, mute: false, pts: [[2, 0], [4, -10]] };
    expect((await deskPost(req("POST", { action: "mix-lane", episode: "ep11", track: "voice", lane }), d)).status).toBe(401);
    expect((await deskPost(req("POST", { action: "mix-lane", episode: "ep11", track: "voice", lane }, cookie), d)).status).toBe(200);
    expect((await deskPost(req("POST", { action: "mix-lane", episode: "ep11", track: "drums", lane }, cookie), d)).status).toBe(409);
    expect((await deskPost(req("POST", { action: "mix-lane", episode: "ep11", track: "voice", lane: { ...lane, pts: [[40, 0]] } }, cookie), d)).status).toBe(400);
    expect((await deskPost(req("POST", { action: "mix-lane", episode: "ep99", track: "voice", lane }, cookie), d)).status).toBe(404);
    // Nothing sent yet, so there's nothing to take back.
    expect((await deskPost(req("POST", { action: "mix-send", episode: "ep11", on: false }, cookie), d)).status).toBe(409);
    expect((await deskPost(req("POST", { action: "mix-send", episode: "ep11" }, cookie), d)).status).toBe(200);

    const mine = await (await deskPost(req("POST", { action: "mixes" }, cookie), d)).json();
    expect(mine.mixes[0].tracks[0].clips).toHaveLength(2);
    expect(mine.mixes[0].lanes.voice.gain).toBe(-1.5);

    const read = await (await deskGet(req("GET", undefined, bearer(LOG)), d)).json();
    const m = read.mixes[0];
    expect(m.waiting).toBe(true);
    expect(m.sent).toBe(NOW);
    expect(m.tracks[0]).toMatchObject({ id: "voice", gain: -1.5, mute: false, pts: [[2, 0], [4, -10]] });
    expect(m.tracks[0].volume).toContain("pow(10,");
    expect(m.tracks[1]).toMatchObject({ id: "music", volume: "1" });
    expect(m.tracks[0].clips).toBeUndefined();

    // The next render takes his send in.
    expect(await (await deskPut(req("PUT", { action: "mix", mix: { ...MIX, render: "v2", applied: NOW } }, bearer(FEED)), d)).json()).toEqual({ ok: true, v: 2, lanes: 1, applied: true });
    const after = await (await deskGet(req("GET", undefined, bearer(LOG)), d)).json();
    expect(after.mixes[0]).toMatchObject({ waiting: false, appliedIn: "v2", render: "v2" });
    expect((await deskPost(req("POST", { action: "mix-send", episode: "ep11", on: false }, cookie), d)).status).toBe(409);
  });
});
