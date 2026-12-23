import { describe, expect, it, vi } from "vitest";
import type { BlobBackend } from "../_blob.js";
import { BATCH, MONTH_CAP, takeOne, trafficGet, type Share, type TrafficDeps } from "./traffic.js";

vi.mock("../_desk/session.js", () => ({
  requireSession: async (r: Request) => (r.headers.get("cookie") ? { ok: true } : { ok: false, response: new Response(null, { status: 401 }) }),
  withCookie: (r: Response) => r,
}));

const NOW = Date.UTC(2026, 11, 23, 18);
function store(start: unknown = {}) {
  let body = JSON.stringify(start), etag = 1, writes = 0;
  const blob = {
    etag: async () => String(etag),
    get: async () => ({ stream: new Response(body).body!, etag: String(etag) }),
    put: async (_: string, b: string) => ((body = b), etag++, writes++, { etag: String(etag) }),
  } as unknown as BlobBackend;
  return { blob, read: () => JSON.parse(body) as { month: string; n: number }, writes: () => writes };
}
const share = (): Share => ({ month: "", left: 0, going: null });
function deps(more: Partial<TrafficDeps> = {}) {
  const asked: string[] = [];
  const fetcher = (async (u: string) => (asked.push(u), new Response(new Uint8Array([1, 2]), { headers: { "Cache-Control": "public, max-age=60" } }))) as unknown as typeof fetch;
  return { asked, d: { env: { TOMTOM_API_KEY: "k-secret" }, desk: { deskKey: "", store: null, now: NOW } as unknown as TrafficDeps["desk"], blob: store().blob, fetcher, share: share(), ...more } as TrafficDeps };
}
const ask = (q: string, cookie = "s=1") => new Request(`https://desk.test/api/frontier-traffic?${q}`, cookie ? { headers: { cookie } } : {});

describe("Frontier's live traffic", () => {
  it("passes one square on to a signed-in browser, for as long as TomTom says it may be kept", async () => {
    const { d, asked } = deps();
    const r = await trafficGet(ask("z=13&x=1705&y=3107"), d);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("private, max-age=60");
    expect(asked[0]).toContain("/relative/13/1705/3107.pbf?key=k-secret");
  });

  it("refuses without a session, without a key and for a square that can't be", async () => {
    const { d, asked } = deps();
    expect((await trafficGet(ask("z=13&x=1&y=1", ""), d)).status).toBe(401);
    for (const q of ["z=5&x=1&y=1", "z=14&x=1&y=1", "z=13&x=8192&y=1", "z=13&x=-1&y=1", "z=13&x=1", "z=13&x=1&y=1&key=x"]) expect((await trafficGet(ask(q), d)).status, q).toBe(400);
    expect((await trafficGet(ask("z=13&x=1&y=1"), deps({ env: {} }).d)).status).toBe(503);
    expect(asked).toEqual([]);
  });

  it("never lets the key out when TomTom fails", async () => {
    const { d } = deps({ fetcher: (async (u: string) => { throw new Error(`failed ${u}`); }) as unknown as typeof fetch });
    const r = await trafficGet(ask("z=13&x=1&y=1"), d);
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain("k-secret");
  });

  it("counts in batches, stops at our own month and starts again with the next", async () => {
    const s = store({ month: "2026-12", n: MONTH_CAP - 3 }), mine = share();
    expect(await Promise.all([1, 2, 3, 4].map(() => takeOne(s.blob, mine, NOW)))).toEqual([true, true, true, false]);
    expect(s.read().n).toBe(MONTH_CAP);
    const next = Date.UTC(2027, 0, 1, 1);
    expect(await takeOne(s.blob, mine, next)).toBe(true);
    expect(s.read()).toEqual({ month: "2027-01", n: BATCH });
    const before = s.writes();
    for (let i = 1; i < BATCH; i++) await takeOne(s.blob, mine, next);
    expect(s.writes()).toBe(before);
  });
});
